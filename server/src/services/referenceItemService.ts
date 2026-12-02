import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";
import { itemIdFromLink, parseCatalogQuery, summarizeCategoryAttributes, summarizeOffers, summarizeProduct, userProductIdFromLink } from "./referenceItemRules";

/**
 * Consulta de catálogo do Mercado Livre por link, nome ou EAN, com o token da conta da Mercado Mind.
 * 1) Base de produtos (/products/search, até 1.000 resultados): ficha técnica, fotos e descrição.
 * 2) Ofertas de cada produto (/products/{id}/items): procura o anúncio do link entre elas e traz preço,
 *    vendedor, frete e a categoria em que cada anúncio foi publicado.
 * O anúncio de outro vendedor não é lido direto (o Mercado Livre devolve 403). O token fica no servidor.
 */
const DEFAULT_OWNER = "0acfd5f4-c31c-4b8e-a453-4512195df153"; // Demo Mercado Mind
export const referenceOwnerId = () => process.env.REFERENCE_ITEM_OWNER_ID || DEFAULT_OWNER;

export const SEARCH_LIMIT = 1000;
const SEARCH_PAGE = 50;
/** Tempo máximo procurando o anúncio do link nas ofertas (a tela espera a resposta). */
const MATCH_BUDGET_MS = 30_000;
const MATCH_CONCURRENCY = 3;

export class ReferenceItemError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

type Call = { endpoint: string; status: number; error?: string };
type Calls = { list: Call[]; summary: Map<string, { ok: number; fail: number; lastError?: string; status?: number }> };

/** Registra cada chamada; as repetitivas (busca paginada e ofertas) entram resumidas para a tela não ficar enorme. */
async function call(calls: Calls, endpoint: string, token: string, group?: string) {
    try {
        const res = await MLApiClient.get(endpoint, { headers: { Authorization: `Bearer ${token}` } });
        if (group) { const s = calls.summary.get(group) || { ok: 0, fail: 0 }; s.ok += 1; s.status = res.status; calls.summary.set(group, s); }
        else calls.list.push({ endpoint, status: res.status });
        return res.data;
    } catch (error: any) {
        const status = Number(error?.response?.status) || 0;
        const msg = String(error?.response?.data?.message || error?.response?.data?.error || error?.message || "erro").slice(0, 200);
        if (group) { const s = calls.summary.get(group) || { ok: 0, fail: 0 }; s.fail += 1; s.lastError = `${status} · ${msg}`; s.status = status; calls.summary.set(group, s); }
        else calls.list.push({ endpoint, status, error: msg });
        return null;
    }
}

async function searchProducts(calls: Calls, token: string, param: string) {
    const results: any[] = [];
    let total = 0;
    for (let offset = 0; offset < SEARCH_LIMIT; offset += SEARCH_PAGE) {
        const page = await call(calls, `/products/search?site_id=MLB&${param}&limit=${SEARCH_PAGE}&offset=${offset}`, token, "/products/search (páginas)");
        const rows = Array.isArray(page?.results) ? page.results : [];
        total = Number(page?.paging?.total) || total;
        results.push(...rows);
        if (!rows.length || results.length >= total) break;
    }
    return { results: results.slice(0, SEARCH_LIMIT), total };
}

async function offersOf(calls: Calls, token: string, productId: string) {
    const data = await call(calls, `/products/${productId}/items?limit=100`, token, "/products/{id}/items (ofertas)");
    return Array.isArray(data?.results) ? data.results : null;
}

/** Procura o anúncio do link nas ofertas dos produtos encontrados, em paralelo e com limite de tempo. */
async function findListing(calls: Calls, token: string, productIds: string[], itemId: string) {
    const started = Date.now();
    let checked = 0;
    let found: { productId: string; offers: any[] } | null = null;
    let next = 0;
    const worker = async () => {
        while (!found && next < productIds.length && Date.now() - started < MATCH_BUDGET_MS) {
            const id = productIds[next++];
            const offers = await offersOf(calls, token, id);
            checked += 1;
            if (offers?.some((o: any) => String(o.item_id).toUpperCase() === itemId)) found = found || { productId: id, offers };
        }
    };
    await Promise.all(Array.from({ length: MATCH_CONCURRENCY }, worker));
    return { found, checked, timedOut: !found && checked < productIds.length };
}

const categoryCache = new Map<string, string[] | null>();
async function categoryPath(calls: Calls, token: string, id: string) {
    if (categoryCache.has(id)) return categoryCache.get(id)!;
    const c = await call(calls, `/categories/${id}`, token, "/categories/{id}");
    const path = Array.isArray(c?.path_from_root) ? c.path_from_root.map((x: any) => x.name) : null;
    categoryCache.set(id, path);
    return path;
}

export async function lookupCatalog(userId: string, input: string, chosenProductId?: string) {
    const query = parseCatalogQuery(input);
    if (!query && !chosenProductId) throw new ReferenceItemError(400, "Cole um link do Mercado Livre, o nome do produto ou o EAN.");
    const { accessToken: token } = await MLTokenService.getValidAccessToken(userId, referenceOwnerId());
    const calls: Calls = { list: [], summary: new Map() };
    const linkItemId = itemIdFromLink(input);
    const linkUserProduct = userProductIdFromLink(input);

    // Produto do vendedor que vem no link (/up/MLBU…): se o Mercado Livre liberar, aponta o produto de catálogo.
    let directProductId: string | null = chosenProductId || (query?.kind === "product" ? query.id : null);
    if (!directProductId && linkUserProduct) {
        const up = await call(calls, `/user-products/${linkUserProduct}`, token);
        if (up?.catalog_product_id) directProductId = up.catalog_product_id;
    }

    // 1) Base de produtos (até 1.000 resultados)
    let candidates: any[] = [];
    let total = 0;
    if (query && query.kind !== "product" && !chosenProductId) {
        const param = query.kind === "gtin" ? `product_identifier=${query.value}` : `q=${encodeURIComponent(query.value)}`;
        ({ results: candidates, total } = await searchProducts(calls, token, param));
    }

    // 2) Achar o anúncio do link nas ofertas
    let match: { productId: string; offers: any[] } | null = null;
    let matchInfo: { searched: boolean; checked: number; timedOut: boolean } = { searched: false, checked: 0, timedOut: false };
    if (!directProductId && linkItemId && candidates.length) {
        const ids = candidates.filter((c) => c.status === "active").map((c) => c.id);
        const r = await findListing(calls, token, ids, linkItemId);
        match = r.found;
        matchInfo = { searched: true, checked: r.checked, timedOut: r.timedOut };
    }

    const productId = match?.productId || directProductId || (candidates.find((c) => c.status === "active") || candidates[0])?.id || null;
    const product = productId ? await call(calls, `/products/${productId}`, token) : null;
    const offersRaw = match?.offers || (productId ? await offersOf(calls, token, productId) : null);

    // Categoria em que cada anúncio foi publicado (das ofertas)
    const paths: Record<string, string[] | null> = {};
    for (const cat of new Set((offersRaw || []).map((o: any) => o.category_id).filter(Boolean))) {
        paths[cat as string] = await categoryPath(calls, token, cat as string);
    }
    const offers = offersRaw ? summarizeOffers(offersRaw, paths, linkItemId) : null;
    const linkOffer = offers?.list.find((o) => o.isLinkItem) || null;
    const publishedCategoryId = linkOffer?.categoryId || offers?.mainCategoryId || null;

    let category: any = null;
    if (publishedCategoryId) {
        const attrs = await call(calls, `/categories/${publishedCategoryId}/attributes`, token);
        const fields = summarizeCategoryAttributes(Array.isArray(attrs) ? attrs : []);
        category = {
            id: publishedCategoryId, path: paths[publishedCategoryId] || null,
            source: linkOffer ? "anúncio do link" : "anúncios deste produto",
            requiredFields: fields.filter((f) => f.required), otherFields: fields.filter((f) => !f.required).length,
        };
    }

    return {
        input,
        query,
        linkItemId,
        linkUserProduct,
        tokenAccount: "Mercado Mind (conta própria)",
        calls: [
            ...calls.list,
            ...[...calls.summary.entries()].map(([endpoint, s]) => ({
                endpoint: `${endpoint} — ${s.ok} ok${s.fail ? `, ${s.fail} com erro` : ""}`,
                status: s.fail && !s.ok ? (s.status || 0) : 200, error: s.lastError,
            })),
        ],
        match: { ...matchInfo, found: Boolean(linkOffer), productId: match?.productId || null },
        product: product ? summarizeProduct(product) : null,
        offers,
        candidates: candidates.map((c) => ({ id: c.id, name: c.name, status: c.status, domainId: c.domain_id })),
        totalFound: total,
        category,
    };
}
