import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { supabase } from "../config/supabase";
import { parseMarketingPeriod, type Period } from "../services/marketingLeadsService";
import { assertMarketingDevelopment } from "../services/marketingStore";
import { DEFAULT_INTERNAL_PHONES, lastComercialSync, phoneKey } from "../services/comercialSync";
import { getComercialSyncQueue } from "../queues/comercialQueue";
import { DEFAULT_STALL_LIMITS, RESPONSE_TRACKING_SINCE, indexByLead, leadFacts, activity, funnelByOwner, losses, origin, overview, stalled } from "../services/comercialMetrics";

/** Comercial (somente admin, somente leitura do CRM). */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

const CAVEATS = [
    `"Respondeu" só é medido a partir de ${RESPONSE_TRACKING_SINCE.split("-").reverse().join("/")} (início do WhatsApp Coex).`,
    "Etapas puladas no CRM deixam Qualificado e No-show pouco confiáveis até a higiene do funil.",
    "Telefone cadastrado errado impede ligar a conversa ao lead.",
];

async function readAll(table: string, columns: string, apply?: (q: any) => any) {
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
const loadAll = async () => {
    assertMarketingDevelopment();
    const [leads, businesses, events, messages] = await Promise.all([
        readAll("crm_leads", "id, name, created_at, campaign, ad, revenue, phone_key"),
        readAll("crm_businesses", "id, lead_id, lead_name, pipeline_name, stage_name, status, total, attendant_name, loss_reason, last_moved_at"),
        readAll("crm_stage_events", "business_id, lead_id, from_stage, to_stage, to_status, observed_at"),
        readAll("crm_messages", "lead_id, created_at, inbound, auto_site"),
    ]);
    // Só leads reais do CRM: tira conversas sem lead ligado (clientes, número errado) e números internos (Pedro, time).
    const internal = await internalPhoneKeys();
    const realLeads = leads.filter((l: any) => !l.phone_key || !internal.has(l.phone_key));
    const ids = new Set(realLeads.map((l: any) => String(l.id)));
    return { leads: realLeads, businesses, events, messages: messages.filter((m: any) => m.lead_id && ids.has(String(m.lead_id))) };
};
/** Números internos que não contam (lista no banco + variável COMERCIAL_INTERNAL_PHONES). */
async function internalPhoneKeys(): Promise<Set<string>> {
    const { data } = await supabase.from("crm_config").select("value").eq("key", "internal_phones").maybeSingle();
    const list = [...(Array.isArray(data?.value) ? data!.value : []), ...(process.env.COMERCIAL_INTERNAL_PHONES || "").split(","), ...DEFAULT_INTERNAL_PHONES];
    return new Set(list.map((p) => phoneKey(p)).filter((k): k is string => !!k));
}
async function stallLimits(): Promise<Record<string, number>> {
    const { data } = await supabase.from("crm_config").select("value").eq("key", "stall_limits").maybeSingle();
    return { ...DEFAULT_STALL_LIMITS, ...(data?.value || {}) };
}
async function refreshAvailableIn(): Promise<number> {
    const { data } = await supabase.from("marketing_sync_runs").select("status, started_at, finished_at").eq("resource_key", "comercial:sync").order("started_at", { ascending: false }).limit(1);
    const last = data?.[0];
    if (!last) return 0;
    if (last.status === "running") return 60;
    return Math.max(0, Math.ceil((Date.parse(last.finished_at || last.started_at) + 60_000 - Date.now()) / 1000));
}
const meta = async () => ({ updatedAt: await lastComercialSync(), refreshAvailableIn: await refreshAvailableIn(), caveats: CAVEATS });

function withPeriod(handler: (p: Period, req: any) => Promise<unknown>) {
    return async (req: any, res: any) => {
        let p: Period;
        try { p = parseMarketingPeriod(req.query); } catch { return res.status(400).json({ error: "Período inválido." }); }
        try { return res.json({ ...p, ...(await handler(p, req) as object), ...(await meta()) }); }
        catch { return res.status(503).json({ error: "Não foi possível ler os dados do Comercial agora." }); }
    };
}

router.get("/overview", withPeriod(async (p) => {
    const d = await loadAll();
    return { ...overview(p, d.leads, d.businesses, d.events, d.messages), stalledDeals: stalled(d.businesses, await stallLimits()).filter((b) => b.days > 3).length };
}));
router.get("/funnel", withPeriod(async (p) => { const d = await loadAll(); return funnelByOwner(p, d.leads, d.businesses, d.events, d.messages); }));
router.get("/activity", withPeriod(async (p) => { const d = await loadAll(); return activity(p, d.leads, d.businesses, d.messages); }));
router.get("/losses", withPeriod(async (p) => { const d = await loadAll(); return losses(p, d.businesses, d.events); }));
router.get("/origin", withPeriod(async (p, req) => {
    const d = await loadAll();
    const [entities, daily] = await Promise.all([
        readAll("marketing_meta_entities", "id, name", (q) => q.eq("level", "campaign")),
        readAll("marketing_meta_daily", "entity_id, spend", (q) => q.eq("level", "campaign").gte("day", p.since).lte("day", p.until)),
    ]);
    const names = new Map(entities.map((e: any) => [String(e.id), String(e.name)]));
    const spend: Record<string, number> = {};
    for (const r of daily) { const n = names.get(String(r.entity_id)); if (n) spend[n] = Math.round(((spend[n] || 0) + Number(r.spend || 0)) * 100) / 100; }
    return { rows: origin(p, d.leads, d.businesses, d.events, spend, req.query.by === "ad" ? "ad" : "campaign") };
}));
router.get("/stalled", async (_req, res) => {
    try {
        const d = await loadAll(), limits = await stallLimits();
        return res.json({ limits, rows: stalled(d.businesses, limits).map((b) => ({ ...b, url: businessUrl(b.id) })), ...(await meta()) });
    } catch { return res.status(503).json({ error: "Não foi possível ler os dados do Comercial agora." }); }
});
const leadUrl = (id: string) => (process.env.DATACRAZY_LEAD_URL?.trim() || "https://crm.datacrazy.io/leads/{id}").replace("{id}", id);
const businessUrl = (id: string) => (process.env.DATACRAZY_BUSINESS_URL?.trim() || "https://crm.datacrazy.io/business/{id}").replace("{id}", id);

/** Gaveta do lead: tudo o que temos dele (sem documentos; telefone mascarado). */
router.get("/lead/:id", async (req, res) => {
    const id = String(req.params.id);
    if (!/^[\w-]{6,64}$/.test(id)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        const [{ data: lead }, { data: deals }, { data: msgs }, { data: convs }] = await Promise.all([
            supabase.from("crm_leads").select("id, name, created_at, source, tags, campaign, ad, revenue, marketplace, commercial, phone_masked").eq("id", id).maybeSingle(),
            supabase.from("crm_businesses").select("id, lead_id, lead_name, pipeline_name, stage_name, status, total, attendant_name, loss_reason, last_moved_at").eq("lead_id", id),
            supabase.from("crm_messages").select("lead_id, created_at, inbound, auto_site").eq("lead_id", id).order("created_at"),
            supabase.from("crm_conversations").select("id, last_message_at, last_message_direction").eq("lead_id", id),
        ]);
        if (!lead) return res.status(404).json({ error: "Lead não encontrado no painel." });
        const ix = indexByLead((deals || []) as any, [], (msgs || []) as any);
        const facts = leadFacts(lead as any, ix);
        const now = Date.now();
        return res.json({
            lead, url: leadUrl(id), facts, conversations: convs || [],
            messages: { total: (msgs || []).length, lastAt: (msgs || []).at(-1)?.created_at ?? null },
            deals: (deals || []).map((d: any) => ({ ...d, url: businessUrl(d.id), daysInStage: d.last_moved_at ? Math.floor((now - Date.parse(d.last_moved_at)) / 86_400_000) : null })),
        });
    } catch { return res.status(503).json({ error: "Não foi possível ler o lead agora." }); }
});

/** Limites de dias parados por etapa (configuráveis). */
router.put("/stall-limits", async (req, res) => {
    const body = req.body || {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(body)) { const n = Number(v); if (k.length <= 60 && Number.isInteger(n) && n >= 0 && n <= 90) clean[k] = n; }
    try {
        assertMarketingDevelopment();
        const { error } = await supabase.from("crm_config").upsert({ key: "stall_limits", value: clean, updated_at: new Date().toISOString() }, { onConflict: "key" });
        if (error) throw error;
        return res.json({ limits: { ...DEFAULT_STALL_LIMITS, ...clean } });
    } catch { return res.status(503).json({ error: "Não foi possível salvar os limites." }); }
});
/** "Atualizar": só coloca um pedido na fila do worker do Railway (quem chama o DataCrazy é só o worker). Máx. 1 por minuto. */
router.post("/refresh", async (_req, res) => {
    const wait = await refreshAvailableIn().catch(() => 0);
    if (wait > 0) return res.status(429).json({ error: `Atualização recente. Tente de novo em ${wait} s.`, refreshAvailableIn: wait });
    try {
        assertMarketingDevelopment();
        // Um pedido por minuto (jobId do minuto): cliques repetidos não enfileiram de novo.
        await getComercialSyncQueue().add("comercial-refresh", { trigger: "refresh" }, { jobId: `comercial-refresh-${Math.floor(Date.now() / 60_000)}`, removeOnComplete: 50, removeOnFail: 50 });
        return res.status(202).json({ ok: true, queued: true, refreshAvailableIn: 60, message: "Atualização na fila. Os números novos aparecem em 1 a 3 minutos." });
    } catch { return res.status(503).json({ error: "Não foi possível pedir a atualização agora. Os dados já salvos foram preservados." }); }
});

export default router;
