import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLPriceService } from "../services/mlPriceService";

export class MLPriceController {
    /**
     * GET /api/ml/price/:itemId
     * Busca o preço promocional de um único item
     * Params: itemId
     * Query: owner_id
     */
    async getItemPrice(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { itemId } = req.params;
            const { owner_id } = req.query;

            if (!owner_id || typeof owner_id !== 'string') {
                return res.status(400).json({
                    error: "owner_id é obrigatório"
                });
            }

            if (!itemId) {
                return res.status(400).json({
                    error: "itemId é obrigatório"
                });
            }

            console.log(`[MLPriceController] Buscando preço do item: ${itemId}`);

            const priceData = await MLPriceService.getItemPrice(userId, owner_id, itemId);

            return res.status(200).json(priceData);

        } catch (error: any) {
            console.error("[MLPriceController] Erro ao buscar preço:", error);
            return res.status(500).json({
                error: error.message || "Erro ao buscar preço do item"
            });
        }
    }

    /**
     * POST /api/ml/prices/batch
     * Busca preços de múltiplos itens em paralelo (OTIMIZADO)
     * Body: { owner_id: string, item_ids: string[] }
     */
    async getBatchPrices(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const body = req.body as { owner_id: string; item_ids: string[] };
            const { owner_id, item_ids } = body;

            if (!owner_id) {
                return res.status(400).json({
                    error: "owner_id é obrigatório"
                });
            }

            if (!Array.isArray(item_ids) || item_ids.length === 0) {
                return res.status(400).json({
                    error: "item_ids deve ser um array não vazio"
                });
            }

            console.log(`[MLPriceController] Buscando preços de ${item_ids.length} itens em lote`);

            const prices = await MLPriceService.getMultipleItemPrices(userId, owner_id, item_ids);

            return res.status(200).json({
                prices,
                count: prices.length
            });

        } catch (error: any) {
            console.error("[MLPriceController] Erro ao buscar preços em lote:", error);
            return res.status(500).json({
                error: error.message || "Erro ao buscar preços dos itens"
            });
        }
    }
}
