import { supabase } from "../config/supabase";
import { getClickUpWebhookQueue } from "../queues/clickupWebhookQueue";
import { ClickUpTaskStore } from "./clickupTaskStore";
import { ClickUpSyncObservability, WebhookEventHandle } from "./clickupSyncObservability";
import { OperationalControlService } from "./operationalControlService";
import { ClickUpComments } from "./clickupCommentRuntime";
import { buildClickUpUpdatePayload } from "./clickupRealtimePayload";
import { DueChange, dueChangeFromPayload } from "./delayRules";
import { OperationalDelayService } from "./operationalDelayService";

export const COMMENT_EVENTS = new Set(["taskCommentPosted", "taskCommentUpdated"]);

/** Mantém no job só os history_items de comentário (o restante do payload não é usado). */
function commentHistoryItems(payload: any) {
    return (Array.isArray(payload?.history_items) ? payload.history_items : [])
        .filter((item: any) => item?.field === "comment" || item?.comment)
        .map((item: any) => ({ field: item.field, user: item.user ? { id: item.user.id, username: item.user.username, email: item.user.email } : null, comment: item.comment || null }));
}

export interface ClickUpWebhookJob {
    eventId: number | null;
    receivedAt: number;
    event: string;
    taskId: string | null;
    newStatus?: string | null;
    commentHistoryItems?: any[];
    /** Mudança de vencimento (data anterior e nova), para a meta de atraso e o "Aprovar Tarefas". */
    dueChange?: DueChange | null;
}

export class ClickUpWebhookJobService {
    /** Avisa as telas abertas (sem conteúdo do comentário, só evento e tarefa). */
    static async broadcast(event: string, taskId: string | null, listId: string | null): Promise<void> {
        const channel = supabase.channel("clickup-events");
        try {
            await channel.httpSend("clickup-update", buildClickUpUpdatePayload(event, taskId, listId));
        } finally {
            await supabase.removeChannel(channel);
        }
    }

    static async enqueue(payload: any): Promise<WebhookEventHandle> {
        const handle = await ClickUpSyncObservability.received(payload);
        const statusChange = (payload?.history_items || []).find((item: any) => item.field === "status");
        const job: ClickUpWebhookJob = {
            eventId: handle.id,
            receivedAt: handle.startedAt,
            event: String(payload?.event || "unknown"),
            taskId: payload?.task_id ? String(payload.task_id) : null,
            newStatus: statusChange?.after?.status || null,
            ...(COMMENT_EVENTS.has(String(payload?.event)) ? { commentHistoryItems: commentHistoryItems(payload) } : {}),
            ...(payload?.task_id ? { dueChange: dueChangeFromPayload(payload, handle.startedAt) } : {}),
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
            if (COMMENT_EVENTS.has(job.event)) {
                // Comentário não muda campos da tarefa: não reconcilia a tarefa
                // (economiza API). Grava pelo payload ou busca pela trava de comentários.
                const mode = await ClickUpComments.handleWebhook(job.taskId!, job.commentHistoryItems);
                console.log(`[ClickUpWebhook] ${job.event} ${job.taskId}: comentários gravados via ${mode}.`);
                // O painel lateral da tarefa aberta recarrega os comentários do banco.
                await this.broadcast(job.event, job.taskId, null).catch((error: any) =>
                    console.warn("[ClickUpWebhook] Falha no aviso em tempo real do comentário:", error?.message));
                await ClickUpSyncObservability.finish(handle, "processed");
                return;
            }
            if (job.dueChange && job.event !== "taskDeleted") {
                // Não derruba a sincronização da tarefa se o registro do vencimento falhar.
                await OperationalDelayService.recordDueChange(job.taskId!, job.dueChange).catch((error: any) =>
                    console.error("[ClickUpWebhook] Falha ao registrar mudança de vencimento:", error?.message || error));
            }
            if (job.event === "taskDeleted") {
                listId = await ClickUpTaskStore.markDeleted(job.taskId!);
            } else {
                const task = await ClickUpTaskStore.reconcileTask(job.taskId!);
                listId = task?.list?.id ? String(task.list.id) : null;
            }

            if (job.event === "taskStatusUpdated" && job.newStatus) {
                const { error } = await supabase.from("ml_robot_tasks").update({
                    last_status: job.newStatus,
                    updated_at: new Date().toISOString(),
                }).eq("clickup_task_id", job.taskId!);
                if (error) throw error;
            }

            await OperationalControlService.invalidateCache();

            await this.broadcast(job.event, job.taskId, listId);
            await ClickUpSyncObservability.finish(handle, "processed", { listId });
        } catch (error: any) {
            await ClickUpSyncObservability.finish(handle, "failed", { error: error.message });
            throw error;
        }
    }
}
