import assert from "node:assert/strict";
import test from "node:test";
import { attributeCrmLeads, calculateCpl, createMarketingCache, crmUrl, periodBoundsUtc, fetchCrmLeads, normalizeCrmLead, paceCrmRequest, parseMarketingPeriod, UTM_FIELDS, listMarketingLeads, leadCommercialProfile } from "../src/services/marketingLeadsService";
import { normalizeMetaFunds, fetchMetaAccountFunds } from "../src/services/marketingFundsService";
import { brasiliaDateTime } from "../../src/lib/marketingLeadDisplay";
import { createMarketingGraphClient } from "../src/services/marketingGraphService";
import type { CrmSnapshot, MetaSnapshot } from "../src/services/marketingLeadsService";
import { fetchMetaAttribution } from "../src/services/marketingMetaAttributionService";

const period = { since: "2026-10-01", until: "2026-10-27" };
const campaignId = "120258701324180212", setId = "120258701324210212", adId = "120258701324200212";
const raw = (id = "lead-1", fields: Record<string, unknown> = {}) => ({ id, name: "Contato de teste", createdAt: "2026-10-20T12:00:00Z",
  email: "never-return@example.test", phone: "never-return", taxId: "never-return", notes: "never-return",
  additionalFields: Object.entries({ utm_source: "ig", utm_medium: "paid", utm_campaign: campaignId, utm_term: setId, utm_content: adId, ...fields })
    .map(([name, value]) => ({ additionalField: { id: UTM_FIELDS[name], name, entity: "lead" }, value })) });
const snapshot = (rows = [raw()]): CrmSnapshot => ({ leads: rows.map((row) => normalizeCrmLead(row)!), complete: true, warnings: [], scanned: rows.length, totalReported: rows.length, fetchedAt: "2026-10-27T10:00:00Z" });
const base = { accountId: "act_1", currency: "BRL", status: "PAUSED", spend: 100, results: 8, resultType: "lead", name: "Anúncio teste" };
const meta = (): MetaSnapshot => ({ campaigns: [{ ...base, id: campaignId }], adsets: [{ ...base, id: setId, campaignId }], ads: [{ ...base, id: adId, campaignId, adsetId: setId }],
  accounts: [{ id: "act_1", currency: "BRL", spend: 100 }], complete: true, warnings: [] });
const json = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });

test("normalizes the confirmed additionalFields shape and preserves exact Meta ID strings", () => {
  const lead = normalizeCrmLead(raw())!;
  assert.equal(lead.utms.utm_campaign, campaignId);
  assert.equal(lead.utms.utm_term, setId);
  assert.equal(lead.utms.utm_content, adId);
  assert.equal(typeof lead.utms.utm_content, "string");
  assert.equal(lead.source, "ig");
  assert.equal(JSON.stringify(lead).includes("never-return"), false);
});

test("field IDs take precedence over names and business fields cannot attribute a lead", () => {
  const row = raw();
  row.additionalFields = [
    { additionalField: { id: UTM_FIELDS.utm_content, name: "Renomeado", entity: "lead" }, value: adId },
    { additionalField: { id: UTM_FIELDS.utm_campaign, name: "utm_campaign", entity: "business" }, value: campaignId },
  ];
  const lead = normalizeCrmLead(row)!;
  assert.equal(lead.utms.utm_content, adId);
  assert.equal(lead.utms.utm_campaign, null);
  assert.equal(normalizeCrmLead(raw("x", { utm_content: Number(adId) }))!.utms.utm_content, null);
});

test("missing fields, invalid dates, tags and selected commercial data are handled safely", () => {
  assert.equal(normalizeCrmLead({ id: "bad", createdAt: "bad" }), null);
  assert.equal(normalizeCrmLead({ createdAt: "2026-10-01" }), null);
  const lead = normalizeCrmLead({ id: "empty", createdAt: "2026-10-01", tags: { name: "Qualificado" }, additionalFields: [
    { additionalField: { name: "Faturamento declarado", entity: "lead" }, value: "R$ 50 mil" },
    { additionalField: { name: "CPF", entity: "lead" }, value: "never-return" },
  ] })!;
  assert.equal(lead.name, "Lead sem nome");
  assert.equal(lead.utms.utm_content, null);
  assert.deepEqual(lead.tags, ["Qualificado"]);
  assert.deepEqual(lead.commercial, [{ label: "Faturamento declarado", value: "R$ 50 mil" }]);
});

test("period accepts presets, valid leap days and rejects invalid/future/reversed/oversized ranges", () => {
  const now = new Date("2026-10-27T12:00:00Z");
  assert.deepEqual(parseMarketingPeriod({ days: 7 }, now), { since: "2026-10-21", until: "2026-10-27" });
  assert.deepEqual(parseMarketingPeriod({ since: "2024-02-29", until: "2024-03-01" }, now), { since: "2024-02-29", until: "2024-03-01" });
  for (const query of [{ days: 99 }, { since: "2026-02-30", until: "2026-03-01" }, { since: "2026-10-28", until: "2026-10-28" },
    { since: "2026-10-20", until: "2026-10-01" }, { since: "2020-01-01", until: "2026-10-01" }, { since: "2026-10-01" }]) {
    assert.throws(() => parseMarketingPeriod(query, now));
  }
});

test("uses documented server-side date filters and complete additional fields", () => {
  const params = crmUrl(period, 123).searchParams;
  assert.equal(params.get("complete[additionalFields]"), "true");
  assert.equal(params.get("filter[createdAtGreaterOrEqual]"), "2026-10-01T03:00:00.000Z"); // 01/10 00:00 em Brasília
  assert.equal(params.get("filter[createdAtLessOrEqual]"), "2026-10-28T02:59:59.999Z"); // 27/10 23:59 em Brasília
  assert.equal(params.get("skip"), "123");
});

test("paginates through capped short pages until an empty page and deduplicates lead IDs", async () => {
  const skips: string[] = [];
  const result = await fetchCrmLeads(period, "test-key", { fetcher: (async (input: URL) => {
    skips.push(input.searchParams.get("skip")!);
    return json({ count: 3, data: skips.length === 1 ? [raw("a")] : skips.length === 2 ? [raw("a"), raw("b")] : [] });
  }) as typeof fetch });
  assert.deepEqual(skips, ["0", "1", "3"]);
  assert.equal(result.complete, true);
  assert.equal(result.leads.length, 2);
});

test("excludes records outside creation dates and suppresses definitive financial metrics", async () => {
  let call = 0;
  const result = await fetchCrmLeads(period, "test-key", { fetcher: (async () => json({ count: 1,
    data: call++ ? [] : [{ ...raw(), createdAt: "2026-09-30T23:59:59Z" }] })) as typeof fetch });
  assert.equal(result.leads.length, 0);
  assert.equal(result.complete, false);
});

test("recognizes empty success, repeated pages, premature end, limits and malformed responses", async () => {
  const empty = await fetchCrmLeads(period, "test-key", { fetcher: (async () => json({ count: 0, data: [] })) as typeof fetch });
  assert.equal(empty.complete, true);
  const repeated = await fetchCrmLeads(period, "test-key", { fetcher: (async () => json({ count: 5, data: [raw()] })) as typeof fetch });
  assert.equal(repeated.complete, false);
  assert.match(repeated.warnings.join(), /repetiu/);
  const short = await fetchCrmLeads(period, "test-key", { fetcher: (async () => json({ count: 5, data: [] })) as typeof fetch });
  assert.equal(short.complete, false);
  const limited = await fetchCrmLeads(period, "test-key", { maxPages: 1, fetcher: (async () => json({ count: 1, data: [raw()] })) as typeof fetch });
  assert.equal(limited.complete, false);
  const malformed = await fetchCrmLeads(period, "test-key", { fetcher: (async () => json({ data: {} })) as typeof fetch });
  assert.equal(malformed.complete, false);
  const providerLimit = await fetchCrmLeads(period, "test-key", { fetcher: (async () => json({ data: [], details: "skip limit" })) as typeof fetch });
  assert.equal(providerLimit.complete, false);
});

test("handles rate limits, auth failure, network errors and aborts without leaking payloads", async () => {
  for (const status of [401, 403, 429, 500]) {
    const result = await fetchCrmLeads(period, "secret-token", { fetcher: (async () => json({ message: "secret-token" }, status)) as typeof fetch });
    assert.equal(result.complete, false);
    assert.equal(JSON.stringify(result).includes("secret-token"), false);
  }
  const network = await fetchCrmLeads(period, "secret-token", { fetcher: (async () => { throw new Error("secret-token"); }) as typeof fetch });
  assert.equal(network.complete, false);
  const aborted = await fetchCrmLeads(period, "secret-token", { timeoutMs: 5, fetcher: (async (_url, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  })) as typeof fetch });
  assert.match(aborted.warnings.join(), /tempo limite/);
});

test("CRM deadline also cancels time spent waiting for the request rate limit", async () => {
  await paceCrmRequest();
  let calls = 0;
  const report = await fetchCrmLeads(period, "test-key", { timeoutMs: 5, beforeRequest: paceCrmRequest,
    fetcher: (async () => { calls++; return json({ data: [] }); }) as typeof fetch });
  assert.equal(calls, 0);
  assert.equal(report.complete, false);
  assert.match(report.warnings.join(), /tempo limite/);
});

test("matches exact IDs at each level, deduplicates and retains paused historical attribution", () => {
  const crm = snapshot([raw("a"), raw("a"), raw("b"), raw("unmatched", { utm_campaign: "other", utm_term: null, utm_content: ` ${adId}x` }), raw("no-utm", { utm_source: null, utm_medium: null, utm_campaign: null, utm_term: null, utm_content: null })]);
  const report = attributeCrmLeads(crm, meta());
  assert.equal(report.summary.totalLeads, 4);
  assert.equal(report.summary.withUtms, 3);
  assert.equal(report.summary.campaigns, 2);
  assert.equal(report.summary.adsets, 2);
  assert.equal(report.summary.ads, 2);
  assert.equal(report.campaigns[0].crmLeads, 2);
  assert.equal(report.adsets[0].crmCpl, 50);
  assert.equal(report.ads[0].crmCpl, 50);
  assert.equal(report.summary.crmCpl, 50);
  assert.equal("leads" in report, false);
});

test("CPL is null with zero leads, incomplete data, invalid spend or mixed currencies", () => {
  assert.equal(calculateCpl(100, 0, true), null);
  assert.equal(calculateCpl(100, 2, false), null);
  assert.equal(calculateCpl(NaN, 2, true), null);
  assert.equal(calculateCpl(0, 2, true), 0);
  assert.equal(attributeCrmLeads({ ...snapshot(), complete: false }, meta()).ads[0].crmCpl, null);
  assert.equal(attributeCrmLeads(snapshot(), { ...meta(), complete: false }).ads[0].crmCpl, null);
  const mixed = meta(); mixed.accounts.push({ id: "act_2", currency: "USD", spend: 20 });
  const report = attributeCrmLeads(snapshot(), mixed);
  assert.equal(report.summary.spend, null);
  assert.equal(report.summary.crmCpl, null);
  assert.equal(report.ads[0].crmCpl, 100);
});

test("cache deduplicates concurrent loads, expires and evicts old ranges", async () => {
  const cached = createMarketingCache<number>(10, 1);
  let calls = 0;
  const load = async () => ++calls;
  assert.deepEqual(await Promise.all([cached("a", load), cached("a", load)]), [1, 1]);
  assert.equal(await cached("a", load), 1);
  await cached("b", load);
  assert.equal(await cached("a", load), 3);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(await cached("a", load), 4);
});

test("Meta catalog and insights retain all three IDs, spend, native results and historical ads", async () => {
  const result = await fetchMetaAttribution(period, "test-key", undefined, (async (input: URL) => {
    const path = input.pathname;
    if (path.endsWith("/me/adaccounts")) return json({ data: [{ id: "act_1", currency: "BRL" }] });
    if (path.endsWith("/campaigns")) return json({ data: [{ id: campaignId, name: "Campaign", status: "PAUSED" }] });
    if (path.endsWith("/adsets")) return json({ data: [{ id: setId, campaign_id: campaignId, status: "PAUSED" }] });
    if (path.endsWith("/ads")) return json({ data: [] });
    const level = input.searchParams.get("level");
    return json({ data: [{ campaign_id: campaignId, adset_id: setId, ad_id: adId, ad_name: "Historical", spend: "100", actions: [{ action_type: "lead", value: "5" }] }] });
  }) as typeof fetch);
  assert.equal(result.complete, true);
  assert.equal(result.ads[0].id, adId);
  assert.equal(result.ads[0].status, "HISTORICAL");
  assert.equal(result.adsets[0].campaignId, campaignId);
  assert.equal(result.ads[0].adsetId, setId);
  assert.equal(result.ads[0].spend, 100);
  assert.equal(result.ads[0].results, 5);
});

test("Meta errors and repeated pagination mark attribution incomplete", async () => {
  const failed = await fetchMetaAttribution(period, "secret-token", undefined, (async () => json({ error: { message: "secret-token" } }, 401)) as typeof fetch);
  assert.equal(failed.complete, false);
  assert.equal(JSON.stringify(failed).includes("secret-token"), false);
  const repeated = await fetchMetaAttribution(period, "test-key", undefined, (async () => json({ data: [], paging: { next: "next", cursors: { after: "same" } } })) as typeof fetch);
  assert.equal(repeated.complete, false);
});

test("flat lead list excludes missing and blank UTMs, retains unmatched UTMs, and exposes form answers without clicks", () => {
  const crm = snapshot([raw("matched"), raw("unknown", { utm_campaign: "unknown", utm_content: "unknown" }),
    raw("blank", { utm_source: " ", utm_medium: "", utm_campaign: null, utm_term: null, utm_content: null }),
    raw("organic", { utm_source: null, utm_medium: null, utm_campaign: null, utm_term: null, utm_content: null })]);
  const list = listMarketingLeads(crm, meta(), 0);
  assert.equal(list.total, 2);
  assert.equal(list.leads.find((lead) => lead.id === "matched")?.origin.ad, "Anúncio teste");
  assert.equal(list.leads.find((lead) => lead.id === "unknown")?.origin.ad, null);
  assert.equal(listMarketingLeads(crm, meta(), 0, "unknown").total, 0);
  assert.equal(listMarketingLeads(crm, meta(), 0, "Contato").total, 2);
  assert.equal(listMarketingLeads(crm, meta(), 1).leads.length, 0);
  assert.equal(listMarketingLeads(crm, meta(), 0, "", "matched").total, 1);
});

test("shared Meta reads deduplicate concurrent requests and normalize field order", async () => {
  let calls = 0;
  const client = createMarketingGraphClient((async () => { calls++; return json({ data: [{ id: "1" }] }); }) as typeof fetch);
  const [first, second] = await Promise.all([client("me/adaccounts", "test-key", { fields: "id,name" }), client("me/adaccounts", "test-key", { fields: "name,id" })]);
  assert.deepEqual(first, second);
  await client("me/adaccounts", "test-key", { fields: "id,name" });
  assert.equal(calls, 1);
});

test("Meta error 17 stops further requests for that token until cooldown expires", async () => {
  let calls = 0, now = Date.now();
  const client = createMarketingGraphClient((async () => { calls++; return calls === 1 ? json({ error: { code: 17, message: "secret-token" } }, 400) : json({ data: [] }); }) as typeof fetch, () => now);
  await assert.rejects(client("me/adaccounts", "test-key"), /limitou temporariamente/);
  await assert.rejects(client("act_1/insights", "test-key"), /limitou temporariamente/);
  assert.equal(calls, 1);
  now += 301000;
  await client("act_1/insights", "test-key");
  assert.equal(calls, 2);
});

test("campaign/ad filters are exact, intersect, and charts count every matching page", () => {
  const rows = Array.from({ length: 30 }, (_, i) => raw(`lead-${i}`, {
    "Faturamento mensal": i < 20 ? "Até R$ 10 mil" : "R$ 10 a 50 mil",
    "Já vende em marketplace?": i < 18 ? "Sim" : "Não",
  }));
  rows.push(raw("different", { utm_campaign: "999", utm_content: "888", "Faturamento mensal": "Acima de R$ 50 mil" }));
  const crm = snapshot(rows);
  const result = listMarketingLeads(crm, meta(), 0, "", "all", campaignId, adId);
  assert.equal(result.total, 30);
  assert.equal(result.leads.length, 25);
  assert.equal(result.charts.total, 30);
  assert.deepEqual(result.charts.revenue, [{ name: "Até 10k", value: 20 }, { name: "10–30k", value: 10 }]); // faixas normalizadas e em ordem
  assert.deepEqual(result.charts.marketplace, [{ name: "Sim", value: 18 }, { name: "Não", value: 12 }]);
  assert.equal(listMarketingLeads(crm, meta(), 1, "", "all", campaignId, adId).charts.total, 30);
  assert.equal(listMarketingLeads(crm, meta(), 0, "", "all", campaignId, "888").total, 0);
  assert.equal(listMarketingLeads(crm, meta(), 0, "", "all", `${campaignId}0`).total, 0);
  assert.equal(result.filters.campaigns.length, 2);
  assert.deepEqual(result.filters.ads.map((item) => item.id), [adId]);
  assert.equal(result.filteredMetrics.spend, 100);
  assert.equal(result.filteredMetrics.crmCpl, 100 / 30);
  assert.equal(listMarketingLeads(crm, meta(), 0, "Contato", "all", campaignId).filteredMetrics.crmCpl, null);
});

test("unanswered commercial fields stay unknown and marketplace goals are not current sales", () => {
  const lead = normalizeCrmLead(raw())!;
  lead.commercial = [{ label: "Qual seu objetivo no marketplace?", value: "Quero vender" }, { label: "Quer vender no marketplace?", value: "Sim" }];
  assert.deepEqual(leadCommercialProfile(lead), { revenue: "Não informado", marketplace: "Não informado" });
  lead.commercial.push({ label: "Você já vende no Mercado Livre?", value: "Ainda não" });
  assert.equal(leadCommercialProfile(lead).marketplace, "Não");
  lead.commercial[2].value = "Sim, no Mercado Livre";
  assert.equal(leadCommercialProfile(lead).marketplace, "Sim");
  const report = listMarketingLeads({ ...snapshot(), leads: [lead], complete: false }, meta(), 0);
  assert.equal(report.charts.complete, false);
  assert.equal(report.charts.revenue[0].name, "Não informado");
  assert.equal(report.filteredMetrics.crmCpl, null);
});

test("marketplace and multiple revenue checkbox selections combine before counts, charts and pagination", () => {
  const crm = snapshot([
    raw("a", { "Faturamento mensal": "Até R$ 10 mil", "Já vende em marketplace?": "Sim" }),
    raw("b", { "Faturamento mensal": "R$ 10 a 50 mil", "Já vende em marketplace?": "Sim" }),
    raw("c", { "Faturamento mensal": "Acima de R$ 50 mil", "Já vende em marketplace?": "Sim" }),
    raw("d", { "Faturamento mensal": "Até R$ 10 mil", "Já vende em marketplace?": "Não" }),
  ]);
  const list = listMarketingLeads(crm, meta(), 0, "", "all", "", "", "Sim", ["Até 10k", "10–30k"]);
  assert.equal(list.total, 2);
  assert.equal(list.charts.total, 2);
  assert.deepEqual(list.charts.marketplace, [{ name: "Sim", value: 2 }]);
  assert.equal(list.filters.revenues.length, 3, "other available checkbox choices remain selectable");
  assert.equal(list.filteredMetrics.crmCpl, null);
  assert.equal(listMarketingLeads(crm, meta(), 0, "", "all", "", "", "Não", []).total, 1);
  assert.equal(listMarketingLeads(crm, meta(), 0, "", "all", "", "", "all", []).total, 4);
});

test("lead arrival is formatted in Brasilia even across a UTC date boundary", () => {
  assert.match(brasiliaDateTime("2026-10-28T01:15:00.000Z"), /27\/10\/2026.*22:15/);
});

test("Meta billing balance is never presented as cash or prepaid funds", () => {
  const prepaid = normalizeMetaFunds({ id: "act_1", currency: "BRL", is_prepay_account: true, balance: "50000", amount_spent: "30000", spend_cap: "100000" });
  assert.equal(prepaid.availableFunds, null);
  assert.equal(prepaid.amountDue, null);
  assert.equal(prepaid.remainingLimit, 700);
  const postpaid = normalizeMetaFunds({ currency: "BRL", is_prepay_account: false, balance: "12345", spend_cap: "0" });
  assert.equal(postpaid.amountDue, 123.45);
  assert.equal(postpaid.availableFunds, null);
  assert.equal(postpaid.remainingLimit, null);
  const missing = normalizeMetaFunds({ balance: "10000" });
  assert.equal(missing.amountDue, null);
  assert.equal(missing.spendCap, null);
  assert.equal(normalizeMetaFunds({ currency: "BRL", is_prepay_account: false, balance: "invalid" }).amountDue, null);
});

test("financial query returns only minimized account amounts and safe provider errors", async () => {
  const result = await fetchMetaAccountFunds("fake-secret", undefined, async (path) => path === "me/adaccounts" ? { data: [{ id: "act_1" }] } :
    { id: "act_1", name: "Conta teste", currency: "BRL", is_prepay_account: false, balance: "5000", funding_source_details: { display_string: "sensitive-card-data" } });
  assert.equal(result.accounts[0].amountDue, 50);
  assert.equal(result.complete, true);
  assert.equal(JSON.stringify(result).includes("sensitive-card-data"), false);
  const prepaid = await fetchMetaAccountFunds("fake-secret", "1", async () => ({ id: "act_1", name: "Pré-paga", currency: "BRL", is_prepay_account: true, funding_source_details: { display_string: "Saldo disponível (R$1.234,56 BRL)" } }));
  assert.equal(prepaid.accounts[0].availableFunds, 1234.56);
  assert.equal(prepaid.complete, true);
  assert.equal(JSON.stringify(prepaid).includes("R$1.234"), false);
  const failed = await fetchMetaAccountFunds("fake-secret", undefined, async () => { throw new Error("fake-secret"); });
  assert.equal(failed.complete, false);
  assert.equal(JSON.stringify(failed).includes("fake-secret"), false);
});

test("período no horário de Brasília: lead das 21h51 do dia 02 entra em 01/11–02/11", () => {
  const b = periodBoundsUtc({ since: "2026-11-01", until: "2026-11-02" });
  assert.equal(b.from, "2026-11-01T03:00:00.000Z");
  assert.equal(b.to, "2026-11-03T02:59:59.999Z");
  const laerte = "2026-11-03T00:51:31.134Z"; // 02/11 21:51 em Brasília
  assert.ok(laerte >= b.from && laerte <= b.to);
  assert.ok(!("2026-11-01T02:30:00.000Z" >= b.from)); // 31/10 23:30 em Brasília fica fora
});
