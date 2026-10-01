// Resolve the current unit price in Mercado Livre, including active promotions.
// /prices is a price inventory, not the winning offer for this sales channel.
export async function fetchMarketplaceSalePrice(
    itemId: string,
    accessToken: string,
    get: (url: string, config: any) => Promise<{ data: any }>,
) {
    const { data } = await get(
        `/items/${itemId}/sale_price?context=channel_marketplace`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (typeof data?.amount !== 'number' || !Number.isFinite(data.amount) || data.amount <= 0) {
        throw new Error(`Nenhum preco de venda valido encontrado para o item ${itemId}`);
    }
    return {
        item_id: itemId,
        price: data.amount as number,
        original_price: typeof data.regular_amount === 'number'
            && Number.isFinite(data.regular_amount) && data.regular_amount > data.amount
            ? data.regular_amount as number : null,
    };
}
