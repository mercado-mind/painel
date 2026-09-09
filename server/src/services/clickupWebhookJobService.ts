import { supabase } from "../config/supabase";
import { getClickUpWebhookQueue } from "../queues/clickupWebhookQueue";
import { ClickUpTaskStore } from "./clickupTaskStore";
import { ClickUpSyncObservability, WebhookEventHandle } from "./clickupSyncObservability";
import { OperationalControlService } from "./operationalControlService";

export interface ClickUpWebhookJob {
    eventId: number | null;
    receivedAt: number;
    event: string;
    taskId: string | null;
    newStatus?: string | null;
}

export class ClickUpWebhookJobService {
    static async enqueue(payload: any): Promise<WebhookEventHandle> {
        const handle = await ClickUpSyncObservability.received(payload);
        const statusChange = (payload?.history_items || []).find((item: any) => item.field === "status");
        const job: ClickUpWebhookJob = {
            eventId: handle.id,
            receivedAt: handle.startedAt,
            event: String(payload?.event || "unknown"),
            taskId: payload?.task_id ? String(payload.task_id) : null,
            newStatus: statusChange?.after?.status || null,
        };
        if (!job.taskId) {
            await ClickUpSyncObservability.finish(handle, "processed");
            return handle;
        }
        // Eventos repetidos sao seguros: reconciliar e fazer upsert e idempotente.
        // Cada entrega conserva seu proprio registro para diagnosticar retries.
        try {
            await getClickUpWebhookQueue().add("CLICKUP_WEBHOOK", job);
        } catch (error: any) {
            await ClickUpSyncObservability.finish(handle, "failed", { error: `Falha ao enfileirar: ${error.message}` });
            throw error;
        }
        return handle;
    }

    static async process(job: ClickUpWebhookJob): Promise<void> {
        const handle = { id: job.eventId, startedAt: job.receivedAt };
        try {
            let listId: string | null = null;
            if (job.event === "taskDeleted") {
                listId = await ClickUpTaskStore.markDeleted(job.taskId!);
            } else {
                const task = await ClickUpTaskStore.reconcileTask(job.taskId!);
                listId = task.list?.id ? String(task.list.id) : null;
            }

            if (job.event === "taskStatusUpdated" && job.newStatus) {
                const { error } = await supabase.from("ml_robot_tasks").update({
                    last_status: job.newStatus,
                    updated_at: new Date().toISOString(),
                }).eq("clickup_task_id", job.taskId!);
                if (error) throw error;
            }

            await OperationalControlService.invalidateCache();

            const channel = supabase.channel("clickup-events");
            try {
                await channel.send({
                    type: "broadcast",
                    event: "clickup-update",
                    payload: { event: job.event, task_id: job.taskId, list_id: listId, timestamp: new Date().toISOString() },
                });
            } finally {
                await supabase.removeChannel(channel);
            }
            await ClickUpSyncObservability.finish(handle, "processed", { listId });
        } catch (error: any) {
            await ClickUpSyncObservability.finish(handle, "failed", { error: error.message });
            throw error;
        }
    }
}
