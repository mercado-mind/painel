import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLListingService } from "../services/mlListingService";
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

            // 2. Buscar IDs de anúncios ativos e pausados
            const statusesToFetch = ['active', 'paused'];
            let allItemIds: string[] = [];

            console.log(`🚀 Iniciando busca de anúncios para o usuário ML: ${mlUserId}`);

            for (const status of statusesToFetch) {
                let offset = 0;
                const limit = 50;
                let hasMoreResults = true;

                while (hasMoreResults) {
                    console.log(`Buscando itens ${status}: offset=${offset}, limit=${limit}`);

                    const searchResponse = await axios.get(
                        `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                        {
                            params: { status, limit, offset },
                            headers: { Authorization: `Bearer ${accessToken}` }
                        }
                    );

                    const results: string[] = searchResponse.data.results || [];

                    if (results.length === 0) {
                        hasMoreResults = false;
                        console.log(`Não há mais itens ${status} no offset ${offset}`);
                    } else {
                        allItemIds = [...allItemIds, ...results];
                        offset += limit;
                        console.log(`Encontrados ${results.length} itens ${status}, total: ${allItemIds.length}`);
                    }
                }
            }

            console.log(`✅ Total de ${allItemIds.length} IDs encontrados.`);

            if (allItemIds.length === 0) {
                return res.json({ items: [] });
            }

            // 3. Buscar detalhes dos itens em batches de 20 (Multiget) - MUITO MAIS RÁPIDO!
            const batchSize = 20;
            const itemBatches: string[] = [];

            for (let i = 0; i < allItemIds.length; i += batchSize) {
                itemBatches.push(allItemIds.slice(i, i + batchSize).join(','));
            }

            console.log(`📦 Buscando detalhes em ${itemBatches.length} lotes de até ${batchSize} itens`);

            const itemsDetailsPromises = itemBatches.map(ids =>
                axios.get(`https://api.mercadolibre.com/items?ids=${ids}&include_attributes=all`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }).catch((err: Error) => {
                    console.error(`Erro ao buscar lote:`, err.message);
                    return { data: [] as any[] };
                })
            );

            const itemsResponses = await Promise.all(itemsDetailsPromises);

            // 4. Processar e filtrar os resultados
            const items: any[] = [];

            for (const response of itemsResponses) {
                if (!Array.isArray(response.data)) continue;

                for (const itemWrapper of response.data) {
                    try {
                        const itemData = itemWrapper.body;
                        if (!itemData || !itemData.id) continue;

                        let resolvedSku = '';

                        // Extrair SKU - priorizar variações
                        if (itemData.variations && itemData.variations.length > 0) {
                            // Pegar apenas o PRIMEIRO SKU das variações
                            for (const variation of itemData.variations) {
                                if (variation.attributes && Array.isArray(variation.attributes)) {
                                    const skuAttr = variation.attributes.find((a: any) => a.id === 'SELLER_SKU');
                                    if (skuAttr?.value_name) {
                                        resolvedSku = skuAttr.value_name;
                                        break;
                                    }
                                }
                            }
                        } else {
                            // Sem variações - buscar SKU nos atributos principais
                            const attrs: any[] = Array.isArray(itemData.attributes) ? itemData.attributes : [];
                            const skuAttr = attrs.find(
                                (a) =>
                                    a?.id?.toUpperCase?.() === 'SELLER_SKU' ||
                                    a?.name?.toUpperCase?.() === 'SKU'
                            );
                            resolvedSku =
                                skuAttr?.value_name ||
                                (Array.isArray(skuAttr?.values) ? skuAttr.values[0]?.name : undefined) ||
                                itemData.seller_custom_field ||
                                '';
                        }

                        // Retornar apenas os campos necessários (mesma estrutura da edge function)
                        items.push({
                            id: itemData.id,
                            title: itemData.title,
                            price: itemData.price,
                            original_price: itemData.original_price ?? null,
                            thumbnail: itemData.thumbnail,
                            status: itemData.status,
                            sku: resolvedSku || undefined,
                            date_created: itemData.date_created,
                            catalog_listing: itemData.catalog_listing || false,
                            permalink: itemData.permalink || `https://produto.mercadolivre.com.br/MLB-${itemData.id}`,
                            available_quantity: itemData.available_quantity ?? 0,
                        });
                    } catch (error: any) {
                        console.error(`Erro ao processar item:`, error.message);
                        // Continua para o próximo item
                    }
                }
            }

            console.log(`✅ Processados ${items.length} itens com sucesso.`);

            return res.json({ items });

        } catch (error: unknown) {
            const err = error as any;
            console.error("Erro ao buscar listings ML:", err.response?.data || err.message);
            return res.status(500).json({ error: "Erro ao buscar anúncios do Mercado Livre" });
        }
    }

    /**
     * GET /api/ml/pricing
     * Busca os dados de precificação salvos no banco de dados
     */
    async getPricing(req: AuthenticatedRequest, res: Response) {
        try {
            const targetOwnerId = req.query.owner_id as string;
            const targetItemId = req.query.item_id as string | undefined;

            if (!targetOwnerId) {
                return res.status(400).json({ error: "Owner ID é obrigatório" });
            }

            const { supabase } = await import("../config/supabase");

            let query = supabase
                .from('item_pricing')
                .select('*')
                .eq('owner_id', targetOwnerId);

            if (targetItemId) {
                query = query.eq('item_id', targetItemId);
            }

            const { data, error } = await query;

            if (error) throw error;

            return res.json({ results: data || [] });

        } catch (error: unknown) {
            const err = error as any;
            console.error("Erro ao buscar pricing:", err.message);
            return res.status(500).json({ error: "Erro ao buscar dados de precificação" });
        }
    }

    /**
     * POST /api/ml/pricing
     * Salva ou atualiza os dados de precificação
     */
    async upsertPricing(req: AuthenticatedRequest, res: Response) {
        try {
            const pricingData = req.body;
            if (!pricingData.item_id || !pricingData.owner_id) {
                return res.status(400).json({ error: "item_id e owner_id são obrigatórios" });
            }

            const { supabase } = await import("../config/supabase");

            const { data, error } = await supabase
                .from('item_pricing')
                .upsert(pricingData, {
                    onConflict: 'item_id,owner_id'
                })
                .select()
                .single();

            if (error) {
                console.error(`[MLListingController] ❌ Erro ao realizar upsert de pricing para ${pricingData.item_id}:`, error.message);
                throw error;
            }

            console.log(`[MLListingController] 💾 Salvamento manual concluído para ${pricingData.item_id}.`);
            console.log(`[MLListingController] 📦 Payload salvo:`, JSON.stringify(pricingData, null, 2));
            return res.json({ result: data });

        } catch (error: unknown) {
            const err = error as any;
            console.error("Erro ao salvar pricing:", err.message);
            return res.status(500).json({ error: "Erro ao salvar dados de precificação" });
        }
    }

    /**
     * POST /api/ml/listings/duplicate
     * Duplica um anúncio (substitui ml-duplicate-item)
     */
    async duplicateItem(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const options = req.body;

            if (!options.owner_id || !options.item_id || !options.new_title) {
                return res.status(400).json({ error: "owner_id, item_id e new_title são obrigatórios" });
            }

            const result = await MLListingService.duplicateItem(userId, options);
            return res.json(result);

        } catch (error: unknown) {
            const err = error as any;
            console.error("[MLListingController] Erro ao duplicar anúncio:", err.response?.data || err.message);
            return res.status(500).json({
                error: "Erro ao duplicar anúncio no Mercado Livre",
                details: err.response?.data
            });
        }
    }

    /**
     * GET /api/ml/listings/details/:itemId
     * Busca detalhes do item e processa SKUs (substitui ml-get-item-details)
     */
    async getItemDetails(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const itemId = req.params.itemId;
            const owner_id = req.query.owner_id as string;

            if (!owner_id || !itemId) {
                return res.status(400).json({ error: "owner_id e itemId são obrigatórios" });
            }

            const result = await MLListingService.getItemDetails(userId, owner_id, itemId);
            return res.json(result);

        } catch (error: unknown) {
            const err = error as any;
            console.error("[MLListingController] Erro ao buscar detalhes:", err.response?.data || err.message);
            return res.status(500).json({
                error: "Erro ao buscar detalhes do anúncio",
                details: err.response?.data
            });
        }
    }

    /**
     * PUT /api/ml/listings/:itemId
     * Edita um anúncio (substitui ml-edit-item)
     */
    async editItem(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const itemId = req.params.itemId;
            const { owner_id, updates } = req.body as { owner_id: string, updates: any };

            if (!owner_id || !itemId || !updates) {
                return res.status(400).json({ error: "owner_id, itemId e updates são obrigatórios" });
            }

            // Se for atualização de preço, usar fluxo de precificação completo
            if (updates.price !== undefined) {
                console.log(`[MLListingController] 💰 Iniciando atualização de preço para ${itemId} (Novo Preço: ${updates.price})`);
                const { MLPriceService } = await import("../services/mlPriceService");
                const result = await MLPriceService.updateListingPrice(userId, owner_id, itemId, updates.price);
                return res.json({ success: true, item: result });
            }

            // Caso contrário, edição normal de outros campos
            const result = await MLListingService.editItem(userId, owner_id, itemId, updates);
            return res.json(result);

        } catch (error: unknown) {
            const err = error as any;
            const mlData = err.response?.data;
            console.error("[MLListingController] Erro ao editar item:", mlData || err.message);

            let errorMessage = "Erro ao editar anúncio no Mercado Livre";

            if (mlData?.message) {
                errorMessage = mlData.message;

                // Melhorar mensagens específicas do ML para o usuário final
                if (mlData.cause?.some((c: any) => c.code === "item.price.not_modifiable")) {
                    errorMessage = "O preço deste anúncio não pode ser modificado no momento. Isso ocorre quando o item possui vendas/lances ativos ou participa de uma promoção trancada.";
                }
            }

            return res.status(err.response?.status || 500).json({
                error: errorMessage,
                details: mlData
            });
        }
    }

    /**
     * GET /api/ml/listings/performance/:itemId
     * Busca a qualidade de um anúncio (Prioriza Cache)
     */
    async getItemPerformance(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const itemId = req.params.itemId;
            const ownerId = req.query.owner_id as string;

            if (!ownerId || !itemId) {
                return res.status(400).json({ error: "owner_id e itemId são obrigatórios" });
            }

            // 1. Tentar buscar do Cache primeiro
            const { supabase } = await import("../config/supabase");
            const { data: cacheData } = await supabase
                .from('ml_item_health_cache')
                .select('*')
                .eq('owner_id', ownerId)
                .eq('item_id', itemId)
                .single();

            if (cacheData) {
                // Formatar para manter compatibilidade com o que o front espera (Bucket structure básica)
                return res.json({
                    id: itemId,
                    score: cacheData.health_score,
                    level: cacheData.health_level,
                    is_cached: true,
                    last_updated: cacheData.last_updated,
                    buckets: [
                        {
                            variables: cacheData.health_pending_titles.map((title: string) => ({
                                title,
                                status: 'PENDING'
                            }))
                        }
                    ]
                });
            }

            // 2. Fallback: API Real se não houver cache
            const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
            const response = await axios.get(`https://api.mercadolibre.com/item/${itemId}/performance`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });

            return res.json(response.data);

        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar performance:", error.response?.data || error.message);
            return res.status(error.response?.status || 500).json({
                error: "Erro ao buscar qualidade do anúncio",
                details: error.response?.data
            });
        }
    }

    /**
     * GET /api/ml/listings/experience/:itemId
     * Busca a experiência de compra de um anúncio (Prioriza Cache)
     */
    async getItemExperience(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const itemId = req.params.itemId;
            const ownerId = req.query.owner_id as string;

            if (!ownerId || !itemId) {
                return res.status(400).json({ error: "owner_id e itemId são obrigatórios" });
            }

            // 1. Tentar buscar do Cache primeiro
            const { supabase } = await import("../config/supabase");
            const { data: cacheData } = await supabase
                .from('ml_item_health_cache')
                .select('*')
                .eq('owner_id', ownerId)
                .eq('item_id', itemId)
                .single();

            if (cacheData && cacheData.experience_color) {
                return res.json({
                    id: itemId,
                    is_cached: true,
                    last_updated: cacheData.last_updated,
                    reputation: {
                        color: cacheData.experience_color,
                        value: cacheData.experience_value
                    },
                    metrics_details: {
                        problems: [
                            {
                                level_three: {
                                    title: { text: cacheData.experience_summary }
                                }
                            }
                        ]
                    }
                });
            }

            // 2. Fallback: API Real se não houver cache
            const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
            const response = await axios.get(`https://api.mercadolibre.com/reputation/items/${itemId}/purchase_experience/integrators`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });

            return res.json(response.data);

        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar experiência:", error.response?.data || error.message);
            return res.status(error.response?.status || 500).json({
                error: "Erro ao buscar experiência de compra",
                details: error.response?.data
            });
        }
    }
}
