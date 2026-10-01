import { supabase } from "../config/supabase";
import { getMonthlyContractCycle } from "../utils/contractCycle";
import { redis } from "../config/redis";
import { QUEUE_NAMESPACE } from "../queues/queueNames";

interface OperationalFilters {
    from: number;
    to: number;
    assigneeId?: string;
    ownerId?: string;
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
        if (!ownerIds.length) return { clientByList: new Map<string, { ownerId: string; clientName: string }>(), clients: [] };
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
        const result = new Map<string, { ownerId: string; clientName: string }>();
        for (const folder of folders || []) {
            const client: any = clientByFolder.get(String(folder.folder_id));
            if (!client) continue;
            for (const list of folder.folder_data?.lists || []) {
                if (!list?.id) continue;
                result.set(String(list.id), {
                    ownerId: String(client.owner_id),
                    clientName: String(client.client_name || "Cliente sem nome"),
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
        };
    }

    static async summary(filters: OperationalFilters) {
        const scope = `summary:v2:${dateKey(Date.now())}:${filters.from}:${filters.to}:${filters.assigneeId || "all"}:${filters.ownerId || "all"}`;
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

        const clientByList = filters.ownerId
            ? new Map([...directory.clientByList].filter(([, client]) => client.ownerId === filters.ownerId))
            : directory.clientByList;

        // O controle operacional de clientes considera somente listas que pertencem
        // a uma pasta cadastrada. Listas internas do ClickUp não possuem cliente.
        const clientCreatedTasks = createdTasks.filter((task) => clientByList.has(String(task.list_id)));
        const clientCompletedTasks = completedTasks.filter((task) => clientByList.has(String(task.list_id)));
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
            period: { from: filters.from, to: filters.to, assigneeId: filters.assigneeId || null, ownerId: filters.ownerId || null },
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
                overdue: overdue.slice(0, 20).map(attentionTask),
                dueToday: dueToday.slice(0, 20).map(attentionTask),
                open: currentlyOpen.slice(0, 20).map(attentionTask),
            },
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
