import axios from "axios";
import { MLTokenService } from "./mlTokenService";

interface ItemPrice {
    item_id: string;
    price: number;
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
     * Muito mais rápido que buscar um por um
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

        // Filtrar apenas itens com preço válido
        const validResults = results.filter(r => r.price !== null) as ItemPrice[];

        console.log(`✅ Preços obtidos: ${validResults.length}/${itemIds.length} itens`);

        return validResults;
    }
}
