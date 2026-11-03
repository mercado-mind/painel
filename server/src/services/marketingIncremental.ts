/**
 * Marketing com cache incremental (sem botão "Sincronizar APIs").
 * Cada leitura: vê no banco quais dias faltam (marketing_coverage), busca só
 * esses dias na API (pelo limitador central), grava e responde do banco.
 * O botão "Atualizar" força a rebusca do período da aba (1 vez por minuto).
 */
import { supabase } from "../config/supabase";
import { rateLimiter, RateLimitedError, type Provider } from "./apiRateLimiter";
import { CoverageSource, daysBetween, missingRanges, saoPauloDay } from "./marketingCoverage";
import { MarketingMetaError } from "./marketingGraphService";
import { fetchCrmLeads, leadCommercialProfile, paceCrmRequest, periodBoundsUtc, type CommercialLead, type CrmSnapshot, type MetaMetric, type MetaSnapshot, type Period } from "./marketingLeadsService";
import { assertMarketingDevelopment } from "./marketingStore";
import { QUEUED_WARNING, enqueueMarketingFill, marketingQueueMode, type MarketingFillKind } from "../queues/marketingQueue";

type Row = Record<string, any>;
const GRAPH = "https://graph.facebook.com/v24.0";
export const OUTCOME_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_conversion.messaging_conversation_started_7d", "onsite_conversion.total_messaging_connection", "link_click", "purchase"];
const CATALOG_TTL_MS = 6 * 3_600_000;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const check = (error: unknown) => { if (error) throw new Error("Não foi possível acessar os dados salvos de Marketing."); };

/** Resultado de um conjunto de ações: o primeiro tipo da lista de prioridade que tiver valor. */
export function pickResult(actions: Record<string, number>): { count: number; type: string | null } {
    for (const type of OUTCOME_TYPES) if (num(actions[type]) > 0) return { count: num(actions[type]), type };
    return { count: 0, type: null };
}

/** Soma métricas diárias por entidade no período. */
export function aggregateDaily(rows: Array<{ entity_id: string; spend: number; impressions: number; clicks: number; actions: Record<string, number> }>) {
    const out = new Map<string, { spend: number; impressions: number; clicks: number; actions: Record<string, number> }>();
    for (const r of rows) {
        const cur = out.get(r.entity_id) || { spend: 0, impressions: 0, clicks: 0, actions: {} };
        cur.spend = Math.round((cur.spend + num(r.spend)) * 100) / 100;
        cur.impressions += num(r.impressions);
        cur.clicks += num(r.clicks);
        for (const [k, v] of Object.entries(r.actions || {})) cur.actions[k] = (cur.actions[k] || 0) + num(v);
        out.set(r.entity_id, cur);
    }
    return out;
}

/** Graph do Meta passando pelo limitador (usado pelo saldo da conta). */
export async function metaGraph(path: string, token: string, params: Record<string, string>, _signal?: AbortSignal): Promise<any> {
    // rateLimiter.run devolve o corpo da resposta (não {status, value}); erros já chegam como exceção.
    return graphGet("meta_ads", path, token, params);
}

async function graphGet(provider: Provider, path: string, token: string, params: Record<string, string>): Promise<any> {
    const url = new URL(`${GRAPH}/${path}`);
    url.search = new URLSearchParams(params).toString();
    const key = `${path}?${url.search}`;
    return rateLimiter.run(provider, key, async () => {
        const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
        const payload = await response.json().catch(() => ({}));
        const code = payload?.error?.code !== undefined ? Number(payload.error.code) : null;
        const retryAfter = Number(response.headers.get("retry-after")) || null;
        if ((!response.ok || payload?.error) && !(response.status === 429 || (code !== null && [4, 17, 32, 613].includes(code)) || (code !== null && code >= 80000 && code <= 80014))) {
            throw new MarketingMetaError(code ?? response.status);
        }
        return { status: response.ok && !payload?.error ? 200 : response.status === 429 ? 429 : response.status || 400, code, retryAfter, headers: response.headers, value: payload };
    });
}

async function collect(provider: Provider, path: string, token: string, params: Record<string, string>, maxPages = 50): Promise<Row[]> {
    const rows: Row[] = [];
    let after: string | undefined;
    for (let page = 0; page < maxPages; page += 1) {
        const data = await graphGet(provider, path, token, { limit: "200", ...params, ...(after ? { after } : {}) });
        rows.push(...(Array.isArray(data?.data) ? data.data : []));
        const next = data?.paging?.cursors?.after;
        if (!data?.paging?.next || !next || next === after) break;
        after = next;
    }
    return rows;
}

async function readCoverage(source: CoverageSource, scope: string, since: string, until: string) {
    const { data, error } = await supabase.from("marketing_coverage").select("day, fetched_at").eq("source", source).eq("scope", scope).gte("day", since).lte("day", until);
    check(error);
    return new Map((data || []).map((r: Row) => [String(r.day), String(r.fetched_at)]));
}

async function writeCoverage(source: CoverageSource, scope: string, since: string, until: string) {
    const now = new Date().toISOString();
    const rows = daysBetween(since, until).map((day) => ({ source, scope, day, fetched_at: now }));
    const { error } = await supabase.from("marketing_coverage").upsert(rows, { onConflict: "source,scope,day" });
    check(error);
}

async function claimFill(key: string): Promise<string | null> {
    const { data, error } = await supabase.rpc("marketing_claim_fill", { p_key: key });
    check(error);
    return typeof data === "string" ? data : null;
}

async function finishRun(id: string | null, status: "complete" | "partial" | "error", diagnostics: Row = {}) {
    if (!id) return;
    await supabase.from("marketing_sync_runs").update({ status, finished_at: new Date().toISOString(), diagnostics }).eq("id", id);
}

async function logRun(integration: string, kind: string, ok: boolean, read: number, written: number, error?: string) {
    await supabase.from("integration_runs").insert({ integration, kind, ok, rows_read: read, rows_written: written, error: error || null, finished_at: new Date().toISOString() }).then(() => undefined, () => undefined);
}

function compactActions(actions: Row[] | undefined): Record<string, number> {
    const out: Record<string, number> = {};
    for (const a of actions || []) if (OUTCOME_TYPES.includes(String(a.action_type))) out[String(a.action_type)] = num(a.value);
    return out;
}

async function metaAccounts(token: string, force: boolean): Promise<Row[]> {
    const { data, error } = await supabase.from("marketing_meta_entities").select("id, name, currency, updated_at").eq("level", "account");
    check(error);
    const fresh = (data || []).length && (data || []).every((r: Row) => Date.now() - Date.parse(r.updated_at) < CATALOG_TTL_MS);
    if (fresh && !force) return data || [];
    const accounts = await collect("meta_ads", "me/adaccounts", token, { fields: "id,name,currency" }, 5).catch(() => [] as Row[]);
    const configured = process.env.META_AD_ACCOUNT_ID?.trim();
    if (configured) {
        const id = configured.startsWith("act_") ? configured : `act_${configured}`;
        if (!accounts.some((a) => a.id === id)) accounts.push({ id, name: "Conta configurada", currency: "BRL" });
    }
    if (accounts.length) {
        const { error: upsertError } = await supabase.from("marketing_meta_entities").upsert(accounts.slice(0, 20).map((a) => ({
            level: "account", id: String(a.id), account_id: String(a.id), name: String(a.name || a.id), currency: a.currency || "BRL", updated_at: new Date().toISOString(),
        })), { onConflict: "level,id" });
        check(upsertError);
    }
    return accounts.length ? accounts : data || [];
}

async function refreshCatalog(accountId: string, currency: string, token: string, force: boolean) {
    const { data } = await supabase.from("marketing_meta_entities").select("updated_at").eq("account_id", accountId).eq("level", "campaign").order("updated_at", { ascending: true }).limit(1);
    if (!force && data?.[0] && Date.now() - Date.parse(data[0].updated_at) < CATALOG_TTL_MS) return;
    const [campaigns, adsets, ads] = await Promise.all([
        collect("meta_ads", `${accountId}/campaigns`, token, { fields: "id,name,effective_status,status,daily_budget" }),
        collect("meta_ads", `${accountId}/adsets`, token, { fields: "id,name,campaign_id,effective_status,status,daily_budget" }),
        collect("meta_ads", `${accountId}/ads`, token, { fields: "id,name,campaign_id,adset_id,effective_status,status" }),
    ]);
    const now = new Date().toISOString();
    const rows = [
        ...campaigns.map((r) => ({ level: "campaign", id: String(r.id), campaign_id: null, adset_id: null, ...r })),
        ...adsets.map((r) => ({ level: "adset", id: String(r.id), campaign_id: r.campaign_id ? String(r.campaign_id) : null, adset_id: null, ...r })),
        ...ads.map((r) => ({ level: "ad", id: String(r.id), campaign_id: r.campaign_id ? String(r.campaign_id) : null, adset_id: r.adset_id ? String(r.adset_id) : null, ...r })),
    ].map((r: Row) => ({
        level: r.level, id: String(r.id), account_id: accountId, name: String(r.name || r.id), campaign_id: r.campaign_id ? String(r.campaign_id) : null,
        adset_id: r.adset_id ? String(r.adset_id) : null, status: r.effective_status || r.status || null,
        daily_budget: r.daily_budget ? num(r.daily_budget) / 100 : null, currency, updated_at: now,
    }));
    for (let i = 0; i < rows.length; i += 500) {
        const { error } = await supabase.from("marketing_meta_entities").upsert(rows.slice(i, i + 500), { onConflict: "level,id" });
        check(error);
    }
}

export const marketingIncremental = {
    /** Garante métricas diárias da Meta no período (busca só os dias que faltam). */
    async ensureMeta(period: Period, force = false) {
        assertMarketingDevelopment();
        // Na API (Vercel) só enfileira: as chaves ficam só no worker.
        if (marketingQueueMode()) return queuedFill("meta", "meta_insights", period, force, await savedScopes("meta"));
        const token = process.env.INST_API_KEY_KAUE?.trim();
        if (!token) return { warnings: ["Meta Ads: INST_API_KEY_KAUE não configurada."], fetchedDays: 0 };
        const warnings: string[] = [];
        let fetchedDays = 0;
        const accounts = await metaAccounts(token, force);
        for (const account of accounts.slice(0, 20)) {
            const accountId = String(account.id);
            const coverage = await readCoverage("meta_insights", accountId, period.since, period.until);
            const ranges = missingRanges("meta_insights", period.since, period.until, coverage, Date.now(), force);
            if (!ranges.length) continue;
            const run = await claimFill(`meta:${accountId}`);
            if (!run) { warnings.push("Outra consulta da Meta está em andamento; mostrando o que já está salvo."); continue; }
            let written = 0;
            try {
                await refreshCatalog(accountId, account.currency || "BRL", token, force);
                for (const range of ranges) {
                    const time_range = JSON.stringify(range);
                    const levels: Array<[string, string]> = [["account", "account_id"], ["campaign", "campaign_id"], ["adset", "adset_id"], ["ad", "ad_id"]];
                    const rows: Row[] = [];
                    for (const [level, idField] of levels) {
                        const insights = await collect("meta_ads", `${accountId}/insights`, token, {
                            level, time_range, time_increment: "1", fields: `${idField},spend,impressions,clicks,actions,date_start`,
                        });
                        for (const r of insights) rows.push({
                            day: String(r.date_start), level, entity_id: String(level === "account" ? accountId : r[idField]), account_id: accountId,
                            spend: num(r.spend), impressions: num(r.impressions), clicks: num(r.clicks), actions: compactActions(r.actions), fetched_at: new Date().toISOString(),
                        });
                    }
                    // Rebusca substitui os dias do intervalo (a Meta pode ter ajustado valores).
                    const { error: delError } = await supabase.from("marketing_meta_daily").delete().eq("account_id", accountId).gte("day", range.since).lte("day", range.until);
                    check(delError);
                    for (let i = 0; i < rows.length; i += 500) {
                        const { error } = await supabase.from("marketing_meta_daily").upsert(rows.slice(i, i + 500), { onConflict: "day,level,entity_id" });
                        check(error);
                    }
                    await writeCoverage("meta_insights", accountId, range.since, range.until);
                    written += rows.length;
                    fetchedDays += daysBetween(range.since, range.until).length;
                }
                await finishRun(run, "complete", { written });
                await logRun("meta", force ? "refresh" : "fill", true, written, written);
            } catch (error: any) {
                await finishRun(run, "error", { message: error?.message });
                await logRun("meta", force ? "refresh" : "fill", false, 0, written, error?.message);
                warnings.push(error instanceof RateLimitedError || error instanceof MarketingMetaError ? error.message : "Não foi possível buscar todos os dias na Meta; mostrando o que está salvo.");
            }
        }
        return { warnings, fetchedDays };
    },

    /** Lê do banco as métricas da Meta do período (campanhas, conjuntos, anúncios e contas). */
    async readMeta(period: Period) {
        assertMarketingDevelopment();
        const [{ data: entities, error: eErr }, daily] = await Promise.all([
            supabase.from("marketing_meta_entities").select("level, id, account_id, name, campaign_id, adset_id, status, daily_budget, currency"),
            (async () => {
                const rows: Row[] = [];
                for (let from = 0; ; from += 1000) {
                    const { data, error } = await supabase.from("marketing_meta_daily").select("level, entity_id, spend, impressions, clicks, actions")
                        .gte("day", period.since).lte("day", period.until).order("day").order("entity_id").range(from, from + 999);
                    check(error);
                    rows.push(...(data || []));
                    if ((data || []).length < 1000) break;
                }
                return rows;
            })(),
        ]);
        check(eErr);
        const accountRows = (entities || []).filter((e: Row) => e.level === "account");
        const accountName = new Map(accountRows.map((a: Row) => [String(a.id), String(a.name)]));
        const byLevel = (level: string) => aggregateDaily(daily.filter((r) => r.level === level) as any);
        const build = (level: "campaign" | "adset" | "ad") => {
            const sums = byLevel(level);
            const items: Row[] = (entities || []).filter((e: Row) => e.level === level);
            const known = new Set(items.map((e: Row) => String(e.id)));
            for (const id of sums.keys()) if (!known.has(id)) items.push({ level, id, account_id: "", name: id, status: "HISTORICAL", currency: "BRL" });
            return items.map((e: Row) => {
                const s = sums.get(String(e.id)) || { spend: 0, impressions: 0, clicks: 0, actions: {} };
                const r = pickResult(s.actions);
                return {
                    id: String(e.id), name: String(e.name), accountId: String(e.account_id), account: accountName.get(String(e.account_id)) || "", currency: e.currency || "BRL",
                    status: e.status || "UNKNOWN", spend: s.spend, results: r.count, resultType: r.type, costPerResult: r.count > 0 ? Math.round((s.spend / r.count) * 100) / 100 : null,
                    impressions: s.impressions, clicks: s.clicks, budget: e.daily_budget === null || e.daily_budget === undefined ? null : Number(e.daily_budget),
                    ...(e.campaign_id ? { campaignId: String(e.campaign_id) } : {}), ...(e.adset_id ? { adsetId: String(e.adset_id) } : {}),
                };
            });
        };
        const accSums = byLevel("account");
        const accounts = accountRows.map((a: Row) => {
            const s = accSums.get(String(a.id)) || { spend: 0, impressions: 0, clicks: 0, actions: {} };
            const r = pickResult(s.actions);
            return { id: String(a.id), accountId: String(a.id), account: String(a.name), name: String(a.name), currency: a.currency || "BRL", status: "ACTIVE",
                spend: s.spend, results: r.count, resultType: r.type, costPerResult: r.count > 0 ? s.spend / r.count : null, impressions: s.impressions, clicks: s.clicks };
        });
        const coverage = await this.coverageInfo("meta_insights", period);
        return { accounts, campaigns: build("campaign"), adsets: build("adset"), ads: build("ad"), ...coverage };
    },

    /** Snapshot no formato usado na atribuição dos leads. */
    async metaSnapshot(period: Period): Promise<MetaSnapshot> {
        const meta = await this.readMeta(period);
        const metric = (m: Row): MetaMetric => ({ id: m.id, name: m.name, accountId: m.accountId, currency: m.currency, status: m.status, spend: m.spend, results: m.results, resultType: m.resultType, campaignId: m.campaignId, adsetId: m.adsetId });
        return { accounts: meta.accounts.map((a) => ({ id: a.id, currency: a.currency, spend: a.spend })), campaigns: meta.campaigns.map(metric), adsets: meta.adsets.map(metric), ads: meta.ads.map(metric),
            complete: meta.complete, warnings: meta.complete ? [] : ["Alguns dias da Meta ainda não estão salvos."] };
    },

    /** Garante os leads do CRM no período (só os dias que faltam). */
    async ensureCrm(period: Period, force = false) {
        assertMarketingDevelopment();
        if (marketingQueueMode()) return queuedFill("crm", "crm_leads", period, force, ["all"]);
        const key = process.env.DATACRAZY_API_KEY?.trim();
        if (!key) return { warnings: ["DataCrazy: DATACRAZY_API_KEY não configurada."], fetchedDays: 0 };
        const coverage = await readCoverage("crm_leads", "all", period.since, period.until);
        const ranges = missingRanges("crm_leads", period.since, period.until, coverage, Date.now(), force);
        if (!ranges.length) return { warnings: [], fetchedDays: 0 };
        const run = await claimFill("crm");
        if (!run) return { warnings: ["Outra consulta do CRM está em andamento; mostrando o que já está salvo."], fetchedDays: 0 };
        const warnings: string[] = [];
        let fetchedDays = 0, written = 0;
        try {
            for (const range of ranges) {
                const crm = await fetchCrmLeads(range, key, { beforeRequest: paceCrmRequest });
                const leads = crm.leads.filter((lead) => Object.values(lead.utms).some(Boolean));
                const rows = leads.map((lead) => {
                    const profile = leadCommercialProfile(lead);
                    return {
                        lead_id: lead.id, created_at: lead.createdAt, name: lead.name, source_channel: lead.source,
                        utm_source: lead.utms.utm_source, utm_medium: lead.utms.utm_medium, utm_campaign: lead.utms.utm_campaign, utm_term: lead.utms.utm_term, utm_content: lead.utms.utm_content,
                        tags: lead.tags, commercial: lead.commercial, revenue_label: profile.revenue, marketplace_status: profile.marketplace, active: true, synced_at: new Date().toISOString(),
                    };
                });
                for (let i = 0; i < rows.length; i += 500) {
                    const { error } = await supabase.from("marketing_leads").upsert(rows.slice(i, i + 500), { onConflict: "lead_id" });
                    check(error);
                }
                written += rows.length;
                if (!crm.complete) { warnings.push(...crm.warnings); continue; }
                // Consulta completa do intervalo: quem sumiu do CRM fica inativo.
                const ids = new Set(rows.map((r) => r.lead_id));
                const { data: existing, error: exErr } = await supabase.from("marketing_leads").select("lead_id").eq("active", true)
                    .gte("created_at", periodBoundsUtc(range).from).lte("created_at", periodBoundsUtc(range).to);
                check(exErr);
                const gone = (existing || []).map((r: Row) => String(r.lead_id)).filter((id) => !ids.has(id));
                if (gone.length) {
                    const { error } = await supabase.from("marketing_leads").update({ active: false, synced_at: new Date().toISOString() }).in("lead_id", gone);
                    check(error);
                }
                await writeCoverage("crm_leads", "all", range.since, range.until);
                fetchedDays += daysBetween(range.since, range.until).length;
            }
            await finishRun(run, warnings.length ? "partial" : "complete", { written });
            await logRun("datacrazy", force ? "refresh" : "fill", !warnings.length, written, written, warnings[0]);
        } catch (error: any) {
            await finishRun(run, "error", { message: error?.message });
            await logRun("datacrazy", force ? "refresh" : "fill", false, 0, written, error?.message);
            warnings.push("Não foi possível buscar todos os dias no CRM; mostrando o que está salvo.");
        }
        return { warnings: [...new Set(warnings)], fetchedDays };
    },

    /** Lê os leads salvos do período. */
    async readCrm(period: Period): Promise<CrmSnapshot> {
        assertMarketingDevelopment();
        const leads: CommercialLead[] = [];
        for (let offset = 0; offset < 50_000; offset += 1000) {
            const { data, error } = await supabase.from("marketing_leads").select("lead_id,created_at,name,source_channel,utm_source,utm_medium,utm_campaign,utm_term,utm_content,tags,commercial")
                .eq("active", true).gte("created_at", periodBoundsUtc(period).from).lte("created_at", periodBoundsUtc(period).to)
                .order("created_at", { ascending: false }).order("lead_id", { ascending: true }).range(offset, offset + 999);
            check(error);
            for (const row of data || []) leads.push({ id: row.lead_id, name: row.name, createdAt: row.created_at, source: row.source_channel,
                utms: { utm_source: row.utm_source, utm_medium: row.utm_medium, utm_campaign: row.utm_campaign, utm_term: row.utm_term, utm_content: row.utm_content },
                tags: row.tags as string[], commercial: row.commercial as CommercialLead["commercial"] });
            if (!data || data.length < 1000) break;
        }
        const coverage = await this.coverageInfo("crm_leads", period);
        return { leads, complete: coverage.complete, warnings: coverage.complete ? [] : ["Alguns dias do CRM ainda não estão salvos."], scanned: leads.length, totalReported: null, fetchedAt: coverage.updatedAt || new Date().toISOString() };
    },

    /** Garante as publicações do Instagram no período. */
    async ensureInstagram(period: Period, force = false) {
        assertMarketingDevelopment();
        if (marketingQueueMode()) {
            const profiles = await savedInstagramProfiles();
            const r = await queuedFill("instagram", "instagram_media", period, force, profiles.map((p) => p.id));
            return { ...r, profiles };
        }
        const token = process.env.ACESS_TOKEN_INST?.trim();
        if (!token) return { warnings: ["Instagram: ACESS_TOKEN_INST não configurado."], fetchedDays: 0, profiles: [] as Array<{ id: string; username: string }> };
        const warnings: string[] = [];
        const profiles = await this.instagramProfiles(token);
        let fetchedDays = 0;
        for (const profile of profiles) await captureStories(profile, token).catch(() => warnings.push(`Instagram @${profile.username}: stories indisponíveis agora.`));
        for (const profile of profiles) {
            const coverage = await readCoverage("instagram_media", profile.id, period.since, period.until);
            const ranges = missingRanges("instagram_media", period.since, period.until, coverage, Date.now(), force);
            if (!ranges.length) continue;
            const run = await claimFill(`instagram:${profile.id}`);
            if (!run) continue;
            try {
                const since = Math.floor(Date.parse(`${ranges[0].since}T00:00:00-03:00`) / 1000);
                const until = Math.floor(Date.parse(`${ranges[ranges.length - 1].until}T23:59:59-03:00`) / 1000);
                const media = await collect("instagram", `${profile.id}/media`, token, { fields: "id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count", since: String(since), until: String(until) }, 20);
                const rows = media.filter((m) => m.timestamp).map((m) => ({
                    id: String(m.id), profile_id: profile.id, username: profile.username, caption: (m.caption || "").slice(0, 2000), media_type: m.media_type || null, media_product_type: m.media_product_type || null,
                    posted_at: m.timestamp, permalink: m.permalink || null, likes: num(m.like_count), comments: num(m.comments_count), fetched_at: new Date().toISOString(),
                }));
                if (rows.length) {
                    const { error } = await supabase.from("marketing_instagram_posts").upsert(rows, { onConflict: "id" });
                    check(error);
                }
                for (const range of ranges) { await writeCoverage("instagram_media", profile.id, range.since, range.until); fetchedDays += daysBetween(range.since, range.until).length; }
                await finishRun(run, "complete", { written: rows.length });
                await logRun("instagram", force ? "refresh" : "fill", true, media.length, rows.length);
            } catch (error: any) {
                await finishRun(run, "error", { message: error?.message });
                await logRun("instagram", force ? "refresh" : "fill", false, 0, 0, error?.message);
                warnings.push(`Instagram @${profile.username}: publicações indisponíveis agora; mostrando o que está salvo.`);
            }
        }
        return { warnings, fetchedDays, profiles };
    },

    async instagramProfiles(token: string): Promise<Array<{ id: string; username: string }>> {
        const configured = process.env.META_INSTAGRAM_ACCOUNT_ID?.trim();
        if (configured) return [{ id: configured, username: configured }];
        try {
            const me = await graphGet("instagram", "me", token, { fields: "id,username" });
            if (me?.id) return [{ id: String(me.id), username: String(me.username || me.id) }];
        } catch { /* token de Facebook Login */ }
        try {
            const pages = await collect("instagram", "me/accounts", token, { fields: "instagram_business_account{id,username}" }, 5);
            return pages.map((p) => p.instagram_business_account).filter(Boolean).map((ig: Row) => ({ id: String(ig.id), username: String(ig.username || ig.id) }));
        } catch { return []; }
    },

    async readInstagram(period: Period) {
        assertMarketingDevelopment();
        const { data, error } = await supabase.from("marketing_instagram_posts").select("id, profile_id, username, caption, media_type, media_product_type, posted_at, permalink, likes, comments")
            .gte("posted_at", `${period.since}T03:00:00.000Z`).lte("posted_at", `${saoPauloNextDay(period.until)}T02:59:59.999Z`).order("posted_at", { ascending: false });
        check(error);
        const byProfile = new Map<string, { id: string; username: string; posts: Row[] }>();
        for (const p of data || []) {
            const entry = byProfile.get(p.profile_id) || { id: p.profile_id, username: p.username || p.profile_id, posts: [] };
            entry.posts.push({ id: p.id, caption: p.caption || "", type: p.media_type, productType: p.media_product_type || null, format: postFormat(p.media_type, p.media_product_type), date: p.posted_at, permalink: p.permalink, likes: p.likes, comments: p.comments });
            byProfile.set(p.profile_id, entry);
        }
        return [...byProfile.values()];
    },

    /** Quando os dados do período foram atualizados e se todos os dias estão salvos. */
    async coverageInfo(source: CoverageSource, period: Period) {
        const { data, error } = await supabase.from("marketing_coverage").select("scope, day, fetched_at").eq("source", source).gte("day", period.since).lte("day", period.until);
        check(error);
        const days = daysBetween(period.since, period.until).length;
        const scopes = new Map<string, number>();
        let updatedAt: string | null = null;
        for (const r of data || []) {
            scopes.set(r.scope, (scopes.get(r.scope) || 0) + 1);
            if (!updatedAt || r.fetched_at > updatedAt) updatedAt = r.fetched_at;
        }
        const complete = scopes.size > 0 && [...scopes.values()].every((n) => n >= days);
        return { complete, updatedAt };
    },
};

/** Formato para os cards: Stories, Reels, Foto estática, Carrossel. */
export function postFormat(mediaType: string | null, productType: string | null): "story" | "reels" | "foto" | "carrossel" | "video" {
    if (productType === "STORY") return "story";
    if (productType === "REELS") return "reels";
    if (mediaType === "CAROUSEL_ALBUM") return "carrossel";
    if (mediaType === "VIDEO") return "reels"; // vídeos de feed hoje são publicados como Reels
    return "foto";
}

/** Stories só ficam 24h na API: grava os que estão no ar a cada leitura. */
async function captureStories(profile: { id: string; username: string }, token: string) {
    const stories = await collect("instagram", `${profile.id}/stories`, token, { fields: "id,caption,media_type,media_product_type,timestamp,permalink" }, 3);
    const rows = stories.filter((m) => m.timestamp).map((m) => ({
        id: String(m.id), profile_id: profile.id, username: profile.username, caption: (m.caption || "").slice(0, 2000), media_type: m.media_type || null,
        media_product_type: "STORY", posted_at: m.timestamp, permalink: m.permalink || null, likes: 0, comments: 0, fetched_at: new Date().toISOString(),
    }));
    if (rows.length) { const { error } = await supabase.from("marketing_instagram_posts").upsert(rows, { onConflict: "id" }); check(error); }
}

/** Soma total_value de um metric (com ou sem breakdown). */
function totalValue(data: Row[], metric: string, breakdownKey?: string): number | Record<string, number> | null {
    const m = data.find((d) => d.name === metric);
    if (!m) return null;
    if (!breakdownKey) return num(m.total_value?.value);
    const out: Record<string, number> = {};
    for (const b of m.total_value?.breakdowns || []) for (const r of b.results || []) out[String(r.dimension_values?.[0])] = num(r.value);
    return out;
}

const metaReason = (error: unknown, fallback: string) =>
    error instanceof MarketingMetaError ? `${error.message} (código Meta ${error.code})` : error instanceof RateLimitedError ? "Limite de consultas da Meta atingido; tente em alguns minutos." : fallback;

/** Números da conta do Instagram no período. A API devolve o corpo direto (sem {status, value}). Janelas de até 30 dias. */
export async function instagramAccountStats(profileId: string, token: string, period: Period, history?: { save(profileId: string, day: string, followers: number): Promise<void>; read(profileId: string, since: string, until: string): Promise<Array<{ day: string; followers: number }>> }) {
    const unavailable: Record<string, string> = {};
    const out = { followers: null as number | null, profileViews: null as number | null, profileViewsMetric: "profile_views" as string, views: null as number | null, reach: null as number | null,
        gained: null as number | null, lost: null as number | null, net: null as number | null, followsSource: null as string | null };
    try {
        const me = await graphGet("instagram", profileId, token, { fields: "followers_count" });
        out.followers = Number.isFinite(Number(me?.followers_count)) ? Number(me.followers_count) : null;
        if (out.followers === null) unavailable.followers = "A Meta não devolveu followers_count.";
        else if (history) await history.save(profileId, saoPauloDay(Date.now()), out.followers).catch(() => {});
    } catch (error) { unavailable.followers = metaReason(error, "Falha ao ler o total de seguidores."); }
    const windows: Array<[string, string]> = [];
    for (let d = period.since; d <= period.until;) {
        const end = [addDaysIso(d, 29), period.until].sort()[0];
        windows.push([d, end]); d = addDaysIso(end, 1);
    }
    const ts = (day: string, endOfDay = false) => String(Math.floor(Date.parse(`${day}T${endOfDay ? "23:59:59" : "00:00:00"}-03:00`) / 1000));
    /** Soma uma métrica total_value em todas as janelas; null + motivo se a Meta não entregar. */
    const sum = async (metric: string, breakdown?: string): Promise<{ value: number | Record<string, number> | null; reason?: string }> => {
        let total = 0; const parts: Record<string, number> = {};
        for (const [a, b] of windows) {
            try {
                const body = await graphGet("instagram", `${profileId}/insights`, token, { metric, period: "day", metric_type: "total_value", since: ts(a), until: ts(b, true), ...(breakdown ? { breakdown } : {}) });
                const v = totalValue(body?.data || [], metric, breakdown);
                if (v === null) return { value: null, reason: "A Meta devolveu vazio para este período (pode atrasar até 48h)." };
                if (typeof v === "number") total += v; else for (const [k, n] of Object.entries(v)) parts[k] = (parts[k] || 0) + n;
            } catch (error) { return { value: null, reason: metaReason(error, `Falha ao ler ${metric}.`) }; }
        }
        return { value: breakdown ? parts : total };
    };
    // Novos seguidores por dia (time_series, últimos 30 dias, contas com 100+ seguidores).
    const gainedByDay: Record<string, number> = {};
    let dailyOk = true;
    for (const [a, b] of windows) {
        try {
            const body = await graphGet("instagram", `${profileId}/insights`, token, { metric: "follower_count", period: "day", since: ts(a), until: ts(b, true) });
            const values = (body?.data || []).find((d: Row) => d.name === "follower_count")?.values || [];
            if (!values.length) { dailyOk = false; break; }
            // end_time marca o fim do dia (meia-noite do Pacífico): o valor é do dia anterior.
            for (const v of values) gainedByDay[addDaysIso(String(v.end_time).slice(0, 10), -1)] = num(v.value);
        } catch { dailyOk = false; break; }
    }
    if (!dailyOk && history) {
        const hist = await history.read(profileId, addDaysIso(period.since, -1), period.until).catch(() => []);
        for (let i = 1; i < hist.length; i++) gainedByDay[hist[i].day] = hist[i].followers - hist[i - 1].followers;
        dailyOk = hist.length >= 2;
    }
    (out as any).gainedByDay = dailyOk ? gainedByDay : null;
    const views = await sum("views");
    if (views.value === null) unavailable.views = views.reason!; else out.views = views.value as number;
    const reach = await sum("reach");
    if (reach.value !== null) out.reach = reach.value as number;
    let pv = await sum("profile_views");
    if (pv.value === null) { const taps = await sum("profile_links_taps"); if (taps.value !== null) { pv = taps; out.profileViewsMetric = "profile_links_taps"; } }
    if (pv.value === null) unavailable.profileViews = pv.reason!; else out.profileViews = typeof pv.value === "number" ? pv.value : Object.values(pv.value).reduce((t, n) => t + n, 0);
    const follows = await sum("follows_and_unfollows", "follow_type");
    if (follows.value !== null) {
        const f = follows.value as Record<string, number>;
        out.gained = num(f.FOLLOWER); out.lost = num(f.NON_FOLLOWER); out.net = out.gained - out.lost; out.followsSource = "meta";
    } else {
        // Sem a métrica da Meta: usa o histórico diário de seguidores gravado pelo painel.
        const hist = history ? await history.read(profileId, addDaysIso(period.since, -1), period.until).catch(() => []) : [];
        if (hist.length >= 2) { out.net = hist[hist.length - 1].followers - hist[0].followers; out.followsSource = "historico"; unavailable.follows = `${follows.reason} Saldo calculado pelo histórico do painel (desde ${hist[0].day}).`; }
        else unavailable.follows = `${follows.reason} O painel passa a guardar os seguidores por dia; o saldo aparece a partir de amanhã.`;
    }
    return { ...out, unavailable };
}

function addDaysIso(day: string, n: number) { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/** Modo fila (Vercel): vê no banco se falta algum dia; se faltar (ou "Atualizar"), pede ao worker e responde com o que já tem. */
async function queuedFill(kind: MarketingFillKind, source: CoverageSource, period: Period, force: boolean, scopes: string[]) {
    let needed = force || !scopes.length;
    for (const scope of scopes) {
        if (needed) break;
        const coverage = await readCoverage(source, scope, period.since, period.until);
        needed = missingRanges(source, period.since, period.until, coverage, Date.now(), false).length > 0;
    }
    if (!needed) return { warnings: [] as string[], fetchedDays: 0 };
    try { await enqueueMarketingFill({ kind, since: period.since, until: period.until, force }); return { warnings: [QUEUED_WARNING], fetchedDays: 0, queued: true }; }
    catch (error: any) {
        console.error(`[MARKETING-QUEUE] Falha ao enfileirar ${kind}: ${error?.message || error}`);
        return { warnings: ["Não foi possível pedir dados novos agora; mostrando o que já está salvo."], fetchedDays: 0 };
    }
}
async function savedScopes(kind: "meta"): Promise<string[]> {
    const { data } = await supabase.from("marketing_meta_entities").select("id").eq("level", "account");
    return kind === "meta" ? (data || []).map((r: Row) => String(r.id)) : [];
}
/** Perfis do Instagram já conhecidos (sem chamar a API). */
async function savedInstagramProfiles(): Promise<Array<{ id: string; username: string }>> {
    const configured = process.env.META_INSTAGRAM_ACCOUNT_ID?.trim();
    if (configured) return [{ id: configured, username: configured }];
    const { data } = await supabase.from("marketing_instagram_posts").select("profile_id, username").order("posted_at", { ascending: false }).limit(200);
    const seen = new Map<string, string>();
    for (const r of data || []) if (!seen.has(String(r.profile_id))) seen.set(String(r.profile_id), String(r.username || r.profile_id));
    return [...seen].map(([id, username]) => ({ id, username }));
}

function saoPauloNextDay(day: string) {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
}
