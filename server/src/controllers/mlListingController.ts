import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLTokenService } from "../services/mlTokenService";
import { MLListingService } from "../services/mlListingService";
import { supabase } from "../config/supabase";
import { MLApiClient } from "../services/mlApiClient";
import { runOperationShadow } from "../ml/telemetry/operationShadow";
import { getHealthRefreshQueue } from "../queues/healthQueue";
import { ListingSyncJobService } from "../services/listingSyncJobService";
import { isListingSyncJobStale, isRecentListingSyncTerminalStatus } from "../services/listingSyncStatus";

const HEALTH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function isHealthCacheStale(lastUpdated: string | null | undefined): boolean {
    if (!lastUpdated) return true;
    const updatedAt = new Date(lastUpdated).getTime();
    return !Number.isFinite(updatedAt) || Date.now() - updatedAt >= HEALTH_CACHE_TTL_MS;
}

async function enqueueItemHealth(ownerId: string, itemId: string, source: string): Promise<boolean> {
    try {
        const window = Math.floor(Date.now() / HEALTH_CACHE_TTL_MS);
        await getHealthRefreshQueue().add(`health-read-${itemId}`, {
            ownerId,
            itemIds: [itemId],
            source,
        }, {
            jobId: `health-read-v2-${ownerId}-${itemId}-${window}`,
        });
        return true;
    } catch (error: any) {
        console.error(`[MLListingController] Falha ao enfileirar Health de ${itemId}:`, error.message);
        return false;
    }
}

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
            const requestedPage = Number(req.query.page);
            const requestedPageSize = Number(req.query.page_size);
            const search = typeof req.query.search === 'string' ? req.query.search : '';
            const hasPagination = Number.isFinite(requestedPage) && requestedPage > 0;

            if (!targetOwnerId) {
                return res.status(400).json({ error: "owner_id é obrigatório" });
            }

            // 1. Verificar se temos anúncios no banco
            const pageResult = hasPagination
                ? await MLListingService.getListingsPage(
                    targetOwnerId,
                    requestedPage,
                    Number.isFinite(requestedPageSize) ? requestedPageSize : 50,
                    search
                )
                : null;
            const items = pageResult?.items || await MLListingService.getListingsFromDb(targetOwnerId);

            // 2. Sincronizar apenas se for solicitado sync forçado
            // Se não houver itens, o frontend decidirá mostrar o botão de primeira sincronização
            if (forceSync) {
                // Sincronização forçada solicitada
                const { job, source } = await ListingSyncJobService.enqueue(userId, targetOwnerId);
                return res.status(202).json({
                    items,
                    ...(pageResult ? { pagination: pageResult.pagination } : {}),
                    sync_job: { id: job.id, status: job.status, source },
                });
            }


            return res.json({
                items,
                ...(pageResult ? { pagination: pageResult.pagination } : {})
            });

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
            const targetItemIds = typeof req.query.item_ids === 'string'
                ? req.query.item_ids.split(',').map(id => id.trim()).filter(Boolean).slice(0, 50)
                : [];

            if (!targetOwnerId) {
                return res.status(400).json({ error: "Owner ID é obrigatório" });
            }

            const { supabase } = await import("../config/supabase.js");

            let query = supabase
                .from('item_pricing')
                .select('*')
                .eq('owner_id', targetOwnerId);

            if (targetItemId) {
                query = query.eq('item_id', targetItemId);
            } else if (targetItemIds.length > 0) {
                query = query.in('item_id', targetItemIds);
            }

            const { data, error } = await query;

            if (error) throw error;

            const results = data || [];
            const margins = results
                .map((item: any) => Number(item.profit_margin))
                .filter((margin: number) => Number.isFinite(margin));

            return res.json({
                results,
                summary: {
                    pricing_count: results.length,
                    margin_count: margins.length,
                    average_profit_margin: margins.length > 0
                        ? margins.reduce((total: number, margin: number) => total + margin, 0) / margins.length
                        : null
                }
            });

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

            const { supabase } = await import("../config/supabase.js");

            const data = await runOperationShadow(
                'PRICING_SAVE_LOCAL',
                { items: 1 },
                async () => {
                    const { data: savedPricing, error } = await supabase
                        .from('item_pricing')
                        .upsert({
                            ...pricingData,
                            updated_at: new Date().toISOString(),
                        }, {
                            onConflict: 'item_id,owner_id'
                        })
                        .select()
                        .single();

                    if (error) {
                        console.error(`[MLListingController] ❌ Erro ao realizar upsert de pricing para ${pricingData.item_id}:`, error.message);
                        throw error;
                    }

                    return savedPricing;
                },
            );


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
            const { owner_id, item_id, duplications } = req.body;

            if (!owner_id || !item_id) {
                return res.status(400).json({ error: "owner_id e item_id são obrigatórios" });
            }

            // Se não houver array de duplicações, trata como duplicação única (compatibilidade)
            if (!duplications || !Array.isArray(duplications)) {
                if (!req.body.new_title) {
                    return res.status(400).json({ error: "new_title é obrigatório" });
                }
                const result = await MLListingService.duplicateItem(userId, req.body);
                return res.json(result);
            }

            // Processamento Profissional em Lote (Batch)
            const results = [];
            for (const dup of duplications) {
                const options = {
                    owner_id,
                    item_id,
                    new_title: dup.new_title || dup.title,
                    long_tail: dup.long_tail || dup.longTail,
                    custom_sku: dup.sku || dup.custom_sku,
                    ignore_gtin: req.body.ignore_gtin
                };

                console.log(`[MLListingController] Criando anúncio (lote): ${options.new_title}`);
                const result = await MLListingService.duplicateItem(userId, options as any);
                results.push(result);

                if (result.needs_manual_input) {
                    return res.json({
                        success: false,
                        needs_manual_input: true,
                        missing_attributes: result.missing_attributes,
                        results_so_far: results
                    });
                }
            }

            return res.json({ success: true, batch_results: results });

        } catch (error: unknown) {
            const err = error as any;
            console.error("[MLListingController] Erro no fluxo de criação:", err.response?.data || err.message);
            return res.status(500).json({
                error: "Erro ao processar criação de anúncios no Mercado Livre",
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

            // `updates.price` nesta tela representa o Preço Final desejado.
            // O preço real do anúncio permanece em ml_listings.price e só muda por sincronização com o ML.
            if (updates.price !== undefined) {
                const finalPrice = Number(updates.price);
                if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
                    return res.status(400).json({ error: "Preço Final deve ser um valor maior que zero" });
                }

                const { MLPriceService } = await import("../services/mlPriceService.js");
                const result = await runOperationShadow(
                    'PRICE_CALCULATE',
                    { items: 1 },
                    () => MLPriceService.updateLocalFinalPrice(userId, owner_id, itemId, finalPrice),
                );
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
            const itemId = req.params.itemId;
            const ownerId = req.query.owner_id as string;

            if (!ownerId || !itemId) {
                return res.status(400).json({ error: "owner_id e itemId são obrigatórios" });
            }

            // 1. Tentar buscar do Cache primeiro
            const { supabase } = await import("../config/supabase.js");
            const { data: cacheData } = await supabase
                .from('ml_item_health_cache')
                .select('*')
                .eq('owner_id', ownerId)
                .eq('item_id', itemId)
                .single();

            if (cacheData) {
                const isStale = isHealthCacheStale(cacheData.last_updated);
                const refreshQueued = isStale
                    ? await enqueueItemHealth(ownerId, itemId, 'performance_cache_stale')
                    : false;
                // Se já sabemos que não é suportado (baseado em status ou catálogo)
                // ou se o cache é recente, retornamos ele.
                return res.json({
                    id: itemId,
                    score: cacheData.health_score,
                    level: cacheData.health_level,
                    is_cached: true,
                    is_stale: isStale,
                    refresh_queued: refreshQueued,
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
                .eq('owner_id', ownerId)
                .eq('item_id', itemId)
                .maybeSingle();

            if (itemInfo) {
                if (itemInfo.status !== 'active' || itemInfo.catalog_listing) {
                    return res.status(400).json({
                        error: "bad_request",
                        message: "Entity not calculated: Product items or non-active items are not supported"
                    });
                }
            }

            // 3. Fallback: API Real se não houver cache ou for elegível
            if (!itemInfo) {
                return res.status(404).json({
                    error: "not_found",
                    message: "AnÃºncio nÃ£o encontrado para esta conta."
                });
            }

            const refreshQueued = await enqueueItemHealth(ownerId, itemId, 'performance_cache_miss');
            return res.status(refreshQueued ? 202 : 503).json({
                id: itemId,
                pending: refreshQueued,
                refresh_queued: refreshQueued,
                message: refreshQueued
                    ? "Os dados de qualidade estÃ£o sendo atualizados em segundo plano."
                    : "NÃ£o foi possÃ­vel agendar a atualizaÃ§Ã£o de qualidade."
            });

        } catch (error: any) {
            const mlError = error.response?.data;
            const status = error.response?.status;

            if (status === 400 || status === 404) {
                // Silenciar erros conhecidos de "não suportado"
                // Performance não suportada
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
            const itemId = req.params.itemId;
            const ownerId = req.query.owner_id as string;

            if (!ownerId || !itemId) {
                return res.status(400).json({ error: "owner_id e itemId são obrigatórios" });
            }

            // 1. Tentar buscar do Cache primeiro
            const { supabase } = await import("../config/supabase.js");
            const { data: cacheData } = await supabase
                .from('ml_item_health_cache')
                .select('*')
                .eq('owner_id', ownerId)
                .eq('item_id', itemId)
                .single();

            if (cacheData && cacheData.experience_color) {
                const isStale = isHealthCacheStale(cacheData.last_updated);
                const refreshQueued = isStale
                    ? await enqueueItemHealth(ownerId, itemId, 'experience_cache_stale')
                    : false;
                return res.json({
                    id: itemId,
                    is_cached: true,
                    is_stale: isStale,
                    refresh_queued: refreshQueued,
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
                .eq('owner_id', ownerId)
                .eq('item_id', itemId)
                .maybeSingle();

            if (itemInfo) {
                if (itemInfo.status !== 'active' || itemInfo.catalog_listing) {
                    return res.status(400).json({
                        error: "bad_request",
                        message: "Entity not calculated: Product items or non-active items are not supported"
                    });
                }
            }

            // 3. Fallback: API Real se não houver cache
            if (!itemInfo) {
                return res.status(404).json({
                    error: "not_found",
                    message: "AnÃºncio nÃ£o encontrado para esta conta."
                });
            }

            const refreshQueued = await enqueueItemHealth(ownerId, itemId, 'experience_cache_miss');
            return res.status(refreshQueued ? 202 : 503).json({
                id: itemId,
                pending: refreshQueued,
                refresh_queued: refreshQueued,
                message: refreshQueued
                    ? "Os dados de experiÃªncia estÃ£o sendo atualizados em segundo plano."
                    : "NÃ£o foi possÃ­vel agendar a atualizaÃ§Ã£o de experiÃªncia."
            });

        } catch (error: any) {
            const mlError = error.response?.data;
            const status = error.response?.status;

            if (status === 400 || status === 404) {
                // Experiência não suportada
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
            const { owner_id, ml_user_id } = req.query;
            if (!owner_id) return res.status(400).json({ error: "owner_id é obrigatório" });

            let query = supabase
                .from('ml_tokens')
                .select('sync_status, sync_progress')
                .eq('owner_id', owner_id);

            if (ml_user_id) {
                query = query.eq('ml_user_id', ml_user_id);
            }

            const [{ data, error }, { data: latestJob, error: jobError }] = await Promise.all([
                query.limit(1).maybeSingle(),
                supabase
                    .from('ml_listing_sync_jobs')
                    .select('id,status,created_at,updated_at,error_message')
                    .eq('owner_id', owner_id)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle(),
            ]);

            if (error) throw error;
            if (jobError) throw jobError;

            const activeJob = latestJob && ['queued', 'processing'].includes(latestJob.status)
                ? latestJob
                : null;

            if (activeJob && isListingSyncJobStale(activeJob)) {
                return res.json({
                    status: 'error',
                    progress: 0,
                    stalled: true,
                    job_id: activeJob.id,
                    message: 'A sincronização não iniciou no tempo esperado. Tente novamente.',
                });
            }

            if (activeJob) {
                return res.json({
                    status: 'syncing',
                    progress: Math.max(1, Number(data?.sync_progress || 0)),
                    stalled: false,
                    job_id: activeJob.id,
                });
            }

            if (latestJob?.status === 'completed' && isRecentListingSyncTerminalStatus(latestJob)) {
                return res.json({
                    status: 'completed',
                    progress: 100,
                    stalled: false,
                    job_id: latestJob.id,
                });
            }

            if (latestJob?.status === 'failed' && isRecentListingSyncTerminalStatus(latestJob)) {
                return res.json({
                    status: 'error',
                    progress: 0,
                    stalled: false,
                    job_id: latestJob.id,
                    message: latestJob.error_message || 'A sincronização não pôde ser concluída.',
                });
            }

            if (data?.sync_status === 'syncing') {
                return res.json({
                    status: 'error',
                    progress: 0,
                    stalled: true,
                    message: 'O estado da sincronização ficou inconsistente. Inicie uma nova sincronização.',
                });
            }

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

    /**
     * GET /api/ml/predict-category?title=...&owner_id=...
     */
    async predictCategory(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { title, owner_id } = req.method === 'POST' ? req.body : req.query;
            if (!title || !owner_id) return res.status(400).json({ error: "Título e owner_id são obrigatórios" });

            const result = await MLListingService.predictCategory(userId, owner_id as string, title as string);
            return res.json(result);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao predizer categoria:", error.response?.data || error.message);
            return res.status(500).json({ error: "Erro ao prever categoria", details: error.response?.data });
        }
    }

    async getRootCategories(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id } = req.query;
            if (!owner_id) return res.status(400).json({ error: "owner_id é obrigatório" });
            const result = await MLListingService.getRootCategories(userId, owner_id as string);
            return res.json(result);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar categorias raiz:", error.response?.data || error.message);
            return res.status(500).json({ error: "Erro ao buscar categorias", details: error.response?.data });
        }
    }

    async getCategory(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const categoryId = req.params.id;
            const { owner_id } = req.query;
            if (!owner_id || !categoryId) return res.status(400).json({ error: "owner_id e id da categoria são obrigatórios" });
            const result = await MLListingService.getCategory(userId, owner_id as string, categoryId);
            return res.json(result);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar categoria:", error.response?.data || error.message);
            return res.status(500).json({ error: "Erro ao buscar detalhes da categoria", details: error.response?.data });
        }
    }

    /**
     * GET /api/ml/category-attributes?category_id=...&owner_id=...
     */
    async getCategoryAttributes(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { category_id, owner_id, type } = req.method === 'POST' ? req.body : req.query;

            if (!category_id || !owner_id) return res.status(400).json({ error: "category_id e owner_id são obrigatórios" });

            if (type === 'grids') {
                const result = await MLListingService.getCategorySizeGrids(userId, owner_id as string, category_id as string);
                return res.json(result);
            }

            const result = await MLListingService.getCategoryAttributes(userId, owner_id as string, category_id as string);
            return res.json(result);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar atributos de categoria:", error.response?.data || error.message);
            return res.status(500).json({ error: "Erro ao buscar atributos", details: error.response?.data });
        }
    }

    /**
     * POST /api/ml/size-grids
     * Busca as guias de tamanho criadas pelo próprio vendedor
     */
    async getUserSizeGrids(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, domain_id, attributes } = req.method === 'POST' ? req.body : req.query;
            if (!owner_id || !domain_id) return res.status(400).json({ error: "owner_id e domain_id são obrigatórios" });
            const result = await MLListingService.getUserSizeGrids(userId, owner_id as string, domain_id as string, attributes);
            return res.json(result);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar guias do usuário:", error.response?.data || error.message);
            if (error.response?.data?.error === 'filters_validation_error') {
                return res.status(400).json(error.response.data);
            }
            return res.status(500).json({ error: "Erro ao buscar guias de tamanho" });
        }
    }

    async createItemFromZero(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, data, scaling } = req.body;
            if (!owner_id || !data) return res.status(400).json({ error: "owner_id e data são obrigatórios" });

            // Passamos o scaling dentro do objeto data para simplicidade no service
            const result = await MLListingService.createItemFromZero(userId, owner_id, { ...data, scaling });
            const rows = Array.isArray(result?.results) ? result.results : [result];
            const persistencePending = rows.some((row: any) => row?.local_persistence !== 'persisted');
            const persistenceFailed = rows.some((row: any) => row?.local_persistence === 'failed');
            return res.status(persistencePending ? 202 : 200).json({
                ...result,
                persistence_pending: persistencePending,
                ...(persistencePending ? {
                    message: persistenceFailed
                        ? 'Anúncio publicado no Mercado Livre, mas a gravação no painel ainda não foi confirmada. Não publique novamente; use Sincronizar.'
                        : 'Anúncio publicado. A confirmação no painel está sendo concluída automaticamente.',
                } : {}),
            });
        } catch (error: any) {
            console.error("[MLListingController] Erro ao criar anúncio do zero:", error.response?.data || error.message);
            return res.status(500).json({
                error: (error.response?.data?.message || "Erro ao criar anúncio do zero"),
                details: error.response?.data
            });
        }
    }

    /**
     * POST /api/ml/pictures/upload
     */
    async uploadPicture(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const ownerId = req.body.owner_id;
            const file = req.file;

            if (!ownerId) return res.status(400).json({ error: "owner_id é obrigatório" });
            if (!file) return res.status(400).json({ error: "Arquivo não enviado" });

            const result = await MLListingService.uploadPicture(
                userId,
                ownerId,
                file.buffer,
                file.originalname,
                file.mimetype
            );

            return res.json(result);
        } catch (error: any) {
            console.error("[MLListingController] Erro no upload de imagem para ML:", error.response?.data || error.message);
            return res.status(500).json({
                error: (error.response?.data?.message || "Erro no upload da imagem"),
                details: error.response?.data
            });
        }
    }

    async createSizeChart(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, ...chartData } = req.body;

            if (!owner_id) return res.status(400).json({ error: "owner_id é obrigatório" });

            const result = await MLListingService.createSizeChart(userId, owner_id, chartData);
            return res.json(result);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao criar Size Chart:", error.response?.data || error.message);
            return res.status(error.response?.status || 500).json({
                error: (error.response?.data?.message || "Erro ao criar tabela de medidas"),
                details: error.response?.data
            });
        }
    }

    async getChartTechnicalSheet(req: AuthenticatedRequest, res: Response) {
        console.log(`[MLListingController] getChartTechnicalSheet - Method: ${req.method} - Body:`, JSON.stringify(req.body));
        try {
            const userId = req.user!.id;
            const ownerId = (req.query.owner_id || req.body.owner_id) as string;
            const domainId = (req.query.domain_id || req.body.domain_id) as string;
            const attributes = req.body.attributes || [];

            if (!ownerId || !domainId) {
                return res.status(400).json({ error: "owner_id e domain_id são obrigatórios" });
            }

            const result = await MLListingService.getChartTechnicalSheet(userId, ownerId, domainId, attributes);
            return res.json(result);
        } catch (error: any) {
            const errorData = error.response?.data;
            const status = error.response?.status || 500;
            
            console.error(`[MLListingController] Erro ${status} ao buscar ficha técnica da guia:`, errorData || error.message);
            
            return res.status(status).json({
                error: (errorData?.message || "Erro ao buscar ficha técnica"),
                details: errorData || error.message
            });
        }
    }

    /**
     * POST /api/ml/drafts/import
     * Recebe um rascunho extraído pela extensão e salva no banco
     */
    async importDraft(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, title, payload } = req.body;

            if (!owner_id || !payload) {
                return res.status(400).json({ error: "owner_id e payload são obrigatórios" });
            }

            const { data, error } = await supabase
                .from('ml_draft_listings')
                .insert({
                    user_id: userId,
                    owner_id,
                    title: title || payload['Título'] || 'Sem título',
                    payload,
                    status: 'pending'
                })
                .select()
                .single();

            if (error) throw error;

            return res.json({ success: true, draft: data });
        } catch (error: any) {
            console.error("[MLListingController] Erro ao importar rascunho:", error.message);
            return res.status(500).json({ error: "Erro ao salvar rascunho no banco de dados" });
        }
    }

    /**
     * GET /api/ml/drafts
     * Lista rascunhos pendentes de um vendedor
     */
    async getDrafts(req: AuthenticatedRequest, res: Response) {
        try {
            const { owner_id } = req.query;

            if (!owner_id) {
                return res.status(400).json({ error: "owner_id é obrigatório" });
            }

            const { data, error } = await supabase
                .from('ml_draft_listings')
                .select('*')
                .eq('owner_id', owner_id)
                .eq('status', 'pending')
                .order('created_at', { ascending: false });

            if (error) throw error;

            return res.json(data);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao buscar rascunhos:", error.message);
            return res.status(500).json({ error: "Erro ao buscar rascunhos no banco de dados" });
        }
    }

    /**
     * PUT /api/ml/drafts/:id
     * Atualiza um rascunho (status, payload, etc)
     */
    async updateDraft(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            const updates = req.body;

            const { data, error } = await supabase
                .from('ml_draft_listings')
                .update(updates)
                .eq('id', id)
                .select()
                .single();

            if (error) throw error;

            return res.json(data);
        } catch (error: any) {
            console.error("[MLListingController] Erro ao atualizar rascunho:", error.message);
            return res.status(500).json({ error: "Erro ao atualizar rascunho" });
        }
    }

    async deleteDraft(req: any, res: any) {
        const { id } = req.params;
        try {
            const { error } = await supabase
                .from('ml_draft_listings')
                .delete()
                .eq('id', id);

            if (error) throw error;
            res.json({ success: true });
        } catch (error: any) {
            console.error("[MLListingController] Erro ao deletar rascunho:", error);
            res.status(500).json({ error: error.message });
        }
    }
}
