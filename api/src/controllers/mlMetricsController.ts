import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLMetricsService } from "../services/mlMetricsService";

export class MLMetricsController {

    async getMetrics(req: AuthenticatedRequest, res: Response) {
        try {
            const { date_from, date_to, owner_id } = req.query;

            if (!date_from || !date_to) {
                return res.status(400).json({ error: "Parâmetros date_from e date_to são obrigatórios." });
            }

            // 1. Obter tokens válidos
            let targetId = owner_id as string;

            if (targetId === "todos") {
                return res.status(400).json({ error: "Por favor, selecione um cliente específico para visualizar as métricas." });
            }

            // Se não houver targetId, tentar resolver para o cliente logado
            if (!targetId) {
                const { supabase } = await import("../config/supabase");
                const { data: roleData } = await supabase
                    .from('user_roles')
                    .select('role, linked_owner_id')
                    .eq('user_id', req.user!.id)
                    .single();

                if (roleData?.role === 'cliente' && roleData.linked_owner_id) {
                    targetId = roleData.linked_owner_id;
                } else {
                    targetId = req.user!.id;
                }
            }

            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(req.user!.id, targetId);

            // 2. Buscar Métricas
            const metrics = await MLMetricsService.getMetrics(
                accessToken,
                mlUserId,
                date_from as string,
                date_to as string
            );

            // 3. Opcional: Buscar dados de Billing se necessário
            // const billing = await MLMetricsService.getBillingMetrics(accessToken, mlUserId);

            return res.json(metrics);
        } catch (error: any) {
            console.error("Erro no MLMetricsController:", error.message);
            return res.status(500).json({
                error: error.message || "Falha ao buscar métricas do Mercado Livre."
            });
        }
    }

    async getAdsMetrics(req: AuthenticatedRequest, res: Response) {
        console.log(`[MLMetricsController] getAdsMetrics request query:`, req.query);
        try {
            const { date_from, date_to, owner_id, campaign_id } = req.query;

            if (!date_from || !date_to) {
                return res.status(400).json({ error: "Parâmetros date_from e date_to são obrigatórios." });
            }

            let targetId = owner_id as string;
            if (!targetId || targetId === "todos") {
                return res.status(400).json({ error: "Selecione um cliente para ver os anúncios." });
            }

            console.log(`[MLMetricsController] Getting token for owner: ${targetId}`);
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(req.user!.id, targetId);

            console.log(`[MLMetricsController] Fetching ads for campaign: ${campaign_id}`);
            const ads = await MLMetricsService.getAdsMetricsExtended(
                accessToken,
                date_from as string,
                date_to as string,
                campaign_id as string
            );

            console.log(`[MLMetricsController] Success, returning ${ads?.length || 0} ads`);
            return res.json(ads);
        } catch (error: any) {
            console.error("Erro no MLMetricsController [getAdsMetrics]:", error);
            return res.status(500).json({
                error: error.message || "Falha ao buscar anúncios do Mercado Livre."
            });
        }
    }
}
