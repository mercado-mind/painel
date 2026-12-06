/**
 * Agenda de ligações e envio de mensagem da Operação SDR (worker).
 * - Mensagem de texto só dentro da janela de 24 h do WhatsApp (o lead respondeu há menos de 24 h); fora dela, só template (fluxos do DataCrazy).
 * - Lembretes: 30 min e 5 min antes, e "já tô te ligando" na hora, em texto livre (a janela está aberta porque o lead acabou de tocar num botão).
 * - Lê o botão que o lead tocou ("Em 1 hora", "9h", "Logo cedo"...) e cria a ligação na agenda sozinho.
 * Só o worker fala com o DataCrazy.
 */
import { supabase } from "../config/supabase";
import { dcGet, listOf } from "./comercialSync";
import { paceCrmRequest } from "./marketingLeadsService";
import { readCfg } from "./comercialData";
import { SDR_KEYS, brDay } from "./comercialSdr";
import { cacheMessages } from "./sdrMonitor";
import { bumpPulse } from "./sdrLead";

const BASE = "https://api.g1.datacrazy.io/api/v1";
const WINDOW_MS = 24 * 3600_000;
const BR = 3 * 3600_000; // Brasília = UTC-3 (sem horário de verão)

/** Início do expediente do Henrique (primeira ligação do dia). */
export const START_H = 8, START_M = 15;

const brParts = (t: number) => { const d = new Date(t - BR); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() }; };
const brDate = (y: number, m: number, d: number, h: number, mi: number) => Date.UTC(y, m, d, h, mi) + BR;
/** Próximo dia útil (seg a sex) depois do dia de `t`; se `incluirHoje` e hoje é útil, devolve hoje. */
function diaUtil(t: number, incluirHoje: boolean) {
  const p = brParts(t); let base = Date.UTC(p.y, p.m, p.d); if (!incluirHoje) base += 86_400_000;
  for (;;) { const dow = new Date(base).getUTCDay(); if (dow >= 1 && dow <= 5) break; base += 86_400_000; }
  const d = new Date(base); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Horário combinado a partir do botão que o lead tocou, contado da hora da resposta (`ref`).
 * Devolve null para respostas que ainda não fecham um horário ("Mais tarde hoje", "Amanhã").
 */
export function parseSlot(text: string, ref: number): { at: number; label: string; approx?: boolean } | null {
  const t = fold(text);
  const hoje = (h: number, mi: number) => { const p = brParts(ref); return brDate(p.y, p.m, p.d, h, mi); };
  // Respondeu antes das 8h15 de um dia útil ("hoje cedo"): o horário é hoje. Senão, o próximo dia útil.
  const cedo = (() => { const p = brParts(ref); return p.dow >= 1 && p.dow <= 5 && p.h * 60 + p.mi < START_H * 60 + START_M; })();
  const util = (h: number, mi: number) => { const d = diaUtil(ref, cedo); return brDate(d.y, d.m, d.d, h, mi); };
  let m: RegExpMatchArray | null;
  if (/^pode ser agora|pode ligar agora|^agora$/.test(t)) return { at: ref + 5 * 60_000, label: "agora" };
  if ((m = t.match(/^em (\d) hora/))) return { at: ref + Number(m[1]) * 3600_000, label: `em ${m[1]} h` };
  if (/^fim da tarde/.test(t)) return { at: Math.max(hoje(16, 30), ref + 15 * 60_000), label: "fim da tarde", approx: true };
  if ((m = t.match(/^(\d{1,2})\s*h(\d{2})?$/)) || (m = t.match(/^amanha.*?(\d{1,2})\s*h/))) return { at: util(Number(m[1]), Number(m[2] || 0)), label: `${m[1]}h` };
  if (/^logo cedo/.test(t)) return { at: util(START_H, START_M), label: "logo cedo", approx: true };
  if (/^fim da manha/.test(t)) return { at: util(11, 0), label: "fim da manhã", approx: true };
  if (/^(a|à) tarde$|^a tarde$/.test(t)) return { at: util(14, 0), label: "à tarde", approx: true };
  return null;
}

/** Janela de 24 h e conversa do lead, lidas ao vivo. */
async function conversationOf(leadId: string, key: string) {
  const { data: convs } = await supabase.from("crm_conversations").select("id").eq("lead_id", leadId).limit(1);
  const convId = convs?.[0]?.id || (await readCfg<{ items: { leadId: string; convId: string | null }[] }>(SDR_KEYS.chegando, { items: [] })).items.find((i) => i.leadId === leadId)?.convId || null;
  if (!convId) return null;
  const messages = listOf(await dcGet(`conversations/${convId}/messages`, { take: "20", skip: "0" }, key, Date.now() + 40_000));
  const lastIn = messages.find((m: any) => m?.received && !m?.isInternal && !m?.deleted);
  const lastInAt = lastIn?.createdAt ? Date.parse(lastIn.createdAt) : null;
  return { convId: String(convId), lastInAt, open: !!lastInAt && Date.now() - lastInAt < WINDOW_MS - 60_000, messages };
}

async function post(path: string, body: unknown, key: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    await paceCrmRequest(controller.signal);
    const res = await fetch(`${BASE}/${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: controller.signal });
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "DataCrazy: credencial não autorizada." : `DataCrazy: erro ${res.status} ao enviar.`);
    return await res.json().catch(() => ({}));
  } finally { clearTimeout(timer); }
}

/** Texto limpo para WhatsApp: sem caracteres de controle, até 1.000 caracteres. */
export const messageSafe = (s: string) => String(s || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, 1000);

/** Envia texto ao lead (só com a janela de 24 h aberta). Nunca envia template. */
export async function sendLeadText(leadId: string, text: string): Promise<{ ok: boolean; error?: string; windowClosed?: boolean }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, error: "Sem chave do DataCrazy." };
  const body = messageSafe(text);
  if (!body) return { ok: false, error: "Mensagem vazia." };
  const conv = await conversationOf(leadId, key);
  if (!conv) return { ok: false, error: "Não achei a conversa deste lead no WhatsApp." };
  if (!conv.open) return { ok: false, windowClosed: true, error: "A janela de 24 h do WhatsApp está fechada: o lead não respondeu nas últimas 24 h. Só dá para chamar com template (a cadência faz isso)." };
  await post(`conversations/${conv.convId}/messages`, { body }, key);
  // Atualiza a conversa que a ficha mostra, sem esperar o próximo ciclo.
  try { const fresh = listOf(await dcGet(`conversations/${conv.convId}/messages`, { take: "40", skip: "0" }, key, Date.now() + 40_000)); await cacheMessages(leadId, fresh); } catch { /* a ficha atualiza no próximo ciclo */ }
  return { ok: true };
}

/** Manda texto numa conversa já conhecida (a IA lê a conversa direto e não precisa procurá-la pelo lead). */
export async function sendConversationText(convId: string, leadId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, error: "Sem chave do DataCrazy." };
  const body = messageSafe(text);
  if (!body) return { ok: false, error: "Mensagem vazia." };
  await post(`conversations/${convId}/messages`, { body }, key);
  try { const fresh = listOf(await dcGet(`conversations/${convId}/messages`, { take: "40", skip: "0" }, key, Date.now() + 40_000)); await cacheMessages(leadId, fresh); } catch { /* a ficha atualiza no próximo ciclo */ }
  return { ok: true };
}

type Row = { id: number; lead_id: string; lead_name: string | null; at: string; status: string; remind30_at: string | null; remind5_at: string | null; calling_at: string | null; approx?: boolean; note?: string | null };
/** Última resposta do lead já examinada por lead (evita reler a mesma conversa a cada minuto). */
const lidoAte = new Map<string, string>();
const first = (n: string | null) => (n || "").trim().split(/\s+/)[0] || "";

/** Lembretes do Google Meet (30/11): pelo Evolution, que não tem a janela de 24 h do WhatsApp oficial. */
async function lembreteMeet(r: Row, min: number, now: number): Promise<"ok" | "nada" | "erro"> {
  const link = /https:\/\/meet\.google\.com\/[a-z0-9-]+/i.exec(String(r.note || ""))?.[0] || null;
  const hora = new Date(Date.parse(r.at) - 3 * 3600_000).toISOString().slice(11, 16).replace(/:00$/, "h").replace(":", "h");
  let campo: "remind30_at" | "calling_at" | null = null, texto = "";
  // 06/12 (Kaue): confirma 1 h antes (dá tempo de remarcar) e manda o link 10 min antes, para o lead e para o Kaue.
  if (!r.calling_at && min <= 10 && min > -15) {
    campo = "calling_at";
    texto = link ? `${first(r.lead_name)}, daqui a pouquinho começamos! Segue o link da reunião:\n${link}` : `${first(r.lead_name)}, daqui a pouquinho começamos, o link chega por aqui em instantes`;
  } else if (!r.remind30_at && min <= 60 && min > 15) {
    campo = "remind30_at";
    texto = `opa ${first(r.lead_name)}, tudo certo pra nossa conversa hoje às ${hora}? o link eu te mando aqui uns minutinhos antes`;
  }
  if (!campo) return "nada";
  const iso = new Date(now).toISOString();
  // Marca antes de enviar: se o envio falhar, não repete a cada minuto.
  await supabase.from("sdr_agenda").update({ [campo]: iso, ...(campo === "calling_at" ? { remind30_at: r.remind30_at || iso, remind5_at: iso } : {}), updated_at: iso }).eq("id", r.id);
  const { data: lead } = await supabase.from("crm_leads").select("phone_key, revenue").eq("id", r.lead_id).maybeSingle();
  const pk = (lead as any)?.phone_key as string | undefined;
  const { data: ult } = pk ? await supabase.from("sdr_wa_messages").select("phone, instance").eq("phone_key", pk).not("phone", "is", null).order("at", { ascending: false }).limit(1).maybeSingle() : { data: null as any };
  const { enviarTexto, sdrInstance } = await import("./sdrEvolution");
  const inst = sdrInstance();
  if (!inst || !pk) { await supabase.from("sdr_agenda").update({ remind_error: "sem telefone ou número do atendimento", updated_at: iso }).eq("id", r.id); return "erro"; }
  const out = await enviarTexto(inst, (ult as any)?.phone || `55${pk}`, texto);
  if (out.ok) await supabase.from("sdr_wa_messages").upsert({ id: out.id || `meet-${r.id}-${campo}`, instance: inst, phone_key: pk, phone: (ult as any)?.phone ?? null, lead_id: r.lead_id, from_me: true, source: "ia-lembrete", body: texto, at: iso }, { onConflict: "id" });
  else await supabase.from("sdr_agenda").update({ remind_error: String(out.error || "falha").slice(0, 200), updated_at: iso }).eq("id", r.id);
  if (campo === "calling_at") {
    try {
      const { codigoDe } = await import("./sdrAlerta");
      const { alertaNumero, alertaInstance } = await import("./sdrEvolution");
      const numero = alertaNumero(), ai = alertaInstance();
      if (numero && ai) await enviarTexto(ai, numero, `📹 *Em 10 minutos:* Google Meet com *${r.lead_name || "o lead"}* · *#${await codigoDe(r.lead_id, now)}*${(lead as any)?.revenue ? ` · fatura ${(lead as any).revenue}` : ""}\n${link ? `Link: ${link}` : "⚠️ Sem link na agenda: mande o link para ele agora."}\nDepois, responda com o código: *falei* + resumo, ou *não atendeu*.`);
    } catch { /* o lembrete do lead já foi */ }
  }
  return out.ok ? "ok" : "erro";
}

/** Roda a cada minuto: lembretes da agenda e leitura dos horários que os leads escolheram pelos botões. */
export async function runSdrAgenda(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, summary: "sem chave do DataCrazy" };
  let sent = 0, created = 0, errors = 0;
  // 1) Lembretes.
  const from = new Date(now - 20 * 60_000).toISOString(), to = new Date(now + 61 * 60_000).toISOString();
  const { data: rows } = await supabase.from("sdr_agenda").select("id, lead_id, lead_name, at, status, remind30_at, remind5_at, calling_at, approx, note").eq("status", "agendada").gte("at", from).lte("at", to);
  for (const r of (rows || []) as Row[]) {
    if (r.approx) continue; // horário só por período ("à tarde"): nenhum aviso automático até o Henrique confirmar a hora exata
    const at = Date.parse(r.at), min = (at - now) / 60_000;
    // Google Meet da cadência: 30 min antes pede a confirmação; na hora manda o link para o lead e para você (pelo WhatsApp do atendimento).
    if (/^Google Meet/.test(String(r.note || ""))) {
      const r2 = await lembreteMeet(r, min, now).catch(() => "erro");
      if (r2 === "ok") sent++; else if (r2 === "erro") errors++;
      continue;
    }
    const due: [keyof Row, string][] = [];
    if (!r.remind30_at && min <= 30 && min > 6) due.push(["remind30_at", `Oi ${first(r.lead_name)}, daqui a uns 30 minutos eu te ligo, combinado? Se precisar mudar o horário, é só me avisar por aqui.`]);
    if (!r.remind5_at && min <= 5 && min > -2) due.push(["remind5_at", `${first(r.lead_name)}, em 5 minutinhos eu te ligo! Pode deixar o celular por perto.`]);
    if (!r.calling_at && min <= 0 && min > -15) due.push(["calling_at", `Oi ${first(r.lead_name)}, já tô te ligando agora!`]);
    // Só manda o lembrete mais recente (se o worker ficou parado, não manda os três de uma vez).
    const pick = due.at(-1);
    if (!pick) continue;
    try {
      const out = await sendLeadText(r.lead_id, pick[1]);
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      for (const [k] of due) patch[k] = new Date().toISOString();
      if (!out.ok) { patch.remind_error = String(out.error || "falha").slice(0, 200); errors++; }
      else { patch.remind_error = null; sent++; }
      await supabase.from("sdr_agenda").update(patch).eq("id", r.id);
    } catch (e: any) { errors++; await supabase.from("sdr_agenda").update({ remind_error: String(e?.message || "falha").slice(0, 200), updated_at: new Date().toISOString() }).eq("id", r.id); }
  }
  // 1b) Lembrete para quem liga, 10 min antes (pelo WhatsApp do atendimento).
  try { const { lembrarLigacoes } = await import("./sdrAlerta"); sent += await lembrarLigacoes(now); } catch { errors++; }
  // 2) Horários escolhidos pelos botões: leads das últimas 24 h. Cria a ligação quando não há nenhuma; se o lead mudou de ideia
  //    DEPOIS da última edição da ligação (dele ou do Henrique), atualiza o horário e registra no histórico. Edição mais nova do Henrique vence.
  const cheg = await readCfg<{ items: { leadId: string; name: string; createdAt: string; convId: string | null; inCount?: number; lastIn?: { at: string; text: string } | null }[] }>(SDR_KEYS.chegando, { items: [] });
  const { data: recent } = await supabase.from("sdr_agenda").select("id, lead_id, at, status, updated_at, history").gte("created_at", new Date(now - 36 * 3600_000).toISOString()).order("id");
  const openBy = new Map<string, any>(), hadAny = new Set<string>();
  for (const r of (recent || []) as any[]) { hadAny.add(String(r.lead_id)); if (r.status === "agendada") openBy.set(String(r.lead_id), r); }
  let reads = 0;
  for (const it of cheg.items) {
    if (reads >= 4) break;
    // Só leads das últimas 24 h: a lista "chegando" deixou de ser renovada em 24/11, e item antigo não pode virar leitura no DataCrazy a cada minuto.
    if (!it.createdAt || Date.parse(it.createdAt) < now - 24 * 3600_000) continue;
    if (!it.convId || it.inCount === 0) continue; // sem resposta do lead não há horário a ler
    const open = openBy.get(it.leadId);
    if (!open && hadAny.has(it.leadId)) continue; // já teve ligação e o Henrique a fechou (feita, cancelada…): não recria sozinho
    if (open) {
      const novaResposta = it.lastIn ? Date.parse(it.lastIn.at) > Date.parse(open.updated_at) + 1000 : false;
      if (!novaResposta || lidoAte.get(it.leadId) === it.lastIn!.at) continue; // nada novo desde a última edição
      lidoAte.set(it.leadId, it.lastIn!.at);
    }
    reads++;
    try {
      const messages = listOf(await dcGet(`conversations/${it.convId}/messages`, { take: "15", skip: "0" }, key, now + 40_000));
      const reply = messages.find((m: any) => m?.received && !m?.isInternal && !m?.deleted && String(m?.body || "").trim().length <= 40 && parseSlot(String(m.body), Date.parse(m.createdAt)));
      if (!reply) continue;
      const slot = parseSlot(String(reply.body), Date.parse(reply.createdAt))!;
      if (slot.at < now - 30 * 60_000) continue; // horário que já passou: o Henrique decide
      const novo = new Date(slot.at).toISOString();
      if (open) {
        if (Math.abs(Date.parse(open.at) - slot.at) < 60_000) continue; // o mesmo horário
        await supabase.from("sdr_agenda").update({ at: novo, note: `Escolhido pelo lead: ${slot.label}`, approx: !!slot.approx, remind30_at: null, remind5_at: null, calling_at: null, remind_error: null, updated_at: new Date().toISOString(), source_msg_id: String(reply.id || ""),
          history: [...(Array.isArray(open.history) ? open.history : []), { at: new Date().toISOString(), by: "botão do lead", action: "remarcada", from: open.at, to: novo, note: `o lead respondeu "${String(reply.body).slice(0, 40)}"` }].slice(-30) }).eq("id", open.id);
        created++;
      } else {
        await supabase.from("sdr_agenda").insert({ lead_id: it.leadId, lead_name: it.name, at: novo, source: "lead_botao", note: `Escolhido pelo lead: ${slot.label}`, approx: !!slot.approx, created_by: "botão do lead", source_msg_id: String(reply.id || ""),
          history: [{ at: new Date().toISOString(), by: "botão do lead", action: "criada", to: novo, note: `o lead respondeu "${String(reply.body).slice(0, 40)}"` }] });
        hadAny.add(it.leadId); created++;
      }
    } catch { /* tenta de novo no próximo minuto */ }
  }
  if (sent || created) await bumpPulse("agenda");
  return { ok: true, summary: `${sent} lembretes enviados · ${created} ligações criadas pelos botões · ${errors} erros` };
}

export const agendaDay = (iso: string) => brDay(Date.parse(iso));
