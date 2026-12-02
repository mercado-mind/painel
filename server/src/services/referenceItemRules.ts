/**
 * Regras puras da consulta de anúncio por link (sem rede).
 * Aceita link de anúncio, de produto com variações (/up/MLBU…?…item_id:MLB…), de catálogo (/p/MLB…) ou o código solto.
 */
export type ReferenceTarget = { kind: "item"; id: string } | { kind: "product"; id: string };

const norm = (id: string) => id.toUpperCase().replace("-", "");

export function parseReferenceLink(input: string): ReferenceTarget | null {
    const raw = String(input || "").trim();
    if (!raw) return null;
    let text = raw;
    try { text = decodeURIComponent(raw); } catch { /* mantém o texto original */ }

    // Variação escolhida no link (pdp_filters=item_id:MLB… ou ?item_id=MLB…) vale mais que o resto.
    const chosen = text.match(/item_id[:=](MLB-?\d{6,13})/i);
    if (chosen) return { kind: "item", id: norm(chosen[1]) };

    // Página de catálogo: /p/MLB123
    const product = text.match(/\/p\/(MLB\d{6,13})/i);
    if (product) return { kind: "product", id: norm(product[1]) };

    // Anúncio: produto.mercadolivre.com.br/MLB-123-… ou código solto MLB123 (ignora MLBU, que é produto do vendedor)
    const item = text.match(/(?:^|[^A-Z0-9])(MLB-?\d{6,13})(?![0-9])/i);
    if (item) return { kind: "item", id: norm(item[1]) };
    return null;
}

const STOCK_RANGES: Record<number, string> = {
    1: "1 a 50", 50: "51 a 100", 100: "101 a 150", 150: "151 a 200", 200: "201 a 250",
    250: "251 a 500", 500: "501 a 5.000", 5000: "5.001 a 50.000", 50000: "50.001 a 99.999",
};

/** O que volta do /items de anúncio de terceiro, resumido para a tela e para a criação de anúncio. */
export function summarizeItem(item: any, description: string | null, seller: any | null, categoryPath: string[] | null) {
    const qty = typeof item?.available_quantity === "number" ? item.available_quantity : null;
    return {
        id: item?.id,
        title: item?.title ?? item?.family_name ?? null,
        permalink: item?.permalink ?? null,
        status: item?.status ?? null,
        price: item?.price ?? null,
        originalPrice: item?.original_price ?? null,
        currency: item?.currency_id ?? null,
        condition: item?.condition ?? null,
        listingType: item?.listing_type_id ?? null,
        category: { id: item?.category_id ?? null, path: categoryPath },
        catalogProductId: item?.catalog_product_id ?? null,
        catalogListing: item?.catalog_listing ?? null,
        stock: { value: qty, range: qty !== null ? (STOCK_RANGES[qty] ?? null) : null },
        soldQuantity: item?.sold_quantity ?? null,
        shipping: {
            freeShipping: item?.shipping?.free_shipping ?? null,
            logisticType: item?.shipping?.logistic_type ?? null,
            mode: item?.shipping?.mode ?? null,
        },
        saleTerms: (item?.sale_terms || []).map((t: any) => ({ id: t.id, name: t.name, value: t.value_name })),
        attributes: (item?.attributes || []).map((a: any) => ({ id: a.id, name: a.name, value: a.value_name ?? null })),
        variations: (item?.variations || []).map((v: any) => ({
            id: v.id, price: v.price ?? null,
            combination: (v.attribute_combinations || []).map((a: any) => `${a.name}: ${a.value_name}`).join(" · "),
        })),
        pictures: (item?.pictures || []).map((p: any) => p.secure_url || p.url).filter(Boolean),
        videoId: item?.video_id ?? null,
        tags: item?.tags || [],
        dateCreated: item?.date_created ?? null,
        seller: seller ? {
            id: seller.id, nickname: seller.nickname ?? null,
            reputation: seller.seller_reputation?.level_id ?? null,
            powerSeller: seller.seller_reputation?.power_seller_status ?? null,
        } : { id: item?.seller_id ?? null },
        description,
    };
}
