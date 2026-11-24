/** Comercial: cálculo dos números a partir do que está salvo (sem chamar o DataCrazy). */
type Day = string;
export type Lead = { id: string; name: string | null; created_at: string; campaign: string | null; ad: string | null; revenue: string | null };
export type Business = { id: string; lead_id: string | null; lead_name: string | null; pipeline_name: string | null; stage_name: string | null; status: string | null; total: number | null; attendant_name: string | null; loss_reason: string | null; last_moved_at: string | null };
export type StageEvent = { business_id: string; lead_id: string | null; from_stage: string | null; to_stage: string | null; to_status: string | null; observed_at: string };
export type Message = { lead_id: string | null; created_at: string; inbound: boolean; auto_site: boolean; /** Nossa mensagem automática (template do quiz): não é contato do Henrique. */ auto_msg?: boolean };
export type Period = { since: Day; until: Day };

export type ConversationState = "aguardando_lead" | "aguardando_nos" | "sem_conversa";
export const NO_REPLY_DAYS = 3;
export const RESPONSE_TRACKING_SINCE = "2026-10-27";
const MEETING = ["Reunião agendada", "Proposta enviada", "Fechado", "No-show"];
const ATTENDED = ["Proposta enviada", "Fechado"];
export const DEFAULT_STALL_LIMITS: Record<string, number> = {
    "Em contato": 3, D0: 3, D1: 3, D2: 3, D3: 3, D4: 3, D5: 3, D6: 3, D7: 3, "No-show": 3, "Proposta enviada": 3, "Reunião agendada": 3, "NOVO LEAD": 0,
};

const spDay = (iso: string) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 10);
export const inPeriod = (iso: string | null, p: Period) => !!iso && spDay(iso) >= p.since && spDay(iso) <= p.until;
export function median(values: number[]): number | null {
    if (!values.length) return null;
    const s = [...values].sort((a, b) => a - b), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const isWon = (b: Business) => b.status === "won" || b.stage_name === "Fechado";
const isLost = (b: Business) => b.status === "lost" || b.stage_name === "Perdido";

/** Tudo o que se sabe de cada lead: etapas por onde passou, ganho, dono, mensagens. */
export function indexByLead(businesses: Business[], events: StageEvent[], messages: Message[]) {
    const stages = new Map<string, Set<string>>();
    const add = (lead: string | null, stage: string | null) => { if (!lead || !stage) return; (stages.get(lead) || stages.set(lead, new Set()).get(lead)!).add(stage); };
    for (const b of businesses) add(b.lead_id, b.stage_name);
    for (const e of events) { add(e.lead_id, e.to_stage); add(e.lead_id, e.from_stage); }
    const byLead = new Map<string, Business[]>();
    for (const b of businesses) if (b.lead_id) (byLead.get(b.lead_id) || byLead.set(b.lead_id, []).get(b.lead_id)!).push(b);
    const msgs = new Map<string, Message[]>();
    for (const m of messages) if (m.lead_id) (msgs.get(m.lead_id) || msgs.set(m.lead_id, []).get(m.lead_id)!).push(m);
    // Quando o lead ENTROU em cada etapa (histórico de etapas; o mais antigo vale).
    const leadOfBusiness = new Map(businesses.map((b) => [b.id, b.lead_id]));
    const enteredAt = new Map<string, Map<string, string>>();
    const mark = (lead: string | null | undefined, stage: string | null, at: string | null) => {
        if (!lead || !stage || !at) return;
        const m = enteredAt.get(lead) || enteredAt.set(lead, new Map()).get(lead)!;
        const prev = m.get(stage);
        if (!prev || at < prev) m.set(stage, at);
    };
    for (const e of events) {
        const lead = e.lead_id || leadOfBusiness.get(e.business_id);
        mark(lead, e.to_stage, e.observed_at);
        mark(lead, e.from_stage, e.observed_at); // saiu dessa etapa aqui: se não sabemos quando entrou, vale como "até esta data"
    }
    // Sem histórico (antes do registro de etapas começar): usa a última movimentação do negócio na etapa atual.
    // A última movimentação do negócio é quando ele entrou na etapa atual. Vale sempre que for mais antiga que o evento registrado:
    // em 29/10 uma reorganização do funil gerou eventos "→ Fechado" para vendas antigas, e elas apareciam como fechadas naquele dia.
    for (const b of businesses) mark(b.lead_id, b.stage_name, b.last_moved_at);
    return { stages, byLead, msgs, enteredAt };
}
type Index = ReturnType<typeof indexByLead>;

export function leadFacts(lead: Lead, ix: Index) {
    const st = ix.stages.get(lead.id) || new Set<string>();
    const deals = ix.byLead.get(lead.id) || [];
    const won = deals.some(isWon);
    const meeting = won || MEETING.some((s) => st.has(s));
    const attended = won || ATTENDED.some((s) => st.has(s));
    const created = Date.parse(lead.created_at);
    const ms = (ix.msgs.get(lead.id) || []).filter((m) => Date.parse(m.created_at) >= created).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const responded = ms.some((m) => m.inbound && !m.auto_site);
    const firstOut = ms.find((m) => !m.inbound);
    const owner = (deals.find((d) => d.pipeline_name === "Em contato") || deals[0])?.attendant_name || "Sem responsável";
    // Estado da conversa pela última mensagem (a automática do site não conta).
    const real = ms.filter((m) => !m.auto_site);
    const lastMsg = real[real.length - 1];
    const state: ConversationState = !ms.length ? "sem_conversa" : !lastMsg ? "aguardando_nos" : lastMsg.inbound ? "aguardando_nos" : "aguardando_lead";
    const waitingSince = state === "sem_conversa" ? null : (lastMsg ?? ms[ms.length - 1]).created_at;
    const at = ix.enteredAt.get(lead.id) || new Map<string, string>();
    const first = (list: string[]) => list.map((s) => at.get(s)).filter((v): v is string => !!v).sort()[0] ?? null;
    const wonDeal = deals.filter(isWon).sort((a, b) => String(b.last_moved_at).localeCompare(String(a.last_moved_at)))[0];
    const wonAt = won ? (at.get("Fechado") || wonDeal?.last_moved_at || null) : null;
    const respondedAt = ms.find((m) => m.inbound && !m.auto_site)?.created_at ?? null;
    return {
        meeting, attended, won, responded, hasConversation: ms.length > 0, owner,
        // Datas de cada passo (o funil do período conta pela data em que o passo aconteceu, não pela entrada do lead).
        respondedAt, meetingAt: first(MEETING) ?? (won ? wonAt : null), attendedAt: first(ATTENDED) ?? (won ? wonAt : null), wonAt,
        wonValue: wonDeal?.total ?? null,
        speedMinutes: firstOut ? Math.round((Date.parse(firstOut.created_at) - created) / 60_000) : null,
        inbound: ms.filter((m) => m.inbound && !m.auto_site).length, outbound: ms.filter((m) => !m.inbound).length,
        state, waitingSince, lastDirection: lastMsg ? (lastMsg.inbound ? "lead" : "nos") : null, firstContactAt: ms.find((m) => !m.inbound && !m.auto_msg)?.created_at ?? null,
    };
}

/**
 * Funil do período (Pedro, 05/11/2026): cada passo conta pela DATA EM QUE ACONTECEU no período, não pela data de
 * entrada do lead. Lead = entrou no período; Respondeu = primeira resposta no período; Reunião = entrou na etapa de
 * reunião no período; Compareceu = proposta/fechado no período; Fechou = fechou no período (mesmo que tenha entrado antes).
 */
function funnelOf(leads: Lead[], ix: Index, p: Period) {
    const all = leads.map((l) => ({ l, f: leadFacts(l, ix) }));
    const cohort = all.filter((x) => inPeriod(x.l.created_at, p));
    const tracked = cohort.filter((x) => spDay(x.l.created_at) >= RESPONSE_TRACKING_SINCE);
    const respondedTracked = tracked.filter((x) => x.f.responded).length;
    const n = cohort.length,
        responded = all.filter((x) => inPeriod(x.f.respondedAt, p)).length,
        meeting = all.filter((x) => inPeriod(x.f.meetingAt, p)).length,
        attended = all.filter((x) => inPeriod(x.f.attendedAt, p)).length,
        won = all.filter((x) => inPeriod(x.f.wonAt, p)).length;
    return {
        steps: [
            { key: "lead", label: "Lead entrou", count: n, pct: n ? 100 : null },
            { key: "responded", label: "Responderam no período (inclui leads antigos)", count: responded, pct: pct(responded, n) },
            { key: "meeting", label: "Reunião agendada", count: meeting, pct: pct(meeting, n) },
            { key: "attended", label: "Compareceu", count: attended, pct: pct(attended, n) },
            { key: "won", label: "Fechou", count: won, pct: pct(won, n) },
        ],
        leadToMeeting: pct(meeting, n), meetingToWon: pct(won, meeting), leadToWon: pct(won, n),
        respondedPct: pct(respondedTracked, tracked.length), respondedBase: tracked.length,
    };
}

/** Visão geral: os 4 números do Pedro + extras. */
export function overview(p: Period, leads: Lead[], businesses: Business[], events: StageEvent[], messages: Message[]) {
    const ix = indexByLead(businesses, events, messages);
    const cohort = leads.filter((l) => inPeriod(l.created_at, p));
    const funnel = funnelOf(leads, ix, p);
    const allFacts = leads.map((l) => ({ l, f: leadFacts(l, ix) }));
    // Fechamentos do período (pela data do fechamento) e ciclo = do dia em que o lead entrou até o fechamento.
    const closings = allFacts.filter((x) => inPeriod(x.f.wonAt, p)).map((x) => ({
        leadId: x.l.id, name: x.l.name, owner: x.f.owner, value: x.f.wonValue, leadAt: x.l.created_at, wonAt: x.f.wonAt!,
        days: Math.max(0, Math.round(((Date.parse(x.f.wonAt!) - Date.parse(x.l.created_at)) / 86_400_000) * 10) / 10),
        campaign: x.l.campaign,
    })).sort((a, b) => b.wonAt.localeCompare(a.wonAt));
    const cycles = closings.map((c) => c.days);
    const speeds = cohort.map((l) => leadFacts(l, ix).speedMinutes).filter((v): v is number => v !== null && v >= 0);
    // Por dia: cada coisa no dia em que aconteceu.
    const daily = new Map<string, { day: string; leads: number; meetings: number; won: number }>();
    const bump = (iso: string | null, key: "leads" | "meetings" | "won") => {
        if (!inPeriod(iso, p)) return;
        const d = spDay(iso!); const row = daily.get(d) || { day: d, leads: 0, meetings: 0, won: 0 }; row[key]++; daily.set(d, row);
    };
    for (const { l, f } of allFacts) { bump(l.created_at, "leads"); bump(f.meetingAt, "meetings"); bump(f.wonAt, "won"); }
    // Não responderam: leads do período com conversa e sem nenhuma resposta do lead.
    const facts = cohort.map((l) => leadFacts(l, ix));
    const withConv = facts.filter((f) => f.hasConversation);
    const notResponded = withConv.filter((f) => !f.responded).length;
    // Parados +3 dias sem retorno: última mensagem foi nossa há mais de 3 dias e o lead não respondeu depois (qualquer data de entrada).
    const nowMs = Date.now();
    const waitingLead3d = leads.map((l) => leadFacts(l, ix)).filter((f) => f.state === "aguardando_lead" && f.waitingSince && nowMs - Date.parse(f.waitingSince) > NO_REPLY_DAYS * 86_400_000).length;
    const awaitingUs = leads.map((l) => leadFacts(l, ix)).filter((f) => f.state === "aguardando_nos").length;
    return {
        notResponded, notRespondedPct: pct(notResponded, withConv.length), withConversation: withConv.length, waitingLead3d, awaitingUs,
        funnel, cycleDays: cycles.length ? Math.round(median(cycles)! * 10) / 10 : null, cycleBase: cycles.length, closings,
        wonValue: closings.reduce((t, c) => t + (Number(c.value) || 0), 0),
        speedToLeadMinutes: median(speeds), speedBase: speeds.length, under5min: pct(speeds.filter((s) => s <= 5).length, speeds.length),
        daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)),
    };
}

/** Funil por responsável. */
export function funnelByOwner(p: Period, leads: Lead[], businesses: Business[], events: StageEvent[], messages: Message[]) {
    const ix = indexByLead(businesses, events, messages);
    // Todos os leads (o funil de cada um conta cada passo pela data em que aconteceu no período).
    const groups = new Map<string, Lead[]>();
    for (const l of leads) { const o = leadFacts(l, ix).owner; (groups.get(o) || groups.set(o, []).get(o)!).push(l); }
    // Etapa atual dos negócios abertos (retrato de hoje).
    const current = new Map<string, number>();
    for (const b of businesses) if (!isWon(b) && !isLost(b) && b.stage_name) current.set(`${b.pipeline_name} › ${b.stage_name}`, (current.get(`${b.pipeline_name} › ${b.stage_name}`) || 0) + 1);
    return {
        total: funnelOf(leads, ix, p),
        owners: [...groups.entries()].map(([owner, ls]) => ({ owner, ...funnelOf(ls, ix, p) }))
            .filter((o) => o.steps.some((s) => s.count > 0)).sort((a, b) => b.steps[0].count - a.steps[0].count),
        openByStage: [...current.entries()].map(([stage, count]) => ({ stage, count })).sort((a, b) => b.count - a.count),
    };
}

/** Negócios abertos parados além do limite da etapa (relógio = última mudança de etapa). */
export function stalled(businesses: Business[], limits: Record<string, number>, nowMs = Date.now()) {
    return businesses.filter((b) => !isWon(b) && !isLost(b) && b.stage_name && b.stage_name in limits && b.last_moved_at)
        .map((b) => ({ ...b, days: Math.floor((nowMs - Date.parse(b.last_moved_at!)) / 86_400_000), limit: limits[b.stage_name!] }))
        .filter((b) => (b.limit === 0 ? nowMs - Date.parse(b.last_moved_at!) > 0 : b.days > b.limit))
        .sort((a, b) => b.days - a.days);
}

/** Origem: Campanha/Anúncio × faixa de faturamento, com custo da Meta por campanha. */
export type MetaEnt = { id: string; level: string; name: string; campaign_id: string | null; adset_id: string | null };
/** Liga o lead ao anúncio e à campanha da Meta pelo ID. O campo "campanha" do CRM às vezes traz o ID da campanha e às vezes o do anúncio
 *  (o parâmetro da URL de alguns anúncios manda {{ad.id}}); há também textos soltos ("aberto", "material-full"). */
export function atribuirMeta(l: Pick<Lead, "campaign" | "ad">, ents: Map<string, MetaEnt>) {
    const tenta = [l.ad, l.campaign].map((x) => String(x || "").trim()).filter(Boolean);
    let ad: MetaEnt | null = null, camp: MetaEnt | null = null;
    for (const id of tenta) { const e = ents.get(id); if (!e) continue; if (e.level === "ad" && !ad) ad = e; if (e.level === "campaign" && !camp) camp = e; if (e.level === "adset" && !camp && e.campaign_id) camp = ents.get(e.campaign_id) || null; }
    if (!camp && ad?.campaign_id) camp = ents.get(ad.campaign_id) || null;
    const temUtm = tenta.length > 0 && !tenta.every((x) => x === "link_in_bio");
    return { ad, camp, tipo: camp ? "meta" as const : temUtm ? "utm_quebrada" as const : "sem_anuncio" as const };
}
export const SEM_ANUNCIO = "Sem anúncio (orgânico, bio ou direto)", UTM_QUEBRADA = "Veio de anúncio, sem campanha identificada";

export function origin(p: Period, leads: Lead[], businesses: Business[], events: StageEvent[], spendByCampaign: Record<string, number>, by: "campaign" | "ad" = "campaign", spendByAd: Record<string, number> = {}, ents: Map<string, MetaEnt> = new Map()) {
    const ix = indexByLead(businesses, events, []);
    // Leads pela entrada no período; reuniões e vendas pela data em que aconteceram no período (na campanha do lead).
    type Sub = { id: string | null; name: string; leads: number; meetings: number; won: number; wonValue: number };
    type LeadRow = { id: string; name: string; revenue: string; createdAt: string; ad: string | null; inPeriod: boolean; meeting: boolean; won: boolean; wonValue: number };
    const rows = new Map<string, Sub & { tipo: string; revenue: Record<string, number>; ads: Map<string, Sub>; list: LeadRow[] }>();
    const bump = (r: Sub, isLead: boolean, isMeeting: boolean, isWon: boolean, value: number) => { if (isLead) r.leads++; if (isMeeting) r.meetings++; if (isWon) { r.won++; r.wonValue += value; } };
    for (const l of leads) {
        const f = leadFacts(l, ix);
        const isLead = inPeriod(l.created_at, p), isMeeting = inPeriod(f.meetingAt, p), isWonNow = inPeriod(f.wonAt, p);
        if (!isLead && !isMeeting && !isWonNow) continue;
        const at = atribuirMeta(l, ents);
        const key = by === "ad" ? (at.ad?.id || at.tipo) : (at.camp?.id || at.tipo);
        const name = by === "ad" ? (at.ad?.name || (at.tipo === "sem_anuncio" ? SEM_ANUNCIO : UTM_QUEBRADA)) : (at.camp?.name || (at.tipo === "sem_anuncio" ? SEM_ANUNCIO : UTM_QUEBRADA));
        const value = isWonNow ? Number(f.wonValue || 0) : 0;
        const r = rows.get(key) || { id: (by === "ad" ? at.ad?.id : at.camp?.id) || null, tipo: at.tipo, name, revenue: {}, leads: 0, meetings: 0, won: 0, wonValue: 0, ads: new Map(), list: [] };
        bump(r, isLead, isMeeting, isWonNow, value);
        if (isLead) { const rev = l.revenue || "Não informado"; r.revenue[rev] = (r.revenue[rev] || 0) + 1; }
        const adKey = at.ad?.id || "sem", adName = at.ad?.name || "Anúncio não identificado";
        const a = r.ads.get(adKey) || { id: at.ad?.id || null, name: adName, leads: 0, meetings: 0, won: 0, wonValue: 0 };
        bump(a, isLead, isMeeting, isWonNow, value); r.ads.set(adKey, a);
        r.list.push({ id: l.id, name: l.name, revenue: l.revenue || "Não informado", createdAt: l.created_at, ad: at.ad?.name || l.ad || null, inPeriod: isLead, meeting: isMeeting, won: isWonNow, wonValue: value });
        rows.set(key, r);
    }
    // Campanhas que gastaram no período e não trouxeram ninguém também aparecem (é verba sem retorno).
    if (by === "campaign") for (const [id, v] of Object.entries(spendByCampaign)) if (v > 0 && !rows.has(id)) rows.set(id, { id, tipo: "meta", name: ents.get(id)?.name || id, revenue: {}, leads: 0, meetings: 0, won: 0, wonValue: 0, ads: new Map(), list: [] });
    const per = (s: number | null, n: number) => (s !== null && n ? Math.round((s / n) * 100) / 100 : null);
    const ordem = (t: string) => (t === "meta" ? 0 : t === "utm_quebrada" ? 1 : 2);
    return [...rows.values()].map(({ ads, list, ...r }) => {
        const s = r.id ? (by === "campaign" ? spendByCampaign[r.id] ?? 0 : spendByAd[r.id] ?? 0) : null;
        return { ...r, spend: s, costPerLead: per(s, r.leads), costPerMeeting: per(s, r.meetings), costPerSale: per(s, r.won),
            ads: [...ads.values()].map((a) => { const sa = a.id ? spendByAd[a.id] ?? 0 : null; return { ...a, spend: sa, costPerLead: per(sa, a.leads), costPerMeeting: per(sa, a.meetings), costPerSale: per(sa, a.won) }; }).sort((x, y) => y.leads - x.leads),
            list: list.sort((x, y) => y.createdAt.localeCompare(x.createdAt)) };
    }).sort((a, b) => ordem(a.tipo) - ordem(b.tipo) || (b.spend ?? 0) - (a.spend ?? 0) || b.leads - a.leads);
}

/** Atividade/SDR: speed to lead, mensagens e quem respondeu (com nomes). */
export function activity(p: Period, leads: Lead[], businesses: Business[], messages: Message[]) {
    const ix = indexByLead(businesses, [], messages);
    const cohort = leads.filter((l) => inPeriod(l.created_at, p)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const list = cohort.map((l) => ({ id: l.id, name: l.name, createdAt: l.created_at, ...leadFacts(l, ix) }));
    const cohortIds = new Set(cohort.map((l) => l.id));
    const speeds = list.map((x) => x.speedMinutes).filter((v): v is number => v !== null && v >= 0);
    const perDay = new Map<string, { day: string; inbound: number; outbound: number }>();
    const perDayAll = new Map<string, { day: string; inbound: number; outbound: number }>();
    // Padrão: só mensagens com os leads do período (bate com a tabela). "Todas" = todas as conversas do Coex.
    for (const m of messages) if (inPeriod(m.created_at, p) && !m.auto_site) {
        const d = spDay(m.created_at);
        const all = perDayAll.get(d) || { day: d, inbound: 0, outbound: 0 };
        if (m.inbound) all.inbound++; else all.outbound++; perDayAll.set(d, all);
        if (!m.lead_id || !cohortIds.has(m.lead_id)) continue;
        const r = perDay.get(d) || { day: d, inbound: 0, outbound: 0 };
        if (m.inbound) r.inbound++; else r.outbound++; perDay.set(d, r);
    }
    return {
        speedMedian: median(speeds), under5min: pct(speeds.filter((s) => s <= 5).length, speeds.length),
        responded: list.filter((x) => x.responded).length, notResponded: list.filter((x) => x.hasConversation && !x.responded).length,
        noConversation: list.filter((x) => !x.hasConversation).length, leads: list,
        messagesPerDay: [...perDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
        awaitingUs: list.filter((x) => x.state === "aguardando_nos").length, awaitingLead: list.filter((x) => x.state === "aguardando_lead").length,
    };
}

/** Perdas: motivos e etapa onde perdeu. */
export function losses(p: Period, businesses: Business[], events: StageEvent[]) {
    const lost = businesses.filter((b) => isLost(b) && inPeriod(b.last_moved_at, p));
    const lastBefore = (id: string) => [...events].filter((e) => e.business_id === id && (e.to_status === "lost" || e.to_stage === "Perdido") && e.from_stage)
        .sort((a, b) => b.observed_at.localeCompare(a.observed_at))[0]?.from_stage || null;
    const reasons = new Map<string, number>(), stages = new Map<string, number>();
    for (const b of lost) {
        const r = b.loss_reason || "Sem motivo"; reasons.set(r, (reasons.get(r) || 0) + 1);
        const s = lastBefore(b.id) || (b.stage_name && b.stage_name !== "Perdido" ? b.stage_name : "Não registrado"); stages.set(s, (stages.get(s) || 0) + 1);
    }
    const toList = (m: Map<string, number>) => [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    return {
        total: lost.length, reasons: toList(reasons), stages: toList(stages),
        needsReasons: lost.length === 0 || lost.every((b) => !b.loss_reason),
        list: lost.map((b) => ({ id: b.id, lead: b.lead_name, stage: lastBefore(b.id) || b.stage_name, reason: b.loss_reason, owner: b.attendant_name, status: b.status, lastMovedAt: b.last_moved_at })),
    };
}
