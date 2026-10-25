import assert from "node:assert/strict";
import test from "node:test";
import axios from "axios";
import { buildAdCreationPlan } from "../src/services/adCreationTaskPlan";
import { addBusinessDaysKey, businessDueDate, parseManualDueDate, saoPauloEndOfBusinessDay } from "../src/utils/businessDueDate";
import { ClickUpService } from "../src/services/clickupService";

const FIELD = "29cf8521-5f59-49e1-955e-a0d246e2022a";
const AD_OPTION = "19ec5e42-984d-421c-aebc-d75621d3af1a";
const spNoon = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 15, 0);
const keyOf = (timestamp: number) => new Date(timestamp - 3 * 3_600_000).toISOString().slice(0, 10);

test("datas: segunda 26/10 → imagem qui 29/10; anúncio e pai seg 02/11 (virada de mês)", () => {
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 26) });
    assert.equal(keyOf(plan.image.dueDate), "2026-10-29");
    assert.equal(keyOf(plan.ad.dueDate), "2026-11-02");
    assert.equal(keyOf(plan.parent.dueDate), "2026-11-02");
    assert.equal(plan.parent.dueSource, "regra-5-dias-uteis");
});

test("datas: sexta 23/10 → imagem qua 28/10; anúncio e pai sex 30/10 (virada de semana)", () => {
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 23) });
    assert.equal(keyOf(plan.image.dueDate), "2026-10-28");
    assert.equal(keyOf(plan.ad.dueDate), "2026-10-30");
    assert.equal(keyOf(plan.parent.dueDate), "2026-10-30");
});

test("datas: sábado 24/10 e domingo 25/10 contam a partir do próximo dia útil", () => {
    for (const day of [24, 25]) {
        const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, day) });
        assert.equal(keyOf(plan.image.dueDate), "2026-10-28", `dia ${day}`);
        assert.equal(keyOf(plan.ad.dueDate), "2026-10-30", `dia ${day}`);
    }
});

test("datas usam o dia de São Paulo, não o do servidor (UTC)", () => {
    // Sexta 23/10 às 22h em SP = sábado 01h UTC: continua contando como sexta.
    const fridayNight = Date.UTC(2026, 9, 24, 1, 0);
    assert.equal(businessDueDate(fridayNight, 3).dateKey, "2026-10-28");
    // Virada de ano.
    assert.equal(addBusinessDaysKey("2026-12-30", 3), "2027-01-04");
    // Horário: 18h de São Paulo = 21h UTC.
    assert.equal(new Date(saoPauloEndOfBusinessDay("2026-11-02")).toISOString(), "2026-11-02T21:00:00.000Z");
});

test("data informada pelo usuário vale para a tarefa pai e não é sobrescrita", () => {
    const manual = parseManualDueDate("2026-11-20")!;
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 26), manualDueDate: manual });
    assert.equal(plan.parent.dueDate, manual);
    assert.equal(plan.parent.dueSource, "manual");
    assert.equal(keyOf(plan.ad.dueDate), "2026-11-02"); // subtarefas seguem a regra
    assert.equal(parseManualDueDate(""), null);
    assert.equal(parseManualDueDate(undefined), null);
    assert.equal(parseManualDueDate("1790000000000"), 1790000000000);
});

test("tipos nas 3 tarefas: pai e anúncio = Criação de anúncio; imagem = Gerar imagem", () => {
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 26) });
    assert.equal(plan.parent.deliveryType, "adCreation");
    assert.equal(plan.ad.deliveryType, "adCreation");
    assert.equal(plan.image.deliveryType, "imageGeneration");
});

test("criação de anúncio: as 3 tarefas saem com o tipo certo, sem chamada extra ao ClickUp", async () => {
    process.env.CHAVE_CLICKUP = process.env.CHAVE_CLICKUP || "chave-falsa";
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 26) });
    const original = axios.post;
    const originalGet = axios.get;
    const bodies: any[] = [];
    let gets = 0;
    (axios as any).post = async (_url: string, body: any) => { bodies.push(body); return { data: { id: `t${bodies.length}` } }; };
    (axios as any).get = async () => { gets += 1; return { data: {} }; };
    try {
        await ClickUpService.createTask("l", { name: "Pai", due_date: plan.parent.dueDate }, [], { deliveryType: plan.parent.deliveryType });
        await ClickUpService.createTask("l", { name: "Criação de imagem", parent: "t1", due_date: plan.image.dueDate }, [], { deliveryType: plan.image.deliveryType });
        await ClickUpService.createTask("l", { name: "Criação de anúncio", parent: "t1", due_date: plan.ad.dueDate }, [], { deliveryType: plan.ad.deliveryType });
        assert.equal(bodies.length, 3);
        assert.equal(gets, 0);
        assert.deepEqual(bodies.map((body) => body.custom_fields), [
            [{ id: FIELD, value: AD_OPTION }],
            [{ id: FIELD, value: "43462913-c5a7-4fd5-a5ab-15fd880ddf55" }],
            [{ id: FIELD, value: AD_OPTION }],
        ]);
        assert.deepEqual(bodies.map((body) => keyOf(body.due_date)), ["2026-11-02", "2026-10-29", "2026-11-02"]);
    } finally {
        (axios as any).post = original;
        (axios as any).get = originalGet;
    }
});
