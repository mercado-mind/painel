/**
 * Monitor da Operação SDR (worker, a cada 10 min no expediente e em toda rodada de fila):
 * 1. Lê no DataCrazy as atividades de hoje: "Ligar: …" (a lista real do Henrique) e "Responder: …" (perguntas do briefing).
 * 2. Fixa a lista do dia: leads da rotina primeiro e, se faltar para a meta, completa pela prioridade das Configurações.
 * 3. Para cada lead da lista, lê a conversa (e as notas, quando houve novidade) e atualiza a visão da IA.
 * Só leitura no DataCrazy. Grava apenas em crm_config.
 */
import { supabase } from "../config/supabase";
import { DEVELOPMENT_SUPABASE_REF } from "../config/supabaseProject";
import { dcGet, listOf, isAutoOutboundMessage } from "./comercialSync";
import { loadComercialData, readCfg, sdrConfig, writeCfg } from "./comercialData";
import { SDR_KEYS, brDay, buildFila, groupOf, itemsForLeads, waitingMap, type FilaSnapshot } from "./comercialSdr";
import { fillTranscripts } from "./sdrTranscribe";
import { addUsage, emptyUsage, hasApiKey, recordUsage, summarizeLead, type LeadContext, type Usage } from "./sdrRobot";

type Act = { id: string; leadId: string | null; leadName: string; title: string; description: string; startDate: string | null; done: boolean; completedAt: string | null };
export type SdrActivities = { day: string; at: string; ligar: Act[]; responder: Act[]; retirados: Act[] };
export type ContextEntry = {
  checkedAt: string; lastMessageId: string | null; lastAt: string | null; lastFrom: "lead" | "nos" | null; waitingSince: string | null;
  messages: number; audios: number; ctx?: LeadContext; ctxAt?: string; ctxError?: string; pendingSince?: string; waitingAudio?: boolean;
};

const MAX_LEADS = 30;
/** Teto diário de gasto da IA no monitor (US$). Ao passar, a visão para de ser gerada até o dia seguinte. */
const DAILY_USD = () => Number(process.env.SDR_AI_DAILY_USD) > 0 ? Number(process.env.SDR_AI_DAILY_USD) : 2;
/** Liga/desliga: no banco de desenvolvimento roda sempre; fora dele só com SDR_MONITOR_ENABLED=true (produção começa desligada). */
export function monitorEnabled(): boolean {
  if (process.env.SDR_MONITOR_ENABLED === "true") return true;
  if (process.env.SDR_MONITOR_ENABLED === "false") return false;
  try { return new URL(process.env.SUPABASE_URL || "").hostname === `${DEVELOPMENT_SUPABASE_REF}.supabase.co`; } catch { return false; }
}
/** Campos do formulário que podem ir para a IA (lista do que pode passar). */
const FIELD_ALLOW = /faturamento|marketplace|modelo|s[oó]cio|objetivo|afiliad|campanha|an[uú]ncio|iniciar|possui empresa|delegar|contratou|investe|ads|publicidade|nicho|categoria/i;
/** Troca o nome do lead por [nome] em qualquer texto (nome completo e cada parte com 3+ letras). */
export function hideName(text: string, name: string | null | undefined): string {
  const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const parts = fold(String(name || "")).split(/[\s|]+/).map((p) => p.trim()).filter((p) => p.length >= 3 && !/^(empres|loja|ltda|me$)/i.test(p));
  if (!parts.length) return text;
  // Compara sem acento (Júnior = Junior) e devolve o texto original com [nome] no lugar.
  const folded = fold(text);
  const re = new RegExp(`\\b(${parts.sort((a, b) => b.length - a.length).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  let out = "", last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(folded))) { out += text.slice(last, m.index) + "[nome]"; last = m.index + m[0].length; }
  return out + text.slice(last);
}
const MAX_MESSAGES = 40;

/** 00h de hoje e de amanhã em Brasília, em ISO (UTC). */
export function brDayRange(now = Date.now()) {
  const day = brDay(now);
  const start = new Date(`${day}T03:00:00.000Z`);
  return { day, start: start.toISOString(), end: new Date(start.getTime() + 86_400_000).toISOString() };
}

export function toAct(a: any): Act {
  return {
    id: String(a?.id || ""), leadId: a?.lead?.id ? String(a.lead.id) : a?.leadId ? String(a.leadId) : null, leadName: String(a?.lead?.name || a?.leadName || ""),
    title: String(a?.title || "").slice(0, 200), description: String(a?.description || "").slice(0, 600), startDate: a?.startDate || null,
    done: !!a?.isCompleted, completedAt: a?.completedAt || (a?.isCompleted ? a?.updatedAt || null : null),
  };
}
export const isLigar = (t: string) => /^\s*ligar\s*:/i.test(t);
export const isResponder = (t: string) => /^\s*responder\s*:/i.test(t);
/** Lead que a rotina tirou da lista ("NÃO LIGAR — motivo", "NÃO RESPONDER — motivo"). */
export const isRetirado = (t: string) => /^\s*n[aã]o\s+(ligar|responder)\b/i.test(t);

/** Texto que a IA lê: campos do formulário, notas do CRM e a conversa (o mais antigo primeiro). */
export function leadDataText(lead: any, stage: string, notes: any[], messages: any[]): string {
  const fields = (Array.isArray(lead?.commercial) ? lead.commercial : [])
    .filter((f: any) => f?.label && f?.value && FIELD_ALLOW.test(String(f.label)))
    .map((f: any) => `- ${String(f.label).slice(0, 60)}: ${String(f.value).replace(/_/g, " ").slice(0, 120)}`).join("\n");
  const ns = notes.slice(0, 10).map((n: any) => `- [${String(n?.createdAt || "").slice(0, 10)}] ${String(n?.history || "").slice(0, 400)}`).join("\n");
  const msgs = [...messages].reverse().map((m: any) => {
    const who = m?.received ? "Lead" : "Nós";
    const when = m?.createdAt ? new Date(Date.parse(m.createdAt) - 3 * 3600_000).toISOString().slice(5, 16).replace("T", " ") : "";
    const isAudio = (m?.attachments || []).some((a: any) => /audio/i.test(String(a?.type || a?.mimeType || "")));
    const audio = isAudio ? (m.__transcript ? ` [áudio] ${String(m.__transcript).slice(0, 800)}` : " [áudio sem transcrição]") : "";
    return `[${when}] ${who}: ${String(m?.body || "").slice(0, 500)}${audio}`;
  }).join("\n");
  return hideName(`Etapa atual: ${stage}\nGrupo: ${groupOf(lead)}\n\nFormulário:\n${fields || "- sem campos"}\n\nNotas do CRM:\n${ns || "- sem notas"}\n\nConversa no WhatsApp:\n${msgs || "- sem mensagens"}`, lead?.name);
}

export type MsgCache = Record<string, { at: string; items: { at: string; from: "lead" | "nos"; text: string; auto?: boolean }[] }>;
/** Guarda as últimas mensagens de um lead para o Kaue revisar na tela (até 80 leads, 3 dias). */
export async function cacheMessages(leadId: string, messages: any[]) {
  const all = await readCfg<MsgCache>(SDR_KEYS.msgs, {});
  all[leadId] = { at: new Date().toISOString(), items: [...messages].reverse().slice(-40).map((m: any) => {
    const isAudio = (m?.attachments || []).some((a: any) => /audio/i.test(String(a?.type || a?.mimeType || "")));
    const text = String(m?.body || "").slice(0, 600) + (isAudio ? (m.__transcript ? ` 🎙 ${String(m.__transcript).slice(0, 600)}` : " 🎙 [áudio]") : "");
    const auto = !m?.received && isAutoOutboundMessage(String(m?.body ?? m?.text ?? ""));
    return { at: String(m?.createdAt || ""), from: m?.received ? "lead" as const : "nos" as const, text: text.trim() || "[anexo]", ...(auto ? { auto: true } : {}) };
  }) };
  const cutoff = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const keep = Object.entries(all).filter(([, v]) => v.at >= cutoff).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 80);
  await writeCfg(SDR_KEYS.msgs, Object.fromEntries(keep));
}

/** Estado da conversa pelas mensagens mais recentes (a API devolve da mais nova para a mais antiga). */
export function conversationState(messages: any[]) {
  const real = messages.filter((m) => !m?.isInternal && !m?.deleted && !/^\s*ol[aá][\s,!.]*vim atrav[eé]s do site/i.test(String(m?.body || "")));
  const last = real[0];
  const lastFrom: "lead" | "nos" | null = last ? (last.received ? "lead" : "nos") : null;
  let waitingSince: string | null = null;
  if (lastFrom === "lead") { // desde a primeira mensagem do lead depois da nossa última resposta
    for (const m of real) { if (!m.received) break; waitingSince = m.createdAt; }
  }
  const audios = real.filter((m) => (m?.attachments || []).some((a: any) => /audio/i.test(String(a?.type || a?.mimeType || "")))).length;
  return { lastMessageId: last?.id ? String(last.id) : null, lastAt: last?.createdAt || null, lastFrom, waitingSince, audios };
}
/** Áudios que ficaram sem transcrição (para avisar na tela). */
export function pendingAudios(messages: any[]) {
  return messages.filter((m) => (m?.attachments || []).some((a: any) => /audio/i.test(String(a?.type || a?.mimeType || ""))) && !m.__transcript).length;
}

export async function runSdrMonitor(now = Date.now()): Promise<{ ok: boolean; summary: string; usage: Usage }> {
  if (!monitorEnabled()) return { ok: false, summary: "monitor desligado neste ambiente", usage: emptyUsage() };
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, summary: "DataCrazy sem chave no servidor", usage: emptyUsage() };
  const deadline = Date.now() + 8 * 60_000;
  let usage = emptyUsage();
  const { day, start, end } = brDayRange(now);

  // 1. Atividades de hoje.
  const acts: Act[] = [];
  for (let skip = 0; skip < 600; skip += 100) {
    const page = listOf(await dcGet("activities", { take: "100", skip: String(skip), "filter[startDate]": start, "filter[startDateLessThan]": end }, key, deadline));
    acts.push(...page.map(toAct));
    if (page.length < 100) break;
  }
  const activities: SdrActivities = { day, at: new Date(now).toISOString(), ligar: acts.filter((a) => isLigar(a.title)), responder: acts.filter((a) => isResponder(a.title)),
    retirados: acts.filter((a) => isRetirado(a.title) && !/briefing/i.test(a.leadName)) };
  await writeCfg(SDR_KEYS.activities, activities);

  // 2. Lista do dia: rotina primeiro, completa até a meta pela prioridade.
  const cfg = await sdrConfig();
  const d = await loadComercialData();
  // Leads devolvidos à lista no painel (hoje) entram junto com os da rotina.
  const returned = await readCfg<{ day: string; ids: string[] }>(SDR_KEYS.returned, { day: "", ids: [] });
  const routineIds = [...new Set([...activities.ligar.map((a) => a.leadId), ...(returned.day === day ? returned.ids : [])].filter((x): x is string => !!x))];
  const fromRoutine = itemsForLeads(routineIds, d.leads as any, d.businesses as any, d.events as any, "Lista da rotina (atividade Ligar)", now);
  const have = new Set(fromRoutine.map((i) => i.leadId));
  const fill = buildFila(d.leads as any, d.businesses as any, d.events as any, { ...cfg, fila: 10_000 }, now, waitingMap(d.messages as any)).filter((f) => !have.has(f.leadId)).slice(0, Math.max(0, cfg.fila - fromRoutine.length));
  // Uma lista por dia: até o início do expediente ela se refaz a cada rodada (pega a rotina das 07:36); depois disso fica
  // fixa. Só entram no fim os leads novos da rotina e os devolvidos; mais leads, pelo "Puxar mais". Ninguém sai.
  const prevSnap = await readCfg<FilaSnapshot | null>(SDR_KEYS.fila, null);
  const brMin = (() => { const t = new Date(now - 3 * 3600_000); return t.getUTCHours() * 60 + t.getUTCMinutes(); })();
  const [iniH, iniM] = String(cfg.ini || "08:00").split(":").map(Number);
  const frozen = !!prevSnap && prevSnap.day === day && prevSnap.items.length > 0 && brMin >= iniH * 60 + (iniM || 0);
  let items: FilaSnapshot["items"], snap: FilaSnapshot;
  if (frozen) {
    const kept = new Set(prevSnap!.items.map((i) => i.leadId));
    items = [...prevSnap!.items, ...fromRoutine.filter((i) => !kept.has(i.leadId))];
    snap = { ...prevSnap!, items, fromRoutine: Math.max(prevSnap!.fromRoutine ?? 0, fromRoutine.length), frozenAt: prevSnap!.frozenAt || new Date(now).toISOString() } as FilaSnapshot;
  } else {
    items = [...fromRoutine, ...fill];
    snap = { day, at: new Date(now).toISOString(), roundId: "monitor", size: cfg.fila, items, fromRoutine: fromRoutine.length };
  }
  await writeCfg(SDR_KEYS.fila, snap);

  // 3. Conversa e visão da IA de cada lead da lista.
  // Retirados também ganham a visão da IA (para alguém decidir se devolve à lista).
  const retiradosItems = itemsForLeads([...new Set(activities.retirados.map((a) => a.leadId).filter((x): x is string => !!x && !have.has(x)))], d.leads as any, d.businesses as any, d.events as any, "Retirado pela rotina", now);
  const toRead = [...items, ...retiradosItems].slice(0, MAX_LEADS);
  const ids = toRead.map((i) => i.leadId);
  const { data: convs } = await supabase.from("crm_conversations").select("id, lead_id, last_message_at").in("lead_id", ids);
  const convOf = new Map<string, string>();
  for (const c of (convs || []) as any[]) if (!convOf.has(c.lead_id)) convOf.set(c.lead_id, String(c.id));
  const byLead = new Map(d.leads.map((l: any) => [String(l.id), l]));
  const context = await readCfg<Record<string, ContextEntry>>(SDR_KEYS.context, {});
  const budget = cfg.tok * 1000;
  const usageAll = await readCfg<{ days: Record<string, Usage> }>("sdr_usage", { days: {} } as any);
  const spentToday = usageAll.days?.[day]?.usd || 0;
  let read = 0, updated = 0, failed = 0;
  for (const it of toRead) {
    if (Date.now() > deadline) break;
    const convId = convOf.get(it.leadId);
    let messages: any[] = [];
    try { if (convId) messages = listOf(await dcGet(`conversations/${convId}/messages`, { take: String(MAX_MESSAGES), skip: "0" }, key, deadline)); read++; }
    catch { failed++; continue; }
    const st = conversationState(messages);
    await fillTranscripts(messages, it.leadId).catch(() => undefined);
    await cacheMessages(it.leadId, messages).catch(() => undefined);
    const prev = context[it.leadId];
    const pend = pendingAudios(messages);
    const entry: ContextEntry = { ...(prev || {}), checkedAt: new Date().toISOString(), ...st, messages: messages.length };
    // Refaz a visão quando chega mensagem nova, quando um áudio acabou de ser transcrito ou a cada 24 h.
    const stale = !prev?.ctx || prev.lastMessageId !== st.lastMessageId || !prev.ctxAt || Date.now() - Date.parse(prev.ctxAt) > 24 * 3600_000 || (prev.audios ?? 0) > pend;
    entry.audios = prev?.ctx ? (prev.audios ?? pend) : pend;
    const coolingDown = !!prev?.ctxError && Date.now() - Date.parse(prev.checkedAt) < 3600_000; // falhou há menos de 1 h: não paga de novo
    // Áudio esperando transcrição: segura a visão até 20 min para a IA já ler o que o lead falou.
    entry.pendingSince = pend > 0 ? (prev?.pendingSince || new Date().toISOString()) : undefined;
    const waitingAudio = pend > 0 && Date.now() - Date.parse(entry.pendingSince!) < 20 * 60_000;
    entry.waitingAudio = waitingAudio;
    if (stale && !coolingDown && !waitingAudio && hasApiKey() && usage.input + usage.output + usage.cacheWrite < budget && spentToday + usage.usd < DAILY_USD()) {
      let notes: any[] = [];
      try { notes = listOf(await dcGet(`leads/${it.leadId}/notes`, {}, key, deadline)); } catch { /* sem notas */ }
      const r = await summarizeLead(leadDataText(byLead.get(it.leadId), it.stage, notes, messages));
      usage = addUsage(usage, r.usage);
      entry.audios = pendingAudios(messages);
      if (r.context) { entry.ctx = r.context; entry.ctxAt = new Date().toISOString(); entry.ctxError = undefined; updated++; }
      else entry.ctxError = r.error;
    }
    context[it.leadId] = entry;
  }
  // Conversas de hoje que o DataCrazy não ligou a nenhum lead (telefone diferente do cadastro): nome do contato para revisar.
  try {
    const { data: unl } = await supabase.from("crm_conversations").select("id, last_message_at").is("lead_id", null).gte("last_message_at", start).limit(60);
    const prevU = await readCfg<{ day: string; items: any[] }>(SDR_KEYS.unlinked, { day, items: [] });
    const known = new Map((prevU.day === day ? prevU.items : []).map((x: any) => [x.convId, x]));
    const items: any[] = [];
    for (const c of (unl || []) as any[]) {
      let row = known.get(String(c.id));
      if (!row && Date.now() < deadline) {
        try {
          const conv: any = await dcGet(`conversations/${c.id}`, {}, key, deadline);
          const cv = conv?.data ?? conv;
          const phone = String(cv?.contactPhone || cv?.contactId || "");
          row = { convId: String(c.id), name: String(cv?.contactName || cv?.name || "Sem nome").slice(0, 80), phone: phone ? `${phone.slice(0, 4)}…${phone.slice(-2)}` : "", isGroup: !!cv?.isGroup };
        } catch { continue; }
      }
      if (row && !row.isGroup) items.push({ ...row, lastAt: c.last_message_at });
    }
    await writeCfg(SDR_KEYS.unlinked, { day, items });
  } catch { /* segue sem a lista */ }
  // Guarda só os leads da lista e os 100 mais recentes (nada cresce sem limite).
  const keep = Object.entries(context).sort((a, b) => b[1].checkedAt.localeCompare(a[1].checkedAt)).slice(0, 100);
  await writeCfg(SDR_KEYS.context, Object.fromEntries(keep));
  await recordUsage(usage);
  const summary = `lista com ${items.length} leads (${fromRoutine.length} da rotina) · ${read} conversas lidas · ${updated} visões da IA atualizadas${failed ? ` · ${failed} falhas de leitura` : ""}`;
  return { ok: true, summary, usage };
}

/** Lê um lead só, sob demanda (botão "Ler com a IA agora" na aba Conversas). */
export async function runSdrContextFor(leadId: string): Promise<{ ok: boolean; summary: string }> {
  if (!monitorEnabled()) return { ok: false, summary: "monitor desligado neste ambiente" };
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key || !hasApiKey()) return { ok: false, summary: "faltam chaves no servidor" };
  const deadline = Date.now() + 3 * 60_000;
  const d = await loadComercialData();
  const lead = d.leads.find((l: any) => String(l.id) === leadId);
  if (!lead) return { ok: false, summary: "lead não encontrado" };
  const { data: convs } = await supabase.from("crm_conversations").select("id").eq("lead_id", leadId).limit(1);
  const convId = (convs || [])[0]?.id;
  const messages = convId ? listOf(await dcGet(`conversations/${convId}/messages`, { take: String(MAX_MESSAGES), skip: "0" }, key, deadline)) : [];
  let notes: any[] = [];
  try { notes = listOf(await dcGet(`leads/${leadId}/notes`, {}, key, deadline)); } catch { /* sem notas */ }
  const stage = (d.businesses as any[]).filter((b) => b.lead_id === leadId).sort((a, b) => String(b.last_moved_at).localeCompare(String(a.last_moved_at)))[0]?.stage_name || "—";
  await fillTranscripts(messages, leadId).catch(() => undefined);
  await cacheMessages(leadId, messages).catch(() => undefined);
  const r = await summarizeLead(leadDataText(lead, stage, notes, messages));
  await recordUsage(r.usage);
  const context = await readCfg<Record<string, ContextEntry>>(SDR_KEYS.context, {});
  context[leadId] = { ...(context[leadId] || {}), checkedAt: new Date().toISOString(), ...conversationState(messages), messages: messages.length,
    ...(r.context ? { ctx: r.context, ctxAt: new Date().toISOString(), ctxError: undefined } : { ctxError: r.error }) };
  const keep = Object.entries(context).sort((a, b) => b[1].checkedAt.localeCompare(a[1].checkedAt)).slice(0, 150);
  await writeCfg(SDR_KEYS.context, Object.fromEntries(keep));
  return { ok: !!r.context, summary: r.context ? "visão atualizada" : r.error || "falhou" };
}

/** Busca as mensagens de um lead para a tela (sem IA). */
export async function runSdrMessagesFor(leadId: string): Promise<{ ok: boolean; summary: string }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key || !monitorEnabled()) return { ok: false, summary: "indisponível" };
  const { data: convs } = await supabase.from("crm_conversations").select("id").eq("lead_id", leadId).limit(1);
  // Lead que acabou de chegar ainda não está no espelho de conversas (sync de hora em hora): usa a conversa achada pelo "Acabou de chegar".
  const convId = (convs || [])[0]?.id || (await readCfg<{ items: { leadId: string; convId: string | null }[] }>(SDR_KEYS.chegando, { items: [] })).items.find((i) => i.leadId === leadId)?.convId;
  if (!convId) { await cacheMessages(leadId, []); return { ok: true, summary: "sem conversa" }; }
  const messages = listOf(await dcGet(`conversations/${convId}/messages`, { take: String(MAX_MESSAGES), skip: "0" }, key, Date.now() + 60_000));
  await fillTranscripts(messages, leadId).catch(() => undefined);
  await cacheMessages(leadId, messages);
  return { ok: true, summary: `${messages.length} mensagens` };
}
