import { createHash } from "node:crypto";
import { acquireDataCrazySlot } from "./datacrazyLimiter";
import { setTimeout as delay } from "node:timers/promises";
import { normalizeRevenue, REVENUE_BUCKETS, type RevenueBucket } from "./marketingCoverage";

type Row = Record<string, any>;
export type Period = { since: string; until: string };
export type Utms = Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_term" | "utm_content", string | null>;
export const UTM_FIELDS: Record<keyof Utms, string> = {
  utm_source: "f447f2dc-6d19-4cec-b609-94322c6346b2",
  utm_medium: "a8026404-e831-4780-9f11-6d6747ddb195",
  utm_campaign: "a21fe4da-6f81-4ed8-ba1d-985f1a67df95",
  utm_content: "01a43511-c996-4851-a3e1-024f5e2469e2",
  utm_term: "2ff4d782-5990-4dcf-b678-5b5c4f42ddfa",
};
export type CommercialLead = {
  id: string; name: string; createdAt: string; source: string | null;
  tags: string[]; utms: Utms; commercial: Array<{ label: string; value: string }>;
};
export type CrmSnapshot = {
  leads: CommercialLead[]; complete: boolean; warnings: string[];
  scanned: number; totalReported: number | null; fetchedAt: string;
};
export type MetaMetric = {
  id: string; name: string; accountId: string; currency: string; status: string;
  spend: number; results: number; resultType: string | null;
  campaignId?: string; adsetId?: string;
};
export type MetaSnapshot = {
  campaigns: MetaMetric[]; adsets: MetaMetric[]; ads: MetaMetric[];
  accounts: Array<{ id: string; currency: string; spend: number }>;
  complete: boolean; warnings: string[];
};

const text = (value: unknown): string | null =>
  typeof value === "string" ? value.trim() || null : typeof value === "boolean" ? (value ? "Sim" : "Não") :
    typeof value === "number" && Number.isSafeInteger(value) ? String(value) : null;
const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function parseMarketingPeriod(query: Row, now = new Date()): Period {
  const today = now.toISOString().slice(0, 10);
  let since: string, until: string;
  if (query.since !== undefined || query.until !== undefined) {
    since = typeof query.since === "string" ? query.since : "";
    until = typeof query.until === "string" ? query.until : "";
  } else {
    const days = Number(query.days ?? 30);
    if (![7, 14, 15, 30, 90].includes(days)) throw new Error("Período inválido.");
    since = new Date(now.getTime() - (days - 1) * 86400000).toISOString().slice(0, 10);
    until = today;
  }
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!valid(since) || !valid(until) || since > until || until > today ||
    Date.parse(until) - Date.parse(since) > 366 * 86400000) throw new Error("Intervalo de datas inválido.");
  return { since, until };
}

export function normalizeCrmLead(row: Row): CommercialLead | null {
  const id = text(row.id);
  const createdAt = typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt))
    ? new Date(row.createdAt).toISOString() : null;
  if (!id || !createdAt) return null;
  const utms: Utms = { utm_source: null, utm_medium: null, utm_campaign: null, utm_term: null, utm_content: null };
  const commercial: CommercialLead["commercial"] = [];
  for (const field of Array.isArray(row.additionalFields) ? row.additionalFields : []) {
    const definition = field?.additionalField;
    if (!definition || (definition.entity && definition.entity !== "lead")) continue;
    const name = text(definition.name) || "";
    const utm = (Object.keys(UTM_FIELDS) as Array<keyof Utms>).find((key) => definition.id === UTM_FIELDS[key]) ||
      (Object.keys(UTM_FIELDS) as Array<keyof Utms>).find((key) => name.toLowerCase() === key);
    const fieldText = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? String(value) : text(value);
    const value = Array.isArray(field.value) ? field.value.map(fieldText).filter(Boolean).join(", ") : fieldText(field.value);
    if (utm) {
      // Meta IDs must remain exact strings; unsafe numeric values cannot be recovered.
      utms[utm] = text(field.value);
    } else if (value && name && !/cpf|cnpj|document|telefone|celular|e.?mail|senha|password|token|endereco|\brg\b/.test(fold(name))) {
      commercial.push({ label: name.slice(0, 120), value: value.slice(0, 500) });
    }
  }
  const tags = Array.isArray(row.tags) ? row.tags : row.tags ? [row.tags] : [];
  return { id, name: (text(row.name) || text(row.displayName) || "Lead sem nome").slice(0, 160), createdAt,
    source: (text(row.source) || utms.utm_source)?.slice(0, 100) || null, utms,
    tags: tags.map((tag: Row) => text(tag?.name ?? tag?.tag?.name)).filter((tag): tag is string => Boolean(tag)).slice(0, 20),
    commercial: commercial.slice(0, 20) };
}

export function leadCommercialProfile(lead: CommercialLead) {
  const revenue = normalizeRevenue(lead.commercial.find((field) => /faturamento|quanto.*fatura|receita.*mensal/.test(fold(field.label)))?.value || "Não informado");
  // Do not mistake marketplace goals ("quer vender?") for current sales activity.
  const field = lead.commercial.find((item) => {
    const label = fold(item.label);
    return /marketplace|mercado livre|shopee|amazon/.test(label) && /vende|vendendo|vendas|atua/.test(label) &&
      !/quer|deseja|pretende|objetivo|gostaria/.test(label);
  });
  const answer = field ? fold(field.value).trim() : "";
  const marketplace = !answer ? "Não informado" : /^(nao|nunca|ainda nao|nao vendo|nao vende)\b/.test(answer) ? "Não" :
    /^(sim|ja vendo|ja vende|vendo|vende)\b/.test(answer) || /^(mercado livre|shopee|amazon|magalu)(\b|,)/.test(answer) ? "Sim" : "Não informado";
  return { revenue, marketplace };
}

export function listMarketingLeads(crm: CrmSnapshot, meta: MetaSnapshot, page: number, search = "", source = "all", campaignIn: string | string[] = [], adIn: string | string[] = [], marketplaceIn: string | string[] = "all", revenues: string[] = []) {
  const list = (v: string | string[]) => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
  const campaignIds = list(campaignIn), adIds = list(adIn);
  const marketplaces = list(marketplaceIn).filter((m) => m !== "all");
  const campaignId = campaignIds.join(","), adId = adIds.join(","), marketplace = marketplaces.length ? marketplaces.join(",") : "all";
  const campaigns = new Map(meta.campaigns.map((item) => [item.id, item.name]));
  const adsets = new Map(meta.adsets.map((item) => [item.id, item.name]));
  const ads = new Map(meta.ads.map((item) => [item.id, item.name]));
  const query = fold(search.trim());
  const candidates = crm.leads.filter((lead) => Object.values(lead.utms).some(Boolean)).map((lead) => ({ ...lead, profile: leadCommercialProfile(lead), origin: {
    campaign: lead.utms.utm_campaign ? campaigns.get(lead.utms.utm_campaign) || null : null,
    adset: lead.utms.utm_term ? adsets.get(lead.utms.utm_term) || null : null,
    ad: lead.utms.utm_content ? ads.get(lead.utms.utm_content) || null : null,
  } }));
  // Nomes repetidos (campanha/anúncio duplicado) viram uma opção só, com todos os IDs.
  const optionsFor = (key: "utm_campaign" | "utm_content", names: Map<string, string>, rows = candidates) => {
    const byName = new Map<string, { id: string; name: string; ids: string[] }>();
    for (const id of new Set(rows.map((lead) => lead.utms[key]).filter((v): v is string => Boolean(v)))) {
      const name = names.get(id) || id;
      const k = fold(name.trim());
      const cur = byName.get(k) || { id, name, ids: [] };
      cur.ids.push(id); byName.set(k, cur);
    }
    return [...byName.values()].map((o) => ({ ...o, id: o.ids.join(",") })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  };
  const filters = { campaigns: optionsFor("utm_campaign", campaigns), ads: optionsFor("utm_content", ads, campaignIds.length ? candidates.filter((lead) => campaignIds.includes(lead.utms.utm_campaign || "")) : candidates),
    revenues: [...new Set(candidates.map((lead) => lead.profile.revenue))].sort((a, b) => REVENUE_BUCKETS.indexOf(a as RevenueBucket) - REVENUE_BUCKETS.indexOf(b as RevenueBucket)) };
  const rows = candidates.filter((lead) => (!campaignIds.length || campaignIds.includes(lead.utms.utm_campaign || "")) && (!adIds.length || adIds.includes(lead.utms.utm_content || "")) &&
    (!marketplaces.length || marketplaces.includes(lead.profile.marketplace)) && (!revenues.length || revenues.includes(lead.profile.revenue)) &&
    (source === "all" || (source === "matched" ? Boolean(lead.origin.ad) : !lead.origin.ad)) &&
    (!query || fold([lead.name, lead.source, ...lead.tags, ...Object.values(lead.origin), ...lead.commercial.map((field) => field.value)].filter(Boolean).join(" ")).includes(query)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  const pageSize = 25;
  const distribution = (key: "revenue" | "marketplace") => {
    const counts = new Map<string, number>();
    for (const lead of rows) counts.set(lead.profile[key], (counts.get(lead.profile[key]) || 0) + 1);
    const order = (name: string) => (key === "revenue" ? REVENUE_BUCKETS.indexOf(name as RevenueBucket) : 0);
    return [...counts].map(([name, value]) => ({ name, value })).sort((a, b) => (key === "revenue" ? order(a.name) - order(b.name) : b.value - a.value || a.name.localeCompare(b.name)));
  };
  // The filtered metric denominator must match the filtered investment level.
  const scopedRows = adIds.length ? meta.ads.filter((item) => adIds.includes(item.id)) : campaignIds.length ? meta.campaigns.filter((item) => campaignIds.includes(item.id)) : [];
  const scoped = scopedRows[0] || null;
  const complete = crm.complete && meta.complete;
  const scopedSpend = scopedRows.length ? Math.round(scopedRows.reduce((t, r) => t + Number(r.spend || 0), 0) * 100) / 100 : null;
  return { leads: rows.slice(page * pageSize, (page + 1) * pageSize), page, pageSize, total: rows.length, hasMore: (page + 1) * pageSize < rows.length,
    filters, charts: { revenue: distribution("revenue"), marketplace: distribution("marketplace"), total: rows.length, complete: crm.complete },
    filteredMetrics: { leads: rows.length, spend: scopedSpend, currency: scoped?.currency || null,
      crmCpl: calculateCpl(scopedSpend ?? NaN, rows.length, complete && !search && marketplace === "all" && !revenues.length) } };
}

/**
 * Limites do período no horário de Brasília (UTC-3), em UTC. "01/11 a 02/11" = 01/11 00:00 até 02/11 23:59:59 de Brasília.
 * Antes era 00:00–23:59 UTC: leads que chegavam depois das 21h ficavam no dia seguinte.
 */
export function periodBoundsUtc(period: Period) {
  const from = new Date(Date.parse(`${period.since}T00:00:00.000-03:00`)).toISOString();
  const to = new Date(Date.parse(`${period.until}T23:59:59.999-03:00`)).toISOString();
  return { from, to };
}

/** Documented filters: https://docs.datacrazy.io/api-reference/leads/buscar-leads */
export function crmUrl(period: Period, skip: number, take = 100) {
  const url = new URL("https://api.g1.datacrazy.io/api/v1/leads");
  url.search = new URLSearchParams({ "complete[additionalFields]": "true", take: String(take), skip: String(skip),
    "filter[createdAtGreaterOrEqual]": periodBoundsUtc(period).from,
    "filter[createdAtLessOrEqual]": periodBoundsUtc(period).to }).toString();
  return url;
}

export async function fetchCrmLeads(period: Period, key: string, options: {
  fetcher?: typeof fetch; beforeRequest?: (signal: AbortSignal) => Promise<void>; maxPages?: number; timeoutMs?: number;
} = {}): Promise<CrmSnapshot> {
  const leads = new Map<string, CommercialLead>();
  const seen = new Set<string>();
  const warnings: string[] = [];
  let scanned = 0, totalReported: number | null = null, complete = false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 25000);
  try {
    for (let page = 0; page < (options.maxPages ?? 20) && scanned <= 10000; page++) {
      await options.beforeRequest?.(controller.signal);
      controller.signal.throwIfAborted();
      const response = await (options.fetcher ?? fetch)(crmUrl(period, scanned), {
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: controller.signal,
      });
      if (!response.ok) {
        warnings.push(response.status === 429 ? "Datacrazy atingiu o limite de consultas. Aguarde antes de atualizar." :
          response.status === 401 || response.status === 403 ? "Credencial do Datacrazy não autorizada." : "Falha ao consultar o Datacrazy.");
        break;
      }
      const payload = await response.json() as Row;
      if (!Array.isArray(payload.data) || payload.details) { warnings.push("Resposta de paginação do Datacrazy incompleta ou não reconhecida."); break; }
      const count = typeof payload.count === "number" && payload.count >= 0 ? payload.count : null;
      if (totalReported !== null && count !== null && count !== totalReported) warnings.push("O total do CRM mudou durante a consulta.");
      totalReported = count ?? totalReported;
      if (!payload.data.length) {
        complete = totalReported === null || scanned >= totalReported;
        if (!complete) warnings.push("O CRM encerrou a paginação antes do total informado.");
        break;
      }
      let newIds = 0;
      for (const row of payload.data) {
        const lead = row && typeof row === "object" ? normalizeCrmLead(row) : null;
        if (!lead) { warnings.push("Há registros sem identificador ou data de criação válida."); continue; }
        if (!seen.has(lead.id)) { seen.add(lead.id); newIds++; }
        const day = new Date(Date.parse(lead.createdAt) - 3 * 3_600_000).toISOString().slice(0, 10); // dia em Brasília
        if (day < period.since || day > period.until) {
          warnings.push("O CRM retornou registros fora do filtro de criação; eles foram excluídos.");
          continue;
        }
        leads.set(lead.id, lead);
      }
      scanned += payload.data.length;
      if (!newIds) { warnings.push("O CRM repetiu uma página sem novos leads."); break; }
      // Do not infer completion from a short page: the provider may cap take.
      // An empty page confirms the end, even when count describes only a page.
    }
  } catch {
    warnings.push(controller.signal.aborted ? "A consulta do CRM excedeu o tempo limite." : "Não foi possível concluir a consulta do CRM.");
  } finally { clearTimeout(timer); }
  if (!complete && !warnings.length) warnings.push("Consulta limitada a 20 páginas ou ao limite de paginação do CRM. Reduza o período.");
  return { leads: [...leads.values()], complete: complete && !warnings.length, warnings: [...new Set(warnings)],
    scanned, totalReported, fetchedAt: new Date().toISOString() };
}

export function calculateCpl(spend: number, leads: number, complete: boolean): number | null {
  return complete && leads > 0 && Number.isFinite(spend) && spend >= 0 ? spend / leads : null;
}

export function attributeCrmLeads(crm: CrmSnapshot, meta: MetaSnapshot) {
  const counts = { campaign: new Map<string, Set<string>>(), adset: new Map<string, Set<string>>(), ad: new Map<string, Set<string>>() };
  const catalog = { campaign: new Set(meta.campaigns.map((row) => row.id)), adset: new Set(meta.adsets.map((row) => row.id)), ad: new Set(meta.ads.map((row) => row.id)) };
  const matched = { campaign: new Set<string>(), adset: new Set<string>(), ad: new Set<string>() };
  const utmKey = { campaign: "utm_campaign", adset: "utm_term", ad: "utm_content" } as const;
  let withUtms = 0;
  for (const lead of new Map(crm.leads.map((item) => [item.id, item])).values()) {
    if (Object.values(lead.utms).some(Boolean)) withUtms++;
    for (const level of ["campaign", "adset", "ad"] as const) {
      const id = lead.utms[utmKey[level]];
      if (!id || !catalog[level].has(id)) continue;
      const ids = counts[level].get(id) ?? new Set<string>();
      ids.add(lead.id); counts[level].set(id, ids); matched[level].add(lead.id);
    }
  }
  const complete = crm.complete && meta.complete;
  const enrich = (rows: MetaMetric[], level: keyof typeof counts) => rows.map((row) => {
    const crmLeads = counts[level].get(row.id)?.size ?? 0;
    return { ...row, crmLeads, crmCpl: calculateCpl(row.spend, crmLeads, complete) };
  });
  const currencies = [...new Set(meta.accounts.map((row) => row.currency))];
  const spend = meta.accounts.reduce((sum, row) => sum + row.spend, 0);
  return { complete, crmComplete: crm.complete, metaComplete: meta.complete,
    warnings: [...crm.warnings, ...meta.warnings], fetchedAt: crm.fetchedAt, scanned: crm.scanned, totalReported: crm.totalReported,
    summary: { totalLeads: new Set(crm.leads.map((item) => item.id)).size, withUtms, campaigns: matched.campaign.size,
      adsets: matched.adset.size, ads: matched.ad.size, spend: currencies.length === 1 ? spend : null,
      currency: currencies.length === 1 ? currencies[0] : null,
      crmCpl: calculateCpl(spend, matched.campaign.size, complete && currencies.length === 1) },
    campaigns: enrich(meta.campaigns, "campaign"), adsets: enrich(meta.adsets, "adset"), ads: enrich(meta.ads, "ad") };
}

// Bounded, process-local cache; no raw CRM payloads and no browser persistence.
export function createMarketingCache<T>(ttlMs = 60000, maxEntries = 8) {
  const cache = new Map<string, { expires: number; value: T }>();
  const pending = new Map<string, Promise<T>>();
  return async (key: string, loader: () => Promise<T>): Promise<T> => {
    for (const [entry, item] of cache) if (item.expires <= Date.now()) cache.delete(entry);
    const cached = cache.get(key);
    if (cached) return cached.value;
    if (pending.has(key)) return pending.get(key)!;
    if (pending.size >= maxEntries) throw new Error("Muitas consultas simultâneas. Aguarde e tente novamente.");
    const promise = loader().then((value) => {
      if (cache.size >= maxEntries) cache.delete(cache.keys().next().value!);
      cache.set(key, { value, expires: Date.now() + ttlMs });
      return value;
    }).finally(() => pending.delete(key));
    pending.set(key, promise);
    return promise;
  };
}
export const credentialKey = (key: string) => createHash("sha256").update(key).digest("hex");

// Ritmo local por processo + contador global no Redis (datacrazyLimiter) para todos os processos juntos.
let crmQueue = Promise.resolve();
let nextCrmRequest = 0;
export function paceCrmRequest(signal?: AbortSignal) {
  const next = crmQueue.then(async () => {
    const wait = Math.max(0, nextCrmRequest - Date.now());
    if (wait) await delay(wait, undefined, { signal });
    signal?.throwIfAborted();
    nextCrmRequest = Date.now() + 1100;
    await acquireDataCrazySlot(signal); // contador global (Vercel + Railway) no Redis
  });
  crmQueue = next.catch(() => {});
  return next;
}
