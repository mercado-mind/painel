import assert from "node:assert/strict";
import test from "node:test";
import axios from "axios";
import { readFileSync } from "node:fs";
import { addBusinessDaysSaoPaulo } from "../src/utils/businessDueDate";
import { ClickUpService } from "../src/services/clickupService";

const FIELD = "29cf8521-5f59-49e1-955e-a0d246e2022a";
const AD_OPTION = "19ec5e42-984d-421c-aebc-d75621d3af1a";
const IMAGE_OPTION = "43462913-c5a7-4fd5-a5ab-15fd880ddf55";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Data (AAAA-MM-DD) em São Paulo (UTC-3). */
const spKey = (timestamp: number) => new Date(timestamp - 3 * HOUR).toISOString().slice(0, 10);
const spAt = (y: number, m: number, d: number, hour: number) => Date.UTC(y, m - 1, d, hour + 3, 0);

test("quinta 22h BRT (sexta 01h UTC) conta como quinta: +3 = terça, +5 = quinta", () => {
    const thursdayNight = spAt(2026, 10, 22, 22);
    assert.equal(new Date(thursdayNight).getUTCDay(), 5); // no relógio UTC já é sexta
    assert.equal(spKey(addBusinessDaysSaoPaulo(thursdayNight, 3)), "2026-10-27");
    assert.equal(spKey(addBusinessDaysSaoPaulo(thursdayNight, 5)), "2026-10-29");
    // A regra antiga (relógio UTC) daria quarta e sexta: um dia útil a mais.
});

test("regra mantida: +3 imagem e +5 anúncio/pai, pulando fim de semana, mesmo horário", () => {
    const monday = spAt(2026, 10, 26, 10);
    assert.equal(spKey(addBusinessDaysSaoPaulo(monday, 3)), "2026-10-29");
    assert.equal(spKey(addBusinessDaysSaoPaulo(monday, 5)), "2026-11-02"); // virada de mês
    const friday = spAt(2026, 10, 23, 10);
    assert.equal(spKey(addBusinessDaysSaoPaulo(friday, 3)), "2026-10-28");
    assert.equal(spKey(addBusinessDaysSaoPaulo(friday, 5)), "2026-10-30");
    const saturday = spAt(2026, 10, 24, 10);
    assert.equal(spKey(addBusinessDaysSaoPaulo(saturday, 3)), "2026-10-28");
    // Horário da criação preservado (só soma dias inteiros).
    assert.equal((addBusinessDaysSaoPaulo(monday, 5) - monday) % DAY, 0);
});

test("controller usa a regra no fuso de São Paulo (sem reimplementar outra)", () => {
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    assert.ok(controller.includes("return addBusinessDaysSaoPaulo(Date.now(), days);"));
    assert.ok(controller.includes("const due3Days = this.addBusinessDays(3);"));
    assert.ok(controller.includes("const due5Days = this.addBusinessDays(5);"));
});

test("criação de anúncio: pai e anúncio = Criação de anúncio; imagem = Gerar imagem; sem chamada extra", async () => {
    process.env.CHAVE_CLICKUP = process.env.CHAVE_CLICKUP || "chave-falsa";
    const original = axios.post;
    const originalGet = axios.get;
    const bodies: any[] = [];
    let gets = 0;
    (axios as any).post = async (_url: string, body: any) => { bodies.push(body); return { data: { id: `t${bodies.length}` } }; };
    (axios as any).get = async () => { gets += 1; return { data: {} }; };
    try {
        await ClickUpService.createTask("l", { name: "Pai" }, [], { deliveryType: "adCreation" });
        await ClickUpService.createTask("l", { name: "Criação de imagem", parent: "t1" }, [], { deliveryType: "imageGeneration" });
        await ClickUpService.createTask("l", { name: "Criação de anúncio", parent: "t1" }, [], { deliveryType: "adCreation" });
        assert.equal(gets, 0);
        assert.deepEqual(bodies.map((body) => body.custom_fields), [
            [{ id: FIELD, value: AD_OPTION }],
            [{ id: FIELD, value: IMAGE_OPTION }],
            [{ id: FIELD, value: AD_OPTION }],
        ]);
    } finally {
        (axios as any).post = original;
        (axios as any).get = originalGet;
    }
});
