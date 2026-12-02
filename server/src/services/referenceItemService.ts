import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";
import { itemIdFromLink, parseCatalogQuery, summarizeCategoryAttributes, summarizeProduct, userProductIdFromLink } from "./referenceItemRules";

/**
 * Consulta ao Buscador de produtos do Mercado Livre (developers.mercadolivre.com.br/pt_br/buscador-de-produtos),
 * com o token da conta da Mercado Mind (o token fica no servidor).
 *
 * Testa todos os formatos de busca da documentação que dá para montar a partir do que foi colado:
 *  - q = MLB do anúncio e q = MLBU do link ("Buscar por Part Number ou Product ID": a API diz o query_type que reconheceu)
 *  - q = nome do produto (sem e com domain_id da categoria indicada)
 *  - product_identifier = EAN/GTIN
 *  - /products/{id} para link de catálogo ou produto escolhido
 * O que já sabemos bloqueado para anúncio de outro vendedor (403, testado em 02/12/2026) não é mais chamado:
 * /items/{id}, /products/{id}/items, /user-products/{id}, /sites/MLB/search.
 */
const DEFAULT_OWNER = "0acfd5f4-c31c-4b8e-a453-4512195df153"; // Demo Mercado Mind
export const referenceOwnerId = () => process.env.REFERENCE_ITEM_OWNER_ID || DEFAULT_OWNER;
const PAGE = 50;

export class ReferenceItemError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

type Call = { label: string; endpoint: string; status: number; error?: string; results?: number; total?: number; queryType?: string | null };

async function call(calls: Call[], label: string, endpoint: string, token: string) {
    try {
        const res = await MLApiClient.get(endpoint, { headers: { Authorization: `Bearer ${token}` } });
        const d = res.data;
        calls.push({
            label, endpoint, status: res.status,
            ...(Array.isArray(d?.results) ? { results: d.results.length, total: Number(d?.paging?.total) || d.results.length, queryType: d?.query_type ?? null } : {}),
        });
        return d;
    } catch (error: any) {
        const status = Number(error?.response?.status) || 0;
        const msg = String(error?.response?.data?.message || error?.response?.data?.error || error?.message || "erro").slice(0, 200);
        calls.push({ label, endpoint, status, error: msg });
        return null;
    }
}

export async function lookupCatalog(userId: string, input: string, chosenProductId?: string) {
    const query = parseCatalogQuery(input);
    if (!query && !chosenProductId) throw new ReferenceItemError(400, "Cole um link do Mercado Livre, o nome do produto ou o EAN.");
    const { accessToken: token } = await MLTokenService.getValidAccessToken(userId, referenceOwnerId());
    const calls: Call[] = [];
    const linkItemId = itemIdFromLink(input);
    const linkUserProduct = userProductIdFromLink(input);
    const base = "/products/search?site_id=MLB";

    // Cada produto encontrado guarda por quais formatos de busca apareceu.
    const found = new Map<string, { row: any; by: Set<string> }>();
    const add = (data: any, by: string) => {
        for (const r of Array.isArray(data?.results) ? data.results : []) {
            const e = found.get(r.id) || { row: r, by: new Set<string>() };
            e.by.add(by);
            found.set(r.id, e);
        }
    };

    let category: any = null;
    if (!chosenProductId && query) {
        if (linkItemId) add(await call(calls, "Código do anúncio (q=MLB)", `${base}&q=${linkItemId}`, token), "MLB do anúncio");
        if (linkUserProduct) add(await call(calls, "Código do produto do vendedor (q=MLBU)", `${base}&q=${linkUserProduct}`, token), "MLBU do link");
        if (query.kind === "gtin") add(await call(calls, "EAN/GTIN (product_identifier)", `${base}&product_identifier=${query.value}`, token), "EAN");
        if (query.kind === "text" || query.kind === "gtin") {
            const text = query.value;
            add(await call(calls, "Nome do produto (q)", `${base}&q=${encodeURIComponent(text)}&limit=${PAGE}`, token), "nome");
            if (query.kind === "text") {
                // Categoria que o Mercado Livre indica para esse nome; o domínio dela refina a busca.
                const disc = await call(calls, "Categoria indicada para o nome (domain_discovery)", `/sites/MLB/domain_discovery/search?q=${encodeURIComponent(text)}&limit=3`, token);
                const top = Array.isArray(disc) ? disc[0] : null;
                if (top?.domain_id) add(await call(calls, `Nome + domínio (q + domain_id=${top.domain_id})`, `${base}&q=${encodeURIComponent(text)}&domain_id=${top.domain_id}&limit=${PAGE}`, token), "nome + domínio");
                if (top?.category_id) {
                    const attrs = await call(calls, "Campos da categoria indicada", `/categories/${top.category_id}/attributes`, token);
                    const fields = summarizeCategoryAttributes(Array.isArray(attrs) ? attrs : []);
                    category = {
                        id: top.category_id, name: top.category_name ?? null, domainId: top.domain_id ?? null, domainName: top.domain_name ?? null,
                        source: "indicada pelo Mercado Livre para o nome",
                        requiredFields: fields.filter((f) => f.required), otherFields: fields.filter((f) => !f.required).length,
                    };
                }
            }
        }
    }

    // Produto mostrado: o escolhido, o do link de catálogo, o achado pelo MLB/MLBU, ou o primeiro ativo do nome + domínio / nome.
    const entries = [...found.values()];
    const pick = (by: string) => entries.find((e) => e.by.has(by) && e.row.status === "active") || entries.find((e) => e.by.has(by));
    const best = pick("MLB do anúncio") || pick("MLBU do link") || pick("EAN") || pick("nome + domínio") || pick("nome");
    const productId = chosenProductId || (query?.kind === "product" ? query.id : null) || best?.row?.id || null;
    const product = productId ? await call(calls, "Detalhe do produto (/products/{id})", `/products/${productId}`, token) : null;
    // Categoria em que o anúncio que ganha o catálogo foi publicado (vem no buy_box_winner).
    let winnerCategoryPath: string[] | null = null;
    const winnerCat = product?.buy_box_winner?.category_id;
    if (winnerCat) {
        const c = await call(calls, "Categoria do anúncio que ganha o catálogo", `/categories/${winnerCat}`, token);
        winnerCategoryPath = Array.isArray(c?.path_from_root) ? c.path_from_root.map((x: any) => x.name) : null;
    }

    return {
        input,
        query,
        linkItemId,
        linkUserProduct,
        tokenAccount: "Mercado Mind (conta própria)",
        calls,
        product: product ? summarizeProduct(product) : null,
        winnerCategoryPath,
        productFoundBy: productId && found.get(productId) ? [...found.get(productId)!.by] : [],
        candidates: entries.map((e) => ({ id: e.row.id, name: e.row.name, status: e.row.status, domainId: e.row.domain_id, foundBy: [...e.by] })),
        category,
    };
}
