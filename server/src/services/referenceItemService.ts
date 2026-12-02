import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";
import { parseCatalogQuery, summarizeCategoryAttributes, summarizeProduct } from "./referenceItemRules";

/**
 * Consulta de catálogo do Mercado Livre por link, nome ou EAN, com o token da conta da Mercado Mind.
 * 1) Base de produtos (/products/search): ficha técnica padrão, fotos oficiais e domínio.
 * 2) Categoria sugerida (/domain_discovery) e os campos de ficha técnica que ela pede (/categories/{id}/attributes).
 * O anúncio de outro vendedor não é lido (o Mercado Livre devolve 403). O token fica no servidor.
 */
const DEFAULT_OWNER = "0acfd5f4-c31c-4b8e-a453-4512195df153"; // Demo Mercado Mind
export const referenceOwnerId = () => process.env.REFERENCE_ITEM_OWNER_ID || DEFAULT_OWNER;

export class ReferenceItemError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

type Call = { endpoint: string; status: number; error?: string };

async function call(calls: Call[], endpoint: string, token: string) {
    try {
        const res = await MLApiClient.get(endpoint, { headers: { Authorization: `Bearer ${token}` } });
        calls.push({ endpoint, status: res.status });
        return res.data;
    } catch (error: any) {
        const status = Number(error?.response?.status) || 0;
        const msg = String(error?.response?.data?.message || error?.response?.data?.error || error?.message || "erro").slice(0, 200);
        calls.push({ endpoint, status, error: msg });
        return null;
    }
}

export async function lookupCatalog(userId: string, input: string) {
    const query = parseCatalogQuery(input);
    if (!query) throw new ReferenceItemError(400, "Cole um link do Mercado Livre, o nome do produto ou o EAN.");
    const { accessToken: token } = await MLTokenService.getValidAccessToken(userId, referenceOwnerId());
    const calls: Call[] = [];

    // 1) Base de produtos do Mercado Livre
    let candidates: any[] = [];
    let product: any = null;
    if (query.kind === "product") {
        product = await call(calls, `/products/${query.id}`, token);
    } else {
        const param = query.kind === "gtin" ? `product_identifier=${query.value}` : `q=${encodeURIComponent(query.value)}`;
        const search = await call(calls, `/products/search?site_id=MLB&${param}&limit=10`, token);
        candidates = Array.isArray(search?.results) ? search.results : [];
        const best = candidates.find((c) => c.status === "active") || candidates[0];
        if (best?.id) product = (await call(calls, `/products/${best.id}`, token)) || best;
    }

    // 2) Categoria sugerida e campos de ficha técnica que ela pede
    const title = product?.name || (query.kind === "text" ? query.value : null);
    let category: any = null;
    if (title) {
        const found = await call(calls, `/sites/MLB/domain_discovery/search?q=${encodeURIComponent(title)}&limit=3`, token);
        const top = Array.isArray(found) ? found[0] : null;
        if (top?.category_id) {
            const attrs = await call(calls, `/categories/${top.category_id}/attributes`, token);
            const fields = summarizeCategoryAttributes(Array.isArray(attrs) ? attrs : []);
            category = {
                id: top.category_id, name: top.category_name ?? null, domainId: top.domain_id ?? null, domainName: top.domain_name ?? null,
                requiredFields: fields.filter((f) => f.required), otherFields: fields.filter((f) => !f.required).length,
            };
        }
    }

    return {
        input,
        query,
        tokenAccount: "Mercado Mind (conta própria)",
        calls,
        product: product ? summarizeProduct(product) : null,
        candidates: candidates.map((c) => ({ id: c.id, name: c.name, status: c.status, domainId: c.domain_id })),
        category,
    };
}
