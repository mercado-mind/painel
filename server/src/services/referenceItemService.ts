import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";
import { parseReferenceLink, summarizeItem } from "./referenceItemRules";

/**
 * Consulta de anúncio de terceiro (concorrente) por link, com o token da conta da Mercado Mind.
 * O token fica no servidor. A resposta diz o que cada chamada ao Mercado Livre devolveu (status),
 * para sabermos o que é público e o que não é.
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

export async function lookupReferenceItem(userId: string, link: string) {
    const target = parseReferenceLink(link);
    if (!target) throw new ReferenceItemError(400, "Não encontrei o código do anúncio nesse link (MLB…).");
    const { accessToken } = await MLTokenService.getValidAccessToken(userId, referenceOwnerId());
    const calls: Call[] = [];

    let itemId = target.kind === "item" ? target.id : null;
    let product: any = null;
    if (target.kind === "product") {
        product = await call(calls, `/products/${target.id}`, accessToken);
        itemId = product?.buy_box_winner?.item_id || null;
    }

    const item = itemId ? await call(calls, `/items/${itemId}?include_attributes=all`, accessToken) : null;
    const [desc, seller, category] = item ? await Promise.all([
        call(calls, `/items/${itemId}/description`, accessToken),
        item.seller_id ? call(calls, `/users/${item.seller_id}`, accessToken) : Promise.resolve(null),
        item.category_id ? call(calls, `/categories/${item.category_id}`, accessToken) : Promise.resolve(null),
    ]) : [null, null, null];

    return {
        link,
        target,
        tokenAccount: "Mercado Mind (conta própria)",
        calls,
        item: item ? summarizeItem(
            item,
            desc?.plain_text ?? null,
            seller,
            Array.isArray(category?.path_from_root) ? category.path_from_root.map((c: any) => c.name) : null,
        ) : null,
        product: product ? { id: product.id, name: product.name ?? null, status: product.status ?? null, buyBoxWinner: product.buy_box_winner ?? null } : null,
    };
}
