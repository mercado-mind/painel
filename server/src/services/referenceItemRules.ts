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
        buyBoxWinner: p?.buy_box_winner ? { itemId: p.buy_box_winner.item_id, price: p.buy_box_winner.price ?? null } : null,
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
