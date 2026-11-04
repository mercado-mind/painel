import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import axios from "axios";
import { ClickUpService } from "../src/services/clickupService";
import {
    DELIVERY_TYPE_DEFAULTS,
    deliveryTypeField,
    withDeliveryType,
    withoutDeliveryType,
} from "../src/config/clickupDeliveryType";

const FIELD = "29cf8521-5f59-49e1-955e-a0d246e2022a";
const OPTIONS = {
    adCreation: "19ec5e42-984d-421c-aebc-d75621d3af1a",
    marketResearch: "0efc20be-43be-4640-b855-13560086e7ce",
    robotFix: "d71bc76f-39b8-4b51-8b19-46a4f441910b",
    imageGeneration: "43462913-c5a7-4fd5-a5ab-15fd880ddf55",
} as const;

process.env.CHAVE_CLICKUP = process.env.CHAVE_CLICKUP || "chave-falsa-de-teste";

/** Substitui axios.post (nenhuma tarefa real é criada). */
function mockPost(responder: (url: string, body: any, call: number) => any) {
    const original = axios.post;
    const calls: Array<{ url: string; body: any }> = [];
    (axios as any).post = async (url: string, body: any) => {
        calls.push({ url, body });
        return responder(url, body, calls.length);
    };
    return { calls, restore: () => { (axios as any).post = original; } };
}

const fieldOf = (body: any) => (body.custom_fields || []).find((item: any) => item.id === FIELD);

test("ids do campo e das opções ficam no módulo de configuração, com override por env", () => {
    assert.equal(DELIVERY_TYPE_DEFAULTS.fieldId, FIELD);
    assert.deepEqual(DELIVERY_TYPE_DEFAULTS.options, OPTIONS);
    assert.deepEqual(deliveryTypeField("robotFix", {}), { id: FIELD, value: OPTIONS.robotFix });
    assert.deepEqual(deliveryTypeField("imageGeneration", { CLICKUP_DELIVERY_TYPE_OPTION_IMAGE: "img-env" }), { id: FIELD, value: "img-env" });
    assert.deepEqual(deliveryTypeField("adCreation", { CLICKUP_DELIVERY_TYPE_FIELD_ID: "f2", CLICKUP_DELIVERY_TYPE_OPTION_AD_CREATION: "o2" }), { id: "f2", value: "o2" });
    // Mantém os outros campos e não duplica o "Tipo de entrega".
    const payload = withDeliveryType({ name: "x", custom_fields: [{ id: "outro", value: 1 }, { id: FIELD, value: "velho" }] }, "marketResearch", {});
    assert.deepEqual(payload.custom_fields, [{ id: "outro", value: 1 }, { id: FIELD, value: OPTIONS.marketResearch }]);
    assert.deepEqual(withoutDeliveryType(payload, {}).custom_fields, [{ id: "outro", value: 1 }]);
    assert.equal("custom_fields" in withoutDeliveryType({ name: "y", custom_fields: [{ id: FIELD, value: "a" }] }, {}), false);
});

for (const kind of ["adCreation", "marketResearch", "robotFix", "imageGeneration"] as const) {
    test(`createTask envia o "Tipo de entrega" de ${kind} no próprio POST (1 chamada)`, async () => {
        const mock = mockPost(() => ({ data: { id: "t-1" } }));
        try {
            const result = await ClickUpService.createTask("lista-1", { name: "Tarefa", custom_fields: [{ id: "outro", value: 2 }] }, [], { deliveryType: kind });
            assert.equal(result.task.id, "t-1");
            assert.equal(mock.calls.length, 1);
            assert.ok(mock.calls[0].url.endsWith("/list/lista-1/task"));
            assert.deepEqual(fieldOf(mock.calls[0].body), { id: FIELD, value: OPTIONS[kind] });
            assert.ok(mock.calls[0].body.custom_fields.some((item: any) => item.id === "outro"));
        } finally {
            mock.restore();
        }
    });
}

test("lista sem o campo: o ClickUp recusa, a tarefa é recriada sem o campo e não falha", async () => {
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: any[]) => { warnings.push(args.join(" ")); };
    const mock = mockPost((_url, body, call) => {
        if (call === 1) throw Object.assign(new Error("400"), { response: { status: 400, data: { err: "Custom field not found", ECODE: "FIELD_033" } } });
        return { data: { id: "t-2" } };
    });
    try {
        const result = await ClickUpService.createTask("lista-fora", { name: "Fora do espaço", custom_fields: [{ id: "outro", value: 3 }] }, [], { deliveryType: "robotFix" });
        assert.equal(result.task.id, "t-2");
        assert.equal(mock.calls.length, 2);
        assert.ok(fieldOf(mock.calls[0].body));
        assert.equal(fieldOf(mock.calls[1].body), undefined);
        assert.deepEqual(mock.calls[1].body.custom_fields, [{ id: "outro", value: 3 }]);
        assert.equal(warnings.length, 1);
        assert.match(warnings[0], /Tipo de entrega" recusado na lista lista-fora \(HTTP 400\)/);
        assert.equal(warnings[0].includes("Fora do espaço"), false); // sem payload no log
    } finally {
        mock.restore();
        console.warn = originalWarn;
    }
});

test("erros que não são de validação (ex.: 500/401) não recriam a tarefa", async () => {
    const mock = mockPost(() => { throw Object.assign(new Error("500"), { response: { status: 500, data: {} } }); });
    const originalError = console.error;
    console.error = () => undefined;
    try {
        await assert.rejects(ClickUpService.createTask("l", { name: "x" }, [], { deliveryType: "adCreation" }));
        assert.equal(mock.calls.length, 1);
    } finally {
        mock.restore();
        console.error = originalError;
    }
});

test("sem deliveryType o payload segue igual (onboarding e outros fluxos intocados)", async () => {
    const mock = mockPost(() => ({ data: { id: "t-3" } }));
    try {
        await ClickUpService.createTask("l", { name: "Demanda geral" }, []);
        assert.deepEqual(mock.calls[0].body, { name: "Demanda geral" });
    } finally {
        mock.restore();
    }
});

test("os 3 fluxos passam o tipo certo e os demais não passam", () => {
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    const ad = controller.slice(controller.indexOf("async createTask(req"), controller.indexOf("async createGeneralTask"));
    const general = controller.slice(controller.indexOf("async createGeneralTask"), controller.indexOf("async createMarketResearchTask"));
    const research = controller.slice(controller.indexOf("async createMarketResearchTask"));
    // Pai e subtarefa de anúncio = Criação de anúncio; imagem = "Gerar imagem".
    assert.equal((ad.match(/\{ deliveryType: "adCreation" \}/g) || []).length, 2); // pai e subtarefa de anúncio
    assert.equal((ad.match(/\{ deliveryType: "imageGeneration" \}/g) || []).length, 1); // subtarefa de imagem
    const image = ad.slice(ad.indexOf('name: "Criação de imagem"'), ad.indexOf('name: "Criação de anúncio"'));
    assert.ok(image.includes("due_date: due3Days") && image.includes('{ deliveryType: "imageGeneration" }'));
    const adSub = ad.slice(ad.indexOf('name: "Criação de anúncio"'));
    assert.ok(adSub.includes("due_date: due5Days") && adSub.includes('{ deliveryType: "adCreation" }'));
    assert.equal(general.includes("deliveryType"), false);
    assert.ok(research.includes('{ deliveryType: "marketResearch" }'));
    const robot = readFileSync(new URL("../src/services/mlRobotService.ts", import.meta.url), "utf8");
    const audit = readFileSync(new URL("../src/services/mlAuditClickUpTaskService.ts", import.meta.url), "utf8");
    for (const source of [robot, audit]) {
        // Tarefa pai e subtarefa do robô: tipo de entrega do grupo (Correção Robô - …).
        const parent = source.slice(source.indexOf("name: `[ROBÔ]"), source.indexOf("name: `[ROBÔ]") + 400);
        assert.ok(parent.includes("{ deliveryOptionId: robotDeliveryOptionId("));
        const child = source.slice(source.indexOf("name: `MLB: ${"), source.indexOf("name: `MLB: ${") + 400);
        assert.ok(child.includes("{ deliveryOptionId: robotDeliveryOptionId("));
    }
    const onboarding = readFileSync(new URL("../src/services/clientOnboardingClickupService.ts", import.meta.url), "utf8");
    const support = readFileSync(new URL("../src/controllers/supportController.ts", import.meta.url), "utf8");
    assert.equal(onboarding.includes("deliveryType") || support.includes("deliveryType"), false);
});

test("robô: cada grupo usa o seu tipo de entrega; grupo sem tipo cai em Correção do robô", async () => {
    const { robotDeliveryOptionId, ROBOT_DELIVERY_OPTIONS } = await import("../src/config/clickupDeliveryType");
    assert.equal(Object.keys(ROBOT_DELIVERY_OPTIONS).length, 13);
    assert.equal(robotDeliveryOptionId("FULL_INVENTORY_LOW_HEALTH", {}), "e502b111-36f3-466c-9aa9-821e2fdd8007");
    assert.equal(robotDeliveryOptionId("QUALITY_UP_TECHNICAL_SPECIFICATIONS_MAIN", {}), "cd394a50-2bde-4c91-b30c-059cb981e544"); // robô usa QUALITY_
    assert.equal(robotDeliveryOptionId("UP_TECHNICAL_SPECIFICATIONS_MAIN", {}), "cd394a50-2bde-4c91-b30c-059cb981e544"); // auditoria
    assert.equal(robotDeliveryOptionId("PRICE_PANEL_VS_ML", {}), robotDeliveryOptionId("PRICE_DIVERGENCE", {}));
    assert.equal(robotDeliveryOptionId("ALGO_NOVO", {}), OPTIONS.robotFix);
    for (const v of Object.values(ROBOT_DELIVERY_OPTIONS)) assert.match(v.name, /^Correção Robô - /);
});
