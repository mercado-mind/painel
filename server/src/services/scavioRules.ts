/**
 * Normalização da resposta do Scavio Product (sem rede).
 * A doc do Scavio (scavio.dev/docs/mercadolibre-product) lista os campos de `data`, mas mostra
 * os subcampos de specs/pictures/categories só como contagem. Por isso tratamos vários formatos
 * possíveis e, em homologação, guardamos também a resposta crua para confirmar o formato real.
 */
export type NormalizedSpec = { id: string | null; name: string; value: string };
export type NormalizedReference = {
    itemId: string | null;
    productId: string | null;
    userProductId: string | null;
    url: string | null;
    title: string | null;
    description: string | null;
    brand: string | null;
    condition: string | null;
    price: number | null;
    originalPrice: number | null;
    currency: string | null;
    categoryId: string | null;
    domainId: string | null;
    categoryPath: string[];
    specs: NormalizedSpec[];
    pictures: string[];
    variations: { productId: string | null; label: string }[];
    soldLabel: string | null;
};

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number | null => (typeof v === "number" && !Number.isNaN(v) ? v : (v != null && !Number.isNaN(Number(v)) ? Number(v) : null));
const https = (u: string) => u.replace(/^http:/, "https:");

/** specs pode vir como [{name,value}], [{name,value_name}], [{id,name,value}], [{label,value}] ou {chave: valor}. */
function toSpecs(raw: any): NormalizedSpec[] {
    if (!raw) return [];
    const out: NormalizedSpec[] = [];
    const push = (id: any, name: any, value: any) => {
        const n = str(name); const v = str(value);
        if (n && v) out.push({ id: str(id), name: n, value: v });
    };
    if (Array.isArray(raw)) {
        for (const s of raw) {
            if (s && typeof s === "object") push(s.id ?? s.attribute_id, s.name ?? s.label ?? s.attribute_name, s.value ?? s.value_name ?? s.values);
        }
    } else if (typeof raw === "object") {
        for (const [k, v] of Object.entries(raw)) push(null, k, v);
    }
    return out;
}

/** pictures pode vir como ["url"], [{url}], [{secure_url}] ou [{src}]. */
function toPictures(raw: any): string[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .map((p) => (typeof p === "string" ? p : p?.url ?? p?.secure_url ?? p?.src ?? null))
        .filter((u): u is string => Boolean(u))
        .map(https);
}

/** categories pode vir como ["Casa","Caixas"], [{name}], [{id,name}] ou um caminho em string "Casa > Caixas". */
function toCategoryPath(raw: any): string[] {
    if (typeof raw === "string") return raw.split(/\s*[>›/]\s*/).filter(Boolean);
    if (!Array.isArray(raw)) return [];
    return raw.map((c) => (typeof c === "string" ? c : c?.name ?? c?.title ?? null)).filter((n): n is string => Boolean(n));
}

function toVariations(raw: any): { productId: string | null; label: string }[] {
    if (!Array.isArray(raw)) return [];
    const out: { productId: string | null; label: string }[] = [];
    for (const v of raw) {
        // Forma real do Scavio: { attribute: "color", options: [{ value, product_id, selected }] }
        if (Array.isArray(v?.options)) {
            const attr = str(v?.attribute) || "";
            for (const o of v.options) {
                const val = str(o?.value);
                if (val) out.push({ productId: str(o?.product_id ?? o?.id), label: attr ? `${attr}: ${val}` : val });
            }
            continue;
        }
        // Formatos alternativos (ML cru): { attributes | attribute_combinations: [...] }
        const attrs = v?.attributes || v?.attribute_combinations;
        if (Array.isArray(attrs)) {
            const label = attrs.map((a: any) => `${a?.name ?? ""}: ${a?.value_name ?? a?.value ?? ""}`.trim()).filter(Boolean).join(" · ");
            out.push({ productId: str(v?.product_id ?? v?.id), label: label || (str(v?.name) ?? "variação") });
        } else if (v?.name || v?.value) {
            out.push({ productId: str(v?.product_id ?? v?.id), label: str(v?.value) ?? str(v?.name) ?? "variação" });
        }
    }
    return out;
}

export function normalizeScavioProduct(data: any): NormalizedReference {
    const d = data?.data ?? data ?? {};
    return {
        itemId: str(d.item_id),
        productId: str(d.product_id),
        userProductId: str(d.user_product_id),
        url: str(d.url),
        title: str(d.title),
        description: str(d.description),
        brand: str(d.brand),
        condition: str(d.condition),
        price: num(d.price),
        originalPrice: num(d.original_price),
        currency: str(d.currency),
        categoryId: str(d.category_id),
        domainId: str(d.domain_id),
        categoryPath: toCategoryPath(d.categories ?? d.category_path),
        specs: toSpecs(d.specs ?? d.attributes),
        pictures: toPictures(d.pictures),
        variations: toVariations(d.variations),
        soldLabel: str(d.sold_label),
    };
}

/** Normaliza um texto para casar nomes de campos (sem acento, minúsculo). */
export const normName = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Campos que o próprio painel gera/edita na criação do anúncio (createItemFromZero):
// GTIN/EAN e SELLER_SKU são gerados; MODEL/LINE recebem a cauda longa. Não entram na conferência do cliente.
export const PAINEL_GENERATED_ATTR_IDS = new Set(["GTIN", "EAN", "SELLER_SKU", "SIZE_GRID_ROW_ID", "MODEL", "LINE"]);
const GENERATED_NAME_RX = /^(ean|gtin|codigo de barras|codigo universal de produto|codigo universal|sku|modelo|linha)$/;
export function isPainelGeneratedField(f: { id?: string | null; name: string }): boolean {
    if (f.id && PAINEL_GENERATED_ATTR_IDS.has(String(f.id).toUpperCase())) return true;
    return GENERATED_NAME_RX.test(normName(f.name || ""));
}

/**
 * Para cada campo obrigatório da categoria (vindo da API oficial do ML), tenta achar o valor
 * correspondente nas specs do Scavio, casando pelo nome. O que não casar fica em branco para o cliente.
 */
export type ConfirmField = { id: string; name: string; value: string; fromReference: boolean; required: boolean };

export function prefillRequiredFields(
    fields: { id: string; name: string; required?: boolean }[],
    specs: NormalizedSpec[],
): ConfirmField[] {
    const byName = new Map(specs.map((s) => [normName(s.name), s.value]));
    const byId = new Map(specs.filter((s) => s.id).map((s) => [s.id as string, s.value]));
    return fields.map((f) => {
        const hit = byId.get(f.id) ?? byName.get(normName(f.name));
        return { id: f.id, name: f.name, value: hit ?? "", fromReference: Boolean(hit), required: Boolean(f.required) };
    });
}
