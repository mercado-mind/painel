/**
 * Alerta de ligação para o Kaue (26/11): lead novo que fatura R$ 30 mil ou mais.
 * - Seg a sex, 08h15–17h: alerta na hora, pelo número do atendimento (Evolution), para ele ligar em até 3 minutos.
 * - Fora disso: fica pendente e sai numa lista só às 08h15 do próximo dia útil.
 * - Um alerta por lead (tabela sdr_alertas_ligacao). Abaixo de R$ 30 mil não tem alerta: segue com a IA e a comunidade.
 * Disparo: o aviso do DataCrazy (/comercial-webhook/sdr) quando o lead entra. Só lê o DataCrazy; nunca escreve no lead.
 */
import { supabase } from "../config/supabase";
import { dcGet, leadRow, phoneKey } from "./comercialSync";
import { FATURAMENTO_PUBLICIDADE, faturamentoDoQuiz } from "./sdrIa";
import { enviarTexto, alertaInstance, alertaNumero, evoCfg } from "./sdrEvolution";

const BR = 3 * 3600_000;
const br = (t: number) => { const d = new Date(t - BR); return { dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), hhmm: d.toISOString().slice(11, 16) }; };
/** Horário de ligação do Kaue: seg a sex, 08h15 até 17h (decisão de 26/11). */
export function horarioDeLigar(now = Date.now()): boolean {
  const p = br(now);
  return p.dow >= 1 && p.dow <= 5 && p.min >= 8 * 60 + 15 && p.min < 17 * 60;
}
export const horaBr = (t: number) => br(t).hhmm;

type CampoLead = { label: string; value: string };
const valor = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? "")).filter(Boolean).join(", ") : String(v ?? "")).replace(/_/g, " ").trim();
/** Campos que o lead preencheu (formato "complete" do DataCrazy ou o espelho do CRM). */
export function camposDoLead(lead: any): CampoLead[] {
  const arr = Array.isArray(lead?.additionalFields) ? lead.additionalFields : [];
  return arr.map((f: any) => ({ label: String(f?.additionalField?.name || f?.label || "").trim(), value: valor(f?.value) })).filter((f: CampoLead) => f.label && f.value);
}
const campo = (cs: CampoLead[], re: RegExp) => cs.find((c) => re.test(c.label))?.value || null;

/** Telefone legível para tocar e ligar: +55 19 99999-9999. */
export function telefoneLegivel(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (!d.startsWith("55")) d = `55${d}`;
  const ddd = d.slice(2, 4), n = d.slice(4);
  return n.length >= 8 ? `+55 ${ddd} ${n.slice(0, n.length - 4)}-${n.slice(-4)}` : `+${d}`;
}

export type DadosAlerta = { codigo?: string; nome: string; telefone: string | null; faturamento: string | null; vende: string | null; marketplace: string | null; anuncio: string | null };
/** Texto do alerta (curto: ele lê no celular e liga). */
export function textoAlerta(d: DadosAlerta, now: number): string {
  return [
    `📞 *Lead para ligar agora* · #${d.codigo || "----"}`,
    `*${d.nome}*${d.faturamento ? ` · fatura ${d.faturamento}` : ""}`,
    d.vende ? `Vende: ${d.vende}` : "",
    d.marketplace ? `Onde: ${d.marketplace}` : "",
    d.anuncio ? `Veio do anúncio: ${d.anuncio}` : "",
    d.telefone ? `Ligar: ${d.telefone}` : "Telefone não veio no cadastro: ver no DataCrazy",
    `Se não atender: tente de novo às ${horaBr(now + 10 * 60_000)} e às ${horaBr(now + 30 * 60_000)}.`,
    "Depois, responda marcando esta mensagem (ou com o código): *falei* + um resumo da conversa, ou *não atendeu*. Sem resposta sua, a cadência segue sozinha.",
  ].filter(Boolean).join("\n");
}

async function lerLead(leadId: string, key: string): Promise<{ dados: DadosAlerta; revenue: string | null; ads: string | null; phoneKey: string | null } | null> {
  const deadline = Date.now() + 40_000;
  const lead = await dcGet(`leads/${leadId}`, {}, key, deadline);
  if (!lead) return null;
  let cs: CampoLead[] = [];
  try {
    const full = await dcGet(`leads/${leadId}`, { "complete[additionalFields]": "true" }, key, deadline);
    cs = camposDoLead(full);
    // Lead novo entra no espelho na hora (o sync é às 06:30): assim a IA pelo Evolution já o reconhece quando ele responder.
    const row = leadRow(full?.data ?? full);
    if (row) await supabase.from("crm_leads").upsert(row, { onConflict: "id" });
  } catch { /* segue com o espelho */ }
  if (!cs.length) {
    const { data: m } = await supabase.from("crm_leads").select("commercial").eq("id", leadId).maybeSingle();
    cs = (Array.isArray(m?.commercial) ? m!.commercial : []).map((f: any) => ({ label: String(f?.label || ""), value: valor(f?.value) })).filter((f: CampoLead) => f.label && f.value);
  }
  const revenue = campo(cs, /faturamento/i);
  return {
    revenue, ads: campo(cs, /investe|ads|an[uú]ncios pagos/i), phoneKey: phoneKey(lead?.phone || lead?.rawPhone) || null,
    dados: {
      nome: String(lead?.name || "Sem nome").slice(0, 80), telefone: telefoneLegivel(lead?.phone || lead?.rawPhone),
      faturamento: revenue, vende: campo(cs, /o que (voc[eê] )?vende|produto|nicho|categoria/i), marketplace: campo(cs, /marketplace|onde (voc[eê] )?vende|canal/i),
      anuncio: campo(cs, /an[uú]ncio/i) || campo(cs, /campanha/i),
    },
  };
}

/** Job "sdr-alerta": lead novo entrou. Alerta na hora (no horário) ou deixa pendente para as 08h15. */
export async function runAlertaLigacao(leadId: string, now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(leadId)) return { ok: false, summary: "lead inválido" };
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, summary: "sem chave do DataCrazy" };
  const { data: ja } = await supabase.from("sdr_alertas_ligacao").select("lead_id").eq("lead_id", leadId).maybeSingle();
  if (ja) return { ok: true, summary: "alerta já registrado" };
  const lido = await lerLead(leadId, key);
  if (!lido) return { ok: false, summary: "lead não encontrado no DataCrazy" };
  // Faturamento ainda não gravado no lead (o aviso chegou antes do quiz): erro para a fila tentar de novo em 20 s, sem registrar nada.
  if (!lido.revenue) throw new Error("faturamento ainda não preenchido no lead");
  const fat = faturamentoDoQuiz(lido.revenue);
  const alerta = fat != null && fat >= FATURAMENTO_PUBLICIDADE; // R$ 30 mil, decisão do Kaue (26/11)
  // Grava também quem não tem alerta (alerta=false): o mesmo lead não é relido no DataCrazy a cada aviso.
  const codigo = codigoDoLead(leadId);
  lido.dados.codigo = codigo;
  const { error } = await supabase.from("sdr_alertas_ligacao").insert({ lead_id: leadId, lead_name: lido.dados.nome, revenue: lido.revenue, alerta, codigo, created_at: new Date(now).toISOString() });
  if (error) { if ((error as any).code === "23505") return { ok: true, summary: "alerta já registrado" }; throw new Error(`não gravou o alerta: ${error.message}`); }
  // Cadência por trilha (27/11): todo lead novo entra na trilha do faturamento (Publicidade, Comunidade ou Curso).
  const trilha = await import("./sdrTrilhasRunner").then((m) => m.inscreverNaTrilha({ leadId, nome: lido.dados.nome, phoneKey: lido.phoneKey, faturamento: lido.revenue, ads: lido.ads }, now)).catch((e) => `trilha: erro ${String(e?.message || e).slice(0, 80)}`);
  if (!alerta) return { ok: true, summary: `sem alerta (faturamento: ${lido.revenue}) · ${trilha}` };
  if (!horarioDeLigar(now)) return { ok: true, summary: `${lido.dados.nome}: pendente para a lista das 08h15` };
  const numero = alertaNumero();
  if (!numero || !evoCfg() || !alertaInstance()) { await supabase.from("sdr_alertas_ligacao").update({ error: "alerta não configurado" }).eq("lead_id", leadId); return { ok: false, summary: "alerta não configurado (SDR_ALERTA_NUMERO/Evolution)" }; }
  const out = await enviarTexto(alertaInstance(), numero, textoAlerta(lido.dados, now));
  await supabase.from("sdr_alertas_ligacao").update(out.ok ? { sent_at: new Date(now).toISOString(), error: null, msg_id: out.id || null } : { error: String(out.error || "falha").slice(0, 160) }).eq("lead_id", leadId);
  return { ok: out.ok, summary: out.ok ? `${lido.dados.nome}: alerta enviado` : `${lido.dados.nome}: falhou (${out.error})` };
}

/** 08h15, seg a sex: uma mensagem com todos os pendentes (chegaram fora do horário), do mais antigo ao mais novo. */
export async function enviarListaPendentes(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const { data } = await supabase.from("sdr_alertas_ligacao").select("lead_id, lead_name, revenue, created_at, codigo").eq("alerta", true).is("sent_at", null).gte("created_at", new Date(now - 4 * 86_400_000).toISOString()).order("created_at", { ascending: true }).limit(20);
  const pend = (data || []) as { lead_id: string; lead_name: string | null; revenue: string | null; created_at: string; codigo: string | null }[];
  if (!pend.length) return { ok: true, summary: "nenhum lead pendente" };
  const numero = alertaNumero();
  if (!numero || !evoCfg() || !alertaInstance()) return { ok: false, summary: "alerta não configurado (SDR_ALERTA_NUMERO/Evolution)" };
  const key = process.env.DATACRAZY_API_KEY?.trim();
  const linhas: string[] = [];
  for (const p of pend) {
    let tel: string | null = null;
    if (key) { try { tel = telefoneLegivel((await dcGet(`leads/${p.lead_id}`, {}, key, Date.now() + 30_000))?.phone); } catch { /* sem telefone */ } }
    linhas.push(`• *#${p.codigo || codigoDoLead(p.lead_id)}* · *${p.lead_name || "Sem nome"}*${p.revenue ? ` · ${p.revenue}` : ""}${tel ? ` · ${tel}` : ""}`);
  }
  const texto = [`☀️ *Ligações de hoje* (${pend.length} lead${pend.length > 1 ? "s" : ""} que chegaram fora do horário)`, ...linhas, "Na ordem de chegada.", "Depois de cada ligação, responda com o código: *4821 falei* + resumo, ou *4821 não atendeu*."].join("\n");
  const out = await enviarTexto(alertaInstance(), numero, texto);
  if (out.ok) await supabase.from("sdr_alertas_ligacao").update({ sent_at: new Date(now).toISOString(), error: null }).in("lead_id", pend.map((p) => p.lead_id));
  return { ok: out.ok, summary: out.ok ? `lista com ${pend.length} lead(s) enviada` : `lista falhou (${out.error})` };
}


/* ---------- Resposta ao alerta pelo WhatsApp (27/11) ---------- */
/** Código de 4 dígitos do lead (estável: o mesmo lead tem sempre o mesmo código). */
export function codigoDoLead(leadId: string): string {
  let h = 0;
  for (const ch of String(leadId)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return String(1000 + (h % 9000));
}
export type ComandoAlerta = { acao: "falei" | "naoatendeu"; codigo: string | null; nome: string | null; resumo: string | null };
const NAO_ATENDEU = /\b(n[aã]o atend\w*|nao atend\w*|caixa postal|n[aã]o consegui|sem resposta|ocupado|desligou)\b/i;
/**
 * Lê sua resposta ao alerta. Vale: marcar a mensagem do alerta e escrever (quoted), começar com o código ("4821 falei, quer proposta"),
 * ou começar com falei/1, não atendeu/2 (+ nome). Sem nenhum desses sinais não é comando (segue como conversa de teste com a IA).
 */
export function comandoDoAlerta(body: string, citouAlerta = false): ComandoAlerta | null {
  let t = String(body || "").trim().replace(/\s+/g, " ");
  if (!t || t.length > 600) return null;
  let codigo: string | null = null;
  const mc = /^#?(\d{4})\b[\s,.:;-]*/.exec(t);
  if (mc) { codigo = mc[1]; t = t.slice(mc[0].length); }
  const inicio = /^(1|2|falei|atendeu|atendi|n[aã]o atendeu|nao atendeu)\b/i.exec(t);
  if (!codigo && !citouAlerta && !inicio) return null;
  const acao: ComandoAlerta["acao"] = /^2\b/.test(t) || NAO_ATENDEU.test(t) ? "naoatendeu" : "falei";
  let resto = t.replace(/^(1|2)\b[\s,.:;-]*/, "").replace(/^(falei|atendeu|atendi)(\s+com\s+(o|a)\b)?[\s,.:;-]*/i, "").replace(/^(n[aã]o atendeu|nao atendeu)[\s,.:;-]*/i, "").trim();
  // Sem código nem mensagem citada: a primeira palavra depois do comando pode ser o nome ("falei com o Luiz, quer proposta").
  let nome: string | null = null;
  if (!codigo && !citouAlerta && resto) { const mn = /^([\p{L}'-]{2,})(?:[\s,.:;-]+|$)/u.exec(resto); if (mn) { nome = mn[1]; resto = resto.slice(mn[0].length).trim(); } }
  return { acao, codigo, nome, resumo: acao === "falei" && resto.length >= 3 ? resto.slice(0, 500) : null };
}
const finais8 = (s: string) => String(s || "").replace(/\D/g, "").replace(/^55/, "").slice(-8);
/** A mensagem veio do seu número (o que recebe os alertas)? */
export const doNumeroDoAlerta = (m: { from_me: boolean; phone_key: string }) => { const n = alertaNumero(); return !m.from_me && !!n && finais8(m.phone_key) === finais8(n); };
/** Ids das mensagens de alerta das últimas 48 h (para reconhecer quando você responde marcando uma delas). */
export async function idsDeAlertas(now = Date.now()): Promise<Set<string>> {
  const { data } = await supabase.from("sdr_alertas_ligacao").select("msg_id").not("msg_id", "is", null).gte("sent_at", new Date(now - 48 * 3600_000).toISOString()).limit(200);
  return new Set((data || []).map((x: any) => String(x.msg_id)));
}

/** Aplica sua resposta ao alerta: grava o resumo na ficha, tira da cadência (falei) ou mantém (não atendeu) e confirma no WhatsApp. */
export async function responderAlerta(body: string, quoted: string | null, now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const citou = !!quoted && (await idsDeAlertas(now)).has(quoted);
  const c = comandoDoAlerta(body, citou);
  if (!c) return { ok: true, summary: "não é comando" };
  const { data } = await supabase.from("sdr_alertas_ligacao").select("lead_id, lead_name, sent_at, codigo, msg_id").eq("alerta", true).gte("created_at", new Date(now - 7 * 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(100);
  const cands = (data || []) as { lead_id: string; lead_name: string | null; codigo: string | null; msg_id: string | null; sent_at: string | null }[];
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const alvo = citou ? cands.find((x) => x.msg_id === quoted)
    : c.codigo ? cands.find((x) => (x.codigo || codigoDoLead(x.lead_id)) === c.codigo)
    : c.nome ? cands.find((x) => norm(x.lead_name || "").split(/\s+/).some((p) => p === norm(c.nome!)) || norm(x.lead_name || "").includes(norm(c.nome!)))
    : cands.find((x) => x.sent_at && now - Date.parse(x.sent_at) < 24 * 3600_000);
  const numero = alertaNumero(), inst = alertaInstance();
  const responder = async (t: string) => { if (numero && inst) await enviarTexto(inst, numero, t).catch(() => undefined); };
  if (!alvo) {
    await responder(c.codigo ? `Não achei o código #${c.codigo} nos alertas dos últimos 7 dias. Confira o número no alerta.` : "Não achei de qual lead é. Responda marcando a mensagem do alerta ou começando pelo código de 4 dígitos (ex.: *4821 falei, quer proposta*).");
    return { ok: true, summary: "resposta sem alerta correspondente" };
  }
  const nome = alvo.lead_name || "o lead", cod = alvo.codigo || codigoDoLead(alvo.lead_id);
  const { tirarDaTrilha } = await import("./sdrTrilhasRunner");
  if (c.acao === "falei") {
    if (c.resumo) await supabase.from("sdr_lead_notas").insert({ lead_id: alvo.lead_id, body: `Ligação (Kaue): ${c.resumo}`, author: "Kaue pelo WhatsApp" });
    const saiu = await tirarDaTrilha(alvo.lead_id, "falou por telefone com o Kaue", now);
    await responder(`✅ *#${cod} ${nome}*: anotado que vocês se falaram.${c.resumo ? " O resumo foi para a ficha e a IA já sabe." : " Se quiser, mande um resumo começando com o código."}${saiu ? " Ele saiu da cadência." : ""}`);
    return { ok: true, summary: `${nome}: falou por telefone${c.resumo ? " (com resumo)" : ""}` };
  }
  await supabase.from("sdr_lead_notas").insert({ lead_id: alvo.lead_id, body: "Ligação (Kaue): não atendeu.", author: "Kaue pelo WhatsApp" });
  const { data: tr } = await supabase.from("sdr_trilhas").select("proximo_cod, proximo_em, saiu_em").eq("lead_id", alvo.lead_id).maybeSingle();
  const quando = tr?.proximo_em ? new Date(tr.proximo_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : null;
  await responder(tr && !tr.saiu_em && tr.proximo_cod ? `👍 *#${cod} ${nome}*: não atendeu. A cadência segue: a próxima mensagem (${tr.proximo_cod}) sai em ${quando}.` : `👍 *#${cod} ${nome}*: não atendeu.${tr ? "" : " Ele não está em nenhuma trilha."}`);
  return { ok: true, summary: `${nome}: não atendeu` };
}
