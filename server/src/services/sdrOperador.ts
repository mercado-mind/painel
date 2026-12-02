/**
 * Modo operador (30/11): o número que recebe os alertas (Kaue) também é telefone de teste. Quando a última coisa que ele
 * recebeu foi um ALERTA de lead (e não um template/resposta da IA de um teste dele como lead), o que ele escreve é conversa
 * de dono com o sistema: perguntar sobre o lead, contar o resultado da ligação. Não é lead: a IA não qualifica nem oferece horário.
 */
import { supabase } from "../config/supabase";
import { readCfg } from "./comercialData";
import { PRICES, sdrApiKey } from "./sdrRobot";
import { alertaInstance, alertaNumero, enviarTexto, evoCfg } from "./sdrEvolution";
import { extrairJson, cleanIaCfg, SDR_IA_CFG_KEY, IA_CFG_PADRAO, type IaCfg } from "./sdrIa";

const finais8 = (s: string | null | undefined) => String(s || "").replace(/\D/g, "").slice(-8);

type AlertaRow = { lead_id: string; lead_name: string | null; revenue: string | null; codigo: string | null; sent_at: string | null; created_at: string };
async function alertasRecentes(now: number): Promise<AlertaRow[]> {
  const numero = alertaNumero();
  const { data } = await supabase.from("sdr_alertas_ligacao").select("lead_id, lead_name, revenue, codigo, sent_at, created_at").eq("alerta", true).not("sent_at", "is", null).gte("sent_at", new Date(now - 2 * 86_400_000).toISOString()).order("sent_at", { ascending: false }).limit(8);
  const rows = (data || []) as AlertaRow[];
  if (!rows.length || !numero) return rows;
  // Alerta do próprio teste dele (lead com o telefone dele) não conta.
  const { data: ls } = await supabase.from("crm_leads").select("id, phone_key").in("id", rows.map((r) => r.lead_id));
  const dele = new Set(((ls || []) as any[]).filter((l) => finais8(l.phone_key) === finais8(numero)).map((l) => String(l.id)));
  return rows.filter((r) => !dele.has(r.lead_id));
}

/** O número do dono está em modo consultivo (padrão)? Aí nada do que ele escreve vai para a IA de leads. Muda na aba IA do painel. */
export async function modoOperador(): Promise<boolean> {
  if (!alertaNumero()) return false;
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  return cfg.numeroDono !== "lead";
}

/** Responde o dono: explica quem é o lead, registra "falei"/"não atendeu" com resumo. */
export async function responderOperador(body: string, now = Date.now()): Promise<{ ok: boolean; summary: string }> {
  const numero = alertaNumero(), inst = alertaInstance(), apiKey = sdrApiKey();
  if (!numero || !inst || !evoCfg() || !apiKey) return { ok: false, summary: "operador: sem número, Evolution ou chave" };
  // "sem aula" / "vai ter aula": marca a próxima aula do calendário sem passar pela IA.
  const cmd = String(body || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const semAula = /^(sem aula|nao vai ter aula|nao (tem|tera|vai ter) aula|cancela(r)? (a )?aula)\b/.test(cmd), vaiTer = /^(vai ter aula|tem aula|confirma(r|do)? (a )?aula|aula confirmada)\b/.test(cmd);
  if (semAula || vaiTer) {
    const a = await import("./sdrAulas");
    const hoje = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
    const prox = (await a.lerAulas()).find((x) => x.data >= hoje);
    const dd = prox ? `${prox.data.slice(8, 10)}/${prox.data.slice(5, 7)}` : "";
    let txt = "Não achei aula marcada no calendário. Cadastre em IA e ajustes › Cadência e aulas.";
    if (prox) { await a.salvarAula({ ...prox, semAula }, now); txt = semAula ? `Feito: *sem aula* em ${dd}. Convite, aviso de quinta e menção da IA desligados para essa data.` : `Feito: aula de ${dd}${prox.hora ? ` às ${prox.hora}` : ""} confirmada (${prox.tema || "sem tema ainda"}).`; }
    await enviarTexto(inst, numero, txt).catch(() => undefined);
    return { ok: true, summary: `operador: ${semAula ? "sem aula" : "vai ter aula"} ${dd}` };
  }
  // 02/12: relatório e fechamento do dia ("relatório", "resumo da semana", "desliga fechamento"): números direto do banco, sem IA.
  const rel = await import("./sdrRelatorioDono").then((m) => m.comandoRelatorio(body, now)).catch((e) => `Não consegui montar o relatório agora (${String(e?.message || e).slice(0, 60)}).`);
  if (rel) {
    const o = await enviarTexto(inst, numero, rel);
    return { ok: o.ok, summary: o.ok ? "operador: relatório enviado" : `operador: relatório não enviado (${o.error})` };
  }
  // Pergunta solta sobre números (quanto, gasto, leads, vendas...): a IA recebe os números de hoje, 7 dias e do mês.
  const querNumeros = /\b(quant[oa]s?|gast\w*|tr[aá]fego|leads?|vend\w*|reuni\w*|cust\w*|cpl|convers\w*|liga[cç]\w*|semana|m[eê]s|ontem)\b/i.test(cmd);
  const numeros = querNumeros ? await import("./sdrRelatorioDono").then((m) => m.numerosParaIa(now)).catch(() => "") : "";
  const al = await alertasRecentes(now);
  const ids = al.map((a) => a.lead_id);
  const [leads, notas, trilhas] = await Promise.all([
    supabase.from("crm_leads").select("id, name, phone_key, revenue, commercial, created_at").in("id", ids),
    supabase.from("sdr_lead_notas").select("lead_id, body, created_at").in("lead_id", ids).order("created_at", { ascending: false }).limit(20),
    supabase.from("sdr_trilhas").select("lead_id, trilha, saiu_em, motivo_saida, pausado_em").in("lead_id", ids),
  ]);
  const ficha = al.map((a, i) => {
    const l: any = ((leads.data || []) as any[]).find((x) => String(x.id) === a.lead_id);
    const quiz = (Array.isArray(l?.commercial) ? l.commercial : []).map((f: any) => `${String(f?.label || "").slice(0, 40)}: ${String(f?.value ?? "").slice(0, 80)}`).filter((x: string) => x.length > 3).slice(0, 8).join("; ");
    const ns = ((notas.data || []) as any[]).filter((n) => n.lead_id === a.lead_id).map((n) => String(n.body).slice(0, 120)).slice(0, 3).join(" | ");
    const t: any = ((trilhas.data || []) as any[]).find((x) => x.lead_id === a.lead_id);
    return `${i === 0 ? "ALERTA MAIS RECENTE" : "alerta anterior"} · código ${a.codigo || "----"} · ${a.lead_name || "sem nome"} · telefone final ${finais8(l?.phone_key).slice(-4) || "?"} · alerta enviado ${a.sent_at}\n  faturamento: ${a.revenue || l?.revenue || "NÃO INFORMADO (não terminou o formulário)"}\n  formulário: ${quiz || "sem respostas (começou e não terminou)"}\n  trilha: ${t ? `${t.trilha}${t.saiu_em ? ` (saiu: ${t.motivo_saida || "?"})` : t.pausado_em ? " (pausada, conversando com a IA)" : " (ativa)"}` : "nenhuma"}\n  anotações: ${ns || "nenhuma"}`;
  }).join("\n") || "nenhum alerta de lead nos últimos 2 dias";
  const system = `Você é o sistema de atendimento da Mercado Mind falando com o KAUE, o dono, pelo WhatsApp dele. Ele NÃO é lead: nunca qualifique, nunca ofereça horário, análise ou reunião para ele. Ele está respondendo aos alertas de lead que você mandou, ou perguntando números do comercial.
Responda curto (1 a 3 linhas), direto, em português, sem enrolar. Use só os dados abaixo; se não souber, diga que não tem esse dado.
Se ele contar o resultado de uma ligação, registre: "falei" (conseguiu falar; guarde o resumo do que ele contou) ou "naoatendeu" (ligou e não atendeu / não conseguiu falar / "não falei com ele"). Se não disser de qual lead, é o do ALERTA MAIS RECENTE.
Agora: ${new Date(now - 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ")} (Brasília).
LEADS DOS ALERTAS:
${ficha}${numeros ? `\nNÚMEROS DO COMERCIAL (use para perguntas de números; se pedir outro período, diga que ele pode mandar "relatório de ontem", "da semana", "do mês" ou "últimos 15 dias"):\n${numeros}` : ""}
Responda SOMENTE com JSON: {"resposta": "texto para o Kaue", "acao": "falei" | "naoatendeu" | "nenhuma", "codigo": "código de 4 dígitos do lead da ação ou null", "resumo": "resumo do que ele contou ou vazio"}`;
  const wanted = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5", model = wanted in PRICES ? wanted : "claude-sonnet-5-5";
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey, timeout: 45_000, maxRetries: 1 });
  const req: any = { model, max_tokens: 600, system, messages: [{ role: "user", content: String(body).slice(0, 1200) }] };
  const r: any = await client.messages.create(req);
  try {
    const u = r?.usage || {}, pr = PRICES[model];
    const usd = ((u.input_tokens || 0) * pr[0] + (u.output_tokens || 0) * pr[1]) / 1e6;
    await import("./sdrCustos").then((c) => c.registrarUsoIa("operador", (u.input_tokens || 0) + (u.output_tokens || 0), usd, now));
  } catch { /* só estatística */ }
  const j = extrairJson(r.content.map((b: any) => (b.type === "text" ? b.text : "")).join(""));
  const acao = j?.acao === "falei" || j?.acao === "naoatendeu" ? j.acao : "nenhuma";
  const cod = /^\d{4}$/.test(String(j?.codigo || "")) ? String(j.codigo) : al[0]?.codigo;
  if (acao !== "nenhuma" && cod) {
    const { responderAlerta } = await import("./sdrAlerta");
    const out = await responderAlerta(`${cod} ${acao === "falei" ? "falei" : "não atendeu"} ${String(j?.resumo || "").slice(0, 400)}`.trim(), null, now);
    return { ok: out.ok, summary: `operador: ${out.summary}` };
  }
  const texto = String(j?.resposta || "").trim().slice(0, 700);
  if (!texto) return { ok: true, summary: "operador: sem resposta" };
  const o = await enviarTexto(inst, numero, `✅ ${texto}`);
  return { ok: o.ok, summary: o.ok ? "operador: respondido" : `operador: não enviado (${o.error})` };
}
