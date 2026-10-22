import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
    businessDaysBetween,
    businessDaysInRange,
    compareBySeverity,
    countDueDateChanges,
    isPostponedTooOften,
    daysWithoutDelivery,
    flowStage,
    isClientWithoutDelivery,
    isCompletedTask,
    isOpenTask,
    isRobotTaskName,
    listKind,
    saoPauloDateKey,
    taskSignals,
    type RoutineTaskInput,
} from "../src/services/operationalRoutineRules";

// Quinta-feira, 22/10/2026, 18:50 em São Paulo (UTC-3) = 21:50 UTC.
const NOW = Date.UTC(2026, 9, 22, 21, 50);
// Meio-dia (SP) de um dia de outubro/2026.
const spNoon = (day: number, month = 10) => Date.UTC(2026, month - 1, day, 15, 0);

const base = (overrides: Partial<RoutineTaskInput>): RoutineTaskInput => ({
    task_id: "t1",
    name: "Tarefa",
    status: "demanda stand by",
    status_type: "open",
    date_created: spNoon(20),
    date_done: null,
    due_date: null,
    clickup_updated_at: spNoon(22),
    assignee_ids: ["1"],
    ...overrides,
});
const keys = (task: RoutineTaskInput) => taskSignals(task, NOW).map((signal) => signal.key);

test("datas usam o fuso de São Paulo, não UTC", () => {
    // 23:30 de 22/10 em SP já é 23/10 em UTC.
    assert.equal(saoPauloDateKey(Date.UTC(2026, 9, 23, 2, 30)), "2026-10-22");
    assert.equal(saoPauloDateKey(Date.UTC(2026, 9, 23, 3, 0)), "2026-10-23");
});

test("aberta = status diferente de 'concluido', inclusive status do tipo done", () => {
    for (const status of ["criação de anúncio", "precificação (apos subir)", "promoção", "publicidade", "solicitações"]) {
        const task = { status, status_type: "done", date_done: spNoon(21) };
        assert.equal(isOpenTask(task), true, status);
        assert.equal(isCompletedTask(task), false, status);
    }
    assert.equal(isOpenTask({ status: "concluido" }), false);
    assert.equal(isOpenTask({ status: "Concluído" }), false);
    assert.equal(isCompletedTask({ status: "concluido", date_done: spNoon(21) }), true);
    assert.equal(isCompletedTask({ status: "concluido", date_done: null }), false);
});

test("tarefa em status done (não concluido) nunca conta como concluída hoje", () => {
    const task = base({ status: "publicidade", status_type: "done", date_done: spNoon(22), due_date: spNoon(20) });
    const signals = keys(task);
    assert.ok(!signals.includes("completedToday"));
    assert.ok(signals.includes("overdue"));
});

test("prazo: atrasada, vence hoje, vence amanhã (data literal, mesmo no fim de semana)", () => {
    const overdue = taskSignals(base({ due_date: spNoon(20) }), NOW);
    assert.equal(overdue[0].key, "overdue");
    assert.equal(overdue[0].label, "Atrasada 2 dias");
    assert.equal(taskSignals(base({ due_date: spNoon(21) }), NOW)[0].label, "Atrasada 1 dia");
    assert.ok(keys(base({ due_date: spNoon(22) })).includes("dueToday"));
    // Vencimento às 23h de hoje em SP (02h UTC do dia seguinte) continua "hoje".
    assert.ok(keys(base({ due_date: Date.UTC(2026, 9, 23, 2, 0) })).includes("dueToday"));
    assert.ok(keys(base({ due_date: spNoon(23) })).includes("dueTomorrow"));
    assert.deepEqual(keys(base({ due_date: spNoon(26) })), []);
    // Numa sexta, "amanhã" é sábado (data literal), não a segunda.
    const friday = Date.UTC(2026, 9, 23, 18, 0);
    assert.ok(taskSignals(base({ due_date: spNoon(24) }), friday).some((signal) => signal.key === "dueTomorrow"));
    assert.ok(!taskSignals(base({ due_date: spNoon(26) }), friday).some((signal) => signal.key === "dueTomorrow"));
});

test("sem data e sem responsável", () => {
    assert.ok(keys(base({ due_date: null })).includes("noDueDate"));
    assert.ok(!keys(base({ due_date: spNoon(25) })).includes("noDueDate"));
    assert.ok(keys(base({ assignee_ids: [], task_data: { assignees: [] } })).includes("unassigned"));
    assert.ok(!keys(base({ assignee_ids: [] , task_data: { assignees: [{ id: 9 }] } })).includes("unassigned"));
    // Concluída não gera sinais de aberta.
    assert.deepEqual(keys(base({ status: "concluido", status_type: "closed", date_done: spNoon(10), assignee_ids: [] })), []);
});

test("dias úteis: segunda a sexta, intervalo (de, até]", () => {
    assert.equal(businessDaysBetween("2026-10-20", "2026-10-22"), 2); // ter -> qui
    assert.equal(businessDaysBetween("2026-10-16", "2026-10-19"), 1); // sex -> seg
    assert.equal(businessDaysBetween("2026-10-16", "2026-10-20"), 2); // sex -> ter
    assert.equal(businessDaysBetween("2026-10-17", "2026-10-18"), 0); // sáb -> dom
    assert.equal(businessDaysInRange("2026-10-01", "2026-10-22"), 16);
    assert.equal(businessDaysInRange("2026-10-24", "2026-10-25"), 0);
});

test("paradas: iniciado/em processo sem atualização há 2 dias úteis ou mais", () => {
    const stalled = taskSignals(base({ status: "iniciado", status_type: "custom", clickup_updated_at: spNoon(20) }), NOW);
    assert.ok(stalled.some((signal) => signal.key === "stalled" && signal.label === "Parada há 2 dias úteis"));
    assert.ok(keys(base({ status: "em processo", status_type: "custom", clickup_updated_at: spNoon(19) })).includes("stalled"));
    assert.ok(!keys(base({ status: "em processo", status_type: "custom", clickup_updated_at: spNoon(21) })).includes("stalled"));
    // Sexta -> segunda = 1 dia útil: ainda não está parada.
    const monday = Date.UTC(2026, 9, 26, 18, 0);
    assert.ok(!taskSignals(base({ status: "iniciado", clickup_updated_at: spNoon(23) }), monday).some((signal) => signal.key === "stalled"));
    // Outros status não viram "parada".
    assert.ok(!keys(base({ status: "em andamento", status_type: "custom", clickup_updated_at: spNoon(1) })).includes("stalled"));
});

test("revisão esperando: status revisão há 1 dia ou mais (proxy clickup_updated_at)", () => {
    assert.ok(keys(base({ status: "revisão", status_type: "custom", clickup_updated_at: spNoon(21) })).includes("reviewWaiting"));
    assert.ok(!keys(base({ status: "revisão", status_type: "custom", clickup_updated_at: spNoon(22) })).includes("reviewWaiting"));
});

test("stand by do robô: [ROBÔ] em demanda stand by criada há 3 dias ou mais", () => {
    assert.equal(isRobotTaskName("[ROBÔ] Ajustar preço"), true);
    assert.equal(isRobotTaskName("[robo] ajuste"), true);
    assert.equal(isRobotTaskName("Ajuste [ROBÔ]"), false);
    assert.ok(keys(base({ name: "[ROBÔ] Ajuste", date_created: spNoon(19) })).includes("robotStandBy"));
    assert.ok(!keys(base({ name: "[ROBÔ] Ajuste", date_created: spNoon(20) })).includes("robotStandBy"));
    assert.ok(!keys(base({ name: "Ajuste manual", date_created: spNoon(1) })).includes("robotStandBy"));
    assert.ok(!keys(base({ name: "[ROBÔ] Ajuste", status: "iniciado", date_created: spNoon(1) })).includes("robotStandBy"));
});

test("concluídas hoje: status concluido com date_done hoje (fuso SP)", () => {
    assert.deepEqual(keys(base({ status: "concluido", status_type: "closed", date_done: spNoon(22) })), ["completedToday"]);
    assert.deepEqual(keys(base({ status: "concluido", status_type: "closed", date_done: Date.UTC(2026, 9, 22, 2, 0) })), []); // 21/10 23h SP
});

test("clientes sem entrega: última conclusão há 3 dias ou mais, ou nunca", () => {
    assert.equal(daysWithoutDelivery(spNoon(19), NOW), 3);
    assert.equal(isClientWithoutDelivery(spNoon(19), NOW), true);
    assert.equal(isClientWithoutDelivery(spNoon(20), NOW), false);
    assert.equal(isClientWithoutDelivery(null, NOW), true);
    assert.equal(daysWithoutDelivery(null, NOW), null);
});

test("ordenação por gravidade e caminho no fluxo", () => {
    const overdue = taskSignals(base({ due_date: spNoon(10) }), NOW);
    const overdueLess = taskSignals(base({ due_date: spNoon(20) }), NOW);
    const noDate = taskSignals(base({ due_date: null }), NOW);
    assert.ok(compareBySeverity(overdue, overdueLess) < 0);
    assert.ok(compareBySeverity(overdueLess, noDate) < 0);
    assert.equal(flowStage({ status: "demanda stand by" }), "stand_by");
    assert.equal(flowStage({ status: "em processo" }), "em_processo");
    assert.equal(flowStage({ status: "Revisão" }), "revisao");
    assert.equal(flowStage({ status: "concluido" }), "concluido");
    assert.equal(flowStage({ status: "publicidade" }), null);
    assert.equal(listKind("Demanda Anúncio"), "anuncio");
    assert.equal(listKind("Demandas Gerais"), "gerais");
});

test("rotina operacional é exclusiva de funcionários e usa o espelho local", () => {
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    const routes = readFileSync(new URL("../src/routes/clickupRoutes.ts", import.meta.url), "utf8");
    const service = readFileSync(new URL("../src/services/operationalControlService.ts", import.meta.url), "utf8");
    assert.ok(routes.includes('router.get("/operational-routine"'));
    const routine = controller.slice(controller.indexOf("async getOperationalRoutine"), controller.indexOf("async getOperationalClientAnalysis"));
    assert.ok(routine.includes('req.user?.role !== "funcionario"'));
    assert.ok(service.includes("return this.cached(scope, () => this.buildRoutine(filters, Date.now()))"));
    assert.ok(service.includes('.is("parent_id", null)'));
    assert.ok(service.includes("isCompletedTask(task)) && saoPauloDateKey") || service.includes("isCompletedTask(task) && saoPauloDateKey"));
});

test("adiada mais de 3 vezes: 3 alterações não sinaliza, 4 sinaliza", () => {
    assert.equal(isPostponedTooOften(3), false);
    assert.equal(isPostponedTooOften(4), true);
    assert.ok(!keys(base({ due_date: spNoon(28) })).includes("postponed"));
    assert.ok(!taskSignals(base({ due_date: spNoon(28) }), NOW, { dueDateChanges: 3 }).some((signal) => signal.key === "postponed"));
    const four = taskSignals(base({ due_date: spNoon(28) }), NOW, { dueDateChanges: 4 });
    assert.ok(four.some((signal) => signal.key === "postponed" && signal.label === "Adiada 4 vezes"));
    // Concluída não recebe o sinal, mesmo com muitas alterações.
    assert.ok(!taskSignals(base({ status: "concluido", date_done: spNoon(22) }), NOW, { dueDateChanges: 9 }).some((signal) => signal.key === "postponed"));
});

test("alterações de vencimento: eventos a até 10 s do anterior contam como uma só", () => {
    const t0 = Date.UTC(2026, 9, 20, 12, 0, 0);
    assert.equal(countDueDateChanges([]), 0);
    assert.equal(countDueDateChanges([t0]), 1);
    // Reenvio do webhook 1 s depois = mesma alteração.
    assert.equal(countDueDateChanges([t0, t0 + 1_000]), 1);
    // Exatamente 10 s ainda é duplicado; 10,001 s já é outra alteração.
    assert.equal(countDueDateChanges([t0, t0 + 10_000]), 1);
    assert.equal(countDueDateChanges([t0, t0 + 10_001]), 2);
    // Ordem e formato (ISO do banco) não importam.
    assert.equal(countDueDateChanges([new Date(t0 + 86_400_000).toISOString(), new Date(t0).toISOString(), new Date(t0 + 2_000).toISOString()]), 2);
    // 4 alterações reais com duplicatas no meio = 4.
    const day = 86_400_000;
    assert.equal(countDueDateChanges([t0, t0 + 500, t0 + day, t0 + 2 * day, t0 + 2 * day + 3_000, t0 + 3 * day]), 4);
});
