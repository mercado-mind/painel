import { supabase } from "../config/supabase";
import { assertMarketingDevelopment } from "./marketingStore";
import { internalPhoneKeys } from "./comercialSync";
import { DEFAULT_SDR_CONFIG, SDR_KEYS, cleanSdrConfig, isAbandoned, isInternalLead, type SdrConfig } from "./comercialSdr";

/** Leitura do espelho do CRM (crm_*) e das chaves de configuração (crm_config), usada pela API do Comercial e pelo robô da Operação SDR. */
export async function readAll(table: string, columns: string, apply?: (q: any) => any) {
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
        let q = supabase.from(table).select(columns).range(from, from + 999);
        if (apply) q = apply(q);
        const { data, error } = await q;
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    return rows;
}
export const loadComercialData = async () => {
    assertMarketingDevelopment();
    const [leads, businesses, events, messages] = await Promise.all([
        readAll("crm_leads", "id, name, created_at, campaign, ad, revenue, phone_key, tags, commercial, source"),
        readAll("crm_businesses", "id, lead_id, lead_name, pipeline_name, stage_name, status, total, attendant_name, loss_reason, last_moved_at"),
        readAll("crm_stage_events", "business_id, lead_id, from_stage, to_stage, to_status, observed_at"),
        readAll("crm_messages", "lead_id, created_at, inbound, auto_site, auto_msg"),
    ]);
    // Só leads reais do CRM: tira conversas sem lead ligado (clientes, número errado) e números internos (Pedro, time).
    const internal = await internalPhoneKeys();
    // Quiz/formulário abandonado não entra em nenhuma conta do Comercial (decisão do Kaue, 05/11): estraga a métrica.
    const realLeads = leads.filter((l: any) => (!l.phone_key || !internal.has(l.phone_key)) && !isAbandoned(l) && !isInternalLead(l));
    const ids = new Set(realLeads.map((l: any) => String(l.id)));
    const abandoned = new Set(leads.filter((l: any) => isAbandoned(l)).map((l: any) => String(l.id)));
    return {
        leads: realLeads, businesses: businesses.filter((b: any) => !b.lead_id || !abandoned.has(String(b.lead_id))),
        events: events.filter((e: any) => !e.lead_id || !abandoned.has(String(e.lead_id))),
        messages: messages.filter((m: any) => m.lead_id && ids.has(String(m.lead_id))),
    };
};

export async function readCfg<T>(key: string, fallback: T): Promise<T> {
    const { data, error } = await supabase.from("crm_config").select("value").eq("key", key).maybeSingle();
    if (error) throw error;
    return (data?.value as T) ?? fallback;
}
export async function writeCfg(key: string, value: unknown) {
    const { error } = await supabase.from("crm_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw error;
}
/** Autor vindo do token (id e e-mail), nunca do user_metadata, que o próprio usuário pode editar (R2). */
export const sdrConfig = async () => cleanSdrConfig(await readCfg<Partial<SdrConfig>>(SDR_KEYS.config, {}), DEFAULT_SDR_CONFIG);
