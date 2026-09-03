import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLPromotionService } from "../services/mlPromotionService";
import { PromotionTransferJobService } from "../services/promotionTransferJobService";

export class MLPromotionController {
    async analyzeTransfer(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const { ownerId, sourceId, sourceName, sourceType, targetId, targetName, targetType } = req.body;
            if (!userId || !ownerId || !sourceId || !sourceType || !targetId || !targetType) {
                return res.status(400).json({ error: 'Parâmetros obrigatórios ausentes.' });
            }
            if (req.user?.role !== 'funcionario') return res.status(403).json({ error: 'Acesso restrito.' });
            const queued = await PromotionTransferJobService.enqueueAnalysis(userId, {
                ownerId, sourceId, sourceName, sourceType, targetId, targetName, targetType,
            });
            return res.status(202).json({ job: queued.job, source: queued.source });
        } catch (error: any) {
            return res.status(error.response?.status || 500).json({
                error: error.response?.data?.message || error.message || 'Falha ao analisar elegibilidade.',
                details: error.response?.data,
            });
        }
    }

    /**
     * Retorna a lista de promoções para o proprietário da conta selecionada.
     */
    async getPromotions(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const ownerId = req.query.ownerId as string;
            const role = req.user?.role;

            if (!userId || !ownerId) {
                return res.status(400).json({ error: "Parâmetros userId ou ownerId ausentes" });
            }

            // Trava de segurança: apenas funcionários podem acessar
            if (role !== 'funcionario') {
                return res.status(403).json({ error: "Acesso restrito à Central de Promoções" });
            }

            const promotions = await MLPromotionService.listPromotions(userId, ownerId);
            return res.json(promotions);
        } catch (error: any) {
            console.error("[MLPromotionController] Error fetching promotions:", error.message);
            return res.status(500).json({
                error: "Erro ao buscar promoções no Mercado Livre",
                details: error.response?.data || error.message
            });
        }
    }

    /**
     * Retorna os itens de uma promoção específica.
     */
    async getPromotionItems(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const ownerId = req.query.ownerId as string;
            const promotionId = req.params.id;
            const promotionType = req.query.type as string;
            const role = req.user?.role;

            if (!userId || !ownerId || !promotionId || !promotionType) {
                return res.status(400).json({ error: "Parâmetros obrigatórios ausentes" });
            }

            // Trava de segurança
            if (role !== 'funcionario') {
                return res.status(403).json({ error: "Acesso restrito" });
            }

            const data = await MLPromotionService.listPromotionItems(userId, ownerId, promotionId, promotionType);
            return res.json(data);
        } catch (error: any) {
            console.error("[MLPromotionController] Error fetching promotion items:", error.message);
            return res.status(500).json({
                error: "Erro ao buscar itens da promoção",
                details: error.response?.data || error.message
            });
        }
    }

    /**
     * Transfere itens de uma campanha para outra.
     */
    async transferItems(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const { analysisJobId, prices } = req.body;
            const role = req.user?.role;

            if (!userId || !analysisJobId) {
                return res.status(400).json({ error: "Parâmetros obrigatórios ausentes no corpo da requisição" });
            }

            // Trava de segurança
            if (role !== 'funcionario') {
                return res.status(403).json({ error: "Acesso restrito" });
            }

            const queued = await PromotionTransferJobService.enqueueTransfer(userId, analysisJobId, prices || {});
            return res.status(202).json({ job: queued.job, source: queued.source });
        } catch (error: any) {
            console.error("[MLPromotionController] Error transferring items:", error.message);
            return res.status(500).json({
                error: "Erro ao processar transferência de itens",
                details: error.response?.data || error.message
            });
        }
    }

    async getTransferJob(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            if (!userId || req.user?.role !== 'funcionario') return res.status(403).json({ error: 'Acesso restrito.' });
            const job = await PromotionTransferJobService.getJob(req.params.jobId, userId);
            return res.json(job);
        } catch (error: any) {
            const status = error?.code === 'PGRST116' ? 404 : 500;
            return res.status(status).json({ error: status === 404 ? 'Job não encontrado.' : 'Falha ao consultar o job.' });
        }
    }

    async getTransferHistory(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const ownerId = String(req.query.ownerId || '');
            if (!userId || req.user?.role !== 'funcionario') return res.status(403).json({ error: 'Acesso restrito.' });
            if (!ownerId) return res.status(400).json({ error: 'ownerId é obrigatório.' });
            const history = await PromotionTransferJobService.listHistory(
                ownerId, Number(req.query.page || 1), Number(req.query.pageSize || 20),
            );
            return res.json(history);
        } catch (error: any) {
            return res.status(500).json({ error: 'Falha ao consultar o histórico de transferências.', details: error.message });
        }
    }
}
