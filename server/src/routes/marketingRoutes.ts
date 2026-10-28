import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { attributeCrmLeads, createMarketingCache, credentialKey, fetchCrmLeads, paceCrmRequest, parseMarketingPeriod, listMarketingLeads, type Period } from "../services/marketingLeadsService";
import { fetchMetaAttribution } from "../services/marketingMetaAttributionService";
import { marketingGraph, MarketingMetaError } from "../services/marketingGraphService";
import { fetchMetaAccountFunds } from "../services/marketingFundsService";
import { marketingStore, periodKey } from "../services/marketingStore";

const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
const crmCache = createMarketingCache<Awaited<ReturnType<typeof fetchCrmLeads>>>();
const metaCache = createMarketingCache<Awaited<ReturnType<typeof fetchMetaAttribution>>>(300000);
const fundsCache = createMarketingCache<Awaited<ReturnType<typeof fetchMetaAccountFunds>>>(300000);
const readError = (res: any) => res.status(503).json({ error: "Não foi possível ler os dados salvos no banco de desenvolvimento." });
const syncError = (res: any) => res.status(503).json({ error: "Não foi possível concluir a sincronização. Os dados já salvos foram preservados." });

router.get("/account-funds", async (_req, res) => {
  try {
    const saved = await marketingStore.snapshot("funds:accounts");
    return res.json(saved ? { ...saved.payload as object, source: "database", needsSync: false, savedAt: saved.fetchedAt } :
      { accounts: [], warnings: [], note: "Nenhuma consulta financeira sincronizada.", fetchedAt: null, needsSync: true, source: "database" });
  } catch { return readError(res); }
});
router.post("/account-funds/sync", async (_req, res) => {
  const token = process.env.INST_API_KEY_KAUE?.trim();
  if (!token) return res.status(503).json({ error: "Integração Meta Ads não configurada no backend." });
  const account = process.env.META_AD_ACCOUNT_ID?.trim();
  let run: string | null = null;
  try {
    run = await marketingStore.claim("funds:accounts");
    if (!run) return res.status(409).json({ error: "Sincronização em andamento ou recente. Aguarde um minuto." });
    const payload = await fundsCache(`${credentialKey(token)}:${account || ""}`, () => fetchMetaAccountFunds(token, account));
    await marketingStore.saveSnapshot(run, "funds:accounts", "funds", payload, payload.complete);
    return res.json({ ...payload, source: "database", needsSync: false });
  } catch { if (run) await marketingStore.fail(run).catch(() => {}); return syncError(res); }
});

router.post("/leads/sync", async (req, res) => {
  let period: Period;
  try { period = parseMarketingPeriod(req.body || req.query); }
  catch { return res.status(400).json({ error: "Selecione um período válido de até 366 dias." }); }
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return res.status(503).json({ error: "Integração Datacrazy não configurada no backend." });
  const token = process.env.INST_API_KEY_KAUE?.trim();
  const account = process.env.META_AD_ACCOUNT_ID?.trim();
  let run: string | null = null;
  try {
    run = await marketingStore.claim(periodKey("leads", period));
    if (!run) return res.status(409).json({ error: "Sincronização em andamento ou recente. Aguarde um minuto." });
    const range = `${period.since}:${period.until}`;
    const [crm, meta] = await Promise.all([
      crmCache(`${credentialKey(key)}:${range}`, () => fetchCrmLeads(period, key, { beforeRequest: paceCrmRequest })),
      token ? metaCache(`${credentialKey(token)}:${account || ""}:${range}`, () => fetchMetaAttribution(period, token, account)) :
        Promise.resolve({ accounts: [], campaigns: [], adsets: [], ads: [], complete: false, warnings: ["Integração Meta Ads não configurada."] }),
    ]);
    await marketingStore.saveLeads(run, period, crm, meta);
    return res.json({ complete: crm.complete && meta.complete, warnings: [...crm.warnings, ...meta.warnings], fetchedAt: crm.fetchedAt, source: "database" });
  } catch { if (run) await marketingStore.fail(run).catch(() => {}); return syncError(res); }
});

router.get("/leads", async (req, res) => {
  let period: Period;
  try { period = parseMarketingPeriod(req.query); }
  catch { return res.status(400).json({ error: "Selecione um período válido de até 366 dias." }); }
  const adId = req.query.adId, campaignId = req.query.campaignId, page = Number(req.query.page ?? 0);
  if (adId !== undefined && (typeof adId !== "string" || !/^\d{1,40}$/.test(adId))) return res.status(400).json({ error: "Identificador de anúncio inválido." });
  if (campaignId !== undefined && (typeof campaignId !== "string" || !/^\d{1,40}$/.test(campaignId))) return res.status(400).json({ error: "Identificador de campanha inválido." });
  if (!Number.isInteger(page) || page < 0 || page > 10000) return res.status(400).json({ error: "Página inválida." });
  const search = typeof req.query.search === "string" ? req.query.search.slice(0, 120) : "";
  const source = req.query.source ?? "all", marketplace = req.query.marketplace ?? "all";
  if (!["all", "matched", "unmatched"].includes(String(source))) return res.status(400).json({ error: "Filtro de origem inválido." });
  if (!["all", "Sim", "Não", "Não informado"].includes(String(marketplace))) return res.status(400).json({ error: "Filtro de marketplace inválido." });
  let revenues: string[] = [];
  try {
    if (req.query.revenues !== undefined) {
      if (typeof req.query.revenues !== "string") throw new Error();
      revenues = JSON.parse(req.query.revenues);
      if (!Array.isArray(revenues) || revenues.length > 100 || revenues.some((value) => typeof value !== "string" || value.length > 500)) throw new Error();
    }
  } catch { return res.status(400).json({ error: "Filtro de faturamento inválido." }); }
  try {
    const { crm, meta, needsSync } = await marketingStore.loadLeads(period);
    const report = attributeCrmLeads(crm, meta);
    if (typeof adId === "string" && req.query.list !== "true") {
      const matching = crm.leads.filter((lead) => lead.utms.utm_content === adId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return res.json({ ...period, leads: matching.slice(page * 25, (page + 1) * 25), page, pageSize: 25, total: matching.length,
        hasMore: (page + 1) * 25 < matching.length, complete: crm.complete, warnings: crm.warnings, fetchedAt: crm.fetchedAt, needsSync, source: "database" });
    }
    if (req.query.list === "true") return res.json({ ...period,
      ...listMarketingLeads(crm, meta, page, search, String(source), typeof campaignId === "string" ? campaignId : "", typeof adId === "string" ? adId : "", String(marketplace), revenues),
      summary: report.summary, complete: crm.complete, crmComplete: crm.complete, metaComplete: meta.complete, warnings: report.warnings, fetchedAt: crm.fetchedAt, needsSync, source: "database" });
    return res.json({ ...period, ...report, needsSync, source: "database" });
  } catch { return readError(res); }
});

router.get("/overview", async (req, res) => {
  let period: Period;
  const view = String(req.query.view || "overview");
  if (!["overview", "ads", "instagram"].includes(view)) return res.status(400).json({ error: "Visão inválida." });
  try { period = parseMarketingPeriod(req.query); } catch { return res.status(400).json({ error: "Período inválido." }); }
  try {
    const saved = await marketingStore.snapshot(periodKey(`overview:${view}`, period));
    return res.json(saved ? { ...saved.payload as object, source: "database", needsSync: false, fetchedAt: saved.fetchedAt } :
      { ...period, accounts: [], campaigns: [], adsets: [], ads: [], instagram: [], errors: [], diagnostics: { adAccountsFound: 0, instagramProfilesFound: 0, instagramUsernames: [], instagramHint: null }, needsSync: true, source: "database" });
  } catch { return readError(res); }
});
router.post("/overview/sync", async (req, res) => {
  let period: Period;
  const input = req.body || req.query, view = String(input.view || "overview");
  if (!["overview", "ads", "instagram"].includes(view)) return res.status(400).json({ error: "Visão inválida." });
  try { period = parseMarketingPeriod(input); } catch { return res.status(400).json({ error: "Período inválido." }); }
  let run: string | null = null;
  try {
    const key = periodKey(`overview:${view}`, period);
    run = await marketingStore.claim(key);
    if (!run) return res.status(409).json({ error: "Sincronização em andamento ou recente. Aguarde um minuto." });
    const payload = await fetchOverview(period, view);
    await marketingStore.saveSnapshot(run, key, "overview", payload, !payload.errors.length, period);
    return res.json({ ...payload, needsSync: false, source: "database" });
  } catch { if (run) await marketingStore.fail(run).catch(() => {}); return syncError(res); }
});

const GRAPH_VERSION = "v24.0";
type Row = Record<string, any>;
const numeric = (value: unknown) => Number(value || 0);
const outcomes = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_conversion.messaging_conversation_started_7d", "onsite_conversion.total_messaging_connection", "link_click", "purchase"];
function resultFor(actions: Row[] = []) {
  // Prioritiza leads. Outros objetivos são identificados explicitamente pelo tipo de ação.
  for (const type of outcomes) {
    const action = actions.find((item) => item.action_type === type);
    if (action) return { count: numeric(action.value), type };
  }
  return { count: 0, type: null };
}
async function graph(path: string, token: string, params: Record<string, string> = {}) {
  return marketingGraph(path, token, params);
}
async function collect(path: string, token: string, params: Record<string, string>, maxPages = 20): Promise<Row[]> {
  const items: Row[] = [];
  let after: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const data = await graph(path, token, { limit: "100", ...params, ...(after ? { after } : {}) });
    items.push(...(data.data || []));
    if (!data.paging?.next || !data.paging?.cursors?.after || data.paging.cursors.after === after) break;
    after = data.paging.cursors.after;
  }
  return items;
}
async function discoverInstagram(token: string, warnings: string[]) {
  const profiles = new Map<string, { id: string; username: string }>();
  const configured = process.env.META_INSTAGRAM_ACCOUNT_ID?.trim();
  // Se o ID foi configurado, consultar somente o perfil do Kaue com o token do Instagram.
  if (configured) return [{ id: configured, username: configured }];
  // Token de Instagram Login pode responder /me diretamente e não oferecer /me/accounts.
  try {
    const me = await graph("me", token, { fields: "id,username" });
    if (me.username && me.id) profiles.set(String(me.id), { id: String(me.id), username: me.username });
  } catch { /* token pode ser de Facebook Login */ }
  try {
    const pages = await collect("me/accounts", token, { fields: "id,name,instagram_business_account{id,username},connected_instagram_account{id,username}" }, 5);
    for (const page of pages) {
      const ig = page.instagram_business_account || page.connected_instagram_account;
      if (ig?.id) profiles.set(String(ig.id), { id: String(ig.id), username: ig.username || String(ig.id) });
    }
  } catch (err) {
    if (profiles.size === 0) warnings.push("Instagram: não foi possível descobrir o perfil por /me ou pelas Páginas vinculadas. Confira as permissões e o vínculo com a Página.");
  }
  // IDs de Instagram e contas de anúncio opcionais, sem nunca colocar o token no navegador.
  return [...profiles.values()];
}
async function fetchOverview(period: Period, view: string) {
  const wantsAds = view !== "instagram";
  const wantsInstagram = view !== "ads";
  const adsToken = process.env.INST_API_KEY_KAUE?.trim();
  const instagramToken = process.env.ACESS_TOKEN_INST?.trim();
  if (!adsToken && !instagramToken) throw new Error("Meta integration not configured");
  const { since, until } = period;
  const warnings: string[] = [];
  const accounts: Row[] = [];
  const campaigns: Row[] = [];
  const adsets: Row[] = [];
  const ads: Row[] = [];
  const instagram: Row[] = [];
  const range = JSON.stringify({ since, until });
  const metrics = "spend,actions,impressions,clicks";
  let accountList: Row[] = [];
  if (adsToken && wantsAds) try {
    accountList = await collect("me/adaccounts", adsToken, { fields: "id,name,currency" }, 5);
  } catch (error) {
    warnings.push(error instanceof MarketingMetaError ? error.message : "Meta Ads: não foi possível descobrir contas de anúncios. Verifique ads_read e o acesso da credencial.");
    console.error("[Marketing] Descoberta Ads:", error instanceof Error ? error.message : error);
  }
  if (!adsToken && wantsAds) warnings.push("Meta Ads: INST_API_KEY_KAUE não configurada.");
  const configuredAds = adsToken && wantsAds ? process.env.META_AD_ACCOUNT_ID?.trim() : undefined;
  if (configuredAds && !accountList.some((a) => a.id === configuredAds || a.id === `act_${configuredAds}`)) {
    accountList.push({ id: configuredAds.startsWith("act_") ? configuredAds : `act_${configuredAds}`, name: "Conta configurada", currency: "BRL" });
  }
  for (const account of accountList) {
    const accountId = String(account.id);
    try {
      const [summary, campaignRows, adsetRows, adRows, campaignInsights, setInsights, adInsights] = await Promise.all([
        collect(`${accountId}/insights`, adsToken!, { fields: metrics, time_range: range, level: "account" }, 2),
        collect(`${accountId}/campaigns`, adsToken!, { fields: "id,name,effective_status,status,daily_budget,lifetime_budget" }),
        collect(`${accountId}/adsets`, adsToken!, { fields: "id,name,campaign_id,effective_status,status,daily_budget,lifetime_budget" }),
        collect(`${accountId}/ads`, adsToken!, { fields: "id,name,adset_id,campaign_id,effective_status,status" }),
        collect(`${accountId}/insights`, adsToken!, { fields: "campaign_id,campaign_name," + metrics, level: "campaign", time_range: range }),
        collect(`${accountId}/insights`, adsToken!, { fields: "campaign_id,adset_id,adset_name," + metrics, level: "adset", time_range: range }),
        collect(`${accountId}/insights`, adsToken!, { fields: "campaign_id,adset_id,ad_id,ad_name," + metrics, level: "ad", time_range: range }),
      ]);
      const summarize = (row?: Row) => {
        const spend = numeric(row?.spend);
        const result = resultFor(row?.actions || []);
        return { spend, results: result.count, resultType: result.type, costPerResult: result.count > 0 ? spend / result.count : null,
          impressions: numeric(row?.impressions), clicks: numeric(row?.clicks) };
      };
      const index = (rows: Row[], key: string) => new Map(rows.map((item) => [String(item[key]), item]));
      const ci = index(campaignInsights, "campaign_id"), si = index(setInsights, "adset_id"), ai = index(adInsights, "ad_id");
      const base = { accountId, account: account.name, currency: account.currency || "BRL" };
      const aggregate = summary.reduce((acc, item) => ({ spend: acc.spend + numeric(item.spend), actions: [...acc.actions, ...(item.actions || [])] }), { spend: 0, actions: [] as Row[] });
      accounts.push({ ...base, ...summarize(aggregate) });
      campaigns.push(...campaignRows.map((item) => ({ ...base, id: item.id, name: item.name, status: item.effective_status || item.status,
        budget: item.daily_budget ? numeric(item.daily_budget) / 100 : null, ...summarize(ci.get(String(item.id))) })));
      adsets.push(...adsetRows.map((item) => ({ ...base, id: item.id, campaignId: item.campaign_id, name: item.name, status: item.effective_status || item.status,
        budget: item.daily_budget ? numeric(item.daily_budget) / 100 : null, ...summarize(si.get(String(item.id))) })));
      ads.push(...adRows.map((item) => ({ ...base, id: item.id, campaignId: item.campaign_id, adsetId: item.adset_id, name: item.name,
        status: item.effective_status || item.status, ...summarize(ai.get(String(item.id))) })));
    } catch (error) {
      console.error("[Marketing] Conta de Ads:", accountId, error instanceof Error ? error.message : error);
      warnings.push(error instanceof MarketingMetaError ? error.message : `Não foi possível consultar todas as métricas da conta ${account.name}.`);
    }
  }
  const profiles = instagramToken && wantsInstagram ? await discoverInstagram(instagramToken, warnings) : [];
  if (!instagramToken && wantsInstagram) warnings.push("Instagram: ACESS_TOKEN_INST não configurado.");
  for (const profile of profiles) {
    try {
      const media = await collect(`${profile.id}/media`, instagramToken!, { fields: "id,caption,media_type,timestamp,permalink,like_count,comments_count" }, 20);
      const posts = media.filter((m) => m.timestamp && m.timestamp.slice(0, 10) >= since && m.timestamp.slice(0, 10) <= until);
      instagram.push({ id: profile.id, username: profile.username, posts: posts.map((post) => ({ id: post.id, caption: post.caption || "",
        type: post.media_type, date: post.timestamp, permalink: post.permalink, likes: numeric(post.like_count), comments: numeric(post.comments_count) })) });
    } catch (error) {
      console.error("[Marketing] Instagram:", profile.id, error instanceof Error ? error.message : error);
      warnings.push(`Instagram @${profile.username}: publicações indisponíveis. Verifique acesso de leitura e conta profissional.`);
    }
  }
  return { since, until, accounts, campaigns, adsets, ads, instagram, errors: warnings,
    diagnostics: { adAccountsFound: accountList.length, instagramProfilesFound: profiles.length, instagramUsernames: profiles.map((p) => p.username),
      instagramHint: profiles.length === 0 ? "Defina META_INSTAGRAM_ACCOUNT_ID no backend se o token não permitir descoberta automática." : null } };
}
export default router;
