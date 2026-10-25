import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { taskSignals } from "../src/services/operationalRoutineRules";
import {
    countByItem,
    countsByItem,
    isRobotParent,
    rowMatches,
    searchRows,
    sortRowsBySeverity,
    visibleChildren,
    worstSignals,
    type QueueRow,
} from "../src/services/operationalQueueRows";

// Sábado 24/10/2026, 23h em São Paulo.
const NOW = Date.UTC(2026, 9, 25, 2, 0);
const spNoon = (day: number) => Date.UTC(2026, 9, day, 15, 0);

function item(id: string, name: string, overrides: Record<string, any> = {}) {
    const raw = { task_id: id, name, status: "demanda stand by", date_created: spNoon(14), clickup_updated_at: spNoon(24), assignee_ids: ["1"], due_date: null, ...overrides };
    return { taskId: id, name, counted: overrides.counted ?? true, completed: false, dueDate: raw.due_date, signals: taskSignals(raw as any, NOW) };
}

// Caso real: Kit Vela (pai vence 28/10; imagem 19/10 e anúncio 21/10 atrasadas).
const kitVela: QueueRow = {
    parent: item("17tqamevwb3", "Pcm Store - Criação de anúncio - Kit Vela Aromatica + Difusor Ambiente", { status: "criação de anúncio", due_date: spNoon(28) }),
    children: [
        item("17tqamevwbm", "Criação de imagem", { due_date: spNoon(19) }),
        item("17tqamevwbx", "Criação de anúncio", { due_date: spNoon(21) }),
    ],
};
const plain: QueueRow = { parent: item("p2", "Outra tarefa", { due_date: spNoon(30) }), children: [] };
const noDate: QueueRow = { parent: item("p3", "Sem data", {}), children: [] };

test("subtarefas visíveis: só abertas, de pai aberto e que não é do robô", () => {
    const subs = [{ status: "demanda stand by" }, { status: "concluido" }];
    assert.equal(visibleChildren({ name: "Cliente - Criação de anúncio", status: "iniciado" }, subs).length, 1);
    assert.equal(visibleChildren({ name: "[ROBÔ] Fotos com fundo", status: "demanda stand by" }, subs).length, 0);
    assert.equal(visibleChildren({ name: "Cliente - Criação de anúncio", status: "concluido" }, subs).length, 0); // pai entregue
    assert.equal(isRobotParent({ name: "[ROBO] sem acento" }), true);
});

test("contagem por ITEM: Kit Vela conta 2 em Atrasadas (imagem e anúncio)", () => {
    assert.equal(countByItem([kitVela], "overdue"), 2);
    assert.equal(countByItem([kitVela, plain], "all"), 4);
    const counts = countsByItem([kitVela, plain, noDate]);
    assert.equal(counts.overdue, 2);
    assert.equal(counts.noDueDate, 1);
    assert.equal(counts.attention, 2);
});

test("o pai aparece no filtro se ele ou uma subtarefa tiver o sinal", () => {
    assert.equal(rowMatches(kitVela, "overdue"), true); // o pai não está atrasado, as subtarefas sim
    assert.equal(rowMatches(plain, "overdue"), false);
    assert.equal(rowMatches(noDate, "noDueDate"), true);
});

test("ordenação pela gravidade do pior item (pai ou subtarefa)", () => {
    const sorted = sortRowsBySeverity([plain, noDate, kitVela]);
    assert.equal(sorted[0].parent.taskId, "17tqamevwb3");
    assert.equal(worstSignals(kitVela)[0].key, "overdue");
    assert.equal(worstSignals(kitVela)[0].label, "Atrasada 5 dias"); // imagem: 19/10 → 24/10
});

test("busca global por nome ou ID (inclusive de subtarefa), ignorando o filtro", () => {
    const rows = [plain, kitVela, noDate];
    assert.deepEqual(searchRows(rows, "kit vela").map((result) => result.row.parent.taskId), ["17tqamevwb3"]);
    assert.deepEqual(searchRows(rows, "17TQAMEVWB3")[0].matchedChildIds, []);
    const byChild = searchRows(rows, "17tqamevwbx");
    assert.equal(byChild[0].row.parent.taskId, "17tqamevwb3");
    assert.deepEqual(byChild[0].matchedChildIds, ["17tqamevwbx"]); // expande no item achado
    assert.equal(searchRows(rows, "   ").length, 0);
});

test("filtro de responsável: item de contexto não conta", () => {
    const row: QueueRow = { parent: { ...kitVela.parent, counted: false }, children: kitVela.children };
    assert.equal(countByItem([row], "all"), 2);
    const onlyContext: QueueRow = { parent: { ...plain.parent, counted: false }, children: [] };
    assert.equal(rowMatches(onlyContext, "all"), false);
});

test("rotina: subtarefas lidas só dos pais não-robô; entregas e clientes contam só o pai", () => {
    const service = readFileSync(new URL("../src/services/operationalControlService.ts", import.meta.url), "utf8");
    assert.ok(service.includes("openParents.filter((task) => !isRobotParent(task))"));
    assert.ok(service.includes('.in("parent_id", chunk)'));
    assert.ok(service.includes("const itemCounts = countsByItem(rows);"));
    // "Clientes sem entrega" e cards de entregas continuam em tarefas-pai.
    assert.ok(service.includes("for (const task of completedRows)"));
    const readTasksInLists = service.slice(service.indexOf("private static async readTasksInLists"), service.indexOf("private static async firstDueDateEventAt"));
    assert.ok(readTasksInLists.includes('query = query.is("parent_id", null)'));
});
