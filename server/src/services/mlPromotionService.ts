import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";

export class MLPromotionService {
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
    static async listPromotionItems(userId: string, ownerId: string, promotionId: string, promotionType: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        let allItems: any[] = [];
        let offset = 0;
        const limit = 50;
        let total = 0;

        console.log(`[MLPromotionService] 🔄 Iniciando coleta completa de itens para promoção ${promotionId}`);

        try {
            do {
                const response = await MLApiClient.get(
                    `/seller-promotions/promotions/${promotionId}/items?promotion_type=${promotionType}&offset=${offset}&limit=${limit}&app_version=v2`,
                    {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );

                const { results, paging } = response.data;
                if (results && results.length > 0) {
                    allItems = [...allItems, ...results];
                }

                total = paging.total;
                offset += limit;

                console.log(`[MLPromotionService] 📥 Coletados ${allItems.length} de ${total} itens...`);

            } while (allItems.length < total && offset < 5000);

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
    static async transferPromotionItems(userId: string, ownerId: string, sourceId: string, sourceType: string, targetId: string, targetType: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        console.log(`[MLPromotionService] 🚚 Iniciando transferência: ${sourceId} -> ${targetId}`);

        // 1. Busca todos os itens da origem
        const sourceData = await this.listPromotionItems(userId, ownerId, sourceId, sourceType);
        // Filtra apenas os itens ativos na campanha de origem
        const itemsToTransfer = sourceData.results.filter((item: any) =>
            item.status === 'started' || item.status === 'active'
        );

        console.log(`[MLPromotionService] 📦 Encontrados ${itemsToTransfer.length} itens ATIVOS para transferir.`);

        const results = [];

        // 2. Processa cada item
        for (const item of itemsToTransfer) {
            try {
                // Preço a ser mantido
                const priceToKeep = item.price || item.new_price;

                if (!priceToKeep) {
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

                await MLApiClient.post(
                    `/seller-promotions/items/${item.id}?app_version=v2`,
                    payload,
                    {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );

                results.push({
                    item_id: item.id,
                    success: true,
                    message: `Transferido com sucesso para ${targetId}`
                });

            } catch (error: any) {
                const errorData = error.response?.data;
                const errorMessage = errorData?.message || error.message;

                console.error(`[MLPromotionService] ❌ Erro ao transferir ${item.id}:`, errorMessage);

                results.push({
                    item_id: item.id,
                    success: false,
                    message: errorMessage
                });
            }
        }

        return {
            total: itemsToTransfer.length,
            results: results
        };
    }
}


