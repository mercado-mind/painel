import assert from "node:assert/strict";
import test from "node:test";
import { buildDre, projectedMonth, realizedEntries } from "../src/services/financeRules";

const legacyOct = { entryDate: "2026-10-05", amount: 38623.52, contractModel: "MRR", clientName: "X", source: "financeiro_legado" };
const received = [
    { id: 1, paidAt: "2026-10-06", amount: 39920.52, status: "recebido", client: "A" },   // mês com legado: não conta de novo
    { id: 2, paidAt: "2026-11-03", amount: 3000, status: "recebido", client: "B" },
    { id: 3, paidAt: "2026-11-04", amount: 1000, status: "confirmado", client: "C" },
    { id: 4, paidAt: "2026-11-05", amount: 500, status: "recebido", client: "D" },        // ligado a entrada manual
    { id: 5, paidAt: null, dueDate: "2026-11-10", amount: 9999, status: "pendente", client: "E" },
];
const manual = { entryDate: "2026-11-05", amount: 500, contractModel: null, clientName: "D", source: "manual", receiptId: 4 };

test("receita realizada: Asaas recebido entra pela data do pagamento, sem contar duas vezes", () => {
    const all = realizedEntries([legacyOct, manual], received);
    const sum = (m: string) => all.filter((e) => e.entryDate.startsWith(m)).reduce((t, e) => t + e.amount, 0);
    assert.equal(sum("2026-10"), 38623.52);
    assert.equal(sum("2026-11"), 4500);
    const dre = buildDre({ month: "2026-11", regime: "caixa", entries: all, expenses: [], taxRate: 0.06 });
    assert.equal(dre.gross, 4500);
});

test("cobrança só emitida (pendente/vencida) não é receita realizada", () => {
    const all = realizedEntries([], [{ id: 9, paidAt: null, dueDate: "2026-11-10", amount: 38870, status: "pendente", client: null }, { id: 10, paidAt: null, dueDate: "2026-10-10", amount: 2300, status: "vencido", client: null }]);
    assert.equal(all.length, 0);
    const dre = buildDre({ month: "2026-11", regime: "caixa", entries: all, expenses: [], taxRate: 0.06 });
    assert.equal(dre.gross, 0);
    assert.equal(dre.margin, null);
});

test("projetado: contratos do mês + vencidos de meses anteriores − impostos − custos pagos e pendentes", () => {
    const p = projectedMonth({ realizedGross: 0, contracted: 38870, overdue: 2300, paidCosts: 0, pendingCosts: 44791.82, taxRate: 0.06 });
    assert.equal(p.gross, 41170);
    assert.equal(p.taxes, 2470.2);
    assert.equal(p.costs, 44791.82);
    assert.equal(p.profit, -6092.02);
    assert.equal(p.margin, -14.8);
    assert.equal(p.receivable, 41170);
    // Já entrou parte: o projetado continua o dos contratos; o "a receber" é o que falta.
    const q = projectedMonth({ realizedGross: 6450, contracted: 37570, overdue: 0, paidCosts: 0, pendingCosts: 0, taxRate: 0 });
    assert.equal(q.gross, 37570);
    assert.equal(q.receivable, 31120);
    // Entrou mais do que os contratos previam: vale o que entrou.
    assert.equal(projectedMonth({ realizedGross: 40000, contracted: 37570, overdue: 0, paidCosts: 0, pendingCosts: 0, taxRate: 0 }).gross, 40000);
});

test("contratado do mês: parcelas dos mensais (sem o mês do fim) + TCV que começa no mês", async () => {
    const { contractedOfMonth } = await import("../src/services/contractsRules");
    const base = { kind: "novo", status: "ativo", months: null, totalValue: null, setupFee: null, payerId: null, previousContractId: null, cancelledAt: null, cancelReason: null } as any;
    const list = [
        { ...base, id: 1, storeName: "Jandimar", billing: "mensal", monthlyValue: 2500, startDate: "2026-08-24", endDate: "2026-11-24" },
        { ...base, id: 2, storeName: "Manu", billing: "mensal", monthlyValue: 1800, startDate: "2026-11-04", endDate: "2027-02-04" },
        { ...base, id: 3, storeName: "Pacote", billing: "pre_pago", totalValue: 6650, months: 3, startDate: "2026-11-19", endDate: "2027-02-19" },
    ];
    assert.deepEqual(contractedOfMonth(list, "2026-10"), { total: 2500, mensal: 2500, prepaid: 0, count: 1 });
    assert.deepEqual(contractedOfMonth(list, "2026-11"), { total: 8450, mensal: 1800, prepaid: 6650, count: 2 }); // Jandimar encerra 24/11: não paga
});

test("imposto com vigência: mudar a partir de um mês não altera os anteriores", async () => {
    const { taxRateFor } = await import("../src/services/financeRules");
    const rates = [{ effectiveMonth: "2000-01-01", rate: 0.06 }, { effectiveMonth: "2026-12-01", rate: 0.08 }];
    assert.equal(taxRateFor("2026-10", rates), 0.06);
    assert.equal(taxRateFor("2026-11", rates), 0.06);
    assert.equal(taxRateFor("2026-12", rates), 0.08);
    assert.equal(taxRateFor("2027-03", rates), 0.08);
    assert.equal(taxRateFor("2026-10", [], 0.06), 0.06);
    const dre = buildDre({ month: "2026-12", regime: "caixa", entries: [{ entryDate: "2026-12-05", amount: 1000, contractModel: null, clientName: null }], expenses: [], taxRate: taxRateFor("2026-12", rates) });
    assert.equal(dre.taxes, 80);
    assert.equal(dre.profit, 920);
});

test("imposto: editar/excluir — base não exclui, mês duplicado bloqueia, excluir volta a anterior", async () => {
    const { validateTaxRateChange, taxRateFor } = await import("../src/services/financeRules");
    const rates = [{ id: 1, effectiveMonth: "2000-01-01", rate: 0.06 }, { id: 2, effectiveMonth: "2026-12-01", rate: 0.08 }];
    assert.match(String(validateTaxRateChange(rates, { action: "excluir", id: 1 })), /não pode ser excluída/);
    assert.equal(validateTaxRateChange(rates, { action: "excluir", id: 2 }), null);
    assert.match(String(validateTaxRateChange(rates, { action: "criar", effectiveMonth: "2026-12-01", rate: 0.07 })), /Já existe/);
    assert.match(String(validateTaxRateChange(rates, { action: "editar", id: 2, effectiveMonth: "2000-01-01", rate: 0.07 })), /Já existe|inválido/);
    assert.equal(validateTaxRateChange(rates, { action: "editar", id: 1, effectiveMonth: "2026-05-01", rate: 0.065 }), null);
    assert.equal(validateTaxRateChange(rates, { action: "editar", id: 2, effectiveMonth: "2027-01-01", rate: 0.08 }), null);
    assert.match(String(validateTaxRateChange(rates, { action: "criar", effectiveMonth: "2027-02-01", rate: 1.2 })), /alíquota/);
    assert.equal(taxRateFor("2026-12", rates), 0.08);
    assert.equal(taxRateFor("2026-12", rates.filter((r) => r.id !== 2)), 0.06);
});
