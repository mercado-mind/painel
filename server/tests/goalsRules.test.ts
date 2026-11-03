import test from "node:test";
import assert from "node:assert/strict";
import { businessesEnteringStage, goalStatus, monthElapsed, parseGoalInput, renewalsOfMonth, spMonth } from "../src/services/goalsRules";

test("parseGoalInput: aceita formato brasileiro e vazio vira sem meta", () => {
    const r = parseGoalInput({ revenueGoal: "80.000,00", revenueSuperGoal: 100000, cplGoal: "30", leadsGoal: "338", meetingsGoal: "", noShowGoalPct: "20", adSpendGoal: "R$ 5.200,00", renewalGoalPct: "80%" });
    assert.deepEqual(r.goal, { revenueGoal: 80000, revenueSuperGoal: 100000, cplGoal: 30, leadsGoal: 338, meetingsGoal: null, noShowGoalPct: 20, adSpendGoal: 5200, renewalGoalPct: 80 });
});

test("parseGoalInput: super meta abaixo da meta, inteiro quebrado e % fora da faixa dão erro", () => {
    assert.ok(parseGoalInput({ revenueGoal: 80000, revenueSuperGoal: 70000 }).errors?.some((e) => e.includes("super meta")));
    assert.ok(parseGoalInput({ leadsGoal: "10,5" }).errors?.some((e) => e.includes("inteiro")));
    assert.ok(parseGoalInput({ noShowGoalPct: 120 }).errors?.length);
    assert.ok(parseGoalInput({ revenueSuperGoal: 100000 }).errors?.some((e) => e.includes("antes da super meta")));
    assert.ok(parseGoalInput({}).errors?.some((e) => e.includes("pelo menos uma")));
});

test("spMonth usa horário de São Paulo", () => {
    assert.equal(spMonth("2026-11-01T02:30:00Z"), "2026-10"); // 23h30 de 31/10 em SP
    assert.equal(spMonth("2026-11-01T03:00:00Z"), "2026-11");
});

test("reuniões: cada negócio conta uma vez no mês, pela data em que caiu na etapa", () => {
    const ev = [
        { business_id: "a", to_stage: "Reunião agendada", moved_at: "2026-11-03T15:00:00Z", observed_at: "2026-11-03T16:00:00Z" },
        { business_id: "a", to_stage: "Reuniao  agendada", moved_at: "2026-11-10T15:00:00Z", observed_at: "2026-11-10T16:00:00Z" },
        { business_id: "b", to_stage: "Reunião agendada", moved_at: null, observed_at: "2026-11-05T12:00:00Z" },
        { business_id: "c", to_stage: "Reunião agendada", moved_at: "2026-10-30T12:00:00Z", observed_at: "2026-11-01T12:00:00Z" },
        { business_id: "d", to_stage: "Proposta enviada", moved_at: "2026-11-04T12:00:00Z", observed_at: "2026-11-04T12:00:00Z" },
    ];
    assert.deepEqual(businessesEnteringStage(ev, "reunião agendada", "2026-11").sort(), ["a", "b"]);
    assert.deepEqual(businessesEnteringStage(ev, "No-show", "2026-11"), []);
});

test("renovação do mês: vencem no mês; renovado = tem contrato seguinte", () => {
    const base = { kind: "novo", setupFee: null, startDate: "2026-05-01", months: 6, totalValue: null } as any;
    const contracts = [
        { ...base, id: 1, storeName: "A", billing: "mensal", monthlyValue: 2000, endDate: "2026-11-10", status: "renovado" },
        { ...base, id: 2, storeName: "B", billing: "mensal", monthlyValue: 3000, endDate: "2026-11-20", status: "ativo" },
        { ...base, id: 3, storeName: "C", billing: "pre_pago", monthlyValue: null, totalValue: 6000, months: 6, endDate: "2026-11-25", status: "ativo" },
        { ...base, id: 4, storeName: "D", billing: "mensal", monthlyValue: 1000, endDate: "2026-12-05", status: "ativo" },
        { ...base, id: 5, storeName: "A", billing: "mensal", monthlyValue: 2300, startDate: "2026-11-11", endDate: "2027-05-10", status: "ativo", kind: "renovacao", previousContractId: 1 },
        { ...base, id: 6, storeName: "E", billing: "mensal", monthlyValue: 900, endDate: "2026-11-15", status: "cancelado" },
    ];
    const r = renewalsOfMonth(contracts, "2026-11");
    assert.equal(r.count, 3);
    assert.equal(r.renewedCount, 1);
    assert.equal(r.dueValue, 6000);
    assert.equal(r.renewedValue, 2000);
    assert.equal(r.openValue, 4000);
    assert.equal(r.rate, 33.3);
    assert.equal(r.list[0].renewedMonthlyValue, 2300);
});

test("goalStatus: ritmo do mês, máximo (custo/no-show) e verba", () => {
    const half = monthElapsed("2026-11", "2026-11-15");
    assert.equal(half, 0.5);
    assert.equal(goalStatus(40000, 80000, "up", half).status, "no_ritmo");
    assert.equal(goalStatus(20000, 80000, "up", half).status, "abaixo");
    assert.equal(goalStatus(85000, 80000, "up", half).status, "batida");
    assert.equal(goalStatus(35, 30, "down", half).status, "acima");
    assert.equal(goalStatus(28, 30, "down", half).status, "ok");
    assert.equal(goalStatus(6000, 5200, "budget", half).status, "acima");
    assert.equal(goalStatus(null, 30, "down", half).status, "sem_meta");
    assert.equal(monthElapsed("2026-10", "2026-11-15"), 1);
    assert.equal(monthElapsed("2026-12", "2026-11-15"), 0);
});
