import { supabase } from "../config/supabase";
import { getMonthlyContractCycle } from "../utils/contractCycle";
import { redis } from "../config/redis";
import { QUEUE_NAMESPACE } from "../queues/queueNames";
import { countsByItem, isRobotParent, rowItems, sortRowsBySeverity, visibleChildren } from "./operationalQueueRows";
import {
    TaskSignal,
    ATTENTION_SIGNALS,
    ListKind,
    businessDaysInRange,
    compareBySeverity,
    countDueDateChanges,
    daysWithoutDelivery,
    flowStage,
    isCompletedTask,
    isConcluidoStatus,
    isOpenTask,
    listKind as resolveListKind,
    saoPauloDateKey,
    SignalKey,
    taskSignals,
} from "./operationalRoutineRules";

interface OperationalFilters {
    from: number;
    to: number;
    assigneeId?: string;
    ownerId?: string;
    listKind?: ListKind;
}

export interface RoutineFilters {
    assigneeId?: string;
    ownerId?: string;
    listKind?: ListKind;
}

interface DirectoryClient {
    ownerId: string;
    clientName: string;
    listName?: string;
}

interface TaskRow {
    task_id: string;
    name?: string | null;
    list_id: string;
    list_name?: string | null;
    status: string | null;
    status_type: string | null;
    date_created: number | null;
    date_done: number | null;
    due_date: number | null;
    is_market_research?: boolean;
    ads_quantity?: number;
    research_quantity?: number;
    is_completed?: boolean;
    assignee_ids?: string[];
    task_data?: any;
    clickup_updated_at?: number | null;
    status_color?: string | null;
    parent_id?: string | null;
}

const PAGE_SIZE = 1000;
const brazilDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

function isExplicitlyCompleted(task: TaskRow) {
    return normalizedListName(task.status) === "concluido";
}

function dateKey(timestamp: number) {
    const parts = Object.fromEntries(brazilDateFormatter.formatToParts(new Date(timestamp)).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

function normalizedListName(value: unknown) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

function researchQuantity(task: TaskRow) {
    const field = task.task_data?.custom_fields?.find((item: any) => item.name === "Qntd de produto");
    const value = Number.parseInt(String(field?.value ?? "0"), 10);
    return Number.isFinite(value) ? value : 0;
}

function isMarketResearchTask(task: TaskRow) {
    const taskName = normalizedListName(task.name || task.task_data?.name);
    return task.is_market_research === true
        || Number(task.research_quantity || 0) > 0
        || taskName.includes("pesquisa de mercado");
}

export class OperationalControlService {
    private static readonly CACHE_VERSION_KEY = `${QUEUE_NAMESPACE}:operational-control:version`;
    private static readonly CACHE_TTL_SECONDS = 6 * 60 * 60;

    private static async cached<T>(scope: string, loader: () => Promise<T>): Promise<T> {
        let key: string | null = null;
        try {
            const version = await redis.get(this.CACHE_VERSION_KEY) || "0";
            key = `${QUEUE_NAMESPACE}:operational-control:${version}:${scope}`;
            const existing = await redis.get(key);
            if (existing) return JSON.parse(existing) as T;
        } catch (error: any) {
            console.warn("[OperationalControl] Cache Redis indisponível, usando banco:", error.message);
        }
        const value = await loader();
        if (key) await redis.set(key, JSON.stringify(value), "EX", this.CACHE_TTL_SECONDS).catch(() => undefined);
        return value;
    }

    static async invalidateCache(): Promise<void> {
        await redis.incr(this.CACHE_VERSION_KEY).catch((error: any) => {
            console.warn("[OperationalControl] Falha ao invalidar cache:", error.message);
        });
    }

    private static async readTaskPages(
        configure: (query: any) => any,
        columns = "task_id, list_id, status, status_type, date_created, date_done, due_date",
    ): Promise<TaskRow[]> {
        const rows: TaskRow[] = [];
        for (let from = 0; ; from += PAGE_SIZE) {
            let query = supabase
                .from("clickup_tasks")
                .select(columns)
                .is("parent_id", null)
                .is("deleted_at", null)
                .range(from, from + PAGE_SIZE - 1);
            query = configure(query);
            const { data, error } = await query;
            if (error) throw error;
            rows.push(...((data || []) as unknown as TaskRow[]));
            if ((data || []).length < PAGE_SIZE) break;
        }
        return rows;
    }

    private static async activeClientDirectory() {
        const [{ data: clients, error: clientsError }, { data: folders, error: foldersError }] = await Promise.all([
            supabase.from("ml_tokens").select("owner_id, client_name, list_id").not("list_id", "is", null),
            supabase.from("clickup_folders").select("folder_id, folder_data"),
        ]);
        if (clientsError) throw clientsError;
        if (foldersError) throw foldersError;

        const ownerIds = [...new Set((clients || []).map((client: any) => String(client.owner_id)).filter(Boolean))];
        if (!ownerIds.length) return { clientByList: new Map<string, DirectoryClient>(), clients: [], listsByOwner: new Map<string, string[]>() };
        const { data: roles, error: rolesError } = await supabase
            .from("user_roles")
            .select("linked_owner_id, is_active")
            .in("linked_owner_id", ownerIds)
            .eq("role", "cliente")
            .eq("is_active", true);
        if (rolesError) throw rolesError;
        const activeOwnerIds = new Set((roles || []).map((role: any) => String(role.linked_owner_id)));
        const activeClients = (clients || []).filter((client: any) => activeOwnerIds.has(String(client.owner_id)));

        const clientByFolder = new Map(activeClients.map((client: any) => [String(client.list_id), client]));
        const result = new Map<string, DirectoryClient>();
        // Um mesmo folder pode estar vinculado a mais de um cliente ativo; para a
        // checagem "cliente sem entrega" cada cliente enxerga as listas do folder dele.
        const listsByOwner = new Map<string, string[]>();
        const folderById = new Map((folders || []).map((folder: any) => [String(folder.folder_id), folder]));
        for (const client of activeClients as any[]) {
            const folder: any = folderById.get(String(client.list_id));
            const listIds = (folder?.folder_data?.lists || []).map((list: any) => String(list?.id || "")).filter(Boolean);
            const ownerId = String(client.owner_id);
            listsByOwner.set(ownerId, [...new Set([...(listsByOwner.get(ownerId) || []), ...listIds])]);
        }
        for (const folder of folders || []) {
            const client: any = clientByFolder.get(String(folder.folder_id));
            if (!client) continue;
            for (const list of folder.folder_data?.lists || []) {
                if (!list?.id) continue;
                result.set(String(list.id), {
                    ownerId: String(client.owner_id),
                    clientName: String(client.client_name || "Cliente sem nome"),
                    listName: String(list.name || ""),
                });
            }
        }
        const uniqueClients = new Map<string, { ownerId: string; clientName: string }>();
        for (const client of activeClients as any[]) {
            const ownerId = String(client.owner_id);
            if (!uniqueClients.has(ownerId)) uniqueClients.set(ownerId, {
                ownerId,
                clientName: String(client.client_name || "Cliente sem nome"),
            });
        }
        return {
            clientByList: result,
            clients: [...uniqueClients.values()].sort((a, b) => a.clientName.localeCompare(b.clientName, "pt-BR")),
            listsByOwner,
        };
    }

    static async summary(filters: OperationalFilters) {
        const scope = `summary:v3:${dateKey(Date.now())}:${filters.from}:${filters.to}:${filters.assigneeId || "all"}:${filters.ownerId || "all"}:${filters.listKind || "all"}`;
        return this.cached(scope, () => this.buildSummary(filters));
    }

    private static async buildSummary(filters: OperationalFilters) {
        const now = Date.now();
        const today = dateKey(now);
        const [createdTasks, completedTasks, allTasks, directory] = await Promise.all([
            this.readTaskPages(
                (query) => {
                    query = query.gte("date_created", filters.from).lt("date_created", filters.to).order("date_created").order("task_id");
                    return filters.assigneeId ? query.contains("assignee_ids", [filters.assigneeId]) : query;
                },
                "task_id, list_id, list_name, status, status_type, date_created, date_done, due_date, is_market_research, assignee_ids, task_data",
            ),
            this.readTaskPages(
                (query) => {
                    query = query.gte("date_done", filters.from).lt("date_done", filters.to).order("date_done").order("task_id");
                    return filters.assigneeId ? query.contains("assignee_ids", [filters.assigneeId]) : query;
                },
                "task_id, list_id, status, status_type, date_created, date_done, due_date, assignee_ids, task_data",

            ),
            this.readTaskPages(
                (query) => {
                    query = query.order("due_date").order("task_id");
                    return filters.assigneeId ? query.contains("assignee_ids", [filters.assigneeId]) : query;
                },
                "task_id, list_id, list_name, name, status, status_type, date_created, date_done, due_date, is_market_research, ads_quantity, research_quantity, assignee_ids, task_data",
            ),
            this.activeClientDirectory(),
        ]);

        const clientByList = new Map([...directory.clientByList].filter(([, client]) =>
            (!filters.ownerId || client.ownerId === filters.ownerId)
            && (!filters.listKind || resolveListKind(client.listName) === filters.listKind)
        ));

        // O controle operacional de clientes considera somente listas que pertencem
        // a uma pasta cadastrada. Listas internas do ClickUp não possuem cliente.
        const clientCreatedTasks = createdTasks.filter((task) => clientByList.has(String(task.list_id)));
        // Concluída = status "concluido" com date_done no período. Status do tipo
        // "done" do ClickUp que não sejam "concluido" continuam em aberto e não
        // entram aqui (evita contar a mesma tarefa como aberta e concluída).
        const clientCompletedTasks = completedTasks.filter((task) => clientByList.has(String(task.list_id)) && isCompletedTask(task));
        const currentlyOpen = allTasks.filter((task) => clientByList.has(String(task.list_id)) && !isExplicitlyCompleted(task));
        const overdue = currentlyOpen.filter((task) => task.due_date && dateKey(task.due_date) < today);
        const dueToday = currentlyOpen.filter((task) => task.due_date && dateKey(task.due_date) === today);
        const overdueIds = new Set(overdue.map((task) => task.task_id));
        const openOnTime = currentlyOpen.filter((task) => !overdueIds.has(task.task_id));
        const adsDelivered = clientCreatedTasks.filter((task) =>
            normalizedListName(task.list_name || task.task_data?.list?.name) === "demanda anuncio"
        ).length * 3;
        const researchDelivered = clientCreatedTasks
            .filter((task) => task.is_market_research === true)
            .reduce((total, task) => total + researchQuantity(task), 0);
        // Os cards de entregas em aberto acompanham o mesmo período escolhido
        // na tela, usando a data de vencimento como referência operacional.
        const openDeliveriesInPeriod = currentlyOpen.filter((task) =>
            Number(task.due_date) >= filters.from && Number(task.due_date) < filters.to
        );
        const openResearchTasks = openDeliveriesInPeriod.filter(isMarketResearchTask);
        const openAdTasks = openDeliveriesInPeriod.filter((task) =>
            !isMarketResearchTask(task)
        );
        const adsOpen = openAdTasks.reduce((total, task) => total + (
            Number(task.ads_quantity || 0) || (normalizedListName(task.list_name || task.task_data?.list?.name) === "demanda anuncio" ? 3 : 0)
        ), 0);
        const researchOpen = openResearchTasks.length;
        const researchProductsOpen = openResearchTasks.reduce((total, task) => total + (
            Number(task.research_quantity || 0) || (task.is_market_research === true ? researchQuantity(task) : 0)
        ), 0);

        const clients = new Map<string, { ownerId: string; clientName: string; tasks: number }>();
        for (const task of clientCreatedTasks) {
            const client = clientByList.get(String(task.list_id));
            if (!client) continue;
            const current = clients.get(client.ownerId) || { ...client, tasks: 0 };
            current.tasks += 1;
            clients.set(client.ownerId, current);
        }

        const assignees = new Map<string, { name: string; completed: number }>();
        for (const task of clientCompletedTasks) {
            const taskAssignees = Array.isArray(task.task_data?.assignees) && task.task_data.assignees.length
                ? task.task_data.assignees
                : [{ id: "unassigned", username: "Sem responsável" }];
            for (const assignee of taskAssignees) {
                const id = String(assignee.id || assignee.email || assignee.username || "unassigned");
                const current = assignees.get(id) || {
                    name: String(assignee.username || assignee.email || "Sem responsável"),
                    completed: 0,
                };
                current.completed += 1;
                assignees.set(id, current);
            }
        }

        // "to" é exclusivo (início do dia seguinte ao último dia escolhido).
        const periodBusinessDays = businessDaysInRange(dateKey(filters.from), dateKey(Math.max(filters.from, filters.to - 1)));
        const completedByDay = new Map<string, number>();
        for (const task of clientCompletedTasks) {
            if (!task.date_done) continue;
            const day = dateKey(task.date_done);
            completedByDay.set(day, (completedByDay.get(day) || 0) + 1);
        }

        const attentionTask = (task: TaskRow) => {
            const client = clientByList.get(String(task.list_id));
            const names = Array.isArray(task.task_data?.assignees)
                ? task.task_data.assignees.map((assignee: any) => assignee.username || assignee.email).filter(Boolean)
                : [];
            return {
                taskId: task.task_id,
                name: String(task.task_data?.name || "Tarefa sem título"),
                clientName: client?.clientName || "Cliente não identificado",
                assignees: names.length ? names : ["Sem responsável"],
                dueDate: task.due_date,
            };
        };

        return {
            responseVersion: 2,
            period: { from: filters.from, to: filters.to, assigneeId: filters.assigneeId || null, ownerId: filters.ownerId || null, listKind: filters.listKind || null },
            completedPeriod: {
                total: clientCompletedTasks.length,
                businessDays: periodBusinessDays,
                averagePerBusinessDay: periodBusinessDays ? Math.round((clientCompletedTasks.length / periodBusinessDays) * 10) / 10 : 0,
            },
            clients: directory.clients,
            cards: {
                completed: clientCompletedTasks.length,
                overdue: overdue.length,
                dueToday: dueToday.length,
                open: currentlyOpen.length,
                adsDelivered,
                researchDelivered,
                adsOpen,
                researchOpen,
                researchProductsOpen,
            },
            statusDistribution: [
                { name: "Concluídas no período", value: clientCompletedTasks.length },
                { name: "Em aberto no prazo", value: openOnTime.length },
                { name: "Atrasadas", value: overdue.length },
            ],
            topClients: [...clients.values()].sort((a, b) => b.tasks - a.tasks).slice(0, 5),
            completedByAssignee: [...assignees.values()].sort((a, b) => b.completed - a.completed),
            completedByDay: [...completedByDay.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([date, completed]) => ({ date, completed })),
            attentionTasks: {
                overdue: overdue.map(attentionTask),
                dueToday: dueToday.map(attentionTask),
                open: currentlyOpen.map(attentionTask),
            },
        };
    }

    static async routine(filters: RoutineFilters) {
        const scope = `routine:v3:${dateKey(Date.now())}:${filters.assigneeId || "all"}:${filters.ownerId || "all"}:${filters.listKind || "all"}`;
        return this.cached(scope, () => this.buildRoutine(filters, Date.now()));
    }

    private static async readTasksInLists(
        listIds: string[],
        columns: string,
        configure: (query: any) => any,
        options: { parentsOnly?: boolean } = { parentsOnly: true },
    ): Promise<TaskRow[]> {
        const rows: TaskRow[] = [];
        for (let index = 0; index < listIds.length; index += 100) {
            const chunk = listIds.slice(index, index + 100);
            for (let from = 0; ; from += PAGE_SIZE) {
                let query = supabase
                    .from("clickup_tasks")
                    .select(columns)
                    .in("list_id", chunk)
                    .is("deleted_at", null)
                    .order("task_id")
                    .range(from, from + PAGE_SIZE - 1);
                if (options.parentsOnly !== false) query = query.is("parent_id", null);
                query = configure(query);
                const { data, error } = await query;
                if (error) throw error;
                rows.push(...((data || []) as unknown as TaskRow[]));
                if ((data || []).length < PAGE_SIZE) break;
            }
        }
        return rows;
    }

    /** Subtarefas abertas dos pais informados (robô já excluído por quem chama). */
    private static async readOpenSubtasks(parentIds: string[], columns: string): Promise<TaskRow[]> {
        const rows: TaskRow[] = [];
        for (let index = 0; index < parentIds.length; index += 150) {
            const chunk = parentIds.slice(index, index + 150);
            for (let from = 0; ; from += PAGE_SIZE) {
                const { data, error } = await supabase
                    .from("clickup_tasks")
                    .select(`${columns}, parent_id`)
                    .in("parent_id", chunk)
                    .is("deleted_at", null)
                    .not("status", "ilike", "conclu_do")
                    .order("task_id")
                    .range(from, from + PAGE_SIZE - 1);
                if (error) throw error;
                rows.push(...((data || []) as unknown as TaskRow[]));
                if ((data || []).length < PAGE_SIZE) break;
            }
        }
        return rows;
    }

    private static async firstDueDateEventAt(): Promise<string | null> {
        const { data, error } = await supabase
            .from("clickup_webhook_events")
            .select("received_at")
            .eq("event_type", "taskDueDateUpdated")
            .order("received_at", { ascending: true })
            .limit(1);
        if (error) throw error;
        return data?.[0]?.received_at ? String(data[0].received_at) : null;
    }

    private static async readSubtaskCounts(parentIds: string[]) {
        const counts = new Map<string, { done: number; total: number }>();
        for (let index = 0; index < parentIds.length; index += 150) {
            const chunk = parentIds.slice(index, index + 150);
            for (let from = 0; ; from += PAGE_SIZE) {
                const { data, error } = await supabase
                    .from("clickup_tasks")
                    .select("task_id, parent_id, status")
                    .in("parent_id", chunk)
                    .is("deleted_at", null)
                    .order("task_id")
                    .range(from, from + PAGE_SIZE - 1);
                if (error) throw error;
                for (const row of (data || []) as any[]) {
                    const parentId = String(row.parent_id);
                    const current = counts.get(parentId) || { done: 0, total: 0 };
                    current.total += 1;
                    if (isConcluidoStatus(row)) current.done += 1;
                    counts.set(parentId, current);
                }
                if ((data || []).length < PAGE_SIZE) break;
            }
        }
        return counts;
    }

    /** Alterações de vencimento por tarefa (eventos taskDueDateUpdated deduplicados). */
    private static async readDueDateChanges(taskIds: string[]) {
        const eventsByTask = new Map<string, string[]>();
        for (let index = 0; index < taskIds.length; index += 150) {
            const chunk = taskIds.slice(index, index + 150);
            for (let from = 0; ; from += PAGE_SIZE) {
                const { data, error } = await supabase
                    .from("clickup_webhook_events")
                    .select("id, task_id, received_at")
                    .eq("event_type", "taskDueDateUpdated")
                    .in("task_id", chunk)
                    .order("id")
                    .range(from, from + PAGE_SIZE - 1);
                if (error) throw error;
                for (const row of (data || []) as any[]) {
                    const taskId = String(row.task_id);
                    eventsByTask.set(taskId, [...(eventsByTask.get(taskId) || []), String(row.received_at)]);
                }
                if ((data || []).length < PAGE_SIZE) break;
            }
        }
        return new Map([...eventsByTask].map(([taskId, events]) => [taskId, countDueDateChanges(events)]));
    }

    /**
     * Rotina do dia: sinais, fila, pessoas e clientes sem entrega.
     * Fonte: clickup_tasks (somente tarefas-pai, não excluídas) das listas das
     * pastas de clientes ativos. Regra de status igual à tela atual:
     * concluída = status "concluido"; qualquer outro status = em aberto.
     */
    static async buildRoutine(filters: RoutineFilters, now: number) {
        const today = saoPauloDateKey(now);
        const directory = await this.activeClientDirectory();
        const clientByList = new Map([...directory.clientByList].filter(([, client]) =>
            (!filters.ownerId || client.ownerId === filters.ownerId)
            && (!filters.listKind || resolveListKind(client.listName) === filters.listKind)
        ));
        const listIds = [...clientByList.keys()];
        const matchesAssignee = (task: TaskRow) => !filters.assigneeId
            || (Array.isArray(task.assignee_ids) && task.assignee_ids.map(String).includes(filters.assigneeId));

        const detailColumns = "task_id, list_id, list_name, name, status, status_type, status_color, date_created, date_done, due_date, clickup_updated_at, assignee_ids, task_data";
        const [openCandidates, completedRows, recentCompleted] = listIds.length ? await Promise.all([
            // Tudo que não é "concluido" (o filtro em memória normaliza acentos/caixa).
            this.readTasksInLists(listIds, detailColumns, (query) => query.not("status", "ilike", "conclu_do")),
            // Conclusões (leve) para "última entrega" de cada cliente.
            this.readTasksInLists(listIds, "task_id, list_id, status, date_done, assignee_ids", (query) =>
                query.ilike("status", "conclu_do").not("date_done", "is", null)),
            // Concluídas recentes com detalhe (para a aba "Concluídas hoje").
            this.readTasksInLists(listIds, detailColumns, (query) =>
                query.ilike("status", "conclu_do").gte("date_done", now - 2 * 24 * 60 * 60 * 1000)),
        ]) : [[], [], []] as TaskRow[][];

        // Pais abertos (todos; o filtro de responsável é aplicado por item).
        const openParents = openCandidates.filter((task) => isOpenTask(task));
        const openTasks = openParents.filter(matchesAssignee); // usado em "clientes sem entrega"
        const completedToday = recentCompleted.filter((task) =>
            isCompletedTask(task) && saoPauloDateKey(Number(task.date_done)) === today && matchesAssignee(task));
        // Subtarefas só de pais abertos e que não são do robô (filtrado no servidor).
        const parentsWithChildren = openParents.filter((task) => !isRobotParent(task));
        const openSubtasks = await this.readOpenSubtasks(parentsWithChildren.map((task) => String(task.task_id)), detailColumns);
        const subtasksByParent = new Map<string, TaskRow[]>();
        for (const subtask of openSubtasks) {
            const parentId = String(subtask.parent_id);
            subtasksByParent.set(parentId, [...(subtasksByParent.get(parentId) || []), subtask]);
        }
        const childrenOf = (parent: TaskRow) => visibleChildren(parent, subtasksByParent.get(String(parent.task_id)) || [])
            .filter(matchesAssignee);
        const parentRows = [...openParents, ...completedToday].filter((parent) => matchesAssignee(parent) || childrenOf(parent).length);
        const itemIds = [
            ...parentRows.map((task) => String(task.task_id)),
            ...parentRows.flatMap((parent) => childrenOf(parent).map((child) => String(child.task_id))),
        ];
        const [subtaskCounts, dueDateChanges] = await Promise.all([
            this.readSubtaskCounts(parentRows.map((task) => String(task.task_id))),
            this.readDueDateChanges(itemIds),
        ]);

        const assigneesOf = (task: TaskRow) => (Array.isArray(task.task_data?.assignees) ? task.task_data.assignees : [])
            .map((assignee: any) => ({
                id: String(assignee.id ?? assignee.email ?? assignee.username ?? ""),
                name: String(assignee.username || assignee.email || "Sem nome"),
            }))
            .filter((assignee: { id: string }) => assignee.id);

        const toItem = (task: TaskRow, parent: TaskRow | null) => {
            const client = clientByList.get(String(task.list_id));
            const changes = dueDateChanges.get(String(task.task_id)) || 0;
            const signals = taskSignals(task, now, { dueDateChanges: changes });
            const listName = client?.listName || task.list_name || task.task_data?.list?.name || "";
            return {
                taskId: String(task.task_id),
                parentId: parent ? String(parent.task_id) : null,
                parentName: parent ? String(parent.name || parent.task_data?.name || "") : null,
                name: String(task.name || task.task_data?.name || "Tarefa sem título"),
                url: String(task.task_data?.url || `https://app.clickup.com/t/${task.task_id}`),
                listName,
                listKind: resolveListKind(listName),
                ownerId: client?.ownerId || null,
                clientName: client?.clientName || "Cliente não identificado",
                status: String(task.status || ""),
                statusColor: task.status_color || task.task_data?.status?.color || null,
                assignees: assigneesOf(task),
                dateCreated: task.date_created || null,
                dueDate: task.due_date || null,
                updatedAt: task.clickup_updated_at || null,
                dateDone: isCompletedTask(task) ? task.date_done : null,
                completed: isCompletedTask(task),
                flowStage: flowStage(task),
                subtasks: parent ? { done: 0, total: 0 } : (subtaskCounts.get(String(task.task_id)) || { done: 0, total: 0 }),
                dueDateChanges: changes,
                signals,
                attention: signals.some((signal) => ATTENTION_SIGNALS.includes(signal.key)),
                // Com filtro de responsável, o pai pode vir só como contexto.
                counted: matchesAssignee(task),
            };
        };
        const rows = sortRowsBySeverity(parentRows.map((parent) => {
            const parentItem = toItem(parent, null);
            const children = childrenOf(parent).map((child) => toItem(child, parent))
                .sort((a, b) => compareBySeverity(a.signals, b.signals) || a.taskId.localeCompare(b.taskId));
            return { parent: parentItem, children };
        }));
        const itemCounts = countsByItem(rows);
        const tasks = rows.map((row) => ({ ...row.parent, children: row.children }));

        // Quem está fazendo o quê: por ITEM (pai e subtarefa), sem indicador de sobrecarga.
        const people = new Map<string, { id: string; name: string; open: number; executing: number; standBy: number; review: number; overdue: number; completedToday: number }>();
        const personRow = (assignee: { id: string; name: string }) => {
            const row = people.get(assignee.id) || { id: assignee.id, name: assignee.name, open: 0, executing: 0, standBy: 0, review: 0, overdue: 0, completedToday: 0 };
            people.set(assignee.id, row);
            return row;
        };
        for (const item of rows.flatMap(rowItems)) {
            if (!item.counted) continue;
            for (const assignee of item.assignees) {
                if (filters.assigneeId && assignee.id !== filters.assigneeId) continue;
                const row = personRow(assignee);
                if (item.completed) { row.completedToday += 1; continue; }
                row.open += 1;
                if (item.flowStage === "iniciado" || item.flowStage === "em_processo") row.executing += 1;
                if (item.flowStage === "stand_by") row.standBy += 1;
                if (item.flowStage === "revisao") row.review += 1;
                if (item.signals.some((signal: TaskSignal) => signal.key === "overdue")) row.overdue += 1;
            }
        }

        // Clientes sem entrega há 3 dias ou mais (ou nunca).
        const lastDoneByList = new Map<string, number>();
        for (const task of completedRows) {
            if (!isCompletedTask(task) || !matchesAssignee(task)) continue;
            const listId = String(task.list_id);
            lastDoneByList.set(listId, Math.max(lastDoneByList.get(listId) || 0, Number(task.date_done)));
        }
        const openByList = new Map<string, number>();
        for (const task of openTasks) openByList.set(String(task.list_id), (openByList.get(String(task.list_id)) || 0) + 1);
        const activeClients = directory.clients.filter((client) => !filters.ownerId || client.ownerId === filters.ownerId);
        const clientRows = activeClients.map((client) => {
            const ownerLists = (directory.listsByOwner.get(client.ownerId) || []).filter((listId) =>
                !filters.listKind || resolveListKind(directory.clientByList.get(listId)?.listName) === filters.listKind);
            const lastDeliveryAt = ownerLists.reduce((max, listId) => Math.max(max, lastDoneByList.get(listId) || 0), 0) || null;
            const days = daysWithoutDelivery(lastDeliveryAt, now);
            return {
                ownerId: client.ownerId,
                clientName: client.clientName,
                lastDeliveryAt,
                daysWithoutDelivery: days,
                openTasks: ownerLists.reduce((total, listId) => total + (openByList.get(listId) || 0), 0),
                withoutDelivery: days === null || days >= 3,
            };
        });
        const clientsWithoutDelivery = clientRows
            .filter((client) => client.withoutDelivery)
            .sort((a, b) => (b.daysWithoutDelivery ?? Number.MAX_SAFE_INTEGER) - (a.daysWithoutDelivery ?? Number.MAX_SAFE_INTEGER)
                || a.clientName.localeCompare(b.clientName, "pt-BR"));

        return {
            responseVersion: 2,
            generatedAt: now,
            dueDateHistorySince: await this.firstDueDateEventAt(),
            today,
            filters: { assigneeId: filters.assigneeId || null, ownerId: filters.ownerId || null, listKind: filters.listKind || null },
            // Contagens por ITEM (pai e subtarefas visíveis).
            counts: {
                ...itemCounts,
                clientsWithoutDelivery: clientsWithoutDelivery.length,
                activeClients: activeClients.length,
                open: itemCounts.all,
                openParents: openTasks.length,
            },
            tasks,
            people: [...people.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name, "pt-BR")),
            clientsWithoutDelivery,
        };
    }

    static async clientAnalysis() {
        return this.cached(`client-analysis:${dateKey(Date.now())}`, () => this.buildClientAnalysis());
    }

    private static async buildClientAnalysis() {
        const [{ data: clients, error: clientsError }, { data: folders, error: foldersError }] = await Promise.all([
            supabase
                .from("ml_tokens")
                .select("owner_id, client_name, list_id, anuncios, pesquisa_mercado, data_inicio, data_conclusao"),
            supabase.from("clickup_folders").select("folder_id, folder_data"),
        ]);
        if (clientsError) throw clientsError;
        if (foldersError) throw foldersError;

        const folderById = new Map((folders || []).map((folder: any) => [String(folder.folder_id), folder.folder_data]));
        const allClients = (clients || []).map((client: any) => {
            const folder: any = folderById.get(String(client.list_id));
            const listIds = (folder?.lists || []).map((list: any) => String(list.id || "")).filter(Boolean);
            const cycle = getMonthlyContractCycle(client.data_inicio);
            return {
                ...client,
                listIds,
                cycleStart: cycle?.startTimestamp ?? null,
                cycleEnd: cycle?.endTimestamp ?? null,
            };
        });

        const configuredClients = allClients.filter((client: any) => client.cycleStart && client.cycleEnd && client.listIds.length);
        if (!allClients.length) return { clients: [], totals: { normal: 0, near: 0, projected: 0, reached: 0, unconfigured: 0 } };
        if (!configuredClients.length) {
            const unconfigured = allClients.map((client: any) => this.emptyClientAnalysis(client));
            return { clients: unconfigured, totals: { normal: 0, near: 0, projected: 0, reached: 0, unconfigured: unconfigured.length } };
        }
        const minStart = Math.min(...configuredClients.map((client: any) => client.cycleStart));
        const maxEnd = Math.max(...configuredClients.map((client: any) => client.cycleEnd));
        const dueTasks = await this.readTaskPages(
            (query) => query.gte("due_date", minStart).lt("due_date", maxEnd).order("due_date").order("task_id"),
            "task_id, list_id, due_date, ads_quantity, research_quantity, is_completed",
        );
        const tasksByList = new Map<string, TaskRow[]>();
        for (const task of dueTasks) {
            const listId = String(task.list_id);
            const listTasks = tasksByList.get(listId) || [];
            listTasks.push(task);
            tasksByList.set(listId, listTasks);
        }

        const analysis = allClients.map((client: any) => {
            if (!client.cycleStart || !client.cycleEnd || !client.listIds.length) return this.emptyClientAnalysis(client);
            const tasks = client.listIds.flatMap((listId: string) => tasksByList.get(listId) || []).filter((task: TaskRow) =>
                Number(task.due_date) >= client.cycleStart &&
                Number(task.due_date) < client.cycleEnd
            );
            const adsDelivered = tasks.filter((task) => task.is_completed).reduce((total, task) => total + Number(task.ads_quantity || 0), 0);
            const adsPending = tasks.filter((task) => !task.is_completed).reduce((total, task) => total + Number(task.ads_quantity || 0), 0);
            const researchDelivered = tasks.filter((task) => task.is_completed).reduce((total, task) => total + Number(task.research_quantity || 0), 0);
            const researchPending = tasks.filter((task) => !task.is_completed).reduce((total, task) => total + Number(task.research_quantity || 0), 0);
            const adsLimit = Number(client.anuncios || 0);
            const researchLimit = Number(client.pesquisa_mercado || 0);
            const ratios = [
                adsLimit > 0 ? (adsDelivered + adsPending) / adsLimit : 0,
                researchLimit > 0 ? (researchDelivered + researchPending) / researchLimit : 0,
            ];
            const utilization = Math.max(...ratios);
            const deliveredUtilization = Math.max(
                adsLimit > 0 ? adsDelivered / adsLimit : 0,
                researchLimit > 0 ? researchDelivered / researchLimit : 0,
            );
            return {
                ownerId: String(client.owner_id),
                clientName: String(client.client_name || "Cliente sem nome"),
                cycle: { from: client.cycleStart, to: client.cycleEnd },
                ads: { delivered: adsDelivered, pending: adsPending, projected: adsDelivered + adsPending, limit: adsLimit },
                research: { delivered: researchDelivered, pending: researchPending, projected: researchDelivered + researchPending, limit: researchLimit },
                utilization: Math.round(utilization * 1000) / 10,
                status: deliveredUtilization >= 1 ? "reached" : utilization >= 1 ? "projected" : utilization >= 0.8 ? "near" : "normal",
            };
        });

        const ordered = analysis.sort((a, b) => {
            if (a.status === "unconfigured" && b.status !== "unconfigured") return 1;
            if (b.status === "unconfigured" && a.status !== "unconfigured") return -1;
            return b.utilization - a.utilization || a.clientName.localeCompare(b.clientName, "pt-BR");
        });
        return {
            clients: ordered,
            totals: {
                normal: ordered.filter((client) => client.status === "normal").length,
                near: ordered.filter((client) => client.status === "near").length,
                projected: ordered.filter((client) => client.status === "projected").length,
                reached: ordered.filter((client) => client.status === "reached").length,
                unconfigured: ordered.filter((client) => client.status === "unconfigured").length,
            },
        };
    }

    private static emptyClientAnalysis(client: any) {
        return {
            ownerId: String(client.owner_id),
            clientName: String(client.client_name || "Cliente sem nome"),
            cycle: null,
            ads: { delivered: 0, pending: 0, projected: 0, limit: Number(client.anuncios || 0) },
            research: { delivered: 0, pending: 0, projected: 0, limit: Number(client.pesquisa_mercado || 0) },
            utilization: 0,
            status: "unconfigured",
        };
    }
}
