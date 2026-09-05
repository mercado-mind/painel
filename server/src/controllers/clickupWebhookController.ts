import { Request, Response } from "express";
import { ClickUpWebhookJobService } from "../services/clickupWebhookJobService";
import { isValidClickUpWebhook } from "../utils/clickupWebhookSecurity";

export class ClickUpWebhookController {
    async handleWebhook(req: Request, res: Response) {
        try {
            if (!isValidClickUpWebhook(req)) {
                console.warn("[ClickUpWebhook] Assinatura invalida.");
                return res.status(401).json({ error: "Invalid webhook signature" });
            }

            const payload = req.body;
            console.log(`[ClickUpWebhook] Evento recebido: ${payload?.event} para a tarefa ${payload?.task_id}`);
            await ClickUpWebhookJobService.enqueue(payload);
            return res.json({ success: true, queued: true });
        } catch (error: any) {
            console.error("[ClickUpWebhook] Falha ao aceitar evento:", error);
            return res.status(500).json({ error: "Internal Server Error" });
        }
    }
}
