import { supabase } from "../config/supabase";
import { MLTokenService } from "./mlTokenService";
import { ClickUpService, ClickUpTask } from "./clickupService";
import { logSystemEvent } from "../utils/logger";
import { getClientQueue, getPerformanceBatchQueue } from "../queues/robotQueue";
import { LockService } from "../utils/lock";
import { redis } from "../config/redis";
import { MLApiClient } from "./mlApiClient";
import { RobotSettings, AccountRobotSettings } from "./robotSettings";
import { isRobotPlan } from "./robotJobRules";
import { robotDeliveryOptionId } from "../config/clickupDeliveryType";

export interface RobotScanResult {
    ownerId: string;
    mlUserId: string;
    catalog: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    moderations: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    competition: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    quality: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    categoryCheck: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    fullInventory: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    pricingCheck: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    purchaseExperience: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
}

export interface HealthData {
    itemId: string;
    healthScore: number;
    healthLevel: string;
    healthPendingTitles: string[];
    experienceColor: string;
    experienceValue: number;
    experienceSummary: string;
    // false quando o ML não devolveu a experiência: o cache mantém a última cor conhecida.
    hasExperience?: boolean;
}

type RobotAccountContext = {
    account: any;
    userRole: any;
};

/**
 * Anúncio que não existe mais (400/404) vira "sem dado"; qualquer outro erro (limite do ML, 429, 5xx) sobe,
 * para o check inteiro ser refeito mais tarde em vez de pular aquele anúncio em silêncio.
 */
const onlyMissing = (err: any) => {
    if (err?.response?.status === 400 || err?.response?.status === 404) return null;
    throw err;
};

export class MLRobotService {
    // Variáveis de qualidade que o usuário deseja monitorar
    private static readonly QUALITY_KEYS = [
        'UP_PROMOTIONS',
        'UP_PRICE',
        'UP_PICTURES',
        'UP_TECHNICAL_SPECIFICATIONS_MAIN',
        'UP_GTIN'
    ];

    static async dispatcher(): Promise<void> {
        if (!(await RobotSettings.masterOn())) {
            console.log("[DISPATCHER] Robô desativado em Gestão operacional › Configurações › Robô. Nada a fazer.");
            return;
        }
        console.log("🤖 [DISPATCHER] Iniciando distribuição de tarefas do robô...");

        const { data: accounts, error } = await supabase
            .from('ml_tokens')
            .select('owner_id, ml_user_id, is_robot_active, refresh_fail_count, plano')
            .eq('is_robot_active', true)
            .or('refresh_fail_count.is.null,refresh_fail_count.lt.3');

        if (error) {
            console.error("[DISPATCHER] Erro ao buscar contas:", error);
            throw error;
        }

        const ownerIds = (accounts || []).map(a => a.owner_id).filter(Boolean);

        // Roles que NUNCA devem ser auditadas pelo robô
        const EXCLUDED_ROLES = ['admin', 'funcionario'];

        // TIPO 1 - Cliente SaaS: owner_id = user_id na user_roles
        const { data: saasRoles } = await supabase
            .from('user_roles')
            .select('user_id, role, is_active')
            .in('user_id', ownerIds)
            .eq('is_active', true)
            .not('role', 'in', `(${EXCLUDED_ROLES.join(',')})`);

        // TIPO 2 - Cliente Gestão/Publicidade/etc: owner_id = linked_owner_id na user_roles
        const { data: managedRoles } = await supabase
            .from('user_roles')
            .select('linked_owner_id, role, is_active')
            .in('linked_owner_id', ownerIds)
            .eq('is_active', true)
            .not('role', 'in', `(${EXCLUDED_ROLES.join(',')})`);

        // Conjunto unificado de owner_ids válidos para auditoria
        const activeOwnerIds = new Set([
            ...(saasRoles || []).map((r: any) => r.user_id),
            ...(managedRoles || []).map((r: any) => r.linked_owner_id),
        ]);

        console.log(`[DISPATCHER] Total de contas com robô ativo em ml_tokens: ${accounts?.length || 0}`);
        console.log(`[DISPATCHER] Segmentação: ${(saasRoles || []).length} SaaS ativos, ${(managedRoles || []).length} Gestão ativos.`);
        console.log(`[DISPATCHER] Contas válidas final (após filtros de role): ${activeOwnerIds.size}`);

        let enqueuedCount = 0;
        const today = new Date().toISOString().split('T')[0];

        for (const account of (accounts || [])) {
            if (!activeOwnerIds.has(account.owner_id)) {
                console.log(`[DISPATCHER] 🚫 Descartando ${account.owner_id}: Role excluída ou usuário inativo.`);
                continue;
            }
            if (!isRobotPlan(account.plano)) {
                console.log(`[DISPATCHER] 🚫 Descartando ${account.owner_id}: plano "${account.plano || 'sem plano'}" (robô só roda para Gestão e Publicidade).`);
                continue;
            }

            console.log(`[DISPATCHER] ✅ Enfileirando Auditoria para ${account.owner_id} (${account.ml_user_id})`);
            // jobId único por dia/cliente para evitar duplicidade na fila
            await getClientQueue().add(`audit-${account.owner_id}`, { 
                ownerId: account.owner_id 
            }, { 
                jobId: `audit-${account.owner_id}-${today}` 
            });
            enqueuedCount++;
        }

        console.log(`✅ [DISPATCHER] Finalizado. ${enqueuedCount} clientes adicionados à fila.`);
    }

    static async scanAllClients(): Promise<RobotScanResult[]> {
        console.log("🤖 Iniciando varredura global do robô...");
        if (!(await RobotSettings.masterOn())) { console.log("[ROBOT] Robô desativado na configuração geral; varredura ignorada."); return []; }

        const { data: accounts, error } = await supabase
            .from('ml_tokens')
            .select('id, owner_id, ml_user_id, list_id, plano, health_threshold, experience_threshold, low_stock_threshold, is_robot_active');

        if (error) {
            console.error("Erro ao buscar contas para varredura:", error);
            throw error;
        }

        const ownerIds = (accounts || []).map(a => a.owner_id).filter(Boolean);
        const { data: directRoles } = await supabase
            .from('user_roles')
            .select('user_id, role, is_active')
            .in('user_id', ownerIds);

        const { data: linkedRoles } = await supabase
            .from('user_roles')
            .select('linked_owner_id, role, is_active')
            .in('linked_owner_id', ownerIds);

        const roleMap = new Map((directRoles || []).map((r: any) => [r.user_id, r]));
        (linkedRoles || []).forEach((r: any) => {
            if (!roleMap.has(r.linked_owner_id)) roleMap.set(r.linked_owner_id, r);
        });

        const results: RobotScanResult[] = [];

        for (const account of (accounts || [])) {
            const userRole = roleMap.get(account.owner_id);

            // Pular usuários inativos ou sem role
            if (!userRole || userRole.is_active === false) {
                console.log(`[Robot] Pulando ${account.owner_id}: Usuário inativo ou sem role.`);
                continue;
            }

            try {
                // Pular se o robô estiver desativado para esta conta específica
                if (account.is_robot_active === false) {
                    console.log(`[Robot] Pulando ${account.owner_id} (${account.ml_user_id}): Robô desativado na configuração da conta.`);
                    continue;
                }

                await new Promise(resolve => setTimeout(resolve, 1000));

                // Determinar se é Gestão: role = 'cliente' + plano = 'Gestão'
                const isGestao = MLRobotService.shouldCreateClickUpTasks(account, userRole);

                const clientResult = await MLRobotService.scanSingleClient(
                    account.owner_id,
                    isGestao,
                    account.list_id,
                    {
                        health: account.health_threshold ?? 60,
                        experience: account.experience_threshold ?? 100
                    }
                );
                results.push(clientResult);
            } catch (err: any) {
                console.error(`❌ Erro ao processar cliente ${account.owner_id}:`, err.message);
            }
        }

        // HEARTBEAT LOG
        logSystemEvent('info', `Varredura global do robô finalizada com sucesso.`, {
            accounts_processed: results.length,
            total_accounts: accounts?.length || 0
        });

        return results;
    }

    private static createEmptyResult(ownerId: string, mlUserId: string): RobotScanResult {
        return {
            ownerId,
            mlUserId,
            catalog: { status: 'success', data: [] },
            moderations: { status: 'success', data: [] },
            competition: { status: 'success', data: [] },
            quality: { status: 'success', data: [] },
            categoryCheck: { status: 'success', data: [] },
            fullInventory: { status: 'success', data: [] },
            pricingCheck: { status: 'success', data: [] },
            purchaseExperience: { status: 'success', data: [] }
        };
    }

    static async checkGeneralMetadata(ownerId: string): Promise<void> {
        // Trava para evitar que dois workers processem o mesmo cliente ao mesmo tempo
        const lockKey = `process-client-${ownerId}`;
        const lockAcquired = await LockService.acquire(lockKey, 600); // 10 minutos de trava
        
        if (!lockAcquired) {
            console.log(`[ROBOT] ⏩ Skip: Auditoria Geral para ${ownerId} já está sendo processada por outro worker.`);
            return;
        }

        try {
            if (!(await RobotSettings.masterOn())) { console.log(`[ROBOT] Robô desativado; pulando ${ownerId}.`); return; }
            console.log(`[ROBOT] 🛡️ Iniciando Auditoria Geral para ${ownerId}`);
            const { account, userRole } = await this.getAccountContext(ownerId);
            if (!this.isProcessableAccount(account, userRole)) {
                console.log(`[ROBOT] Pulando ${ownerId}: conta sem role ativo ou robô desativado.`);
                return;
            }

            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", ownerId);
            const result = this.createEmptyResult(ownerId, mlUserId);

        const fetchAllIds = async (params: any) => {
            let allIds: string[] = [];
            let offset = 0;
            const limit = 50;
            let hasMore = true;

            while (hasMore) {
                const response = await MLApiClient.get(
                    `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                    {
                        params: { ...params, limit, offset },
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );
                const results = response.data.results || [];
                allIds = [...allIds, ...results];
                if (results.length < limit || allIds.length >= 1000) hasMore = false;
                else offset += limit;
            }
            return allIds;
        };

        // 1. Catálogo
        if (await AccountRobotSettings.on(ownerId, "CATALOG_ELIGIBILITY")) try {
            const catalogItemIds = await fetchAllIds({ tags: 'catalog_listing_eligible' });
            result.catalog.data = { total: catalogItemIds.length, items: catalogItemIds };
            console.log(`[ROBOT] 📦 ${ownerId}: ${catalogItemIds.length} itens elegíveis para catálogo.`);
        } catch (err: any) {
            result.catalog.status = 'error';
            result.catalog.error = err.message;
        }

        // 2. Moderações
        if (await AccountRobotSettings.on(ownerId, "MODERATION")) try {
            const moderatedIds = await fetchAllIds({ status: 'under_review' });
            const pausedIds = await fetchAllIds({ status: 'paused' });
            const issuesIds = await fetchAllIds({ status: 'active', tags: 'poor_quality_thumbnail' });
            const potentialItemIds = Array.from(new Set([...moderatedIds, ...pausedIds, ...issuesIds])).slice(0, 50);

            const stats = [];
            for (let i = 0; i < potentialItemIds.length; i += 5) {
                const chunk = potentialItemIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/moderations/last_moderation/${itemId}-ITM`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, moderation: r.data })).catch(onlyMissing)
                ));
                stats.push(...res.filter(r => r !== null));
                await new Promise(r => setTimeout(r, 200));
            }
            result.moderations.data = { total_verified: potentialItemIds.length, details: stats };
            console.log(`[ROBOT] ⚠️ ${ownerId}: ${stats.length} moderações identificadas.`);
        } catch (err: any) {
            result.moderations.status = 'error';
            result.moderations.error = err?.message;
        }

        // 3. Competição
        if (await AccountRobotSettings.on(ownerId, "COMPETITION") || await AccountRobotSettings.on(ownerId, "PRICE_TO_WIN_GAP")) try {
            const inCatalogIds = await fetchAllIds({ catalog_listing: 'true' });
            const sampleIds = inCatalogIds.slice(0, 20);
            const stats = [];
            for (let i = 0; i < sampleIds.length; i += 5) {
                const chunk = sampleIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/items/${itemId}/price_to_win?version=v2`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, data: r.data })).catch(onlyMissing)
                ));
                stats.push(...res.filter(r => r !== null));
                await new Promise(r => setTimeout(r, 200));
            }
            result.competition.data = { total_in_catalog: inCatalogIds.length, results: stats };
            console.log(`[ROBOT] 🏆 ${ownerId}: ${stats.length} anúncios perdendo no catálogo.`);
        } catch (err: any) {
            result.competition.status = 'error';
            result.competition.error = err?.message;
        }

        // 5. Categoria Incorreta (Domain Discovery)
        if (await AccountRobotSettings.on(ownerId, "INCORRECT_CATEGORY")) try {
            const recentResponse = await MLApiClient.get(
                `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                {
                    params: {
                        status: 'active',
                        orders: 'start_time_desc',
                        limit: 20,
                        attributes: 'results'
                    },
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const recentIds = recentResponse.data.results || [];
            const categoryDivergences = [];

            if (recentIds.length > 0) {
                const itemsDetails = await MLApiClient.get(`https://api.mercadolibre.com/items?ids=${recentIds.join(',')}&attributes=id,title,category_id`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });

                for (const item of itemsDetails.data) {
                    if (!item.body?.title) continue;
                    const prediction = await MLApiClient.get(
                        `https://api.mercadolibre.com/sites/MLB/domain_discovery/search?q=${encodeURIComponent(item.body.title)}`,
                        { headers: { Authorization: `Bearer ${accessToken}` } }
                    );

                    const suggested = prediction.data[0];
                    if (suggested && suggested.category_id !== item.body.category_id) {
                        categoryDivergences.push({
                            itemId: item.body.id,
                            currentCategoryId: item.body.category_id,
                            suggestedCategoryId: suggested.category_id,
                            suggestedCategoryName: suggested.category_name,
                            title: item.body.title
                        });
                    }
                    await new Promise(r => setTimeout(r, 300));
                }
            }
            result.categoryCheck.data = categoryDivergences;
            console.log(`[ROBOT] 📂 ${ownerId}: ${categoryDivergences.length} divergências de categoria.`);
        } catch (err: any) {
            result.categoryCheck.status = 'error';
            result.categoryCheck.error = err?.message;
        }

        // 6. Estoque Parado no FULL (Fulfillment) — limite de saúde configurável (padrão 30%)
        const fullHealthBelow = await RobotSettings.num("FULL_INVENTORY_LOW_HEALTH", "health_below", 0.3);
        if (await AccountRobotSettings.on(ownerId, "FULL_INVENTORY_LOW_HEALTH")) try {
            const fullResponse = await MLApiClient.get(
                `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                {
                    params: {
                        status: 'active',
                        logistic_type: 'fulfillment',
                        limit: 50
                    },
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const fullIds = fullResponse.data.results || [];
            const lowHealthItems: any[] = [];

            if (fullIds.length > 0) {
                for (let i = 0; i < fullIds.length; i += 20) {
                    const chunk = fullIds.slice(i, i + 20);
                    const itemsDetails = await MLApiClient.get(`https://api.mercadolibre.com/items?ids=${chunk.join(',')}&attributes=id,title,health,sold_quantity`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    });

                    itemsDetails.data.forEach((item: any) => {
                        const health = item.body.health || 0;
                        if (health < fullHealthBelow) {
                            lowHealthItems.push({
                                itemId: item.body.id,
                                title: item.body.title,
                                health: (health * 100).toFixed(0),
                                total_sold: item.body.sold_quantity
                            });
                        }
                    });
                    if (i + 20 < fullIds.length) await new Promise(r => setTimeout(r, 400));
                }
            }
            result.fullInventory.data = lowHealthItems;
            console.log(`[ROBOT] 🚛 ${ownerId}: ${lowHealthItems.length} itens com baixa saúde no FULL.`);
        } catch (err: any) {
            result.fullInventory.status = 'error';
            result.fullInventory.error = err?.message;
        }

        // 7. Preço painel × Mercado Livre (preço calculado no painel vs. preço atual no ML)
        if (await AccountRobotSettings.on(ownerId, "PRICE_PANEL_VS_ML")) {
            try { result.pricingCheck.data = await this.computePricingDivergence(ownerId, accessToken); }
            catch (err: any) { result.pricingCheck.status = 'error'; result.pricingCheck.error = err?.message; }
        }

        // Se algum check falhou por limite do Mercado Livre, refaz a auditoria inteira mais tarde (o worker reagenda),
        // em vez de seguir com o resultado incompleto e o cliente ficar sem os problemas daquele dia.
        const gatewayFailures = Object.entries(result).filter(([, v]: any) => v && v.status === 'error' && /Orçamento global do Mercado Livre|Gateway distribuído indisponível|status code 429/i.test(String(v.error || '')));
        if (gatewayFailures.length) {
            throw new Error(`Orçamento global do Mercado Livre indisponível na auditoria (${gatewayFailures.map(([k]) => k).join(', ')}); reagendando.`);
        }

        const isGestao = this.shouldCreateClickUpTasks(account, userRole);
        const targetListId = isGestao ? await this.getGeraisListId(account?.list_id) : null;

        console.log(`[ROBOT] 👤 Contexto: ${isGestao ? 'GESTÃO' : 'SAAS'} | Lista: ${targetListId || 'N/A'}`);
        await MLRobotService.processRobotLogic(result, targetListId, isGestao || false);

        // --- NOVO: Enfileirar lotes de performance para 100% dos anúncios ---
        // Só quando algum check de qualidade/experiência estiver ligado na configuração do robô.
        if (await AccountRobotSettings.any(ownerId, "QUALITY_UP_PROMOTIONS", "QUALITY_UP_PRICE", "QUALITY_UP_PICTURES", "QUALITY_UP_TECHNICAL_SPECIFICATIONS_MAIN", "QUALITY_UP_GTIN", "PURCHASE_EXPERIENCE_ISSUE")) try {
            const { data: dbItems } = await supabase
                .from('ml_listings')
                .select('item_id')
                .eq('owner_id', ownerId)
                .eq('status', 'active')
                .eq('catalog_listing', false);

            const allItemIds = dbItems?.map(i => i.item_id) || [];
            
            if (allItemIds.length > 0) {
                const batchSize = 50;
                const today = new Date().toISOString().split('T')[0];
                for (let i = 0; i < allItemIds.length; i += batchSize) {
                    const batch = allItemIds.slice(i, i + batchSize);
                    await getPerformanceBatchQueue().add(`perf-${ownerId}-${i}`, {
                        ownerId,
                        itemIds: batch
                    }, {
                        jobId: `perf-${ownerId}-${today}-${i}`,
                        attempts: 5,
                        backoff: { type: 'fixed', delay: 30000 },
                        delay: 30000,
                    });
                }
                console.log(`[CLIENT_SCAN] ${allItemIds.length} anúncios enfileirados em lotes para ${ownerId}.`);
            }
        } catch (err) {
            console.error("[ROBOT] Erro ao enfileirar lotes de performance:", err);
        }
    } finally {
        await LockService.release(lockKey);
    }
    }

    /** Itens cujo preço no ML difere do preço calculado no painel (item_pricing.final_price) acima do limite. */
    static async computePricingDivergence(ownerId: string, accessToken: string): Promise<any[]> {
        const diffAbove = await RobotSettings.num("PRICE_PANEL_VS_ML", "diff_above", 3);
        // 0 = todos os anúncios precificados da conta (o antigo teto fixo de 100 era só para limitar chamadas ao ML).
        const maxItems = await RobotSettings.num("PRICE_PANEL_VS_ML", "max_items", 0);
        const { data: pricingData } = await supabase.from('item_pricing').select('item_id, final_price').eq('owner_id', ownerId);
        const divergences: any[] = [];
        const itemsToScan = maxItems > 0 ? (pricingData || []).slice(0, maxItems) : (pricingData || []);
        for (let i = 0; i < itemsToScan.length; i += 10) {
            const chunk = itemsToScan.slice(i, i + 10);
            const mlPrices = await Promise.all(chunk.map(async (p: any) => {
                try {
                    const priceResponse = await MLApiClient.get(`https://api.mercadolibre.com/items/${p.item_id}/prices`, { headers: { Authorization: `Bearer ${accessToken}` } });
                    const prices = priceResponse.data?.prices?.map((pr: any) => pr.amount)?.filter((amount: number) => typeof amount === 'number' && amount > 0) || [];
                    return { itemId: p.item_id, dbPrice: p.final_price, mlPrice: prices.length > 0 ? Math.min(...prices) : null };
                } catch (err: any) { return onlyMissing(err); }
            }));
            mlPrices.forEach((res) => { if (res && res.mlPrice !== null && Math.abs(res.mlPrice - res.dbPrice) > diffAbove) divergences.push(res); });
            await new Promise(r => setTimeout(r, 300));
        }
        return divergences;
    }

    static async checkPricingDivergence(ownerId: string): Promise<void> {
        const { account, userRole } = await this.getAccountContext(ownerId);
        if (!this.isProcessableAccount(account, userRole)) {
            console.log(`[RobotPricing] Pulando ${ownerId}: conta sem role ativo ou robô desativado.`);
            return;
        }

        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", ownerId);
        const result = this.createEmptyResult(ownerId, mlUserId);

        try {
            const { data: pricingData } = await supabase
                .from('item_pricing')
                .select('item_id, final_price')
                .eq('owner_id', ownerId);

            if (pricingData && pricingData.length > 0) {
                const priceDivergences: any[] = [];
                const itemsToScan = pricingData.slice(0, 100);

                for (let i = 0; i < itemsToScan.length; i += 10) {
                    const chunk = itemsToScan.slice(i, i + 10);
                    const mlPrices = await Promise.all(chunk.map(async (p) => {
                        try {
                            const priceResponse = await MLApiClient.get(
                                `https://api.mercadolibre.com/items/${p.item_id}/prices`,
                                { headers: { Authorization: `Bearer ${accessToken}` } }
                            );
                            const prices = priceResponse.data?.prices
                                ?.map((pr: any) => pr.amount)
                                ?.filter((amount: number) => typeof amount === 'number' && amount > 0) || [];
                            const currentBestPrice = prices.length > 0 ? Math.min(...prices) : null;
                            return { itemId: p.item_id, dbPrice: p.final_price, mlPrice: currentBestPrice };
                        } catch (e) { return null; }
                    }));

                    mlPrices.forEach(res => {
                        if (res && res.mlPrice !== null && Math.abs(res.mlPrice - res.dbPrice) > 3.00) {
                            priceDivergences.push(res);
                        }
                    });
                    await new Promise(r => setTimeout(r, 300));
                }
                result.pricingCheck.data = priceDivergences;
            }

            const isGestao = this.shouldCreateClickUpTasks(account, userRole);
            const targetListId = isGestao ? await this.getGeraisListId(account?.list_id) : null;

            await MLRobotService.processRobotLogic(result, targetListId, isGestao || false);
        } catch (err: any) {
            console.error(`[RobotPricing] Erro:`, err.message);
        }
    }

    static async checkPerformanceBatch(ownerId: string, itemIds: string[]): Promise<void> {
        if (!(await RobotSettings.masterOn())) return;
        const lockKey = `process-client-${ownerId}`;
        const lockAcquired = await LockService.acquire(lockKey, 300);
        
        if (!lockAcquired) {
            console.log(`[ROBOT] Lote de performance aguardando retry para ${ownerId}: outro processo em andamento.`);
            throw new Error(`Cliente ${ownerId} ocupado; retry via BullMQ.`);
        }

        try {
            const { account, userRole } = await this.getAccountContext(ownerId);
            if (!this.isProcessableAccount(account, userRole)) {
                console.log(`[RobotPerformance] Pulando ${ownerId}: conta sem role ativo ou robô desativado.`);
                return;
            }

            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", ownerId);
            const result = this.createEmptyResult(ownerId, mlUserId);
            const thresholds = {
                health: account?.health_threshold ?? 60,
                experience: account?.experience_threshold ?? 100
            };

            const qualityIssues: any[] = [];
            const healthCacheItems: HealthData[] = [];
            
            console.log(`[RobotPerformance] 🔍 Processando lote de ${itemIds.length} itens para ${ownerId}...`);
            await logSystemEvent('info', `Robô processando lote de performance para ${ownerId}: ${itemIds.length} itens.`, { ownerId, count: itemIds.length });

            for (let i = 0; i < itemIds.length; i += 5) {
                const chunk = itemIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/item/${itemId}/performance`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, performance: r.data })).catch(err => {
                        if (err.response?.status === 400 || err.response?.status === 404) return null;
                        throw err;
                    })
                ));

                const expRes = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/reputation/items/${itemId}/purchase_experience/integrators?locale=pt_BR`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, exp: r.data })).catch(err => {
                        if (err.response?.status === 400 || err.response?.status === 404) return null;
                        throw err;
                    })
                ));

                const expMap = new Map(expRes.filter(Boolean).map((e: any) => [e.itemId, e.exp]));

                res.forEach(item => {
                    if (!item) return;
                    const performance = item.performance;
                    const itemId = item.itemId;
                    const expData = expMap.get(itemId);
                    const pendingVars: any[] = [];
                    const allPendingTitles: string[] = [];

                    for (const bucket of (performance.buckets || [])) {
                        for (const variable of (bucket.variables || [])) {
                            if (variable.status !== 'COMPLETED') {
                                allPendingTitles.push(variable.title);
                                if (this.QUALITY_KEYS.includes(variable.key)) {
                                    pendingVars.push({ key: variable.key, title: variable.title, score: variable.score });
                                }
                            }
                        }
                    }

                    healthCacheItems.push({
                        itemId,
                        healthScore: performance.score || 0,
                        healthLevel: performance.level_wording || performance.level || 'Básica',
                        healthPendingTitles: allPendingTitles,
                        experienceColor: expData?.reputation?.color || 'gray',
                        experienceValue: expData?.reputation?.value || 0,
                        experienceSummary: expData?.metrics_details?.problems?.[0]?.level_three?.title?.text || expData?.title?.text || 'Sem problemas identificados',
                        hasExperience: Boolean(expData)
                    });

                    if (pendingVars.length > 0 && (performance.score || 0) < thresholds.health) {
                        qualityIssues.push({ itemId, pendingVariables: pendingVars, score: performance.score || 0 });
                    }

                    const expValue = expData?.reputation?.value ?? 100;
                    if (expData && expValue < thresholds.experience) {
                        result.purchaseExperience.data.push({
                            itemId,
                            color: expData.reputation.color,
                            value: expValue,
                            summary: expData.metrics_details?.problems?.[0]?.level_three?.title?.text || expData.title?.text
                        });
                    }
                });
                
                const processed = Math.min(i + 5, itemIds.length);
                if (processed % 10 === 0 || processed === itemIds.length) {
                    await logSystemEvent('info', `Robô: ${processed}/${itemIds.length} anúncios do lote processados para ${ownerId}`, { ownerId, processed, total: itemIds.length });
                }

                await new Promise(r => setTimeout(r, 400));
            }

            if (healthCacheItems.length > 0) await MLRobotService.updateHealthCache(ownerId, healthCacheItems);
            result.quality.data = qualityIssues;

            const isGestao = this.shouldCreateClickUpTasks(account, userRole);
            const targetListId = isGestao ? await this.getGeraisListId(account?.list_id) : null;

            console.log(`[ROBOT] 📊 ${ownerId}: Lote finalizado. ${qualityIssues.length} problemas de qualidade e ${result.purchaseExperience.data.length} de experiência encontrados.`);
            await MLRobotService.processRobotLogic(result, targetListId, isGestao || false);
        } finally {
            await LockService.release(lockKey);
        }
    }

    private static async getAccountContext(ownerId: string): Promise<RobotAccountContext> {
        const { data: account } = await supabase
            .from('ml_tokens')
            .select('list_id, plano, health_threshold, experience_threshold, ml_user_id, is_robot_active')
            .eq('owner_id', ownerId)
            .single();

        const { data: roles } = await supabase
            .from('user_roles')
            .select('user_id, linked_owner_id, role, is_active')
            .or(`user_id.eq.${ownerId},linked_owner_id.eq.${ownerId}`);

        const userRole = (roles || []).find((role: any) => role.user_id === ownerId)
            || (roles || []).find((role: any) => role.linked_owner_id === ownerId)
            || null;

        return { account, userRole };
    }

    private static isProcessableAccount(account: any, userRole: any): boolean {
        return Boolean(account && account.is_robot_active !== false && isRobotPlan(account.plano) && userRole && userRole.is_active === true);
    }

    private static shouldCreateClickUpTasks(account: any, userRole: any): boolean {
        return this.isProcessableAccount(account, userRole)
            && userRole?.role === 'cliente'
            && account?.plano === 'Gestão';
    }

    private static async getGeraisListId(listId: string | undefined | null): Promise<string | null> {
        if (!listId) return null;
        try {
            const folderLists = await ClickUpService.getFolderLists(listId);
            const targetList = folderLists.find((l: any) => l.name.toLowerCase().includes('gerais'));
            return targetList?.id || null;
        } catch { return null; }
    }

    static async scanSingleClient(
        ownerId: string,
        isGestao?: boolean,
        listId?: string | null,
        thresholds: { health: number, experience: number } = { health: 60, experience: 100 }
    ): Promise<RobotScanResult> {
        const context = await this.getAccountContext(ownerId);
        if (!this.isProcessableAccount(context.account, context.userRole)) {
            console.log(`[Robot] Pulando ${ownerId}: conta sem role ativo ou robô desativado.`);
            return this.createEmptyResult(ownerId, context.account?.ml_user_id || "");
        }

        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", ownerId);

        const result: RobotScanResult = {
            ownerId,
            mlUserId,
            catalog: { status: 'success', data: [] },
            moderations: { status: 'success', data: [] },
            competition: { status: 'success', data: [] },
            quality: { status: 'success', data: [] },
            categoryCheck: { status: 'success', data: [] },
            fullInventory: { status: 'success', data: [] },
            pricingCheck: { status: 'success', data: [] },
            purchaseExperience: { status: 'success', data: [] }
        };

        const fetchAllIds = async (params: any) => {
            let allIds: string[] = [];
            let offset = 0;
            const limit = 50;
            let hasMore = true;

            while (hasMore) {
                const response = await MLApiClient.get(
                    `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                    {
                        params: { ...params, limit, offset },
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );
                const results = response.data.results || [];
                allIds = [...allIds, ...results];
                if (results.length < limit || allIds.length >= 1000) hasMore = false;
                else offset += limit;
            }
            return allIds;
        };

        // 1. Catálogo
        try {
            const catalogItemIds = await fetchAllIds({ tags: 'catalog_listing_eligible' });
            result.catalog.data = { total: catalogItemIds.length, items: catalogItemIds };
        } catch (err: any) {
            result.catalog.status = 'error';
            result.catalog.error = err.message;
        }

        // 2. Moderações
        try {
            const moderatedIds = await fetchAllIds({ status: 'under_review' });
            const pausedIds = await fetchAllIds({ status: 'paused' });
            const issuesIds = await fetchAllIds({ status: 'active', tags: 'poor_quality_thumbnail' });
            const potentialItemIds = Array.from(new Set([...moderatedIds, ...pausedIds, ...issuesIds])).slice(0, 50);

            const stats = [];
            for (let i = 0; i < potentialItemIds.length; i += 5) {
                const chunk = potentialItemIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/moderations/last_moderation/${itemId}-ITM`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, moderation: r.data })).catch(onlyMissing)
                ));
                stats.push(...res.filter(r => r !== null));
                await new Promise(r => setTimeout(r, 200));
            }
            result.moderations.data = { total_verified: potentialItemIds.length, details: stats };
        } catch (err: any) {
            result.moderations.status = 'error';
        }

        // 3. Competição
        try {
            const inCatalogIds = await fetchAllIds({ catalog_listing: 'true' });
            const sampleIds = inCatalogIds.slice(0, 20);
            const stats = [];
            for (let i = 0; i < sampleIds.length; i += 5) {
                const chunk = sampleIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/items/${itemId}/price_to_win?version=v2`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, data: r.data })).catch(onlyMissing)
                ));
                stats.push(...res.filter(r => r !== null));
                await new Promise(r => setTimeout(r, 200));
            }
            result.competition.data = { total_in_catalog: inCatalogIds.length, results: stats };
        } catch (err: any) {
            result.competition.status = 'error';
        }

        // 4. Qualidade de Anúncio (Performance)
        try {
            // Filtrar itens qualificados para saúde (Ativos e NÃO Catálogo) via Banco de Dados
            const { data: dbItems } = await supabase
                .from('ml_listings')
                .select('item_id')
                .eq('owner_id', ownerId)
                .eq('status', 'active')
                .eq('catalog_listing', false)
                .order('last_synced_at', { ascending: false })
                .limit(30);

            const sampleIds = dbItems?.map(i => i.item_id) || [];
            if (sampleIds.length === 0) {
                console.log(`[Robot] ${ownerId}: Nenhum item qualificado para varredura de performance.`);
            }

            const qualityIssues: any[] = [];
            const healthCacheItems: HealthData[] = [];

            for (let i = 0; i < sampleIds.length; i += 5) {
                const chunk = sampleIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/item/${itemId}/performance`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, performance: r.data })).catch(err => {
                        if (err.response?.status === 400 || err.response?.status === 404) return null;
                        throw err;
                    })
                ));

                // Novo: Consultar Experiência de Compra em paralelo para esses mesmos itens
                const expRes = await Promise.all(chunk.map(itemId =>
                    MLApiClient.get(`https://api.mercadolibre.com/reputation/items/${itemId}/purchase_experience/integrators?locale=pt_BR`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, exp: r.data })).catch(err => {
                        if (err.response?.status === 400 || err.response?.status === 404) return null;
                        throw err;
                    })
                ));

                const expMap = new Map(expRes.filter(Boolean).map((e: any) => [e.itemId, e.exp]));

                res.forEach(item => {
                    if (!item) return;
                    const performance = item.performance;
                    const itemId = item.itemId;
                    const expData = expMap.get(itemId);

                    const pendingVars: any[] = [];
                    const allPendingTitles: string[] = [];

                    for (const bucket of (performance.buckets || [])) {
                        for (const variable of (bucket.variables || [])) {
                            if (variable.status !== 'COMPLETED') {
                                allPendingTitles.push(variable.title);

                                // Apenas gerar Alerta/Tarefa se estiver na nossa lista QUALITY_KEYS
                                if (this.QUALITY_KEYS.includes(variable.key)) {
                                    pendingVars.push({
                                        key: variable.key,
                                        title: variable.title,
                                        score: variable.score
                                    });
                                }
                            }
                        }
                    }

                    // Preparar dados de cache de saúde completo
                    healthCacheItems.push({
                        itemId,
                        healthScore: performance.score || 0,
                        healthLevel: performance.level_wording || performance.level || 'Básica',
                        healthPendingTitles: allPendingTitles,
                        experienceColor: expData?.reputation?.color || 'gray',
                        experienceValue: expData?.reputation?.value || 0,
                        experienceSummary: expData?.metrics_details?.problems?.[0]?.level_three?.title?.text || expData?.title?.text || 'Sem problemas identificados',
                        hasExperience: Boolean(expData)
                    });

                    // Lógica de Alerta de Qualidade: Respeitar threshold de saúde
                    const currentScore = performance.score || 0;
                    if (pendingVars.length > 0 && currentScore < thresholds.health) {
                        qualityIssues.push({
                            itemId,
                            pendingVariables: pendingVars,
                            score: currentScore
                        });
                    }

                    // Lógica de Alerta de Experiência: Respeitar threshold de experiência
                    const expValue = expData?.reputation?.value ?? 100;
                    if (expData && expValue < thresholds.experience) {
                        result.purchaseExperience.data.push({
                            itemId,
                            color: expData.reputation.color,
                            value: expValue,
                            summary: expData.metrics_details?.problems?.[0]?.level_three?.title?.text || expData.title?.text
                        });
                    }
                });
                await new Promise(r => setTimeout(r, 400));
            }

            // Salvar no banco o cache de saúde atualizado
            if (healthCacheItems.length > 0) {
                await MLRobotService.updateHealthCache(ownerId, healthCacheItems);
            }

            result.quality.data = qualityIssues;
        } catch (err: any) {
            result.quality.status = 'error';
            result.quality.error = err.message;
        }

        // 5. Categoria Incorreta (Domain Discovery)
        try {
            // Pegar os 20 anúncios MAIS RECENTES (Ativos)
            const recentResponse = await MLApiClient.get(
                `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                {
                    params: {
                        status: 'active',
                        orders: 'start_time_desc',
                        limit: 20,
                        attributes: 'results'
                    },
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const recentIds = recentResponse.data.results || [];
            const categoryDivergences = [];

            if (recentIds.length > 0) {
                // Pegar os detalhes (Título e Categoria Atual)
                const itemsDetails = await MLApiClient.get(`https://api.mercadolibre.com/items?ids=${recentIds.join(',')}&attributes=id,title,category_id`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });

                for (const item of itemsDetails.data) {
                    if (!item.body?.title) continue;

                    // Consultar o Preditor do Mercado Livre
                    const prediction = await MLApiClient.get(
                        `https://api.mercadolibre.com/sites/MLB/domain_discovery/search?q=${encodeURIComponent(item.body.title)}`,
                        { headers: { Authorization: `Bearer ${accessToken}` } }
                    );

                    const suggested = prediction.data[0]; // Melhor sugestão
                    if (suggested && suggested.category_id !== item.body.category_id) {
                        categoryDivergences.push({
                            itemId: item.body.id,
                            currentCategoryId: item.body.category_id,
                            suggestedCategoryId: suggested.category_id,
                            suggestedCategoryName: suggested.category_name,
                            title: item.body.title
                        });
                    }
                    // Ir na paz (delay para não estressar a API)
                    await new Promise(r => setTimeout(r, 300));
                }
            }
            result.categoryCheck.data = categoryDivergences;
        } catch (err: any) {
            result.categoryCheck.status = 'error';
        }

        // 6. Estoque Parado no FULL (Fulfillment)
        try {
            const fullResponse = await MLApiClient.get(
                `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                {
                    params: {
                        status: 'active',
                        logistic_type: 'fulfillment',
                        limit: 50
                    },
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const fullIds = fullResponse.data.results || [];
            const lowHealthItems: any[] = [];

            if (fullIds.length > 0) {
                // Pegar os detalhes (Título e Saúde) em lotes de 20
                for (let i = 0; i < fullIds.length; i += 20) {
                    const chunk = fullIds.slice(i, i + 20);
                    const itemsDetails = await MLApiClient.get(`https://api.mercadolibre.com/items?ids=${chunk.join(',')}&attributes=id,title,health,sold_quantity`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    });

                    itemsDetails.data.forEach((item: any) => {
                        const health = item.body.health || 0;
                        // Notificar apenas se a saúde estiver ABAIXO DE 30% conforme solicitado pelo usuário (Fixo do Robô)
                        if (health < 0.3) {
                            lowHealthItems.push({
                                itemId: item.body.id,
                                title: item.body.title,
                                health: (health * 100).toFixed(0),
                                total_sold: item.body.sold_quantity
                            });
                        }
                    });
                    if (i + 20 < fullIds.length) await new Promise(r => setTimeout(r, 400));
                }
            }
            result.fullInventory.data = lowHealthItems;
        } catch (err: any) {
            result.fullInventory.status = 'error';
        }

        // 7. Divergência de Preço (DB vs ML)
        try {
            const { data: pricingData } = await supabase
                .from('item_pricing')
                .select('item_id, final_price')
                .eq('owner_id', ownerId);

            if (pricingData && pricingData.length > 0) {
                const priceDivergences: any[] = [];
                // Processar em lotes para evitar excesso de chamadas
                // Limitamos a 50 itens mais recentes/relevantes (ou todos se for pequeno)
                const itemsToScan = pricingData.slice(0, 100);

                for (let i = 0; i < itemsToScan.length; i += 10) {
                    const chunk = itemsToScan.slice(i, i + 10);
                    const mlPrices = await Promise.all(chunk.map(async (p) => {
                        try {
                            const priceResponse = await MLApiClient.get(
                                `https://api.mercadolibre.com/items/${p.item_id}/prices`,
                                { headers: { Authorization: `Bearer ${accessToken}` } }
                            );

                            // Pegar o menor preço ativo (incluindo promoções reais que o usuário vê)
                            const prices = priceResponse.data?.prices
                                ?.map((pr: any) => pr.amount)
                                ?.filter((amount: number) => typeof amount === 'number' && amount > 0) || [];

                            const currentBestPrice = prices.length > 0 ? Math.min(...prices) : null;

                            return {
                                itemId: p.item_id,
                                dbPrice: p.final_price,
                                mlPrice: currentBestPrice
                            };
                        } catch (e) { return null; }
                    }));

                    mlPrices.forEach(res => {
                        if (res && res.mlPrice !== null) {
                            // Só notifica se a diferença for MAIOR que R$ 3,00 (conforme solicitado pelo usuário)
                            if (Math.abs(res.mlPrice - res.dbPrice) > 3.00) {
                                priceDivergences.push(res);
                            }
                        }
                    });
                    // Delay pequeno entre lotes
                    await new Promise(r => setTimeout(r, 300));
                }
                result.pricingCheck.data = priceDivergences;
            } else {
                result.pricingCheck.data = [];
            }
        } catch (err: any) {
            result.pricingCheck.status = 'error';
            result.pricingCheck.error = err.message;
        }

        // 8. Lógica de Robô Automática
        // Determinar isGestao e listId se não foram passados como parâmetros (chamada isolada via scanSingle)
        try {
            let resolvedIsGestao = isGestao;
            let resolvedListId = listId;

            if (resolvedIsGestao === undefined) {
                // Buscar informações para determinar se é Gestão
                const { account, userRole } = await this.getAccountContext(ownerId);

                // Não processar se usuário inativo
                if (!this.isProcessableAccount(account, userRole)) {
                    console.log(`[Robot] Pulando processamento de ${ownerId}: Usuário inativo.`);
                    return result;
                }

                resolvedIsGestao = this.shouldCreateClickUpTasks(account, userRole);
                resolvedListId = account?.list_id || null;
            }

            // Processar lógica do robô (ClickUp + Alert para Gestão, ou só Alert para demais)
            let targetListId: string | null = null;
            if (resolvedIsGestao && resolvedListId) {
                const folderLists = await ClickUpService.getFolderLists(resolvedListId);
                const targetList = folderLists.find((l: any) =>
                    l.name.toLowerCase().includes('gerais')
                );
                targetListId = targetList?.id || null;
            }

            await MLRobotService.processRobotLogic(result, targetListId, resolvedIsGestao || false);
        } catch (err: any) {
            console.error(`[Robot] Erro no processamento de ${ownerId}:`, err.message);
        }

        return result;
    }

    private static async updateHealthCache(ownerId: string, items: HealthData[]) {
        try {
            const now = new Date().toISOString();
            const healthRow = (item: HealthData) => ({
                item_id: item.itemId,
                owner_id: ownerId,
                health_score: item.healthScore,
                health_level: item.healthLevel,
                health_pending_titles: item.healthPendingTitles,
                last_updated: now
            });
            const withExperience = items.filter(item => item.hasExperience !== false).map(item => ({
                ...healthRow(item),
                experience_color: item.experienceColor,
                experience_value: item.experienceValue,
                experience_summary: item.experienceSummary,
            }));
            // Sem resposta de experiência, atualiza só a saúde e não apaga a cor já gravada.
            const healthOnly = items.filter(item => item.hasExperience === false).map(healthRow);

            for (const rows of [withExperience, healthOnly]) {
                if (!rows.length) continue;
                const { error } = await supabase
                    .from('ml_item_health_cache')
                    .upsert(rows, { onConflict: 'item_id, owner_id' });
                if (error) console.error("[RobotCache] Erro ao salvar health cache:", error.message);
            }
        } catch (err) {
            console.error("[RobotCache] Erro fatal no cache:", err);
        }
    }

    private static isTaskConcluded(status?: string): boolean {
        if (!status) return false;
        // Normaliza: remove acentos, espaços extras e converte para minúsculas
        const normalized = status.toLowerCase()
            .trim()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
        
        const concludedStatuses = [
            'complete', 'closed', 'concluido', 'concluida', 
            'finalizado', 'finalizada', 'resolvido', 'resolvida',
            'entregue', 'arquivado', 'arquivada'
        ];
        return concludedStatuses.includes(normalized);
    }

    static async processRobotLogic(result: RobotScanResult, listId: string | null, isGestao: boolean): Promise<void> {
        const { ownerId, mlUserId } = result;
        const VITOR_ID = 118082437;

        // 1. Catálogo
        if (result.catalog.status === 'success' && result.catalog.data?.items?.length > 0) {
            const desc = "Item elegível para catálogo. Verifique as condições para migrar e ganhar exposição.";
            const descMap = new Map<string, string>(result.catalog.data.items.map((id: string) => [id, desc]));
            await MLRobotService.handleErrorGroup(ownerId, mlUserId, listId, 'CATALOG_ELIGIBILITY', 'Elegíveis para catálogo', result.catalog.data.items, VITOR_ID, isGestao, descMap);
        }

        // 2. Moderações
        if (result.moderations.status === 'success' && result.moderations.data?.details?.length > 0) {
            const moderatedIds = result.moderations.data.details.map((d: any) => d.itemId);
            const desc = "O anúncio sofreu uma moderação ou foi pausado. Verifique os motivos no Mercado Livre e corrija.";
            const descMap = new Map<string, string>(moderatedIds.map((id: string) => [id, desc]));
            await MLRobotService.handleErrorGroup(ownerId, mlUserId, listId, 'MODERATION', 'Moderações/Pausados', moderatedIds, VITOR_ID, isGestao, descMap);
        }

        // 3b. Preço × preço para ganhar o catálogo (nosso preço acima do price_to_win além do limite)
        if (result.competition.status === 'success' && result.competition.data?.results?.length > 0 && await AccountRobotSettings.on(result.ownerId, "PRICE_TO_WIN_GAP")) {
            const gapAbove = await RobotSettings.num("PRICE_TO_WIN_GAP", "diff_above", 0);
            const gap = result.competition.data.results.filter((r: any) => r.data?.current_price != null && r.data?.price_to_win != null && Number(r.data.current_price) - Number(r.data.price_to_win) > gapAbove);
            if (gap.length > 0) {
                const descMap = new Map<string, string>(gap.map((r: any) => [r.itemId, `Preço acima do preço para ganhar o catálogo.\nPreço Atual: R$ ${r.data.current_price}\nPreço para Ganhar: R$ ${r.data.price_to_win}`]));
                await MLRobotService.handleErrorGroup(ownerId, mlUserId, listId, 'PRICE_TO_WIN_GAP', 'Preço acima do preço para ganhar o catálogo', gap.map((r: any) => r.itemId), VITOR_ID, isGestao, descMap);
            }
        }

        // 3. Competição (Preço a ganhar)
        if (result.competition.status === 'success' && result.competition.data?.results?.length > 0 && await AccountRobotSettings.on(result.ownerId, "COMPETITION")) {
            const losingItems = result.competition.data.results.filter((r: any) =>
                r.data?.status !== 'winning' &&
                r.data?.current_price != null &&
                r.data?.price_to_win != null
            );

            if (losingItems.length > 0) {
                const losingIds = losingItems.map((r: any) => r.itemId);
                const descMap = new Map<string, string>();

                losingItems.forEach((r: any) => {
                    const currentPrice = r.data?.current_price ?? 'N/A';
                    const priceToWin = r.data?.price_to_win ?? 'N/A';
                    descMap.set(r.itemId, `O anúncio está perdendo no catálogo.\nPreço Atual: R$ ${currentPrice}\nPreço para Ganhar: R$ ${priceToWin}\nVerifique e ajuste o preço para recuperar a primeira posição.`);
                });

                await MLRobotService.handleErrorGroup(ownerId, mlUserId, listId, 'COMPETITION', 'Perdendo no catálogo', losingIds, VITOR_ID, isGestao, descMap);
            }
        }

        // 4. Qualidade
        if (result.quality.status === 'success' && result.quality.data?.length > 0) {
            // Agrupar por tipo de erro de qualidade para criar tarefas organizadas
            const qualityGroups: Record<string, { name: string, items: { id: string, description: string }[] }> = {
                'UP_PROMOTIONS': { name: 'Melhorar Qualidade: Promoções', items: [] },
                'UP_PRICE': { name: 'Melhorar Qualidade: Preço/Atacado', items: [] },
                'UP_PICTURES': { name: 'Melhorar Qualidade: Imagens', items: [] },
                'UP_TECHNICAL_SPECIFICATIONS_MAIN': { name: 'Melhorar Qualidade: Ficha Técnica', items: [] },
                'UP_GTIN': { name: 'Melhorar Qualidade: Código Universal', items: [] }
            };

            result.quality.data.forEach((issue: any) => {
                issue.pendingVariables.forEach((v: any) => {
                    if (qualityGroups[v.key]) {
                        qualityGroups[v.key].items.push({
                            id: issue.itemId,
                            description: v.title
                        });
                    }
                });
            });

            for (const key of Object.keys(qualityGroups)) {
                const group = qualityGroups[key];
                if (group.items.length > 0) {
                    const uniqueItemIds = Array.from(new Set(group.items.map(i => i.id)));
                    const descriptionsMap = new Map<string, string>(group.items.map(i => [i.id, i.description]));

                    await MLRobotService.handleErrorGroup(
                        ownerId,
                        mlUserId,
                        listId,
                        `QUALITY_${key}`,
                        group.name,
                        uniqueItemIds,
                        VITOR_ID,
                        isGestao,
                        descriptionsMap
                    );
                }
            }
        }

        // 5. Categoria Incorreta
        if (result.categoryCheck.status === 'success' && result.categoryCheck.data?.length > 0) {
            const divergences = result.categoryCheck.data;
            const itemIds = divergences.map((d: any) => d.itemId);
            const descMap = new Map<string, string>();

            divergences.forEach((d: any) => {
                descMap.set(d.itemId,
                    `O anúncio está em uma categoria possivelmente incorreta.\n` +
                    `Título: ${d.title}\n` +
                    `Categoria Atual: ${d.currentCategoryId}\n` +
                    `Sugestão do ML: ${d.suggestedCategoryName} (${d.suggestedCategoryId})\n` +
                    `Verifique e corrija para evitar que o anúncio seja pausado pelo Mercado Livre.`
                );
            });

            await MLRobotService.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'INCORRECT_CATEGORY',
                'Categorias Divergentes',
                itemIds,
                VITOR_ID,
                isGestao,
                descMap
            );
        }

        // 6. Estoque Parado no FULL
        if (result.fullInventory.status === 'success' && result.fullInventory.data?.length > 0) {
            const lowHealthItems = result.fullInventory.data;
            const itemIds = lowHealthItems.map((i: any) => i.itemId);
            const descMap = new Map<string, string>();

            lowHealthItems.forEach((i: any) => {
                descMap.set(i.itemId,
                    `Este item está no Mercado Envios FULL mas possui um giro de estoque muito baixo.\n` +
                    `Título: ${i.title}\n` +
                    `Saúde do Anúncio: ${i.health}%\n` +
                    `Vendas Históricas: ${i.total_sold}\n` +
                    `Atenção: Saúde abaixo de 30% no FULL pode gerar taxas de armazenamento prolongado e prejudicar a relevância da conta. Considere realizar uma promoção ou retirar parte do estoque.`
                );
            });

            await MLRobotService.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'FULL_INVENTORY_LOW_HEALTH',
                'Estoque Parado no FULL',
                itemIds,
                VITOR_ID,
                isGestao,
                descMap
            );
        }
        // 7. Divergência de Preço
        if (result.pricingCheck.status === 'success' && result.pricingCheck.data?.length > 0) {
            const divergences = result.pricingCheck.data;
            const itemIds = divergences.map((d: any) => d.itemId);
            const descMap = new Map<string, string>();

            divergences.forEach((d: any) => {
                descMap.set(d.itemId,
                    `O preço do anúncio no Mercado Livre diverge do preço calculado no sistema.\n` +
                    `Preço no Sistema: R$ ${d.dbPrice.toFixed(2)}\n` +
                    `Preço Atual no ML: R$ ${d.mlPrice.toFixed(2)}\n` +
                    `Atenção: Se o item estiver em promoção, o robô considera o menor preço da promoção como o preço atual. Verifique se esta alteração foi planejada.`
                );
            });

            await MLRobotService.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'PRICE_DIVERGENCE',
                'Preço Divergente do Calculado',
                itemIds,
                VITOR_ID,
                isGestao,
                descMap
            );
        }

        // 8. Experiência de Compra
        if (result.purchaseExperience.status === 'success' && result.purchaseExperience.data?.length > 0) {
            const expIssues = result.purchaseExperience.data;
            const itemIds = expIssues.map((i: any) => i.itemId);
            const descMap = new Map<string, string>();

            expIssues.forEach((i: any) => {
                descMap.set(i.itemId,
                    `Problema na Experiência de Compra (Saúde da Reputação do Item).\n` +
                    `Status: ${i.summary}\n` +
                    `Valor: ${i.value}%\n` +
                    `Cor: ${i.color}\n` +
                    `Atenção: A experiência que sua publicação oferece afeta a exposição dos seus anúncios e pode levar a pausas automáticas pelo Mercado Livre.`
                );
            });

            await MLRobotService.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'PURCHASE_EXPERIENCE_ISSUE',
                'Problemas de Experiência de Compra',
                itemIds,
                VITOR_ID,
                isGestao,
                descMap
            );
        }
    }

    /** Guarda o que o robô encontrou (para contagens no painel), uma linha por item, check e dia. */
    private static async recordFindings(ownerId: string, checkKey: string, label: string, itemIds: string[], descriptions?: Map<string, string>) {
        if (!itemIds.length) return;
        const day = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
        const rows = itemIds.map((itemId) => ({ run_day: day, owner_id: ownerId, check_key: checkKey === 'PRICE_DIVERGENCE' ? 'PRICE_PANEL_VS_ML' : checkKey, item_id: itemId, label, detail: descriptions?.get(itemId)?.slice(0, 500) || null }));
        const { error } = await supabase.from('robot_check_findings').upsert(rows, { onConflict: 'run_day,owner_id,check_key,item_id' });
        if (error && !/does not exist|schema cache/i.test(error.message)) console.error('[ROBOT] Falha ao registrar achados:', error.message);
    }

    /** Renova a soneca (updated_at) dos MLBs que continuam com o problema e já têm subtarefa na tarefa pai atual. */
    private static async renewSnooze(ownerId: string, mlUserId: string, errorType: string, rows: Array<{ mlbId: string; task: ClickUpTask; dbEntry: any }>) {
        const now = new Date().toISOString();
        const existing = rows.filter((r) => r.dbEntry).map((r) => r.dbEntry.id);
        const missing = rows.filter((r) => !r.dbEntry).map((r) => ({
            owner_id: ownerId, ml_user_id: mlUserId, mlb_id: r.mlbId, error_type: errorType,
            clickup_task_id: r.task.id, last_status: r.task.status?.status || 'to do', updated_at: now,
        }));
        for (let i = 0; i < existing.length; i += 200) {
            const { error } = await supabase.from('ml_robot_tasks').update({ updated_at: now }).in('id', existing.slice(i, i + 200));
            if (error) console.error('[Robot] Falha ao renovar soneca:', error.message);
        }
        if (missing.length) {
            const { error } = await supabase.from('ml_robot_tasks').insert(missing);
            if (error) console.error('[Robot] Falha ao registrar soneca:', error.message);
        }
    }

    /** A subtarefa "MLB: X" já existe (qualquer status) nesta tarefa pai? Confere na cópia do ClickUp no banco. */
    private static async childExists(parentId: string, mlbId: string): Promise<boolean> {
        const { data, error } = await supabase.from('clickup_tasks').select('task_id')
            .eq('parent_id', parentId).eq('name', `MLB: ${mlbId}`).is('deleted_at', null).limit(1);
        if (error) {
            // Sem conseguir conferir, não cria (melhor faltar uma subtarefa hoje do que duplicar).
            console.error(`[Robot] Não foi possível conferir subtarefa existente (${parentId}/${mlbId}):`, error.message);
            return true;
        }
        return (data || []).length > 0;
    }

    private static async handleErrorGroup(
        ownerId: string,
        mlUserId: string,
        listId: string | null,
        errorType: string,
        parentTaskName: string,
        itemIds: string[],
        responsibleId: number,
        isGestao: boolean,
        descriptionsMap?: Map<string, string>
    ) {
        // Modo de teste: só conta o que encontraria (sem criar tarefas no ClickUp nem gravar em ml_robot_tasks).
        if (process.env.ROBOT_DRY_RUN === "true") {
            console.log(`[ROBOT-DRY-RUN] ${JSON.stringify({ ownerId, check: errorType, items: itemIds.length })}`);
            return;
        }
        // Configuração (Gestão operacional › Configurações › Robô): desligado = não registra; sem tarefa = só registra no painel.
        // Ligada para esta conta? (escolha do cliente de Publicidade; sem escolha, a configuração geral)
        if (!(await AccountRobotSettings.on(ownerId, errorType))) return;
        await MLRobotService.recordFindings(ownerId, errorType, parentTaskName, itemIds, descriptionsMap);
        if (!(await RobotSettings.createsTask(errorType))) return;
        try {
            // ============================================
            // CLICKUP: Só para Gestão (plano = 'Gestão')
            // ============================================
            let allTasksInList: ClickUpTask[] = [];
            const tasksByMlb = new Map<string, ClickUpTask>();
            let parentTask: ClickUpTask | undefined;

            if (isGestao && listId) {
                // Cache de tarefas no Redis para evitar requisições repetidas em lotes
                const cacheKey = `clickup-tasks:${listId}`;
                const cachedTasks = await redis.get(cacheKey);

                if (cachedTasks) {
                    allTasksInList = JSON.parse(cachedTasks);
                    // Renova o TTL por mais 1 hora ao ler
                    await redis.expire(cacheKey, 3600);
                } else {
                    allTasksInList = await ClickUpService.getAllTasksFromLists([listId]);
                    // Salva no Redis por 1 hora (suficiente para scans longos)
                    await redis.set(cacheKey, JSON.stringify(allTasksInList), 'EX', 3600);
                }

                console.log(`[Robot] Cache ClickUp: ${allTasksInList.length} tarefas carregadas da lista ${listId}.`);

                // Lock para evitar criação duplicada de Tarefa Pai
                parentTask = allTasksInList.find(t =>
                    t.name.includes(parentTaskName) &&
                    !this.isTaskConcluded(t.status?.status)
                );

                if (!parentTask) {
                    const parentLockKey = `parent-task-${listId}-${errorType}`;
                    await LockService.withLock(parentLockKey, async () => {
                        // Re-checar dentro do lock
                        const freshTasks = await ClickUpService.getAllTasksFromLists([listId]);
                        parentTask = freshTasks.find(t =>
                            t.name.includes(parentTaskName) &&
                            !this.isTaskConcluded(t.status?.status)
                        );

                        if (!parentTask) {
                            try {
                                const parentResult = await ClickUpService.createTask(listId, {
                                    name: `[ROBÔ] ${parentTaskName}`,
                                    description: `O robô identificou pendências de: ${parentTaskName}`,
                                    assignees: [responsibleId]
                                }, [], { deliveryOptionId: robotDeliveryOptionId(errorType) });
                                parentTask = parentResult.task;
                                console.log(`[Robot] 🆕 Tarefa Pai Criada: ${parentTaskName}`);
                            } catch (err) {
                                console.error(`[RobotLogic] Falha ao criar parentTask para ${parentTaskName}:`, err);
                            }
                        }
                    }, 60);
                }

                // INDEXAÇÃO: Agora que temos o parentTask, indexamos apenas as subtarefas desse pai
                // Isso permite que o mesmo MLB tenha tarefas em grupos de erro diferentes
                if (parentTask) {
                    allTasksInList.forEach(t => {
                        const mlb = t.name.startsWith('MLB: ') ? t.name.replace('MLB: ', '').trim() : null;
                        if (mlb && t.parent === parentTask?.id) {
                            tasksByMlb.set(mlb, t);
                        }
                    });
                    console.log(`[Robot] Deduplicação Ativa: ${tasksByMlb.size} tarefas vinculadas ao grupo "${parentTaskName}".`);
                }
            }

            // ============================================
            // TRACKING: Consulta ml_robot_tasks (para soneca)
            // ============================================
            const { data: existingTasks } = await supabase
                .from('ml_robot_tasks')
                .select('*')
                .eq('owner_id', ownerId)
                .eq('error_type', errorType);

            const dbTaskMap = new Map(existingTasks?.map(t => [t.mlb_id, t]));

            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

            // MLBs que seguem com o problema e já têm subtarefa nesta tarefa pai: renova a soneca. Assim, depois que a tarefa
            // pai for fechada, o robô só cria de novo se o problema continuar por mais de 7 dias após o fechamento.
            const stillPresent: Array<{ mlbId: string; task: ClickUpTask; dbEntry: any }> = [];

            for (const mlbId of itemIds) {
                const dbEntry: any = dbTaskMap.get(mlbId);
                let shouldCreateTask = isGestao && Boolean(listId) && Boolean(parentTask);

                // ============================================
                // 1. VERIFICAÇÃO DE DEDUPLICAÇÃO
                // ============================================
                if (isGestao && listId) {
                    const clickupTask = tasksByMlb.get(mlbId);

                    // Regra (Pedro, 04/11/2026): o mesmo MLB NUNCA entra duas vezes na mesma tarefa pai,
                    // esteja a subtarefa aberta ou concluída. Grupo diferente pode; tarefa pai nova (depois de fechar a
                    // anterior e passar a soneca de 7 dias) também pode.
                    if (clickupTask) {
                        console.log(`[Robot] ⏭️ Ignorando MLB ${mlbId}: já existe "${clickupTask.name}" nesta tarefa pai (${clickupTask.status?.status || "sem status"}).`);
                        shouldCreateTask = false;
                        stillPresent.push({ mlbId, task: clickupTask, dbEntry });
                    }

                    // Se existe no Banco e está em SONECA, pula.
                    if (dbEntry) {
                        const lastUpdate = new Date(dbEntry.updated_at || dbEntry.created_at);
                        if (lastUpdate > sevenDaysAgo) {
                            console.log(`[Robot] 💤 Ignorando MLB ${mlbId}: Notificado recentemente (Soneca de 7 dias ativa).`);
                            shouldCreateTask = false;
                        }
                    }
                }

                // ============================================
                // 2. CRIAÇÃO DE TAREFA
                // ============================================
                const customDescription = descriptionsMap?.get(mlbId) || `Identificado pelo robô: ${parentTaskName}`;

                // Trava por tarefa pai + MLB e conferência na cópia do ClickUp (atualizada pelo webhook):
                // cobre outro processo criando a mesma subtarefa ao mesmo tempo e cache desatualizado.
                let childLease: Awaited<ReturnType<typeof LockService.acquireLease>> = null;
                if (shouldCreateTask) {
                    childLease = await LockService.acquireLease(`robot-child:${parentTask!.id}:${mlbId}`, 120);
                    if (!childLease) {
                        console.log(`[Robot] ⏭️ Ignorando MLB ${mlbId}: outra execução está criando esta subtarefa agora.`);
                        shouldCreateTask = false;
                    } else if (await MLRobotService.childExists(parentTask!.id, mlbId)) {
                        console.log(`[Robot] ⏭️ Ignorando MLB ${mlbId}: a subtarefa já existe nesta tarefa pai (conferido na cópia do ClickUp).`);
                        shouldCreateTask = false;
                    }
                    if (!shouldCreateTask && childLease) { await LockService.releaseLease(childLease); childLease = null; }
                }

                if (shouldCreateTask) {
                    try {
                        console.log(`[Robot] ⚡ Criando tarefa ClickUp para MLB ${mlbId}...`);
                        const subResult = await ClickUpService.createTask(listId, {
                            name: `MLB: ${mlbId}`,
                            parent: parentTask.id,
                            assignees: [responsibleId],
                            description: customDescription
                        }, [], { deliveryOptionId: robotDeliveryOptionId(errorType) });

                        if (subResult.task) {
                            console.log(`[Robot] ✅ Tarefa ClickUp Criada: MLB ${mlbId} no grupo "${parentTaskName}"`);
                            // ATUALIZAÇÃO DE CACHE: Adiciona a nova tarefa ao cache local para evitar duplicidade no mesmo scan
                            tasksByMlb.set(mlbId, subResult.task);
                            allTasksInList.push(subResult.task);
                            
                            // Atualiza o Redis para que outros grupos ou lotes vejam a criação (Debounce implícito pelo await)
                            const cacheKey = `clickup-tasks:${listId}`;
                            await redis.set(cacheKey, JSON.stringify(allTasksInList), 'EX', 3600);

                            // Persistência Imediata com Retry
                            let success = false;
                            let attempts = 0;
                            const newTaskData = {
                                owner_id: ownerId,
                                ml_user_id: mlUserId,
                                mlb_id: mlbId,
                                error_type: errorType,
                                clickup_task_id: subResult.task.id,
                                last_status: subResult.task.status?.status || 'to do'
                            };

                           while (!success && attempts < 3) {
    attempts++;
    
    let error: any;
    if (!dbEntry) {
        ({ error } = await supabase.from('ml_robot_tasks').insert(newTaskData));
    } else {
        ({ error } = await supabase
            .from('ml_robot_tasks')
            .update({
                owner_id: ownerId,
                clickup_task_id: subResult.task.id,
                last_status: subResult.task.status?.status || 'to do',
                updated_at: new Date().toISOString()
            })
            .eq('id', dbEntry.id));
    }

    if (!error) {
        success = true;
        console.log(`[Robot] ✅ MLB ${mlbId} registrado no banco (Tentativa ${attempts}).`);
    } else {
        console.error(`[Robot] ⚠️ Erro ao salvar MLB ${mlbId} no banco (Tentativa ${attempts}):`, error.message);
        if (attempts < 3) await new Promise(r => setTimeout(r, 1000));
    }
}
                        }
                        await new Promise(r => setTimeout(r, 400));
                    } catch (err) {
                        console.error(`[RobotLogic] ❌ Erro fatal ao processar ClickUp para ${mlbId}:`, err);
                    } finally {
                        if (childLease) await LockService.releaseLease(childLease);
                    }
                }

            }
            if (stillPresent.length) await MLRobotService.renewSnooze(ownerId, mlUserId, errorType, stillPresent);
        } catch (err: any) {
            console.error(`[RobotLogic] 🚨 Erro crítico no grupo ${errorType}:`, err.message);
        }
    }
}
