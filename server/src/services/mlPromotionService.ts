import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";

export class MLPromotionService {
    private static readonly progressBatchSize = 20;
    private static readonly confirmedPromotionStatuses = new Set([
        'pending',
        'started',
        'active',
        'programmed',
    ]);
    private static readonly reconciliationDelaysMs = [5_000, 15_000, 30_000, 60_000, 120_000];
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

    private static isConfirmedPromotionStatus(status: unknown) {
        return this.confirmedPromotionStatuses.has(String(status || '').toLowerCase());
    }

    private static isTransientPromotionError(error: any) {
        const status = Number(error?.response?.status || 0);
        const code = String(
            error?.response?.data?.error
            || error?.response?.data?.code
            || error?.response?.data?.cause?.[0]?.error_code
            || '',
        ).toLowerCase();
        return status === 409
            || status === 429
            || status >= 500
            || !error?.response
            || code === 'internal_capacity_conflict';
    }

    private static wait(milliseconds: number) {
        return new Promise(resolve => setTimeout(resolve, milliseconds));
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

        // A elegibilidade já foi aprovada na etapa anterior. Recarregamos origem e
        // destino uma vez para evitar uma consulta individual por anúncio e para
        // trabalhar com o estado mais recente informado pelo Mercado Livre.
        const [sourceData, initialTargetData] = await Promise.all([
            this.listPromotionItems(userId, ownerId, sourceId, sourceType, accessToken),
            this.listPromotionItems(userId, ownerId, targetId, targetType, accessToken),
        ]);
        // Filtra apenas os itens ativos na campanha de origem
        const requestedIds = new Set(Object.keys(priceOverrides || {}));
        const itemsToTransfer = sourceData.results.filter((item: any) =>
            (item.status === 'started' || item.status === 'active') &&
            (!requestedIds.size || requestedIds.has(String(item.id)))
        );

        console.log(`[MLPromotionService] 📦 Encontrados ${itemsToTransfer.length} itens ATIVOS para transferir.`);

        const targetItemsById = new Map(
            initialTargetData.results.map((targetItem: any) => [String(targetItem.id), targetItem] as const),
        );
        const results: any[] = [];
        const acceptedById = new Map<string, any>();

        // 2. Processa cada item
        for (const [index, item] of itemsToTransfer.entries()) {
            let stage = 'validar elegibilidade no destino';
            try {
                const targetCandidate: any = targetItemsById.get(String(item.id)) || null;
                if (!targetCandidate) {
                    throw new Error('O anúncio não é elegível/candidato para a campanha de destino.');
                }
                if (this.isConfirmedPromotionStatus(targetCandidate.status)) {
                    results.push({
                        item_id: item.id,
                        success: true,
                        idempotent: true,
                        outcome: 'already_present',
                        provider_status: String(targetCandidate.status || '').toLowerCase(),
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
                let inclusion: any;
                for (let attempt = 0; attempt < 3; attempt += 1) {
                    try {
                        inclusion = await MLApiClient.post(
                            `/seller-promotions/items/${item.id}?app_version=v2`,
                            payload,
                            { headers: { Authorization: `Bearer ${accessToken}` } },
                        );
                        break;
                    } catch (error: any) {
                        if (!this.isTransientPromotionError(error) || attempt === 2) throw error;
                        await this.wait(2_000 * (attempt + 1));
                        // Em falhas transitórias a resposta pode ter se perdido depois
                        // de o ML aceitar a escrita. Verificamos antes de repetir o POST.
                        try {
                            const current = await this.findPromotionItem(
                                accessToken, targetId, targetType, item.id,
                            );
                            if (current && this.isConfirmedPromotionStatus(current.status)) {
                                inclusion = { data: current };
                                break;
                            }
                        } catch (verificationError: any) {
                            if (!this.isTransientPromotionError(verificationError)) throw verificationError;
                        }
                    }
                }

                // HTTP 200/201 significa que o ML aceitou a inclusão. A propagação
                // para pending/started pode demorar e será reconciliada coletivamente.
                const accepted = {
                    item_id: item.id,
                    success: null,
                    accepted: true,
                    outcome: 'accepted_pending_confirmation',
                    provider_status: 'accepted',
                    source_price: Number(item.price ?? item.new_price ?? 0) || null,
                    requested_destination_price: ['DEAL', 'SELLER_CAMPAIGN'].includes(targetType) ? priceToKeep : null,
                    destination_price: Number(inclusion?.data?.price ?? priceToKeep ?? 0) || null,
                    offer_id: inclusion?.data?.offer_id || null,
                    message: `Solicitação aceita pelo Mercado Livre; aguardando confirmação em ${targetId}.`,
                };
                results.push(accepted);
                acceptedById.set(String(item.id), accepted);

            } catch (error: any) {
                const errorData = error.response?.data;
                const causes = Array.isArray(errorData?.cause)
                    ? errorData.cause.map((cause: any) => cause?.error_message || cause?.message || cause?.error_code).filter(Boolean)
                    : [];
                const providerCode = errorData?.error || errorData?.code || errorData?.cause?.[0]?.error_code;
                const providerMessage = causes.join(' | ') || errorData?.message || error.message || 'Erro não informado pelo Mercado Livre.';
                const errorMessage = `Falha ao ${stage}: ${providerMessage}`;
                const transient = this.isTransientPromotionError(error);

                console.error(`[MLPromotionService] ❌ Erro ao transferir ${item.id}:`, errorMessage);

                const failure = {
                    item_id: item.id,
                    success: transient ? null : false,
                    accepted: false,
                    outcome: transient ? 'inconclusive_pending_reconciliation' : 'rejected',
                    stage,
                    status: error.response?.status || null,
                    code: providerCode || null,
                    source_price: Number(item.price ?? item.new_price ?? 0) || null,
                    requested_destination_price: Number(priceOverrides?.[String(item.id)] ?? 0) || null,
                    message: transient
                        ? `Resultado inconclusivo ao ${stage}: ${providerMessage}. O item será verificado antes de ser classificado.`
                        : errorMessage,
                };
                results.push(failure);
                if (transient) acceptedById.set(String(item.id), failure);
            }
            if (onProgress && ((index + 1) % this.progressBatchSize === 0 || index + 1 === itemsToTransfer.length)) {
                await onProgress(index + 1, itemsToTransfer.length);
            }
        }


        // A consulta da campanha é eventualmente consistente. Em vez de consultar
        // cada item imediatamente após o POST, reconciliamos todo o lote em poucas
        // leituras paginadas e com intervalos progressivos.
        for (const delayMs of this.reconciliationDelaysMs) {
            if (!acceptedById.size) break;
            await this.wait(delayMs);
            try {
                const destinationData = await this.listPromotionItems(
                    userId, ownerId, targetId, targetType, accessToken,
                );
                for (const destinationItem of destinationData.results || []) {
                    const accepted = acceptedById.get(String(destinationItem.id));
                    if (!accepted || !this.isConfirmedPromotionStatus(destinationItem.status)) continue;
                    accepted.success = true;
                    accepted.accepted = true;
                    accepted.outcome = 'confirmed';
                    accepted.provider_status = String(destinationItem.status || '').toLowerCase();
                    accepted.destination_price = Number(destinationItem.price ?? accepted.destination_price ?? 0) || null;
                    accepted.offer_id = destinationItem.offer_id || accepted.offer_id || null;
                    accepted.message = `Adicionado e confirmado em ${targetId} com status ${accepted.provider_status}; campanha de origem preservada.`;
                    acceptedById.delete(String(destinationItem.id));
                }
            } catch (error: any) {
                // Uma falha de leitura posterior nunca desfaz um POST já aceito nem
                // transforma uma escrita de resultado desconhecido em rejeição.
                console.warn('[MLPromotionService] Reconciliação indisponível:', error.response?.data || error.message);
            }
        }

        for (const accepted of acceptedById.values()) {
            accepted.message = accepted.accepted
                ? 'Solicitação aceita pelo Mercado Livre, mas a propagação ainda não apareceu na consulta. Não é uma rejeição; consulte o histórico novamente.'
                : 'O Mercado Livre apresentou uma falha transitória e a consulta ainda não permitiu confirmar se houve inclusão. Resultado inconclusivo; nenhuma rejeição definitiva foi registrada.';
        }

        return {
            total: itemsToTransfer.length,
            succeeded: results.filter(item => item.success === true).length,
            accepted: results.filter(item => item.accepted === true).length,
            pending_confirmation: results.filter(item => item.outcome === 'accepted_pending_confirmation').length,
            inconclusive: results.filter(item => item.outcome === 'inconclusive_pending_reconciliation').length,
            failed: results.filter(item => item.success === false).length,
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


