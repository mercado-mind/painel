import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import {
    DEFAULT_HUBLA_EXTENSION_PRODUCT_IDS as IDS,
    applyAgainstExisting,
    decideHublaEvent,
    parseHublaEvent,
    sameSecret,
} from "../src/services/hublaRules";

const EXT = "uFw7DIgbAWcijzdvCXrA";
const COMBO = "RqvoluYBxHYGx0O0IPIN";

function body(type: string, status: string, opts: { product?: string; products?: string[]; at?: string; invoice?: string; userEmail?: string | null; payerEmail?: string } = {}) {
    return {
        type,
        version: "2.0.0",
        event: {
            product: { id: opts.product ?? EXT, name: "Produto" },
            products: (opts.products ?? [opts.product ?? EXT]).map((id) => ({ id, name: "Produto", offers: [{ id: "o1" }] })),
            invoice: {
                id: opts.invoice ?? "inv-1",
                status,
                statusAt: [{ status: "unpaid", at: "2026-11-18T10:00:00.000Z" }, { status, at: opts.at ?? "2026-11-18T10:00:10.000Z" }],
            },
            payer: { firstName: "Joao", lastName: "Pagador", email: opts.payerEmail ?? "pagador@x.com", phone: "+5511999999999" },
            user: opts.userEmail === null ? undefined : { firstName: "Maria", lastName: "Silva", email: opts.userEmail ?? "Maria@X.com ", phone: "+5511888888888" },
        },
    };
}

test("lê o formato 2.0.0: e-mail do usuário em minúsculo, produtos, fatura e data do último status", () => {
    const e = parseHublaEvent(body("invoice.payment_succeeded", "paid", { products: [EXT, "outro"] }));
    assert.equal(e.email, "maria@x.com");
    assert.equal(e.name, "Maria Silva");
    assert.equal(e.invoiceId, "inv-1");
    assert.equal(e.status, "paid");
    assert.equal(e.eventAt, "2026-11-18T10:00:10.000Z");
    assert.deepEqual(e.productIds.sort(), [EXT, "outro"].sort());
});

test("sem usuário, usa o e-mail do pagador", () => {
    assert.equal(parseHublaEvent(body("invoice.payment_succeeded", "paid", { userEmail: null })).email, "pagador@x.com");
});

test("pagamento da extensão ou do combo libera", () => {
    assert.equal(decideHublaEvent(parseHublaEvent(body("invoice.payment_succeeded", "paid")), IDS).action, "grant");
    assert.equal(decideHublaEvent(parseHublaEvent(body("invoice.payment_succeeded", "paid", { product: COMBO })), IDS).action, "grant");
});

test("produto que não é a extensão é ignorado", () => {
    const d = decideHublaEvent(parseHublaEvent(body("invoice.payment_succeeded", "paid", { product: "8gOVgCCISmdd61ii6SdM" })), IDS);
    assert.equal(d.action, "ignore");
});

test("reembolso, estorno e contestação desativam; pago no status reativa; outros status não mexem", () => {
    assert.equal(decideHublaEvent(parseHublaEvent(body("invoice.refunded", "refunded")), IDS).action, "revoke");
    for (const s of ["refunded", "chargeback", "disputed"]) {
        assert.equal(decideHublaEvent(parseHublaEvent(body("invoice.status_updated", s)), IDS).action, "revoke", s);
    }
    assert.equal(decideHublaEvent(parseHublaEvent(body("invoice.status_updated", "paid")), IDS).action, "grant");
    for (const s of ["unpaid", "overdue", "canceled", "novo_status"]) {
        assert.equal(decideHublaEvent(parseHublaEvent(body("invoice.status_updated", s)), IDS).action, "ignore", s);
    }
    assert.equal(decideHublaEvent(parseHublaEvent(body("subscription.activated", "paid")), IDS).action, "ignore");
});

test("evento antigo da mesma fatura não desfaz o mais novo", () => {
    const e = parseHublaEvent(body("invoice.payment_succeeded", "paid", { at: "2026-11-18T09:00:00.000Z" }));
    const d = applyAgainstExisting({ action: "grant", reason: "x" }, e, { active: false, hubla_invoice_id: "inv-1", last_event_at: "2026-11-18T11:00:00.000Z" });
    assert.equal(d.action, "ignore");
});

test("reembolso de outra fatura não tira o acesso de outra compra", () => {
    const e = parseHublaEvent(body("invoice.refunded", "refunded", { invoice: "inv-velha" }));
    const d = applyAgainstExisting({ action: "revoke", reason: "x" }, e, { active: true, hubla_invoice_id: "inv-nova", last_event_at: "2026-11-18T11:00:00.000Z" });
    assert.equal(d.action, "ignore");
});

test("reembolso sem acesso gravado é ignorado; reembolso da mesma fatura desativa", () => {
    const e = parseHublaEvent(body("invoice.refunded", "refunded", { at: "2026-11-18T12:00:00.000Z" }));
    assert.equal(applyAgainstExisting({ action: "revoke", reason: "x" }, e, null).action, "ignore");
    assert.equal(applyAgainstExisting({ action: "revoke", reason: "x" }, e, { active: true, hubla_invoice_id: "inv-1", last_event_at: "2026-11-18T10:00:10.000Z" }).action, "revoke");
});

test("token: só aceita igual, e vazio nunca passa", () => {
    assert.equal(sameSecret("abc123", "abc123", crypto.timingSafeEqual), true);
    assert.equal(sameSecret(" abc123 ", "abc123", crypto.timingSafeEqual), true);
    assert.equal(sameSecret("abc124", "abc123", crypto.timingSafeEqual), false);
    assert.equal(sameSecret(undefined, "abc123", crypto.timingSafeEqual), false);
    assert.equal(sameSecret("", "", crypto.timingSafeEqual), false);
});

test("data do status vem do campo when da Hubla", () => {
    const b: any = body("invoice.status_updated", "paid");
    b.event.invoice.statusAt = [{ status: "unpaid", when: "2026-11-18T14:46:44.100Z" }, { status: "paid", when: "2026-11-18T14:50:00.000Z" }];
    assert.equal(parseHublaEvent(b).eventAt, "2026-11-18T14:50:00.000Z");
});

test("evento de teste (sandbox) é processado na homologação e ignorado em produção", () => {
    const e = parseHublaEvent(body("invoice.payment_succeeded", "paid"));
    assert.equal(decideHublaEvent(e, IDS, { sandbox: true, production: false }).action, "grant");
    assert.equal(decideHublaEvent(e, IDS, { sandbox: true, production: true }).action, "ignore");
    assert.equal(decideHublaEvent(e, IDS, { sandbox: false, production: true }).action, "grant");
});
