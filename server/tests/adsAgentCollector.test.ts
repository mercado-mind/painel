import assert from "node:assert/strict";
import test from "node:test";
import { CollectorDeps, InboxRow, collectorEnabled, runAdsAgentCollection, windowsFor } from "../src/services/adsAgentCollector";

const NOW = new Date("2026-12-03T14:00:00Z"); // 11h em São Paulo
const ok = (complete = true) => ({ campaigns: [], ads: [], totals: { ads: {} as any, campaigns: {} as any }, coverage: { cost_pct: 100, revenue_pct: 100 }, warnings: complete ? [] : ["parcial"], complete });

function deps(over: Partial<CollectorDeps> & { accountsList?: string[] } = {}) {
    const saved: InboxRow[] = [];
    const logs: string[] = [];
    const sleeps: number[] = [];
    const d: CollectorDeps = {
        accounts: async () => (over.accountsList ?? ["a", "b"]).map(owner_id => ({ owner_id })),
        token: async () => ({ accessToken: "t", mlUserId: "123" }),
        snapshot: async () => ok(),
        save: async row => { saved.push(row); },
        sleep: async ms => { sleeps.push(ms); },
        now: () => NOW,
        log: m => { logs.push(m); },
        ...over,
    };
    return { d, saved, logs, sleeps };
}

test("desligado por padrão; só liga com ADS_AGENT_COLLECTOR_ENABLED=true", () => {
    assert.equal(collectorEnabled({} as any), false);
    assert.equal(collectorEnabled({ ADS_AGENT_COLLECTOR_ENABLED: "1" } as any), false);
    assert.equal(collectorEnabled({ ADS_AGENT_COLLECTOR_ENABLED: "true" } as any), true);
});

test("janelas 30d/15d/7d/D-1 fechadas em ontem (São Paulo)", () => {
    assert.deepEqual(windowsFor(NOW), [
        { janela: "30d", date_from: "2026-11-03", date_to: "2026-12-02" },
        { janela: "15d", date_from: "2026-11-18", date_to: "2026-12-02" },
        { janela: "7d", date_from: "2026-11-26", date_to: "2026-12-02" },
        { janela: "d1", date_from: "2026-12-02", date_to: "2026-12-02" },
    ]);
});

test("grava 4 linhas por conta (sobrescrita por conta+janela) e pausa entre contas", async () => {
    const { d, saved, sleeps } = deps();
    const s = await runAdsAgentCollection(d);
    assert.equal(saved.length, 8);
    assert.equal(s.completas, 8);
    assert.ok(saved.every(r => r.status === "completo" && r.ml_user_id === "123"));
    assert.deepEqual(sleeps, [5_000]);
});

test("429 interrompe a conta na hora e guarda erro sem detalhe sensível", async () => {
    let calls = 0;
    const { d, saved } = deps({
        accountsList: ["a"],
        snapshot: async () => { calls++; const e: any = new Error("Bearer APP_USR-123 x"); e.response = { status: 429 }; throw e; },
    });
    const s = await runAdsAgentCollection(d);
    assert.equal(calls, 1);
    assert.equal(saved.length, 4);
    assert.equal(saved[0].status, "erro");
    assert.equal(saved[0].error, "429: limite do Mercado Livre atingido.");
    assert.equal(s.erros, 4);
});

test("disjuntor: 3 contas seguidas com erro param a rodada", async () => {
    const tried: string[] = [];
    const { d } = deps({
        accountsList: ["a", "b", "c", "d", "e"],
        token: async owner => { tried.push(owner); throw new Error("Integração Mercado Livre desconectada por excesso de falhas."); },
    });
    const s = await runAdsAgentCollection(d);
    assert.deepEqual(tried, ["a", "b", "c"]);
    assert.equal(s.interrompida, true);
});

test("conta boa entre falhas zera o disjuntor", async () => {
    const { d } = deps({
        accountsList: ["x", "y", "ok", "z", "w"],
        token: async owner => { if (owner === "ok") return { accessToken: "t" }; throw new Error("Nenhuma conta do Mercado Livre vinculada encontrada."); },
    });
    const s = await runAdsAgentCollection(d);
    assert.equal(s.interrompida, false);
});

test("leitura parcial vira status parcial", async () => {
    const { d, saved } = deps({ accountsList: ["a"], snapshot: async () => ok(false) });
    const s = await runAdsAgentCollection(d);
    assert.equal(s.parciais, 4);
    assert.ok(saved.every(r => r.status === "parcial"));
});

test("ownerId roda só uma conta", async () => {
    const { d, saved } = deps({ accountsList: ["a", "b"] });
    await runAdsAgentCollection(d, { ownerId: "b" });
    assert.ok(saved.every(r => r.owner_id === "b"));
});

test("token buscado de novo a cada janela", async () => {
    let n = 0;
    const { d } = deps({ accountsList: ["a"], token: async () => { n++; return { accessToken: "t" }; } });
    await runAdsAgentCollection(d);
    assert.equal(n, 4);
});

test("fila do gateway esgotada para a conta na hora", async () => {
    let calls = 0;
    const { d, saved } = deps({
        accountsList: ["a"],
        snapshot: async () => { calls++; const e: any = new Error("espera"); e.code = "ML_GATEWAY_WAIT_TIMEOUT"; throw e; },
    });
    await runAdsAgentCollection(d);
    assert.equal(calls, 1);
    assert.equal(saved[0].error, "Fila do Mercado Livre no painel ocupada ou indisponível.");
});

test("tempo esgotado numa janela encerra a conta", async () => {
    let calls = 0;
    const { d } = deps({
        accountsList: ["a"],
        snapshot: async () => { calls++; const e: any = new Error("Tempo esgotado."); e.name = "SnapshotTimeoutError"; throw e; },
    });
    await runAdsAgentCollection(d);
    assert.equal(calls, 1);
});

test("conta interrompida na 2ª janela marca as janelas que faltaram como não coletadas", async () => {
    let n = 0;
    const { d, saved } = deps({
        accountsList: ["a"],
        snapshot: async () => { n++; if (n === 2) { const e: any = new Error("x"); e.response = { status: 429 }; throw e; } return ok(); },
    });
    await runAdsAgentCollection(d);
    assert.deepEqual(saved.map(r => [r.janela, r.status]), [["30d", "completo"], ["15d", "erro"], ["7d", "erro"], ["d1", "erro"]]);
    assert.ok(saved.slice(2).every(r => r.error === "Não coletado nesta rodada (conta interrompida)."));
});

test("401 encerra a conta (não tenta as outras janelas)", async () => {
    let n = 0;
    const { d } = deps({ accountsList: ["a"], snapshot: async () => { n++; const e: any = new Error("x"); e.response = { status: 401 }; throw e; } });
    await runAdsAgentCollection(d);
    assert.equal(n, 1);
});

test("disjuntor marca as contas que ficaram de fora", async () => {
    const { d, saved } = deps({
        accountsList: ["a", "b", "c", "d"],
        token: async () => { throw new Error("Integração Mercado Livre desconectada por excesso de falhas."); },
    });
    await runAdsAgentCollection(d);
    const skipped = saved.filter(r => r.owner_id === "d");
    assert.equal(skipped.length, 4);
    assert.ok(skipped.every(r => r.error === "Não coletado: rodada interrompida pelo disjuntor."));
});

test("falha ao gravar não derruba a rodada", async () => {
    const { d } = deps({ accountsList: ["a", "b"], save: async () => { throw new Error("db fora"); } });
    const s = await runAdsAgentCollection(d);
    assert.equal(s.accounts, 2);
});

test("5xx do ML: tenta de novo com espera (15 s, 45 s) e depois grava erro com a etapa", async () => {
    let n = 0;
    const { d, saved, sleeps } = deps({
        accountsList: ["a"],
        snapshot: async () => { n++; if (n <= 2) { const e: any = new Error("Request failed with status code 503"); e.response = { status: 503 }; e.step = "anuncios"; throw e; } return ok(); },
    });
    const s = await runAdsAgentCollection(d);
    assert.equal(s.completas, 4);
    assert.deepEqual(sleeps, [15_000, 45_000]);
    assert.equal(saved.length, 4);
});

test("5xx que persiste vira erro com a etapa, sem parar a conta", async () => {
    let n = 0;
    const { d, saved } = deps({
        accountsList: ["a"],
        snapshot: async () => { n++; const e: any = new Error("Request failed with status code 503"); e.response = { status: 503 }; e.step = "campanhas"; throw e; },
    });
    await runAdsAgentCollection(d);
    assert.equal(n, 12); // 4 janelas x 3 tentativas
    assert.ok(saved.every(r => r.status === "erro" && String(r.error).endsWith("(etapa: campanhas)")));
});

test("resumo traz o resultado de cada conta (inclusive as puladas pelo disjuntor)", async () => {
    const { d } = deps({
        accountsList: ["a", "b", "c", "d"],
        token: async (o) => { if (o === "a") return { accessToken: "t" }; throw new Error("Nenhuma conta do Mercado Livre vinculada encontrada."); },
    });
    const s = await runAdsAgentCollection(d);
    assert.deepEqual(s.porConta.map(x => x.status), ["completo", "erro", "erro", "erro"]);
    const { d: d2 } = deps({ accountsList: ["x", "y", "z", "w"], token: async () => { throw new Error("Integração Mercado Livre desconectada por excesso de falhas."); } });
    const s2 = await runAdsAgentCollection(d2);
    assert.deepEqual(s2.porConta.map(x => x.status), ["erro", "erro", "erro", "nao_coletado"]);
});
