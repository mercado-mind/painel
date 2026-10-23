import { supabase } from "../config/supabase";
import { describeCommentPayload } from "./clickupCommentService";

export interface WebhookEventHandle {
    id: number | null;
    startedAt: number;
}

export class ClickUpSyncObservability {
    static async received(payload: any): Promise<WebhookEventHandle> {
        const startedAt = Date.now();
        try {
            const { data, error } = await supabase
                .from("clickup_webhook_events")
                .insert({
                    event_type: String(payload?.event || "unknown"),
                    task_id: payload?.task_id ? String(payload.task_id) : null,
                    webhook_id: payload?.webhook_id ? String(payload.webhook_id) : null,
                    status: "received",
                    metadata: {
                        history_items: Array.isArray(payload?.history_items) ? payload.history_items.length : 0,
                        // Só o formato (complete/partial/none), nunca o texto do comentário.
                        ...(String(payload?.event || "").startsWith("taskComment")
                            ? { comment_payload: describeCommentPayload(payload?.history_items) }
                            : {}),
                    },
                })
                .select("id")
                .maybeSingle();
            if (error) throw error;
            return { id: data?.id ?? null, startedAt };
        } catch (error: any) {
            // Observabilidade nunca pode derrubar o webhook durante uma implantacao
            // em que a migration ainda nao tenha sido aplicada.
            console.warn("[ClickUpWebhook] Falha ao registrar recebimento:", error.message);
            return { id: null, startedAt };
        }
    }

    static async finish(handle: WebhookEventHandle, status: "processed" | "failed", details: {
        listId?: string | null;
        error?: string | null;
    } = {}): Promise<void> {
        if (!handle.id) return;
        const { error } = await supabase
            .from("clickup_webhook_events")
            .update({
                status,
                list_id: details.listId || null,
                error_message: details.error || null,
                processed_at: new Date().toISOString(),
                duration_ms: Math.max(0, Date.now() - handle.startedAt),
            })
            .eq("id", handle.id);
        if (error) console.warn("[ClickUpWebhook] Falha ao finalizar evento:", error.message);
    }
}
