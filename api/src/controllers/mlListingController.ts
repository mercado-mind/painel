import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLListingService } from "../services/mlListingService";
import { supabase } from "../config/supabase";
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

            // 2. Sincronizar apenas se for solicitado sync forçado
            // Se não houver itens, o frontend decidirá mostrar o botão de primeira sincronização
            if (forceSync) {
                console.log(`[MLListingController] 🔄 Sincronização forçada solicitada para ${targetOwnerId}.`);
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
                // Se já sabemos que não é suportado (baseado em status ou catálogo)
                // ou se o cache é recente, retornamos ele.
                return res.json({
                    id: itemId,
                    score: cacheData.health_score,
                    level: cacheData.health_level,
                    is_cached: true,
                    last_updated: cacheData.last_updated,
                    buckets: [
                        {
                            title: "Melhorias Sugeridas",
                            variables: (cacheData.health_pending_titles || []).map((titleStr: string) => {
                                let resolvedTitle = titleStr;
                                let resolvedLink = 'https://www.mercadolivre.com.br/anuncios/lista';

                                try {
                                    const parsed = JSON.parse(titleStr);
                                    if (parsed && typeof parsed === 'object') {
                                        resolvedTitle = parsed.title || titleStr;
                                        resolvedLink = parsed.link || resolvedLink;
                                    }
                                } catch (e) {
                                    // string simples de versões antigas
                                }

                                return {
                                    title: resolvedTitle,
                                    status: 'PENDING',
                                    rules: [
                                        {
                                            key: resolvedTitle,
                                            status: 'PENDING',
                                            wordings: {
                                                title: resolvedTitle,
                                                label: 'Ver no ML',
                                                link: resolvedLink
                                            }
                                        }
                                    ]
                                };
                            })
                        }
                    ]
                });
            }

            // 2. Verificar no banco se o anúncio é elegível para performance
            const { data: itemInfo } = await supabase
                .from('ml_listings')
                .select('status, catalog_listing')
                .eq('item_id', itemId)
                .single();

            if (itemInfo) {
                if (itemInfo.status !== 'active' || itemInfo.catalog_listing) {
                    return res.status(400).json({
                        error: "bad_request",
                        message: "Entity not calculated: Product items or non-active items are not supported"
                    });
                }
            }

            // 3. Fallback: API Real se não houver cache ou for elegível
            const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
            const response = await axios.get(`https://api.mercadolibre.com/item/${itemId}/performance`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });

            return res.json(response.data);

        } catch (error: any) {
            const mlError = error.response?.data;
            const status = error.response?.status;

            if (status === 400 || status === 404) {
                // Silenciar erros conhecidos de "não suportado"
                console.log(`[MLListingController] ℹ️ Performance não suportada para ${req.params.itemId}: ${mlError?.message || error.message}`);
                return res.status(status).json({
                    error: "not_supported",
                    message: mlError?.message || "Este item não suporta dados de performance."
                });
            }

            console.error("[MLListingController] Erro ao buscar performance:", mlError || error.message);
            return res.status(status || 500).json({
                error: "Erro ao buscar qualidade do anúncio",
                details: mlError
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

            // 2. Verificar no banco se o anúncio é elegível
            const { data: itemInfo } = await supabase
                .from('ml_listings')
                .select('status, catalog_listing')
                .eq('item_id', itemId)
                .single();

            if (itemInfo) {
                if (itemInfo.status !== 'active' || itemInfo.catalog_listing) {
                    return res.status(400).json({
                        error: "bad_request",
                        message: "Entity not calculated: Product items or non-active items are not supported"
                    });
                }
            }

            // 3. Fallback: API Real se não houver cache
            const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
            const response = await axios.get(`https://api.mercadolibre.com/reputation/items/${itemId}/purchase_experience/integrators`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });

            return res.json(response.data);

        } catch (error: any) {
            const mlError = error.response?.data;
            const status = error.response?.status;

            if (status === 400 || status === 404) {
                console.log(`[MLListingController] ℹ️ Experiência não suportada para ${req.params.itemId}: ${mlError?.message || error.message}`);
                return res.status(status).json({
                    error: "not_supported",
                    message: mlError?.message || "Este item não suporta dados de experiência de compra."
                });
            }

            console.error("[MLListingController] Erro ao buscar experiência:", mlError || error.message);
            return res.status(status || 500).json({
                error: "Erro ao buscar experiência de compra",
                details: mlError
            });
        }
    }

    /**
     * GET /api/ml/sync-status
     * Retorna o status atual de sincronização da conta
     */
    async getSyncStatus(req: AuthenticatedRequest, res: Response) {
        try {
            const { owner_id } = req.query;
            if (!owner_id) return res.status(400).json({ error: "owner_id é obrigatório" });

            const { data, error } = await supabase
                .from('ml_tokens')
                .select('sync_status, sync_progress')
                .eq('owner_id', owner_id)
                .maybeSingle();

            if (error) throw error;

            return res.json({
                status: data?.sync_status || 'idle',
                progress: data?.sync_progress || 0
            });
        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar status de sync:", error.message);
            return res.status(500).json({ status: 'error', progress: 0 });
        }
    }

    /**
     * GET /api/ml/listings/health/cache
     * Retorna o cache de saúde para todos os anúncios de um proprietário
     */
    async getHealthCache(req: AuthenticatedRequest, res: Response) {
        try {
            const { owner_id } = req.query;
            if (!owner_id) return res.status(400).json({ error: "owner_id é obrigatório" });

            const { data, error } = await supabase
                .from('ml_item_health_cache')
                .select('*')
                .eq('owner_id', owner_id);

            if (error) throw error;

            return res.json(data || []);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar cache de saúde:", error.message);
            return res.status(500).json({ error: "Erro interno ao buscar cache de saúde" });
        }
    }
}
