import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import { UTM_FIELDS } from "../src/services/marketingLeadsService";

test("marketing HTTP endpoints enforce admin, attribute CRM leads and preserve Meta overview", async () => {
  const envKeys = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY", "DATACRAZY_API_KEY", "INST_API_KEY_KAUE", "ACESS_TOKEN_INST", "META_AD_ACCOUNT_ID"] as const;
  const previous = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  process.env.SUPABASE_URL = "https://marketing-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  process.env.SUPABASE_ANON_KEY = "test-anon";
  process.env.DATACRAZY_API_KEY = "crm-test-secret";
  process.env.INST_API_KEY_KAUE = "meta-test-secret";
  delete process.env.ACESS_TOKEN_INST;
  delete process.env.META_AD_ACCOUNT_ID;
  const { supabase } = await import("../src/config/supabase");
  const { default: router } = await import("../src/routes/marketingRoutes");
  const { marketingStore } = await import("../src/services/marketingStore");
  const originalStore = { ...marketingStore };
  let savedCrm: any = null, savedMeta: any = null;
  const snapshots = new Map<string, any>(), claimed = new Set<string>();
  Object.assign(marketingStore, {
    claim: async (key: string) => { if (claimed.has(key)) return null; claimed.add(key); return "test-run"; },
    fail: async () => {},
    saveLeads: async (_run: string, _period: any, crm: any, meta: any) => { savedCrm = { ...crm, leads: crm.leads.filter((lead: any) => Object.values(lead.utms).some(Boolean)) }; savedMeta = meta; },
    loadLeads: async () => ({ crm: savedCrm || { leads: [], complete: false, warnings: [], scanned: 0, totalReported: null, fetchedAt: new Date().toISOString() },
      meta: savedMeta || { accounts: [], campaigns: [], adsets: [], ads: [], complete: false, warnings: [] }, needsSync: !savedCrm }),
    snapshot: async (key: string) => snapshots.get(key) || null,
    saveSnapshot: async (_run: string, key: string, _dataset: string, payload: any, complete: boolean) => snapshots.set(key, { payload, complete, fetchedAt: new Date().toISOString() }),
  });
  const oldGetUser = supabase.auth.getUser;
  const oldFrom = supabase.from;
  const originalFetch = globalThis.fetch;
  let providerCalls = 0, crmCalls = 0;
  const campaignId = "120258701324180212", setId = "120258701324210212", adId = "120258701324200212";
  (supabase.auth as any).getUser = async (token: string) => ({ data: { user: { id: token } }, error: null });
  (supabase as any).from = () => ({ select: () => ({ eq: (_column: string, id: string) => ({ maybeSingle: async () => ({ data: {
    role: id === "inactive-admin" ? "admin" : id, is_active: id !== "inactive-admin",
  } }) }) }) });
  globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === "127.0.0.1") return originalFetch(input, init);
    providerCalls++;
    const json = (payload: unknown) => new Response(JSON.stringify(payload), { headers: { "Content-Type": "application/json" } });
    if (url.hostname === "api.g1.datacrazy.io") {
      crmCalls++;
      assert.equal(url.searchParams.get("filter[createdAtGreaterOrEqual]"), "2026-10-01T00:00:00.000Z");
      return json({ count: 2, data: url.searchParams.get("skip") === "0" ? [{ id: "crm-lead-1", name: "Contato teste", createdAt: "2026-10-10T12:00:00Z",
        phone: "never-return", additionalFields: Object.entries({ utm_campaign: campaignId, utm_term: setId, utm_content: adId, "Faturamento mensal": "Até R$ 10 mil", "Já vende em marketplace?": "Sim" })
          .map(([name, value]) => ({ additionalField: { id: UTM_FIELDS[name], name, entity: "lead" }, value })) },
        { id: "organic-lead", name: "Lead sem UTM", createdAt: "2026-10-10T12:00:00Z", additionalFields: [] }] : [] });
    }
    assert.equal(url.hostname, "graph.facebook.com");
    if (url.pathname.endsWith("/me/adaccounts")) return json({ data: [{ id: "act_1", name: "Conta teste", currency: "BRL" }] });
    if (url.pathname.endsWith("/campaigns")) return json({ data: [{ id: campaignId, name: "Campanha teste", status: "ACTIVE" }] });
    if (url.pathname.endsWith("/adsets")) return json({ data: [{ id: setId, campaign_id: campaignId, status: "ACTIVE" }] });
    if (url.pathname.endsWith("/ads")) return json({ data: [{ id: adId, campaign_id: campaignId, adset_id: setId, status: "ACTIVE" }] });
    if (url.pathname.endsWith("/act_1")) return json({ id: "act_1", name: "Conta teste", currency: "BRL", is_prepay_account: false, balance: "25000", amount_spent: "30000", spend_cap: "100000" });
    return json({ data: [{ campaign_id: campaignId, adset_id: setId, ad_id: adId, spend: "150", actions: [{ action_type: "lead", value: "5" }] }] });
  }) as typeof fetch;
  const app = express(); app.use(express.json()); app.use("/api/marketing", router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as { port: number };
  const get = (path: string, role?: string) => originalFetch(`http://127.0.0.1:${address.port}/api/marketing${path}`, { headers: role ? { Authorization: `Bearer ${role}` } : {} });
  const post = (path: string, body: any = {}, role = "admin") => originalFetch(`http://127.0.0.1:${address.port}/api/marketing${path}`, { method: "POST", headers: { Authorization: `Bearer ${role}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    assert.equal((await get("/leads")).status, 401);
    assert.equal((await get("/account-funds")).status, 401);
    for (const role of ["cliente", "funcionario", "aluno_white_label", "inactive-admin"]) {
      assert.equal((await get("/leads", role)).status, 403);
      assert.equal((await get(`/leads?adId=${adId}`, role)).status, 403);
      assert.equal((await get("/account-funds", role)).status, 403);
      assert.equal((await post("/leads/sync", {}, role)).status, 403);
      assert.equal((await post("/account-funds/sync", {}, role)).status, 403);
    }
    assert.equal(providerCalls, 0);
    assert.equal((await get("/leads?since=2026-02-30&until=2026-03-01", "admin")).status, 400);
    assert.equal((await get("/leads?adId=invalid", "admin")).status, 400);
    assert.equal((await get("/leads?campaignId=invalid&list=true", "admin")).status, 400);
    assert.equal((await get("/leads?page=-1", "admin")).status, 400);
    assert.equal((await get("/leads?marketplace=invalid", "admin")).status, 400);
    assert.equal((await get("/leads?revenues=invalid-json", "admin")).status, 400);
    const firstRead = await (await get("/leads?since=2026-10-01&until=2026-10-27&list=true", "admin")).json() as any;
    assert.equal(firstRead.total, 0);
    assert.equal(firstRead.needsSync, true);
    assert.equal(providerCalls, 0, "initial reads must never call external APIs");
    assert.equal((await post("/leads/sync", { since: "2026-10-01", until: "2026-10-27" })).status, 200);
    const callsAfterSync = providerCalls;
    assert.equal((await post("/leads/sync", { since: "2026-10-01", until: "2026-10-27" })).status, 409);
    assert.equal(providerCalls, callsAfterSync, "duplicate sync must not consume provider quota");
    const response = await get("/leads?since=2026-10-01&until=2026-10-27", "admin");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const report = await response.json() as any;
    assert.equal(report.complete, true);
    assert.equal(report.summary.ads, 1);
    assert.equal(report.campaigns[0].crmCpl, 150);
    assert.equal(report.ads[0].results, 5);
    assert.equal(JSON.stringify(report).includes("Contato teste"), false);
    assert.equal(JSON.stringify(report).includes("test-secret"), false);
    const list = await (await get("/leads?since=2026-10-01&until=2026-10-27&list=true", "admin")).json() as any;
    assert.equal(list.leads[0].name, "Contato teste");
    assert.equal(list.leads[0].origin.campaign, "Campanha teste");
    assert.equal(list.total, 1);
    assert.equal(JSON.stringify(list.leads).includes("Lead sem UTM"), false);
    assert.equal("campaigns" in list, false);
    const filtered = await (await get(`/leads?since=2026-10-01&until=2026-10-27&list=true&campaignId=${campaignId}&adId=${adId}`, "admin")).json() as any;
    assert.equal(filtered.total, 1);
    assert.equal(filtered.charts.total, 1);
    assert.equal(filtered.leads[0].origin.campaign, "Campanha teste");
    const noMatch = await (await get(`/leads?since=2026-10-01&until=2026-10-27&list=true&campaignId=999`, "admin")).json() as any;
    assert.equal(noMatch.total, 0);
    const marketplace = await (await get("/leads?since=2026-10-01&until=2026-10-27&list=true&marketplace=N%C3%A3o", "admin")).json() as any;
    assert.equal(marketplace.total, 0);
    const revenue = await (await get(`/leads?since=2026-10-01&until=2026-10-27&list=true&revenues=${encodeURIComponent(JSON.stringify(["Até R$ 10 mil"]))}`, "admin")).json() as any;
    assert.equal(revenue.total, 1);
    assert.equal(providerCalls, callsAfterSync, "filters and read pagination must only access the database");
    const details = await (await get(`/leads?since=2026-10-01&until=2026-10-27&adId=${adId}`, "admin")).json() as any;
    assert.equal(details.leads[0].name, "Contato teste");
    assert.equal(details.hasMore, false);
    assert.equal(JSON.stringify(details).includes("never-return"), false);
    assert.equal(crmCalls, 2, "details reuse the server cache rather than querying all leads again");
    const emptyPage = await (await get(`/leads?since=2026-10-01&until=2026-10-27&adId=${adId}&page=1`, "admin")).json() as any;
    assert.equal(emptyPage.leads.length, 0);
    assert.equal((await post("/overview/sync", { days: 7 })).status, 200);
    const overview = await (await get("/overview?days=7", "admin")).json() as any;
    assert.equal(overview.campaigns[0].id, campaignId);
    assert.equal(overview.ads[0].results, 5);
    assert.equal(overview.accounts[0].spend, 150);
    assert.ok(Array.isArray(overview.instagram));
    const callsBeforeInstagram = providerCalls;
    const instagramOnly = await (await get("/overview?days=7&view=instagram", "admin")).json() as any;
    assert.equal(instagramOnly.accounts.length, 0);
    assert.equal(providerCalls, callsBeforeInstagram, "Instagram must not request Ads data");
    await get("/overview?days=7", "admin");
    assert.equal(providerCalls, callsBeforeInstagram, "reopening the same period must reuse cached Meta requests");
    assert.equal((await post("/account-funds/sync")).status, 200);
    const funds = await (await get("/account-funds", "admin")).json() as any;
    assert.equal(funds.accounts[0].amountDue, 250);
    assert.equal(funds.accounts[0].remainingLimit, 700);
    assert.equal(funds.accounts[0].availableFunds, null);
    assert.equal(JSON.stringify(funds).includes("test-secret"), false);
    delete process.env.DATACRAZY_API_KEY;
    const beforeRead = providerCalls;
    assert.equal((await get("/leads", "admin")).status, 200, "saved data remains readable without API credentials");
    assert.equal(providerCalls, beforeRead);
    assert.equal((await post("/leads/sync")).status, 503);
  } finally {
    globalThis.fetch = originalFetch;
    supabase.auth.getUser = oldGetUser;
    supabase.from = oldFrom;
    Object.assign(marketingStore, originalStore);
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    for (const key of envKeys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});
