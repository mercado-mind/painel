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
    assert.equal(s.mrr, 2000); // só mensais; pré-pago não vira MRR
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
    assert.deepEqual(v.notRenewed.map((r) => [r.storeName, r.ended]), [["Mari Rosene", true], ["Gabilan", false]]);
    assert.equal(v.renewalRate, 50); // 1 renovado ÷ (1 + 1 terminado sem renovação)
    assert.equal(documentStatus([{ name: "a", email: null, signed: true, rejected: false, viewed: true }, { name: "b", email: null, signed: false, rejected: false, viewed: false }]), "aguardando");
    assert.equal(documentStatus([{ name: "a", email: null, signed: true, rejected: false, viewed: true }]), "assinado");
});
