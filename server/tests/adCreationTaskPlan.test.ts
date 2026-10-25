import assert from "node:assert/strict";
import test from "node:test";
import axios from "axios";
import { buildAdCreationPlan } from "../src/services/adCreationTaskPlan";
import { addBusinessDaysKey, businessDueDate, parseManualDueDate, saoPauloEndOfBusinessDay } from "../src/utils/businessDueDate";
import { DeliveryTypeOptionResolver, findOptionIdByName, type OptionCacheStore } from "../src/services/clickupDeliveryTypeOptions";
import { ClickUpService } from "../src/services/clickupService";

const FIELD = "29cf8521-5f59-49e1-955e-a0d246e2022a";
const AD_OPTION = "19ec5e42-984d-421c-aebc-d75621d3af1a";
const spNoon = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 15, 0);
const keyOf = (timestamp: number) => new Date(timestamp - 3 * 3_600_000).toISOString().slice(0, 10);

test("datas: segunda 26/10 → imagem qui 29/10; anúncio e pai seg 02/11 (virada de mês)", () => {
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 26), imageOptionId: "img" });
    assert.equal(keyOf(plan.image.dueDate), "2026-10-29");
    assert.equal(keyOf(plan.ad.dueDate), "2026-11-02");
    assert.equal(keyOf(plan.parent.dueDate), "2026-11-02");
    assert.equal(plan.parent.dueSource, "regra-5-dias-uteis");
});

test("datas: sexta 23/10 → imagem qua 28/10; anúncio e pai sex 30/10 (virada de semana)", () => {
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 23), imageOptionId: "img" });
    assert.equal(keyOf(plan.image.dueDate), "2026-10-28");
    assert.equal(keyOf(plan.ad.dueDate), "2026-10-30");
    assert.equal(keyOf(plan.parent.dueDate), "2026-10-30");
});

test("datas: sábado 24/10 e domingo 25/10 contam a partir do próximo dia útil", () => {
    for (const day of [24, 25]) {
        const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, day), imageOptionId: null });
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
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 26), manualDueDate: manual, imageOptionId: "img" });
    assert.equal(plan.parent.dueDate, manual);
    assert.equal(plan.parent.dueSource, "manual");
    assert.equal(keyOf(plan.ad.dueDate), "2026-11-02"); // subtarefas seguem a regra
    assert.equal(parseManualDueDate(""), null);
    assert.equal(parseManualDueDate(undefined), null);
    assert.equal(parseManualDueDate("1790000000000"), 1790000000000);
});

test("tipos nas 3 tarefas: pai e anúncio = Criação de anúncio; imagem = Gerar imagem", () => {
    const plan = buildAdCreationPlan({ createdAt: spNoon(2026, 10, 26), imageOptionId: "opt-gerar-imagem" });
    assert.equal(plan.parent.deliveryType, "adCreation");
    assert.equal(plan.ad.deliveryType, "adCreation");
    assert.equal(plan.image.deliveryOptionId, "opt-gerar-imagem");
});

const FIELDS = [
    { id: "outro", type_config: { options: [{ id: "x", name: "Gerar imagem" }] } },
    { id: FIELD, type_config: { options: [{ id: AD_OPTION, name: "Criação de anúncio" }, { id: "opt-img", name: "Gerar Imagem" }] } },
];

function memoryCache(): OptionCacheStore & { values: Map<string, string> } {
    const values = new Map<string, string>();
    return { values, async get(key) { return values.get(key) ?? null; }, async set(key, value) { values.set(key, value); } };
}

test("resolve 'Gerar imagem' pelo nome no campo certo, com cache de 24 h (1 chamada)", async () => {
    let calls = 0;
    const cache = memoryCache();
    let now = Date.UTC(2026, 9, 24, 12);
    const resolver = new DeliveryTypeOptionResolver({ fetchListFields: async () => { calls += 1; return FIELDS; }, cache, env: {}, now: () => now, log: () => undefined });
    assert.equal(findOptionIdByName(FIELDS, FIELD, "gerar imagem"), "opt-img");
    assert.equal(await resolver.imageOptionId("l1"), "opt-img");
    assert.equal(await resolver.imageOptionId("l2"), "opt-img");
    assert.equal(calls, 1);
    // Outra instância (outro processo) usa o Redis, sem chamar a API.
    const other = new DeliveryTypeOptionResolver({ fetchListFields: async () => { calls += 1; return FIELDS; }, cache, env: {}, now: () => now });
    assert.equal(await other.imageOptionId("l3"), "opt-img");
    assert.equal(calls, 1);
    // Override por env não chama a API.
    const overridden = new DeliveryTypeOptionResolver({ fetchListFields: async () => { calls += 1; return []; }, cache: memoryCache(), env: { CLICKUP_DELIVERY_TYPE_OPTION_IMAGE: "env-opt" } });
    assert.equal(await overridden.imageOptionId("l"), "env-opt");
    assert.equal(calls, 1);
    now += 25 * 3_600_000; // memória expira; Redis (TTL real) também expiraria
    cache.values.clear();
    assert.equal(await resolver.imageOptionId("l1"), "opt-img");
    assert.equal(calls, 2);
});

test("opção inexistente: null (subtarefa sem o campo), aviso e cache do 'não encontrado'", async () => {
    let calls = 0;
    const logs: string[] = [];
    const resolver = new DeliveryTypeOptionResolver({ fetchListFields: async () => { calls += 1; return [{ id: FIELD, type_config: { options: [] } }]; }, cache: memoryCache(), env: {}, log: (m) => logs.push(m) });
    assert.equal(await resolver.imageOptionId("l"), null);
    assert.equal(await resolver.imageOptionId("l"), null);
    assert.equal(calls, 1);
    assert.ok(logs.some((line) => line.includes('Opção "Gerar imagem" não encontrada')));
    // Falha da API também devolve null sem quebrar a criação.
    const failing = new DeliveryTypeOptionResolver({ fetchListFields: async () => { throw Object.assign(new Error("x"), { response: { status: 429 } }); }, cache: memoryCache(), env: {}, log: () => undefined });
    assert.equal(await failing.imageOptionId("l"), null);
});

test("createTask com deliveryOptionId envia a opção; sem opção não envia o campo", async () => {
    process.env.CHAVE_CLICKUP = process.env.CHAVE_CLICKUP || "chave-falsa";
    const original = axios.post;
    const bodies: any[] = [];
    (axios as any).post = async (_url: string, body: any) => { bodies.push(body); return { data: { id: `t${bodies.length}` } }; };
    try {
        await ClickUpService.createTask("l", { name: "Criação de imagem" }, [], { deliveryOptionId: "opt-img" });
        await ClickUpService.createTask("l", { name: "Criação de imagem" }, [], { deliveryOptionId: null });
        assert.deepEqual(bodies[0].custom_fields, [{ id: FIELD, value: "opt-img" }]);
        assert.equal(bodies[1].custom_fields, undefined);
    } finally {
        (axios as any).post = original;
    }
});
