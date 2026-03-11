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
    /**
     * GET /api/ml/listings
     * Busca os anúncios do usuário (Prioriza Banco de Dados/Cache)
     */
    async getListings(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const targetOwnerId = req.query.owner_id as string;
            const forceSync = req.query.sync === 'true';

            if (!targetOwnerId) {
                return res.status(400).json({ error: "owner_id é obrigatório" });
            }

            // 1. Verificar se temos anúncios no banco
            let items = await MLListingService.getListingsFromDb(targetOwnerId);

            // 2. Se não houver itens ou se for solicitado sync forçado
            if (items.length === 0 || forceSync) {
                console.log(`[MLListingController] 🔄 Sincronização necessária para ${targetOwnerId}. ForceSync=${forceSync}`);
                await MLListingService.syncListings(userId, targetOwnerId);
                items = await MLListingService.getListingsFromDb(targetOwnerId);
            }

            console.log(`✅ Retornando ${items.length} anúncios do banco de dados para ${targetOwnerId}.`);
            return res.json({ items });

        } catch (error: unknown) {
            const err = error as any;
            console.error("Erro ao buscar listings:", err.message);
            return res.status(500).json({ error: "Erro ao buscar anúncios" });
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
