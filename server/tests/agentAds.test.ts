import assert from "node:assert/strict";
import test from "node:test";
import {
    SnapshotIncompleteError,
    SnapshotTimeoutError,
    checkAgentKey,
    collectAdsSnapshot,
    isUuid,
    validateWindow,
} from "../src/services/agentAdsSnapshot";

const KEY = "k".repeat(40);
const NOW = new Date("2026-12-03T15:00:00Z"); // 12h em São Paulo

test("chave do agente: sem configurar, curta, errada ou ausente não passa", () => {
    assert.equal(checkAgentKey(KEY, undefined), "not_configured");
    assert.equal(checkAgentKey("curta", "curta"), "not_configured");
    assert.equal(checkAgentKey(undefined, KEY), "invalid");
    assert.equal(checkAgentKey("x".repeat(40), KEY), "invalid");
    assert.equal(checkAgentKey(KEY, KEY), "ok");
});

test("owner_id precisa ser UUID exato", () => {
    assert.equal(isUuid("f6c49f47-8654-4ca2-adda-5bb46606689a"), true);
    assert.equal(isUuid("Giovanna"), false);
    assert.equal(isUuid("todos"), false);
    assert.equal(isUuid(undefined), false);
});

test("janela: fechada até ontem (SP); hoje só com allow_partial; máximo 90 dias", () => {
    assert.deepEqual(validateWindow("2026-11-03", "2026-12-02", { now: NOW }), { ok: true, closed: true, days: 30 });
    assert.equal(validateWindow("2026-11-04", "2026-12-03", { now: NOW }).ok, false);
    assert.deepEqual(validateWindow("2026-11-04", "2026-12-03", { now: NOW, allowPartial: true }), { ok: true, closed: false, days: 30 });
    assert.equal(validateWindow("2026-01-01", "2026-12-02", { now: NOW }).ok, false);
    assert.equal(validateWindow("2026-12-05", "2026-12-02", { now: NOW }).ok, false);
    assert.equal(validateWindow("2026-02-30", "2026-03-01", { now: NOW }).ok, false);
    assert.equal(validateWindow("ontem", "hoje", { now: NOW }).ok, false);
});

const m = (clicks: number, cost: number, total_amount: number, units: number, prints = 1000) =>
    ({ clicks, cost, total_amount, units_quantity: units, prints, cpc: 0, ctr: 0, direct_amount: 0, indirect_amount: 0, roas: 0, cvr: 0 });
const camp = (id: string, name: string, metrics: any) => ({ id, name, status: "active", budget: 10, metrics }) as any;
const ad = (id: string, campaign_id: string, metrics: any, status = "ACTIVE") =>
    ({ id, ad_group_id: id, item_id: id, ad_group_external_id: id, campaign_id, title: `t-${id}`, status, thumbnail: "", permalink: "", metrics }) as any;
const noSleep = async () => {};

test("lista vazia com campanha gastando vira erro (não 'ok' vazio)", async () => {
    await assert.rejects(
        collectAdsSnapshot({ getCampaigns: async () => [camp("1", "A", m(10, 50, 500, 2))], getAds: async () => [], sleep: noSleep }),
        SnapshotIncompleteError,
    );
});

test("junta ativos + por campanha, prioriza o por campanha, calcula ROAS e CPC e expõe MLB", async () => {
    const campaigns = [camp("1", "Rentabilidade", m(30, 100, 1000, 5))];
    const active = [ad("MLB1", "1", m(10, 40, 400, 2))];
    const perCampaign = [ad("MLB1", "1", m(12, 40, 400, 2)), ad("MLB2", "1", m(18, 60, 600, 3), "PAUSED")];
    const out = await collectAdsSnapshot({
        getCampaigns: async () => campaigns,
        getAds: async (id?: string) => (id ? perCampaign : active),
        sleep: noSleep,
    });
    assert.equal(out.ads.length, 2);
    const first = out.ads.find(a => a.mlb_id === "MLB1")!;
    assert.equal(first.metrics.clicks, 12);
    assert.equal(first.metrics.roas, 10);
    assert.equal(first.metrics.cpc, 3.33);
    assert.equal(first.campaign_name, "Rentabilidade");
    assert.equal(out.totals.ads.cost, 100);
    assert.equal(out.complete, true);
});

test("soma dos anúncios que não fecha com a campanha gera aviso", async () => {
    const out = await collectAdsSnapshot({
        getCampaigns: async () => [camp("1", "A", m(30, 100, 1000, 5))],
        getAds: async () => [ad("MLB1", "1", m(40, 150, 1500, 7))],
        sleep: noSleep,
    });
    assert.ok(out.warnings.some(w => w.startsWith("Soma dos anúncios difere")));
});

test("campanha com gasto e sem anúncio na leitura por campanha marca incompleto", async () => {
    const out = await collectAdsSnapshot({
        getCampaigns: async () => [camp("1", "A", m(30, 100, 1000, 5)), camp("2", "B", m(30, 100, 1000, 5))],
        getAds: async (id?: string) => (id === "2" ? [] : [ad("MLB1", "1", m(30, 100, 1000, 5)), ad("MLB9", "2", m(30, 100, 1000, 5))]),
        sleep: noSleep,
    });
    assert.equal(out.complete, false);
    assert.ok(out.warnings.some(w => w.includes('Campanha "B"')));
});

test("prazo estourado no meio da rodada devolve parcial sinalizado, não trava", async () => {
    const out = await collectAdsSnapshot({
        deadlineMs: 1_500,
        getCampaigns: async () => [camp("1", "A", m(10, 50, 500, 2)), camp("2", "B", m(10, 50, 500, 2))],
        getAds: async (id?: string) => (id === "2" ? new Promise(() => {}) : [ad("MLB1", "1", m(10, 50, 500, 2))]),
        sleep: noSleep,
    });
    assert.equal(out.complete, false);
    assert.ok(out.warnings.some(w => w.includes("interrompida por tempo")));
});

test("primeira leitura que pendura vira timeout", async () => {
    await assert.rejects(
        collectAdsSnapshot({ deadlineMs: 100, getCampaigns: () => new Promise(() => {}), getAds: async () => [], sleep: noSleep }),
        SnapshotTimeoutError,
    );
});

test("mais de 25 campanhas avisa e marca incompleto", async () => {
    const many = Array.from({ length: 27 }, (_, i) => camp(String(i), `C${i}`, m(1, 1, 10, 1)));
    const out = await collectAdsSnapshot({
        getCampaigns: async () => many,
        getAds: async (id?: string) => [ad(`MLB${id ?? "x"}`, id ?? "0", m(1, 1, 10, 1))],
        sleep: noSleep,
    });
    assert.equal(out.complete, false);
    assert.ok(out.warnings.some(w => w.includes("27 campanhas")));
});

test("campanha sem gasto na janela não gera leitura por campanha", async () => {
    const asked: Array<string | undefined> = [];
    await collectAdsSnapshot({
        getCampaigns: async () => [camp("1", "A", m(10, 50, 500, 2)), camp("2", "Parada", m(0, 0, 0, 0))],
        getAds: async (id?: string) => { asked.push(id); return [ad("MLB1", "1", m(10, 50, 500, 2))]; },
        sleep: noSleep,
    });
    assert.deepEqual(asked, [undefined, "1"]);
});
