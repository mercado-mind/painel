import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import axios from "axios";

export class MLListingController {

    /**
     * GET /api/ml/listings
     * Busca os anúncios do usuário no Mercado Livre
     */
    async getListings(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const targetOwnerId = req.query.owner_id as string;

            // 1. Obter token válido
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, targetOwnerId);

            // 2. Buscar TODOS os IDs de anúncios (Paginação exaustiva)
            let allItemIds: string[] = [];
            let offset = 0;
            const limit = 50;
            let total = 0;

            console.log(`🚀 Iniciando busca de todos os anúncios para o usuário ML: ${mlUserId}`);

            do {
                const searchResponse = await axios.get(`https://api.mercadolibre.com/users/${mlUserId}/items/search`, {
                    params: {
                        limit: limit,
                        offset: offset,
                        // Removido o filtro de status para trazer TODOS
                    },
                    headers: {
                        Authorization: `Bearer ${accessToken}`
                    }
                });

                const searchData = searchResponse.data;
                total = searchData.paging.total;

                if (searchData.results && searchData.results.length > 0) {
                    allItemIds = allItemIds.concat(searchData.results);
                }

                offset += limit;

                // O Mercado Livre tem um limite de offset (geralmente 1000) para a API de busca simples
            } while (offset < total && offset < 1000);

            console.log(`✅ Total de ${allItemIds.length} IDs encontrados.`);

            if (allItemIds.length === 0) {
                return res.json({ paging: { total: 0 }, results: [] });
            }

            // 3. Buscar detalhes dos itens em batches de 20 (Multiget)
            const batchSize = 20;
            const itemBatches = [];

            for (let i = 0; i < allItemIds.length; i += batchSize) {
                itemBatches.push(allItemIds.slice(i, i + batchSize).join(','));
            }

            const itemsDetailsPromises = itemBatches.map(ids =>
                axios.get(`https://api.mercadolibre.com/items?ids=${ids}`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }).catch(err => {
                    console.error(`Erro ao buscar lote ${ids}:`, err.message);
                    return { data: [] };
                })
            );

            const itemsResponses = await Promise.all(itemsDetailsPromises);

            // Combinar resultados e limpar estrutura
            const items = itemsResponses.flatMap(r =>
                Array.isArray(r.data) ? r.data.map((item: any) => item.body) : []
            ).filter(item => item && item.id);

            return res.json({
                paging: { total: items.length },
                results: items
            });

        } catch (error: any) {
            console.error("Erro ao buscar listings ML:", error.response?.data || error.message);
            return res.status(500).json({ error: "Erro ao buscar anúncios do Mercado Livre" });
        }
    }
}
