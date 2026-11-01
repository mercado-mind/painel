import assert from "node:assert/strict";
import test from "node:test";
import { buildDre, cardClosingDate, cardPaymentDate, cardsSummary, installmentPlan, type Expense } from "../src/services/financeRules";

const asaas = { id: 2, name: "Asaas", creditLimit: 2500, closingDay: 5, dueDay: 10, active: true };
const c6 = { id: 1, name: "C6", creditLimit: 5677.63, closingDay: 14, dueDay: 20, active: true };

test("Asaas (fecha 05, vence 10): compra no dia do fechamento cai na fatura seguinte", () => {
    assert.equal(cardClosingDate("2026-10-04", 5), "2026-10-05");
    assert.equal(cardClosingDate("2026-10-05", 5), "2026-11-05");
    assert.equal(cardPaymentDate("2026-10-05", asaas), "2026-11-10");
    assert.equal(cardPaymentDate("2026-10-31", asaas), "2026-11-10");
    assert.equal(cardPaymentDate("2026-11-04", asaas), "2026-11-10");
    assert.equal(cardPaymentDate("2026-11-05", asaas), "2026-12-10");
});

test("C6 (fecha 14, vence 20)", () => {
    assert.equal(cardPaymentDate("2026-10-13", c6), "2026-10-20");
    assert.equal(cardPaymentDate("2026-10-14", c6), "2026-11-20");
    assert.equal(cardPaymentDate("2026-12-20", c6), "2027-01-20");
});

test("vencimento antes do fechamento vai para o mês seguinte ao fechamento", () => {
    assert.equal(cardPaymentDate("2026-10-10", { closingDay: 25, dueDay: 5 }), "2026-11-05");
    assert.equal(cardPaymentDate("2026-01-31", { closingDay: 30, dueDay: 31 }), "2026-02-28");
});

test("parcelamento: uma parcela por fatura, centavos na última", () => {
    const plan = installmentPlan(100, 3, "2026-11-10", 10);
    assert.deepEqual(plan.map((p) => p.dueDate), ["2026-11-10", "2026-12-10", "2027-01-10"]);
    assert.deepEqual(plan.map((p) => p.value), [33.33, 33.33, 33.34]);
    assert.equal(installmentPlan(50, 1, "2026-11-10", 10).length, 1);
});

test("DRE no caixa usa só a data de pagamento: compra de outubro paga em 10/11 entra em novembro", () => {
    const e: Expense = { referenceMonth: "2026-11-01", dueDate: "2026-11-10", paidAt: "2026-11-10", plannedValue: 225.4, actualValue: 225.4, status: "pago", costClass: "operacao", category: "Alimentação SP", description: "ALB", fundingSource: "Caixa" };
    const oct = buildDre({ month: "2026-10", regime: "caixa", entries: [], expenses: [e], taxRate: 0.06 });
    const nov = buildDre({ month: "2026-11", regime: "caixa", entries: [], expenses: [e], taxRate: 0.06 });
    assert.equal(oct.operational, 0);
    assert.equal(nov.operational, 225.4);
    const pending = buildDre({ month: "2026-11", regime: "caixa", entries: [], expenses: [{ ...e, status: "pendente", paidAt: null }], taxRate: 0.06 });
    assert.equal(pending.operational, 0);
});

test("resumo do cartão: usado = faturas abertas + parcelas futuras; gasto no mês pela data da compra", () => {
    const [s] = cardsSummary([asaas], [
        { cardId: 2, purchaseDate: "2026-10-12", dueDate: "2026-11-10", status: "pendente", value: 1904.66 },
        { cardId: 2, purchaseDate: "2026-11-02", dueDate: "2026-11-10", status: "pendente", value: 100 },
        { cardId: 2, purchaseDate: "2026-11-02", dueDate: "2026-12-10", status: "pendente", value: 50 },
        { cardId: 2, purchaseDate: "2026-11-02", dueDate: "2027-01-10", status: "pendente", value: 50 },
        { cardId: 2, purchaseDate: "2026-09-12", dueDate: "2026-10-10", status: "pago", value: 146.3 },
        { cardId: 1, purchaseDate: "2026-10-12", dueDate: "2026-10-20", status: "pendente", value: 999 },
    ], "2026-11-01", "2026-10");
    assert.equal(s.used, 2104.66);
    assert.equal(s.available, 395.34);
    assert.equal(s.currentInvoice.dueDate, "2026-11-10");
    assert.equal(s.currentInvoice.total, 2004.66);
    assert.equal(s.nextInvoice.dueDate, "2026-12-10");
    assert.equal(s.nextInvoice.total, 50);
    assert.equal(s.futureInstallments, 50);
    assert.equal(s.spentInMonth, 1904.66);
});

test("limite usado: custo fixo só previsto (não cobrado) fica fora; compras e parcelas já compradas contam", () => {
    const c6 = { id: 1, name: "C6", creditLimit: 5677.63, closingDay: 14, dueDay: 20, active: true };
    const [s] = cardsSummary([c6], [
        { cardId: 1, purchaseDate: "2026-10-16", dueDate: "2026-11-20", status: "pendente", value: 3629.44, charged: true },
        { cardId: 1, purchaseDate: null, dueDate: "2026-12-20", status: "pendente", value: 3504.18, charged: false },
        { cardId: 1, purchaseDate: "2026-11-02", dueDate: "2027-01-20", status: "pendente", value: 100, charged: true },
        { cardId: 1, purchaseDate: "2026-10-01", dueDate: "2026-10-20", status: "pago", value: 2195.97, charged: true },
    ], "2026-11-01", "2026-11");
    assert.equal(s.used, 3729.44);
    assert.equal(s.available, 1948.19);
    assert.equal(s.futureInstallments, 100);
    assert.equal(s.nextInvoice.total, 3504.18);
    const [only] = cardsSummary([c6], [
        { cardId: 1, purchaseDate: "2026-10-16", dueDate: "2026-11-20", status: "pendente", value: 3629.44, charged: true },
        { cardId: 1, purchaseDate: null, dueDate: "2026-12-20", status: "pendente", value: 3504.18, charged: false },
    ], "2026-11-01", "2026-11");
    assert.equal(only.used, 3629.44);
    assert.equal(only.available, 2048.19);
});
