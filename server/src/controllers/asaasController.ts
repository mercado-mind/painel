import { Request, Response } from "express";
import { SubscriptionService } from "../services/subscriptionService";

export class AsaasController {
    /**
     * Retorna o status da assinatura do usuário logado
     */
    async getStatus(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const subscription = await SubscriptionService.getUserSubscription(userId);

            res.json({ subscription: subscription || { tier: 'free', status: 'active' } });
        } catch (error: any) {
            res.status(500).json({ error: error.message });
        }
    }

    /**
     * Inicia o processo de checkout
     */
    async createCheckout(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const checkoutData = await SubscriptionService.createCheckout(userId, {
                ...req.body,
                remoteIp: req.ip
            });

            res.json(checkoutData);
        } catch (error: any) {
            console.error("[AsaasController] Erro no checkout:", error);
            res.status(500).json({ error: error.message });
        }
    }

    /**
     * Inicia o processo de checkout avulso para recarga de créditos de fotos
     */
    async createRecharge(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const checkoutData = await SubscriptionService.createRecharge(userId, {
                ...req.body,
                remoteIp: req.ip
            });

            res.json(checkoutData);
        } catch (error: any) {
            console.error("[AsaasController] Erro no checkout de recarga:", error);
            res.status(500).json({ error: error.message });
        }
    }

    async checkPaymentStatus(req: Request, res: Response) {
        try {
            const { id } = req.params;
            const result = await SubscriptionService.processRechargePayment(id);
            res.json(result);
        } catch (error: any) {
            res.status(500).json({ error: error.message });
        }
    }

    /**
     * Webhook público para receber notificações do Asaas
     */
    async handleWebhook(req: Request, res: Response) {
        try {
            // Validação de Segurança do Asaas
            const asaasToken = req.headers['asaas-access-token'];
            const secretToken = process.env.ASAAS_WEBHOOK_TOKEN;

            if (secretToken && asaasToken !== secretToken) {
                console.warn("[AsaasController] Tentativa de webhook com token inválido");
                return res.status(401).send("Unauthorized");
            }

            await SubscriptionService.handleWebhook(req.body);
            res.status(200).send("OK");
        } catch (error: any) {
            console.error("[AsaasController] Erro no Webhook:", error);
            res.status(500).send("Internal Server Error");
        }
    }

    /**
     * Retorna info de faturamento e faturas
     */
    async getBilling(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const data = await SubscriptionService.getBillingInfo(userId);
            res.json(data);
        } catch (error: any) {
            res.status(500).json({ error: error.message });
        }
    }

    /**
     * Atualiza o cartão de crédito
     */
    async updateCard(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const data = await SubscriptionService.updatePaymentMethod(userId, {
                ...req.body,
                remoteIp: req.ip
            });
            res.json(data);
        } catch (error: any) {
            res.status(500).json({ error: error.message });
        }
    }

    /**
     * Cancela a assinatura (Interrompe renovação)
     */
    async cancelSubscription(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const result = await SubscriptionService.cancelSubscription(userId);
            res.json(result);
        } catch (error: any) {
            res.status(500).json({ error: error.message });
        }
    }
}
