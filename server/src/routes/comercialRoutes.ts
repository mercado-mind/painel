import { type MetaEnt } from "../services/comercialMetrics";
import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { isActiveAdmin, requireSection } from "../middlewares/requireAdmin";
import { supabase } from "../config/supabase";
import { parseMarketingPeriod, type Period } from "../services/marketingLeadsService";
import { assertMarketingDevelopment } from "../services/marketingStore";
import { lastComercialSync } from "../services/comercialSync";
import { GoalsService } from "../services/goalsService";
import { loadComercialData as loadAll, readAll, readCfg, sdrConfig, writeCfg } from "../services/comercialData";
import { getComercialSyncQueue, getSdrRoundQueue } from "../queues/comercialQueue";
import { enqueueMarketingFill } from "../queues/marketingQueue";
import { SDR_AUDIO_QUEUE_KEY, hasTranscriber, processAudioQueue } from "../services/sdrTranscribe";
import { QUALIF_QUESTIONS, SDR_FICHAS_KEY, SDR_PULSE_KEY, FICHA_FRESH_MS, bumpPulse, cleanAnswers, qualificationNote, noteSafe, type Ficha } from "../services/sdrLead";
import { SDR_CRM_WRITES_KEY, crmWriteEnabled, type CrmWrite, type CrmWriteJob } from "../services/sdrCrmWrite";
import { TAG_ATIVA, TAG_AULA_QUARTA, TAG_AULA_QUINTA, conviteAulaAgora, cleanCadenciaCfg, janelaAberta, motivoFora, proximaJanela, enviosEstimados, cadenciaHoje, jobIdSeguro, PASSOS, brParts as cadBrParts, type CadenciaCfg } from "../services/sdrCadencia";
import { NEW_WINDOW_H, type ChegandoState } from "../services/sdrNovos";
import { SDR_IA_CFG_KEY, SDR_IA_USO_KEY, IA_CFG_PADRAO, IA_CONHECIMENTO, REGRAS_FIXAS, cleanIaCfg, montarSistema, turnoSimulado, faturamentoDoQuiz, type IaCfg, type Msg } from "../services/sdrIa";
import { sdrInstance, evoCfg, estadoInstancia, conectarInstancia, webhookSecret, juntarMensagens } from "../services/sdrEvolution";
import { PRICES, sdrApiKey } from "../services/sdrRobot";
import { SDR_IA_LOG_KEY, SDR_IA_DIAG_KEY, type IaLog } from "../services/sdrIaRunner";
import { periodMetrics, proposeApproval, STAGE_IDS, SDR_CADENCE_STAGE_IDS, DEFAULT_SDR_CONFIG, LOSS_REASONS, RESULTS, ROUND_SCOPES, ROUND_TARGETS, SDR_KEYS, SDR_USAGE_KEY, ADMIN_ONLY_KEYS, isAbandoned, filaForToday, crmStatusByLead, closerToday, itemsForLeads, responseByStage, conversationList, signalsSummary, waitingMap, rates14, type FilaSnapshot, brDay, periodStart, pruneByAt, sdrMetrics, type SdrResultsByDay, buildFila, canRequestRound, cleanSdrConfig, diffSdrConfig, type Round, type SdrConfig } from "../services/comercialSdr";
import { DEFAULT_STALL_LIMITS, RESPONSE_TRACKING_SINCE, inPeriod, indexByLead, leadFacts, activity, funnelByOwner, losses, origin, overview, stalled } from "../services/comercialMetrics";

/** Comercial (somente admin). Lê o CRM; a única gravação no DataCrazy é a da Operação SDR (sdrCrmWrite, após clique humano). */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireSection("comercial")(req as AuthenticatedRequest, res, next)); // admin ou acesso extra "comercial"
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

const CAVEATS = [
    `"Respondeu" só é medido a partir de ${RESPONSE_TRACKING_SINCE.split("-").reverse().join("/")} (início do WhatsApp Coex).`,
    "Etapas puladas no CRM deixam Qualificado e No-show pouco confiáveis até a higiene do funil.",
    "Telefone cadastrado errado impede ligar a conversa ao lead.",
];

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
    const [d, spendRows, lastDay] = await Promise.all([
        loadAll(),
        // Gasto Meta do período (só o banco do painel; nenhuma chamada à Meta nem ao DataCrazy aqui).
        readAll("marketing_meta_daily", "spend", (q) => q.eq("level", "campaign").gte("day", p.since).lte("day", p.until)).catch(() => null),
        supabase.from("marketing_meta_daily").select("day").eq("level", "campaign").order("day", { ascending: false }).limit(1).then((r: any) => r.data || [], () => []),
    ]);
    const spend = spendRows ? Math.round(spendRows.reduce((sum: number, r: any) => sum + Number(r.spend || 0), 0) * 100) / 100 : null;
    // Custo de aquisição usa só leads que vieram de anúncio (mesma regra de Tráfego pago): quem tem campanha ou anúncio no link, menos o link da bio.
    const ix = indexByLead(d.businesses, d.events, []);
    const deAnuncio = d.leads.filter((l: any) => [l.campaign, l.ad].some((x: any) => x && String(x).trim() && String(x).trim() !== "link_in_bio"));
    const fatos = deAnuncio.map((l: any) => ({ l, f: leadFacts(l, ix) }));
    const pago = { leads: fatos.filter((x) => inPeriod(x.l.created_at, p)).length, meetings: fatos.filter((x) => inPeriod(x.f.meetingAt, p)).length, won: fatos.filter((x) => inPeriod(x.f.wonAt, p)).length };
    return { ...overview(p, d.leads, d.businesses, d.events, d.messages), stalledDeals: stalled(d.businesses, await stallLimits()).filter((b) => b.days > 3).length,
        spend, spendUntil: (lastDay as any[])[0]?.day ?? null, pago };
}));
router.get("/funnel", withPeriod(async (p) => { const d = await loadAll(); return funnelByOwner(p, d.leads, d.businesses, d.events, d.messages); }));
router.get("/activity", withPeriod(async (p) => { const d = await loadAll(); return activity(p, d.leads, d.businesses, d.messages); }));
router.get("/losses", withPeriod(async (p) => { const d = await loadAll(); return losses(p, d.businesses, d.events); }));
router.get("/origin", withPeriod(async (p, req) => {
    const d = await loadAll();
    const [entities, daily, lastDay] = await Promise.all([
        readAll("marketing_meta_entities", "id, name, level, campaign_id, adset_id", (q) => q.in("level", ["campaign", "adset", "ad"])),
        readAll("marketing_meta_daily", "entity_id, level, spend", (q) => q.in("level", ["campaign", "ad"]).gte("day", p.since).lte("day", p.until)),
        supabase.from("marketing_meta_daily").select("day").eq("level", "campaign").order("day", { ascending: false }).limit(1).then((r: any) => r.data || [], () => []),
    ]);
    const ents = new Map<string, MetaEnt>(entities.map((e: any) => [String(e.id), { id: String(e.id), level: e.level, name: String(e.name), campaign_id: e.campaign_id ? String(e.campaign_id) : null, adset_id: e.adset_id ? String(e.adset_id) : null }]));
    // Gasto somado por ID (nome se repete entre cópias de campanha).
    const spend: Record<string, number> = {}, adSpend: Record<string, number> = {};
    let spendTotal = 0;
    for (const r of daily) {
        const v = Number(r.spend || 0), id = String(r.entity_id);
        if (r.level === "campaign") { spendTotal += v; spend[id] = Math.round(((spend[id] || 0) + v) * 100) / 100; }
        else adSpend[id] = Math.round(((adSpend[id] || 0) + v) * 100) / 100;
    }
    return { rows: origin(p, d.leads, d.businesses, d.events, spend, req.query.by === "ad" ? "ad" : "campaign", adSpend, ents), spendTotal: Math.round(spendTotal * 100) / 100, spendUntil: lastDay[0]?.day ?? null };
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

/* ---------- Operação SDR (fila do Henrique e loop com o Claude). Guarda em crm_config; ao DataCrazy vão só as notas e a linha da atividade pedidas por clique (sdrCrmWrite, interruptor SDR_CRM_WRITE). ---------- */
const who = (req: any) => String(req.user?.email || req.user?.id || "Painel").slice(0, 80);

/** Proposta do dia de cada lead da lista (mesma regra das rotinas), com o negócio e a etapa atual no CRM. */
function approvalsFor(items: { leadId: string; businessId: string; stage: string; crm?: any }[], d: any, results: Record<string, any>, ligar: any[], context: Record<string, any>, now = Date.now()) {
    const today = brDay(now);
    const bizById = new Map((d.businesses as any[]).map((b) => [String(b.id), b]));
    const inbound = new Map<string, string[]>(), outToday = new Set<string>();
    for (const m of d.messages as any[]) {
        if (!m.lead_id) continue;
        if (m.inbound && !m.auto_site) inbound.set(m.lead_id, [...(inbound.get(m.lead_id) || []), m.created_at]);
        else if (!m.inbound && !m.auto_msg && brDay(Date.parse(m.created_at)) === today) outToday.add(m.lead_id);
    }
    return new Map(items.map((f) => {
        const b = bizById.get(String(f.businessId));
        const since = String(b?.last_moved_at || "");
        const c = context[f.leadId];
        const responded = (inbound.get(f.leadId) || []).some((t) => t >= since) || (c?.lastFrom === "lead" && String(c.lastAt || "") >= since);
        const contacted = outToday.has(f.leadId) || ligar.some((a: any) => a.leadId === f.leadId && a.done) || (c?.lastFrom === "nos" && brDay(Date.parse(String(c.lastAt || 0))) === today);
        const a = proposeApproval({ stage: b?.stage_name || f.stage, result: results[f.leadId] || null, respondedSinceStage: responded, contactedToday: contacted, crmStatus: f.crm?.status || null });
        return [f.leadId, { ...a, businessId: b ? String(b.id) : null, fromId: b?.stage_id ? String(b.stage_id) : null, toId: a.to ? STAGE_IDS[a.to] || null : null }];
    }));
}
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
        const [snap, activities, contextAll, metaUntilRows] = await Promise.all([
            readCfg<FilaSnapshot | null>(SDR_KEYS.fila, null), readCfg<any>(SDR_KEYS.activities, null), readCfg<Record<string, any>>(SDR_KEYS.context, {}),
            supabase.from("marketing_meta_daily").select("day").eq("level", "campaign").order("day", { ascending: false }).limit(1).then((r: any) => r.data || [], () => []),
        ]);
        const waiting = waitingMap(d.messages as any);
        const filaToday = filaForToday(snap, d.leads as any, d.businesses as any, d.events as any, cfg, Date.now(), waiting);
        const crm = crmStatusByLead(d.businesses as any);
        const convList = conversationList(d.leads as any, d.businesses as any, d.messages as any);
        // Anúncios velhos (mais de 1 dia): pede a busca na Meta em segundo plano (o worker busca; mesma busca não duplica).
        const metaDay = metaUntilRows[0]?.day as string | undefined;
        if (!metaDay || metaDay < brDay(Date.now() - 86_400_000)) enqueueMarketingFill({ kind: "meta", since: monthStart, until: brDay(), force: true }).catch(() => undefined);
        // "Acabou de chegar": leads das últimas 24 h, fora da lista do dia, com o primeiro contato (mensagem nossa ou resultado de ligação).
        const cheg = await readCfg<ChegandoState>(SDR_KEYS.chegando, { at: "", items: [] });
        const dayResults = results[brDay()] || {};
        const firstOutMirror = new Map<string, string>();
        for (const m of d.messages as any[]) if (!m.inbound && !m.auto_msg && m.lead_id && (!firstOutMirror.get(m.lead_id) || m.created_at < firstOutMirror.get(m.lead_id)!)) firstOutMirror.set(m.lead_id, m.created_at);
        const minIso = (...v: (string | null | undefined)[]) => v.filter((x): x is string => !!x).sort()[0] || null;
        const chegando = cheg.items.filter((i) => Date.now() - Date.parse(i.createdAt) < NEW_WINDOW_H * 3600_000).map((i) => {
            const mirror = firstOutMirror.get(i.leadId), call = dayResults[i.leadId]?.at;
            const firstContactAt = minIso(i.firstOutAt, mirror && mirror >= i.createdAt ? mirror : null, call && call >= i.createdAt ? call : null);
            return { ...i, campaign: i.campaign ? metaNames[i.campaign] || i.campaign : null, ad: i.ad ? metaNames[i.ad] || i.ad : null, firstContactAt, contactBy: !firstContactAt ? null : firstContactAt === call ? "ligação" : "mensagem", url: leadUrl(i.leadId), crm: crm.get(i.leadId) || null };
        });
        const chegIds = new Set(chegando.map((c) => c.leadId));
        const fila0 = filaToday.items.filter((f) => !chegIds.has(f.leadId)).map((f) => ({ ...f, url: leadUrl(f.leadId), crm: crm.get(f.leadId) || null }));
        const aprov = approvalsFor(fila0, d, results[brDay()] || {}, activities?.day === brDay() ? activities.ligar : [], contextAll);
        const writesNow = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
        const approvedToday = new Map(writesNow.filter((w) => w.kind === "aprovacao" && brDay(Date.parse(w.at)) === brDay() && w.status !== "erro" && w.status !== "desfeito").map((w) => [w.leadId, w.status]));
        const fila = fila0.map((f) => ({ ...f, aprovar: { ...aprov.get(f.leadId), done: approvedToday.get(f.leadId) || null } }));
        const spendMonth = spendRows ? Math.round(spendRows.reduce((s: number, r: any) => s + Number(r.spend || 0), 0) * 100) / 100 : null;
        const metrics = sdrMetrics(d.leads as any, d.businesses as any, d.events as any, d.messages as any, results, cfg, spendMonth, Date.now(), metaNames);
        const today = brDay();
        metrics.conversations.awaitingUs = metrics.conversations.awaitingUs.map((a) => ({ ...a, url: leadUrl(a.leadId) }));
        const inFila = new Set([...fila.map((f) => f.leadId), ...metrics.conversations.awaitingUs.map((a) => a.leadId)]);
        return res.json({
            chegando, chegandoAt: cheg.at || null,
            config: cfg, history: history.slice(0, 50), fila, filaFixedAt: filaToday.fixedAt, filaFromRoutine: snap?.day === today ? snap.fromRoutine ?? null : null, metrics, flows,
            activities: activities?.day === today ? activities : null, metaUntil: metaUntilRows[0]?.day ?? null,
            closer: closerToday(d.leads as any, d.businesses as any, d.events as any),
            touch: responseByStage(d.businesses as any, d.events as any, d.messages as any, monthStart),
            conversations: convList.map((c) => ({ ...c, url: leadUrl(c.leadId), hasContext: !!contextAll[c.leadId]?.ctx })),
            signals: signalsSummary(contextAll, new Map(d.leads.map((l: any) => [String(l.id), l.name || "lead"]))),
            stalls: Object.entries(contextAll).filter(([, c]: any) => c?.ctx?.trava && c.ctx.trava.tipo !== "Nenhuma")
                .map(([id, c]: any) => ({ leadId: id, name: (d.leads.find((l: any) => String(l.id) === id) as any)?.name || "lead", lastAt: c.lastAt, ...c.ctx.trava, url: leadUrl(id) }))
                .sort((a: any, b: any) => String(b.lastAt).localeCompare(String(a.lastAt))).slice(0, 40),
            learning: await readCfg<any>(SDR_KEYS.learning, { weeks: [], playbook: [] }),
            unlinked: (await readCfg<any>(SDR_KEYS.unlinked, { day: "", items: [] })),
            rates: rates14(results, d.leads as any, d.businesses as any, d.events as any, d.messages as any),
            goal: await GoalsService.overview(today.slice(0, 7), { isAdmin: false, email: null, finance: true, operational: false, marketing: true, comercial: true } as any)
                .then((g: any) => ({ revenue: g.revenue, meetings: g.meetings ?? null, leads: g.leads ?? null, elapsed: g.elapsed, day: g.day })).catch(() => null),
            audio: { pending: (await readCfg<any[]>(SDR_AUDIO_QUEUE_KEY, [])).length, ready: hasTranscriber() },
            context: Object.fromEntries([...fila.map((f) => f.leadId), ...((activities?.day === today ? activities.retirados : []) || []).map((a: any) => a.leadId), ...convList.slice(0, 400).map((c) => c.leadId)]
                .filter(Boolean).map((id: string) => [id, contextAll[id]]).filter(([, v]) => v)),
            aiUsage: await readCfg<any>(SDR_USAGE_KEY, { months: {}, days: {} }),
            corrections: Object.fromEntries(Object.entries(corrections).filter(([id]) => inFila.has(id))),
            results: results[today] || {}, isAdmin: isActiveAdmin((req as any).user),
            crmWrites: (await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, [])).slice(-60).reverse(),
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
        const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString(); // propostas simuladas antigas saem (só guardam histórico)
        for (const [k, v] of Object.entries(all)) if (v?.status === "simulada" && String(v.at) < cutoff) delete all[k];
        await writeCfg(SDR_KEYS.corrections, pruneByAt(all, 500));
        return res.json({ correction: all[leadId] });
    } catch { return res.status(503).json({ error: "Não foi possível salvar a correção." }); }
});
/** Pede ao worker uma gravação no DataCrazy e deixa o pedido no registro (antes/depois entram quando ele gravar). */
type NewCrmJob = CrmWriteJob extends infer J ? (J extends any ? Omit<J, "writeId"> : never) : never;
const CRM_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CRM_LIMIT_LEAD_DAY = 6, CRM_LIMIT_USER_DAY = 150;
/** Pede a gravação. Devolve null quando é repetição (mesmo lead e mesmo pedido em 10 min) e lança "limite" quando passa da cota do dia. */
async function requestCrmWrite(req: any, job: NewCrmJob, jobKey?: string): Promise<CrmWrite | null> {
    const id = `w${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const log = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
    const leadId = (job as any).leadId || "", since10 = new Date(Date.now() - 600_000).toISOString(), today = brDay();
    const sig = job.kind === "resultado" ? `${job.result}|${job.reason || ""}` : job.kind === "nota" ? `nota|${job.text.length}|${job.text.slice(0, 120)}` : job.kind;
    if (job.kind !== "desfazer" && log.some((w) => w.leadId === leadId && w.kind === job.kind && (w as any).sig === sig && w.at >= since10 && w.status !== "erro")) return null;
    const ofToday = log.filter((w) => brDay(Date.parse(w.at)) === today && w.kind !== "desfazer");
    if (job.kind !== "desfazer" && (ofToday.filter((w) => w.leadId === leadId).length >= (job.kind === "nota" ? 30 : CRM_LIMIT_LEAD_DAY) || ofToday.filter((w) => w.by === who(req)).length >= CRM_LIMIT_USER_DAY)) throw Object.assign(new Error("limite"), { limit: true });
    const entry: CrmWrite = { id, at: new Date().toISOString(), by: who(req), leadId: (job as any).leadId || "", kind: job.kind, status: "pedido", mode: "simulado", sig, ...(job.kind === "desfazer" ? { undoOf: job.undoOf } : {}) } as CrmWrite;
    await writeCfg(SDR_CRM_WRITES_KEY, [...log, entry].slice(-500));
    try { await getSdrRoundQueue().add("sdr-write", { ...job, writeId: id }, { jobId: jobKey ? jobIdSeguro(jobKey) : id, attempts: 1, removeOnComplete: 100, removeOnFail: 100 }); }
    catch (error: any) {
        console.error("[SDR] Não foi possível enfileirar a gravação no CRM:", error?.message);
        const cur = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
        await writeCfg(SDR_CRM_WRITES_KEY, cur.map((w) => (w.id === id ? { ...w, status: "erro", error: "A fila do servidor não aceitou o pedido." } : w)));
        return { ...entry, status: "erro" };
    }
    return entry;
}
/** Aprovar as mudanças do dia (um lead ou vários): o servidor refaz a proposta e só grava o que o Henrique viu na tela. */
const STAGE_MOVES_PER_DAY = 60;
/** Quem pode aprovar mudança de card: administradores e os e-mails em SDR_APROVADORES (se a lista existir). */
const canApprove = (req: any) => {
    const list = (process.env.SDR_APROVADORES || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    return !list.length || isActiveAdmin(req.user) || list.includes(String(req.user?.email || "").toLowerCase());
};
router.post("/sdr/aprovar", async (req, res) => {
    if (!canApprove(req)) return res.status(403).json({ error: "Seu usuário não aprova mudanças de card." });
    // O cliente manda o que viu ({ leadId, to }); o servidor só grava se a proposta de agora for a mesma.
    const seen = new Map<string, string | null>();
    for (const x of Array.isArray(req.body?.items) ? req.body.items : []) if (CRM_UUID.test(String(x?.leadId || ""))) seen.set(String(x.leadId), x?.to == null ? null : String(x.to));
    const ids = [...seen.keys()].slice(0, 40);
    if (!ids.length) return res.status(400).json({ error: "Lead inválido." });
    try { const out = await aprovarLeads(req, seen, ids); return res.status(202).json({ results: out }); }
    catch { return res.status(503).json({ error: "Não foi possível aprovar agora." }); }
});
/** Núcleo da aprovação: o clique do Henrique e o fechamento automático do dia usam a mesma regra e os mesmos limites. */
export async function aprovarLeads(req: any, seen: Map<string, string | null>, ids: string[]) {
        assertMarketingDevelopment();
        const [d, results, snap, activities, context] = await Promise.all([loadAll(), readCfg<SdrResultsByDay>(SDR_KEYS.results, {}), readCfg<FilaSnapshot | null>(SDR_KEYS.fila, null), readCfg<any>(SDR_KEYS.activities, null), readCfg<Record<string, any>>(SDR_KEYS.context, {})]);
        const cfg = await sdrConfig();
        const items = filaForToday(snap, d.leads as any, d.businesses as any, d.events as any, cfg).items.filter((f) => ids.includes(f.leadId));
        const crm = crmStatusByLead(d.businesses as any);
        const aprov = approvalsFor(items.map((f) => ({ ...f, crm: crm.get(f.leadId) || null })), d, results[brDay()] || {}, activities?.day === brDay() ? activities.ligar : [], context);
        const log = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
        const out: { leadId: string; status: string; error?: string }[] = [];
        const todayMoves = log.filter((w) => w.kind === "aprovacao" && w.stage?.toId && brDay(Date.parse(w.at)) === brDay() && w.by === who(req) && w.status !== "erro" && w.mode !== "simulado").length;
        let movesLeft = STAGE_MOVES_PER_DAY - todayMoves;
        for (const id of ids) {
            const a: any = aprov.get(id);
            if (!a) { out.push({ leadId: id, status: "erro", error: "Não está na lista de hoje." }); continue; }
            if (a.missing) { out.push({ leadId: id, status: "erro", error: a.missing }); continue; }
            if (!a.to && !a.tags.length && !a.note) { out.push({ leadId: id, status: "erro", error: "Nada para aprovar." }); continue; }
            if ((seen.get(id) ?? null) !== (a.to ?? null)) { out.push({ leadId: id, status: "erro", error: "A proposta mudou desde que você abriu. Atualize e revise de novo." }); continue; }
            // Simulação não trava o dia: quando a gravação for ligada, dá para aprovar de verdade.
            if (log.some((w) => w.kind === "aprovacao" && w.leadId === id && brDay(Date.parse(w.at)) === brDay() && ["pedido", "gravado", "parcial"].includes(w.status))) { out.push({ leadId: id, status: "erro", error: "Já aprovado hoje." }); continue; }
            if (a.to && movesLeft <= 0) { out.push({ leadId: id, status: "erro", error: "Limite de mudanças de etapa do dia atingido." }); continue; }
            if (a.to && !SDR_CADENCE_STAGE_IDS.includes(a.fromId) && !["Reunião agendada", "Perdido"].includes(a.to)) { out.push({ leadId: id, status: "erro", error: "O negócio não está na cadência do funil SDR: mova no DataCrazy." }); continue; }
            if (!a.businessId || !a.fromId || (a.to && !a.toId)) { out.push({ leadId: id, status: "erro", error: "Negócio ou etapa não encontrados no CRM." }); continue; }
            try {
                const w = await requestCrmWrite(req, { kind: "aprovacao", leadId: id, businessId: a.businessId, fromId: a.fromId, from: a.from, toId: a.toId, to: a.to, tags: a.tags, note: a.note, by: who(req) }, `aprov-${id}-${brDay()}-${log.filter((w) => w.kind === "aprovacao" && w.leadId === id && w.status === "erro" && brDay(Date.parse(w.at)) === brDay()).length}`);
                if (w && a.to) movesLeft--;
                out.push({ leadId: id, status: w ? w.status : "repetido" });
            } catch (e: any) { out.push({ leadId: id, status: "erro", error: e?.limit ? "Limite do dia atingido." : "Não foi possível pedir." }); }
        }
        return out;
}
/** Fim do dia (worker): quem foi contatado e não respondeu avança uma etapa (D0→D1, D1→D2...). Quem respondeu, ou ainda não foi contatado, fica. */
export async function fecharODiaAutomatico(): Promise<string> {
    assertMarketingDevelopment();
    const [d, results, snap, activities, context] = await Promise.all([loadAll(), readCfg<SdrResultsByDay>(SDR_KEYS.results, {}), readCfg<FilaSnapshot | null>(SDR_KEYS.fila, null), readCfg<any>(SDR_KEYS.activities, null), readCfg<Record<string, any>>(SDR_KEYS.context, {})]);
    const cfg = await sdrConfig();
    const items = filaForToday(snap, d.leads as any, d.businesses as any, d.events as any, cfg).items;
    const crm = crmStatusByLead(d.businesses as any);
    const aprov = approvalsFor(items.map((f) => ({ ...f, crm: crm.get(f.leadId) || null })), d, results[brDay()] || {}, activities?.day === brDay() ? activities.ligar : [], context);
    const seen = new Map<string, string | null>(); let semProposta = 0;
    for (const f of items) {
        const a: any = aprov.get(f.leadId);
        if (!a || a.missing || !a.to || ["Reunião agendada", "Perdido"].includes(a.to) || a.done || (a.tags || []).includes("Respondeu")) { semProposta++; continue; }
        seen.set(f.leadId, a.to);
    }
    const ids = [...seen.keys()].slice(0, 40);
    if (!ids.length) return `fecha-dia: nada para avançar (${semProposta} ficam onde estão)`;
    const out = await aprovarLeads({ user: { email: "automacao-fim-do-dia" } }, seen, ids);
    const ok = out.filter((o) => o.status !== "erro").length;
    return `fecha-dia: ${ok} avançaram, ${out.length - ok} não (${out.filter((o) => o.error).map((o) => o.error).slice(0, 3).join(" | ")}), ${semProposta} ficam`;
}
/** Aplicar no CRM a proposta da IA (feita a partir da nota do Henrique): só a nota com cenário e próxima ação. */
router.post("/sdr/crm/aplicar", async (req, res) => {
    const leadId = String(req.body?.leadId || "");
    if (!CRM_UUID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        if (!(await leadExists(leadId))) return res.status(404).json({ error: "Lead não encontrado no painel." });
        const all = await readCfg<Record<string, any>>(SDR_KEYS.corrections, {});
        const c = all[leadId], p = c?.proposal;
        if (!p || c.status !== "simulada") return res.status(404).json({ error: "Não há proposta da IA para este lead." });
        if (p.confianca === "baixa") return res.status(409).json({ error: "Confiança baixa: a IA não grava. Reescreva a nota com mais detalhe." });
        if (p.lixo) return res.status(409).json({ error: "A IA marcou como lixo: descarte pelo botão de lixo, não pelo CRM." });
        let entry: CrmWrite | null;
        try { entry = await requestCrmWrite(req, { kind: "proposta", leadId, cenario: String(p.cenario || ""), proxima_acao: String(p.proxima_acao || ""), proxima_data: p.proxima_data || null, confianca: String(p.confianca), by: who(req) }); }
        catch (e: any) { return res.status(e?.limit ? 429 : 503).json({ error: e?.limit ? "Limite de gravações do dia atingido." : "Não foi possível aplicar agora." }); }
        if (!entry) return res.status(409).json({ error: "Essa proposta acabou de ser enviada." });
        if (entry.status === "erro") return res.status(503).json({ error: "A fila do servidor não aceitou o pedido. Tente de novo." });
        all[leadId] = { ...c, status: "aplicada", appliedAt: entry.at, appliedBy: entry.by, writeId: entry.id };
        await writeCfg(SDR_KEYS.corrections, all);
        return res.status(202).json({ write: entry });
    } catch { return res.status(503).json({ error: "Não foi possível aplicar agora." }); }
});
/** Desfazer (admin): volta o texto da atividade ao que era antes da gravação do painel. A nota no lead fica como histórico. */
router.post("/sdr/crm/desfazer/:id", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador desfaz gravações." });
    const id = String(req.params.id);
    if (!/^w\d{10,20}$/.test(id)) return res.status(400).json({ error: "Gravação inválida." });
    try {
        assertMarketingDevelopment();
        const log = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
        const w = log.find((x) => x.id === id);
        if (!w || !["resultado", "aprovacao"].includes(w.kind) || !["gravado", "parcial"].includes(w.status) || w.mode !== "real" || (w.kind === "resultado" ? !w.activityId : !w.stage?.toId) || log.some((x) => x.undoOf === id && x.status !== "erro")) return res.status(409).json({ error: "Essa gravação não tem o que desfazer." });
        const entry = await requestCrmWrite(req, { kind: "desfazer", undoOf: id, by: who(req) });
        return res.status(202).json({ write: entry });
    } catch { return res.status(503).json({ error: "Não foi possível desfazer agora." }); }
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
        const keep = Object.keys(all).sort().slice(-179); // guarda 180 dias (filtros de período da aba Automações)
        await writeCfg(SDR_KEYS.results, { ...Object.fromEntries(keep.map((k) => [k, all[k]])), [today]: day });
        // O clique do Henrique é a aprovação: o worker anota o resultado no lead e na atividade "Ligar" do dia.
        let crm: string = "pedido";
        if (CRM_UUID.test(leadId)) {
            try { const w = await requestCrmWrite(req, { kind: "resultado", leadId, result, reason, by: who(req) }); crm = w ? w.status : "repetido"; }
            catch (e: any) { crm = e?.limit ? "limite" : "erro"; }
        } else crm = "sem-id";
        return res.json({ result: day[leadId], crm });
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
        // Entrega ao worker na hora. Se a fila estiver fora do ar, o pedido fica salvo como "pedido".
        await getSdrRoundQueue().add("sdr-round", { roundId: round.id }, { jobId: round.id, attempts: 1, removeOnComplete: 50, removeOnFail: 50 })
            .catch((error: any) => console.error("[SDR] Não foi possível enfileirar a rodada:", error?.message));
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
/** Devolve à lista do dia um lead que a rotina retirou (ou qualquer lead): entra logo depois dos leads da rotina. */
router.post("/sdr/devolver", async (req, res) => {
    const leadId = String(req.body?.leadId || "");
    if (!LEAD_ID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        if (!(await leadExists(leadId))) return res.status(404).json({ error: "Lead não encontrado no painel." });
        const today = brDay();
        const ret = await readCfg<{ day: string; ids: string[] }>(SDR_KEYS.returned, { day: today, ids: [] });
        const ids = ret.day === today ? ret.ids : [];
        if (!ids.includes(leadId)) ids.push(leadId);
        await writeCfg(SDR_KEYS.returned, { day: today, ids: ids.slice(-50) });
        const snap = await readCfg<FilaSnapshot | null>(SDR_KEYS.fila, null);
        if (snap?.day === today && !snap.items.some((i) => i.leadId === leadId)) {
            const d = await loadAll();
            const [item] = itemsForLeads([leadId], d.leads as any, d.businesses as any, d.events as any, `Devolvido à lista por ${who(req)}`);
            if (item) { const pos = snap.fromRoutine ?? 0; snap.items.splice(pos, 0, item); snap.fromRoutine = pos + 1; await writeCfg(SDR_KEYS.fila, snap); }
        }
        return res.json({ ok: true });
    } catch { return res.status(503).json({ error: "Não foi possível devolver o lead à lista." }); }
});
/** Ler um lead com a IA agora (aba Conversas): só enfileira; quem lê é o worker. */
router.post("/sdr/contexto", async (req, res) => {
    const leadId = String(req.body?.leadId || "");
    if (!LEAD_ID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        if (!(await leadExists(leadId))) return res.status(404).json({ error: "Lead não encontrado no painel." });
        await getSdrRoundQueue().add("sdr-context", { leadId }, { jobId: `ctx-${leadId}-${Math.floor(Date.now() / 300_000)}`, attempts: 1, removeOnComplete: 50, removeOnFail: 50 });
        return res.status(202).json({ ok: true, message: "A IA está lendo a conversa. A visão aparece em até 1 minuto." });
    } catch { return res.status(503).json({ error: "Não foi possível pedir a leitura agora." }); }
});
/** Aprendizado semanal: gerar agora (admin) e decidir propostas (admin). O aprovado entra no playbook. */
router.post("/sdr/aprendizado", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador gera o aprendizado." });
    try {
        assertMarketingDevelopment();
        await getSdrRoundQueue().add("sdr-learning", {}, { jobId: `learn-${Math.floor(Date.now() / 600_000)}`, attempts: 1, removeOnComplete: 20, removeOnFail: 20 });
        return res.status(202).json({ ok: true, message: "Gerando o aprendizado da semana. Leva cerca de 1 minuto." });
    } catch { return res.status(503).json({ error: "Não foi possível pedir o aprendizado agora." }); }
});
router.put("/sdr/proposta", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só quem aprova pode decidir as propostas." });
    const id = String(req.body?.id || ""), status = String(req.body?.status || "");
    if (!/^\d{4}-S\d{2}-\d$/.test(id) || !["aprovada", "recusada"].includes(status)) return res.status(400).json({ error: "Decisão inválida." });
    try {
        assertMarketingDevelopment();
        const l = await readCfg<any>(SDR_KEYS.learning, { weeks: [], playbook: [] });
        const p = l.weeks.flatMap((w: any) => w.proposals).find((x: any) => x.id === id);
        if (!p) return res.status(404).json({ error: "Proposta não encontrada." });
        if (p.status !== "pendente") return res.status(409).json({ error: "Essa proposta já foi decidida." });
        p.status = status; p.decidedBy = who(req); p.decidedAt = new Date().toISOString();
        if (status === "aprovada") l.playbook = [...l.playbook, { at: p.decidedAt, texto: `${p.titulo}: ${p.acao}`.slice(0, 300), origem: id }].slice(-30);
        await writeCfg(SDR_KEYS.learning, l);
        return res.json({ ok: true });
    } catch { return res.status(503).json({ error: "Não foi possível salvar a decisão." }); }
});
/** Atualizar anúncios agora (custo): pede a busca do mês na Meta ao worker. */
router.post("/sdr/anuncios", async (_req, res) => {
    try {
        const since = periodStart("mes");
        await enqueueMarketingFill({ kind: "meta", since, until: brDay(), force: true });
        return res.status(202).json({ ok: true, message: "Buscando os anúncios na Meta. Os números atualizam em 1 a 2 minutos." });
    } catch { return res.status(503).json({ error: "Não foi possível pedir a atualização dos anúncios." }); }
});
/** Transcreve alguns áudios da fila com a chave da OpenAI que o painel já usa (a tela chama enquanto está aberta). */
router.post("/sdr/transcrever", async (_req, res) => {
    try {
        assertMarketingDevelopment();
        if (!hasTranscriber()) return res.status(503).json({ error: "A chave da OpenAI do painel não está disponível aqui." });
        return res.json(await processAudioQueue(2));
    } catch { return res.status(503).json({ error: "Não foi possível transcrever agora." }); }
});
/** Mensagens de um lead para revisar na tela: devolve o que está guardado e, se pedido, busca de novo no worker. */
/** Números da aba Automações para qualquer intervalo (Hoje, 7 dias, mês até hoje ou datas escolhidas). */
router.get("/sdr/periodo", async (req, res) => {
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    const from = String(req.query.from || ""), to = String(req.query.to || "");
    if (!DAY.test(from) || !DAY.test(to) || from > to) return res.status(400).json({ error: "Período inválido." });
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 366) return res.status(400).json({ error: "Escolha até 1 ano." });
    try {
        assertMarketingDevelopment();
        const [d, results, cfg] = await Promise.all([loadAll(), readCfg<SdrResultsByDay>(SDR_KEYS.results, {}), sdrConfig()]);
        const t = brDay();
        return res.json(periodMetrics(d.leads as any, d.businesses as any, d.events as any, d.messages as any, results, cfg, from, to > t ? t : to));
    } catch { return res.status(503).json({ error: "Não foi possível calcular o período." }); }
});
router.get("/sdr/mensagens/:leadId", async (req, res) => {
    const leadId = String(req.params.leadId);
    if (!LEAD_ID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        const all = await readCfg<Record<string, any>>(SDR_KEYS.msgs, {});
        // 26/11: a conversa que a IA teve pelo Evolution fica no painel (sdr_wa_messages) e entra na mesma lista, sem duplicar o que o DataCrazy espelhou.
        const { data: lead } = await supabase.from("crm_leads").select("phone_key").eq("id", leadId).maybeSingle();
        const { data: wa } = lead?.phone_key ? await supabase.from("sdr_wa_messages").select("body, at, from_me, source").eq("phone_key", lead.phone_key).order("at", { ascending: false }).limit(40) : { data: [] as any[] };
        return res.json({ entry: juntarMensagens(all[leadId] || null, (wa || []) as any[]) });
    } catch { return res.status(503).json({ error: "Não foi possível ler as mensagens." }); }
});
router.post("/sdr/mensagens", async (req, res) => {
    const leadId = String(req.body?.leadId || "");
    if (!LEAD_ID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        if (!(await leadExists(leadId))) return res.status(404).json({ error: "Lead não encontrado no painel." });
        await getSdrRoundQueue().add("sdr-messages", { leadId }, { jobId: `msg-${leadId}-${Math.floor(Date.now() / 20_000)}`, attempts: 1, removeOnComplete: 50, removeOnFail: 50 });
        return res.status(202).json({ ok: true });
    } catch { return res.status(503).json({ error: "Não foi possível buscar as mensagens agora." }); }
});
/** Lista zerada: puxa mais N leads pela mesma ordem e põe no fim da lista de hoje. */
router.post("/sdr/mais", async (req, res) => {
    const n = Math.min(10, Math.max(1, Number(req.body?.n) || 5));
    try {
        assertMarketingDevelopment();
        const today = brDay();
        const snap = await readCfg<FilaSnapshot | null>(SDR_KEYS.fila, null);
        if (!snap || snap.day !== today) return res.status(409).json({ error: "Ainda não há lista fixada hoje. Use Atualizar → Só a fila do dia." });
        const cfg = await sdrConfig();
        const d = await loadAll();
        const have = new Set(snap.items.map((i) => i.leadId));
        const more = buildFila(d.leads as any, d.businesses as any, d.events as any, { ...cfg, fila: 10_000 }, Date.now(), waitingMap(d.messages as any)).filter((f) => !have.has(f.leadId)).slice(0, n);
        snap.items.push(...more);
        await writeCfg(SDR_KEYS.fila, snap);
        return res.json({ added: more.length });
    } catch { return res.status(503).json({ error: "Não foi possível puxar mais leads." }); }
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

/* ---------- Ficha do lead (telefone, notas, qualificação, anotações de ligação) e tempo real ---------- */
/** Versão do que a tela mostra: muda quando qualquer rotina do SDR grava algo. A tela confere isso a cada poucos segundos. */
router.get("/sdr/pulso", async (_req, res) => {
    try {
        assertMarketingDevelopment();
        const keys = ["sdr_chegando", "sdr_fila", "sdr_results", "sdr_activities", "sdr_crm_writes", "sdr_corrections", "sdr_context", "sdr_msgs", SDR_PULSE_KEY, "sdr_rounds"];
        const [cfg, biz, notas, qual] = await Promise.all([
            supabase.from("crm_config").select("key, updated_at").in("key", keys),
            supabase.from("crm_businesses").select("synced_at").order("synced_at", { ascending: false }).limit(1),
            supabase.from("sdr_lead_notas").select("created_at").order("created_at", { ascending: false }).limit(1),
            supabase.from("sdr_lead_qualificacao").select("updated_at").order("updated_at", { ascending: false }).limit(1),
        ]);
        const v = [...(cfg.data || []).map((r: any) => `${r.key}:${r.updated_at}`), biz.data?.[0]?.synced_at, notas.data?.[0]?.created_at, qual.data?.[0]?.updated_at].join("|");
        return res.json({ v, at: new Date().toISOString() });
    } catch { return res.status(503).json({ error: "pulso indisponível" }); }
});
/** Tudo que a ficha mostra: o que já está guardado (qualificação, anotações) e a última leitura ao vivo do DataCrazy. */
router.get("/sdr/lead/:leadId", async (req, res) => {
    const leadId = String(req.params.leadId);
    if (!LEAD_ID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        const [fichas, q, n, lead] = await Promise.all([
            readCfg<Record<string, Ficha>>(SDR_FICHAS_KEY, {}),
            supabase.from("sdr_lead_qualificacao").select("answers, updated_by, updated_at").eq("lead_id", leadId).maybeSingle(),
            supabase.from("sdr_lead_notas").select("id, body, author, created_at").eq("lead_id", leadId).order("created_at", { ascending: false }).limit(100),
            supabase.from("crm_leads").select("id, name, created_at, campaign, ad, revenue, marketplace, commercial").eq("id", leadId).maybeSingle(),
        ]);
        const ficha = fichas[leadId] || null;
        const writes = (await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, [])).filter((w) => w.leadId === leadId && ["mensagem", "nota", "aprovacao", "tags"].includes(w.kind)).slice(-12).reverse()
            .map((w) => ({ id: w.id, at: w.at, by: w.by, kind: w.kind, status: w.status, mode: w.mode, error: w.error || null, note: w.note || null }));
        const agenda = await supabase.from("sdr_agenda").select("id, at, status, source, note, remind30_at, remind5_at, calling_at, remind_error").eq("lead_id", leadId).order("at", { ascending: false }).limit(10);
        const fresh = !!ficha && ((ficha.form?.length || 0) > 0 || !(Array.isArray((lead.data as any)?.commercial) && (lead.data as any).commercial.length)) && Date.now() - Date.parse(ficha.at) < FICHA_FRESH_MS; // ficha sem o perfil preenchido pelo lead não vale: relê
        return res.json({
            ficha, fresh, questions: QUALIF_QUESTIONS, writes, agenda: agenda.data || [],
            qualificacao: q.data ? { answers: q.data.answers || {}, by: q.data.updated_by, at: q.data.updated_at } : { answers: {}, by: null, at: null },
            notas: (n.data || []).map((r: any) => ({ id: r.id, text: r.body, by: r.author, at: r.created_at })),
            lead: lead.data ? { id: lead.data.id, name: lead.data.name, createdAt: lead.data.created_at, campaign: lead.data.campaign, ad: lead.data.ad, revenue: lead.data.revenue, marketplace: lead.data.marketplace } : null,
        });
    } catch { return res.status(503).json({ error: "Não foi possível abrir a ficha agora." }); }
});
/** Pede ao worker uma leitura ao vivo do lead no DataCrazy (telefone, notas e etapa). */
router.post("/sdr/lead/:leadId/ficha", async (req, res) => {
    const leadId = String(req.params.leadId);
    if (!CRM_UUID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    try {
        assertMarketingDevelopment();
        await getSdrRoundQueue().add("sdr-ficha", { leadId }, { jobId: `ficha-${leadId}-${Math.floor(Date.now() / 20_000)}`, attempts: 1, removeOnComplete: 50, removeOnFail: 50 });
        return res.status(202).json({ ok: true });
    } catch { return res.status(503).json({ error: "Não foi possível atualizar a ficha agora." }); }
});
/** Qualificação: salva as respostas (as 10 perguntas) e manda um resumo como nota ao lead no DataCrazy. */
router.put("/sdr/lead/:leadId/qualificacao", async (req, res) => {
    const leadId = String(req.params.leadId);
    if (!CRM_UUID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    const answers = cleanAnswers(req.body?.answers);
    try {
        assertMarketingDevelopment();
        const at = new Date().toISOString();
        const { error } = await supabase.from("sdr_lead_qualificacao").upsert({ lead_id: leadId, answers, updated_by: who(req), updated_at: at }, { onConflict: "lead_id" });
        if (error) throw error;
        let crm: string | null = null;
        if (req.body?.sendToCrm !== false && Object.keys(answers).length) {
            try { const w = await requestCrmWrite(req, { kind: "nota", leadId, text: qualificationNote(answers, who(req), brDay()), by: who(req) } as any, `qual-${leadId}-${Math.floor(Date.now() / 60_000)}`); crm = w ? w.status : "repetido"; }
            catch { crm = "limite"; }
        }
        await bumpPulse("qualificacao");
        return res.json({ ok: true, answers, at, crm });
    } catch { return res.status(503).json({ error: "Não foi possível salvar a qualificação." }); }
});
/** Anotação do Henrique durante ou depois da ligação: fica na ficha e vai como nota ao lead no DataCrazy. */
router.post("/sdr/lead/:leadId/nota", async (req, res) => {
    const leadId = String(req.params.leadId), text = String(req.body?.text || "").trim();
    if (!CRM_UUID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    if (!text || text.length > 2000) return res.status(400).json({ error: "Escreva a anotação (até 2.000 caracteres)." });
    try {
        assertMarketingDevelopment();
        const { data, error } = await supabase.from("sdr_lead_notas").insert({ lead_id: leadId, body: text, author: who(req) }).select("id, body, author, created_at").single();
        if (error) throw error;
        let crm: string | null = null;
        try { const w = await requestCrmWrite(req, { kind: "nota", leadId, text: `[Painel SDR] ${brDay()} · Anotação da ligação · ${noteSafe(who(req).split("@")[0], 40)}\n${noteSafe(text, 2000)}`, by: who(req) } as any, `nota-${data.id}`); crm = w ? w.status : "repetido"; }
        catch { crm = "limite"; }
        await bumpPulse("nota");
        return res.status(201).json({ nota: { id: data.id, text: data.body, by: data.author, at: data.created_at }, crm });
    } catch { return res.status(503).json({ error: "Não foi possível salvar a anotação." }); }
});


/* ---------- Ações dentro da ficha: responder, mover etapa, tags, agenda de ligações ---------- */
/** Mensagem de texto do Henrique ao lead (só com a janela de 24 h aberta; o worker confere). */
router.post("/sdr/lead/:leadId/mensagem", async (req, res) => {
    const leadId = String(req.params.leadId), text = String(req.body?.text || "").trim();
    if (!CRM_UUID.test(leadId)) return res.status(400).json({ error: "Lead inválido." });
    if (!text || text.length > 1000) return res.status(400).json({ error: "Escreva a mensagem (até 1.000 caracteres)." });
    try {
        assertMarketingDevelopment();
        const w = await requestCrmWrite(req, { kind: "mensagem", leadId, text, by: who(req) } as any, `msg-${leadId}-${Date.now()}`);
        await bumpPulse("mensagem");
        return res.status(202).json({ ok: true, write: w ? { id: w.id, status: w.status } : null });
    } catch (e: any) { return res.status(e?.limit ? 429 : 503).json({ error: e?.limit ? "Limite de envios do dia atingido." : "Não foi possível enviar agora." }); }
});
const MOVE_TO = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "Reunião agendada", "Perdido"] as const;
/** Mover o negócio do lead de etapa (a partir de uma etapa da cadência do funil SDR). Confere ao vivo no DataCrazy antes de mover. */
router.post("/sdr/lead/:leadId/mover", async (req, res) => {
    const leadId = String(req.params.leadId), to = String(req.body?.to || ""), reason = req.body?.reason ? String(req.body.reason) : null;
    if (!CRM_UUID.test(leadId) || !(MOVE_TO as readonly string[]).includes(to)) return res.status(400).json({ error: "Etapa inválida." });
    if (to === "Perdido" && (!reason || !LOSS_REASONS.includes(reason))) return res.status(400).json({ error: "Escolha o motivo da perda." });
    try {
        assertMarketingDevelopment();
        const { data: bs } = await supabase.from("crm_businesses").select("id, stage_id, stage_name, status, pipeline_name, last_moved_at").eq("lead_id", leadId).eq("status", "in_process").order("last_moved_at", { ascending: false });
        const b = (bs || []).find((x: any) => SDR_CADENCE_STAGE_IDS.includes(String(x.stage_id)));
        if (!b) return res.status(409).json({ error: "Este lead não tem negócio na cadência do funil SDR (ou já saiu dela). Abra a ficha de novo para atualizar." });
        if (b.stage_name === to) return res.status(409).json({ error: `O negócio já está em ${to}.` });
        const note = to === "Perdido" ? `Perdido · motivo: ${reason}` : to === "Reunião agendada" ? "Reunião marcada" : `Etapa ajustada pelo Henrique`;
        const w = await requestCrmWrite(req, { kind: "aprovacao", leadId, businessId: String(b.id), fromId: String(b.stage_id), from: String(b.stage_name), toId: STAGE_IDS[to] || null, to, tags: to === "Reunião agendada" ? ["Ligação agendada"] : [], note, by: who(req) }, `mover-${leadId}-${Date.now()}`);
        await bumpPulse("mover");
        return res.status(202).json({ ok: true, write: w ? { id: w.id, status: w.status } : null });
    } catch (e: any) { return res.status(e?.limit ? 429 : 503).json({ error: e?.limit ? "Limite de mudanças do dia atingido." : "Não foi possível mover agora." }); }
});
const TAGS_OK = ["Cadência D1-D7 ativa", "Não contatar", "Presencial 100k+", "Ligação agendada", "De molho 15d", "Revisar retorno à cadência"];
router.post("/sdr/lead/:leadId/tags", async (req, res) => {
    const leadId = String(req.params.leadId);
    const add = (Array.isArray(req.body?.add) ? req.body.add : []).map(String), remove = (Array.isArray(req.body?.remove) ? req.body.remove : []).map(String);
    if (!CRM_UUID.test(leadId) || !add.concat(remove).length || add.concat(remove).some((t: string) => !TAGS_OK.includes(t))) return res.status(400).json({ error: "Tag inválida." });
    try {
        assertMarketingDevelopment();
        const w = await requestCrmWrite(req, { kind: "tags", leadId, add, remove, note: String(req.body?.note || "").slice(0, 200), by: who(req) } as any, `tags-${leadId}-${Date.now()}`);
        await bumpPulse("tags");
        return res.status(202).json({ ok: true, write: w ? { id: w.id, status: w.status } : null });
    } catch (e: any) { return res.status(e?.limit ? 429 : 503).json({ error: "Não foi possível mudar as tags agora." }); }
});
/** Leads que terminaram o descanso de 15 dias e esperam o Henrique decidir se voltam para a cadência. */
router.get("/sdr/revisao", async (_req, res) => {
    try {
        assertMarketingDevelopment();
        const { data, error } = await supabase.from("crm_leads").select("id, name, created_at, revenue, tags").contains("tags", JSON.stringify(["Revisar retorno à cadência"])).order("created_at", { ascending: false }).limit(100);
        if (error) throw error;
        return res.json({ items: (data || []).map((l: any) => ({ leadId: l.id, name: l.name, createdAt: l.created_at, revenue: l.revenue })) });
    } catch { return res.status(503).json({ error: "Não foi possível ler a lista de revisão." }); }
});

/* ---------- Robô da cadência D1–D7: coloca a tag em lotes, nas janelas de horário escolhidas ---------- */
const CAD_CFG_KEY = "sdr_cadencia_cfg", CAD_LOTES_KEY = "sdr_cadencia_lotes", CAD_STATUS_KEY = "sdr_cadencia_status";
/** Sinal do robô de fundo (worker): a API da Vercel não enxerga as variáveis do worker, então quem diz se está gravando de verdade é o próprio robô, a cada 5 min. */
const roboStatus = async () => {
    const r = await readCfg<{ at?: string; modo?: string; gravacao?: boolean } | null>(CAD_STATUS_KEY, null);
    const idadeMin = r?.at ? Math.round((Date.now() - Date.parse(r.at)) / 60_000) : null;
    return { at: r?.at || null, modo: r?.modo || null, gravacao: !!r?.gravacao, idadeMin, vivo: idadeMin != null && idadeMin <= 12 };
};
type CadLote = { chave?: string; at: string; janela: string; modo: "simulacao" | "real"; manual: boolean; candidatos: number; entraram: { id: string; name: string }[]; saidas: { id: string; name: string; motivo: string }[]; fora: Record<string, number>; aviso?: string };
const cadCfg = async () => cleanCadenciaCfg(await readCfg<any>(CAD_CFG_KEY, {}));
/** Quem entraria agora: negócios na etapa D1 do funil SDR (ligou e não atendeu) que passam em todas as regras. */
async function cadCandidatos(now = Date.now(), idadeMaxDias = 7) {
    // Mais novos primeiro (o D1 vale mais quanto mais perto da ligação) e só até `idadeMaxDias` na etapa; os mais antigos ficam para o Henrique ligar.
    const desde = new Date(now - idadeMaxDias * 86_400_000).toISOString();
    const { data: bs } = await supabase.from("crm_businesses").select("lead_id, last_moved_at").eq("stage_id", STAGE_IDS.D1).eq("status", "in_process").gte("last_moved_at", desde).order("last_moved_at", { ascending: false }).limit(600);
    const ids = [...new Set((bs || []).map((b: any) => b.lead_id).filter(Boolean))] as string[];
    if (!ids.length) return { aptos: [] as { id: string; name: string }[], fora: {} as Record<string, number>, total: 0 };
    const since = new Date(now - 48 * 3600_000).toISOString();
    const [leads, msgs, ag, hist] = await Promise.all([
        supabase.from("crm_leads").select("id, name, tags, phone_key").in("id", ids),
        supabase.from("crm_messages").select("lead_id, created_at").in("lead_id", ids).eq("inbound", true).eq("auto_site", false).eq("auto_msg", false).gte("created_at", since).limit(5000),
        supabase.from("sdr_agenda").select("lead_id").in("lead_id", ids).eq("status", "agendada"),
        supabase.from("sdr_cadencia_leads").select("lead_id").in("lead_id", ids),
    ]);
    const resp = new Map<string, number>(); for (const m of msgs.data || []) resp.set(m.lead_id, Math.max(resp.get(m.lead_id) || 0, Date.parse(m.created_at)));
    const emAg = new Set((ag.data || []).map((a: any) => a.lead_id)), jaE = new Set((hist.data || []).map((h: any) => h.lead_id));
    const byId = new Map<string, any>((leads.data || []).map((l: any) => [l.id, l]));
    const aptos: { id: string; name: string }[] = [], fora: Record<string, number> = {};
    for (const id of ids) {
        const l = byId.get(id); if (!l) continue;
        const why = motivoFora({ id, tags: Array.isArray(l.tags) ? l.tags : [], temTelefone: !!l.phone_key, ultimaRespostaAt: resp.get(id) || null, jaEntrou: jaE.has(id), emAgenda: emAg.has(id) }, now);
        if (why) fora[why.replace(/“[^”]*”/, "“…”")] = (fora[why.replace(/“[^”]*”/, "“…”")] || 0) + 1; else aptos.push({ id, name: l.name || "Lead" });
    }
    return { aptos, fora, total: ids.length };
}
const cadWho = { user: { email: "robo-cadencia" } };
/** Lead marcado como "em cadência" mas cuja etiqueta o CRM recusou (o último pedido do robô deu erro): sai da lista de ativos e volta a ser candidato no próximo lote. */
async function limpaEntradasSemTag(): Promise<number> {
    const { data: ativos } = await supabase.from("sdr_cadencia_leads").select("lead_id, entrou_em").is("saiu_em", null).limit(500);
    if (!ativos?.length) return 0;
    const log = await readCfg<CrmWrite[]>(SDR_CRM_WRITES_KEY, []);
    const fantasmas = ativos.filter((a: any) => {
        const ult = log.filter((w) => w.leadId === a.lead_id && w.kind === "tags" && w.by === "robo-cadencia").sort((x, y) => x.at.localeCompare(y.at)).at(-1);
        return ult?.status === "erro" && Date.parse(ult.at) >= Date.parse(a.entrou_em) - 60_000;
    }).map((a: any) => a.lead_id);
    if (fantasmas.length) { await supabase.from("sdr_cadencia_leads").delete().in("lead_id", fantasmas); console.log(`[SDR-CADENCIA] ${fantasmas.length} lead(s) sem etiqueta voltaram a ser candidatos`); }
    return fantasmas.length;
}
/** Roda um lote. Sem `manual`, só dentro da janela e uma vez por janela. `manual` (botão da tela) é SEMPRE simulação. */
export async function rodarCadencia(opts: { manual?: boolean } = {}): Promise<string> {
    assertMarketingDevelopment();
    const now = Date.now(), cfg = await cadCfg(), janela = janelaAberta(cfg, now);
    if (!opts.manual) await writeCfg(CAD_STATUS_KEY, { at: new Date(now).toISOString(), modo: cfg.modo, gravacao: crmWriteEnabled() }).catch(() => undefined); // sinal de vida do robô (só o worker escreve)
    if (!opts.manual) await limpaEntradasSemTag().catch(() => 0);
    if (!opts.manual && !janela) return "cadência: fora da janela";
    const lotes = await readCfg<CadLote[]>(CAD_LOTES_KEY, []);
    const chave = `${new Date(now - 3 * 3600_000).toISOString().slice(0, 10)} ${janela}`;
    if (!opts.manual && lotes.some((l) => !l.manual && l.chave === chave)) return "cadência: lote desta janela já rodou";
    const real = !opts.manual && cfg.modo === "real" && crmWriteEnabled();
    const aviso = !opts.manual && cfg.modo === "real" && !crmWriteEnabled() ? "Modo real pedido, mas a gravação no CRM está desligada no servidor: o lote foi só simulado." : undefined;
    const { aptos, fora, total } = await cadCandidatos(now, cfg.idadeMaxDias);
    const escolhidos = aptos.slice(0, cfg.teto);
    // Saídas: quem respondeu a uma pessoa depois de entrar, ou já virou reunião/perdido, perde a tag.
    const { data: ativos } = await supabase.from("sdr_cadencia_leads").select("lead_id, entrou_em").is("saiu_em", null).limit(500);
    const saidas: CadLote["saidas"] = [];
    if (ativos?.length) {
        const aids = ativos.map((a: any) => a.lead_id);
        const [ms, bz, nm] = await Promise.all([
            supabase.from("crm_messages").select("lead_id, created_at").in("lead_id", aids).eq("inbound", true).eq("auto_site", false).eq("auto_msg", false).limit(5000),
            supabase.from("crm_businesses").select("lead_id, stage_name, status").in("lead_id", aids),
            supabase.from("crm_leads").select("id, name").in("id", aids),
        ]);
        const nome = new Map<string, string>((nm.data || []).map((l: any) => [l.id, l.name]));
        for (const a of ativos) {
            const t0 = Date.parse(a.entrou_em);
            const respondeu = (ms.data || []).some((m: any) => m.lead_id === a.lead_id && Date.parse(m.created_at) > t0);
            const fim = (bz.data || []).some((b: any) => b.lead_id === a.lead_id && (b.status === "won" || b.stage_name === "Reunião agendada" || b.stage_name === "Perdido"));
            if (respondeu || fim) saidas.push({ id: a.lead_id, name: nome.get(a.lead_id) || "Lead", motivo: respondeu ? "respondeu" : "virou reunião/venda/perdido" });
        }
    }
    if (real) {
        const nowIso = new Date(now).toISOString();
        for (const e of escolhidos) {
            const w = await requestCrmWrite(cadWho, { kind: "tags", leadId: e.id, add: [TAG_ATIVA], remove: [], note: `Entrou na cadência D1-D7 (lote ${janela})`, by: "robo-cadencia" } as any, `cad-${e.id}-${chave}`).catch(() => null);
            if (w && w.status !== "erro") await supabase.from("sdr_cadencia_leads").upsert({ lead_id: e.id, entrou_em: nowIso, saiu_em: null, lote: chave }, { onConflict: "lead_id" });
        }
        for (const x of saidas) {
            await requestCrmWrite(cadWho, { kind: "tags", leadId: x.id, add: [], remove: [TAG_ATIVA], note: `Saiu da cadência: ${x.motivo}`, by: "robo-cadencia" } as any, `cad-sai-${x.id}-${chave}`).catch(() => null);
            await supabase.from("sdr_cadencia_leads").update({ saiu_em: nowIso }).eq("lead_id", x.id);
        }
    }
    const lote: CadLote = { chave, at: new Date(now).toISOString(), janela: janela || "manual", modo: real ? "real" : "simulacao", manual: !!opts.manual, candidatos: total, entraram: escolhidos, saidas, fora, ...(aviso ? { aviso } : {}) };
    await writeCfg(CAD_LOTES_KEY, [...lotes, lote].slice(-60));
    return `cadência ${lote.modo}${opts.manual ? " (manual)" : ""}: ${escolhidos.length} entram, ${saidas.length} saem, ${aptos.length - escolhidos.length} esperam o próximo lote, ${total - aptos.length} fora das regras`;
}

/** Convite da aula (quarta, véspera): leads ainda na cadência, sem resposta, recebem o template da aula uma única vez. Simulação por padrão, como o robô de lotes. */
const CAD_AULA_KEY = "sdr_cadencia_convites";
type CadConvite = { tipo?: "quinta"; at: string; leadId: string; name: string; modo: "simulacao" | "real" };
export async function rodarConviteAula(): Promise<string> {
    assertMarketingDevelopment();
    const now = Date.now(), cfg = await cadCfg();
    const dow = [3, 4].find((d) => conviteAulaAgora(now - 2 * 86_400_000, now, false, cfg, d));
    if (!dow) return "aula: fora da janela";
    const quinta = dow === 4, tipo = quinta ? ("quinta" as const) : undefined, tag = quinta ? TAG_AULA_QUINTA : TAG_AULA_QUARTA;
    const [log, { data: ativos }] = await Promise.all([readCfg<CadConvite[]>(CAD_AULA_KEY, []), supabase.from("sdr_cadencia_leads").select("lead_id, entrou_em").is("saiu_em", null).limit(500)]);
    const ja = new Set(log.filter((c) => (c.tipo || "") === (tipo || "")).map((c) => c.leadId));
    const cand = (ativos || []).filter((a: any) => conviteAulaAgora(Date.parse(a.entrou_em), now, ja.has(a.lead_id), cfg, dow));
    if (!cand.length) return "aula: ninguém elegível";
    const ids = cand.map((a: any) => a.lead_id);
    const [ms, nm, lt] = await Promise.all([
        supabase.from("crm_messages").select("lead_id, created_at").in("lead_id", ids).eq("inbound", true).eq("auto_site", false).eq("auto_msg", false).limit(5000),
        supabase.from("crm_leads").select("id, name").in("id", ids), supabase.from("crm_leads").select("id, tags").in("id", ids),
    ]);
    const nome = new Map<string, string>((nm.data || []).map((l: any) => [l.id, l.name]));
    const nc = new Set((lt.data || []).filter((l: any) => (l.tags || []).some((t: string) => t.toLowerCase() === "não contatar")).map((l: any) => l.id));
    const real = cfg.modo === "real" && crmWriteEnabled(), novos: CadConvite[] = [];
    for (const a of cand) {
        const t0 = Date.parse(a.entrou_em);
        if (nc.has(a.lead_id) || (ms.data || []).some((m: any) => m.lead_id === a.lead_id && Date.parse(m.created_at) > t0)) continue;
        if (real) { const w = await requestCrmWrite(cadWho, { kind: "tags", leadId: a.lead_id, add: [tag], remove: [], note: quinta ? "Aula de hoje (quinta)" : "Convite da aula de quinta", by: "robo-cadencia" } as any, `aula${quinta ? "q" : ""}-${a.lead_id}-${new Date(now - 3 * 3600_000).toISOString().slice(0, 10)}`).catch(() => null); if (!w || w.status === "erro") continue; }
        novos.push({ ...(tipo ? { tipo } : {}), at: new Date(now).toISOString(), leadId: a.lead_id, name: nome.get(a.lead_id) || "Lead", modo: real ? "real" : "simulacao" });
    }
    if (novos.length) await writeCfg(CAD_AULA_KEY, [...log, ...novos].slice(-300));
    return `aula ${real ? "real" : "simulação"}: ${novos.length} convites`;
}
router.get("/sdr/cadencia/config", async (_req, res) => {
    try {
        const cfg = await cadCfg(), now = Date.now();
        return res.json({ cfg, robo: await roboStatus(), gravacaoLigada: crmWriteEnabled(), proxima: proximaJanela(cfg, now), lotes: (await readCfg<CadLote[]>(CAD_LOTES_KEY, [])).slice(-15).reverse(), convites: (await readCfg<CadConvite[]>(CAD_AULA_KEY, [])).slice(-20).reverse() });
    } catch { return res.status(503).json({ error: "Não foi possível ler a configuração da cadência." }); }
});
router.put("/sdr/cadencia/config", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador muda a cadência." });
    try {
        const antes = await cadCfg(), cfg = cleanCadenciaCfg({ ...antes, ...(req.body || {}) });
        await writeCfg(CAD_CFG_KEY, cfg);
        return res.json({ cfg });
    } catch { return res.status(503).json({ error: "Não foi possível salvar." }); }
});
/** Pré-visualização: quem entraria no próximo lote e por que os outros ficam de fora. */
router.get("/sdr/cadencia/previa", async (_req, res) => {
    try {
        assertMarketingDevelopment();
        const cfg = await cadCfg(), c = await cadCandidatos(Date.now(), cfg.idadeMaxDias);
        const now = Date.now(), p = cadBrParts(now), hojeDia = p.dia;
        const [{ data: ativos }, lotes] = await Promise.all([supabase.from("sdr_cadencia_leads").select("lead_id, entrou_em").is("saiu_em", null).limit(1000), readCfg<CadLote[]>(CAD_LOTES_KEY, [])]);
        const ch = cadenciaHoje((ativos || []).map((a: any) => Date.parse(a.entrou_em)).filter(Number.isFinite), now);
        // Lotes de hoje: o que já rodou (entraram) e o que ainda vai rodar (estimativa: aptos agora, até o teto, repartidos pelas janelas que faltam).
        let sobra = c.aptos.length;
        const lotesHoje = cfg.dias.includes(p.dow) ? cfg.janelas.map((j) => {
            const rodou = lotes.find((l) => !l.manual && l.chave === `${hojeDia} ${j}`);
            if (rodou) return { janela: j, rodou: true, qtd: rodou.entraram.length };
            const passou = p.min >= Number(j.slice(0, 2)) * 60 + Number(j.slice(3)) + 10;
            if (passou) return { janela: j, rodou: true, qtd: 0, perdeu: true };
            const qtd = Math.min(cfg.teto, sobra); sobra -= qtd; return { janela: j, rodou: false, qtd };
        }) : [];
        // Quem está em cada passo e a que horas sai o próximo disparo (uma mensagem a cada 24 h da entrada; o D5 é o convite da aula, fora do fluxo).
        const idsAt = (ativos || []).map((a: any) => a.lead_id);
        const { data: nomes } = idsAt.length ? await supabase.from("crm_leads").select("id, name").in("id", idsAt) : { data: [] as any[] };
        const nm = new Map<string, string>((nomes || []).map((n: any) => [n.id, n.name || "Lead"]));
        const lista = (ativos || []).map((a: any) => {
            const e = Date.parse(a.entrou_em), idade = Math.floor((now - e) / 86_400_000), k = Math.min(idade, 5);
            const prox = idade < 5 ? e + (idade + 1) * 86_400_000 : null; // depois do D7 não sai mais nada
            return { id: a.lead_id, name: nm.get(a.lead_id) || "Lead", passo: PASSOS[k], proximo: prox ? PASSOS[idade + 1] : null, proximoEm: prox ? new Date(prox).toISOString() : null };
        }).sort((x: any, y: any) => String(x.proximoEm || "z").localeCompare(String(y.proximoEm || "z")));
        const pend = lotesHoje.filter((l: any) => !l.rodou), novos: { id: string; name: string; janela: string }[] = []; let ix = 0;
        for (const l of pend) for (let n = 0; n < l.qtd && ix < c.aptos.length; n++, ix++) novos.push({ id: c.aptos[ix].id, name: c.aptos[ix].name, janela: l.janela });
        return res.json({ total: c.total, entram: c.aptos.slice(0, cfg.teto), esperam: Math.max(0, c.aptos.length - cfg.teto), fora: c.fora, teto: cfg.teto, aptos: c.aptos.length, modo: cfg.modo, gravacaoLigada: crmWriteEnabled(), robo: await roboStatus(), custo: cfg.custo, proxima: proximaJanela(cfg, now), hoje: { lista, novos, lotes: lotesHoje, passos: ch.hoje, porPasso: ch.porPasso, ativos: (ativos || []).length } });
    } catch { return res.status(503).json({ error: "Não foi possível montar a pré-visualização." }); }
});
router.post("/sdr/cadencia/simular", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador roda o robô." });
    try { return res.json({ resumo: await rodarCadencia({ manual: true }) }); } catch { return res.status(503).json({ error: "Não foi possível simular agora." }); }
});
/** IA de qualificação (INATIVA): só o simulador do painel fala com ela; não está ligada ao WhatsApp. Admin. */
router.get("/sdr/ia/config", async (req, res) => {
    try {
        const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO)), dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
        const uso = await readCfg<{ dia: string; tokens: number; usd: number }>(SDR_IA_USO_KEY, { dia, tokens: 0, usd: 0 });
        const pad = await import("../services/sdrIa");
        const usoDias = await readCfg<Record<string, any>>("sdr_ia_uso_dias", {});
        return res.json({ usoDias: Object.entries(usoDias).sort().slice(-14).map(([d, v]) => ({ dia: d, tokens: v.tokens || 0, usd: v.usd || 0 })), cfg, padroes: { produtos: pad.PRODUTOS_PADRAO, prompt: pad.PROMPT_PADRAO, ofertaMeet: pad.OFERTA_MEET_PADRAO, ofertas: pad.OFERTAS_PADRAO }, conhecimento: IA_CONHECIMENTO, regrasFixas: REGRAS_FIXAS, previa: Object.fromEntries((["descobrir", "comunidade", "curso", "publicidade", "diagnostico_presencial"] as const).map((k) => [k, montarSistema(cfg, k)])), historico: (await readCfg<any[]>("sdr_ia_historico", [])).slice(-20).reverse(), chave: !!sdrApiKey(), log: (await readCfg<IaLog[]>(SDR_IA_LOG_KEY, [])).slice(-30).reverse(), diag: await readCfg<any>(SDR_IA_DIAG_KEY, null), uso: uso.dia === dia ? uso : { dia, tokens: 0, usd: 0 }, admin: isActiveAdmin((req as any).user) });
    } catch { return res.status(503).json({ error: "Não foi possível ler a IA." }); }
});
router.put("/sdr/ia/config", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador muda a IA." });
    try {
        const cfg = cleanIaCfg({ ...(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO)), ...(req.body || {}) });
        if (cfg.ativa && !sdrApiKey()) return res.status(409).json({ error: "Falta a chave da IA (ANTHROPIC_API_KEY_SDR) no servidor." });
        const antes = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
        const mudou = (Object.keys(cfg) as (keyof IaCfg)[]).filter((k) => JSON.stringify(cfg[k]) !== JSON.stringify(antes[k]));
        // Textos iguais ao padrão do código não são gravados: assim as melhorias do padrão continuam valendo (em 30/11 um prompt
        // antigo salvo aqui anulou várias correções).
        const { PROMPT_PADRAO, OFERTA_MEET_PADRAO, OFERTAS_PADRAO } = await import("../services/sdrIa");
        const gravar: any = { ...cfg };
        if (gravar.prompt === PROMPT_PADRAO) delete gravar.prompt;
        if (gravar.ofertaMeet === OFERTA_MEET_PADRAO) delete gravar.ofertaMeet;
        // Só grava as ofertas que mudaram (as outras continuam acompanhando o padrão do código).
        const ofs = Object.fromEntries(Object.entries(gravar.ofertas || {}).filter(([k, v]) => v !== (OFERTAS_PADRAO as any)[k]));
        if (Object.keys(ofs).length) gravar.ofertas = ofs; else delete gravar.ofertas;
        const { PRODUTOS_PADRAO } = await import("../services/sdrIa");
        if (JSON.stringify(gravar.produtos) === JSON.stringify(PRODUTOS_PADRAO)) delete gravar.produtos;
        await writeCfg(SDR_IA_CFG_KEY, gravar);
        if (mudou.length) { const h = await readCfg<any[]>("sdr_ia_historico", []); await writeCfg("sdr_ia_historico", [...h, { at: new Date().toISOString(), by: String((req as any).user?.email || "admin"), campos: mudou }].slice(-100)); }
        return res.json({ cfg });
    }
    catch { return res.status(503).json({ error: "Não foi possível salvar." }); }
});
/** Cadência por trilha (27/11): configuração, quem está em cada trilha e passo, quem saiu e por quê, e o que cada passo manda. */
/** Visão geral da Operação SDR (27/11): status, KPIs do período, funil, próximas ligações, checklist e log. Só banco do painel. */
/** Calendário das aulas ao vivo: próximas quintas com tema, horário, descrição e banner. */
router.get("/sdr/aulas", async (_req, res) => {
  try {
    const a = await import("../services/sdrAulas");
    const { cleanTrilhasCfg, TRILHAS_CFG_KEY } = await import("../services/sdrTrilhas");
    const t = cleanTrilhasCfg(await readCfg(TRILHAS_CFG_KEY, {}));
    const salvas = await a.lerAulas();
    const { CONVITE_AULA_HORA } = await import("../services/sdrTrilhas");
    const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const prox = salvas.find((x) => x.data >= hoje);
    // Prazo para desmarcar: quando o convite sai (véspera às 19h). Conta quantos já receberam o convite dessa aula.
    let prazo: string | null = null, convites = 0;
    if (prox) {
      const vespera = new Date(Date.parse(`${prox.data}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      prazo = new Date(`${vespera}T${CONVITE_AULA_HORA}:00-03:00`).toISOString();
      const { data: tr } = await supabase.from("sdr_trilhas").select("enviados").eq("trilha", "comunidade").gte("updated_at", `${vespera}T00:00:00-03:00`).limit(2000);
      convites = (tr || []).filter((r: any) => (r.enviados || []).some((e: any) => (e.cod === "A1" || e.cod === "A1h") && !e.erro && !e.pulado && e.at >= new Date(`${vespera}T00:00:00-03:00`).toISOString())).length;
    }
    return res.json({ aulas: a.proximasQuintas(salvas, Date.now(), 12, t.aulaHora, t.aulaTema), daSemana: a.aulaDaSemana(salvas), prazo, convites });
  } catch (e: any) { return res.status(500).json({ error: e?.message || "Não foi possível ler as aulas." }); }
});
router.put("/sdr/aulas", async (req, res) => {
  if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador muda as aulas." });
  try {
    const a = await import("../services/sdrAulas");
    const aula = a.limparAula(req.body);
    if (!aula) return res.status(400).json({ error: "Data inválida." });
    await a.salvarAula(aula);
    return res.json({ ok: true, aula });
  } catch (e: any) { return res.status(500).json({ error: e?.message || "Não foi possível salvar a aula." }); }
});
router.post("/sdr/aulas/imagem", async (req, res) => {
  if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador muda as aulas." });
  try {
    const { subirImagemAula } = await import("../services/sdrAulas");
    return res.json({ url: await subirImagemAula(String(req.body?.base64 || ""), String(req.body?.tipo || ""), String(req.body?.data || "")) });
  } catch (e: any) { return res.status(400).json({ error: e?.message || "Não foi possível subir a imagem." }); }
});

router.get("/sdr/custos", async (req, res) => {
  try {
    const ok = (x: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ""));
    const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const ate = ok(req.query.ate) ? String(req.query.ate) : hoje;
    const de = ok(req.query.de) ? String(req.query.de) : `${hoje.slice(0, 7)}-01`;
    if (de > ate || Date.parse(ate) - Date.parse(de) > 366 * 86_400_000) return res.status(400).json({ error: "Período inválido (máximo de 1 ano)." });
    const { relatorioCustos } = await import("../services/sdrCustos");
    const { cleanTrilhasCfg, TRILHAS_CFG_KEY, TRILHAS_CFG_PADRAO, TODOS_PASSOS, PASSO_AULA, PASSOS_POS } = await import("../services/sdrTrilhas") as any;
    const tCfg = cleanTrilhasCfg(await readCfg(TRILHAS_CFG_KEY, TRILHAS_CFG_PADRAO));
    const passos = [...(TODOS_PASSOS ? TODOS_PASSOS() : []), ...(PASSO_AULA ? [PASSO_AULA] : []), ...(PASSOS_POS || [])];
    const titulo = (cod: string) => passos.find((p: any) => p.cod === cod)?.titulo || cod;
    return res.json({ ...(await relatorioCustos(de, ate, tCfg.custo, titulo)), orcamentoMes: tCfg.orcamentoMes, tetoTokensDia: cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO)).tetoTokensDia });
  } catch (e: any) { return res.status(500).json({ error: e?.message || "Não foi possível montar os custos." }); }
});

router.get("/sdr/painel", async (req, res) => {
    try {
        const { painelSdr } = await import("../services/sdrPainel");
        const inst = sdrInstance();
        const d = await painelSdr(Number(req.query.dias) || 7, req.query.testes === "1", async () => (inst && evoCfg() ? estadoInstancia(inst) : "sem_configuracao"));
        return res.json({ ...d, isAdmin: isActiveAdmin((req as any).user) });
    } catch (e: any) { console.error("[SDR-PAINEL]", e?.message || e); return res.status(503).json({ error: "Não foi possível montar a visão geral." }); }
});
/** Quem está vendo (as abas que abrem sem o painel geral precisam saber se é administrador). */
router.get("/sdr/eu", async (req, res) => res.json({ isAdmin: isActiveAdmin((req as any).user) }));
router.get("/sdr/trilhas", async (_req, res) => {
    try {
        const { trilhasCfg, GRUPO_KEY, gastoDoMes } = await import("../services/sdrTrilhasRunner");
        const { PASSOS_TRILHA, PASSOS_IG, PASSO_AULA, PASSOS_POS, NOME_TRILHA } = await import("../services/sdrTrilhas");
        const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
        const { data, error } = await supabase.from("sdr_trilhas").select("lead_id, nome, trilha, faturamento, ads, entrou_em, enviados, prazo_at, proximo_cod, proximo_em, saiu_em, motivo_saida, pausado_em, origem, material").or(`saiu_em.is.null,saiu_em.gte.${desde}`).order("entrou_em", { ascending: false }).limit(400);
        if (error) return res.status(503).json({ error: "As trilhas ainda não estão no banco deste ambiente." });
        const cfg = await trilhasCfg();
        const { resultadosPorTrilha } = await import("../services/sdrTrilhas");
        const { data: todas } = await supabase.from("sdr_trilhas").select("trilha, saiu_em, motivo_saida, pausado_em, retomado_em, enviados").gte("entrou_em", new Date(Date.now() - 60 * 86_400_000).toISOString()).limit(5000);
        return res.json({ cfg, gasto: await gastoDoMes(cfg), resultados: resultadosPorTrilha((todas || []) as any[], cfg.custo), grupo: await readCfg(GRUPO_KEY, null), passos: [...PASSOS_TRILHA, PASSO_AULA, ...PASSOS_POS.map(({ motivo, ...p }) => p)], passosIg: PASSOS_IG, nomes: NOME_TRILHA, leads: data || [] });
    } catch { return res.status(503).json({ error: "Não foi possível ler as trilhas." }); }
});
router.post("/sdr/trilhas/config", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador muda as trilhas." });
    const { cleanTrilhasCfg, TRILHAS_CFG_KEY } = await import("../services/sdrTrilhas");
    const cfg = cleanTrilhasCfg(req.body || {});
    // O modo real depende dos fluxos por template no DataCrazy (depois da aprovação da Meta): até lá o painel recusa.
    if (cfg.modo === "real" && process.env.SDR_TRILHAS_REAL?.trim() !== "true") return res.status(409).json({ error: "O envio real ainda não está ligado: falta aprovar os templates e montar os fluxos no DataCrazy. Use a simulação." });
    try { await writeCfg(TRILHAS_CFG_KEY, cfg); return res.json({ cfg }); }
    catch { return res.status(503).json({ error: "Não foi possível salvar." }); }
});
/** Leads antigos (últimos N dias, sem cadência) entram nas trilhas. ?previa=1 só conta. */
router.post("/sdr/trilhas/antigos", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador coloca leads antigos na trilha." });
    try {
        const { inscreverAntigos } = await import("../services/sdrTrilhasRunner");
        return res.json(await inscreverAntigos(Number(req.body?.dias) || 21, req.query.previa === "1"));
    } catch { return res.status(503).json({ error: "Não foi possível colocar os leads antigos." }); }
});
router.post("/sdr/trilhas/:leadId/tirar", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador tira lead da trilha." });
    const { tirarDaTrilha } = await import("../services/sdrTrilhasRunner");
    const motivo = String(req.body?.motivo || "tirado pelo painel").replace(/\s+/g, " ").trim().slice(0, 120) || "tirado pelo painel";
    return (await tirarDaTrilha(String(req.params.leadId), `${motivo} (${who(req)})`)) ? res.json({ ok: true }) : res.status(503).json({ error: "Não foi possível tirar." });
});
/** Número do atendimento no Evolution (26/11): estado da conexão e, para o admin, o QR Code para conectar. */
router.get("/sdr/ia/evolution", async (_req, res) => {
    const instancia = sdrInstance();
    if (!instancia || !evoCfg()) return res.json({ configurado: false, instancia: instancia || null, estado: "sem_configuracao" });
    return res.json({ configurado: true, instancia, estado: await estadoInstancia(instancia) });
});
router.post("/sdr/ia/evolution/conectar", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador conecta o número." });
    const instancia = sdrInstance(), segredo = webhookSecret();
    if (!instancia || !evoCfg() || !segredo) return res.status(409).json({ error: "Falta configurar o Evolution no servidor (EVOLUTION_API_URL, EVOLUTION_API_KEY e SDR_EVO_INSTANCE)." });
    // O webhook aponta sempre para a produção (PUBLIC_API_URL ou o domínio oficial), nunca para o endereço de onde o botão foi clicado (prévia).
    const base = (process.env.PUBLIC_API_URL || "https://painel.mercadomind.com.br").replace(/\/+$/, "");
    if (!/^https:\/\//.test(base)) return res.status(409).json({ error: "PUBLIC_API_URL inválida." });
    try { return res.json(await conectarInstancia(instancia, `${base}/api/evolution-webhook/sdr?t=${segredo}`, undefined, undefined, segredo)); }
    catch { return res.status(503).json({ error: "O Evolution não respondeu." }); }
});
router.post("/sdr/ia/simular", async (req, res) => {
    if (!isActiveAdmin((req as any).user)) return res.status(403).json({ error: "Só administrador usa o simulador." });
    try {
        const hist: Msg[] = Array.isArray(req.body?.historico) ? req.body.historico.slice(-16) : [];
        if (!hist.length || hist[hist.length - 1]?.de !== "lead") return res.status(400).json({ error: "Escreva uma mensagem como se fosse o lead." });
        const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO)), dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
        let uso = await readCfg<{ dia: string; tokens: number; usd: number }>(SDR_IA_USO_KEY, { dia, tokens: 0, usd: 0 });
        if (uso.dia !== dia) uso = { dia, tokens: 0, usd: 0 };
        if (uso.tokens >= cfg.tetoTokensDia) return res.status(429).json({ error: "O limite diário de testes da IA acabou. Amanhã volta, ou aumente o teto." });
        const key = sdrApiKey();
        const wanted = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5", model = wanted in PRICES ? wanted : "claude-sonnet-5-5";
        const ultimo = String(hist[hist.length - 1]?.texto || "");
        // Preço e bastidores respondem por regra, sem chamar a IA; só as outras mensagens precisam da chave.
        if (!key && !(/valor|preço|preco|custa|mensalidade|cérebro|prompt|instru/i.test(ultimo))) return res.status(503).json({ error: "A chave da IA (ANTHROPIC_API_KEY_SDR) não está configurada neste ambiente." });
        // Perfil do quiz (opcional): a IA recebe as respostas como se o lead tivesse preenchido o formulário.
        const quiz = (Array.isArray(req.body?.quiz) ? req.body.quiz : []).slice(0, 12)
          .map((f: any) => ({ l: String(f?.label || "").trim().slice(0, 60), v: String(f?.value || "").trim().slice(0, 120) })).filter((f: any) => f.l && f.v);
        // Mesmo contexto do WhatsApp: formulário (com TACOS / aviso de formulário incompleto) + horários reais da agenda. Não marca nada.
        const { contextoDoLead, livresParaIa, pediuTelefone } = await import("../services/sdrIaEvo");
        const meetSim = !pediuTelefone(hist.filter((m) => m.de === "lead").map((m) => String(m.texto || "")));
        const contexto = (await contextoDoLead({ id: "00000000-0000-0000-0000-000000000000", commercial: quiz.map((f: any) => ({ label: f.l, value: f.v })) }).catch(() => quiz.map((f: any) => `- ${f.l}: ${f.v}`).join("\n")))
          + (req.body?.semAgenda ? "" : await livresParaIa(meetSim, Date.now()).catch(() => ""));
        const fat = faturamentoDoQuiz(quiz.find((f: any) => /faturamento/i.test(f.l))?.v ?? null);
        const t = await turnoSimulado(hist, key, model, PRICES[model], Date.now(), cfg, fat, contexto, meetSim);
        if (t.tokens) await writeCfg(SDR_IA_USO_KEY, { dia, tokens: uso.tokens + t.tokens, usd: Math.round((uso.usd + t.usd) * 1e6) / 1e6 });
        if (t.tokens) await import("../services/sdrCustos").then((c) => c.registrarUsoIa("simulador", t.tokens, t.usd)).catch(() => undefined);
        return res.json({ turno: t, modelo: model });
    } catch (e: any) { return res.status(503).json({ error: "A IA não respondeu agora. Tente de novo." }); }
});
/** Cadência D1–D7: quem está nela agora + resultados (respostas por dia, ligações agendadas, vendas). O histórico de entrada/saída fica em sdr_cadencia_leads. Só leitura do CRM. */
router.get("/sdr/cadencia", async (_req, res) => {
    try {
        assertMarketingDevelopment();
        const sel = "id, name, revenue, tags, phone_masked";
        const [ativa, molho, revisar, hist] = await Promise.all([
            supabase.from("crm_leads").select(sel).contains("tags", JSON.stringify(["Cadência D1-D7 ativa"])).limit(500),
            supabase.from("crm_leads").select("id", { count: "exact", head: true }).contains("tags", JSON.stringify(["De molho 15d"])),
            supabase.from("crm_leads").select("id", { count: "exact", head: true }).contains("tags", JSON.stringify(["Revisar retorno à cadência"])),
            supabase.from("sdr_cadencia_leads").select("lead_id, entrou_em, saiu_em, lote").limit(2000),
        ]);
        if (ativa.error) throw ativa.error;
        if (hist.error) throw hist.error;
        const now = new Date().toISOString(), h = new Map<string, { entrou_em: string; saiu_em: string | null; lote?: string | null }>((hist.data || []).map((r: any) => [r.lead_id, r]));
        const ativos = new Map<string, any>((ativa.data || []).map((l: any) => [l.id, l]));
        const novos = [...ativos.keys()].filter((id) => !h.has(id) || h.get(id)!.saiu_em);
        if (novos.length) {
            await supabase.from("sdr_cadencia_leads").upsert(novos.map((id) => ({ lead_id: id, entrou_em: now, saiu_em: null })), { onConflict: "lead_id" });
            for (const id of novos) h.set(id, { entrou_em: now, saiu_em: null, lote: null });
        }
        const sairam = [...h.entries()].filter(([id, r]) => !r.saiu_em && !ativos.has(id) && Date.parse(r.entrou_em) < Date.now() - 30 * 60_000).map(([id]) => id);
        if (sairam.length) {
            await supabase.from("sdr_cadencia_leads").update({ saiu_em: now }).in("lead_id", sairam);
            for (const id of sairam) h.get(id)!.saiu_em = now;
        }
        const ids = [...h.keys()];
        const [msgs, ag, vend, nomes] = ids.length ? await Promise.all([
            supabase.from("crm_messages").select("lead_id, created_at").in("lead_id", ids).eq("inbound", true).eq("auto_site", false).eq("auto_msg", false).limit(5000),
            supabase.from("sdr_agenda").select("lead_id, created_at").in("lead_id", ids).limit(2000),
            supabase.from("crm_businesses").select("lead_id, last_moved_at, total").in("lead_id", ids).eq("status", "won").limit(2000),
            supabase.from("crm_leads").select("id, name").in("id", ids).limit(2000),
        ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }] as any[];
        const nome = new Map<string, string>(((nomes as any).data || []).map((l: any) => [l.id, l.name]));
        const after = (id: string, t: string) => Date.parse(t) > Date.parse(h.get(id)!.entrou_em);
        const resp = new Map<string, number>(), agendou = new Set<string>(), vendeu = new Map<string, number>();
        for (const m of (msgs as any).data || []) if (after(m.lead_id, m.created_at)) { const t = Date.parse(m.created_at); if (!resp.has(m.lead_id) || t < resp.get(m.lead_id)!) resp.set(m.lead_id, t); }
        for (const a of (ag as any).data || []) if (after(a.lead_id, a.created_at)) agendou.add(a.lead_id);
        for (const v of (vend as any).data || []) if (after(v.lead_id, v.last_moved_at)) vendeu.set(v.lead_id, (vendeu.get(v.lead_id) || 0) + Number(v.total || 0));
        const porDia = Array(7).fill(0);
        for (const [id, t] of resp) { const d = Math.min(6, Math.max(0, Math.floor((t - Date.parse(h.get(id)!.entrou_em)) / 86_400_000))); porDia[d]++; }
        const items = [...ativos.values()].map((l: any) => ({ leadId: l.id, name: l.name, revenue: l.revenue, phone: l.phone_masked, entrouEm: h.get(l.id)!.entrou_em, respondeu: resp.has(l.id) }));
        const cfg = await cadCfg();
        const todos = ids.map((id) => {
            const r = h.get(id)!, t0 = Date.parse(r.entrou_em), env = enviosEstimados(t0, Date.now(), resp.get(id) ?? null, r.saiu_em ? Date.parse(r.saiu_em) : null);
            return { leadId: id, name: nome.get(id) || "Lead", entrouEm: r.entrou_em, ativo: ativos.has(id), respondeu: resp.has(id), respondeuEm: resp.has(id) ? new Date(resp.get(id)!).toISOString() : null, agendou: agendou.has(id), venda: vendeu.get(id) || 0, lote: r.lote || null, envios: env };
        });
        const mesIni = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
        const enviosMes = todos.filter((t) => t.entrouEm.slice(0, 7) >= mesIni).reduce((a, t) => a + t.envios, 0);
        const lotesMap = new Map<string, { lote: string; entraram: number; responderam: number; agendaram: number }>();
        for (const t of todos) { const k = t.lote || "antes do robô"; const x = lotesMap.get(k) || { lote: k, entraram: 0, responderam: 0, agendaram: 0 }; x.entraram++; if (t.respondeu) x.responderam++; if (t.agendou) x.agendaram++; lotesMap.set(k, x); }
        const resultado = {
            entraram: ids.length, responderam: resp.size, agendaram: agendou.size, vendas: vendeu.size, valor: [...vendeu.values()].reduce((a, b) => a + b, 0), respostasPorDia: porDia, leads: todos,
            envios: todos.reduce((a, t) => a + t.envios, 0), enviosMes, custoUnit: cfg.custo, custoMes: Math.round(enviosMes * cfg.custo * 100) / 100, orcamento: cfg.orcamento, porLote: [...lotesMap.values()].sort((a, b) => b.lote.localeCompare(a.lote)).slice(0, 20),
        };
        return res.json({ items, molho: molho.count ?? 0, revisar: revisar.count ?? 0, resultado });
    } catch (e: any) { console.error("[SDR-CADENCIA] leitura falhou:", e?.message || e?.code || e); return res.status(503).json({ error: "Não foi possível ler a cadência agora." }); }
});
/** Agenda de ligações: atrasadas, hoje e próximos dias. */
type AgendaHist = { at: string; by: string; action: string; from?: string | null; to?: string | null; note?: string | null };
const addHist = (row: any, e: Omit<AgendaHist, "at">): AgendaHist[] => [...(Array.isArray(row?.history) ? row.history : []), { at: new Date().toISOString(), ...e }].slice(-30);
router.get("/sdr/agenda", async (_req, res) => {
    try {
        assertMarketingDevelopment();
        const from = new Date(Date.now() - 3 * 86_400_000).toISOString(), to = new Date(Date.now() + 8 * 86_400_000).toISOString();
        const { data, error } = await supabase.from("sdr_agenda").select("*").gte("at", from).lte("at", to).order("at", { ascending: true }).limit(300);
        if (error) throw error;
        const items = data || [];
        // Quem é quem: dados do cadastro de cada lead e aviso quando a mesma pessoa tem dois cadastros com ligação aberta.
        const ids = [...new Set(items.map((i: any) => String(i.lead_id)))];
        const { data: leads } = ids.length ? await supabase.from("crm_leads").select("id, name, created_at, phone_masked, phone_key, revenue, commercial").in("id", ids) : { data: [] as any[] };
        const byId = new Map((leads || []).map((l: any) => [String(l.id), l]));
        const openByPhone = new Map<string, Set<string>>();
        for (const i of items as any[]) { const k = byId.get(String(i.lead_id))?.phone_key; if (k && i.status === "agendada") openByPhone.set(k, (openByPhone.get(k) || new Set()).add(String(i.lead_id))); }
        // Conversa de cada lead: quem falou por último e a última frase do lead (para o aviso "respondeu e está esperando").
        const { data: convs } = ids.length ? await supabase.from("crm_conversations").select("lead_id, last_message_at, last_message_direction, last_inbound_at, last_outbound_at").in("lead_id", ids) : { data: [] as any[] };
        const convBy = new Map<string, any>();
        for (const c of (convs || []) as any[]) { const k = String(c.lead_id), o = convBy.get(k); if (!o || String(c.last_message_at || "") > String(o.last_message_at || "")) convBy.set(k, c); }
        const cache = await readCfg<Record<string, { items?: { at: string; from: string; text: string; auto?: boolean }[] }>>(SDR_KEYS.msgs, {}).catch(() => ({} as Record<string, any>));
        const vistos = await readCfg<Record<string, string>>("sdr_vistos", {}).catch(() => ({} as Record<string, string>));
        // Últimas frases (do lead e nossa, sem as automáticas) de cada lead com conversa guardada: o aviso global usa para separar "ok/obrigado" do que precisa de resposta.
        const textos: Record<string, { lastIn: string | null; lastInAt: string | null; lastOut: string | null }> = {};
        for (const [id, v] of Object.entries(cache as Record<string, any>)) {
            const its = [...(v?.items || [])].sort((a: any, b: any) => b.at.localeCompare(a.at));
            const li = its.find((m: any) => m.from === "lead"), lo = its.find((m: any) => m.from === "nos" && !m.auto);
            textos[id] = { lastIn: li ? String(li.text || "").slice(0, 160) : null, lastInAt: li?.at ?? null, lastOut: lo ? String(lo.text || "").slice(0, 160) : null };
        }
        const conversaDe = (leadId: string) => {
            const c = convBy.get(leadId); if (!c) return null;
            const lastIn = [...(cache[leadId]?.items || [])].filter((m) => m.from === "lead").sort((a, b) => b.at.localeCompare(a.at))[0];
            const lastOut = [...(cache[leadId]?.items || [])].filter((m) => m.from === "nos" && !m.auto).sort((a, b) => b.at.localeCompare(a.at))[0];
            return { direction: c.last_message_direction ?? null, lastInboundAt: c.last_inbound_at ?? null, lastOutboundAt: c.last_outbound_at ?? null, lastText: lastIn ? String(lastIn.text || "").slice(0, 160) : null, lastOutText: lastOut ? String(lastOut.text || "").slice(0, 160) : null, janelaAberta: !!c.last_inbound_at && Date.now() - Date.parse(c.last_inbound_at) < 24 * 3600_000 - 60_000 };
        };
        return res.json({ items: items.map((i: any) => { const l: any = byId.get(String(i.lead_id)); return { ...i, lead: l ? { name: l.name, createdAt: l.created_at, phone: l.phone_masked, revenue: l.revenue, perfil: (Array.isArray(l.commercial) ? l.commercial : []).filter((f: any) => f?.label && f?.value && !/^(an[uú]ncio|campanha)/i.test(String(f.label))).slice(0, 6).map((f: any) => ({ label: String(f.label), value: String(f.value).replace(/_/g, " ") })) } : null, duplicado: !!(l?.phone_key && (openByPhone.get(l.phone_key)?.size || 0) > 1), conversa: conversaDe(String(i.lead_id)) }; }), vistos, textos, now: new Date().toISOString() });
    } catch { return res.status(503).json({ error: "Não foi possível ler a agenda." }); }
});
/** "Já vi": tira o lead da lista "esperando resposta" sem mandar mensagem. Volta sozinho se o lead escrever de novo. */
router.post("/sdr/visto", async (req, res) => {
    const ids = (Array.isArray(req.body?.leadIds) ? req.body.leadIds : [req.body?.leadId]).map((x: unknown) => String(x || "")).filter((x: string) => CRM_UUID.test(x)).slice(0, 100);
    if (!ids.length) return res.status(400).json({ error: "Informe o lead." });
    try {
        assertMarketingDevelopment();
        const all = await readCfg<Record<string, string>>("sdr_vistos", {}), now = new Date().toISOString();
        if (req.body?.desfazer) for (const id of ids) delete all[id]; else for (const id of ids) all[id] = now;
        const keep = Object.entries(all).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 300);
        await writeCfg("sdr_vistos", Object.fromEntries(keep));
        await bumpPulse("agenda");
        return res.json({ ok: true, vistos: Object.fromEntries(keep) });
    } catch { return res.status(503).json({ error: "Não foi possível marcar como visto." }); }
});
router.post("/sdr/agenda", async (req, res) => {
    const leadId = String(req.body?.leadId || ""), at = Date.parse(String(req.body?.at || "")), name = String(req.body?.name || "").slice(0, 120);
    if (!CRM_UUID.test(leadId) || !Number.isFinite(at)) return res.status(400).json({ error: "Informe o lead e o horário." });
    if (at < Date.now() - 5 * 60_000 || at > Date.now() + 60 * 86_400_000) return res.status(400).json({ error: "Horário fora do intervalo (de agora até 60 dias)." });
    try {
        assertMarketingDevelopment();
        const by = who(req), novo = new Date(at).toISOString();
        // Uma ligação aberta por PESSOA: marcar de novo remarca a anterior, inclusive quando a mesma pessoa tem outro cadastro (mesmo telefone).
        const { data: me } = await supabase.from("crm_leads").select("phone_key").eq("id", leadId).maybeSingle();
        let mesmos = [leadId];
        if (me?.phone_key) { const { data: gemeos } = await supabase.from("crm_leads").select("id").eq("phone_key", me.phone_key); mesmos = [...new Set([leadId, ...(gemeos || []).map((g: any) => String(g.id))])]; }
        const { data: abertas } = await supabase.from("sdr_agenda").select("id, lead_id, at, history").in("lead_id", mesmos).eq("status", "agendada");
        for (const o of (abertas || []) as any[]) await supabase.from("sdr_agenda").update({ status: "remarcada", updated_at: new Date().toISOString(), history: addHist(o, { by, action: "substituída", from: o.at, to: novo, note: o.lead_id !== leadId ? "mesma pessoa, outro cadastro" : null }) }).eq("id", o.id);
        const { data, error } = await supabase.from("sdr_agenda").insert({ lead_id: leadId, lead_name: name || null, at: novo, source: "henrique", note: String(req.body?.note || "").slice(0, 300) || null, created_by: by, history: [{ at: new Date().toISOString(), by, action: "criada", to: novo }] }).select("*").single();
        if (error) throw error;
        await bumpPulse("agenda");
        return res.status(201).json({ item: data });
    } catch { return res.status(503).json({ error: "Não foi possível marcar a ligação." }); }
});
router.patch("/sdr/agenda/:id", async (req, res) => {
    const id = Number(req.params.id), status = req.body?.status ? String(req.body.status) : null;
    if (!Number.isInteger(id) || (status && !["agendada", "feita", "nao_atendeu", "cancelada"].includes(status))) return res.status(400).json({ error: "Pedido inválido." });
    const newAt = req.body?.at ? Date.parse(String(req.body.at)) : null;
    if (req.body?.at && (!Number.isFinite(newAt) || newAt! < Date.now() - 5 * 60_000 || newAt! > Date.now() + 60 * 86_400_000)) return res.status(400).json({ error: "Horário inválido (de agora até 60 dias)." });
    try {
        assertMarketingDevelopment();
        const { data: cur } = await supabase.from("sdr_agenda").select("*").eq("id", id).maybeSingle();
        if (!cur) return res.status(404).json({ error: "Essa ligação não existe mais. Atualize a tela." });
        const by = who(req);
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        let h = cur.history;
        if (newAt != null) {
            // Remarcar: zera os lembretes e reabre a ligação (mesmo que estivesse como não atendeu ou cancelada).
            patch.at = new Date(newAt).toISOString(); patch.remind30_at = null; patch.remind5_at = null; patch.calling_at = null; patch.remind_error = null; patch.status = "agendada"; patch.approx = false;
            h = addHist({ history: h }, { by, action: "remarcada", from: cur.at, to: patch.at as string });
            // A pessoa só tem uma ligação aberta: fecha as outras abertas dela.
            await supabase.from("sdr_agenda").update({ status: "remarcada", updated_at: patch.updated_at }).eq("lead_id", cur.lead_id).eq("status", "agendada").neq("id", id);
        } else if (req.body?.confirmar === true && cur.approx) {
            // Confirmou o horário aproximado: vira horário exato e os lembretes automáticos passam a valer.
            patch.approx = false; patch.remind30_at = null; patch.remind5_at = null; patch.calling_at = null;
            h = addHist({ history: h }, { by, action: "confirmada", to: cur.at });
        } else if (status) { patch.status = status; h = addHist({ history: h }, { by, action: status }); }
        patch.history = h;
        const { data, error } = await supabase.from("sdr_agenda").update(patch).eq("id", id).select("*").single();
        if (error) throw error;
        await bumpPulse("agenda");
        return res.json({ item: data });
    } catch { return res.status(503).json({ error: "Não foi possível atualizar a ligação." }); }
});


export default router;
