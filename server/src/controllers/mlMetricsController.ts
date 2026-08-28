import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLMetricsService } from "../services/mlMetricsService";
import { runOperationShadow } from "../ml/telemetry/operationShadow";
import { createHash } from "node:crypto";
import { distributedSingleFlight } from "../utils/distributedSingleFlight";

export class MLMetricsController {

    async getMetrics(req: AuthenticatedRequest, res: Response) {
        try {
            const { date_from, date_to, owner_id } = req.query;

            if (!date_from || !date_to) {
                return res.status(400).json({ error: "Parâmetros date_from e date_to são obrigatórios." });
            }

            // 1. Obter tokens válidos
            let targetId = owner_id as string;
            const { supabase } = await import("../config/supabase.js");
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', req.user!.id)
                .single();

            const isStaff = roleData?.role === 'admin' || roleData?.role === 'funcionario';
            const isAnyClient = roleData?.role === 'cliente' || roleData?.role === 'cliente_saas';

            // se for cliente, ele SÓ pode ver as contas vinculadas a ele
            if (isAnyClient) {
                if (!roleData.linked_owner_id) {
                    return res.status(403).json({ error: "Você não tem nenhuma conta vinculada." });
                }

                // Se o targetId foi fornecido manualmente ou veio do localStorage do admin anterior
                if (targetId && targetId !== roleData.linked_owner_id) {
                    // Verificar se o targetId fornecido é na verdade um ID (UUID) de uma conta que pertence ao linked_owner_id
                    const { data: checkToken } = await supabase
                        .from('ml_tokens')
                        .select('id')
                        .eq('owner_id', roleData.linked_owner_id)
                        .or(`id.eq.${targetId},owner_id.eq.${targetId}`)
                        .limit(1);

                    if (!checkToken || checkToken.length === 0) {
                        // Log security warning removed for production
                        // Forçar o targetId correto para o cliente
                        targetId = roleData.linked_owner_id;
                    }
                } else if (!targetId) {
                    targetId = roleData.linked_owner_id;
                }
            }

            if (!targetId || targetId === "todos") {
                return res.status(400).json({ error: "Por favor, selecione um cliente específico para visualizar as métricas." });
            }

            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(req.user!.id, targetId);

            // 2. Buscar Métricas
            const dateFrom = date_from as string;
            const dateTo = date_to as string;
            const singleFlightKey = createHash("sha256")
                .update(`${mlUserId}:${dateFrom}:${dateTo}`)
                .digest("hex");
            const { value: metrics, source } = await distributedSingleFlight(
                `metrics:${singleFlightKey}`,
                () => runOperationShadow(
                    'METRICS_REFRESH',
                    { dateFrom, dateTo },
                    () => MLMetricsService.getMetrics(
                        accessToken,
                        mlUserId,
                        dateFrom,
                        dateTo
                    ),
                ),
                {
                    lockTtlSeconds: 90,
                    // Janela curta: absorve duplicatas sem transformar o botão
                    // de atualização manual em uma leitura de cache prolongada.
                    resultTtlSeconds: 30,
                    waitTimeoutMs: 30_000,
                },
            );

            res.setHeader("x-metrics-source", source);
            return res.json(metrics);
        } catch (error: any) {
            console.error("Erro no MLMetricsController:", error.message);
            const status = error?.code === "SINGLE_FLIGHT_TIMEOUT" ? 409 : 500;
            return res.status(status).json({
                error: error.message || "Falha ao buscar métricas do Mercado Livre."
            });
        }
    }

    async getAdsMetrics(req: AuthenticatedRequest, res: Response) {
        
        try {
            const { date_from, date_to, owner_id, campaign_id } = req.query;

            if (!date_from || !date_to) {
                return res.status(400).json({ error: "Parâmetros date_from e date_to são obrigatórios." });
            }

            let targetId = owner_id as string;

            const { supabase } = await import("../config/supabase.js");
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', req.user!.id)
                .single();

            if (roleData?.role === 'cliente' || roleData?.role === 'cliente_saas') {
                if (!roleData.linked_owner_id) {
                    return res.status(403).json({ error: "Acesso negado." });
                }

                // Forçar o dono correto se houver tentativa de ver outro
                if (targetId && targetId !== roleData.linked_owner_id) {
                    const { data: checkToken } = await supabase
                        .from('ml_tokens')
                        .select('id')
                        .eq('owner_id', roleData.linked_owner_id)
                        .or(`id.eq.${targetId},owner_id.eq.${targetId}`)
                        .limit(1);

                    if (!checkToken || checkToken.length === 0) {
                        targetId = roleData.linked_owner_id;
                    }
                } else if (!targetId) {
                    targetId = roleData.linked_owner_id;
                }
            }

            if (!targetId || targetId === "todos") {
                return res.status(400).json({ error: "Selecione um cliente para ver os anúncios." });
            }

            // Getting token for owner
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(req.user!.id, targetId);

            // Fetching ads for campaign
            const ads = await MLMetricsService.getAdsMetricsExtended(
                accessToken,
                date_from as string,
                date_to as string,
                campaign_id as string
            );

            
            return res.json(ads);
        } catch (error: any) {
            console.error("Erro no MLMetricsController [getAdsMetrics]:", error);
            return res.status(500).json({
                error: error.message || "Falha ao buscar anúncios do Mercado Livre."
            });
        }
    }
}
