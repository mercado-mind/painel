import test from "node:test";
import assert from "node:assert/strict";
import { baselineState, baselineWindow, contractEntry, daysToFetch, monthBuckets, totals, variation } from "../src/services/clientEvolutionRules";

const day = (d: string, rev: number, inv: number | null, adsRev = 0) => ({
    metric_date: d, total_revenue: rev, visits: 10, orders: 1, ads_investment: inv ?? 0, ads_revenue: adsRev, ads_collected_at: inv === null ? null : "x",
});

test("janela do antes: 30 dias até a véspera da conexão", () => {
    assert.deepEqual(baselineWindow("2026-11-05"), { from: "2026-10-06", to: "2026-11-04" });
});

test("ROAS e TACOS sobre a soma do período, não média de dias", () => {
    const t = totals([day("2026-10-01", 1000, 100, 500), day("2026-10-02", 100, 10, 900)], "2026-10-01", "2026-10-02");
    assert.equal(t.revenue, 1100);
    assert.equal(t.roas, 12.73); // 1400 / 110
    assert.equal(t.tacos, 10);   // 110 / 1100
    assert.equal(totals([day("2026-10-01", 500, null)], "2026-10-01", "2026-10-01").roas, null);
});

test("situação do antes: completo, buscando, parcial ou sem dados", () => {
    const full = totals(Array.from({ length: 30 }, (_, i) => day(`2026-10-${String(i + 1).padStart(2, "0")}`, 10, 1)), "2026-10-01", "2026-10-30");
    assert.equal(baselineState(full, 0), "complete");
    const half = totals([day("2026-10-01", 10, null)], "2026-10-01", "2026-10-30");
    assert.equal(baselineState(half, 3), "collecting");
    assert.equal(baselineState(half, 0), "partial");
    assert.equal(baselineState(totals([], "2026-10-01", "2026-10-30"), 0), "unavailable");
});

test("dias para buscar: só os que faltam, publicidade só nos últimos 90 dias, nada depois de ontem", () => {
    const have = { commerce: new Set(["2026-11-05"]), advertising: new Set(["2026-11-05", "2026-11-06"]) };
    const days = daysToFetch([{ from: "2026-11-05", to: "2026-11-09" }], have, "2026-11-07");
    assert.deepEqual(days, [
        { date: "2026-11-07", scopes: ["commerce", "advertising"] },
        { date: "2026-11-06", scopes: ["commerce"] },
    ]);
    // dia antigo: só vendas/visitas (o Mercado Livre não devolve publicidade com mais de 90 dias)
    const old = daysToFetch([{ from: "2026-06-01", to: "2026-06-01" }], { commerce: new Set(), advertising: new Set() }, "2026-11-07");
    assert.deepEqual(old, [{ date: "2026-06-01", scopes: ["commerce"] }]);
    // períodos que se sobrepõem não repetem dia
    const both = daysToFetch([{ from: "2026-11-01", to: "2026-11-03" }, { from: "2026-11-02", to: "2026-11-04" }], { commerce: new Set(), advertising: new Set() }, "2026-11-07");
    assert.equal(both.length, 4);
});

test("variação: % e pontos (TACOS); sem base, null", () => {
    assert.equal(variation(100, 150), 50);
    assert.equal(variation(9.8, 6.1, "points"), -3.7);
    assert.equal(variation(null, 10), null);
    assert.equal(variation(0, 10), null);
});

test("meses desde a entrada, o último pode estar em andamento", () => {
    const m = monthBuckets("2026-10-05", "2026-11-07");
    assert.equal(m.length, 2);
    assert.deepEqual(m[0], { index: 1, from: "2026-10-05", to: "2026-11-03", complete: true });
    assert.equal(m[1].complete, false);
});

test("entrada pelo contrato: volta pelas renovações até o primeiro; recomeço sem vínculo vale o novo", () => {
    const c = (id: number, status: string, start: string, prev: number | null = null) => ({ id, status, start_date: start, previous_contract_id: prev });
    assert.deepEqual(contractEntry([c(17, "renovado", "2026-08-18"), c(30, "ativo", "2026-10-03", 17)]), { date: "2026-08-18", contractId: 17 });
    assert.deepEqual(contractEntry([c(40, "renovado", "2026-03-01"), c(41, "renovado", "2026-06-01", 40), c(42, "ativo", "2026-09-01", 41)]), { date: "2026-03-01", contractId: 40 });
    // cancelou e voltou com um contrato novo (sem vínculo): a entrada é o novo
    assert.deepEqual(contractEntry([c(5, "cancelado", "2026-01-10"), c(9, "ativo", "2026-09-24")]), { date: "2026-09-24", contractId: 9 });
    // sem ativo: o mais recente
    assert.deepEqual(contractEntry([c(5, "cancelado", "2026-01-10"), c(6, "cancelado", "2026-05-02")]), { date: "2026-05-02", contractId: 6 });
    assert.equal(contractEntry([]), null);
    // ciclo não trava
    assert.deepEqual(contractEntry([c(1, "renovado", "2026-01-01", 2), c(2, "ativo", "2026-04-01", 1)]), { date: "2026-01-01", contractId: 1 });
});

test("períodos livres: valida datas, corta em ontem e limita o tamanho", async () => {
    const { parsePeriod } = await import("../src/services/clientEvolutionRules");
    assert.equal(parsePeriod(undefined, undefined, "2026-11-07"), null);
    assert.deepEqual(parsePeriod("2026-10-01", "2026-12-01", "2026-11-07"), { from: "2026-10-01", to: "2026-11-07" });
    assert.throws(() => parsePeriod("2026-11-05", "2026-11-01", "2026-11-07"));
    assert.throws(() => parsePeriod("ontem", "2026-11-01", "2026-11-07"));
    assert.throws(() => parsePeriod("2025-01-01", "2026-11-01", "2026-11-07"));
});

test("métricas: período escolhido compara com o anterior de mesmo tamanho", async () => {
    const { buildDashboard, previousPeriodOf, parseMetricsPeriod } = await import("../src/services/clientCommerceMetricsService");
    assert.deepEqual(previousPeriodOf({ from: "2026-10-01", to: "2026-10-31" }), { from: "2026-08-31", to: "2026-09-30" });
    assert.equal(parseMetricsPeriod(undefined, undefined), null);
    assert.throws(() => parseMetricsPeriod("2026-10-05", "2026-10-01"));
    const row = (d: string, rev: number) => ({ metric_date: d, total_revenue: rev, visits: 10, orders: 1, ads_revenue: 0, ads_investment: 0, roas: 0, tacos: 0, ads_organic_revenue: 0, ads_collected_at: "x", ads_audit_data: null });
    const rows = ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"].map((d, i) => row(d, (i + 1) * 100));
    const dash = buildDashboard({ owner_id: "o", ml_user_id: "1", client_name: "C", plano: "Gestão" }, rows, { from: "2026-10-03", to: "2026-10-04" })!;
    assert.equal(dash.comparison.current.revenue, 700);
    assert.equal(dash.comparison.previous.revenue, 300);
    assert.equal(dash.comparison.available, true);
    assert.deepEqual(dash.comparison.previousPeriod, { from: "2026-10-01", to: "2026-10-02" });
});

test("métricas: período que termina hoje ou depois é cortado em ontem", async () => {
    const { parseMetricsPeriod } = await import("../src/services/clientCommerceMetricsService");
    const { previousLocalDate } = await import("../src/utils/commerceDaily");
    const yesterday = previousLocalDate();
    assert.deepEqual(parseMetricsPeriod("2026-01-01", "2999-01-01"), { from: "2026-01-01", to: yesterday });
    assert.throws(() => parseMetricsPeriod("2999-01-01", "2999-01-02"));
});

test("evolução pede os dias pela mesma fila da coleta (sem fila própria)", async () => {
    const { readFileSync } = await import("node:fs");
    const dispatcher = readFileSync(new URL("../src/commerceDailyDispatcher.ts", import.meta.url), "utf8");
    const service = readFileSync(new URL("../src/services/clientEvolutionService.ts", import.meta.url), "utf8");
    assert.ok(dispatcher.includes("export async function dispatchCommerceDates("));
    assert.ok(dispatcher.includes("if (await enqueueJob(job, false)) queued += 1;"));
    assert.ok(dispatcher.includes("const accounts = await eligibleAccounts(ownerId);"));
    assert.ok(service.includes("dispatchCommerceDates(ownerId, days)"));
    assert.ok(!service.includes("client_evolution_baselines"));
    assert.ok(!service.includes("bullmq"));
});
