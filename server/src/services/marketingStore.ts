import { supabase } from "../config/supabase";
import { DEVELOPMENT_SUPABASE_REF, detectSupabaseProject } from "../config/supabaseProject";
import { leadCommercialProfile, periodBoundsUtc, type CommercialLead, type CrmSnapshot, type MetaSnapshot, type Period } from "./marketingLeadsService";

type Database = Pick<typeof supabase, "from" | "rpc">;
/**
 * Marketing/Comercial gravam só no banco de desenvolvimento, a não ser que a produção seja liberada
 * explicitamente com MARKETING_PERSISTENCE_ENABLED=true (aprovação do Pedro, 29/10).
 */
export function assertMarketingDevelopment() {
  if (detectSupabaseProject() === "test") return;
  if (process.env.MARKETING_PERSISTENCE_ENABLED === "true") return;
  let host = "";
  try { host = new URL(process.env.SUPABASE_URL || "").hostname; } catch { /* fail closed */ }
  if (host !== `${DEVELOPMENT_SUPABASE_REF}.supabase.co`) throw new Error("A persistência de Marketing está habilitada somente no banco de desenvolvimento.");
}
export const periodKey = (dataset: string, period: Period) => `${dataset}:${period.since}:${period.until}`;
const emptyMeta = (): MetaSnapshot => ({ accounts: [], campaigns: [], adsets: [], ads: [], complete: false, warnings: ["Dados Meta ainda não sincronizados para este período."] });

export function preservePartialSnapshot(previous: Record<string, any> | null, incoming: Record<string, any>, complete: boolean) {
  if (!previous || complete) return incoming;
  const merged = { ...incoming };
  for (const key of ["accounts", "campaigns", "adsets", "ads", "instagram"]) {
    if (!Array.isArray(previous[key]) || !Array.isArray(incoming[key])) continue;
    const rows = new Map(previous[key].map((row: any) => [String(row.id || row.accountId), row]));
    for (const row of incoming[key]) rows.set(String(row.id || row.accountId), row);
    merged[key] = [...rows.values()];
  }
  return merged;
}

export function createMarketingStore(db: Database, assertDatabase = assertMarketingDevelopment) {
  const check = (error: unknown) => { if (error) throw new Error("Não foi possível acessar os dados salvos de Marketing."); };
  return {
    async claim(resourceKey: string): Promise<string | null> {
      assertDatabase();
      const { data, error } = await db.rpc("marketing_claim_sync", { p_resource_key: resourceKey });
      check(error); return typeof data === "string" ? data : null;
    },
    async fail(runId: string) {
      assertDatabase();
      const { error } = await db.from("marketing_sync_runs").update({ status: "error", finished_at: new Date().toISOString(), diagnostics: { reason: "provider_or_storage_error" } }).eq("id", runId).eq("status", "running");
      check(error);
    },
    async saveLeads(runId: string, period: Period, crm: CrmSnapshot, meta: MetaSnapshot) {
      assertDatabase();
      const previous = !meta.complete ? await this.snapshot(periodKey("meta", period)) : null;
      const storedMeta = preservePartialSnapshot(previous?.payload as Record<string, any> || null, meta, meta.complete);
      const leads = crm.leads.filter((lead) => Object.values(lead.utms).some(Boolean)).map((lead) => ({ ...lead, profile: leadCommercialProfile(lead) }));
      const { error } = await db.rpc("marketing_save_lead_window", { p_run_id: runId, p_since: period.since, p_until: period.until,
        p_crm: { ...crm, leads }, p_meta: storedMeta });
      check(error);
    },
    async saveSnapshot(runId: string, key: string, dataset: "funds" | "overview", payload: Record<string, unknown>, complete: boolean, period?: Period) {
      assertDatabase();
      const previous = !complete ? await this.snapshot(key) : null;
      const storedPayload = preservePartialSnapshot(previous?.payload as Record<string, any> || null, payload, complete);
      const { error } = await db.rpc("marketing_save_snapshot", { p_run_id: runId, p_snapshot_key: key, p_dataset: dataset,
        p_payload: storedPayload, p_complete: complete, p_since: period?.since ?? null, p_until: period?.until ?? null });
      check(error);
    },
    async snapshot(key: string) {
      assertDatabase();
      const { data, error } = await db.from("marketing_snapshots").select("payload,complete,fetched_at").eq("snapshot_key", key).maybeSingle();
      check(error);
      return data ? { payload: data.payload, complete: data.complete, fetchedAt: data.fetched_at } : null;
    },
    async loadLeads(period: Period): Promise<{ crm: CrmSnapshot; meta: MetaSnapshot; needsSync: boolean }> {
      assertDatabase();
      const leads: CommercialLead[] = [];
      const warnings: string[] = [];
      for (let offset = 0; offset < 50000; offset += 1000) {
        const { data, error } = await db.from("marketing_leads").select("lead_id,created_at,name,source_channel,utm_source,utm_medium,utm_campaign,utm_term,utm_content,tags,commercial")
          .eq("active", true).gte("created_at", periodBoundsUtc(period).from).lte("created_at", periodBoundsUtc(period).to)
          .order("created_at", { ascending: false }).order("lead_id", { ascending: true }).range(offset, offset + 999);
        check(error);
        for (const row of data || []) leads.push({ id: row.lead_id, name: row.name, createdAt: row.created_at, source: row.source_channel,
          utms: { utm_source: row.utm_source, utm_medium: row.utm_medium, utm_campaign: row.utm_campaign, utm_term: row.utm_term, utm_content: row.utm_content },
          tags: row.tags as string[], commercial: row.commercial as CommercialLead["commercial"] });
        if (!data || data.length < 1000) break;
        if (offset === 49000) warnings.push("Leitura limitada a 50 mil leads. Reduza o período.");
      }
      const { data: window, error } = await db.from("marketing_snapshots").select("payload,complete,fetched_at").eq("dataset", "crm")
        .lte("since", period.since).gte("until", period.until).order("fetched_at", { ascending: false }).limit(1).maybeSingle();
      check(error);
      const savedMeta = await this.snapshot(periodKey("meta", period));
      let meta = savedMeta ? savedMeta.payload as unknown as MetaSnapshot : emptyMeta();
      if (!savedMeta) {
        const { data: latest, error: catalogError } = await db.from("marketing_snapshots").select("payload").eq("dataset", "meta").order("fetched_at", { ascending: false }).limit(1).maybeSingle();
        check(catalogError);
        if (latest) {
          const catalog = latest.payload as unknown as MetaSnapshot;
          // Reuse stored names across date ranges, never reuse another period's spend/results.
          const namesOnly = (rows: MetaSnapshot["campaigns"]) => (rows || []).map((row) => ({ ...row, spend: 0, results: 0, resultType: null }));
          meta = { ...emptyMeta(), campaigns: namesOnly(catalog.campaigns), adsets: namesOnly(catalog.adsets), ads: namesOnly(catalog.ads) };
        }
      }
      const payload = (window?.payload || {}) as Record<string, any>;
      if (!window) warnings.push("Nenhum período completo salvo. Use Sincronizar APIs para importar os leads.");
      return {
        crm: { leads, complete: Boolean(window?.complete) && !warnings.length, warnings: [...(payload.warnings || []), ...warnings], scanned: payload.scanned ?? leads.length,
          totalReported: payload.totalReported ?? null, fetchedAt: window?.fetched_at || new Date().toISOString() },
        meta, needsSync: !window,
      };
    },
  };
}
export const marketingStore = createMarketingStore(supabase);
