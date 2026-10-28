import assert from "node:assert/strict";
import test from "node:test";

/** Regressão 28/10: rateLimiter.run devolve o CORPO da resposta, não {status, value}. */
test("metaGraph e instagramAccountStats leem o corpo devolvido pelo limitador", async () => {
  process.env.SUPABASE_URL ||= "https://marketing-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "test-service-role";
  const { metaGraph, instagramAccountStats } = await import("../src/services/marketingIncremental");
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    calls.push(url.pathname + "?" + url.searchParams.get("metric"));
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (url.pathname.endsWith("/act_1")) return json({ id: "act_1", currency: "BRL" });
    if (!url.pathname.endsWith("/insights")) return json({ id: "17", followers_count: 1234 });
    const metric = url.searchParams.get("metric");
    if (metric === "profile_views") return new Response(JSON.stringify({ error: { code: 100, message: "invalid metric" } }), { status: 400 });
    if (metric === "follows_and_unfollows") return json({ data: [{ name: metric, total_value: { breakdowns: [{ results: [{ dimension_values: ["FOLLOWER"], value: 30 }, { dimension_values: ["NON_FOLLOWER"], value: 4 }] }] } }] });
    return json({ data: [{ name: metric, total_value: { value: metric === "views" ? 900 : metric === "reach" ? 500 : 12 } }] });
  }) as typeof fetch;
  try {
    const account = await metaGraph("act_1", "fake", { fields: "id" });
    assert.equal(account.id, "act_1");
    const saved: number[] = [];
    const stats = await instagramAccountStats("17", "fake", { since: "2026-10-01", until: "2026-10-10" },
      { save: async (_p, _d, n) => { saved.push(n); }, read: async () => [] });
    assert.equal(stats.followers, 1234);
    assert.deepEqual(saved, [1234]);
    assert.equal(stats.views, 900);
    assert.equal(stats.reach, 500);
    assert.equal(stats.profileViews, 12);
    assert.equal(stats.profileViewsMetric, "profile_links_taps");
    assert.equal(stats.gained, 30);
    assert.equal(stats.lost, 4);
    assert.equal(stats.net, 26);
  } finally { globalThis.fetch = realFetch; }
});
