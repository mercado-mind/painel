import type { MetaMetric, MetaSnapshot, Period } from "./marketingLeadsService";
import { marketingGraph, MarketingMetaError } from "./marketingGraphService";

type Row = Record<string, any>;
const outcomeTypes = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_conversion.messaging_conversation_started_7d", "onsite_conversion.total_messaging_connection", "link_click", "purchase"];
const number = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;

/** Separate from /overview so CRM failures cannot interrupt Meta Ads or Instagram. */
export async function fetchMetaAttribution(period: Period, token: string, configuredAccount?: string, fetcher?: typeof fetch): Promise<MetaSnapshot> {
  const result: MetaSnapshot = { campaigns: [], adsets: [], ads: [], accounts: [], complete: true, warnings: [] };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  const warn = (message: string) => { result.complete = false; result.warnings.push(message); };
  const collect = async (path: string, params: Record<string, string>): Promise<Row[]> => {
    const rows: Row[] = [];
    const cursors = new Set<string>();
    let after: string | undefined;
    for (let page = 0; page < 20; page++) {
      const url = new URL(`https://graph.facebook.com/v24.0/${path}`);
      url.search = new URLSearchParams({ limit: "100", ...params, ...(after ? { after } : {}) }).toString();
      let data: Row;
      if (fetcher) {
        const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        data = await response.json() as Row;
        if (!response.ok || data.error) throw new Error("Meta indisponível");
      } else data = await marketingGraph(path, token, Object.fromEntries(url.searchParams), controller.signal);
      if (!Array.isArray(data.data)) throw new Error("Meta indisponível");
      rows.push(...data.data);
      if (!data.paging?.next) return rows;
      after = data.paging?.cursors?.after;
      if (!after || cursors.has(after)) { warn("A Meta retornou paginação incompleta ou repetida."); return rows; }
      cursors.add(after);
    }
    warn("A consulta Meta atingiu o limite de páginas. O CPL está indisponível.");
    return rows;
  };
  try {
    let accounts: Row[] = [];
    try { accounts = await collect("me/adaccounts", { fields: "id,name,currency" }); }
    catch (error) { warn(error instanceof MarketingMetaError ? error.message : "Não foi possível confirmar todas as contas da Meta."); }
    if (configuredAccount) {
      const id = configuredAccount.startsWith("act_") ? configuredAccount : `act_${configuredAccount}`;
      if (!accounts.some((row) => row.id === id)) accounts.push({ id });
    }
    if (!accounts.length) warn("Nenhuma conta de anúncios da Meta disponível para atribuição.");
    for (const account of accounts.slice(0, 20)) {
      try {
        const time_range = JSON.stringify(period);
        const metrics = "spend,actions,impressions,clicks";
        const [accountInsights, campaignRows, setRows, adRows, campaignInsights, setInsights, adInsights] = await Promise.all([
          collect(`${account.id}/insights`, { fields: metrics, level: "account", time_range }),
          collect(`${account.id}/campaigns`, { fields: "id,name,effective_status,status,daily_budget,lifetime_budget" }),
          collect(`${account.id}/adsets`, { fields: "id,name,campaign_id,effective_status,status,daily_budget,lifetime_budget" }),
          collect(`${account.id}/ads`, { fields: "id,name,campaign_id,adset_id,effective_status,status" }),
          collect(`${account.id}/insights`, { fields: `campaign_id,campaign_name,${metrics}`, level: "campaign", time_range }),
          collect(`${account.id}/insights`, { fields: `campaign_id,adset_id,adset_name,${metrics}`, level: "adset", time_range }),
          collect(`${account.id}/insights`, { fields: `campaign_id,adset_id,ad_id,ad_name,${metrics}`, level: "ad", time_range }),
        ]);
        if (!account.currency) warn("A moeda de uma conta Meta não pôde ser confirmada.");
        result.accounts.push({ id: String(account.id), currency: account.currency || "BRL", spend: accountInsights.reduce((sum, row) => sum + number(row.spend), 0) });
        const merge = (catalog: Row[], insights: Row[], level: "campaign" | "adset" | "ad"): MetaMetric[] => {
          const byId = new Map(insights.map((row) => [String(row[`${level}_id`]), row]));
          const items = new Map(catalog.map((row) => [String(row.id), row]));
          // Retain historical campaigns/ads even when they no longer appear in the current catalog.
          for (const [id, row] of byId) if (!items.has(id)) items.set(id, { ...row, id, name: row[`${level}_name`], status: "HISTORICAL" });
          return [...items.values()].map((row) => {
            const insight = byId.get(String(row.id));
            const action = outcomeTypes.map((type) => insight?.actions?.find((item: Row) => item.action_type === type)).find(Boolean);
            return { id: String(row.id), name: row.name || String(row.id), accountId: String(account.id), currency: account.currency || "BRL",
              status: row.effective_status || row.status || "UNKNOWN", spend: number(insight?.spend), results: number(action?.value), resultType: action?.action_type || null,
              ...(row.campaign_id ? { campaignId: String(row.campaign_id) } : {}), ...(row.adset_id ? { adsetId: String(row.adset_id) } : {}) };
          });
        };
        result.campaigns.push(...merge(campaignRows, campaignInsights, "campaign"));
        result.adsets.push(...merge(setRows, setInsights, "adset"));
        result.ads.push(...merge(adRows, adInsights, "ad"));
      } catch (error) { warn(error instanceof MarketingMetaError ? error.message : "Não foi possível concluir as métricas e o catálogo de uma conta Meta."); }
    }
    if (accounts.length > 20) warn("A consulta foi limitada a 20 contas Meta.");
  } finally { clearTimeout(timer); }
  result.warnings = [...new Set(result.warnings)];
  return result;
}
