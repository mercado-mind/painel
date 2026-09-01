import { MLTokenService } from "./mlTokenService";
import { supabase } from "../config/supabase";
import { MLApiClient } from './mlApiClient';
import { logSystemEvent } from "../utils/logger";
import { distributedSingleFlight } from "../utils/distributedSingleFlight";

interface ItemPrice {
    item_id: string;
    price: number | null;
    original_price?: number | null;
}

export class MLPriceService {
    private static sleep(ms: number) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    private static inferShippingMode(logisticType?: string | null): string | null {
        if (!logisticType) return null;

        const modesByLogisticType: Record<string, string> = {
            drop_off: 'me2',
            cross_docking: 'me2',
            xd_drop_off: 'me2',
            self_service: 'me2',
            turbo: 'me2',
            fulfillment: 'me2',
            default: 'me1',
            custom: 'custom',
            not_specified: 'not_specified'
        };

        return modesByLogisticType[logisticType] || null;
    }

    /**
     * Busca o preço promocional (menor preço) de um único item
     */
    static async getItemPrice(userId: string, ownerId: string, itemId: string): Promise<ItemPrice> {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        console.log(`🔍 Buscando preço do item: ${itemId}`);

        const priceResponse = await MLApiClient.get(
            `/items/${itemId}/prices`,
            {
                headers: { Authorization: `Bearer ${accessToken}` }
            }
        );

        const priceData = priceResponse.data;

        // Encontrar o menor preço entre todas as promoções
        let lowestPrice = null;
        let originalPrice = null;

        if (priceData && Array.isArray(priceData.prices)) {
            const prices = priceData.prices
                .map((p: any) => p.amount)
                .filter((amount: number) => typeof amount === 'number' && amount > 0);

            if (prices.length > 0) {
                lowestPrice = Math.min(...prices);

                // O preço original geralmente é o primeiro ou o maior
                if (prices.length > 1) {
                    originalPrice = Math.max(...prices);
                }
            }
        }

        if (lowestPrice === null) {
            throw new Error(`Nenhum preço válido encontrado para o item ${itemId}`);
        }

        console.log(`✅ Menor preço encontrado para ${itemId}: R$ ${lowestPrice}`);

        return {
            item_id: itemId,
            price: lowestPrice,
            original_price: originalPrice
        };
    }

    /**
     * Busca preços de múltiplos itens em paralelo (OTIMIZADO)
     */
    static async getMultipleItemPrices(
        userId: string,
        ownerId: string,
        itemIds: string[]
    ): Promise<ItemPrice[]> {
        if (itemIds.length === 0) {
            return [];
        }

        console.log(`🚀 Buscando preços de ${itemIds.length} itens com cache curto e concorrência controlada...`);

        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const configuredTtl = Number(process.env.ML_PRICE_CACHE_TTL_SECONDS || 60);
        const cacheTtlSeconds = Number.isFinite(configuredTtl)
            ? Math.min(300, Math.max(10, Math.floor(configuredTtl)))
            : 60;
        const configuredConcurrency = Number(process.env.ML_PRICE_FETCH_CONCURRENCY || 5);
        const concurrency = Number.isFinite(configuredConcurrency)
            ? Math.min(10, Math.max(1, Math.floor(configuredConcurrency)))
            : 5;
        const results: ItemPrice[] = [];
        const sources = { fresh: 0, cache: 0, shared: 0 };

        const fetchPrice = async (itemId: string): Promise<ItemPrice> => {
            try {
                const cached = await distributedSingleFlight<ItemPrice>(
                    `ml:item-price:${ownerId}:${itemId}`,
                    async () => {
                        const priceResponse = await MLApiClient.get(
                            `/items/${itemId}/prices`,
                            {
                                headers: { Authorization: `Bearer ${accessToken}` }
                            }
                        );

                        const priceData = priceResponse.data;
                        let lowestPrice = null;
                        let originalPrice = null;

                        if (priceData && Array.isArray(priceData.prices)) {
                            const prices = priceData.prices
                                .map((p: any) => p.amount)
                                .filter((amount: number) => typeof amount === 'number' && amount > 0);

                            if (prices.length > 0) {
                                lowestPrice = Math.min(...prices);
                                if (prices.length > 1) originalPrice = Math.max(...prices);
                            }
                        }

                        return {
                            item_id: itemId,
                            price: lowestPrice,
                            original_price: originalPrice
                        };
                    },
                    {
                        resultTtlSeconds: cacheTtlSeconds,
                        lockTtlSeconds: 30,
                        waitTimeoutMs: 20_000,
                        pollIntervalMs: 100,
                    },
                );
                sources[cached.source] += 1;
                return cached.value;
            } catch (error: any) {
                console.error(`Erro ao buscar preço do item ${itemId}:`, error.message);
                return {
                    item_id: itemId,
                    price: null,
                    original_price: null
                };
            }
        };

        for (let offset = 0; offset < itemIds.length; offset += concurrency) {
            const batch = itemIds.slice(offset, offset + concurrency);
            results.push(...await Promise.all(batch.map(fetchPrice)));
        }

        // Filtrar apenas itens com preço válido (ou manter nulos para feedback?)
        // Conforme implementação anterior, retornamos apenas válidos
        const validResults = results.filter(r => r.price !== null) as ItemPrice[];

        console.log(`✅ Preços obtidos: ${validResults.length}/${itemIds.length} itens (API=${sources.fresh}, cache=${sources.cache}, compartilhado=${sources.shared})`);

        return validResults;
    }

    /**
     * Busca itens no ML por SKU.
     */
    static async searchItemsBySKU(mlUserId: string, accessToken: string, sku: string): Promise<string[]> {
        try {
            // Try with quotes first for exact match
            let searchUrl = `/users/${mlUserId}/items/search?seller_sku="${encodeURIComponent(sku)}"`;
            let response = await MLApiClient.get(searchUrl, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });

            let results = response.data.results || [];

            if (results.length === 0) {
                // Try without quotes
                searchUrl = `/users/${mlUserId}/items/search?seller_sku=${encodeURIComponent(sku)}`;
                response = await MLApiClient.get(searchUrl, {
                    headers: { 'Authorization': `Bearer ${accessToken}` }
                });
                results = response.data.results || [];
            }

            return results;
        } catch (error: any) {
            console.error(`[MLPriceService] Error searching SKU ${sku}:`, error.response?.data || error.message);
            return [];
        }
    }

    /**
     * Calcula a precificação individual de um item (Migrado da Edge Function)
     */
    static async calculatePricing(userId: string, ownerId: string, itemId: string, promotionalPrice: number, costPrice: number, extraCost: number = 0, forcedTaxRate?: number) {
        console.log(`[MLPriceService] 🔍 Iniciando cálculo: Item=${itemId}, Preço=${promotionalPrice}, Custo=${costPrice}, Extra=${extraCost}, ForcedTax=${forcedTaxRate ?? 'none'}`);

        // 1. Usar o banco apenas para metadados/cache auxiliar.
        // O frete NÃO deve ser reutilizado do cache, pois depende da configuração atual
        // do anúncio (free_shipping, modo/logística) e das regras vigentes do Mercado Livre.
        const { data: cached } = await supabase
            .from('item_pricing')
            .select('category_id, listing_type_id, title')
            .eq('owner_id', ownerId)
            .eq('item_id', itemId)
            .maybeSingle();
        
        let categoryId = cached?.category_id;
        let listingTypeId = cached?.listing_type_id;
        let title = cached?.title;
        let shippingCost: number | null = null;
        // A nova comissão depende de shipping_mode/logistic_type, que não estão na chave do cache em item_pricing.
        let mlFeeAmount: number | null = null;

        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);

        const { data: listingData } = await supabase
            .from('ml_listings')
            .select('shipping_mode, logistic_type')
            .eq('owner_id', ownerId)
            .eq('item_id', itemId)
            .maybeSingle();

        let shippingMode = listingData?.shipping_mode || null;
        let logisticType = listingData?.logistic_type || null;
        let freeShipping = false;
        let condition = 'new';
        let shippingTags: string[] = [];

        // 2. Buscar SEMPRE o item atual na API.
        // Além dos metadados, precisamos da configuração atual de free_shipping para cotar
        // corretamente quanto o vendedor paga no endpoint /shipping_options/free.
        console.log(`[MLPriceService] 📦 Buscando configuração atual do item ${itemId} na API do ML...`);
        try {
            const itemResponse = await MLApiClient.get(`/items/${itemId}`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });
            const itemData = itemResponse.data;

            categoryId = itemData.category_id || categoryId;
            listingTypeId = itemData.listing_type_id || listingTypeId;
            title = itemData.title || title;
            shippingMode = itemData.shipping?.mode || shippingMode || null;
            logisticType = itemData.shipping?.logistic_type || logisticType || null;
            freeShipping = Boolean(itemData.shipping?.free_shipping);
            condition = itemData.condition || 'new';
            shippingTags = Array.isArray(itemData.shipping?.tags) ? itemData.shipping.tags : [];

            // Se o ML marcar o anúncio como frete grátis obrigatório, essa regra prevalece.
            if (shippingTags.includes('mandatory_free_shipping')) {
                freeShipping = true;
            }
        } catch (err: any) {
            console.error(`[MLPriceService] ❌ Erro ao buscar detalhes do item ${itemId}:`, err.message);
            throw new Error(`Não foi possível obter detalhes do item no ML: ${err.message}`);
        }

        shippingMode = shippingMode || this.inferShippingMode(logisticType) || 'not_specified';
        logisticType = logisticType || 'not_specified';

        let taxRate = forcedTaxRate;
        
        if (taxRate === undefined) {
            console.log(`[MLPriceService] 📑 Buscando alíquota de imposto global...`);
            const [tokenRes, accountRes] = await Promise.all([
                supabase.from('ml_tokens').select('tax_rate').eq('owner_id', ownerId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
                supabase.from('ml_accounts').select('tax_rate').eq('owner_id', ownerId).maybeSingle()
            ]);
            taxRate = tokenRes.data?.tax_rate ?? accountRes.data?.tax_rate ?? 0;
        }

        console.log(`[MLPriceService] 📊 Dados base: Category=${categoryId}, TaxRate=${taxRate}, Title=${title}, ShippingMode=${shippingMode}, LogisticType=${logisticType}, FreeShipping=${freeShipping}, Condition=${condition}`);

        // 4. Buscar taxas do Mercado Livre (Listing Prices API) se não estiver em cache
        let feeObj: any = null;
        if (mlFeeAmount === null) {
            console.log(`[MLPriceService] 💸 Taxa ML não está em cache ou o preço mudou. Buscando na API...`);
            try {
                const listingPriceParams = new URLSearchParams({
                    price: String(promotionalPrice),
                    currency_id: 'BRL',
                    category_id: String(categoryId),
                    listing_type_id: String(listingTypeId),
                    shipping_mode: String(shippingMode),
                    logistic_type: String(logisticType)
                });

                const feesResponse = await MLApiClient.get(
                    `/sites/MLB/listing_prices?${listingPriceParams.toString()}`,
                    { headers: { Authorization: `Bearer ${accessToken}` } }
                );

                const feesData = feesResponse.data;
                feeObj = Array.isArray(feesData)
                    ? (Array.isArray(feesData[0]) ? feesData[0][0] : feesData[0])
                    : feesData;
                
                mlFeeAmount = Number(
                    feeObj?.sale_fee_amount ??
                    feeObj?.sale_fee_details?.gross_amount ??
                    0
                );
                console.log(`[MLPriceService] Fees API Result for ${itemId}:`, JSON.stringify(feeObj?.sale_fee_details || feeObj));
            } catch (err: any) {
                console.warn(`[MLPriceService] ⚠️ Erro ao buscar taxas no ML: ${err.message}`);
                mlFeeAmount = 0;
            }
        }

        // 5. Buscar SEMPRE o custo de frete em tempo real.
        // O valor salvo em item_pricing continua servindo como histórico/exibição,
        // mas não é mais usado para impedir uma nova cotação.
        let shippingRawData: any = null;

        console.log(`[MLPriceService] 🚚 Buscando frete ao vivo para ${itemId}. FreeShipping=${freeShipping}...`);
        try {
            const shippingParams = new URLSearchParams({
                item_id: itemId,
                item_price: String(promotionalPrice),
                listing_type_id: String(listingTypeId),
                mode: String(shippingMode),
                condition: String(condition),
                logistic_type: String(logisticType),
                free_shipping: String(freeShipping),
                verbose: 'true'
            });

            const shippingResponse = await MLApiClient.get(
                `/users/${mlUserId}/shipping_options/free?${shippingParams.toString()}`,
                {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            shippingRawData = shippingResponse.data;
            const shippingDataArr = Array.isArray(shippingRawData) ? shippingRawData : [shippingRawData];

            if (shippingDataArr.length === 0 || !shippingDataArr[0]) {
                throw new Error('Resposta de frete vazia');
            }

            const first = shippingDataArr[0];
            const resolvedShippingCost = first?.coverage?.all_country?.list_cost ?? first?.list_cost ?? first?.cost;

            if (resolvedShippingCost === undefined || resolvedShippingCost === null || !Number.isFinite(Number(resolvedShippingCost)) || Number(resolvedShippingCost) < 0) {
                throw new Error('list_cost não retornado ou inválido');
            }

            shippingCost = Number(resolvedShippingCost);
            console.log(`[MLPriceService] Shipping API Result for ${itemId}:`, JSON.stringify(first?.coverage?.all_country || first));
        } catch (shippingError: any) {
            console.error(`[MLPriceService] ❌ Erro ao buscar frete ao vivo para ${itemId}:`, shippingError.response?.data || shippingError.message);
            throw new Error(`Não foi possível obter o custo de frete no Mercado Livre: ${shippingError.response?.data?.message || shippingError.message}`);
        }

        console.log(`[MLPriceService] Final Shipping Cost for ${itemId}: ${shippingCost}`);

        // A Comissão (ML Fee) já foi calculada ou obtida do cache acima.

        // 5. Calcular Impostos
        const taxAmount = (promotionalPrice * taxRate) / 100;

        // 6. Calcular Lucro (Incluindo custo extra)
        const totalCosts = (costPrice || 0) + mlFeeAmount + taxAmount + (shippingCost || 0) + extraCost;
        const profit = promotionalPrice - totalCosts;
        const profitMargin = promotionalPrice > 0 ? (profit / promotionalPrice) * 100 : 0;

        const pricingResult = {
            item_id: itemId,
            title: title || "Sem título",
            promotional_price: Number(promotionalPrice),
            cost_price: Number(costPrice || 0),
            ml_fee: Number(mlFeeAmount.toFixed(2)),
            tax_rate: Number(taxRate),
            tax_amount: Number(taxAmount.toFixed(2)),
            extra_cost: Number(extraCost || 0),
            shipping_cost: Number((shippingCost || 0).toFixed(2)),
            profit: Number(profit.toFixed(2)),
            profit_margin: Number(profitMargin.toFixed(2)),
            listing_type_id: listingTypeId,
            category_id: categoryId,
            total_cost: Number(totalCosts.toFixed(2))
        };

        console.log(`[MLPriceService] ✅ Cálculo finalizado para ${itemId}: Lucro=R$ ${pricingResult.profit}, Frete=R$ ${pricingResult.shipping_cost}, Imposto=R$ ${pricingResult.tax_amount}`);

        return pricingResult;
    }

    /**
     * Processa preificação em massa.
     */
    static async processBulkPricing(userId: string, ownerId: string, items: any[], idType: 'SKU' | 'ITEM_ID') {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const results: any[] = [];

        for (const item of items) {
            try {
                let itemIds: string[] = [];
                const priceSource = item.price_source === 'ML' ? 'ML' : 'SHEET';

                if (idType === 'SKU') {
                    itemIds = await this.searchItemsBySKU(mlUserId, accessToken, item.id);
                    if (itemIds.length === 0) {
                        results.push({ id: item.id, success: false, error: 'Item not found with this SKU', price_source: priceSource });
                        continue;
                    }
                } else {
                    itemIds = [item.id];
                }

                let processedCount = 0;
                const itemErrors: any[] = [];
                const pricesByItem: Record<string, number> = {};
                for (const itemId of itemIds) {
                    try {
                        let promotionalPrice = Number(item.final_price);

                        if (priceSource === 'ML') {
                            const currentPrice = await this.getItemPrice(userId, ownerId, itemId);
                            if (!currentPrice.price || currentPrice.price <= 0) {
                                throw new Error(`Preco atual do ML nao encontrado para ${itemId}`);
                            }
                            promotionalPrice = Number(currentPrice.price);
                            pricesByItem[itemId] = promotionalPrice;
                        }

                        if (!Number.isFinite(promotionalPrice) || promotionalPrice <= 0) {
                            throw new Error(`Preco de venda invalido para ${itemId}`);
                        }

                        // 1. Calcular precificação completa (apenas cálculo)
                        const calculated = await this.calculatePricing(userId, ownerId, itemId, promotionalPrice, item.cost_price, item.extra_cost || 0);

                        // 2. Salvar no Banco EXPLICITAMENTE aqui no processamento em massa
                        const { error: upsertError } = await supabase
                            .from('item_pricing')
                            .upsert({
                                owner_id: ownerId,
                                item_id: itemId,
                                cost_price: calculated.cost_price,
                                extra_cost: calculated.extra_cost,
                                final_price: calculated.promotional_price,
                                ml_fee: calculated.ml_fee,
                                shipping_cost: calculated.shipping_cost,
                                tax_amount: calculated.tax_amount,
                                profit: calculated.profit,
                                profit_margin: calculated.profit_margin,
                                category_id: calculated.category_id,
                                listing_type_id: calculated.listing_type_id,
                                title: calculated.title,
                                updated_at: new Date().toISOString()
                            }, {
                                onConflict: 'item_id,owner_id'
                            });

                        if (!upsertError) {
                            processedCount++;
                            console.log(`[MLPriceService] Item ${itemId} salvo em massa com sucesso.`);
                        } else {
                            console.error(`[MLPriceService] Erro ao salvar item ${itemId}:`, upsertError.message);
                            itemErrors.push({ item_id: itemId, error: upsertError.message });
                        }
                    } catch (calcErr: any) {
                        console.error(`[MLPriceService] Error calculating pricing for item ${itemId}:`, calcErr);
                        itemErrors.push({
                            item_id: itemId,
                            error: calcErr?.message || "Erro ao calcular precificacao"
                        });
                    } finally {
                        await this.sleep(350);
                    }
                }

                results.push({
                    id: item.id,
                    item_ids: itemIds,
                    success: processedCount > 0,
                    processed_count: processedCount,
                    price_source: priceSource,
                    prices_by_item: pricesByItem,
                    errors: itemErrors,
                    error: processedCount === 0 && itemErrors.length > 0
                        ? itemErrors.map(e => `${e.item_id}: ${e.error}`).join("; ")
                        : undefined
                });
            } catch (err: any) {
                console.error(`[MLPriceService] Error processing item ${item.id}:`, err);
                results.push({ id: item.id, success: false, error: err.message });
            }
        }

        logSystemEvent('info', `Processamento em massa (Bulk Pricing) finalizado para owner ${ownerId}`, {
            id_type: idType,
            total_items: items.length,
            success_count: results.filter(r => r.success).length,
            error_count: results.filter(r => !r.success).length
        });

        return results;
    }
    /**
     * Atualiza apenas o Preço Final desejado e suas métricas em item_pricing.
     * Não publica preço no Mercado Livre e não altera ml_listings.price,
     * que representa o preço real retornado pela sincronização do anúncio.
     */
    static async updateLocalFinalPrice(userId: string, ownerId: string, itemId: string, newPrice: number) {
        console.log(`[MLPriceService] updateLocalFinalPrice iniciado para item ${itemId}`);
        // 1. Buscar item_pricing atual para pegar o custo e custo extra
        const { data: currentPricing } = await supabase
            .from('item_pricing')
            .select('cost_price, extra_cost')
            .eq('owner_id', ownerId)
            .eq('item_id', itemId)
            .maybeSingle();

        const costPrice = currentPricing?.cost_price || 0;
        const extraCost = currentPricing?.extra_cost || 0;

        // 2. Calcular novas métricas
        const calculated = await this.calculatePricing(userId, ownerId, itemId, newPrice, costPrice, extraCost);

        // 3. Salvar no Banco (item_pricing) EXPLICITAMENTE
        const { error: upsertError } = await supabase
            .from('item_pricing')
            .upsert({
                owner_id: ownerId,
                item_id: itemId,
                cost_price: calculated.cost_price,
                extra_cost: calculated.extra_cost,
                final_price: calculated.promotional_price,
                ml_fee: calculated.ml_fee,
                shipping_cost: calculated.shipping_cost,
                tax_amount: calculated.tax_amount,
                profit: calculated.profit,
                profit_margin: calculated.profit_margin,
                category_id: calculated.category_id,
                listing_type_id: calculated.listing_type_id,
                title: calculated.title,
                updated_at: new Date().toISOString()
            }, {
                onConflict: 'item_id,owner_id'
            });

        if (upsertError) {
            console.error(`[MLPriceService] ❌ Erro ao salvar no banco local para ${itemId}:`, upsertError.message);
            throw upsertError;
        } else {
            console.log(`[MLPriceService] 💾 Dados salvos com sucesso no banco: Lucro R$ ${calculated.profit}, Imposto R$ ${calculated.tax_amount}`);
        }

        return calculated;
    }

    /**
     * Recalcula todos os itens de um owner quando a alíquota de imposto muda.
     * Faz o cálculo localmente para evitar centenas de chamadas à API do ML,
     * já que apenas o componente do imposto mudou.
     */
    static async recalculateAllForOwner(ownerId: string, newTaxRate: number) {
        console.log(`[MLPriceService] recalculateAllForOwner (Full): ownerId=${ownerId}, newTaxRate=${newTaxRate}`);

        // 1. Buscar todos os itens de precificação do owner (apenas os que já estão precificados)
        const { data: items, error: fetchError } = await supabase
            .from('item_pricing')
            .select('*')
            .eq('owner_id', ownerId);

        if (fetchError) {
            console.error("[MLPriceService] Erro ao buscar itens para recalcular:", fetchError);
            throw fetchError;
        }

        if (!items || items.length === 0) {
            console.log("[MLPriceService] Nenhum item para recalcular.");
            return { count: 0 };
        }

        console.log(`[MLPriceService] Recalculando ${items.length} itens (Processamento Completo via API ML)...`);

        // 2. Processar recalculos em lotes para não sobrecarregar a API do ML
        const batchSize = 5;
        let processedCount = 0;

        for (let i = 0; i < items.length; i += batchSize) {
            const batch = items.slice(i, i + batchSize);
            console.log(`[MLPriceService] Lote ${Math.floor(i / batchSize) + 1}/${Math.ceil(items.length / batchSize)} - Processando ${batch.length} itens...`);

            const batchPromises = batch.map(async (item) => {
                try {
                    // Chama o método de cálculo completo que faz todas as requisições ao ML
                    // Usamos ownerId como userId também para o TokenService
                    const calculated = await this.calculatePricing(
                        ownerId,
                        ownerId,
                        item.item_id,
                        Number(item.final_price),
                        Number(item.cost_price),
                        Number(item.extra_cost || 0),
                        newTaxRate // Passamos o imposto para evitar buscas no DB
                    );

                    return {
                        owner_id: ownerId,
                        item_id: item.item_id,
                        cost_price: calculated.cost_price,
                        final_price: calculated.promotional_price,
                        ml_fee: calculated.ml_fee,
                        shipping_cost: calculated.shipping_cost,
                        tax_amount: calculated.tax_amount,
                        profit: calculated.profit,
                        profit_margin: calculated.profit_margin,
                        extra_cost: calculated.extra_cost,
                        category_id: calculated.category_id,
                        listing_type_id: calculated.listing_type_id,
                        title: calculated.title,
                        updated_at: new Date().toISOString()
                    };
                } catch (err) {
                    console.error(`[MLPriceService] Falha no recalculo completo para item ${item.item_id}:`, err);
                    return null;
                }
            });

            const batchResults = await Promise.all(batchPromises);
                const validResults = batchResults.filter(r => r !== null);

                if (validResults.length > 0) {
                    // Mapear resultados para o formato do banco (sem shipping_data)
                    const upsertData = validResults.map((r: any) => ({
                        owner_id: ownerId,
                        item_id: r.item_id,
                        cost_price: r.cost_price,
                        final_price: r.final_price,
                        ml_fee: r.ml_fee,
                        shipping_cost: r.shipping_cost,
                        tax_amount: r.tax_amount,
                        profit: r.profit,
                        profit_margin: r.profit_margin,
                        extra_cost: r.extra_cost,
                        category_id: r.category_id,
                        listing_type_id: r.listing_type_id,
                        title: r.title,
                        updated_at: new Date().toISOString()
                    }));

                    const { error: upsertError } = await supabase
                        .from('item_pricing')
                        .upsert(upsertData, { onConflict: 'item_id,owner_id' });

                    if (upsertError) {
                        console.error("[MLPriceService] Erro ao salvar lote recalculo:", upsertError.message);
                    } else {
                        processedCount += validResults.length;
                    }
                }

            // Delay de 500ms entre lotes para respeitar rate limits (especialmente para frete)
            if (i + batchSize < items.length) {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
        }

        console.log(`[MLPriceService] Recalculo finalizado. Itens processados com sucesso: ${processedCount}/${items.length}`);
        
        logSystemEvent('info', `Recalculo total de preços finalizado para owner ${ownerId}`, {
            new_tax_rate: newTaxRate,
            processed_count: processedCount,
            total_items: items.length
        });

        return { count: processedCount };
    }

    /**
     * Processa um lote específico de itens para recalculo (Chamado pelo Worker)
     */
    static async processRecalculateBatch(ownerId: string, items: any[], taxRate: number) {
        const batchId = `BATCH-${Date.now()}`;
        console.log(`[MLPriceService] [${batchId}] 🚀 Iniciando lote de recalculo (${items.length} itens) para owner: ${ownerId} (Taxa: ${taxRate}%)`);
        
        await logSystemEvent('info', `Iniciando lote de recalculo ${batchId}`, { ownerId, items_count: items.length, taxRate });

        const results = [];
        for (let idx = 0; idx < items.length; idx++) {
            const item = items[idx];
            const startTime = Date.now();
            try {
                console.log(`[MLPriceService] [${batchId}] [${idx+1}/${items.length}] 🔄 Processando item: ${item.item_id}`);
                
                const calculated = await this.calculatePricing(
                    ownerId,
                    ownerId,
                    item.item_id,
                    Number(item.final_price),
                    Number(item.cost_price),
                    Number(item.extra_cost || 0),
                    taxRate
                );

                const duration = Date.now() - startTime;
                console.log(`[MLPriceService] [${batchId}] [${idx+1}/${items.length}] ✅ Sucesso: ${item.item_id} | Lucro: R$ ${calculated.profit} | Frete: R$ ${calculated.shipping_cost} | Taxa: R$ ${calculated.tax_amount} (${duration}ms)`);

                results.push({
                    owner_id: ownerId,
                    item_id: item.item_id,
                    cost_price: calculated.cost_price,
                    final_price: calculated.promotional_price,
                    ml_fee: calculated.ml_fee,
                    shipping_cost: calculated.shipping_cost,
                    tax_amount: calculated.tax_amount,
                    profit: calculated.profit,
                    profit_margin: calculated.profit_margin,
                    extra_cost: calculated.extra_cost,
                    category_id: calculated.category_id,
                    listing_type_id: calculated.listing_type_id,
                    title: calculated.title,
                    updated_at: new Date().toISOString()
                });
            } catch (err: any) {
                console.error(`[MLPriceService] [${batchId}] [${idx+1}/${items.length}] ❌ Falha no item ${item.item_id}:`, err.message);
                await logSystemEvent('error', `Falha no recalculo do item ${item.item_id} (Lote ${batchId})`, { ownerId, error: err.message });
            }
        }

        if (results.length > 0) {
            console.log(`[MLPriceService] [${batchId}] 💾 Salvando resultados no banco de dados...`);
            const { error: upsertError } = await supabase
                .from('item_pricing')
                .upsert(results, { onConflict: 'item_id,owner_id' });

            if (upsertError) {
                console.error(`[MLPriceService] [${batchId}] ❌ Erro crítico ao salvar lote:`, upsertError.message);
                throw upsertError;
            }
            
            console.log(`[MLPriceService] [${batchId}] ✨ Lote finalizado com sucesso. ${results.length} itens atualizados.`);
            await logSystemEvent('info', `Lote de recalculo ${batchId} finalizado com sucesso`, { ownerId, processed_count: results.length });
        }
    }

}
