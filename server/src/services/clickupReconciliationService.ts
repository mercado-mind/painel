import { supabase } from "../config/supabase";
import { ClickUpService, ClickUpTask } from "./clickupService";
import { ClickUpTaskStore } from "./clickupTaskStore";
import { ClickUpFolderStore } from "./clickupFolderStore";

interface ReconciliationOptions {
    dryRun?: boolean;
    listIds?: string[];
}

interface ListTarget {
    listId: string;
    ownerId: string | null;
    clientName: string | null;
}

interface ListReport {
    list_id: string;
    owner_id: string | null;
    client_name: string | null;
    clickup_count: number;
    database_count: number;
    missing_in_database: string[];
    divergent: string[];
    missing_in_clickup: string[];
    inserted: number;
    updated: number;
    error?: string;
}

const comparableTask = (task: any) => JSON.stringify({
    list: String(task?.list?.id || ""),
    parent: task?.parent ? String(task.parent) : null,
    name: task?.name || "",
    status: task?.status?.status || null,
    statusType: task?.status?.type || null,
    dateUpdated: task?.date_updated ? Number(task.date_updated) : null,
    dateDone: task?.date_done ? Number(task.date_done) : null,
    dueDate: task?.due_date ? Number(task.due_date) : null,
});

export class ClickUpReconciliationService {
    private static async targets(onlyListIds?: string[]): Promise<ListTarget[]> {
        const { data: clients, error: clientsError } = await supabase
            .from("ml_tokens")
            .select("owner_id, client_name, list_id")
            .not("list_id", "is", null);
        if (clientsError) throw clientsError;

        const folderIds = [...new Set((clients || []).map((client: any) => String(client.list_id)).filter(Boolean))];
        if (folderIds.length === 0) return [];
        const { data: folders, error: foldersError } = await supabase
            .from("clickup_folders")
            .select("folder_id, folder_data")
            .in("folder_id", folderIds);
        if (foldersError) throw foldersError;

        const clientByFolder = new Map((clients || []).map((client: any) => [String(client.list_id), client]));
        const targets = new Map<string, ListTarget>();
        (folders || []).forEach((folder: any) => {
            const client: any = clientByFolder.get(String(folder.folder_id));
            (folder.folder_data?.lists || []).forEach((list: any) => {
                const listId = String(list.id || "");
                if (!listId || (onlyListIds?.length && !onlyListIds.includes(listId))) return;
                targets.set(listId, {
                    listId,
                    ownerId: client?.owner_id ? String(client.owner_id) : null,
                    clientName: client?.client_name || null,
                });
            });
        });
        return [...targets.values()];
    }

    static async run(options: ReconciliationOptions = {}) {
        const dryRun = options.dryRun !== false;
        // Atualiza primeiro o catálogo de pastas. Sem isso, clientes criados
        // depois da primeira carga ficariam invisíveis para a reconciliação.
        await ClickUpFolderStore.refreshFolders();
        const targets = await this.targets(options.listIds);
        const { data: run, error: runError } = await supabase
            .from("clickup_reconciliation_runs")
            .insert({ mode: dryRun ? "dry_run" : "apply", status: "running", lists_total: targets.length })
            .select("id")
            .single();
        if (runError) throw runError;

        const reports: ListReport[] = [];
        let totals = {
            clickup_tasks: 0,
            database_tasks: 0,
            missing_in_database: 0,
            divergent_tasks: 0,
            missing_in_clickup: 0,
            inserted_tasks: 0,
            updated_tasks: 0,
        };

        for (const target of targets) {
            try {
                const clickupTasks = await ClickUpService.getAllTasksFromLists([target.listId], undefined, "all");
                const { data: databaseRows, error } = await supabase
                    .from("clickup_tasks")
                    .select("task_id, task_data")
                    .eq("list_id", target.listId)
                    .is("deleted_at", null);
                if (error) throw error;

                const clickupById = new Map(clickupTasks.map((task) => [String(task.id), task]));
                const databaseById = new Map((databaseRows || []).map((row: any) => [String(row.task_id), row.task_data]));
                const missing = clickupTasks.filter((task) => !databaseById.has(String(task.id)));
                const divergent = clickupTasks.filter((task) => {
                    const stored = databaseById.get(String(task.id));
                    return stored && comparableTask(task) !== comparableTask(stored);
                });
                const missingInClickUp = [...databaseById.keys()].filter((taskId) => !clickupById.has(taskId));

                if (!dryRun) {
                    await ClickUpTaskStore.upsertTasks([...missing, ...divergent] as ClickUpTask[]);
                    const now = new Date().toISOString();
                    const { error: stateError } = await supabase
                        .from("clickup_task_sync_state")
                        .upsert({
                            list_id: target.listId,
                            initial_sync_completed_at: now,
                            last_reconciled_at: now,
                            task_count: clickupTasks.length,
                            last_error: null,
                            updated_at: now,
                        }, { onConflict: "list_id" });
                    if (stateError) throw stateError;
                }

                reports.push({
                    list_id: target.listId,
                    owner_id: target.ownerId,
                    client_name: target.clientName,
                    clickup_count: clickupTasks.length,
                    database_count: databaseRows?.length || 0,
                    missing_in_database: missing.map((task) => String(task.id)),
                    divergent: divergent.map((task) => String(task.id)),
                    missing_in_clickup: missingInClickUp,
                    inserted: dryRun ? 0 : missing.length,
                    updated: dryRun ? 0 : divergent.length,
                });
                totals.clickup_tasks += clickupTasks.length;
                totals.database_tasks += databaseRows?.length || 0;
                totals.missing_in_database += missing.length;
                totals.divergent_tasks += divergent.length;
                totals.missing_in_clickup += missingInClickUp.length;
                if (!dryRun) {
                    totals.inserted_tasks += missing.length;
                    totals.updated_tasks += divergent.length;
                }
            } catch (error: any) {
                reports.push({
                    list_id: target.listId,
                    owner_id: target.ownerId,
                    client_name: target.clientName,
                    clickup_count: 0,
                    database_count: 0,
                    missing_in_database: [],
                    divergent: [],
                    missing_in_clickup: [],
                    inserted: 0,
                    updated: 0,
                    error: error.message,
                });
                await supabase.from("clickup_task_sync_state").update({
                    last_error: error.message,
                    updated_at: new Date().toISOString(),
                }).eq("list_id", target.listId);
            }

            await supabase.from("clickup_reconciliation_runs").update({
                lists_completed: reports.length,
                ...totals,
                report: reports,
                updated_at: new Date().toISOString(),
            }).eq("id", run.id);
        }

        const errors = reports.filter((report) => report.error);
        const finalStatus = errors.length ? "completed_with_errors" : "completed";
        const { error: finishError } = await supabase.from("clickup_reconciliation_runs").update({
            status: finalStatus,
            lists_completed: reports.length,
            ...totals,
            report: reports,
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        }).eq("id", run.id);
        if (finishError) throw finishError;
        return { runId: run.id, mode: dryRun ? "dry_run" : "apply", status: finalStatus, totals, reports };
    }
}
