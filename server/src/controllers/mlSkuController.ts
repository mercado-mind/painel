import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLSkuService } from "../services/mlSkuService";

export class MLSkuController {
    /**
     * GET /api/ml/sku/search
     * Busca itens por SKU
     * Query params: owner_id, sku
     */
    async searchBySku(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, sku } = req.query;

            if (!owner_id || typeof owner_id !== 'string') {
                return res.status(400).json({
                    error: "owner_id é obrigatório"
                });
            }

            if (!sku || typeof sku !== 'string') {
                return res.status(400).json({
                    error: "sku é obrigatório"
                });
            }

            console.log(`[MLSkuController] Buscando SKU: ${sku} para owner: ${owner_id}`);

            const items = await MLSkuService.getItemsBySku(userId, owner_id, sku);

            return res.status(200).json({
                items,
                item_ids: items.map((i: any) => i.id),
                count: items.length
            });

        } catch (error: any) {
            console.error("[MLSkuController] Erro ao buscar SKU:", error);
            return res.status(500).json({
                error: error.message || "Erro ao buscar itens por SKU"
            });
        }
    }
}
