import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { attributeCrmLeads, parseMarketingPeriod, listMarketingLeads, type Period } from "../services/marketingLeadsService";
import { fetchMetaAccountFunds } from "../services/marketingFundsService";
import { marketingStore } from "../services/marketingStore";
import { instagramAccountStats, marketingIncremental, metaGraph } from "../services/marketingIncremental";
import { supabase } from "../config/supabase";
import { buildSummary, previousPeriod } from "../services/marketingSummary";

const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
const readError = (res: any) => res.status(503).json({ error: "Não foi possível ler os dados de Marketing agora." });
const syncError = (res: any) => res.status(503).json({ error: "Não foi possível atualizar agora. Os dados já salvos foram preservados." });

const FUNDS_TTL_MS = 60 * 60_000;
const REFRESH_TABS = ["overview", "ads", "instagram", "leads", "funds"] as const;
type Tab = (typeof REFRESH_TABS)[number];

/** Segundos até poder atualizar a aba de novo (1 atualização por minuto, controlado no servidor). */
async function refreshAvailableIn(tab: Tab): Promise<number> {
  try {
    const { data } = await supabase.from("marketing_sync_runs").select("status, started_at, finished_at").eq("resource_key", `refresh:${tab}`).order("started_at", { ascending: false }).limit(1);
    const last = data?.[0];
    if (!last) return 0;
    if (last.status === "running") return 60;
    const done = Date.parse(last.finished_at || last.started_at);
    return Math.max(0, Math.ceil((done + 60_000 - Date.now()) / 1000));
  } catch { return 0; }
}

async function ensureFunds(force = false) {
  const saved = await marketingStore.snapshot(FUNDS_KEY);
  const stale = !saved || Date.now() - Date.parse(String(saved.fetchedAt)) > FUNDS_TTL_MS;
  const token = process.env.INST_API_KEY_KAUE?.trim();
  if ((!stale && !force) || !token) return saved;
  const run = await marketingStore.claim(FUNDS_KEY);
  if (!run) return saved;
  try {
    const payload = await fetchMetaAccountFunds(token, process.env.META_AD_ACCOUNT_ID?.trim(), metaGraph);
    await marketingStore.saveSnapshot(run, FUNDS_KEY, "funds", payload, payload.complete);
    return await marketingStore.snapshot(FUNDS_KEY);
  } catch { await marketingStore.fail(run).catch(() => {}); return saved; }
}

// v2: invalida as cópias salvas antes da correção de 28/10.
const FUNDS_KEY = "funds:accounts:v2";
const followerHistory = {
  async save(profileId: string, day: string, followers: number) {
    await supabase.from("marketing_instagram_followers").upsert({ profile_id: profileId, day, followers, fetched_at: new Date().toISOString() }, { onConflict: "profile_id,day" });
  },
  async read(profileId: string, since: string, until: string) {
    const { data } = await supabase.from("marketing_instagram_followers").select("day, followers").eq("profile_id", profileId).gte("day", since).lte("day", until).order("day");
    return (data || []).map((r: any) => ({ day: String(r.day), followers: Number(r.followers) }));
  },
};

/** Números da conta do Instagram por período, guardados no banco (hoje: 15 min; passado: 1 dia). */
async function igAccount(period: Period, profiles: Array<{ id: string; username: string }>, force: boolean) {
  const token = process.env.ACESS_TOKEN_INST?.trim();
  const out: any[] = [];
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const ttl = period.until >= today ? 15 * 60_000 : 24 * 3_600_000;
  for (const profile of profiles) {
    const key = `ig-account:v2:${profile.id}:${period.since}:${period.until}`;
    try {
      const saved = await marketingStore.snapshot(key);
      const fresh = saved && Date.now() - Date.parse(String(saved.fetchedAt)) < ttl;
      if ((fresh && !force) || !token) { if (saved) out.push({ ...(saved.payload as object), username: profile.username }); continue; }
      const run = await marketingStore.claim(key);
      if (!run) { if (saved) out.push({ ...(saved.payload as object), username: profile.username }); continue; }
      const stats = await instagramAccountStats(profile.id, token, period, followerHistory);
      await marketingStore.saveSnapshot(run, key, "overview", { profileId: profile.id, ...stats }, true, period);
      out.push({ profileId: profile.id, username: profile.username, ...stats });
    } catch { /* mantém o que tiver */ }
  }
  return out;
}

async function overviewPayload(period: Period, view: string, force = false) {
  const wantsAds = view !== "instagram", wantsInstagram = view !== "ads";
  const [metaFill, igFill] = await Promise.all([
    wantsAds ? marketingIncremental.ensureMeta(period, force) : Promise.resolve({ warnings: [] as string[], fetchedDays: 0 }),
    wantsInstagram ? marketingIncremental.ensureInstagram(period, force) : Promise.resolve({ warnings: [] as string[], fetchedDays: 0, profiles: [] as Array<{ id: string; username: string }> }),
  ]);
  const [meta, instagram] = await Promise.all([
    wantsAds ? marketingIncremental.readMeta(period) : Promise.resolve({ accounts: [], campaigns: [], adsets: [], ads: [], complete: true, updatedAt: null }),
    wantsInstagram ? marketingIncremental.readInstagram(period) : Promise.resolve([]),
  ]);
  let instagramAccount: any[] = [];
  if (wantsInstagram) instagramAccount = await igAccount(period, (igFill as any).profiles || [], force);
  const usernames = [...new Set([...(igFill as any).profiles?.map((p: any) => p.username) || [], ...instagram.map((p) => p.username)])];
  return { ...period, accounts: meta.accounts, campaigns: meta.campaigns, adsets: meta.adsets, ads: meta.ads, instagram, instagramAccount,
    errors: [...metaFill.warnings, ...igFill.warnings], updatedAt: meta.updatedAt || null,
    diagnostics: { adAccountsFound: meta.accounts.length, instagramProfilesFound: usernames.length, instagramUsernames: usernames,
      instagramHint: wantsInstagram && !usernames.length ? "Defina META_INSTAGRAM_ACCOUNT_ID no backend se o token não permitir descoberta automática." : null } };
}

router.get("/account-funds", async (_req, res) => {
  try {
    const saved = await ensureFunds();
    return res.json(saved ? { ...saved.payload as object, source: "database", savedAt: saved.fetchedAt, updatedAt: saved.fetchedAt, refreshAvailableIn: await refreshAvailableIn("funds") } :
      { accounts: [], warnings: ["Meta Ads não configurada ou indisponível."], fetchedAt: null, updatedAt: null, source: "database", refreshAvailableIn: await refreshAvailableIn("funds") });
  } catch { return readError(res); }
});

router.get("/leads", async (req, res) => {
  let period: Period;
  try { period = parseMarketingPeriod(req.query); }
  catch { return res.status(400).json({ error: "Selecione um período válido de até 366 dias." }); }
  const adId = req.query.adId, campaignId = req.query.campaignId, page = Number(req.query.page ?? 0);
  const idList = /^\d{1,40}(,\d{1,40}){0,199}$/;
  if (adId !== undefined && (typeof adId !== "string" || !idList.test(adId))) return res.status(400).json({ error: "Identificador de anúncio inválido." });
  if (campaignId !== undefined && (typeof campaignId !== "string" || !idList.test(campaignId))) return res.status(400).json({ error: "Identificador de campanha inválido." });
  if (!Number.isInteger(page) || page < 0 || page > 10000) return res.status(400).json({ error: "Página inválida." });
  const search = typeof req.query.search === "string" ? req.query.search.slice(0, 120) : "";
  const source = req.query.source ?? "all", marketplace = req.query.marketplace ?? "all";
  if (!["all", "matched", "unmatched"].includes(String(source))) return res.status(400).json({ error: "Filtro de origem inválido." });
  const marketplaces = String(marketplace).split(",");
  if (!marketplaces.every((m) => ["all", "Sim", "Não", "Não informado"].includes(m))) return res.status(400).json({ error: "Filtro de marketplace inválido." });
  let revenues: string[] = [];
  try {
    if (req.query.revenues !== undefined) {
      if (typeof req.query.revenues !== "string") throw new Error();
      revenues = JSON.parse(req.query.revenues);
      if (!Array.isArray(revenues) || revenues.length > 100 || revenues.some((value) => typeof value !== "string" || value.length > 500)) throw new Error();
    }
  } catch { return res.status(400).json({ error: "Filtro de faturamento inválido." }); }
  try {
    const [crmFill, metaFill] = await Promise.all([marketingIncremental.ensureCrm(period), marketingIncremental.ensureMeta(period)]);
    const [crm, meta] = await Promise.all([marketingIncremental.readCrm(period), marketingIncremental.metaSnapshot(period)]);
    crm.warnings.push(...crmFill.warnings); meta.warnings.push(...metaFill.warnings);
    const extra = { updatedAt: crm.fetchedAt, refreshAvailableIn: await refreshAvailableIn("leads"), source: "database" };
    const report = attributeCrmLeads(crm, meta);
    if (typeof adId === "string" && req.query.list !== "true") {
      const wanted = adId.split(",");
      const matching = crm.leads.filter((lead) => wanted.includes(lead.utms.utm_content || "")).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return res.json({ ...period, leads: matching.slice(page * 25, (page + 1) * 25), page, pageSize: 25, total: matching.length,
        hasMore: (page + 1) * 25 < matching.length, complete: crm.complete, warnings: crm.warnings, fetchedAt: crm.fetchedAt, ...extra });
    }
    if (req.query.list === "true") return res.json({ ...period,
      ...listMarketingLeads(crm, meta, page, search, String(source), typeof campaignId === "string" ? campaignId.split(",") : [], typeof adId === "string" ? adId.split(",") : [], marketplaces, revenues),
      summary: report.summary, complete: crm.complete, crmComplete: crm.complete, metaComplete: meta.complete, warnings: report.warnings, fetchedAt: crm.fetchedAt, ...extra });
    return res.json({ ...period, ...report, ...extra });
  } catch { return readError(res); }
});

router.get("/overview", async (req, res) => {
  let period: Period;
  const view = String(req.query.view || "overview");
  if (!["overview", "ads", "instagram"].includes(view)) return res.status(400).json({ error: "Visão inválida." });
  try { period = parseMarketingPeriod(req.query); } catch { return res.status(400).json({ error: "Período inválido." }); }
  try {
    return res.json({ ...(await overviewPayload(period, view)), source: "database", refreshAvailableIn: await refreshAvailableIn(view as Tab) });
  } catch { return readError(res); }
});

async function metaDaily(since: string, until: string) {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("marketing_meta_daily").select("day, spend, actions").eq("level", "account").gte("day", since).lte("day", until).range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []).map((r: any) => ({ day: String(r.day), spend: Number(r.spend || 0), actions: r.actions || {} })));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

/** Visão geral: tudo junto para "bater o olho" (KPIs com variação e séries por dia). */
router.get("/summary", async (req, res) => {
  let period: Period;
  try { period = parseMarketingPeriod(req.query); } catch { return res.status(400).json({ error: "Período inválido." }); }
  try {
    const prev = previousPeriod(period.since, period.until);
    const [overview, crmFill] = await Promise.all([overviewPayload(period, "overview"), marketingIncremental.ensureCrm(period)]);
    const [meta, metaPrev, crm, crmPrev, postsPrev, fundsSaved] = await Promise.all([
      metaDaily(period.since, period.until), metaDaily(prev.since, prev.until),
      marketingIncremental.readCrm(period), marketingIncremental.readCrm(prev),
      marketingIncremental.readInstagram(prev as Period), ensureFunds(),
    ]);
    const posts = (overview.instagram as any[]).flatMap((p) => p.posts);
    const ig = (overview as any).instagramAccount?.[0] || null;
    const fundsAcc = (fundsSaved?.payload as any)?.accounts?.[0] || null;
    const leadCampaigns = (overview.campaigns as any[]).filter((c) => c.resultType?.includes("lead") && c.results >= 3 && c.costPerResult != null).sort((a, b) => a.costPerResult - b.costPerResult);
    const summary = buildSummary({
      since: period.since, until: period.until, meta, metaPrev, leads: crm.leads, leadsPrev: crmPrev.leads,
      posts, postsPrev: (postsPrev as any[]).reduce((t, p) => t + p.posts.length, 0),
      followers: { current: ig?.followers ?? null, net: ig?.net ?? null, gainedByDay: ig?.gainedByDay ?? null },
      funds: fundsAcc ? { available: fundsAcc.availableFunds ?? null, remainingLimit: fundsAcc.remainingLimit ?? null, currency: fundsAcc.currency ?? "BRL" } : null,
      bestCampaign: leadCampaigns[0] ? { name: leadCampaigns[0].name, cpl: leadCampaigns[0].costPerResult } : null,
    });
    return res.json({ ...summary, warnings: [...overview.errors, ...crmFill.warnings], updatedAt: overview.updatedAt, source: "database", refreshAvailableIn: await refreshAvailableIn("overview" as Tab) });
  } catch { return readError(res); }
});

/** "Atualizar" da aba: rebusca o período inteiro na API, no máximo 1 vez por minuto por aba. */
router.post("/refresh", async (req, res) => {
  const input = req.body || {};
  const tab = String(input.tab || "") as Tab;
  if (!REFRESH_TABS.includes(tab)) return res.status(400).json({ error: "Aba inválida." });
  let period: Period | null = null;
  if (tab !== "funds") {
    try { period = parseMarketingPeriod(input); } catch { return res.status(400).json({ error: "Período inválido." }); }
  }
  let run: string | null = null;
  try {
    run = await marketingStore.claim(`refresh:${tab}`);
    if (!run) {
      const wait = await refreshAvailableIn(tab);
      return res.status(429).json({ error: `Atualização recente. Tente de novo em ${wait || 60} s.`, refreshAvailableIn: wait || 60 });
    }
    if (tab === "funds") await ensureFunds(true);
    else if (tab === "leads") await Promise.all([marketingIncremental.ensureCrm(period!, true), marketingIncremental.ensureMeta(period!, true)]);
    else if (tab === "overview") await Promise.all([overviewPayload(period!, tab, true), marketingIncremental.ensureCrm(period!, true)]);
    else await overviewPayload(period!, tab, true);
    await supabase.from("marketing_sync_runs").update({ status: "complete", finished_at: new Date().toISOString() }).eq("id", run);
    return res.json({ ok: true, refreshAvailableIn: 60 });
  } catch {
    if (run) await marketingStore.fail(run).catch(() => {});
    return syncError(res);
  }
});

export default router;
