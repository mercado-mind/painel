/**
 * Regras do webhook da Hubla para a extensão MindX (sem banco, para testar).
 * Formato da Hubla (versão 2.0.0): { type, version, event: { product, products[], invoice, payer, user } }.
 * A Hubla avisa que pode criar novos valores de type/status e novos campos: tudo que não for reconhecido é ignorado.
 */

/** Produtos que liberam a extensão: "Extensão - Pesquisa de mercado" e o combo "Mercado Livre na prática" (id e legacyId). */
export const DEFAULT_HUBLA_EXTENSION_PRODUCT_IDS = [
    "uFw7DIgbAWcijzdvCXrA", "u2EaokdFlRdtnoPa5BpP", // Extensão - Pesquisa de mercado
    "RqvoluYBxHYGx0O0IPIN", "Jel9PR0K328SxHtgYt96", // combo Mercado Livre na prática
];

const GRANT_TYPES = new Set(["invoice.payment_succeeded"]);
const REVOKE_TYPES = new Set(["invoice.refunded"]);
const STATUS_TYPE = "invoice.status_updated";
const REVOKE_STATUSES = new Set(["refunded", "chargeback", "disputed"]);

export type HublaEvent = {
    type: string;
    invoiceId: string | null;
    status: string | null;
    eventAt: string | null;
    email: string | null;
    name: string | null;
    phone: string | null;
    productIds: string[];
};

export type HublaDecision = { action: "grant" | "revoke" | "ignore"; reason: string };

export type ExistingAccess = { active: boolean; hubla_invoice_id: string | null; last_event_at: string | null } | null;

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function personName(p: any): string | null {
    if (!p || typeof p !== "object") return null;
    return str(p.name) || str([p.firstName, p.lastName].filter((x) => typeof x === "string" && x.trim()).join(" "));
}

/** Data do status mais recente da fatura. A Hubla manda statusAt como lista [{status, when}]; aceita também objeto {status: data}. */
function latestStatusAt(invoice: any): string | null {
    const candidates: string[] = [];
    const sa = invoice?.statusAt;
    if (Array.isArray(sa)) {
        for (const s of sa) for (const k of ["when", "at", "date", "createdAt", "statusAt"]) if (str(s?.[k])) candidates.push(s[k]);
    } else if (sa && typeof sa === "object") {
        for (const v of Object.values(sa)) if (str(v)) candidates.push(v as string);
    } else if (str(sa)) candidates.push(sa);
    for (const k of ["modifiedAt", "updatedAt", "paidAt", "createdAt"]) if (str(invoice?.[k])) candidates.push(invoice[k]);
    const valid = candidates.map((c) => ({ c, t: Date.parse(c) })).filter((x) => Number.isFinite(x.t));
    if (!valid.length) return null;
    valid.sort((a, b) => b.t - a.t);
    return new Date(valid[0].t).toISOString();
}

export function parseHublaEvent(body: any): HublaEvent {
    const ev = body?.event ?? {};
    const invoice = ev.invoice ?? {};
    // Quem recebe o acesso é o usuário (membro); se não vier, o pagador.
    const person = (ev.user && str(ev.user.email)) ? ev.user : ev.payer ?? {};
    const ids = new Set<string>();
    const addId = (p: any) => { for (const k of ["id", "legacyId"]) if (str(p?.[k])) ids.add(p[k].trim()); };
    addId(ev.product);
    if (Array.isArray(ev.products)) ev.products.forEach(addId);
    return {
        type: str(body?.type) || "",
        invoiceId: str(invoice.id),
        status: str(invoice.status)?.toLowerCase() || null,
        eventAt: latestStatusAt(invoice),
        email: str(person?.email)?.toLowerCase() || null,
        name: personName(person),
        phone: str(person?.phone),
        productIds: [...ids],
    };
}

export type HublaDelivery = { sandbox: boolean; production: boolean };

/** Evento de teste da Hubla (cabeçalho x-hubla-sandbox) nunca libera nada em produção. */
export function decideHublaEvent(e: HublaEvent, allowedProductIds: string[], delivery: HublaDelivery = { sandbox: false, production: false }): HublaDecision {
    if (!e.type) return { action: "ignore", reason: "sem type" };
    if (delivery.sandbox && delivery.production) return { action: "ignore", reason: "evento de teste da Hubla (sandbox) ignorado em produção" };
    if (!e.productIds.some((id) => allowedProductIds.includes(id))) return { action: "ignore", reason: "produto não libera a extensão" };
    if (!e.email) return { action: "ignore", reason: "sem e-mail do comprador" };
    if (GRANT_TYPES.has(e.type)) return { action: "grant", reason: e.type };
    if (REVOKE_TYPES.has(e.type)) return { action: "revoke", reason: e.type };
    if (e.type === STATUS_TYPE) {
        if (e.status === "paid") return { action: "grant", reason: `${e.type}:paid` };
        if (e.status && REVOKE_STATUSES.has(e.status)) return { action: "revoke", reason: `${e.type}:${e.status}` };
        return { action: "ignore", reason: `status ${e.status || "vazio"} não muda o acesso` };
    }
    return { action: "ignore", reason: `evento ${e.type} não muda o acesso` };
}

/**
 * Confere se a decisão ainda vale diante do que já está gravado:
 * - evento mais antigo da mesma fatura não desfaz um mais novo (a Hubla pode entregar fora de ordem);
 * - reembolso de uma fatura não tira o acesso liberado por outra compra.
 */
export function applyAgainstExisting(d: HublaDecision, e: HublaEvent, existing: ExistingAccess): HublaDecision {
    if (d.action === "ignore") return d;
    if (!existing) return d.action === "revoke" ? { action: "ignore", reason: "sem acesso para desativar" } : d;
    const sameInvoice = !!e.invoiceId && existing.hubla_invoice_id === e.invoiceId;
    if (sameInvoice && existing.last_event_at && e.eventAt && Date.parse(e.eventAt) < Date.parse(existing.last_event_at)) {
        return { action: "ignore", reason: "evento mais antigo que o último já aplicado" };
    }
    if (d.action === "revoke" && existing.hubla_invoice_id && !sameInvoice) {
        return { action: "ignore", reason: "reembolso de outra fatura; acesso liberado por outra compra" };
    }
    return d;
}

/** Comparação do token do cabeçalho x-hubla-token sem vazar tempo. */
export function sameSecret(received: unknown, expected: string, timingSafeEqual: (a: Buffer, b: Buffer) => boolean): boolean {
    const a = Buffer.from(typeof received === "string" ? received.trim() : "");
    const b = Buffer.from(expected);
    return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
