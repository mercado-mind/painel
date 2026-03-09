import axios from "axios";
import { MLTokenService } from "./mlTokenService";
import { supabase } from "../config/supabase";

interface ItemPrice {
    item_id: string;
    price: number | null;
    original_price?: number | null;
}

export class MLPriceService {
    /**
     * Busca o preço promocional (menor preço) de um único item
     */
    static async getItemPrice(userId: string, ownerId: string, itemId: string): Promise<ItemPrice> {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        console.log(`🔍 Buscando preço do item: ${itemId}`);

        const priceResponse = await axios.get(
            `https://api.mercadolibre.com/items/${itemId}/prices`,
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

        console.log(`🚀 Buscando preços de ${itemIds.length} itens em paralelo...`);

        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        // Buscar todos os preços em paralelo
        const pricePromises = itemIds.map(async (itemId) => {
            try {
                const priceResponse = await axios.get(
                    `https://api.mercadolibre.com/items/${itemId}/prices`,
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

                        if (prices.length > 1) {
                            originalPrice = Math.max(...prices);
                        }
                    }
                }

                return {
                    item_id: itemId,
                    price: lowestPrice,
                    original_price: originalPrice
                };
            } catch (error: any) {
                console.error(`Erro ao buscar preço do item ${itemId}:`, error.message);
                return {
                    item_id: itemId,
                    price: null,
                    original_price: null
                };
            }
        });

        const results = await Promise.all(pricePromises);

        // Filtrar apenas itens com preço válido (ou manter nulos para feedback?)
        // Conforme implementação anterior, retornamos apenas válidos
        const validResults = results.filter(r => r.price !== null) as ItemPrice[];

        console.log(`✅ Preços obtidos: ${validResults.length}/${itemIds.length} itens`);

        return validResults;
    }

    /**
     * Busca itens no ML por SKU.
     */
    static async searchItemsBySKU(mlUserId: string, accessToken: string, sku: string): Promise<string[]> {
        try {
            // Try with quotes first for exact match
            let searchUrl = `https://api.mercadolibre.com/users/${mlUserId}/items/search?seller_sku="${encodeURIComponent(sku)}"`;
            let response = await axios.get(searchUrl, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });

            let results = response.data.results || [];

            if (results.length === 0) {
                // Try without quotes
                searchUrl = `https://api.mercadolibre.com/users/${mlUserId}/items/search?seller_sku=${encodeURIComponent(sku)}`;
                response = await axios.get(searchUrl, {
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
    static async calculatePricing(userId: string, ownerId: string, itemId: string, promotionalPrice: number, costPrice: number, extraCost: number = 0) {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);

        // 1. Buscar detalhes do item e alíquota
        // Tentamos buscar tax_rate de ml_tokens (como no original) e ml_accounts (como fallback)
        const [itemResponse, tokenResponse, accountResponse] = await Promise.all([
            axios.get(`https://api.mercadolibre.com/items/${itemId}`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            }),
            supabase.from('ml_tokens')
                .select('tax_rate')
                .eq('owner_id', ownerId)
                .order('created_at', { ascending: false })
                .limit(1)
                .single(),
            supabase.from('ml_accounts')
                .select('tax_rate')
                .eq('owner_id', ownerId)
                .single()
        ]);

        const itemData = itemResponse.data;
        const categoryId = itemData.category_id;
        const listingTypeId = itemData.listing_type_id;
        const isFreeShipping = itemData.shipping?.free_shipping === true;

        // Prioridade para tax_rate: token > account > 0
        const taxRate = tokenResponse.data?.tax_rate ?? accountResponse.data?.tax_rate ?? 0;

        console.log(`[MLPriceService] Dados iniciais: Item=${itemId}, Category=${categoryId}, ListingType=${listingTypeId}, TaxRate=${taxRate}, Price=${promotionalPrice}, FreeShipping=${isFreeShipping}, ExtraCost=${extraCost}`);

        // 2. Buscar taxas do Mercado Livre (Listing Prices API)
        const feesResponse = await axios.get(
            `https://api.mercadolibre.com/sites/MLB/listing_prices?price=${promotionalPrice}&category_id=${categoryId}&listing_type_id=${listingTypeId}`,
            {
                headers: { Authorization: `Bearer ${accessToken}` }
            }
        );

        const feesData = feesResponse.data;
        const feeObj = Array.isArray(feesData) ? feesData[0] : feesData;

        const percentageFee = feeObj?.sale_fee_details?.percentage_fee ?? 0;
        const rawGrossAmount = feeObj?.sale_fee_details?.gross_amount ?? feeObj?.sale_fee_amount ?? 0;

        console.log(`[MLPriceService] Fees API Result for ${itemId}:`, JSON.stringify(feeObj?.sale_fee_details || feeObj));

        // 3. Buscar custos de frete (Sempre consulta o endpoint, conforme solicitado)
        let shippingCost = 0;
        let shippingRawData: any = null;
        console.log(`[MLPriceService] Buscando custo de frete para item ${itemId} (Preço: ${promotionalPrice})...`);

        try {
            const shippingResponse = await axios.get(
                `https://api.mercadolibre.com/users/${mlUserId}/shipping_options/free?item_id=${itemId}&item_price=${promotionalPrice}`,
                {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            shippingRawData = shippingResponse.data;
            console.log(`[MLPriceService] Shipping API Result for ${itemId}:`, JSON.stringify(shippingRawData));

            if (Array.isArray(shippingRawData) && shippingRawData.length > 0) {
                const first = shippingRawData[0];
                shippingCost = first?.coverage?.all_country?.list_cost ?? first?.list_cost ?? first?.cost ?? 0;
            } else if (shippingRawData) {
                shippingCost = shippingRawData?.coverage?.all_country?.list_cost ?? shippingRawData?.list_cost ?? shippingRawData?.cost ?? 0;
            }
        } catch (shippingError: any) {
            console.error(`[MLPriceService] Error fetching shipping cost for ${itemId}:`);
            if (shippingError.response) {
                console.error(`- Status: ${shippingError.response.status}`);
                console.error(`- Data: ${JSON.stringify(shippingError.response.data)}`);
                shippingRawData = shippingError.response.data;
            } else {
                console.error(`- Message: ${shippingError.message}`);
                shippingRawData = { error: shippingError.message };
            }
        }

        // Se o frete da API veio zerado e o preço é menor que 79, 
        // verificamos se existe a taxa fixa (fixed_fee) do Mercado Livre para itens baratos
        if (shippingCost === 0 && promotionalPrice < 79) {
            const fixedFee = feeObj?.sale_fee_details?.fixed_fee ?? 0;
            if (fixedFee > 0) {
                console.log(`[MLPriceService] API de frete retornou 0, usando fixed_fee das taxas: ${fixedFee}`);
                shippingCost = fixedFee;
            }
        }

        console.log(`[MLPriceService] Final Shipping Cost for ${itemId}: ${shippingCost}`);

        // 4. Calcular Comissão (ML Fee)
        // O rawGrossAmount retornado pela API de taxas já é o valor da comissão.
        // Não devemos subtrair o frete, caso contrário o valor zera no frontend.
        let mlFeeAmount = 0;

        const calculatedFee = percentageFee > 0 ? (promotionalPrice * percentageFee) / 100 : 0;
        mlFeeAmount = Math.max(calculatedFee, rawGrossAmount);

        // 5. Calcular Impostos
        const taxAmount = (promotionalPrice * taxRate) / 100;

        // 6. Calcular Lucro (Incluindo custo extra)
        const totalCosts = (costPrice || 0) + mlFeeAmount + taxAmount + shippingCost + extraCost;
        const profit = promotionalPrice - totalCosts;
        const profitMargin = promotionalPrice > 0 ? (profit / promotionalPrice) * 100 : 0;

        return {
            item_id: itemId,
            title: itemData.title,
            promotional_price: promotionalPrice,
            cost_price: costPrice || 0,
            ml_fee: parseFloat(mlFeeAmount.toFixed(2)),
            tax_rate: taxRate,
            tax_amount: parseFloat(taxAmount.toFixed(2)),
            extra_cost: extraCost,
            shipping_cost: parseFloat(shippingCost.toFixed(2)),
            shipping_data: shippingRawData,
            profit: parseFloat(profit.toFixed(2)),
            profit_margin: parseFloat(profitMargin.toFixed(2)),
            listing_type_id: listingTypeId,
            total_cost: parseFloat(totalCosts.toFixed(2))
        };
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

                if (idType === 'SKU') {
                    itemIds = await this.searchItemsBySKU(mlUserId, accessToken, item.id);
                    if (itemIds.length === 0) {
                        results.push({ id: item.id, success: false, error: 'Item not found with this SKU' });
                        continue;
                    }
                } else {
                    itemIds = [item.id];
                }

                let processedCount = 0;
                for (const itemId of itemIds) {
                    try {
                        // 1. Calcular precificação completa (busca taxas e frete do ML)
                        const calculated = await this.calculatePricing(userId, ownerId, itemId, item.final_price, item.cost_price, item.extra_cost || 0);

                        // 2. Salvar no Banco (item_pricing) com todas as métricas preenchidas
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
                                updated_at: new Date().toISOString()
                            }, {
                                onConflict: 'item_id,owner_id'
                            });

                        if (!upsertError) {
                            processedCount++;
                        }
                    } catch (calcErr) {
                        console.error(`[MLPriceService] Error calculating pricing for item ${itemId}:`, calcErr);
                    }
                }

                results.push({ id: item.id, item_ids: itemIds, success: true, processed_count: processedCount });
            } catch (err: any) {
                console.error(`[MLPriceService] Error processing item ${item.id}:`, err);
                results.push({ id: item.id, success: false, error: err.message });
            }
        }

        return results;
    }
    /**
     * Atualiza o preço de um anúncio:
     * 1. Recalcula métricas (taxas, lucro, etc)
     * 2. Atualiza no Mercado Livre
     * 3. Atualiza no banco local (item_pricing)
     */
    static async updateListingPrice(userId: string, ownerId: string, itemId: string, newPrice: number) {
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

        // 3. Salvar no Banco (item_pricing) PRIMEIRO
        // Assim garantimos que o custo/margem calculados fiquem salvos mesmo se o ML bloquear o preço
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
                updated_at: new Date().toISOString()
            }, {
                onConflict: 'item_id,owner_id'
            });

        if (upsertError) {
            console.error("[MLPriceService] Erro ao salvar precificação no banco local:", upsertError);
            // Prosseguimos para tentar atualizar o ML, pois o cálculo foi feito
        }

        // 4. Tentar atualizar no Mercado Livre
        try {
            const { MLListingService } = await import("./mlListingService");
            await MLListingService.editItem(userId, ownerId, itemId, { price: newPrice });
        } catch (mlError: any) {
            console.error("[MLPriceService] Erro ao atualizar preço no ML (mas os dados foram salvos localmente):", mlError.response?.data || mlError.message);
            // Lançamos o erro para o Controller tratar (mostrar mensagem de bloqueio), 
            // mas o banco local já está atualizado.
            throw mlError;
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
                        Number(item.extra_cost || 0)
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
                const { error: upsertError } = await supabase
                    .from('item_pricing')
                    .upsert(validResults, { onConflict: 'item_id,owner_id' });

                if (upsertError) {
                    console.error("[MLPriceService] Erro ao salvar lote no item_pricing:", upsertError);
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
        return { count: processedCount };
    }
}
