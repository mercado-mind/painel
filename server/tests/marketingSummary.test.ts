import assert from "node:assert/strict";
import test from "node:test";
import { buildSummary, previousPeriod } from "../src/services/marketingSummary";

test("visão geral: séries por dia, variação contra o período anterior e destaques", () => {
  assert.deepEqual(previousPeriod("2026-10-08", "2026-10-14"), { since: "2026-10-01", until: "2026-10-07" });
  const s = buildSummary({
    since: "2026-10-01", until: "2026-10-03",
    meta: [{ day: "2026-10-01", spend: 100, actions: { lead: 4 } }, { day: "2026-10-02", spend: 50, actions: {} }],
    metaPrev: [{ day: "2026-09-29", spend: 100, actions: { lead: 2 } }],
    leads: [{ createdAt: "2026-10-01T15:00:00Z" }, { createdAt: "2026-10-01T16:00:00Z" }, { createdAt: "2026-10-03T02:00:00Z" }],
    leadsPrev: [{ createdAt: "2026-09-29T15:00:00Z" }],
    posts: [{ date: "2026-10-02T12:00:00Z", format: "reels" }, { date: "2026-10-02T13:00:00Z", format: "story" }], postsPrev: 4,
    followers: { current: 500, net: 7, gainedByDay: { "2026-10-01": 3 } },
    funds: { available: 300, remainingLimit: 1000, currency: "BRL" },
  });
  assert.equal(s.daily.length, 3);
  assert.equal(s.daily[0].leads, 2);
  assert.equal(s.daily[1].leads, 1); // 02:00Z de 03/10 é 23h de 02/10 em São Paulo
  assert.equal(s.daily[0].costPerResult, 25);
  assert.equal(s.daily[1].reels, 1);
  assert.equal(s.daily[1].story, 1);
  assert.equal(s.daily[0].followersGained, 3);
  assert.equal(s.kpis.spend.value, 150);
  assert.equal(s.kpis.spend.delta, 50);
  assert.equal(s.kpis.leads.delta, 200);
  assert.equal(s.kpis.posts.delta, -50);
  assert.ok(s.highlights.some((h) => h.includes("saldo dura cerca de 4 dias")));
});
