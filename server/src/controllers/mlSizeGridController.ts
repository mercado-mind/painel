import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLApiClient } from "../services/mlApiClient";

export class MLSizeGridController {
    private normalizeDomain(domainId: string) {
        return String(domainId || "").trim().replace(/^MLB-/i, "").toUpperCase();
    }

    private extractChartId(item: any): string | null {
        const attrs = Array.isArray(item?.attributes) ? item.attributes : [];
        const gridAttr = attrs.find((attr: any) => attr?.id === "SIZE_GRID_ID");
        const rawValue = gridAttr?.value_name ?? gridAttr?.values?.[0]?.name;
        const chartId = String(rawValue || "").trim();
        return chartId || null;
    }

    private async getChartsLinkedToSellerItems(accessToken: string, sellerId: number, cleanDomain: string) {
        const headers = { Authorization: `Bearer ${accessToken}` };
        const itemIds: string[] = [];

        // Fallback restrito a até 300 anúncios ativos para não transformar
        // a abertura do Passo 5 em uma sincronização completa da conta.
        for (let offset = 0; offset < 300; offset += 100) {
            const searchResponse = await MLApiClient.get(
                `/users/${sellerId}/items/search?status=active&limit=100&offset=${offset}`,
                { headers }
            );

            const results = Array.isArray(searchResponse.data?.results) ? searchResponse.data.results : [];
            itemIds.push(...results.map((id: any) => String(id)));

            if (results.length < 100) break;
        }

        if (itemIds.length === 0) return [];

        const linkedChartIds = new Set<string>();

        // O multiget de itens aceita no máximo 20 IDs por chamada.
        for (let index = 0; index < itemIds.length; index += 20) {
            const chunk = itemIds.slice(index, index + 20);
            const multigetResponse = await MLApiClient.get(
                `/items?ids=${encodeURIComponent(chunk.join(","))}&attributes=id,attributes`,
                { headers }
            );

            const entries = Array.isArray(multigetResponse.data) ? multigetResponse.data : [];
            for (const entry of entries) {
                const body = entry?.body || entry;
                const chartId = this.extractChartId(body);
                if (chartId) linkedChartIds.add(chartId);
                if (linkedChartIds.size >= 50) break;
            }

            if (linkedChartIds.size >= 50) break;
        }

        if (linkedChartIds.size === 0) return [];

        const compatibleCharts: any[] = [];
        const chartIds = Array.from(linkedChartIds);

        // Consulta detalhes em pequenos lotes para evitar rajadas excessivas.
        for (let index = 0; index < chartIds.length; index += 10) {
            const batch = chartIds.slice(index, index + 10);
            const details = await Promise.all(
                batch.map(async chartId => {
                    try {
                        const response = await MLApiClient.get(
                            `/catalog/charts/${encodeURIComponent(chartId)}`,
                            { headers }
                        );
                        return response.data;
                    } catch (error: any) {
                        console.warn(
                            `[MLSizeGridController] Não foi possível consultar a guia ${chartId}:`,
                            error.response?.data || error.message
                        );
                        return null;
                    }
                })
            );

            for (const chart of details) {
                if (!chart) continue;
                if (this.normalizeDomain(chart.domain_id) !== cleanDomain) continue;
                compatibleCharts.push(chart);
            }
        }

        console.log("[MLSizeGridController] Fallback por anúncios vinculados:", {
            sellerId,
            cleanDomain,
            scannedItems: itemIds.length,
            linkedChartIds: linkedChartIds.size,
            compatibleCharts: compatibleCharts.length
        });

        return compatibleCharts;
    }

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

            const cleanDomain = this.normalizeDomain(domainId);
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);
            const sellerId = Number(mlUserId);

            if (!Number.isFinite(sellerId)) {
                throw new Error(`ml_user_id inválido para owner_id ${ownerId}`);
            }

            console.log("[MLSizeGridController] Buscando guias sugeridas:", {
                ownerId,
                sellerId,
                domainId,
                cleanDomain,
                attributes
            });

            let charts: any[] = [];

            try {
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

                charts = Array.isArray(response.data?.charts) ? response.data.charts : [];
            } catch (searchError: any) {
                const mlError = searchError.response?.data;

                // Quando os filtros da busca sugerida não são suficientes,
                // ainda tentamos localizar guias que já estão efetivamente
                // vinculadas aos anúncios deste vendedor.
                if (mlError?.error !== "filters_validation_error") {
                    throw searchError;
                }

                console.warn("[MLSizeGridController] Busca sugerida rejeitou filtros; usando fallback:", mlError);
            }

            if (charts.length > 0) {
                return res.status(200).json(charts);
            }

            const linkedCharts = await this.getChartsLinkedToSellerItems(accessToken, sellerId, cleanDomain);
            return res.status(200).json(linkedCharts);
        } catch (error: any) {
            const mlError = error.response?.data;
            console.error("[MLSizeGridController] Erro ao buscar guias:", mlError || error.message);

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
