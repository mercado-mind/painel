import assert from "node:assert/strict";
import test from "node:test";
import { assertMarketingDevelopment, createMarketingStore, periodKey, preservePartialSnapshot } from "../src/services/marketingStore";

function database(responses: Array<{ data?: any; error?: any }>) {
  const calls: Array<{ table: string; method: string; args: any[] }> = [];
  const rpcCalls: Array<{ name: string; params: any }> = [];
  const db: any = {
    from(table: string) {
      const response = responses.shift() || { data: null, error: null };
      let query: any;
      query = new Proxy({}, { get(_target, method: string) {
        if (method === "then") return (resolve: any, reject: any) => Promise.resolve(response).then(resolve, reject);
        return (...args: any[]) => { calls.push({ table, method, args }); return query; };
      } });
      return query;
    },
    async rpc(name: string, params: any) { rpcCalls.push({ name, params }); return responses.shift() || { data: null, error: null }; },
  };
  return { db, calls, rpcCalls };
}

test("development storage guard rejects the production URL even with a mismatched development key", () => {
  const saved = { url: process.env.SUPABASE_URL, nodeEnv: process.env.NODE_ENV };
  try {
    process.env.SUPABASE_URL = "https://dhgvskszxuhtbjldbkel.supabase.co";
    process.env.NODE_ENV = "production";
    assert.throws(() => assertMarketingDevelopment(), /desenvolvimento/);
    process.env.SUPABASE_URL = "https://xixiqxoxrhgmwarczrfb.supabase.co";
    assert.doesNotThrow(() => assertMarketingDevelopment());
    // Produção liberada só com a chave explícita.
    process.env.SUPABASE_URL = "https://dhgvskszxuhtbjldbkel.supabase.co";
    process.env.MARKETING_PERSISTENCE_ENABLED = "true";
    assert.doesNotThrow(() => assertMarketingDevelopment());
  } finally {
    delete process.env.MARKETING_PERSISTENCE_ENABLED;
    if (saved.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = saved.url;
    if (saved.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved.nodeEnv;
  }
});

test("stored lead reads paginate past the database row limit and never need API credentials", async () => {
  const lead = { lead_id: "lead-1", created_at: "2026-10-10T12:00:00Z", name: "Saved lead", source_channel: "ig", utm_source: "ig", utm_medium: "paid", utm_campaign: "123", utm_term: null, utm_content: "456", tags: [], commercial: [] };
  const meta = { accounts: [], campaigns: [], adsets: [], ads: [], complete: true, warnings: [] };
  const mock = database([
    { data: Array.from({ length: 1000 }, (_, i) => ({ ...lead, lead_id: String(i) })) }, { data: [lead] },
    { data: { payload: { scanned: 1001, totalReported: 1001, warnings: [] }, complete: true, fetched_at: "2026-10-28T10:00:00Z" } },
    { data: { payload: meta, complete: true, fetched_at: "2026-10-28T10:00:00Z" } },
  ]);
  const store = createMarketingStore(mock.db, () => {});
  const saved = await store.loadLeads({ since: "2026-10-01", until: "2026-10-28" });
  assert.equal(saved.crm.leads.length, 1001);
  assert.equal(saved.crm.complete, true);
  assert.equal(saved.needsSync, false);
  assert.deepEqual(mock.calls.filter((call) => call.method === "range").map((call) => call.args), [[0, 999], [1000, 1999]]);
  assert.equal(mock.rpcCalls.length, 0);
});

test("unsynchronized database windows are explicit instead of triggering provider requests", async () => {
  const mock = database([{ data: [] }, { data: null }, { data: null }]);
  const saved = await createMarketingStore(mock.db, () => {}).loadLeads({ since: "2026-10-01", until: "2026-10-28" });
  assert.equal(saved.needsSync, true);
  assert.equal(saved.crm.complete, false);
  assert.equal(saved.meta.complete, false);
  assert.equal(saved.crm.leads.length, 0);
  assert.equal(mock.rpcCalls.length, 0);
});

test("persistent writes strip leads without UTMs and fail safely without leaking database errors", async () => {
  const mock = database([{ data: null }, { error: { message: "secret-in-provider-error" } }]);
  const store = createMarketingStore(mock.db, () => {});
  const base = { name: "Saved lead", createdAt: "2026-10-10T12:00:00Z", source: null, tags: [], commercial: [], utms: { utm_source: null, utm_medium: null, utm_campaign: null, utm_term: null, utm_content: null } };
  await store.saveLeads("run", { since: "2026-10-01", until: "2026-10-28" }, { leads: [{ ...base, id: "organic" }, { ...base, id: "tracked", utms: { ...base.utms, utm_campaign: "120258701324180212" } }], complete: true, warnings: [], scanned: 2, totalReported: 2, fetchedAt: "2026-10-28T10:00:00Z" }, { accounts: [], campaigns: [], adsets: [], ads: [], complete: true, warnings: [] });
  assert.equal(mock.rpcCalls[0].params.p_crm.leads.length, 1);
  assert.equal(mock.rpcCalls[0].params.p_crm.leads[0].id, "tracked");
  await assert.rejects(store.snapshot("funds:accounts"), (error: Error) => !error.message.includes("secret-in-provider-error"));
});

test("all storage methods fail closed before touching a non-development database", async () => {
  const mock = database([]);
  const store = createMarketingStore(mock.db, () => { throw new Error("development-only"); });
  await assert.rejects(store.claim(periodKey("leads", { since: "2026-10-01", until: "2026-10-28" })), /development-only/);
  await assert.rejects(store.snapshot("funds:accounts"), /development-only/);
  assert.equal(mock.calls.length, 0); assert.equal(mock.rpcCalls.length, 0);
});

test("partial provider snapshots retain previously saved entities while keeping current warnings", () => {
  const old = { campaigns: [{ id: "123", name: "Saved campaign" }], ads: [{ id: "456", name: "Saved ad" }], accounts: [{ id: "act_1", spend: 100 }] };
  const next = { campaigns: [], ads: [{ id: "789", name: "New ad" }], accounts: [], complete: false, warnings: ["Meta rate limit"] };
  const saved = preservePartialSnapshot(old, next, false);
  assert.equal(saved.campaigns[0].name, "Saved campaign");
  assert.equal(saved.ads.length, 2);
  assert.equal(saved.complete, false);
  assert.deepEqual(saved.warnings, ["Meta rate limit"]);
  assert.equal(preservePartialSnapshot(old, { campaigns: [], ads: [] }, true).ads.length, 0, "complete snapshots may replace old data");
});
