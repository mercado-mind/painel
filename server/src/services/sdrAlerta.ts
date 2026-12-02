/**
 * Alerta de ligação para o Kaue (26/11): lead novo que fatura R$ 30 mil ou mais.
 * - Seg a sex, 08h15–17h: alerta na hora, pelo número do atendimento (Evolution), para ele ligar em até 3 minutos.
 * - Fora disso: fica pendente e sai numa lista só às 08h15 do próximo dia útil.
 * - Um alerta por lead (tabela sdr_alertas_ligacao). Abaixo de R$ 30 mil não tem alerta: segue com a IA e a comunidade.
 * Disparo: o aviso do DataCrazy (/comercial-webhook/sdr) quando o lead entra. Só lê o DataCrazy; nunca escreve no lead.
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { dcGet, leadRow, listOf, phoneKey } from "./comercialSync";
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

export type DadosAlerta = { codigo?: string; material?: string | null; nome: string; telefone: string | null; faturamento: string | null; vende: string | null; marketplace: string | null; anuncio: string | null; ads?: string | null; incompleto?: boolean };
/** Texto do alerta (curto: ele lê no celular e liga). */
export function textoAlerta(d: DadosAlerta, now: number): string {
  return [
    `📞 *Lead para ligar agora* · #${d.codigo || "----"}`,
    d.incompleto ? "⚠️ *Formulário incompleto*: ele começou e não terminou (sem faturamento). Já mandei a mensagem perguntando; se ele responder, a IA qualifica." : "",
    `*${d.nome}*${d.faturamento ? ` · fatura ${d.faturamento}` : ""}`,
    d.ads ? `Investe em ads: ${d.ads}` : "",
    d.vende ? `Vende: ${d.vende}` : "",
    d.marketplace ? `Onde: ${d.marketplace}` : "",
    d.anuncio ? `Veio do anúncio: ${d.anuncio}` : "",
    d.telefone ? `Ligar: ${d.telefone}` : "Telefone não veio no cadastro: ver no DataCrazy",
    d.material ? `📲 Veio do Instagram: pegou ${d.material}.` : "",
    d.material
      ? `Abertura: "Oi, ${d.nome.split(" ")[0]}! Aqui é o Kaue. Vi que você pegou ${d.material} no meu Instagram. Como você fatura acima de 30 mil, queria entender como está a publicidade da sua conta. Tem 5 minutinhos?"`
      : `Abertura: "Oi, ${d.nome.split(" ")[0]}! Aqui é o Kaue, da Mercado Mind. Vi que você pediu a análise da publicidade da sua conta. Tem 5 minutinhos?"`,
    `Se não atender: tente de novo às ${horaBr(now + 10 * 60_000)} e às ${horaBr(now + 30 * 60_000)}.`,
    "Depois, responda marcando esta mensagem (ou com o código): *falei* + um resumo da conversa, ou *não atendeu*. Sem resposta sua, a cadência segue sozinha.",
  ].filter(Boolean).join("\n");
}

async function lerLead(leadId: string, key: string): Promise<{ dados: DadosAlerta; revenue: string | null; ads: string | null; phoneKey: string | null; source: string | null } | null> {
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
    source: String(lead?.source ?? lead?.data?.source ?? "").trim() || null,
    dados: {
      nome: String(lead?.name || "Sem nome").slice(0, 80), telefone: telefoneLegivel(lead?.phone || lead?.rawPhone),
      faturamento: revenue, vende: campo(cs, /o que (voc[eê] )?vende|produto|nicho|categoria/i), marketplace: campo(cs, /marketplace|onde (voc[eê] )?vende|canal/i),
      anuncio: campo(cs, /an[uú]ncio/i) || campo(cs, /campanha/i),
      ads: campo(cs, /investe|ads|an[uú]ncios pagos/i),
    },
  };
}

/** Põe a tag "Quiz não concluído" (dispara o template mm_util_quiz_abandonado_v1 no DataCrazy), se ele ainda não tem. */
export async function marcarQuizIncompleto(leadId: string, now = Date.now()): Promise<string> {
  const TAG = "Quiz não concluído";
  const key = process.env.DATACRAZY_API_KEY?.trim();
  const { runSdrWrite, crmWriteEnabled, SDR_CRM_WRITES_KEY } = await import("./sdrCrmWrite");
  if (!key || !crmWriteEnabled()) return "quiz incompleto: gravação no DataCrazy desligada (template não saiu)";
  const vivo: any = await dcGet(`leads/${leadId}`, {}, key).catch(() => null);
  const tags = (vivo?.tags || vivo?.data?.tags || []).map((t: any) => String(t?.name ?? t));
  if (tags.some((t: string) => /n[aã]o contatar/i.test(t))) return "quiz incompleto: Não contatar";
  if (tags.includes(TAG)) return "quiz incompleto: já tinha a tag (template já saiu)";
  const writeId = `quiz-incompleto-${leadId}-${now}`;
  const log = await readCfg<any[]>(SDR_CRM_WRITES_KEY, []);
  await writeCfg(SDR_CRM_WRITES_KEY, [...log, { id: writeId, at: new Date(now).toISOString(), by: "robo-alerta", leadId, kind: "tags", status: "pedido", mode: "real", tags: [TAG] }].slice(-500));
  const r = await runSdrWrite({ kind: "tags", writeId, leadId, add: [TAG], remove: [], note: "", by: "robo-alerta" });
  return r.ok ? "quiz incompleto: template de retomada disparado" : `quiz incompleto: não marcou (${r.summary.slice(0, 80)})`;
}

/** Job "sdr-alerta": lead novo entrou. Alerta na hora (no horário) ou deixa pendente para as 08h15. */
export async function runAlertaLigacao(leadId: string, now = Date.now(), ultimaTentativa = false): Promise<{ ok: boolean; summary: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(leadId)) return { ok: false, summary: "lead inválido" };
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, summary: "sem chave do DataCrazy" };
  const { data: ja } = await supabase.from("sdr_alertas_ligacao").select("lead_id, created_at, codigo").eq("lead_id", leadId).maybeSingle();
  // Mesmo lead preenchendo o quiz de novo: até 3 dias é o mesmo aviso; depois disso vale como lead novo (alerta e trilha de novo).
  const reentrada = !!ja && now - Date.parse(String(ja.created_at)) > 3 * 86_400_000;
  if (ja && !reentrada) return { ok: true, summary: "alerta já registrado" };
  const lido = await lerLead(leadId, key);
  if (!lido) return { ok: false, summary: "lead não encontrado no DataCrazy" };
  // Faturamento ainda não gravado no lead (o aviso chegou antes do quiz): erro para a fila tentar de novo em 20 s, sem registrar nada.
  // Na última tentativa segue sem faturamento: o lead vai para Publicidade e para a ligação (a ligação faz a triagem).
  if (!lido.revenue && !ultimaTentativa) throw new Error("faturamento ainda não preenchido no lead");
  const fat = faturamentoDoQuiz(lido.revenue);
  const alerta = fat == null || fat >= FATURAMENTO_PUBLICIDADE; // R$ 30 mil (26/11); em branco ou ilegível também liga (27/11)
  // Grava também quem não tem alerta (alerta=false): o mesmo lead não é relido no DataCrazy a cada aviso.
  // Trilha primeiro: se o registro do alerta falhar, a nova tentativa ainda inscreve (e a trilha ignora quem já está nela).
  // Sem faturamento (começou o formulário e não terminou): não entra em trilha de publicidade às cegas. Recebe o template de
  // quiz incompleto (fluxo do DataCrazy disparado pela tag "Quiz não concluído") e a IA qualifica quando ele responder.
  // 02/12: pegou material no Instagram → roteiro próprio da trilha (entrega o material primeiro).
  const { materialDaOrigem, materialIg } = await import("./sdrMateriaisIg");
  let source = lido.source;
  if (!source) { const { data: m } = await supabase.from("crm_leads").select("source").eq("id", leadId).maybeSingle(); source = (m as any)?.source || null; }
  const chaveMaterial = materialDaOrigem(source);
  if (chaveMaterial) lido.dados.material = (await materialIg(chaveMaterial).catch(() => null))?.nome || chaveMaterial;
  const incompleto = !lido.revenue;
  lido.dados.incompleto = incompleto;
  const trilha = incompleto ? await marcarQuizIncompleto(leadId, now).catch((e) => `quiz incompleto: erro ${String(e?.message || e).slice(0, 80)}`) : await import("./sdrTrilhasRunner").then((m) => m.inscreverNaTrilha({ leadId, nome: lido.dados.nome, phoneKey: lido.phoneKey, faturamento: lido.revenue, ads: lido.ads, origem: chaveMaterial ? "instagram" : null, material: chaveMaterial }, now)).catch((e) => `trilha: erro ${String(e?.message || e).slice(0, 80)}`);
  const codigo = (ja as any)?.codigo || await codigoUnico(leadId, now); // mantém o código que você já recebeu deste lead
  lido.dados.codigo = codigo;
  const linha = { lead_id: leadId, lead_name: lido.dados.nome, revenue: lido.revenue, alerta, codigo, created_at: new Date(now).toISOString(), sent_at: null, error: null, msg_id: null };
  const { error } = reentrada ? await supabase.from("sdr_alertas_ligacao").update(linha).eq("lead_id", leadId) : await supabase.from("sdr_alertas_ligacao").insert(linha);
  if (error) { if ((error as any).code === "23505") return { ok: true, summary: "alerta já registrado" }; throw new Error(`não gravou o alerta: ${error.message}`); }
  if (!alerta) return { ok: true, summary: `sem alerta (faturamento: ${lido.revenue}) · ${trilha}` };
  if (!horarioDeLigar(now)) return { ok: true, summary: `${lido.dados.nome}: pendente para a lista das 08h15` };
  const numero = alertaNumero();
  if (!numero || !evoCfg() || !alertaInstance()) { await supabase.from("sdr_alertas_ligacao").update({ error: "alerta não configurado" }).eq("lead_id", leadId); return { ok: false, summary: "alerta não configurado (SDR_ALERTA_NUMERO/Evolution)" }; }
  const out = await enviarTexto(alertaInstance(), numero, textoAlerta(lido.dados, now));
  await supabase.from("sdr_alertas_ligacao").update(out.ok ? { sent_at: new Date(now).toISOString(), error: null, msg_id: out.id || null } : { error: String(out.error || "falha").slice(0, 160) }).eq("lead_id", leadId);
  return { ok: out.ok, summary: out.ok ? `${lido.dados.nome}: alerta enviado` : `${lido.dados.nome}: falhou (${out.error})` };
}

/**
 * Rede de segurança do alerta (27/11): lê os leads criados na última 1 h no DataCrazy e roda o alerta de cada um
 * (quem já tem alerta é pulado sem ler o DataCrazy de novo). Roda quando o aviso do fluxo chega sem um id válido e
 * a cada 15 min com as trilhas. Só pega lead NOVO; quem já era lead e refez o quiz depende do id no aviso do fluxo.
 */
export async function varrerLeadsNovos(now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const key = process.env.DATACRAZY_API_KEY?.trim();
  if (!key) return { ok: false, summary: "sem chave do DataCrazy" };
  const since = new Date(now - 3600_000).toISOString();
  const page = listOf(await dcGet("leads", { take: "50", skip: "0", "filter[createdAtGreaterOrEqual]": since }, key, now + 60_000));
  const ids = [...new Set(page.map((l: any) => String(l?.id || "")).filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  if (!ids.length) return { ok: true, summary: "varredura: nenhum lead novo na última 1 h" };
  const { data: ja } = await supabase.from("sdr_alertas_ligacao").select("lead_id, created_at").in("lead_id", ids);
  const feito = new Set(((ja || []) as any[]).filter((r) => now - Date.parse(String(r.created_at)) <= 3 * 86_400_000).map((r) => String(r.lead_id)));
  const resumo: string[] = [];
  for (const l of page as any[]) {
    const id = String(l?.id || "");
    if (!ids.includes(id) || feito.has(id)) continue;
    // Faturamento ainda em branco: espera a próxima varredura, até 20 min depois do cadastro; depois segue sem ele.
    const idade = now - Date.parse(String(l?.createdAt || l?.created_at || new Date(now).toISOString()));
    try { resumo.push((await runAlertaLigacao(id, now, idade > 20 * 60_000)).summary); }
    catch (e: any) { resumo.push(`${String(l?.name || id).slice(0, 30)}: ${String(e?.message || e).slice(0, 60)}`); }
  }
  return { ok: true, summary: `varredura: ${resumo.length ? resumo.join(" · ") : "todos já com alerta"}` };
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
/** Código do lead sem repetir o de outro alerta dos últimos 7 dias (se colidir, soma 1 até achar livre). */
export async function codigoUnico(leadId: string, now = Date.now()): Promise<string> {
  const { data } = await supabase.from("sdr_alertas_ligacao").select("lead_id, codigo").gte("created_at", new Date(now - 7 * 86_400_000).toISOString()).neq("lead_id", leadId).limit(500);
  const usados = new Set((data || []).map((x: any) => String(x.codigo || "")));
  let n = Number(codigoDoLead(leadId));
  for (let i = 0; i < 9000 && usados.has(String(n)); i++) n = n >= 9999 ? 1000 : n + 1;
  return String(n);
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
  // Código só vale seguido de palavra-chave ("4821 falei ...", "4821 não atendeu"): "1500 por mês" não é comando.
  const mc = /^#?(\d{4})[\s,.:;-]+(?=(1|2|falei|atendeu|atendi|conversei|n[aã]o atendeu|nao atendeu|n atendeu)\b)/i.exec(t);
  if (mc) { codigo = mc[1]; t = t.slice(mc[0].length); }
  // A ação é a palavra logo no começo (depois do código); o resto é o resumo, mesmo que fale "ocupado" ou "desligou".
  const kw = /^(1|2|falei|atendeu|atendi|conversei|n[aã]o atendeu|nao atendeu|n atendeu)\b[\s,.:;-]*/i.exec(t);
  let acao: ComandoAlerta["acao"] | null = kw ? (/^(2|n[aã]o atendeu|nao atendeu|n atendeu)/i.test(kw[1]) ? "naoatendeu" : "falei") : null;
  if (!kw && citouAlerta) acao = NAO_ATENDEU.test(t.slice(0, 30)) ? "naoatendeu" : "falei"; // marcou o alerta e escreveu livre
  if (!acao) return null;
  if (!codigo && !citouAlerta && (!kw || /^(1|2)$/.test(kw[1]))) {
    // Sem código e sem marcar o alerta: só "falei <nome>" / "não atendeu <nome>" (o nome é conferido nos alertas). "1" ou "2" soltos não.
    if (!kw) return null;
  }
  let resto = kw ? t.slice(kw[0].length).replace(/^(com\s+(o|a)\s+)/i, "").trim() : t;
  let nome: string | null = null;
  if (!codigo && !citouAlerta) {
    const mn = /^([\p{L}'-]{2,})(?:[\s,.:;-]+|$)/u.exec(resto);
    if (!mn) return null;
    nome = mn[1]; resto = resto.slice(mn[0].length).trim();
  }
  return { acao, codigo, nome, resumo: acao === "falei" && resto.length >= 3 ? resto.slice(0, 500) : (acao === "naoatendeu" && resto.length >= 3 ? resto.slice(0, 300) : null) };
}
/** Lead dos alertas recentes (7 dias) cujo nome tem essa palavra inteira. Mais de um = ambíguo (null). */
export async function leadPeloNome(nome: string, now = Date.now()): Promise<{ lead_id: string } | null> {
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const { data } = await supabase.from("sdr_alertas_ligacao").select("lead_id, lead_name").eq("alerta", true).gte("created_at", new Date(now - 7 * 86_400_000).toISOString()).limit(100);
  const achados = (data || []).filter((x: any) => norm(x.lead_name || "").split(/\s+/).includes(norm(nome)));
  return achados.length === 1 ? { lead_id: (achados[0] as any).lead_id } : null;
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
    : c.nome ? (() => { const ms = cands.filter((x) => norm(x.lead_name || "").split(/\s+/).includes(norm(c.nome!))); return ms.length === 1 ? ms[0] : undefined; })()
    : undefined;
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
  await supabase.from("sdr_lead_notas").insert({ lead_id: alvo.lead_id, body: `Ligação (Kaue): não atendeu.${c.resumo ? ` ${c.resumo}` : ""}`, author: "Kaue pelo WhatsApp" });
  const { data: tr } = await supabase.from("sdr_trilhas").select("proximo_cod, proximo_em, saiu_em").eq("lead_id", alvo.lead_id).maybeSingle();
  const quando = tr?.proximo_em ? new Date(tr.proximo_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : null;
  await responder(tr && !tr.saiu_em && tr.proximo_cod ? `👍 *#${cod} ${nome}*: não atendeu. A cadência segue: a próxima mensagem (${tr.proximo_cod}) sai em ${quando}.` : `👍 *#${cod} ${nome}*: não atendeu.${tr ? "" : " Ele não está em nenhuma trilha."}`);
  return { ok: true, summary: `${nome}: não atendeu` };
}

/* ---------- Ligação marcada pela IA: aviso e lembrete para quem liga (27/11) ---------- */
const brData = (t: number) => new Date(t).toLocaleString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** Registra o aviso na tabela de alertas (assim o código, o nome e "marcar a mensagem" funcionam na resposta). */
export const AVISO_SEM_QUIZ = "2000-01-01T00:00:00.000Z";
async function registrarAviso(lead: { id: string; name: string | null }, revenue: string | null, msgId: string | null, now: number) {
  const { data: atual } = await supabase.from("sdr_alertas_ligacao").select("codigo").eq("lead_id", lead.id).maybeSingle();
  const codigo = (atual as any)?.codigo || await codigoUnico(lead.id, now);
  const linha = { lead_id: lead.id, lead_name: lead.name, alerta: true, codigo, sent_at: new Date(now).toISOString(), msg_id: msgId, error: null };
  const { data: ja } = await supabase.from("sdr_alertas_ligacao").select("lead_id").eq("lead_id", lead.id).maybeSingle();
  if (ja) await supabase.from("sdr_alertas_ligacao").update(linha).eq("lead_id", lead.id);
  // Sem alerta do quiz antes (lead antigo que conversou com a IA): created_at fica numa data "sem quiz" (AVISO_SEM_QUIZ),
  // para que o quiz preenchido depois ainda gere alerta e trilha (antes este registro travava os dois por 3 dias).
  else await supabase.from("sdr_alertas_ligacao").insert({ ...linha, revenue, created_at: AVISO_SEM_QUIZ });
  return codigo;
}
/** Código já usado nos alertas deste lead (ou um novo, sem repetir). */
export async function codigoDe(leadId: string, now: number): Promise<string> {
  const { data } = await supabase.from("sdr_alertas_ligacao").select("codigo").eq("lead_id", leadId).maybeSingle();
  return (data as any)?.codigo || await codigoUnico(leadId, now);
}
const AVISO_MARCADA_KEY = "sdr_aviso_ligacao_marcada";
/** A IA combinou uma ligação: avisa na hora quem liga, com código, faturamento e telefone. */
export async function avisarLigacaoMarcada(lead: { id: string; name: string | null; revenue?: string | null; phone?: string | null }, at: number, now = Date.now(), tipo: "ligacao" | "meet" | "meet-link" | "meet-agenda" = "ligacao", extra: { link?: string | null; email?: string | null } = {}): Promise<boolean> {
  const numero = alertaNumero(), inst = alertaInstance();
  if (!numero || !inst) return false;
  // A IA reconfirmando a mesma ligação não gera um segundo aviso.
  const feitos = await readCfg<Record<string, string>>(AVISO_MARCADA_KEY, {});
  const k = `${lead.id}@${new Date(at).toISOString()}`;
  if (feitos[k]) return true;
  const codigo = await codigoDe(lead.id, now);
  const tel = telefoneLegivel(lead.phone);
  const texto = [
    tipo === "ligacao" ? `📅 *Ligação marcada pela IA* · *#${codigo}*` : `📹 *Google Meet marcado pela IA* · *#${codigo}*`,
    `*${lead.name || "Lead"}*${lead.revenue ? ` · fatura ${lead.revenue}` : ""}`,
    `Quando: *${brData(at)}*${tel ? ` · ${tel}` : ""}`,
    tipo === "meet" ? "⚠️ Mande o link do Meet para ele pelo WhatsApp antes do horário (sem link fixo configurado na aba IA)." : tipo === "meet-link" ? "O link fixo do Meet já foi enviado para ele." : "",
    tipo === "meet-agenda" ? `Já está na sua agenda com o Meet${extra.email ? `; convite enviado para ${extra.email}` : " (ele não passou e-mail)"}.${extra.link ? `\nLink: ${extra.link}` : ""}\n30 min antes eu peço a confirmação para ele e, na hora, mando o link para vocês dois.` : "",
    "Te lembro 10 min antes. Depois, responda com o código: *falei* + resumo, ou *não atendeu*.",
  ].filter(Boolean).join("\n");
  const out = await enviarTexto(inst, numero, texto).catch(() => ({ ok: false } as any));
  if (out.ok) {
    await registrarAviso(lead, lead.revenue ?? null, out.id || null, now);
    const limite = now - 30 * 86_400_000;
    for (const [kk, v] of Object.entries(feitos)) if (Date.parse(v) < limite) delete feitos[kk];
    feitos[k] = new Date(now).toISOString();
    await writeCfg(AVISO_MARCADA_KEY, feitos).catch(() => undefined);
  }
  return !!out.ok;
}
const AVISO_PEDIDO_KEY = "sdr_aviso_pedido_lead";
/** O lead clicou num botão pedindo ligação ou análise: avisa quem liga na hora (uma vez a cada 6 h por lead e tipo). */
export async function avisarPedidoDoLead(lead: { id: string; name: string | null; revenue?: string | null; phone?: string | null }, tipo: "ligar" | "analise" | "pesquisa" | "produto", clicou: string, now = Date.now(), produtoNome = "a pesquisa de mercado"): Promise<boolean> {
  const numero = alertaNumero(), inst = alertaInstance();
  if (!numero || !inst) return false;
  const feitos = await readCfg<Record<string, string>>(AVISO_PEDIDO_KEY, {});
  const k = `${lead.id}:${tipo}:${tipo === "produto" ? produtoNome : ""}`;
  if (feitos[k] && now - Date.parse(feitos[k]) < 6 * 3600_000) return true;
  const codigo = await codigoDe(lead.id, now);
  const tel = telefoneLegivel(lead.phone);
  const titulo = tipo === "ligar" ? "pediu para ligar agora" : tipo === "pesquisa" || tipo === "produto" ? `quer comprar ${tipo === "pesquisa" ? "a pesquisa de mercado" : produtoNome}` : "quer a análise gratuita";
  const texto = [
    `🔥 *${lead.name || "Lead"} ${titulo}* · *#${codigo}*`,
    tipo === "pesquisa" || tipo === "produto" ? `Disse: "${clicou.slice(0, 80)}"${lead.revenue ? ` · fatura ${lead.revenue}` : ""}` : `Clicou em "${clicou.slice(0, 40)}"${lead.revenue ? ` · fatura ${lead.revenue}` : ""}`,
    tel ? `Ligar: ${tel}` : "Telefone: ver no DataCrazy",
    tipo === "ligar" ? "A IA respondeu que você liga nos próximos minutos." : tipo === "pesquisa" || tipo === "produto" ? "A IA disse que você fecha com ele e manda o pagamento." : "A IA está propondo dois horários para ele.",
    "Depois, responda com o código: *falei* + resumo, ou *não atendeu*.",
  ].join("\n");
  const out = await enviarTexto(inst, numero, texto).catch(() => ({ ok: false } as any));
  if (out.ok) {
    await registrarAviso(lead, lead.revenue ?? null, out.id || null, now);
    for (const [kk, v] of Object.entries(feitos)) if (now - Date.parse(v) > 7 * 86_400_000) delete feitos[kk];
    feitos[k] = new Date(now).toISOString();
    await writeCfg(AVISO_PEDIDO_KEY, feitos).catch(() => undefined);
  }
  return !!out.ok;
}
/** 10 min antes de cada ligação da agenda: lembrete para quem liga. Uma vez por ligação. */
const LEMBRETE_KEY = "sdr_agenda_lembrete_kaue";
export async function lembrarLigacoes(now = Date.now()): Promise<number> {
  const numero = alertaNumero(), inst = alertaInstance();
  if (!numero || !inst) return 0;
  const { data } = await supabase.from("sdr_agenda").select("id, lead_id, lead_name, at, approx, note").eq("status", "agendada").gte("at", new Date(now).toISOString()).lte("at", new Date(now + 11 * 60_000).toISOString());
  if (!data?.length) return 0;
  const feitos = await readCfg<Record<string, string>>(LEMBRETE_KEY, {});
  let n = 0;
  for (const r of data as any[]) {
    const k = `${r.id}@${r.at}`;
    if (feitos[k] || r.approx) continue;
    const { data: l } = await supabase.from("crm_leads").select("phone, revenue").eq("id", r.lead_id).maybeSingle();
    const tel = telefoneLegivel((l as any)?.phone);
    const out = await enviarTexto(inst, numero, `⏰ *Em 10 min:* ${/google meet/i.test(String(r.note || "")) ? "Google Meet com" : "ligar para"} *${r.lead_name || "o lead"}* · *#${await codigoDe(r.lead_id, now)}*${tel ? ` · ${tel}` : ""}${(l as any)?.revenue ? ` · fatura ${(l as any).revenue}` : ""}.`).catch(() => ({ ok: false } as any));
    if (out.ok) { feitos[k] = new Date(now).toISOString(); n++; await registrarAviso({ id: r.lead_id, name: r.lead_name }, (l as any)?.revenue ?? null, out.id || null, now); }
  }
  const limpo = Object.fromEntries(Object.entries(feitos).filter(([, v]) => now - Date.parse(v) < 7 * 86_400_000));
  await writeCfg(LEMBRETE_KEY, limpo);
  return n;
}
