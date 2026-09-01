import { MLTokenService } from "./mlTokenService";
import { MLApiClient } from "./mlApiClient";

export class MLSkuService {
    /**
     * Busca itens do Mercado Livre por SKU
     * @param userId - ID do usuário autenticado
     * @param ownerId - ID do owner (conta ML)
     * @param sku - SKU a ser buscado
     * @returns Lista de itens encontrados
     */
    static async getItemsBySku(userId: string, ownerId: string, sku: string) {
        if (!sku || !sku.trim()) {
            throw new Error("SKU é obrigatório");
        }

        // Obter token válido (com refresh automático se necessário)
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);

        console.log(`🔍 Buscando itens com SKU: ${sku} para usuário ML: ${mlUserId}`);

        // Tentar busca com SKU entre aspas primeiro (busca exata)
        const quotedSku = `"${sku.trim()}"`;
        let itemIds: string[] = [];

        try {
            console.log(`Tentando busca com SKU entre aspas: ${quotedSku}`);
            const quotedResponse = await MLApiClient.get(
                `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                {
                    params: { seller_sku: quotedSku },
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            itemIds = quotedResponse.data.results || [];
            console.log(`✅ Encontrados ${itemIds.length} itens com busca exata`);
        } catch (error: any) {
            console.error("Erro na busca com aspas:", error.response?.data || error.message);
        }

        // Fallback: busca sem aspas se não encontrou nada
        if (itemIds.length === 0) {
            try {
                console.log(`Tentando busca sem aspas: ${sku.trim()}`);
                const unquotedResponse = await MLApiClient.get(
                    `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                    {
                        params: { seller_sku: sku.trim() },
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );

                itemIds = unquotedResponse.data.results || [];
                console.log(`✅ Encontrados ${itemIds.length} itens com busca sem aspas`);
            } catch (error: any) {
                console.error("Erro na busca sem aspas:", error.response?.data || error.message);
            }
        }

        // Se não encontrou nenhum item, retornar array vazio
        if (itemIds.length === 0) {
            console.log("ℹ️ Nenhum item encontrado com este SKU");
            return [];
        }

        // Buscar detalhes de cada item
        const items = [];
        for (const itemId of itemIds) {
            try {
                const itemResponse = await MLApiClient.get(
                    `https://api.mercadolibre.com/items/${itemId}`,
                    {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );

                const itemData = itemResponse.data;

                // Extrair SKU dos atributos
                const attributes = Array.isArray(itemData.attributes) ? itemData.attributes : [];
                const skuAttribute = attributes.find(
                    (attr: any) =>
                        attr?.id?.toUpperCase() === 'SELLER_SKU' ||
                        attr?.name?.toUpperCase() === 'SKU'
                );

                const resolvedSku =
                    skuAttribute?.value_name ||
                    (Array.isArray(skuAttribute?.values) ? skuAttribute.values[0]?.name : undefined) ||
                    itemData.seller_custom_field ||
                    sku;

                if (itemData && itemData.id) {
                    items.push({
                        id: itemData.id,
                        title: itemData.title,
                        price: typeof itemData.price === 'number' ? itemData.price : parseFloat(itemData.price || 0),
                        thumbnail: itemData.thumbnail,
                        status: itemData.status,
                        sku: resolvedSku || null,
                    });
                }

                console.log(`  ✓ ${itemId}: ${itemData.title} (${itemData.status})`);
            } catch (error: any) {
                console.error(`Erro ao buscar item ${itemId}:`, error.response?.data || error.message);
                // Continua para o próximo item em caso de erro
            }
        }

        console.log(`✅ Total de ${items.length} itens processados com sucesso`);
        return items;
    }
}
