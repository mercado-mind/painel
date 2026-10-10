import { supabase } from "../config/supabase";
import { ClickUpService, ClickUpTask, ClickUpTaskMode, MARKET_RESEARCH_TAG } from "./clickupService";
import { LockService } from "../utils/lock";

const WRITE_BATCH_SIZE = 500;

function isMarketResearch(task: ClickUpTask): boolean {
    return task.tags?.some((tag: any) =>
        String(tag.name || "").toLowerCase().includes(MARKET_RESEARCH_TAG)
    ) === true;
}

const CLOSED_STATUSES = new Set(["complete", "completed", "closed", "concluido", "concluÃ­do"]);

function normalizeText(value: unknown): string {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

function taskIsCompleted(task: ClickUpTask): boolean {
    return Boolean(task.date_done) || task.status?.type === "closed" || CLOSED_STATUSES.has(String(task.status?.status || "").toLowerCase());
}

function taskResearchQuantity(task: ClickUpTask): number {
    if (!isMarketResearch(task)) return 0;
    const field = task.custom_fields?.find((item: any) => item.name === "Qntd de produto");
    const value = Number.parseInt(String(field?.value ?? "0"), 10);
    return Number.isFinite(value) && value > 0 ? value : 0;
}

function toRow(task: ClickUpTask) {
    return {
        task_id: String(task.id),
        list_id: String(task.list?.id || ""),
        list_name: task.list?.name || null,
        parent_id: task.parent ? String(task.parent) : null,
        name: task.name || "Sem título",
        status: task.status?.status || null,
        status_type: task.status?.type || null,
        status_color: task.status?.color || null,
        date_created: task.date_created ? Number(task.date_created) : null,
        date_done: task.date_done ? Number(task.date_done) : null,
        due_date: task.due_date ? Number(task.due_date) : null,
        is_market_research: isMarketResearch(task),
        ads_quantity: !task.parent && normalizeText(task.list?.name) === "demanda anuncio" ? 3 : 0,
        research_quantity: !task.parent ? taskResearchQuantity(task) : 0,
        is_completed: taskIsCompleted(task),
        assignee_ids: (task.assignees || []).map((assignee: any) => String(assignee.id)).filter(Boolean),
        task_data: task,
        clickup_updated_at: task.date_updated ? Number(task.date_updated) : null,
        synced_at: new Date().toISOString(),
        deleted_at: null,
    };
}

export class ClickUpTaskStore {
    static async getParentTasksForSummary(
        listIds: string[],
        dateCreatedGt?: number,
        dateCreatedLt?: number,
    ): Promise<ClickUpTask[]> {
        const uniqueListIds = [...new Set(listIds.filter(Boolean))];
        if (uniqueListIds.length === 0) return [];

        const pageSize = 1000;
        const tasks: ClickUpTask[] = [];
        for (let from = 0; ; from += pageSize) {
            let query = supabase
                .from("clickup_tasks")
                .select("task_data")
                .in("list_id", uniqueListIds)
                .is("deleted_at", null)
                .is("parent_id", null)
                .order("date_created", { ascending: false })
                .range(from, from + pageSize - 1);
            if (dateCreatedGt) query = query.gte("date_created", dateCreatedGt);
            if (dateCreatedLt) query = query.lt("date_created", dateCreatedLt);

            const { data, error } = await query;
            if (error) throw error;
            tasks.push(...(data || []).map((row: any) => row.task_data as ClickUpTask));
            if ((data || []).length < pageSize) break;
        }
        return tasks;
    }

    static async areListsSeeded(listIds: string[]): Promise<boolean> {
        const uniqueListIds = [...new Set(listIds.filter(Boolean))];
        if (uniqueListIds.length === 0) return false;

        const { data, error } = await supabase
            .from("clickup_task_sync_state")
            .select("list_id")
            .in("list_id", uniqueListIds);
        if (error) throw error;
        return new Set((data || []).map((row: any) => row.list_id)).size === uniqueListIds.length;
    }

    static async upsertTasks(tasks: ClickUpTask[]): Promise<void> {
        const rows = tasks
            .filter((task) => task?.id && task?.list?.id)
            .map(toRow);

        for (let index = 0; index < rows.length; index += WRITE_BATCH_SIZE) {
            const { error } = await supabase
                .from("clickup_tasks")
                .upsert(rows.slice(index, index + WRITE_BATCH_SIZE), { onConflict: "task_id" });
            if (error) throw error;
        }
    }

    static async seedLists(listIds: string[]): Promise<void> {
        for (const listId of [...new Set(listIds.filter(Boolean))]) {
            try {
                const tasks = await ClickUpService.getAllTasksFromLists([listId], undefined, "all");
                await this.upsertTasks(tasks);

                const now = new Date().toISOString();
                const { error: stateError } = await supabase
                    .from("clickup_task_sync_state")
                    .upsert({
                        list_id: listId,
                        initial_sync_completed_at: now,
                        last_reconciled_at: now,
                        task_count: tasks.length,
                        last_error: null,
                        updated_at: now,
                    }, { onConflict: "list_id" });
                if (stateError) throw stateError;
            } catch (error: any) {
                console.error(`[ClickUpTaskStore] Falha ao popular lista ${listId}:`, error.message);
                throw error;
            }
        }
    }

    static async ensureListsSeeded(listIds: string[]): Promise<boolean> {
        if (await this.areListsSeeded(listIds)) return true;

        const lease = await LockService.acquireLease(
            `clickup-initial-sync:${[...new Set(listIds)].sort().join(':')}`,
            300,
        );
        if (lease) {
            try {
                if (!await this.areListsSeeded(listIds)) await this.seedLists(listIds);
                return false;
            } finally {
                await LockService.releaseLease(lease);
            }
        }

        for (let attempt = 0; attempt < 60; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            if (await this.areListsSeeded(listIds)) return true;
        }
        throw new Error("A sincronização inicial das tarefas ainda está em andamento");
    }

    static async getTasks(
        listIds: string[],
        dateCreatedGt?: number,
        dateCreatedLt?: number,
        mode: ClickUpTaskMode = "all",
        page?: number,
        limit?: number,
    ): Promise<{ tasks: ClickUpTask[]; hasMore: boolean }> {
        const paginated = typeof page === "number" || typeof limit === "number";
        const safePage = Math.max(0, Number(page || 0));
        const safeLimit = Math.min(Math.max(1, Number(limit || 100)), 100);

        const applyFilters = (query: any, includeMode = true) => {
            if (dateCreatedGt) query = query.gte("date_created", dateCreatedGt);
            if (dateCreatedLt) query = query.lt("date_created", dateCreatedLt);
            if (includeMode && mode === "regular") query = query.eq("is_market_research", false);
            if (includeMode && mode === "market_research") query = query.eq("is_market_research", true);
            return query;
        };

        let query = supabase
            .from("clickup_tasks")
            .select("task_data")
            .in("list_id", [...new Set(listIds)])
            .is("deleted_at", null)
            .order("date_created", { ascending: false });
        query = applyFilters(query);
        if (paginated) {
            // Pagina por demandas-pai. Depois carrega todas as subtarefas dos pais
            // retornados, evitando cortar uma hierarquia entre duas paginas.
            query = query.is("parent_id", null);
            const start = safePage * safeLimit;
            query = query.range(start, start + safeLimit);
        }

        const { data, error } = await query;
        if (error) throw error;
        const rows = data || [];
        const parentRows = rows.slice(0, paginated ? safeLimit : rows.length);
        if (paginated && parentRows.length > 0) {
            const parentIds = parentRows.map((row: any) => String(row.task_data?.id || "")).filter(Boolean);
            let childrenQuery = supabase
                .from("clickup_tasks")
                .select("task_data")
                .in("list_id", [...new Set(listIds)])
                .in("parent_id", parentIds)
                .is("deleted_at", null)
                .order("date_created", { ascending: true });
            const { data: children, error: childrenError } = await childrenQuery;
            if (childrenError) throw childrenError;
            return {
                tasks: [...parentRows, ...(children || [])].map((row: any) => row.task_data as ClickUpTask),
                hasMore: rows.length > safeLimit,
            };
        }
        return {
            tasks: parentRows.map((row: any) => row.task_data as ClickUpTask),
            hasMore: paginated && rows.length > safeLimit,
        };
    }

    static async getTaskById(taskId: string, allowedListIds?: string[]): Promise<ClickUpTask | null> {
        let query = supabase
            .from("clickup_tasks")
            .select("task_data")
            .eq("task_id", taskId)
            .is("deleted_at", null);
        if (allowedListIds) {
            if (allowedListIds.length === 0) return null;
            query = query.in("list_id", [...new Set(allowedListIds)]);
        }

        const { data, error } = await query.maybeSingle();
        if (error) throw error;
        return data?.task_data as ClickUpTask || null;
    }

    static async reconcileTask(taskId: string): Promise<ClickUpTask | null> {
        const task = await ClickUpService.getTask(taskId);
        if (!task) {
            // Eventos antigos podem sobreviver a uma exclusao no ClickUp.
            // Refletir o 404 localmente evita retries infinitos do backlog.
            await this.markDeleted(taskId);
            return null;
        }
        const normalized = ClickUpService.normalizeTask(task);
        await this.upsertTasks([normalized]);
        return normalized;
    }

    static async markDeleted(taskId: string): Promise<string | null> {
        const { data, error } = await supabase
            .from("clickup_tasks")
            .update({ deleted_at: new Date().toISOString(), synced_at: new Date().toISOString() })
            .eq("task_id", taskId)
            .select("list_id")
            .maybeSingle();
        if (error) throw error;
        return data?.list_id || null;
    }
}
