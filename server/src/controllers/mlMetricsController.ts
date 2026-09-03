import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLMetricsService } from "../services/mlMetricsService";
import { MetricsRefreshJobService } from "../services/metricsRefreshJobService";
import { MetricsDailySnapshotService } from "../services/metricsDailySnapshotService";
import { distributedSingleFlight } from "../utils/distributedSingleFlight";
import { enrichObservabilityContext } from "../utils/observability";

export class MLMetricsController {

    private async resolveTargetId(req: AuthenticatedRequest, requestedTarget?: string): Promise<string> {
        let targetId = requestedTarget || '';
        const { supabase } = await import("../config/supabase.js");
        const { data: roleData, error } = await supabase
            .from('user_roles')
            .select('role, linked_owner_id')
            .eq('user_id', req.user!.id)
            .single();
        if (error) throw error;

        const isClient = roleData?.role === 'cliente' || roleData?.role === 'cliente_saas';
        if (isClient) {
            if (!roleData.linked_owner_id) throw Object.assign(new Error('Você não tem nenhuma conta vinculada.'), { status: 403 });
            if (targetId && targetId !== roleData.linked_owner_id) {
                const { data: checkToken } = await supabase
                    .from('ml_tokens')
                    .select('id')
                    .eq('owner_id', roleData.linked_owner_id)
                    .or(`id.eq.${targetId},owner_id.eq.${targetId}`)
                    .limit(1);
                if (!checkToken?.length) targetId = roleData.linked_owner_id;
            } else if (!targetId) {
                targetId = roleData.linked_owner_id;
            }
        }

        if (!targetId || targetId === 'todos') {
            throw Object.assign(new Error('Selecione um cliente específico para visualizar as métricas.'), { status: 400 });
        }
        return targetId;
    }

    async requestMetricsRefresh(req: AuthenticatedRequest, res: Response) {
        try {
            const { date_from, date_to, owner_id } = req.body || {};
            if (!date_from || !date_to) {
                return res.status(400).json({ error: 'date_from e date_to são obrigatórios.' });
            }
            const datePattern = /^\d{4}-\d{2}-\d{2}$/;
            if (!datePattern.test(String(date_from)) || !datePattern.test(String(date_to))) {
                return res.status(400).json({ error: 'date_from e date_to devem usar o formato YYYY-MM-DD.' });
            }
            const start = new Date(`${date_from}T00:00:00Z`);
            const end = new Date(`${date_to}T00:00:00Z`);
            const periodDays = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
            if (!Number.isFinite(periodDays) || periodDays < 1 || periodDays > 90) {
                return res.status(400).json({ error: 'O período deve estar em ordem cronológica e ter no máximo 90 dias.' });
            }

            const targetId = await this.resolveTargetId(req, String(owner_id || ''));
            // Valida a existência/vinculação da conta sem transportar tokens na fila.
            await MLTokenService.getValidAccessToken(req.user!.id, targetId);

            const { job, source } = await MetricsRefreshJobService.enqueue({
                requestedByUserId: req.user!.id,
                ownerId: targetId,
                dateFrom: String(date_from),
                dateTo: String(date_to),
            });

            return res.status(202).json({
                job_id: job.id,
                status: job.status,
                source,
            });
        } catch (error: any) {
            console.error('[MLMetricsController] Erro ao enfileirar Metrics:', error.message);
            return res.status(error?.status || 500).json({ error: error.message || 'Falha ao enfileirar métricas.' });
        }
    }

    async getMetricsRefreshJob(req: AuthenticatedRequest, res: Response) {
        try {
            const job = await MetricsRefreshJobService.get(req.params.jobId);
            const authorizedTarget = await this.resolveTargetId(req, job.owner_id);
            if (authorizedTarget !== job.owner_id) {
                return res.status(403).json({ error: 'Acesso negado ao job de métricas.' });
            }
            return res.json({
                job_id: job.id,
                status: job.status,
                result: job.status === 'completed' ? job.result : undefined,
                error: job.status === 'failed' ? job.error_message : undefined,
                attempts: job.attempts,
                created_at: job.created_at,
                started_at: job.started_at,
                completed_at: job.completed_at,
            });
        } catch (error: any) {
            const notFound = error?.code === 'PGRST116';
            return res.status(notFound ? 404 : 500).json({
                error: notFound ? 'Job de métricas não encontrado.' : (error.message || 'Falha ao consultar job de métricas.'),
            });
        }
    }

    async getMetrics(req: AuthenticatedRequest, res: Response) {
        let targetId = '';
        try {
            const { date_from, date_to, owner_id } = req.query;

            if (!date_from || !date_to) {
                return res.status(400).json({ error: "Parâmetros date_from e date_to são obrigatórios." });
            }

            targetId = await this.resolveTargetId(req, String(owner_id || ''));
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(req.user!.id, targetId);
            const cached = await distributedSingleFlight(
                `ml-metrics:overview:${targetId}:${date_from}:${date_to}`,
                () => MLMetricsService.getMetrics(accessToken, mlUserId, String(date_from), String(date_to)),
                { resultTtlSeconds: 3600, lockTtlSeconds: 120, waitTimeoutMs: 120_000 },
            );
            res.setHeader('x-metrics-source', cached.source);
            res.setHeader('Cache-Control', 'private, max-age=3600');
            return res.json(cached.value);
        } catch (error: any) {
            console.error("Erro no MLMetricsController:", error.message);
            const status = error?.status || 500;
            return res.status(status).json({
                error: error.message || "Falha ao buscar métricas do Mercado Livre.",
                code: error?.code,
            });
        }
    }

    async getCampaigns(req: AuthenticatedRequest, res: Response) {
        try {
            if (!['funcionario', 'admin', 'cliente', 'cliente_saas'].includes(String(req.user?.role || ''))) {
                return res.status(403).json({ error: 'Campanhas disponíveis somente para funcionários.' });
            }
            const { date_from, date_to, owner_id } = req.query;
            if (['cliente', 'cliente_saas'].includes(String(req.user?.role || ''))) {
                enrichObservabilityContext({ priority: 'P3', execution_class: 'DIRECT' });
            }
            if (!date_from || !date_to) return res.status(400).json({ error: 'date_from e date_to são obrigatórios.' });
            const targetId = await this.resolveTargetId(req, String(owner_id || ''));
            const { accessToken } = await MLTokenService.getValidAccessToken(req.user!.id, targetId);
            const cached = await distributedSingleFlight(
                `ml-metrics:campaigns:${targetId}:${date_from}:${date_to}`,
                () => MLMetricsService.getCampaigns(accessToken, String(date_from), String(date_to)),
                { resultTtlSeconds: 3600, lockTtlSeconds: 120, waitTimeoutMs: 120_000 },
            );
            res.setHeader('x-metrics-source', cached.source);
            return res.json(cached.value);
        } catch (error: any) {
            return res.status(error?.status || 500).json({ error: error.message || 'Falha ao buscar campanhas.' });
        }
    }

    async exportABC(req: AuthenticatedRequest, res: Response) {
        try {
            const { date_from, date_to, owner_id } = req.query;
            if (!date_from || !date_to) return res.status(400).json({ error: 'date_from e date_to são obrigatórios.' });
            const start = new Date(`${date_from}T00:00:00Z`);
            const end = new Date(`${date_to}T00:00:00Z`);
            const days = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
            if (!Number.isFinite(days) || days < 1 || days > 90) return res.status(400).json({ error: 'O período deve ter entre 1 e 90 dias.' });
            const targetId = await this.resolveTargetId(req, String(owner_id || ''));
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(req.user!.id, targetId);
            const cached = await distributedSingleFlight(
                `ml-metrics:abc:${targetId}:${date_from}:${date_to}`,
                () => MLMetricsService.getABCReport(accessToken, mlUserId, String(date_from), String(date_to)),
                { resultTtlSeconds: 3600, lockTtlSeconds: 300, waitTimeoutMs: 300_000 },
            );
            res.setHeader('x-metrics-source', cached.source);
            return res.json(cached.value);
        } catch (error: any) {
            return res.status(error?.status || 500).json({ error: error.message || 'Falha ao gerar a Curva ABC.' });
        }
    }

    async getAdsMetrics(req: AuthenticatedRequest, res: Response) {
        
        try {
            if (!['funcionario', 'admin'].includes(String(req.user?.role || ''))) {
                return res.status(403).json({ error: 'Detalhamento de campanhas disponível somente para funcionários.' });
            }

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
            const cached = await distributedSingleFlight(
                `ml-metrics:ads:${targetId}:v2:${date_from}:${date_to}:${campaign_id || 'all'}`,
                () => MLMetricsService.getAdsMetricsExtended(
                    accessToken,
                    targetId,
                    date_from as string,
                    date_to as string,
                    campaign_id as string,
                ),
                { resultTtlSeconds: 3600, lockTtlSeconds: 120, waitTimeoutMs: 120_000 },
            );
            res.setHeader('x-metrics-source', cached.source);
            return res.json(cached.value);
        } catch (error: any) {
            console.error("Erro no MLMetricsController [getAdsMetrics]:", error);
            return res.status(500).json({
                error: error.message || "Falha ao buscar anúncios do Mercado Livre."
            });
        }
    }
}
