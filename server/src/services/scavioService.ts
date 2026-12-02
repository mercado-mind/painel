import axios from "axios";
import { normalizeScavioProduct, NormalizedReference } from "./scavioRules";

/**
 * Cliente da API de Product do Scavio (scavio.dev/docs/mercadolibre-product).
 * POST {base}/api/v1/mercadolibre/product  com Authorization: Bearer <SCAVIO_API_KEY>
 * Aceita um de: url | item_id | product_id. Custa 2 créditos por chamada (404 também é cobrado).
 * A chave e a URL base ficam no ambiente (nunca no código).
 */
const BASE = (process.env.SCAVIO_BASE_URL || "https://api.scavio.dev").replace(/\/$/, "");
const KEY = () => process.env.SCAVIO_API_KEY || "";

export class ScavioError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

type ScavioInput = { url?: string; itemId?: string; productId?: string };

/** Monta o corpo com exatamente um campo, priorizando url. */
function body(input: ScavioInput): Record<string, string> {
    if (input.url) return { url: input.url };
    if (input.itemId) return { item_id: input.itemId };
    if (input.productId) return { product_id: input.productId };
    throw new ScavioError(400, "Informe url, item_id ou product_id para o Scavio.");
}

export async function scavioProduct(input: ScavioInput): Promise<{ normalized: NormalizedReference; raw: any }> {
    if (!KEY()) throw new ScavioError(503, "SCAVIO_API_KEY não configurada no ambiente.");
    try {
        const res = await axios.post(`${BASE}/api/v1/mercadolibre/product`, body(input), {
            headers: { Authorization: `Bearer ${KEY()}`, "Content-Type": "application/json" },
            timeout: 30000,
        });
        return { normalized: normalizeScavioProduct(res.data), raw: res.data };
    } catch (error: any) {
        if (error instanceof ScavioError) throw error;
        const status = Number(error?.response?.status) || 0;
        const msg = String(error?.response?.data?.message || error?.response?.data?.error || error?.message || "erro no Scavio").slice(0, 200);
        if (status === 404) throw new ScavioError(404, "O Scavio não encontrou esse anúncio (link inválido ou removido).");
        if (status === 401 || status === 403) throw new ScavioError(502, "Chave do Scavio inválida ou sem acesso.");
        throw new ScavioError(status || 502, `Scavio: ${msg}`);
    }
}
