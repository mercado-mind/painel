import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLPromotionService } from "../services/mlPromotionService";

export class MLPromotionController {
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
            const { ownerId, sourceId, sourceType, targetId, targetType, prices } = req.body;
            const role = req.user?.role;

            if (!userId || !ownerId || !sourceId || !targetId) {
                return res.status(400).json({ error: "Parâmetros obrigatórios ausentes no corpo da requisição" });
            }

            // Trava de segurança
            if (role !== 'funcionario') {
                return res.status(403).json({ error: "Acesso restrito" });
            }

            const report = await MLPromotionService.transferPromotionItems(
                userId,
                ownerId,
                sourceId,
                sourceType,
                targetId,
                targetType,
                prices
            );

            return res.json(report);
        } catch (error: any) {
            console.error("[MLPromotionController] Error transferring items:", error.message);
            return res.status(500).json({
                error: "Erro ao processar transferência de itens",
                details: error.response?.data || error.message
            });
        }
    }
}
