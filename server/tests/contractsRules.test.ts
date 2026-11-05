import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
    addMonths,
    contractTotal,
    mapAsaasStatus,
    matchReceiptToContract,
    monthlyRecurring,
    receiptFromAsaas,
    receiptPlan,
    summarizeContracts,
    validateContract,
    type Contract,
} from "../src/services/contractsRules";

const c = (overrides: Partial<Contract> & Pick<Contract, "billing">): Contract => ({
    id: 1, storeName: "Loja", kind: "novo", totalValue: null, monthlyValue: null, months: null,
    startDate: "2026-08-24", endDate: "2026-11-24", status: "ativo", ...overrides,
});

test("pré-pago = 1 pagamento adiantado; MRR = total ÷ meses (LM Paper R$ 7.500, 3 meses)", () => {
    const lm = c({ billing: "pre_pago", totalValue: 7500, months: 3 });
    assert.deepEqual(receiptPlan(lm), [{ dueDate: "2026-08-24", amount: 7500, installment: 1, of: 1 }]);
    assert.equal(monthlyRecurring(lm), 2500);
    assert.equal(contractTotal(lm), 7500);
});

test("mensal = parcelas até o fim (Giovanna/GHIO R$ 2.500 de 07/10/2026 a 07/04/2027 = 6x)", () => {
    const ghio = c({ billing: "mensal", kind: "renovacao", previousContractId: 9, monthlyValue: 2500, startDate: "2026-10-07", endDate: "2027-04-07" });
    const plan = receiptPlan(ghio);
    assert.equal(plan.length, 6);
    assert.deepEqual(plan.map((p) => p.dueDate), ["2026-10-07", "2026-11-07", "2026-12-07", "2027-01-07", "2027-02-07", "2027-03-07"]);
    assert.equal(contractTotal(ghio), 15000);
    assert.equal(monthlyRecurring(ghio), 2500);
    assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
});

test("Aromaco: mensal de 6 meses com taxa de implantação R$ 4.500 + 5 × R$ 2.590 (MRR = parcela)", () => {
    const aromaco = c({ billing: "mensal", monthlyValue: 2590, setupFee: 4500, months: 6, startDate: "2026-09-14", endDate: "2027-03-14" });
    const plan = receiptPlan(aromaco);
    assert.deepEqual(plan.map((p) => [p.dueDate, p.amount]), [["2026-09-14", 4500], ["2026-10-14", 2590], ["2026-11-14", 2590], ["2026-12-14", 2590], ["2027-01-14", 2590], ["2027-02-14", 2590]]);
    assert.equal(contractTotal(aromaco), 4500 + 5 * 2590);
    assert.equal(monthlyRecurring(aromaco), 2590);
    assert.match(validateContract({ storeName: "X", billing: "pre_pago", totalValue: 1, setupFee: 10, startDate: "2026-01-01", endDate: "2026-04-01" }).join(" "), /implantação/);
});

test("regras de cadastro: fim obrigatório nos dois formatos, renovação com anterior, cancelamento com data e motivo", () => {
    assert.match(validateContract({ storeName: "X", billing: "mensal", monthlyValue: 1500, startDate: "2026-10-03" }).join(" "), /data de fim/);
    assert.match(validateContract({ storeName: "X", billing: "pre_pago", startDate: "2026-10-03", endDate: "2027-01-03" }).join(" "), /valor total/);
    assert.match(validateContract({ storeName: "X", billing: "pre_pago", totalValue: 4500, kind: "renovacao", startDate: "2026-09-04", endDate: "2026-12-04" }).join(" "), /contrato anterior/);
    assert.match(validateContract({ storeName: "X", billing: "mensal", monthlyValue: 2000, startDate: "2026-09-10", endDate: "2027-03-10", status: "cancelado" }).join(" "), /data e motivo/);
    assert.deepEqual(validateContract({ storeName: "X", billing: "mensal", monthlyValue: 2000, startDate: "2026-10-22", endDate: "2027-04-22", kind: "renovacao", previousContractId: 3 }), []);
});

test("resumo: só ativos no dia; renovado/cancelado fora; janela de renovação 18/11–14/12", () => {
    const list: Contract[] = [
        c({ id: 1, storeName: "Due Master", billing: "pre_pago", totalValue: 7500, months: 3, startDate: "2026-07-22", endDate: "2026-10-22", status: "renovado" }),
        c({ id: 2, storeName: "Due Master", billing: "mensal", kind: "renovacao", previousContractId: 1, monthlyValue: 2000, startDate: "2026-10-22", endDate: "2027-04-22" }),
        c({ id: 3, storeName: "Gabilan", billing: "pre_pago", totalValue: 6650, months: 3, startDate: "2026-08-19", endDate: "2026-11-19" }),
        c({ id: 4, storeName: "I9", billing: "mensal", monthlyValue: 2000, startDate: "2026-09-10", endDate: "2027-03-10", status: "cancelado", cancelledAt: "2026-10-26", cancelReason: "pedido do cliente" }),
    ];
    const s = summarizeContracts(list, "2026-10-28", { from: "2026-11-18", to: "2026-12-14" });
    assert.equal(s.activeCount, 2);
    assert.equal(s.mrr, 4000); // MRR do mês: mensais com parcela em outubro (Due Master 22/10 + I9 10/10, antes de cancelar); pré-pago não vira MRR
    assert.equal(s.prepaidCashMonth, 0);
    const p90 = s.projection.find((p) => p.days === 90)!;
    assert.deepEqual(p90.items.map((i) => i.storeName), ["Gabilan"]); // Due Master já renovado não entra
    assert.equal(p90.ticketMedio, 2000); // MRR 2000 ÷ 1 mensal ativo
    assert.equal(p90.estimated, 2000);
    assert.deepEqual(p90.prepaidNotRenewed.map((i) => i.storeName), ["Gabilan"]);
    assert.deepEqual(s.renewalWindow.map((r) => r.storeName), ["Gabilan"]);
    assert.equal(s.endingIn.d30, 1);
});

test("Asaas: situação da cobrança e ligação ao contrato do pagador (pessoa com várias lojas)", () => {
    assert.equal(mapAsaasStatus("RECEIVED"), "recebido");
    assert.equal(mapAsaasStatus("CONFIRMED"), "confirmado");
    assert.equal(mapAsaasStatus("OVERDUE"), "vencido");
    assert.equal(mapAsaasStatus("PENDING"), "pendente");
    assert.equal(mapAsaasStatus("REFUNDED"), "estornado");
    const receipt = receiptFromAsaas({ id: "pay_1", customer: "cus_1", value: 2300, status: "RECEIVED", dueDate: "2026-10-25", paymentDate: "2026-10-25" }, "payer-lucas");
    assert.equal(receipt.paid_at, "2026-10-25");
    // Lucas: LM Paper e PAC Film (pré-pago R$ 7.500 cada) + Promed (mensal R$ 2.300).
    const lucas = [
        { ...c({ id: 10, storeName: "LM PAPER", billing: "pre_pago", totalValue: 7500, months: 3 }), payerId: "payer-lucas" },
        { ...c({ id: 11, storeName: "PAC FILM", billing: "pre_pago", totalValue: 7500, months: 3 }), payerId: "payer-lucas" },
        { ...c({ id: 12, storeName: "Promed", billing: "mensal", monthlyValue: 2300, startDate: "2026-09-25", endDate: "2027-04-25" }), payerId: "payer-lucas" },
    ];
    assert.equal(matchReceiptToContract(receipt, lucas)?.storeName, "Promed"); // desempata pelo valor
    assert.equal(matchReceiptToContract({ ...receipt, amount: 7500, due_date: "2026-08-24" }, lucas), null); // 2 lojas com R$ 7.500 → conferência
    assert.equal(matchReceiptToContract({ ...receipt, payer_id: null }, lucas), null);
});

test("migração: fim obrigatório, sem DELETE, RLS e só backend; sync do Asaas só lê", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261028090000_fase1_contratos.sql", import.meta.url), "utf8");
    assert.match(sql, /end_date date not null/);
    assert.match(sql, /before delete on public\.contracts/);
    assert.match(sql, /contracts_renewal_needs_previous/);
    assert.match(sql, /revoke all on table public\.payers, public\.client_links, public\.contracts, public\.contract_receipts, public\.integration_runs from anon, authenticated/);
    const service = readFileSync(new URL("../src/services/contractsService.ts", import.meta.url), "utf8");
    assert.doesNotMatch(service, /AsaasService\.api\.(post|put|delete|patch)/);
    const routes = readFileSync(new URL("../src/routes/contractsRoutes.ts", import.meta.url), "utf8");
    assert.match(routes, /requireAdmin/);
});

test("tela de contratos: TCV/MRR, renovados × não renovados e taxa de renovação", async () => {
    const { renewalView, FORMAT_LABEL } = await import("../src/services/contractsRules");
    const { documentStatus } = await import("../src/services/autentiqueService");
    assert.deepEqual(FORMAT_LABEL, { pre_pago: "TCV", mensal: "MRR" });
    const list: Contract[] = [
        c({ id: 11, storeName: "Giovanna", billing: "pre_pago", totalValue: 7200, months: 3, startDate: "2026-07-07", endDate: "2026-10-07", status: "renovado" }),
        c({ id: 12, storeName: "Giovanna", billing: "mensal", kind: "renovacao", previousContractId: 11, monthlyValue: 2500, startDate: "2026-10-07", endDate: "2027-04-07" }),
        c({ id: 20, storeName: "Mari Rosene", billing: "pre_pago", totalValue: 3600, months: 3, startDate: "2026-07-10", endDate: "2026-10-10", status: "encerrado" }),
        c({ id: 21, storeName: "Gabilan", billing: "pre_pago", totalValue: 6650, months: 3, startDate: "2026-08-19", endDate: "2026-11-19" }),
        c({ id: 22, storeName: "Promed", billing: "mensal", monthlyValue: 2300, startDate: "2026-09-25", endDate: "2027-03-25" }),
    ];
    const v = renewalView(list, "2026-10-28");
    assert.deepEqual(v.renewed.map((r) => [r.storeName, r.previousEnd, r.format]), [["Giovanna", "2026-10-07", "MRR"]]);
    assert.deepEqual(v.notRenewed.map((r) => [r.storeName, r.ended]), [["Mari Rosene", true]]);
    assert.deepEqual(v.pending.map((r) => r.storeName), ["Gabilan"]); // termina em 30 dias: a decidir, não conta
    assert.equal(v.renewalRate, 50); // 1 renovado ÷ 2 decididos
    assert.equal(v.renewed[0].renewalNumber, 1);
    assert.equal(documentStatus([{ name: "a", email: null, signed: true, rejected: false, viewed: true }, { name: "b", email: null, signed: false, rejected: false, viewed: false }]), "aguardando");
    assert.equal(documentStatus([{ name: "a", email: null, signed: true, rejected: false, viewed: true }]), "assinado");
});

test("renovação explícita: em negociação não conta; 'não renovado' manual entra; contagem de renovações na cadeia", async () => {
    const { renewalView, renewalNumber } = await import("../src/services/contractsRules");
    const list: Contract[] = [
        c({ id: 1, storeName: "GSA", billing: "pre_pago", totalValue: 4500, months: 3, startDate: "2026-02-25", endDate: "2026-05-25", status: "renovado" }),
        c({ id: 2, storeName: "GSA", billing: "pre_pago", kind: "renovacao", previousContractId: 1, totalValue: 4500, months: 3, startDate: "2026-05-25", endDate: "2026-08-25", status: "renovado" }),
        c({ id: 3, storeName: "GSA", billing: "pre_pago", kind: "renovacao", previousContractId: 2, totalValue: 4500, months: 3, startDate: "2026-09-04", endDate: "2026-12-04" }),
        c({ id: 4, storeName: "Aerton", billing: "pre_pago", totalValue: 6507, months: 3, startDate: "2026-07-20", endDate: "2026-10-20", renewalOutcome: "em_negociacao" }),
        c({ id: 5, storeName: "Amo", billing: "pre_pago", totalValue: 7530, months: 3, startDate: "2026-08-21", endDate: "2026-11-21", renewalOutcome: "nao_renovado", renewalOutcomeReason: "sem verba" }),
    ];
    const byId = new Map(list.map((x) => [String(x.id), x]));
    assert.equal(renewalNumber(list[2], byId), 2);
    const v = renewalView(list, "2026-10-28");
    assert.deepEqual(v.renewed.map((r) => r.renewalNumber).sort(), [1, 2]);
    assert.deepEqual(v.negotiating.map((r) => r.storeName), ["Aerton"]); // venceu, mas em negociação: fora da taxa
    assert.deepEqual(v.notRenewed.map((r) => [r.storeName, r.reason, r.marked]), [["Amo", "sem verba", true]]);
    assert.equal(v.decided, 3);
    assert.equal(v.renewalRate, 67);
    assert.equal(v.renewedClients, 1);
});

test("financeiro: DRE caixa e competência, TCV distribuído, MRR/ticket e a receber", async () => {
    const f = await import("../src/services/financeRules");
    const entries = [
        { entryDate: "2026-10-05", amount: 1500, contractModel: "MRR", clientName: "Decor" },
        { entryDate: "2026-10-01", amount: 9000, contractModel: "TCV", clientName: "X", months: 3 },
        { entryDate: "0026-10-22", amount: 2000, contractModel: "MRR", clientName: "data errada" },
    ];
    const expenses = [
        { referenceMonth: "2026-10-01", dueDate: "2026-10-20", paidAt: "2026-10-20", plannedValue: 1000, actualValue: null, status: "pago" as const, costClass: "operacao" as const, category: "Folha", description: "a" },
        { referenceMonth: "2026-10-01", dueDate: "2026-10-30", paidAt: null, plannedValue: 500, actualValue: null, status: "pendente" as const, costClass: "crescimento" as const, category: "Tráfego", description: "b" },
        { referenceMonth: "2026-10-01", dueDate: "2026-10-15", paidAt: "2026-10-15", plannedValue: 2800, actualValue: 1400, status: "pago" as const, costClass: "crescimento" as const, category: "Prestação", description: "c" },
    ];
    const caixa = f.buildDre({ month: "2026-10", regime: "caixa", entries, expenses, taxRate: 0.06 });
    assert.equal(caixa.gross, 10500);
    assert.equal(caixa.taxes, 630);
    assert.equal(caixa.operational, 1000);
    assert.equal(caixa.growth, 1400); // realizado vale mais que o previsto; pendente fora do caixa
    assert.equal(caixa.profit, 10500 - 630 - 1000 - 1400);
    const comp = f.buildDre({ month: "2026-10", regime: "competencia", entries, expenses, taxRate: 0.06 });
    assert.equal(comp.gross, 1500 + 3000); // TCV 9000 ÷ 3
    assert.equal(comp.growth, 1900); // pendente conta na competência
    assert.equal(f.buildDre({ month: "2026-12", regime: "competencia", entries, expenses: [], taxRate: 0.06 }).gross, 3000);
    const contracts: Contract[] = [
        c({ id: 1, billing: "mensal", monthlyValue: 2000, startDate: "2026-10-22", endDate: "2027-04-22" }),
        c({ id: 2, billing: "mensal", monthlyValue: 1000, startDate: "2026-09-01", endDate: "2026-12-01" }),
        c({ id: 3, billing: "pre_pago", totalValue: 7500, months: 3, startDate: "2026-08-24", endDate: "2026-11-24" }),
    ];
    assert.deepEqual(f.mrrKpis(contracts, "2026-10-28"), { mrr: 3000, activeMensal: 2, ticket: 1500 });
    // Contrato 2 encerra em 01/12 sem pagar: em dezembro não conta mais (não conta com a renovação).
    assert.deepEqual(f.mrrKpis(contracts, "2026-12"), { mrr: 2000, activeMensal: 1, ticket: 2000 });
    // Exemplo do Pedro: entrou em 04/11 → paga 04/11, 04/12, 04/01; em fevereiro (fim em 04/02) não conta.
    const novo = [c({ id: 4, billing: "mensal", monthlyValue: 1800, startDate: "2026-11-04", endDate: "2027-02-04" })];
    assert.deepEqual(["2026-11", "2026-12", "2027-01", "2027-02"].map((m) => f.mrrKpis(novo, m).mrr), [1800, 1800, 1800, 0]);
    // Taxa de implantação no 1º mês: esse mês não conta parcela recorrente.
    const setup = [c({ id: 5, billing: "mensal", monthlyValue: 2590, setupFee: 4500, startDate: "2026-09-14", endDate: "2027-03-14" })];
    assert.deepEqual(["2026-09", "2026-10", "2027-02", "2027-03"].map((m) => f.mrrKpis(setup, m).mrr), [0, 2590, 2590, 0]);
    // Cancelado conta só até o cancelamento.
    const canc = [c({ id: 6, billing: "mensal", monthlyValue: 1000, startDate: "2026-09-01", endDate: "2026-12-01", status: "cancelado", cancelledAt: "2026-10-15", cancelReason: "x" })];
    assert.deepEqual(["2026-10", "2026-11"].map((m) => f.mrrKpis(canc, m).mrr), [1000, 0]);
    const r = f.receivables(contracts, "2026-10-28", [{ dueDate: "2026-11-10", amount: 300, status: "pendente" }, { dueDate: "2026-10-01", amount: 99, status: "vencido" }]);
    assert.deepEqual(r.months.map((m) => [m.month, m.scheduled, m.asaas]), [["2026-10", 0, 0], ["2026-11", 3000, 300], ["2026-12", 2000, 0]]);
    assert.equal(r.overdue, 99);
});

test("financeiro: custo total × variável, a receber do Asaas (em aberto × vencidos) e renovação do mês seguinte", async () => {
    const f = await import("../src/services/financeRules");
    const base = { referenceMonth: "2026-10-01", dueDate: "2026-10-20", paidAt: "2026-10-20", actualValue: null, costClass: "operacao" as const, category: "Folha", description: "x" };
    const costs = f.monthCosts([
        { ...base, plannedValue: 1000, status: "pago" as const, variable: false },
        { ...base, plannedValue: 300, status: "pago" as const, variable: true, category: "Transporte SP" },
        { ...base, plannedValue: 500, status: "pendente" as const, variable: true },
    ], "2026-10");
    assert.deepEqual(costs, { total: 1300, variable: 300, variableCategories: ["Transporte SP"] });
    const r = f.asaasReceivables([
        { dueDate: "2026-10-30", amount: 2300, status: "pendente", client: "A" },
        { dueDate: "2026-11-05", amount: 1500, status: "pendente", client: "B" },
        { dueDate: "2026-10-10", amount: 2300, status: "vencido", client: "C" },
        { dueDate: "2026-10-20", amount: 100, status: "pendente", client: "D" }, // pendente com data passada = vencido
        { dueDate: "2026-10-01", amount: 999, status: "recebido", client: "E" },
    ], "2026-10-28");
    assert.deepEqual(r.open.map((m) => [m.month, m.amount, m.count]), [["2026-10", 2300, 1], ["2026-11", 1500, 1], ["2026-12", 0, 0]]);
    assert.equal(r.overdue, 2400);
    const contracts: Contract[] = [
        c({ id: 1, storeName: "Gabilan", billing: "pre_pago", totalValue: 6650, months: 3, startDate: "2026-08-19", endDate: "2026-11-19" }),
        c({ id: 2, storeName: "Due", billing: "pre_pago", totalValue: 7500, months: 3, startDate: "2026-08-22", endDate: "2026-11-22" }),
        c({ id: 3, storeName: "Due", billing: "mensal", kind: "renovacao", previousContractId: 2, monthlyValue: 2000, startDate: "2026-11-22", endDate: "2027-05-22" }),
    ];
    const p = f.nextMonthRenewalProjection(contracts, "2026-10-28", 2286.47);
    assert.deepEqual([p.month, p.count, p.estimated, p.list.map((x) => x.storeName)], ["2026-11", 1, 2286.47, ["Gabilan"]]);
});

test("pagamentos e custos como no financeiro antigo: previsto/pago/aberto, operacional × saída do caixa, cadastros vigentes", async () => {
    const f = await import("../src/services/financeRules");
    const e = (o: Record<string, unknown>) => ({ referenceMonth: "2026-10-01", dueDate: "2026-10-20", paidAt: null, plannedValue: 0, actualValue: null, status: "pendente" as const, costClass: "operacao" as const, category: null, description: null, fundingSource: "Caixa operacional", ...o });
    const rows = [
        e({ plannedValue: 1000, actualValue: 900, status: "pago", paidAt: "2026-10-20" }),
        e({ plannedValue: 500 }),
        e({ plannedValue: 300, actualValue: 300, status: "pago", paidAt: "2026-10-02", dueDate: "2026-10-02", fundingSource: "Caixa" }),
        e({ plannedValue: 200, actualValue: 200, status: "pago", paidAt: "2026-11-03", dueDate: "2026-10-30", fundingSource: "Caixa" }), // Caixa pago entra pelo mês do pagamento
    ] as Parameters<typeof f.paymentsSummary>[0];
    assert.deepEqual(f.paymentsSummary(rows, "2026-10"), { count: 3, planned: 1700, paid: 1200, open: 500 });
    assert.deepEqual(f.costsSummary(rows, "2026-10"), { operational: 1400, cashOutflow: 300, cashPending: 0 });
    assert.equal(f.costsSummary(rows, "2026-11").cashOutflow, 200);
    const fc = { id: 1, status: "Ativo", startMonth: "2026-06-01", endMonth: "2026-09-01", dueDay: 31, monthlyValue: 10 };
    assert.equal(f.fixedCostActiveIn(fc, "2026-09"), true);
    assert.equal(f.fixedCostActiveIn(fc, "2026-10"), false);
    assert.equal(f.fixedCostActiveIn({ ...fc, status: "Inativo" }, "2026-07"), false);
    assert.equal(f.dueDateForMonth("2026-02", 31), "2026-02-28");
});

test("webhook do Asaas: excluída, restaurada e eventos que não são de cobrança", async () => {
    const { asaasWebhookAction } = await import("../src/services/contractsRules");
    assert.deepEqual(asaasWebhookAction({ event: "PAYMENT_DELETED", payment: { id: "pay_1" } }), { action: "save", deleted: true });
    assert.deepEqual(asaasWebhookAction({ event: "PAYMENT_RESTORED", payment: { id: "pay_1", deleted: true } }), { action: "save", deleted: false });
    assert.deepEqual(asaasWebhookAction({ event: "PAYMENT_RECEIVED", payment: { id: "pay_1" } }), { action: "save", deleted: false });
    assert.equal(asaasWebhookAction({ event: "SUBSCRIPTION_CREATED", subscription: {} }).action, "ignore");
    assert.equal(asaasWebhookAction({ event: "PAYMENT_UPDATED" }).action, "ignore");
});

test("sincronização: em aberto no painel e fora da listagem do Asaas = candidata a excluída", async () => {
    const { missingFromAsaas } = await import("../src/services/contractsRules");
    const local = [
        { asaas_payment_id: "a", status: "pendente", due_date: "2026-11-10" },
        { asaas_payment_id: "b", status: "vencido", due_date: "2026-10-20" },
        { asaas_payment_id: "c", status: "recebido", due_date: "2026-11-10" },
        { asaas_payment_id: "d", status: "pendente", due_date: "2025-01-01" },
    ];
    assert.deepEqual(missingFromAsaas(local, new Set(["a"]), { from: "2026-07-01", to: "2026-12-31" }).map((r) => r.asaas_payment_id), ["b"]);
});
