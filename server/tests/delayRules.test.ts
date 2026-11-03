import test from "node:test";
import assert from "node:assert/strict";
import {
    dayToMs, dueChangeFromPayload, endOfDaySp, evaluateTask, groupBand, needsReview, officialDueOf, spDay, summarizeDelays,
    type StoredChange, type TaskForDelay,
} from "../src/services/delayRules";

const sp = (iso: string) => Date.parse(`${iso}-03:00`); // horário de São Paulo
const D5 = sp("2026-11-05T09:00:00"), D10 = sp("2026-11-10T09:00:00");

test("fim do dia do vencimento é 23:59:59 em São Paulo", () => {
    assert.equal(endOfDaySp(D5), sp("2026-11-06T00:00:00"));
    assert.equal(spDay(sp("2026-11-05T23:59:00")), "2026-11-05");
    assert.equal(dayToMs("2026-11-10") !== null && spDay(dayToMs("2026-11-10")!), "2026-11-10");
    assert.equal(dayToMs("2026-02-31"), null);
});

test("no prazo até o fim do dia; depois, atrasada (entregue ou aberta); aberta antes de vencer fica a vencer", () => {
    assert.equal(evaluateTask(D5, sp("2026-11-05T23:00:00"), D10), "no_prazo");
    assert.equal(evaluateTask(D5, sp("2026-11-06T00:30:00"), D10), "atrasada_entregue");
    assert.equal(evaluateTask(D5, null, sp("2026-11-06T08:00:00")), "atrasada_aberta");
    assert.equal(evaluateTask(D5, null, sp("2026-11-05T20:00:00")), "a_vencer");
});

test("lê a mudança de vencimento do webhook", () => {
    const c = dueChangeFromPayload({ history_items: [{ field: "due_date", before: String(D5), after: String(D10), date: String(sp("2026-11-07T10:00:00")), user: { id: 7, username: "Vitor" } }] }, 0);
    assert.deepEqual(c, { previousDue: D5, newDue: D10, changedAt: sp("2026-11-07T10:00:00"), changedById: "7", changedByName: "Vitor" });
    assert.equal(dueChangeFromPayload({ history_items: [{ field: "status" }] }, 0), null);
});

test("só vai para aprovação o adiamento feito depois de vencer (ou a retirada do vencimento)", () => {
    const after = sp("2026-11-06T10:00:00"), before = sp("2026-11-05T15:00:00");
    assert.equal(needsReview({ previousDue: D5, newDue: D10, changedAt: after }), true);
    assert.equal(needsReview({ previousDue: D5, newDue: null, changedAt: after }), true);
    assert.equal(needsReview({ previousDue: D5, newDue: D10, changedAt: before }), false); // adiou antes de vencer
    assert.equal(needsReview({ previousDue: D10, newDue: D5, changedAt: sp("2026-11-12T10:00:00") }), false); // antecipou
    assert.equal(needsReview({ previousDue: null, newDue: D10, changedAt: after }), false); // primeiro vencimento
});

const ch = (p: Partial<StoredChange>): StoredChange => ({ previousDue: D5, newDue: D10, changedAt: sp("2026-11-06T10:00:00"), needsReview: true, status: "pendente", officialDue: null, ...p });

test("data oficial: pendente e contabilizar mantêm a data anterior; não contabilizar usa a nova data do admin", () => {
    assert.deepEqual(officialDueOf(D10, []), { due: D10, contested: false, forgiven: false });
    assert.deepEqual(officialDueOf(D10, [ch({ needsReview: false, status: "livre" })]), { due: D10, contested: false, forgiven: false });
    assert.deepEqual(officialDueOf(D10, [ch({})]), { due: D5, contested: true, forgiven: false });
    assert.deepEqual(officialDueOf(D10, [ch({ status: "contabilizar" })]), { due: D5, contested: true, forgiven: false });
    const novo = sp("2026-11-12T12:00:00");
    assert.deepEqual(officialDueOf(D10, [ch({ status: "nao_contabilizar", officialDue: novo })]), { due: novo, contested: false, forgiven: true });
});

test("ciclo: perdoado, venceu de novo e adiou de novo → volta a valer a data oficial perdoada", () => {
    const novo = sp("2026-11-12T12:00:00");
    const changes = [
        ch({ status: "nao_contabilizar", officialDue: novo }),
        ch({ previousDue: D10, newDue: sp("2026-11-20T09:00:00"), changedAt: sp("2026-11-14T10:00:00") }),
    ];
    assert.deepEqual(officialDueOf(sp("2026-11-20T09:00:00"), changes), { due: novo, contested: true, forgiven: false });
    // enquanto está contestada, mexer de novo no ClickUp não tira o atraso
    const more = [...changes, ch({ needsReview: false, status: "livre", previousDue: sp("2026-11-20T09:00:00"), newDue: sp("2026-11-25T09:00:00"), changedAt: sp("2026-11-15T10:00:00") })];
    assert.equal(officialDueOf(sp("2026-11-25T09:00:00"), more).due, novo);
});

const task = (id: string, assigneeIds: string[], evaluation: TaskForDelay["evaluation"], status = "em andamento"): TaskForDelay =>
    ({ id, name: id, listName: null, status, url: null, assigneeIds, officialDue: D5, contested: false, forgiven: false, evaluation });

test("grupo conta cada tarefa uma vez; individual conta para cada responsável; faixa do grupo define o bônus", () => {
    const team = [{ id: "a", name: "A", email: null }, { id: "b", name: "B", email: null }];
    const tasks = [
        ...Array.from({ length: 9 }, (_, i) => task(`ok${i}`, ["a"], "no_prazo")),
        task("late-ab", ["a", "b"], "atrasada_aberta", "demanda stand by"),
        ...Array.from({ length: 4 }, (_, i) => task(`b${i}`, ["b"], "no_prazo")),
        task("fora", ["z"], "atrasada_aberta"), // ninguém do time: fora
        task("futura", ["a"], "a_vencer"),
    ];
    const r = summarizeDelays(tasks, team);
    assert.equal(r.group.total, 14);
    assert.equal(r.group.late, 1);
    assert.equal(r.group.pct, 7.1);
    assert.equal(r.group.upcoming, 1);
    assert.equal(r.group.band.value, 200);
    const [a, b] = r.people;
    assert.equal(a.pct, 10); // 1 de 10: bate (até 10%)
    assert.equal(a.bonus, 200);
    assert.equal(b.pct, 20); // 1 de 5: não bate
    assert.equal(b.bonus, 0);
    assert.equal(b.standBy, 1);
    assert.equal(r.bonusTotal, 200);
});

test("faixas do grupo: até 10% R$ 200, de 10% a 15% R$ 150, acima de 15% sem bônus", () => {
    assert.equal(groupBand(10).value, 200);
    assert.equal(groupBand(10.1).value, 150);
    assert.equal(groupBand(15).value, 150);
    assert.equal(groupBand(15.1).value, 0);
    assert.equal(groupBand(null).value, 0);
});
