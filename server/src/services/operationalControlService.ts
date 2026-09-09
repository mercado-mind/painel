import { supabase } from "../config/supabase";
import { getMonthlyContractCycle } from "../utils/contractCycle";

interface OperationalFilters {
    from: number;
    to: number;
}

interface TaskRow {
    task_id: string;
    list_id: string;
    list_name?: string | null;
    status: string | null;
    status_type: string | null;
    date_created: number | null;
    date_done: number | null;
    due_date: number | null;
    is_market_research?: boolean;
    task_data: any;
}

const PAGE_SIZE = 1000;
const CLOSED_STATUSES = new Set(["complete", "completed", "closed", "concluido", "concluído"]);
const brazilDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

function isClosed(task: TaskRow) {
    return Boolean(task.date_done) || task.status_type === "closed" || CLOSED_STATUSES.has(String(task.status || "").toLowerCase());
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

export class OperationalControlService {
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

    private static async clientByListId() {
        const [{ data: clients, error: clientsError }, { data: folders, error: foldersError }] = await Promise.all([
            supabase.from("ml_tokens").select("owner_id, client_name, list_id").not("list_id", "is", null),
            supabase.from("clickup_folders").select("folder_id, folder_data"),
        ]);
        if (clientsError) throw clientsError;
        if (foldersError) throw foldersError;

        const clientByFolder = new Map((clients || []).map((client: any) => [String(client.list_id), client]));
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
        return result;
    }

    static async summary(filters: OperationalFilters) {
        const now = Date.now();
        const today = dateKey(now);
        const [createdTasks, completedTasks, openTasks, clientByList] = await Promise.all([
            this.readTaskPages(
                (query) => query.gte("date_created", filters.from).lt("date_created", filters.to).order("date_created").order("task_id"),
                "task_id, list_id, list_name, status, status_type, date_created, date_done, due_date, is_market_research, task_data",
            ),
            this.readTaskPages(
                (query) => query.gte("date_done", filters.from).lt("date_done", filters.to).order("date_done").order("task_id"),
                "task_id, list_id, status, status_type, date_created, date_done, due_date, task_data",
            ),
            this.readTaskPages(
                (query) => query.is("date_done", null).order("due_date").order("task_id"),
                "task_id, list_id, name, status, status_type, date_created, date_done, due_date, task_data",
            ),
            this.clientByListId(),
        ]);

        // O controle operacional de clientes considera somente listas que pertencem
        // a uma pasta cadastrada. Listas internas do ClickUp não possuem cliente.
        const clientCreatedTasks = createdTasks.filter((task) => clientByList.has(String(task.list_id)));
        const clientCompletedTasks = completedTasks.filter((task) => clientByList.has(String(task.list_id)));
        const currentlyOpen = openTasks.filter((task) => clientByList.has(String(task.list_id)) && !isClosed(task));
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
            period: { from: filters.from, to: filters.to },
            cards: {
                completed: clientCompletedTasks.length,
                overdue: overdue.length,
                dueToday: dueToday.length,
                open: currentlyOpen.length,
                adsDelivered,
                researchDelivered,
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
        const [{ data: clients, error: clientsError }, { data: folders, error: foldersError }] = await Promise.all([
            supabase
                .from("ml_tokens")
                .select("owner_id, client_name, list_id, anuncios, pesquisa_mercado, data_inicio, data_conclusao")
                .not("list_id", "is", null),
            supabase.from("clickup_folders").select("folder_id, folder_data"),
        ]);
        if (clientsError) throw clientsError;
        if (foldersError) throw foldersError;

        const folderById = new Map((folders || []).map((folder: any) => [String(folder.folder_id), folder.folder_data]));
        const configuredClients = (clients || []).flatMap((client: any) => {
            const folder: any = folderById.get(String(client.list_id));
            const listIds = (folder?.lists || []).map((list: any) => String(list.id || "")).filter(Boolean);
            const cycle = getMonthlyContractCycle(client.data_inicio);
            if (!cycle || !listIds.length) return [];
            return [{
                ...client,
                listIds,
                cycleStart: cycle.startTimestamp,
                cycleEnd: cycle.endTimestamp,
            }];
        });

        if (!configuredClients.length) return { clients: [], totals: { near: 0, reached: 0 } };
        const minStart = Math.min(...configuredClients.map((client: any) => client.cycleStart));
        const maxEnd = Math.max(...configuredClients.map((client: any) => client.cycleEnd));
        const dueTasks = await this.readTaskPages(
            (query) => query.gte("due_date", minStart).lt("due_date", maxEnd).order("due_date").order("task_id"),
            "task_id, list_id, list_name, status, status_type, date_created, date_done, due_date, is_market_research, task_data",
        );

        const analysis = configuredClients.map((client: any) => {
            const listIds = new Set(client.listIds);
            const tasks = dueTasks.filter((task) =>
                listIds.has(String(task.list_id)) &&
                Number(task.due_date) >= client.cycleStart &&
                Number(task.due_date) < client.cycleEnd
            );
            const adTasks = tasks.filter((task) => normalizedListName(task.list_name || task.task_data?.list?.name) === "demanda anuncio");
            const researchTasks = tasks.filter((task) => task.is_market_research === true);
            const adsDelivered = adTasks.length * 3;
            const researchDelivered = researchTasks.reduce((total, task) => total + researchQuantity(task), 0);
            const adsLimit = Number(client.anuncios || 0);
            const researchLimit = Number(client.pesquisa_mercado || 0);
            const ratios = [
                adsLimit > 0 ? adsDelivered / adsLimit : 0,
                researchLimit > 0 ? researchDelivered / researchLimit : 0,
            ];
            const utilization = Math.max(...ratios);
            return {
                ownerId: String(client.owner_id),
                clientName: String(client.client_name || "Cliente sem nome"),
                cycle: { from: client.cycleStart, to: client.cycleEnd },
                ads: { delivered: adsDelivered, limit: adsLimit },
                research: { delivered: researchDelivered, limit: researchLimit },
                utilization: Math.round(utilization * 1000) / 10,
                status: utilization >= 1 ? "reached" : utilization >= 0.8 ? "near" : "normal",
            };
        });

        const relevant = analysis
            .filter((client) => client.status !== "normal")
            .sort((a, b) => b.utilization - a.utilization);
        return {
            clients: relevant,
            totals: {
                near: relevant.filter((client) => client.status === "near").length,
                reached: relevant.filter((client) => client.status === "reached").length,
            },
        };
    }
}
