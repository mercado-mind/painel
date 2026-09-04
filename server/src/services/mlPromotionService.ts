import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";

export class MLPromotionService {
    private static readonly progressBatchSize = 20;
    private static readonly supportedTransferTargetTypes = new Set([
        'DEAL',
        'SELLER_CAMPAIGN',
        'SMART',
        'PRICE_MATCHING',
    ]);

    private static assertSupportedTransferTarget(targetType: string) {
        if (!this.supportedTransferTargetTypes.has(targetType)) {
            throw new Error(`A modalidade ${targetType} ainda não é suportada como destino de transferência.`);
        }
    }

    private static async findPromotionItem(accessToken: string, promotionId: string, promotionType: string, itemId: string) {
        const response = await MLApiClient.get(
            `/seller-promotions/promotions/${promotionId}/items?promotion_type=${promotionType}&item_id=${itemId}&app_version=v2`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        return (response.data?.results || []).find((row: any) => String(row.id) === String(itemId)) || null;
    }

    /**
     * Lista todas as promoções de um vendedor.
     * Endpoint: GET /seller-promotions/users/{user_id}?app_version=v2
     */
    static async listPromotions(userId: string, ownerId: string) {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);

        console.log(`[MLPromotionService] 🔍 Listando promoções para o vendedor ${mlUserId}`);

        try {
            const response = await MLApiClient.get(
                `/seller-promotions/users/${mlUserId}?app_version=v2`,
                {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            return response.data.results || [];
        } catch (error: any) {
            console.error(`[MLPromotionService] ❌ Erro ao listar promoções:`, error.response?.data || error.message);
            throw error;
        }
    }

    /**
     * Lista TODOS os itens de uma promoção, percorrendo todas as páginas automaticamente.
     */
    static async listPromotionItems(userId: string, ownerId: string, promotionId: string, promotionType: string, accessTokenOverride?: string) {
        const accessToken = accessTokenOverride
            || (await MLTokenService.getValidAccessToken(userId, ownerId)).accessToken;

        const allItems: any[] = [];
        const seen = new Set<string>();
        let searchAfter = '';
        const limit = 50;
        let total = 0;

        console.log(`[MLPromotionService] 🔄 Iniciando coleta completa de itens para promoção ${promotionId}`);

        try {
            do {
                const searchParam = searchAfter ? `&search_after=${encodeURIComponent(searchAfter)}` : '';
                const response = await MLApiClient.get(
                    `/seller-promotions/promotions/${promotionId}/items?promotion_type=${promotionType}&limit=${limit}&app_version=v2${searchParam}`,
                    {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );

                const { results, paging } = response.data;
                for (const item of results || []) {
                    const key = String(item.id || '');
                    if (key && !seen.has(key)) {
                        seen.add(key);
                        allItems.push(item);
                    }
                }

                total = Number(paging?.total || allItems.length);
                const nextSearchAfter = String(paging?.searchAfter || paging?.search_after || '');

                console.log(`[MLPromotionService] 📥 Coletados ${allItems.length} de ${total} itens...`);

                if (!nextSearchAfter || nextSearchAfter === searchAfter) break;
                searchAfter = nextSearchAfter;
            } while (allItems.length < total);

            return {
                results: allItems,
                paging: {
                    total: total,
                    offset: 0,
                    limit: allItems.length
                }
            };
        } catch (error: any) {
            console.error(`[MLPromotionService] ❌ Erro na coleta de itens:`, error.response?.data || error.message);
            throw error;
        }
    }

    /**
     * Transfere itens de uma campanha para outra mantendo o preço.
     */
    static async transferPromotionItems(userId: string, ownerId: string, sourceId: string, sourceType: string, targetId: string, targetType: string, priceOverrides: Record<string, unknown> = {}, onProgress?: (processed: number, total: number) => Promise<void>) {
        this.assertSupportedTransferTarget(targetType);
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        console.log(`[MLPromotionService] 🚚 Iniciando transferência: ${sourceId} -> ${targetId}`);

        // 1. Busca todos os itens da origem
        const sourceData = await this.listPromotionItems(userId, ownerId, sourceId, sourceType);
        // Filtra apenas os itens ativos na campanha de origem
        const requestedIds = new Set(Object.keys(priceOverrides || {}));
        const itemsToTransfer = sourceData.results.filter((item: any) =>
            (item.status === 'started' || item.status === 'active') &&
            (!requestedIds.size || requestedIds.has(String(item.id)))
        );

        console.log(`[MLPromotionService] 📦 Encontrados ${itemsToTransfer.length} itens ATIVOS para transferir.`);

        const results = [];

        // 2. Processa cada item
        for (const [index, item] of itemsToTransfer.entries()) {
            let stage = 'validar elegibilidade no destino';
            try {
                const targetCandidate: any = await this.findPromotionItem(accessToken, targetId, targetType, item.id);
                if (!targetCandidate) {
                    throw new Error('O anúncio não é elegível/candidato para a campanha de destino.');
                }
                if (['started', 'active', 'pending'].includes(String(targetCandidate.status).toLowerCase())) {
                    results.push({
                        item_id: item.id,
                        success: true,
                        idempotent: true,
                        source_price: Number(item.price ?? item.new_price ?? 0) || null,
                        destination_price: Number(targetCandidate.price ?? 0) || null,
                        message: `O anúncio já está confirmado em ${targetId}; nenhuma nova inclusão foi enviada.`,
                    });
                    if (onProgress && ((index + 1) % this.progressBatchSize === 0 || index + 1 === itemsToTransfer.length)) {
                        await onProgress(index + 1, itemsToTransfer.length);
                    }
                    continue;
                }
                // Preço a ser mantido
                const priceToKeep = Number(priceOverrides?.[String(item.id)] ?? item.price ?? item.new_price);

                if (!priceToKeep && ['DEAL', 'SELLER_CAMPAIGN'].includes(targetType)) {
                    results.push({
                        item_id: item.id,
                        success: false,
                        message: "Item sem preço promocional definido na origem."
                    });
                    continue;
                }

                if (['DEAL', 'SELLER_CAMPAIGN'].includes(targetType)) {
                    const minimum = Number(targetCandidate.min_discounted_price || 0);
                    const maximum = Number(targetCandidate.max_discounted_price || 0);
                    if (minimum > 0 && priceToKeep < minimum) throw new Error(`O preço mínimo permitido no destino é ${minimum}.`);
                    if (maximum > 0 && priceToKeep > maximum) throw new Error(`O preço máximo permitido no destino é ${maximum}.`);
                }

                console.log(`[MLPromotionService] 🚀 Processando ${item.id} (Preço: ${priceToKeep})`);

                // 3. Tenta o Opt-in na campanha de destino
                // Algumas campanhas exigem o preço (DEAL, SELLER_CAMPAIGN), outras não (MARKETPLACE_CAMPAIGN)
                const payload: any = {
                    promotion_id: targetId,
                    promotion_type: targetType
                };

                if (targetType === 'DEAL' || targetType === 'SELLER_CAMPAIGN') {
                    payload.deal_price = priceToKeep;
                }
                if (['SMART', 'PRICE_MATCHING'].includes(targetType)) {
                    if (!targetCandidate.offer_id) throw new Error('O Mercado Livre não retornou o offer_id do candidato no destino.');
                    payload.offer_id = targetCandidate.offer_id;
                }

                stage = 'adicionar anúncio à campanha de destino';
                const inclusion = await MLApiClient.post(
                    `/seller-promotions/items/${item.id}?app_version=v2`,
                    payload,
                    {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );

                stage = 'confirmar participação na campanha de destino';
                let confirmed: any = null;
                for (let attempt = 0; attempt < 3; attempt += 1) {
                    const verification = await MLApiClient.get(
                        `/seller-promotions/promotions/${targetId}/items?promotion_type=${targetType}&item_id=${item.id}&app_version=v2`,
                        { headers: { Authorization: `Bearer ${accessToken}` } }
                    );
                    confirmed = (verification.data?.results || []).find((row: any) =>
                        String(row.id) === String(item.id) && ['started', 'active', 'pending'].includes(String(row.status).toLowerCase())
                    );
                    if (confirmed) break;
                    await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
                }
                if (!confirmed) throw new Error('O Mercado Livre recebeu a solicitação, mas não confirmou o anúncio na campanha de destino.');

                results.push({
                    item_id: item.id,
                    success: true,
                    source_price: Number(item.price ?? item.new_price ?? 0) || null,
                    requested_destination_price: ['DEAL', 'SELLER_CAMPAIGN'].includes(targetType) ? priceToKeep : null,
                    destination_price: Number(confirmed?.price ?? inclusion.data?.price ?? priceToKeep ?? 0) || null,
                    message: `Adicionado e confirmado em ${targetId}; campanha de origem preservada.`
                });

            } catch (error: any) {
                const errorData = error.response?.data;
                const causes = Array.isArray(errorData?.cause)
                    ? errorData.cause.map((cause: any) => cause?.error_message || cause?.message || cause?.error_code).filter(Boolean)
                    : [];
                const providerCode = errorData?.error || errorData?.code || errorData?.cause?.[0]?.error_code;
                const providerMessage = causes.join(' | ') || errorData?.message || error.message || 'Erro não informado pelo Mercado Livre.';
                const errorMessage = `Falha ao ${stage}: ${providerMessage}`;

                console.error(`[MLPromotionService] ❌ Erro ao transferir ${item.id}:`, errorMessage);

                results.push({
                    item_id: item.id,
                    success: false,
                    stage,
                    status: error.response?.status || null,
                    code: providerCode || null,
                    source_price: Number(item.price ?? item.new_price ?? 0) || null,
                    requested_destination_price: Number(priceOverrides?.[String(item.id)] ?? 0) || null,
                    message: errorMessage
                });
            }
            if (onProgress && ((index + 1) % this.progressBatchSize === 0 || index + 1 === itemsToTransfer.length)) {
                await onProgress(index + 1, itemsToTransfer.length);
            }
        }

        return {
            total: itemsToTransfer.length,
            succeeded: results.filter(item => item.success).length,
            failed: results.filter(item => !item.success).length,
            results: results
        };
    }

    static async analyzePromotionTransfer(userId: string, ownerId: string, sourceId: string, sourceType: string, targetId: string, targetType: string, onProgress?: (processed: number, total: number) => Promise<void>) {
        this.assertSupportedTransferTarget(targetType);
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const [sourceData, targetData] = await Promise.all([
            this.listPromotionItems(userId, ownerId, sourceId, sourceType, accessToken),
            this.listPromotionItems(userId, ownerId, targetId, targetType, accessToken),
        ]);
        const sourceItems = sourceData.results.filter((item: any) => item.status === 'started' || item.status === 'active');
        const targetItemsById = new Map(
            targetData.results.map((item: any) => [String(item.id), item] as const),
        );
        const eligible: any[] = [];
        const ineligible: any[] = [];

        for (const [index, item] of sourceItems.entries()) {
            try {
                const candidate: any = targetItemsById.get(String(item.id)) || null;
                const status = String(candidate?.status || '').toLowerCase();
                if (!candidate) {
                    ineligible.push({ item_id: item.id, reason: 'Não é candidato para a campanha de destino.' });
                } else if (['started', 'active', 'pending'].includes(status)) {
                    ineligible.push({ item_id: item.id, reason: 'Já participa ou está programado no destino.' });
                } else if (status !== 'candidate') {
                    ineligible.push({ item_id: item.id, reason: `Status ${status || 'desconhecido'} não permite inclusão.` });
                } else {
                    eligible.push({
                        ...item,
                        source_original_price: Number(item.original_price ?? 0) || null,
                        source_promotional_price: Number(item.price ?? item.new_price ?? 0) || null,
                        source_discount_percentage: Number(item.original_price) > 0 && Number(item.price ?? item.new_price) > 0
                            ? ((Number(item.original_price) - Number(item.price ?? item.new_price)) / Number(item.original_price)) * 100
                            : null,
                        destination_status: status,
                        min_discounted_price: candidate.min_discounted_price ?? null,
                        max_discounted_price: candidate.max_discounted_price ?? null,
                        suggested_discounted_price: candidate.suggested_discounted_price ?? null,
                        destination_offer_id: candidate.offer_id ?? null,
                    });
                }
            } catch (error: any) {
                ineligible.push({
                    item_id: item.id,
                    reason: error.response?.data?.message || error.message || 'Falha ao consultar elegibilidade.',
                });
            }
            if (onProgress && ((index + 1) % this.progressBatchSize === 0 || index + 1 === sourceItems.length)) {
                await onProgress(index + 1, sourceItems.length);
            }
        }

        return { total: sourceItems.length, eligible, ineligible, eligible_count: eligible.length, ineligible_count: ineligible.length };
    }
}


