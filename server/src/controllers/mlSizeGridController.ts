import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLApiClient } from "../services/mlApiClient";

export class MLSizeGridController {
    async getUserSizeGrids(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const source = req.method === "POST" ? req.body : req.query;
            const ownerId = String(source.owner_id || "").trim();
            const domainId = String(source.domain_id || "").trim();

            if (!ownerId || !domainId) {
                return res.status(400).json({ error: "owner_id e domain_id são obrigatórios" });
            }

            let attributes: any[] = [];
            const rawAttributes = source.attributes;

            if (Array.isArray(rawAttributes)) {
                attributes = rawAttributes;
            } else if (typeof rawAttributes === "string" && rawAttributes.trim()) {
                try {
                    const parsed = JSON.parse(rawAttributes);
                    if (!Array.isArray(parsed)) {
                        return res.status(400).json({ error: "attributes deve ser um array" });
                    }
                    attributes = parsed;
                } catch {
                    return res.status(400).json({ error: "attributes inválido" });
                }
            }

            const cleanDomain = domainId.replace(/^MLB-/i, "").toUpperCase();
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);
            const sellerId = Number(mlUserId);

            if (!Number.isFinite(sellerId)) {
                throw new Error(`ml_user_id inválido para owner_id ${ownerId}`);
            }

            const response = await MLApiClient.post(
                "/catalog/charts/search?offset=0&limit=100",
                {
                    domain_id: cleanDomain,
                    site_id: "MLB",
                    seller_id: sellerId,
                    attributes
                },
                {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const charts = Array.isArray(response.data?.charts) ? response.data.charts : [];
            return res.status(200).json(charts);
        } catch (error: any) {
            const mlError = error.response?.data;
            console.error("[MLSizeGridController] Erro ao buscar guias:", mlError || error.message);

            if (mlError?.error === "filters_validation_error") {
                return res.status(400).json(mlError);
            }

            return res.status(error.response?.status || 500).json({
                error: "Erro ao buscar guias de tamanho",
                details: mlError || error.message
            });
        }
    }

    async getSizeGridDetails(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const ownerId = String(req.query.owner_id || "").trim();
            const chartId = String(req.params.chartId || "").trim();

            if (!ownerId || !chartId) {
                return res.status(400).json({ error: "owner_id e chartId são obrigatórios" });
            }

            const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
            const response = await MLApiClient.get(`/catalog/charts/${encodeURIComponent(chartId)}`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });

            return res.status(200).json(response.data);
        } catch (error: any) {
            const mlError = error.response?.data;
            console.error("[MLSizeGridController] Erro ao buscar detalhes da guia:", mlError || error.message);
            return res.status(error.response?.status || 500).json({
                error: "Erro ao buscar detalhes da guia de tamanho",
                details: mlError || error.message
            });
        }
    }
}
