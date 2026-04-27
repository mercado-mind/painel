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

    /**
     * POST /api/ml/prices/bulk-process
     * Processa preificação em massa (substitui ml-process-bulk-pricing)
     * Body: { owner_id, items, id_type }
     */
    async processBulkPricing(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, items, id_type } = req.body;

            if (!owner_id || !items || !Array.isArray(items)) {
                return res.status(400).json({ error: 'owner_id e items são obrigatórios' });
            }

            

            const results = await MLPriceService.processBulkPricing(userId, owner_id, items, id_type);

            return res.json({ success: true, results });

        } catch (error: any) {
            console.error("[MLPriceController] Erro no processamento em massa:", error);
            return res.status(500).json({ error: error.message || "Erro no processamento" });
        }
    }

    /**
     * POST /api/ml/prices/calculate
     * Calcula a precificação individual de um item
     * Body: { owner_id, item_id, promotional_price, cost_price }
     */
    async calculatePricing(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, item_id, promotional_price, cost_price, extra_cost } = req.body;

            if (!owner_id || !item_id || promotional_price === undefined || cost_price === undefined) {
                return res.status(400).json({ error: 'owner_id, item_id, promotional_price e cost_price são obrigatórios' });
            }

            

            const result = await MLPriceService.calculatePricing(
                userId,
                owner_id,
                item_id,
                parseFloat(promotional_price),
                parseFloat(cost_price),
                parseFloat(extra_cost || 0)
            );

            return res.json(result);

        } catch (error: any) {
            console.error("[MLPriceController] Erro ao calcular preço:", error);
            return res.status(500).json({ error: error.message || "Erro no cálculo de precificação" });
        }
    }

    /**
     * POST /api/ml/prices/recalculate-all
     * Recalcula todos os itens de um owner (usado após mudar alíquota)
     * Body: { owner_id, tax_rate }
     */
    async recalculateAll(req: AuthenticatedRequest, res: Response) {
        try {
            const { owner_id, tax_rate } = req.body;

            if (!owner_id) {
                return res.status(400).json({ error: 'owner_id é obrigatório' });
            }

            const result = await MLPriceService.recalculateAllForOwner(owner_id, parseFloat(tax_rate));

            return res.json({ success: true, ...result });

        } catch (error: any) {
            console.error("[MLPriceController] Erro no recalculo total:", error);
            return res.status(500).json({ error: error.message || "Erro no recalculo total" });
        }
    }
}
