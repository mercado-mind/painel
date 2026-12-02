/**
 * Regras puras da consulta de catálogo (sem rede).
 * A entrada pode ser link do Mercado Livre, nome do produto ou EAN/GTIN.
 * O anúncio de outro vendedor não é lido (o Mercado Livre devolve 403): do link usamos só o nome que vem nele.
 */
export type CatalogQuery =
    | { kind: "product"; id: string }          // link de página de catálogo (/p/MLB…)
    | { kind: "gtin"; value: string }          // EAN/UPC/GTIN
    | { kind: "text"; value: string; from: "link" | "text" };

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Nome do produto escrito no link (o "slug"), ex.: /150-bolinhas-de-piscina-barbie/up/MLBU… */
export function slugFromLink(url: string): string | null {
    let path = "";
    try { path = new URL(url).pathname; } catch { return null; }
    const parts = decode(path).split("/").filter(Boolean);
    for (const part of parts) {
        const cleaned = part
            .replace(/^MLB-?\d{6,13}-?/i, "")          // produto.mercadolivre.com.br/MLB-123-nome-_JM
            .replace(/-?_J[MS].*$/i, "")
            .replace(/[-_]+/g, " ").trim();
        if (/^(up|p|MLBU?\d+)$/i.test(part)) continue;
        if (cleaned.split(" ").length >= 2) return cleaned;
    }
    return null;
}

export function parseCatalogQuery(input: string): CatalogQuery | null {
    const raw = String(input || "").trim();
    if (!raw) return null;
    const digits = raw.replace(/[\s.-]/g, "");
    if (/^\d{8,14}$/.test(digits)) return { kind: "gtin", value: digits };
    if (/^https?:\/\//i.test(raw) || /mercadoli[vb]re\./i.test(raw)) {
        const text = decode(raw);
        const product = text.match(/\/p\/(MLB\d{6,13})/i);
        if (product) return { kind: "product", id: product[1].toUpperCase() };
        const slug = slugFromLink(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
        return slug ? { kind: "text", value: slug, from: "link" } : null;
    }
    return { kind: "text", value: raw, from: "text" };
}

const LISTING_NAMES: Record<string, string> = { gold_pro: "Premium", gold_special: "Clássico" };
const LOGISTIC_NAMES: Record<string, string> = { fulfillment: "Full", cross_docking: "Coleta", drop_off: "Agência", xd_drop_off: "Agência", self_service: "Flex" };

/** Resumo de um produto do catálogo do Mercado Livre (/products/{id} ou item do /products/search). */
export function summarizeProduct(p: any) {
    return {
        id: p?.id ?? null,
        name: p?.name ?? null,
        status: p?.status ?? null,
        domainId: p?.domain_id ?? null,
        permalink: p?.permalink ?? null,
        attributes: (p?.attributes || [])
            .map((a: any) => ({ id: a.id, name: a.name, value: a.value_name ?? null }))
            .filter((a: any) => a.value),
        pictures: (p?.pictures || []).map((x: any) => x.url || x.secure_url).filter(Boolean),
        mainFeatures: (p?.main_features || []).map((f: any) => f.text).filter(Boolean),
        description: p?.short_description?.content ?? null,
        buyBoxWinner: p?.buy_box_winner ? {
            itemId: p.buy_box_winner.item_id, price: p.buy_box_winner.price ?? null, originalPrice: p.buy_box_winner.original_price ?? null,
            categoryId: p.buy_box_winner.category_id ?? null, sellerId: p.buy_box_winner.seller_id ?? null,
            listingType: LISTING_NAMES[p.buy_box_winner.listing_type_id] || p.buy_box_winner.listing_type_id || null,
            logistic: LOGISTIC_NAMES[p.buy_box_winner?.shipping?.logistic_type] || p.buy_box_winner?.shipping?.logistic_type || null,
            freeShipping: p.buy_box_winner?.shipping?.free_shipping ?? null,
        } : null,
        priceRange: p?.buy_box_winner_price_range ? { min: p.buy_box_winner_price_range.min?.price ?? null, max: p.buy_box_winner_price_range.max?.price ?? null } : null,
        childrenIds: p?.children_ids || [],
        parentId: p?.parent_id ?? null,
    };
}

/** Campos de ficha técnica que a categoria pede (obrigatórios primeiro). */
export function summarizeCategoryAttributes(attrs: any[]) {
    const list = (attrs || []).filter((a) => !a?.tags?.hidden && !a?.tags?.read_only).map((a) => ({
        id: a.id, name: a.name,
        required: Boolean(a?.tags?.required || a?.tags?.catalog_required || a?.tags?.conditional_required),
    }));
    return [...list.filter((a) => a.required), ...list.filter((a) => !a.required)];
}

/** Código do anúncio que vem no link (variação escolhida em item_id:… vale mais). */
export function itemIdFromLink(input: string): string | null {
    const text = decode(String(input || ""));
    const chosen = text.match(/item_id[:=](MLB-?\d{6,13})/i);
    const any = chosen || text.match(/(?:^|[^A-Z0-9])(MLB-?\d{6,13})(?![0-9])/i);
    if (!any || /\/p\/MLB/i.test(text) && !chosen) return null;
    return any[1].toUpperCase().replace("-", "");
}

/** Código do produto do vendedor que vem no link (/up/MLBU…). */
export function userProductIdFromLink(input: string): string | null {
    const m = decode(String(input || "")).match(/(MLBU\d{6,13})/i);
    return m ? m[1].toUpperCase() : null;
}

const LOGISTIC: Record<string, string> = { fulfillment: "Full", cross_docking: "Coleta", drop_off: "Agência", xd_drop_off: "Agência", self_service: "Flex" };
const LISTING: Record<string, string> = { gold_pro: "Premium", gold_special: "Clássico" };

/** Ofertas (anúncios) de um produto de catálogo: preço, vendedor, frete e categoria de publicação. */
export function summarizeOffers(offers: any[], paths: Record<string, string[] | null>, linkItemId: string | null) {
    const list = (offers || []).map((o: any) => ({
        itemId: String(o.item_id || "").toUpperCase(),
        sellerId: o.seller_id ?? null,
        officialStore: Boolean(o.official_store_id),
        price: typeof o.price === "number" ? o.price : null,
        originalPrice: typeof o.original_price === "number" ? o.original_price : null,
        listingType: LISTING[o.listing_type_id] || o.listing_type_id || null,
        logistic: LOGISTIC[o?.shipping?.logistic_type] || o?.shipping?.logistic_type || null,
        freeShipping: o?.shipping?.free_shipping ?? null,
        condition: o.condition ?? null,
        categoryId: o.category_id ?? null,
        categoryPath: o.category_id ? (paths[o.category_id] || null) : null,
        isLinkItem: Boolean(linkItemId && String(o.item_id).toUpperCase() === linkItemId),
    })).sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    const prices = list.map((o) => o.price).filter((p): p is number => p !== null);
    const counts = new Map<string, number>();
    for (const o of list) if (o.categoryId) counts.set(o.categoryId, (counts.get(o.categoryId) || 0) + 1);
    const mainCategoryId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return {
        list,
        count: list.length,
        minPrice: prices.length ? Math.min(...prices) : null,
        maxPrice: prices.length ? Math.max(...prices) : null,
        avgPrice: prices.length ? Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 100) / 100 : null,
        mainCategoryId,
    };
}

/** Anúncio vindo da busca de anúncios (/sites/MLB/search): preço, categoria publicada, vendedor e envio. */
export function summarizeListing(r: any, categoryPath: string[] | null) {
    return {
        id: String(r?.id || "").toUpperCase(),
        title: r?.title ?? null,
        permalink: r?.permalink ?? null,
        thumbnail: r?.thumbnail ? String(r.thumbnail).replace(/^http:/, "https:") : null,
        price: typeof r?.price === "number" ? r.price : null,
        originalPrice: typeof r?.original_price === "number" ? r.original_price : null,
        condition: r?.condition ?? null,
        listingType: LISTING[r?.listing_type_id] || r?.listing_type_id || null,
        categoryId: r?.category_id ?? null,
        categoryPath,
        catalogProductId: r?.catalog_product_id ?? null,
        catalogListing: r?.catalog_listing ?? null,
        officialStore: Boolean(r?.official_store_id),
        seller: { id: r?.seller?.id ?? r?.seller_id ?? null, nickname: r?.seller?.nickname ?? null },
        logistic: LOGISTIC[r?.shipping?.logistic_type] || r?.shipping?.logistic_type || null,
        freeShipping: r?.shipping?.free_shipping ?? null,
        stockRange: typeof r?.available_quantity === "number" ? r.available_quantity : null,
        soldQuantity: r?.sold_quantity ?? null,
        attributes: (r?.attributes || []).map((a: any) => ({ id: a.id, name: a.name, value: a.value_name ?? null })).filter((a: any) => a.value),
    };
}
