import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { isActiveAdmin, requireSection } from "../middlewares/requireAdmin";
import { supabase } from "../config/supabase";
import { parseMarketingPeriod, type Period } from "../services/marketingLeadsService";
import { assertMarketingDevelopment } from "../services/marketingStore";
import { internalPhoneKeys, lastComercialSync } from "../services/comercialSync";
import { getComercialSyncQueue } from "../queues/comercialQueue";
import { DEFAULT_SDR_CONFIG, LOSS_REASONS, RESULTS, ROUND_SCOPES, ROUND_TARGETS, SDR_KEYS, ADMIN_ONLY_KEYS, isAbandoned, brDay, periodStart, pruneByAt, sdrMetrics, type SdrResultsByDay, buildFila, canRequestRound, cleanSdrConfig, diffSdrConfig, type Round, type SdrConfig } from "../services/comercialSdr";
import { DEFAULT_STALL_LIMITS, RESPONSE_TRACKING_SINCE, indexByLead, leadFacts, activity, funnelByOwner, losses, origin, overview, stalled } from "../services/comercialMetrics";

/** Comercial (somente admin, somente leitura do CRM). */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireSection("comercial")(req as AuthenticatedRequest, res, next)); // admin ou acesso extra "comercial"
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
        readAll("crm_leads", "id, name, created_at, campaign, ad, revenue, phone_key, tags, commercial, source"),
        readAll("crm_businesses", "id, lead_id, lead_name, pipeline_name, stage_name, status, total, attendant_name, loss_reason, last_moved_at"),
        readAll("crm_stage_events", "business_id, lead_id, from_stage, to_stage, to_status, observed_at"),
        readAll("crm_messages", "lead_id, created_at, inbound, auto_site"),
    ]);
    // Só leads reais do CRM: tira conversas sem lead ligado (clientes, número errado) e números internos (Pedro, time).
    const internal = await internalPhoneKeys();
    // Quiz/formulário abandonado não entra em nenhuma conta do Comercial (decisão do Kaue, 05/11): estraga a métrica.
    const realLeads = leads.filter((l: any) => (!l.phone_key || !internal.has(l.phone_key)) && !isAbandoned(l));
    const ids = new Set(realLeads.map((l: any) => String(l.id)));
    const abandoned = new Set(leads.filter((l: any) => isAbandoned(l)).map((l: any) => String(l.id)));
    return {
        leads: realLeads, businesses: businesses.filter((b: any) => !b.lead_id || !abandoned.has(String(b.lead_id))),
        events: events.filter((e: any) => !e.lead_id || !abandoned.has(String(e.lead_id))),
        messages: messages.filter((m: any) => m.lead_id && ids.has(String(m.lead_id))),
    };
};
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

/* ---------- Operação SDR (fila do Henrique e loop com o Claude). Grava só em crm_config; nada vai ao DataCrazy nem a lead. ---------- */
async function readCfg<T>(key: string, fallback: T): Promise<T> {
    const { data, error } = await supabase.from("crm_config").select("value").eq("key", key).maybeSingle();
    if (error) throw error;
    return (data?.value as T) ?? fallback;
}
async function writeCfg(key: string, value: unknown) {
    const { error } = await supabase.from("crm_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw error;
}
/** Autor vindo do token (id e e-mail), nunca do user_metadata, que o próprio usuário pode editar (R2). */
const who = (req: any) => String(req.user?.email || req.user?.id || "Painel").slice(0, 80);
const sdrConfig = async () => cleanSdrConfig(await readCfg<Partial<SdrConfig>>(SDR_KEYS.config, {}), DEFAULT_SDR_CONFIG);

router.get("/sdr", async (req, res) => {
    try {
        assertMarketingDevelopment();
        const cfg = await sdrConfig();
        const monthStart = periodStart("mes");
        const [d, history, corrections, results, rounds, flows, spendRows] = await Promise.all([
            loadAll(), readCfg<any[]>(SDR_KEYS.history, []), readCfg<Record<string, any>>(SDR_KEYS.corrections, {}),
            readCfg<SdrResultsByDay>(SDR_KEYS.results, {}), readCfg<Round[]>(SDR_KEYS.rounds, []), readCfg<any[]>(SDR_KEYS.flows, []),
            readAll("marketing_meta_daily", "spend", (q) => q.eq("level", "campaign").gte("day", monthStart)).catch(() => null),
        ]);
        // Nome da campanha e do anúncio quando o CRM guardou só o ID da Meta.
        const entities = await readAll("marketing_meta_entities", "id, name").catch(() => [] as any[]);
        const metaNames = Object.fromEntries(entities.map((e: any) => [String(e.id), String(e.name)]));
        const fila = buildFila(d.leads as any, d.businesses as any, d.events as any, cfg).map((f) => ({ ...f, url: leadUrl(f.leadId) }));
        const spendMonth = spendRows ? Math.round(spendRows.reduce((s: number, r: any) => s + Number(r.spend || 0), 0) * 100) / 100 : null;
        const metrics = sdrMetrics(d.leads as any, d.businesses as any, d.events as any, d.messages as any, results, cfg, spendMonth, Date.now(), metaNames);
        const today = brDay();
        metrics.conversations.awaitingUs = metrics.conversations.awaitingUs.map((a) => ({ ...a, url: leadUrl(a.leadId) }));
        const inFila = new Set([...fila.map((f) => f.leadId), ...metrics.conversations.awaitingUs.map((a) => a.leadId)]);
        return res.json({
            config: cfg, history: history.slice(0, 50), fila, metrics, flows,
            corrections: Object.fromEntries(Object.entries(corrections).filter(([id]) => inFila.has(id))),
            results: results[today] || {}, isAdmin: isActiveAdmin((req as any).user),
            rounds: rounds.filter((r) => brDay(Date.parse(r.at)) === today), ...(await meta()),
        });
    } catch { return res.status(503).json({ error: "Não foi possível ler a Operação SDR agora." }); }
});
router.put("/sdr/config", async (req, res) => {
    try {
        assertMarketingDevelopment();
        const before = await sdrConfig();
        const body = { ...(req.body || {}) };
        if (!isActiveAdmin((req as any).user)) for (const k of ADMIN_ONLY_KEYS) delete body[k]; // quem aprova: só admin muda (R3)
        const after = cleanSdrConfig(body, before);
        const changes = diffSdrConfig(before, after);
        if (!changes.length) return res.json({ config: before, changes });
        await writeCfg(SDR_KEYS.config, after);
        const history = await readCfg<any[]>(SDR_KEYS.history, []);
        const at = new Date().toISOString(), by = who(req);
        await writeCfg(SDR_KEYS.history, [...changes.map((c) => ({ at, by, change: c })), ...history].slice(0, 200));
        return res.json({ config: after, changes });
    } catch { return res.status(503).json({ error: "Não foi possível salvar as configurações." }); }
});
const LEAD_ID = /^[\w-]{6,64}$/;
async function leadExists(id: string) {
    const { data, error } = await supabase.from("crm_leads").select("id").eq("id", id).maybeSingle();
    if (error) throw error;
    return !!data;
}
router.post("/sdr/correcao", async (req, res) => {
    const leadId = String(req.body?.leadId || ""), text = String(req.body?.text || "").trim();
    if (!LEAD_ID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    if (!text || text.length > 1000) return res.status(400).json({ error: "Escreva a correção (até 1.000 caracteres)." });
    try {
        assertMarketingDevelopment();
        if (!(await leadExists(leadId))) return res.status(404).json({ error: "Lead não encontrado no painel." });
        const all = await readCfg<Record<string, any>>(SDR_KEYS.corrections, {});
        all[leadId] = { text, at: new Date().toISOString(), by: who(req), status: "fila" };
        await writeCfg(SDR_KEYS.corrections, pruneByAt(all, 500));
        return res.json({ correction: all[leadId] });
    } catch { return res.status(503).json({ error: "Não foi possível salvar a correção." }); }
});
router.post("/sdr/resultado", async (req, res) => {
    const leadId = String(req.body?.leadId || ""), result = String(req.body?.result || ""), reason = req.body?.reason ? String(req.body.reason) : null;
    if (!LEAD_ID.test(leadId) || !RESULTS.includes(result as any)) return res.status(400).json({ error: "Resultado inválido." });
    if (result === "perdido" && (!reason || !LOSS_REASONS.includes(reason))) return res.status(400).json({ error: "Escolha o motivo da perda." });
    try {
        assertMarketingDevelopment();
        if (!(await leadExists(leadId))) return res.status(404).json({ error: "Lead não encontrado no painel." });
        const all = await readCfg<Record<string, Record<string, any>>>(SDR_KEYS.results, {});
        const today = brDay();
        const day = { ...(all[today] || {}), [leadId]: { result, reason, at: new Date().toISOString(), by: who(req) } };
        const keep = Object.keys(all).sort().slice(-13); // guarda só os últimos 14 dias
        await writeCfg(SDR_KEYS.results, { ...Object.fromEntries(keep.map((k) => [k, all[k]])), [today]: day });
        return res.json({ result: day[leadId] });
    } catch { return res.status(503).json({ error: "Não foi possível registrar o resultado." }); }
});
router.post("/sdr/rodada", async (req, res) => {
    const scope = String(req.body?.scope || ""), target = String(req.body?.target || "fila");
    if (!ROUND_SCOPES[scope] || !ROUND_TARGETS[target]) return res.status(400).json({ error: "Escopo inválido." });
    try {
        assertMarketingDevelopment();
        const cfg = await sdrConfig();
        const rounds = await readCfg<Round[]>(SDR_KEYS.rounds, []);
        const gate = canRequestRound(rounds, cfg);
        if (gate.ok === false) return res.status(429).json({ error: gate.error });
        const round: Round = { id: `r${Date.now()}`, at: new Date().toISOString(), by: who(req), scope, target, label: `${ROUND_SCOPES[scope]} · ${ROUND_TARGETS[target]}`, status: "pedido" };
        await writeCfg(SDR_KEYS.rounds, [...rounds, round].slice(-100));
        return res.status(202).json({ round });
    } catch { return res.status(503).json({ error: "Não foi possível pedir a rodada agora." }); }
});
router.post("/sdr/rodada/:id/cancelar", async (req, res) => {
    const id = String(req.params.id);
    if (!/^r\d{10,16}$/.test(id)) return res.status(400).json({ error: "Rodada inválida." });
    try {
        assertMarketingDevelopment();
        const rounds = await readCfg<Round[]>(SDR_KEYS.rounds, []);
        const r = rounds.find((x) => x.id === id);
        if (!r) return res.status(404).json({ error: "Rodada não encontrada." });
        if (r.status !== "pedido") return res.status(409).json({ error: "Essa rodada já foi pega pelo Mac e não pode ser cancelada." });
        r.status = "cancelada"; r.summary = `Cancelada por ${who(req)}`; r.doneAt = new Date().toISOString();
        await writeCfg(SDR_KEYS.rounds, rounds);
        return res.json({ round: r });
    } catch { return res.status(503).json({ error: "Não foi possível cancelar a rodada." }); }
});
/** Rascunho de fluxo novo: só fica guardado (nasce inativo). Quem executa fluxo é o motor da fase 2, nunca esta tela. */
const FLOW_FIELDS: Record<string, string[]> = {
    gatilho: ["Lead entrou na etapa", "Lead tocou num botão", "Lead sem resposta há X dias", "Preencheu o quiz"],
    etapa: ["NOVO LEAD", "D1", "D2", "D3", "D5", "D7", "Remarketing"],
    condicao: ["Grupo A", "100k+", "Todos"],
    mensagem: ["mm_cadencia_d2_v1", "mm_cadencia_d3_v1", "mm_cadencia_d5_vespera_v1", "Novo template (vai para a Meta)"],
    depois: ["Criar atividade Ligar para o Henrique", "Mover para a etapa seguinte", "Avisar o Kaue"],
};
router.post("/sdr/fluxo", async (req, res) => {
    const b = req.body || {};
    const nome = String(b.nome || "").trim(), espera = Number(b.espera);
    if (!nome || nome.length > 80) return res.status(400).json({ error: "Dê um nome ao fluxo (até 80 caracteres)." });
    if (!Number.isInteger(espera) || espera < 0 || espera > 30) return res.status(400).json({ error: "Espera inválida (0 a 30 dias)." });
    for (const [k, opts] of Object.entries(FLOW_FIELDS)) if (!opts.includes(b[k])) return res.status(400).json({ error: "Fluxo inválido." });
    try {
        assertMarketingDevelopment();
        const flows = await readCfg<any[]>(SDR_KEYS.flows, []);
        if (flows.length >= 50) return res.status(400).json({ error: "Limite de 50 rascunhos." });
        const flow = { id: `f${Date.now()}`, nome, ...Object.fromEntries(Object.keys(FLOW_FIELDS).map((k) => [k, b[k]])), espera, status: "rascunho", at: new Date().toISOString(), by: who(req) };
        await writeCfg(SDR_KEYS.flows, [...flows, flow]);
        return res.status(201).json({ flow });
    } catch { return res.status(503).json({ error: "Não foi possível salvar o rascunho." }); }
});

export default router;
