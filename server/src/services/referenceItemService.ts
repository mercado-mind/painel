import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";
import { itemIdFromLink, parseCatalogQuery, summarizeCategoryAttributes, summarizeListing, summarizeProduct } from "./referenceItemRules";

/**
 * Consulta por link, nome ou EAN, com o token da conta da Mercado Mind (o token fica no servidor).
 *
 * O que o Mercado Livre bloqueia para anúncio de outro vendedor (testado em produção, 02/12/2026):
 * /items/{id} (403), /products/{id}/items (403), /user-products/{id} (403).
 *
 * 1) Anúncio do link: busca de anúncios (/sites/MLB/search, recurso público pela documentação),
 *    primeiro pelo próprio MLB e depois pelo nome do link, até achar o MLB certo (até 1.000 resultados).
 *    Traz preço, categoria publicada, vendedor e envio.
 * 2) Base de produtos (/products/search): ficha técnica, fotos e descrição do catálogo.
 */
const DEFAULT_OWNER = "0acfd5f4-c31c-4b8e-a453-4512195df153"; // Demo Mercado Mind
export const referenceOwnerId = () => process.env.REFERENCE_ITEM_OWNER_ID || DEFAULT_OWNER;

export const SEARCH_LIMIT = 1000;
const PAGE = 50;

export class ReferenceItemError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

type Call = { endpoint: string; status: number; error?: string };
type Calls = { list: Call[]; summary: Map<string, { ok: number; fail: number; lastError?: string; status?: number }> };

/** Registra cada chamada; as paginadas entram resumidas para a tela não ficar enorme. */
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

/** Pagina uma busca até o limite, parando no primeiro erro, na página vazia ou quando `stop` achar o que procura. */
async function paged(calls: Calls, token: string, base: string, group: string, stop?: (rows: any[]) => boolean) {
    const results: any[] = [];
    let total = 0;
    for (let offset = 0; offset < SEARCH_LIMIT; offset += PAGE) {
        const page = await call(calls, `${base}&limit=${PAGE}&offset=${offset}`, token, group);
        const rows = Array.isArray(page?.results) ? page.results : [];
        total = Number(page?.paging?.total) || total;
        results.push(...rows);
        if (!page || !rows.length || results.length >= total || (stop && stop(rows))) break;
    }
    return { results, total };
}

/** Acha o anúncio do link na busca de anúncios: pelo próprio MLB e, se não vier, pelo nome do link. */
async function findListing(calls: Calls, token: string, itemId: string, title: string | null) {
    const byId = await call(calls, `/sites/MLB/search?q=${itemId}`, token);
    let hit = (byId?.results || []).find((r: any) => String(r.id).toUpperCase() === itemId);
    if (hit) return { listing: hit, how: "pelo MLB", position: null as number | null };
    if (!title) return { listing: null, how: null, position: null };
    const { results } = await paged(calls, token, `/sites/MLB/search?q=${encodeURIComponent(title)}`, "/sites/MLB/search pelo nome (páginas)",
        (rows) => rows.some((r: any) => String(r.id).toUpperCase() === itemId));
    const idx = results.findIndex((r: any) => String(r.id).toUpperCase() === itemId);
    return idx >= 0 ? { listing: results[idx], how: "pelo nome do link", position: idx + 1 } : { listing: null, how: null, position: null };
}

export async function lookupCatalog(userId: string, input: string, chosenProductId?: string) {
    const query = parseCatalogQuery(input);
    if (!query && !chosenProductId) throw new ReferenceItemError(400, "Cole um link do Mercado Livre, o nome do produto ou o EAN.");
    const { accessToken: token } = await MLTokenService.getValidAccessToken(userId, referenceOwnerId());
    const calls: Calls = { list: [], summary: new Map() };
    const linkItemId = itemIdFromLink(input);

    // 1) Anúncio do link
    let found: Awaited<ReturnType<typeof findListing>> = { listing: null, how: null, position: null };
    if (linkItemId && !chosenProductId) {
        found = await findListing(calls, token, linkItemId, query?.kind === "text" ? query.value : null);
    }
    let categoryPath: string[] | null = null;
    let category: any = null;
    if (found.listing?.category_id) {
        const cat = await call(calls, `/categories/${found.listing.category_id}`, token);
        categoryPath = Array.isArray(cat?.path_from_root) ? cat.path_from_root.map((x: any) => x.name) : null;
        const attrs = await call(calls, `/categories/${found.listing.category_id}/attributes`, token);
        const fields = summarizeCategoryAttributes(Array.isArray(attrs) ? attrs : []);
        category = { id: found.listing.category_id, path: categoryPath, requiredFields: fields.filter((f) => f.required), otherFields: fields.filter((f) => !f.required).length };
    }
    const listing = found.listing ? { ...summarizeListing(found.listing, categoryPath), foundBy: found.how, position: found.position } : null;

    // 2) Base de produtos: o produto de catálogo do anúncio, o escolhido na lista ou a busca pelo nome/EAN
    let candidates: any[] = [];
    let total = 0;
    let productId: string | null = chosenProductId || listing?.catalogProductId || (query?.kind === "product" ? query.id : null);
    if (!productId && query && query.kind !== "product") {
        const param = query.kind === "gtin" ? `product_identifier=${query.value}` : `q=${encodeURIComponent(query.value)}`;
        ({ results: candidates, total } = await paged(calls, token, `/products/search?site_id=MLB&${param}`, "/products/search (páginas)"));
        productId = (candidates.find((c) => c.status === "active") || candidates[0])?.id || null;
    }
    const product = productId ? await call(calls, `/products/${productId}`, token) : null;

    return {
        input,
        query,
        linkItemId,
        tokenAccount: "Mercado Mind (conta própria)",
        calls: [
            ...calls.list,
            ...[...calls.summary.entries()].map(([endpoint, s]) => ({
                endpoint: `${endpoint} — ${s.ok} ok${s.fail ? `, ${s.fail} com erro` : ""}`,
                status: s.fail && !s.ok ? (s.status || 0) : 200, error: s.lastError,
            })),
        ],
        listing,
        product: product ? summarizeProduct(product) : null,
        productIsFromListing: Boolean(listing?.catalogProductId && productId === listing.catalogProductId),
        candidates: candidates.map((c) => ({ id: c.id, name: c.name, status: c.status, domainId: c.domain_id })),
        totalFound: total,
        category,
    };
}
