/**
 * Proxy do Mercado Livre para a extensão MindX.
 * O token global do ML (tabela ml_global_token) nunca sai do servidor: a extensão pede só leituras
 * de uma lista fechada de caminhos públicos da API, e o painel faz a chamada com o token.
 */
import crypto from "node:crypto";

/** Leituras que a extensão usa. Qualquer outro caminho é recusado. */
const ALLOWED_PATHS: RegExp[] = [
    /^\/items\/MLB\d+(\/description)?$/,
    /^\/items$/, // ?ids=MLB1,MLB2
    /^\/products\/MLB[A-Z0-9]+(\/items)?$/,
    /^\/categories\/MLB\d+$/,
    /^\/highlights\/MLB\/category\/MLB\d+$/,
    /^\/sites\/MLB\/listing_prices$/,
    /^\/sites\/MLB\/search$/,
    /^\/users\/\d+\/shipping_options\/free$/,
];

export type ProxyTarget = { ok: true; url: string } | { ok: false; reason: string };

/** Confere o caminho pedido (ex.: "/items/MLB123?attributes=x") e devolve a URL final da API do ML. */
export function resolveMlPath(raw: unknown): ProxyTarget {
    if (typeof raw !== "string" || !raw.startsWith("/") || raw.length > 2000) return { ok: false, reason: "caminho inválido" };
    let parsed: URL;
    try {
        parsed = new URL(raw, "https://api.mercadolibre.com");
    } catch {
        return { ok: false, reason: "caminho inválido" };
    }
    if (parsed.origin !== "https://api.mercadolibre.com") return { ok: false, reason: "caminho inválido" };
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    if (path.includes("..") || !ALLOWED_PATHS.some((re) => re.test(path))) return { ok: false, reason: "caminho não permitido" };
    parsed.searchParams.delete("access_token");
    return { ok: true, url: `https://api.mercadolibre.com${path}${parsed.search}` };
}

// ---------------- Sessão da extensão (assinada pelo servidor) ----------------

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function sessionSecret(): string {
    const own = process.env.MINDX_SESSION_SECRET;
    if (own) return own;
    // Sem segredo próprio, deriva de um segredo que só o servidor tem (nunca da chave da extensão).
    const base = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.MINDX_ML_CLIENT_SECRET || "";
    if (!base) throw new Error("sem segredo para assinar a sessão da extensão");
    return crypto.createHash("sha256").update(`mindx-extension-session:${base}`).digest("hex");
}

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (payload: string, secret: string) => crypto.createHmac("sha256", secret).update(payload).digest("base64url");

export function createSession(email: string, now = Date.now(), secret = sessionSecret()) {
    const exp = now + SESSION_TTL_MS;
    const payload = b64(JSON.stringify({ e: email.toLowerCase(), exp }));
    return { token: `${payload}.${sign(payload, secret)}`, expires_at: new Date(exp).toISOString() };
}

export function verifySession(token: unknown, now = Date.now(), secret = sessionSecret()): { email: string } | null {
    if (typeof token !== "string" || token.length > 1000) return null;
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return null;
    const expected = Buffer.from(sign(payload, secret));
    const got = Buffer.from(sig);
    if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString());
        if (typeof data?.e !== "string" || typeof data?.exp !== "number" || data.exp < now) return null;
        return { email: data.e };
    } catch {
        return null;
    }
}

// ---------------- Limite por sessão (memória da instância) ----------------

const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 240;
const hits = new Map<string, { start: number; n: number }>();

export function allowRequest(key: string, now = Date.now()): boolean {
    const h = hits.get(key);
    if (!h || now - h.start > WINDOW_MS) {
        hits.set(key, { start: now, n: 1 });
        if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > WINDOW_MS) hits.delete(k);
        return true;
    }
    h.n += 1;
    return h.n <= MAX_PER_WINDOW;
}
