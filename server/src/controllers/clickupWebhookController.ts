import { Request, Response } from "express";
import { supabase } from "../config/supabase";
import { logSystemEvent } from "../utils/logger";
import { ClickUpTaskStore } from "../services/clickupTaskStore";
import { isValidClickUpWebhook } from "../utils/clickupWebhookSecurity";

export class ClickUpWebhookController {
    
    async handleWebhook(req: Request, res: Response) {
        try {
            if (!isValidClickUpWebhook(req)) return res.status(401).json({ error: "Invalid webhook signature" });
            const payload = req.body;
            const event = payload.event;
            const taskId = payload.task_id;

            console.log(`[ClickUpWebhook] Evento recebido: ${event} para a tarefa ${taskId}`);

            if (taskId) {
                if (event === 'taskDeleted') {
                    await ClickUpTaskStore.markDeleted(String(taskId));
                } else {
                    await ClickUpTaskStore.reconcileTask(String(taskId));
                }
            }

            if (event === 'taskStatusUpdated') {
                const historyItems = payload.history_items || [];
                // Procuramos especificamente pela mudança de status no histórico
                const statusChange = historyItems.find((h: any) => h.field === 'status');

                if (statusChange && statusChange.after && statusChange.after.status) {
                    const newStatus = statusChange.after.status;
                    
                    console.log(`[ClickUpWebhook] Sincronizando status: Tarefa ${taskId} -> ${newStatus}`);

                    // Atualiza o banco de dados
                    const { error } = await supabase
                        .from('ml_robot_tasks')
                        .update({ 
                            last_status: newStatus,
                            updated_at: new Date().toISOString()
                        })
                        .eq('clickup_task_id', taskId);

                    if (error) {
                        console.error(`[ClickUpWebhook] Erro ao atualizar banco para tarefa ${taskId}:`, error.message);
                        // Não retornamos 500 para o ClickUp não ficar tentando reenviar em caso de erro de DB
                        return res.json({ success: false, error: error.message });
                    }

                    await logSystemEvent("info", `[ClickUp Webhook] Tarefa ${taskId} movida para "${newStatus}"`, { taskId, newStatus });
                }
            }

            // O ClickUp espera um 200 OK rápido
            return res.json({ success: true });

        } catch (error: any) {
            console.error("[ClickUpWebhook] Fatal Error:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }
}
