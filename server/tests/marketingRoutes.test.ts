import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import { UTM_FIELDS } from "../src/services/marketingLeadsService";

test("marketing: só admin, sem sincronização manual, cache incremental e Atualizar com limite de 1 por minuto", async () => {
  const envKeys = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY", "DATACRAZY_API_KEY", "INST_API_KEY_KAUE"] as const;
  const previous = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  process.env.SUPABASE_URL = "https://marketing-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  process.env.SUPABASE_ANON_KEY = "test-anon";
  process.env.DATACRAZY_API_KEY = "crm-test-secret";
  process.env.INST_API_KEY_KAUE = "meta-test-secret";
  const { supabase } = await import("../src/config/supabase");
  const { default: router } = await import("../src/routes/marketingRoutes");
  const { marketingStore } = await import("../src/services/marketingStore");
  const { marketingIncremental } = await import("../src/services/marketingIncremental");
  const originalStore = { ...marketingStore };
  const originalInc = { ...marketingIncremental };
  const campaignId = "120258701324180212", adId = "120258701324200212";
  // Banco em memória: dias cobertos por fonte.
  const covered = { crm: new Set<string>(), meta: new Set<string>() };
  const apiDays = { crm: 0, meta: 0 };
  const forced: string[] = [];
  const fill = (kind: "crm" | "meta") => async (period: any, force = false) => {
    if (force) forced.push(kind);
    const days: string[] = [];
    for (let d = period.since; d <= period.until; d = new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10)) days.push(d);
    const missing = force ? days : days.filter((d) => !covered[kind].has(d));
    missing.forEach((d) => covered[kind].add(d));
    apiDays[kind] += missing.length;
    return { warnings: [], fetchedDays: missing.length, profiles: [] };
  };
  const lead = { id: "crm-lead-1", name: "Contato teste", createdAt: "2026-10-10T12:00:00.000Z", source: "facebook", tags: [],
    utms: { utm_source: "fb", utm_medium: "cpc", utm_campaign: campaignId, utm_term: null, utm_content: adId },
    commercial: [{ label: "Faturamento mensal", value: "Até R$ 10 mil" }, { label: "Já vende em marketplace?", value: "Sim" }] };
  Object.assign(marketingIncremental, {
    ensureCrm: fill("crm"), ensureMeta: fill("meta"), ensureInstagram: async () => ({ warnings: [], fetchedDays: 0, profiles: [] }),
    readCrm: async () => ({ leads: [lead], complete: true, warnings: [], scanned: 1, totalReported: null, fetchedAt: new Date().toISOString() }),
    metaSnapshot: async () => ({ accounts: [{ id: "act_1", currency: "BRL", spend: 150 }], campaigns: [{ id: campaignId, name: "Campanha teste", accountId: "act_1", currency: "BRL", status: "ACTIVE", spend: 150, results: 5, resultType: "lead" }],
      adsets: [], ads: [{ id: adId, name: "Anúncio teste", accountId: "act_1", currency: "BRL", status: "ACTIVE", spend: 150, results: 5, resultType: "lead", campaignId }], complete: true, warnings: [] }),
    readMeta: async () => ({ accounts: [{ id: "act_1", spend: 150 }], campaigns: [{ id: campaignId }], adsets: [], ads: [], complete: true, updatedAt: new Date().toISOString() }),
    readInstagram: async () => [],
  });
  const claimed = new Map<string, number>();
  Object.assign(marketingStore, {
    claim: async (key: string) => { const last = claimed.get(key) || 0; if (Date.now() - last < 60000) return null; claimed.set(key, Date.now()); return "run"; },
    fail: async () => {},
    snapshot: async () => ({ payload: { accounts: [], warnings: [] }, complete: true, fetchedAt: new Date().toISOString() }),
  });
  const oldGetUser = supabase.auth.getUser;
  const oldFrom = supabase.from;
  (supabase.auth as any).getUser = async (token: string) => ({ data: { user: { id: token } }, error: null });
  (supabase as any).from = (table: string) => table === "user_roles" ? ({ select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: {
    role: id === "inactive-admin" ? "admin" : id, is_active: id !== "inactive-admin" } }) }) }) }) :
    ({ select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }), update: () => ({ eq: async () => ({}) }) });
  const app = express(); app.use(express.json()); app.use("/api/marketing", router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}/api/marketing`;
  const get = (path: string, role?: string) => fetch(`${base}${path}`, { headers: role ? { Authorization: `Bearer ${role}` } : {} });
  const post = (path: string, body: any = {}, role = "admin") => fetch(`${base}${path}`, { method: "POST", headers: { Authorization: `Bearer ${role}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    assert.equal((await get("/leads")).status, 401);
    for (const role of ["cliente", "funcionario", "aluno_white_label", "inactive-admin"]) {
      assert.equal((await get("/leads", role)).status, 403);
      assert.equal((await post("/refresh", { tab: "leads" }, role)).status, 403);
    }
    assert.equal(apiDays.crm + apiDays.meta, 0);
    // Não existe mais sincronização manual.
    assert.equal((await post("/leads/sync", { days: 7 })).status, 404);
    assert.equal((await post("/overview/sync", { days: 7 })).status, 404);
    // 1ª leitura: busca os 14 dias e grava; 2ª leitura: só banco.
    const first = await (await get("/leads?since=2026-10-01&until=2026-10-14&list=true", "admin")).json() as any;
    assert.equal(first.total, 1);
    assert.equal(apiDays.crm, 14);
    await get("/leads?since=2026-10-01&until=2026-10-14&list=true", "admin");
    assert.equal(apiDays.crm, 14, "segunda leitura vem do banco");
    // 30 dias com 14 já salvos: busca só os 16 que faltam.
    await get("/leads?since=2026-09-15&until=2026-10-14&list=true", "admin");
    assert.equal(apiDays.crm, 30);
    const revenue = await (await get(`/leads?since=2026-10-01&until=2026-10-14&list=true&revenues=${encodeURIComponent(JSON.stringify(["Até 10k"]))}`, "admin")).json() as any;
    assert.equal(revenue.total, 1, "faturamento normalizado em faixas");
    // Atualizar: força a rebusca, no máximo 1 vez por minuto por aba.
    assert.equal((await post("/refresh", { tab: "leads", since: "2026-10-01", until: "2026-10-14" })).status, 200);
    assert.deepEqual(forced.sort(), ["crm", "meta"]);
    const again = await post("/refresh", { tab: "leads", since: "2026-10-01", until: "2026-10-14" });
    assert.equal(again.status, 429);
    assert.ok(((await again.json()) as any).refreshAvailableIn > 0);
    assert.equal((await post("/refresh", { tab: "ads", days: 7 })).status, 200, "outra aba tem o próprio limite");
    assert.equal((await post("/refresh", { tab: "invalida" })).status, 400);
    const overview = await (await get("/overview?days=7", "admin")).json() as any;
    assert.equal(overview.accounts[0].spend, 150);
    assert.equal(JSON.stringify(overview).includes("test-secret"), false);
  } finally {
    supabase.auth.getUser = oldGetUser;
    supabase.from = oldFrom;
    Object.assign(marketingStore, originalStore);
    Object.assign(marketingIncremental, originalInc);
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    for (const key of envKeys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});

test("cobertura por dia: busca só o que falta; hoje expira em 15 min; Meta reassenta 7 dias", async () => {
  const { missingRanges, isStale, normalizeRevenue } = await import("../src/services/marketingCoverage");
  const now = Date.parse("2026-10-28T15:00:00Z"); // 12h em SP
  const cov = new Map<string, string>();
  for (let d = 1; d <= 14; d++) cov.set(`2026-09-${String(d).padStart(2, "0")}`, "2026-10-20T10:00:00Z");
  assert.deepEqual(missingRanges("crm_leads", "2026-09-01", "2026-09-30", cov, now), [{ since: "2026-09-15", until: "2026-09-30" }]);
  assert.deepEqual(missingRanges("crm_leads", "2026-09-01", "2026-09-03", cov, now, true), [{ since: "2026-09-01", until: "2026-09-03" }]);
  assert.equal(isStale("crm_leads", "2026-10-28", "2026-10-28T14:50:00Z", now), false);
  assert.equal(isStale("crm_leads", "2026-10-28", "2026-10-28T14:40:00Z", now), true);
  assert.equal(isStale("meta_insights", "2026-10-24", "2026-10-27T20:00:00Z", now), true, "Meta: últimos 7 dias rebuscados 1 vez por dia");
  assert.equal(isStale("meta_insights", "2026-10-24", "2026-10-28T13:00:00Z", now), false);
  assert.equal(isStale("crm_leads", "2026-10-24", "2026-10-25T10:00:00Z", now), false, "dia antigo já fechado é definitivo");
  assert.equal(isStale("meta_insights", "2026-10-10", "2026-10-10T20:00:00Z", now), true, "lido no próprio dia: rebusca uma vez");
  assert.deepEqual(["Ainda não faturo", "Não faturo", "Até R$ 10.000", "R$ 10.000 - R$ 30.000", "R$ 30.000 - R$ 50.000", "R$ 50.000 - R$ 100.000", "R$ 100.000 - R$ 300.000", "", "R$ 300.000 - R$ 500.000"].map(normalizeRevenue),
    ["Não fatura", "Não fatura", "Até 10k", "10–30k", "30–50k", "50–100k", "100k+", "Não informado", "100k+"]);
});

test("limitador: desacelera pelo uso da Meta, repete com espera exponencial e une chamadas iguais", async () => {
  const { createRateLimiter, parseMetaUsage, backoffMs, RateLimitedError } = await import("../src/services/apiRateLimiter");
  const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });
  assert.deepEqual(parseMetaUsage(headers({ "x-business-use-case-usage": JSON.stringify({ "1": [{ call_count: 92, total_time: 10, estimated_time_to_regain_access: 3 }] }) })), { maxPct: 92, regainMs: 180000 });
  assert.equal(parseMetaUsage(headers({ "x-app-usage": "{\"call_count\":30}" })).maxPct, 30);
  assert.equal(backoffMs(0), 2000);
  assert.equal(backoffMs(2), 8000);
  assert.equal(backoffMs(0, 10), 10000);
  let clock = 0;
  const waits: number[] = [];
  const limiter = createRateLimiter(() => clock, async (ms) => { waits.push(ms); clock += ms; });
  let calls = 0;
  const value = await limiter.run("meta_ads", "k1", async () => { calls++; return calls < 3 ? { status: 400, code: 17, value: null } : { status: 200, value: "ok" }; });
  assert.equal(value, "ok");
  assert.equal(calls, 3);
  assert.ok(waits.includes(2000) && waits.includes(4000), "espera exponencial entre tentativas");
  let shared = 0;
  const [a, b] = await Promise.all([limiter.run("datacrazy", "same", async () => { shared++; return { status: 200, value: 1 }; }), limiter.run("datacrazy", "same", async () => { shared++; return { status: 200, value: 1 }; })]);
  assert.equal(a + b, 2);
  assert.equal(shared, 1, "single-flight");
  await assert.rejects(limiter.run("instagram", "k2", async () => ({ status: 429, value: null })), RateLimitedError);
});
