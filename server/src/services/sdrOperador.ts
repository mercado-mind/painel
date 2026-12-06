/**
 * Modo operador (30/11): o número que recebe os alertas (Kaue) também é telefone de teste. Quando a última coisa que ele
 * recebeu foi um ALERTA de lead (e não um template/resposta da IA de um teste dele como lead), o que ele escreve é conversa
 * de dono com o sistema: perguntar sobre o lead, contar o resultado da ligação. Não é lead: a IA não qualifica nem oferece horário.
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { PRICES, sdrApiKey } from "./sdrRobot";
import { alertaInstance, alertaNumero, enviarTexto, evoCfg, sdrInstance, instanciaConectada } from "./sdrEvolution";
import { extrairJson, cleanIaCfg, SDR_IA_CFG_KEY, IA_CFG_PADRAO, type IaCfg } from "./sdrIa";

const finais8 = (s: string | null | undefined) => String(s || "").replace(/\D/g, "").slice(-8);

type AlertaRow = { lead_id: string; lead_name: string | null; revenue: string | null; codigo: string | null; sent_at: string | null; created_at: string };
export async function alertasRecentes(now: number): Promise<AlertaRow[]> {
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
export async function responderOperador(body: string, now = Date.now(), itens: { id: string; body: string }[] = []): Promise<{ ok: boolean; summary: string }> {
  const numero = alertaNumero(), inst = alertaInstance(), apiKey = sdrApiKey();
  if (!numero || !inst || !evoCfg() || !apiKey) return { ok: false, summary: "operador: sem número, Evolution ou chave" };
  // 04/12: áudio do Kaue vira texto antes de tudo (antes chegava só "[áudio]").
  if (itens.some((m) => /^\[áudio\]\s*$/.test(String(m.body || "")))) {
    const { transcrever, transcricaoAtiva } = await import("./sdrAudio");
    const daSdr = sdrInstance() || inst;
    const partes: string[] = [];
    let falhou = 0;
    for (const m of itens) {
      if (!/^\[áudio\]\s*$/.test(String(m.body || ""))) { partes.push(m.body); continue; }
      const t = transcricaoAtiva() ? await transcrever(daSdr, m.id).catch(() => null) ?? (daSdr !== inst ? await transcrever(inst, m.id).catch(() => null) : null) : null;
      if (t) { partes.push(t); console.log("[SDR-OPERADOR] áudio transcrito:", t.length, "caracteres"); } else falhou++;
    }
    if (falhou && !partes.join("").trim()) {
      const o = await enviarTexto(inst, numero, transcricaoAtiva() ? "não consegui transcrever esse áudio agora (a OpenAI recusou ou o arquivo não baixou). Me manda por escrito que eu já resolvo" : "sem a chave da OpenAI no servidor eu não consigo ouvir áudio. Me manda por escrito");
      return { ok: o.ok, summary: "operador: áudio não transcrito" };
    }
    body = partes.join("\n");
  }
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
  return (await import("./sdrAssistente")).conversarComDono(body, now, numero, inst, apiKey);

}

/* ---------- 04/12: conversa de verdade com o dono (memória, leads por nome/final, comandos) ---------- */
export const OPERADOR_CONVERSA_KEY = "sdr_operador_conversa";
export const OPERADOR_PENDENTE_KEY = "sdr_operador_pendente";
type Fala = { de: "kaue" | "sistema"; texto: string; at: string };
export type AcaoDono =
  | { tipo: "registrar_ligacao"; codigo?: string | null; resultado: "falei" | "naoatendeu"; resumo?: string }
  | { tipo: "enviar_mensagem_lead"; lead_id: string; texto: string }
  | { tipo: "pausar_ia_lead" | "retomar_ia_lead"; lead_id: string }
  | { tipo: "tirar_da_trilha"; lead_id: string; motivo?: string }
  | { tipo: "ligar_ia" | "desligar_ia" }
  | { tipo: "horario_ia"; fim: string };
type Pendente = { acoes: AcaoDono[]; at: string; resumo: string };
const semAc = (t: string) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Nome "pelo som" (Oséias = Ozeias, Thiago = Tiago, Luiz = Luis). */
export const fon = (t: string) => semAc(t).replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/th/g, "t").replace(/y/g, "i").replace(/w/g, "v").replace(/z/g, "s").replace(/c(?=[ei])/g, "s").replace(/qu/g, "k").replace(/c/g, "k").replace(/h/g, "").replace(/(.)\1+/g, "$1");

/** Confirmação curta de uma ação pendente ("manda", "pode", "sim"). */
export function ehConfirmacao(t: string): "sim" | "nao" | null {
  const x = semAc(t).replace(/[.!👍🙏]+/gu, "").trim();
  if (/^(sim|s|manda|pode mandar|pode|manda ai|manda sim|confirmo|confirma|isso|ok|okay|beleza|blz|bora|vai|fechado|pode sim|pode enviar|envia|enviar)$/.test(x)) return "sim";
  if (/^(nao|n|cancela|cancelar|deixa|deixa quieto|esquece|nao manda|para)$/.test(x)) return "nao";
  return null;
}

/** Leads citados pelo dono: final do telefone (4 dígitos) ou primeiro nome de quem conversou com a gente nos últimos 21 dias. */
export async function leadsCitados(textos: string[], now: number): Promise<any[]> {
  const t = textos.join(" \n ");
  const finais = [...new Set([...t.matchAll(/(?<!\d)(\d{4})(?!\d)/g)].map((m) => m[1]))].slice(0, 4);
  const achados = new Map<string, any>();
  for (const f of finais) {
    const { data } = await supabase.from("crm_leads").select("id, name, phone_key, revenue, commercial, created_at, tags").like("phone_key", `%${f}`).order("created_at", { ascending: false }).limit(2);
    for (const l of (data || []) as any[]) achados.set(String(l.id), l);
  }
  const { data: rec } = await supabase.from("sdr_wa_messages").select("lead_id").not("lead_id", "is", null).gte("at", new Date(now - 21 * 86_400_000).toISOString()).limit(3000);
  const ids = [...new Set(((rec || []) as any[]).map((r) => String(r.lead_id)))].slice(0, 300);
  if (ids.length) {
    const { data: ls } = await supabase.from("crm_leads").select("id, name, phone_key, revenue, commercial, created_at, tags").in("id", ids);
    const IGNORA = new Set(["lead", "leads", "ele", "ela", "cara", "mano", "manda", "mensagem", "conversa", "hoje", "ontem", "quanto", "porque", "para", "pra", "com", "que", "nao", "sim", "ver", "fala", "falei", "liga", "ligar", "kaue"]);
    const palavras = new Set(semAc(t).split(/[^a-z]+/).filter((w) => w.length >= 3 && !IGNORA.has(w)).map(fon));
    for (const l of (ls || []) as any[]) {
      const primeiro = fon(semAc(l.name || "").split(/[^a-z]+/).find((w) => w.length >= 3) || "");
      if (primeiro.length >= 3 && palavras.has(primeiro)) achados.set(String(l.id), l);
    }
  }
  return [...achados.values()].slice(0, 4);
}

export async function fichaCompleta(l: any, now: number): Promise<string> {
  const [msgs, trilha, agenda, notas] = await Promise.all([
    supabase.from("sdr_wa_messages").select("from_me, source, body, at").eq("phone_key", l.phone_key).order("at", { ascending: false }).limit(18),
    supabase.from("sdr_trilhas").select("trilha, enviados, saiu_em, motivo_saida, pausado_em, proximo_cod, proximo_em").eq("lead_id", l.id).maybeSingle(),
    supabase.from("sdr_agenda").select("at, status, note").eq("lead_id", l.id).order("at", { ascending: false }).limit(2),
    supabase.from("sdr_lead_notas").select("body, created_at").eq("lead_id", l.id).order("created_at", { ascending: false }).limit(3),
  ]);
  const est = (await readCfg<Record<string, { parou?: boolean }>>("sdr_ia_evo_estado", {}))[String(l.phone_key)] || {};
  const quiz = (Array.isArray(l.commercial) ? l.commercial : []).map((f: any) => `${String(f?.label || "").slice(0, 40)}: ${String(f?.value ?? "").slice(0, 80)}`).filter((x: string) => x.length > 3 && !/utm|fbclid/i.test(x)).slice(0, 8).join("; ");
  const br = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(5, 16).replace("T", " ").replace(/^(\d\d)-(\d\d)/, "$2/$1");
  const conv = ((msgs.data || []) as any[]).reverse().map((m) => `    ${br(m.at)} ${!m.from_me ? "LEAD" : m.source === "ia" ? "IA" : m.body === "[template]" ? "TEMPLATE" : "TIME"}: ${String(m.body).replace(/\s+/g, " ").slice(0, 220)}`).join("\n");
  const tr: any = trilha.data;
  return [
    `LEAD id=${l.id} · ${l.name || "sem nome"} · telefone final ${String(l.phone_key || "").slice(-4)} · entrou ${br(l.created_at)}`,
    `  faturamento: ${l.revenue || "não informado"} · formulário: ${quiz || "sem respostas"}`,
    `  trilha: ${tr ? `${tr.trilha}${tr.saiu_em ? ` (saiu: ${tr.motivo_saida || "?"})` : tr.pausado_em ? " (pausada: em conversa)" : ` (ativa, próximo ${tr.proximo_cod || "-"} em ${tr.proximo_em ? br(tr.proximo_em) : "-"})`}` : "nenhuma"}`,
    `  IA com este lead: ${est.parou ? "PARADA" : "ativa"}`,
    `  agenda: ${((agenda.data || []) as any[]).map((a) => `${br(a.at)} ${a.status}`).join(", ") || "nada marcado"}`,
    `  anotações: ${((notas.data || []) as any[]).map((n) => String(n.body).slice(0, 120)).join(" | ") || "nenhuma"}`,
    `  conversa no WhatsApp do atendimento (mais antiga → mais recente):\n${conv || "    (nenhuma mensagem)"}`,
  ].join("\n");
}

async function estadoGeral(): Promise<string> {
  const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  const tr = await readCfg<any>("sdr_trilhas_cfg", {});
  const inst = sdrInstance();
  const con = inst ? await instanciaConectada(inst).catch(() => false) : false;
  return `IA de atendimento: ${cfg.ativa ? "LIGADA" : "DESLIGADA"} (${cfg.escopo === "todos" ? "todos os leads" : "só telefones de teste"}), responde das ${cfg.horario.ini} às ${cfg.horario.fim}, retomadas das ${cfg.retomadas.ini} às ${cfg.retomadas.fim} · cadência por trilha: ${tr?.ativa ? "ligada" : "desligada"} · número do atendimento: ${con ? "conectado" : "DESCONECTADO"}`;
}

/** Executa as ações (já confirmadas quando precisam). Devolve uma linha por ação. */
export async function executarAcoes(acoes: AcaoDono[], now: number): Promise<string[]> {
  const out: string[] = [];
  for (const a of acoes) {
    try {
      if (a.tipo === "registrar_ligacao") {
        const { responderAlerta } = await import("./sdrAlerta");
        const cod = /^\d{4}$/.test(String(a.codigo || "")) ? String(a.codigo) : (await alertasRecentes(now))[0]?.codigo;
        if (!cod) { out.push("não achei o alerta para registrar a ligação"); continue; }
        const r = await responderAlerta(`${cod} ${a.resultado === "falei" ? "falei" : "não atendeu"} ${String(a.resumo || "").slice(0, 400)}`.trim(), null, now);
        out.push(r.ok ? "ligação registrada" : `não registrei a ligação (${r.summary})`);
      } else if (a.tipo === "enviar_mensagem_lead") {
        const { data: l } = await supabase.from("crm_leads").select("id, name, phone_key").eq("id", a.lead_id).maybeSingle();
        const inst = sdrInstance();
        if (!l?.phone_key || !inst) { out.push("não achei o telefone do lead"); continue; }
        const { data: ult } = await supabase.from("sdr_wa_messages").select("phone").eq("phone_key", l.phone_key).not("phone", "is", null).order("at", { ascending: false }).limit(1);
        const tel = (ult as any)?.[0]?.phone || `55${String(l.phone_key).slice(0, 2)}9${String(l.phone_key).slice(2)}`;
        const o = await enviarTexto(inst, tel, String(a.texto || "").slice(0, 1500));
        if (o.ok) {
          const { gravarSaida } = await import("./sdrIaEvo");
          // Como mensagem do time: a IA fica quieta 3 h nessa conversa para não falar por cima.
          await gravarSaida({ id: o.id || `dono-${l.id}-${now}`, instance: inst, phone_key: String(l.phone_key), phone: tel, lead_id: String(l.id), from_me: true, source: "whatsapp", body: String(a.texto).slice(0, 1500), at: new Date(now).toISOString() });
        }
        out.push(o.ok ? `mensagem enviada para ${l.name || "o lead"}` : `não enviei para ${l.name || "o lead"} (${o.error})`);
      } else if (a.tipo === "pausar_ia_lead" || a.tipo === "retomar_ia_lead") {
        const { data: l } = await supabase.from("crm_leads").select("name, phone_key").eq("id", a.lead_id).maybeSingle();
        if (!l?.phone_key) { out.push("não achei o lead"); continue; }
        const e = await readCfg<Record<string, any>>("sdr_ia_evo_estado", {});
        const pk = String(l.phone_key);
        e[pk] = { ...(e[pk] || { ate: "", n: 0 }), parou: a.tipo === "pausar_ia_lead" ? true : undefined };
        await writeCfg("sdr_ia_evo_estado", e);
        out.push(a.tipo === "pausar_ia_lead" ? `IA parada para ${l.name || "o lead"}` : `IA de volta para ${l.name || "o lead"}`);
      } else if (a.tipo === "tirar_da_trilha") {
        const { tirarDaTrilha } = await import("./sdrTrilhasRunner");
        await tirarDaTrilha(a.lead_id, `pelo Kaue no WhatsApp: ${String(a.motivo || "").slice(0, 80)}`, now);
        out.push("tirado da cadência");
      } else if (a.tipo === "ligar_ia" || a.tipo === "desligar_ia") {
        const raw = await readCfg<any>(SDR_IA_CFG_KEY, IA_CFG_PADRAO);
        await writeCfg(SDR_IA_CFG_KEY, { ...raw, ativa: a.tipo === "ligar_ia" });
        out.push(a.tipo === "ligar_ia" ? "IA ligada" : "IA desligada");
      } else if (a.tipo === "horario_ia") {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(a.fim))) { out.push("horário inválido"); continue; }
        const raw = await readCfg<any>(SDR_IA_CFG_KEY, IA_CFG_PADRAO);
        await writeCfg(SDR_IA_CFG_KEY, { ...raw, horario: { ...(raw.horario || IA_CFG_PADRAO.horario), fim: a.fim } });
        out.push(`IA responde até ${a.fim}`);
      }
    } catch (e: any) { out.push(`erro em ${a.tipo}: ${String(e?.message || e).slice(0, 60)}`); }
  }
  return out;
}
/** Ações que mexem com o lead pedem confirmação ("manda?") antes. */
export const precisaConfirmar = (a: AcaoDono) => a.tipo === "enviar_mensagem_lead";

export async function conversarComDono(body: string, now: number, numero: string, inst: string, apiKey: string): Promise<{ ok: boolean; summary: string }> {
  const iso = new Date(now).toISOString();
  const hist = (await readCfg<Fala[]>(OPERADOR_CONVERSA_KEY, [])).filter((f) => now - Date.parse(f.at) < 24 * 3600_000).slice(-16);
  const guardar = async (resp: string) => writeCfg(OPERADOR_CONVERSA_KEY, [...hist, { de: "kaue", texto: String(body).slice(0, 1200), at: iso }, { de: "sistema", texto: resp.slice(0, 1500), at: new Date(now + 1).toISOString() } as Fala].slice(-20));
  const responder = async (txt: string, summary: string) => { const o = await enviarTexto(inst, numero, txt); await guardar(txt); return { ok: o.ok, summary: o.ok ? summary : `operador: não enviado (${o.error})` }; };

  // Confirmação de algo pendente ("manda").
  const pend = await readCfg<Pendente | null>(OPERADOR_PENDENTE_KEY, null);
  const conf = ehConfirmacao(body);
  if (pend && now - Date.parse(pend.at) < 30 * 60_000 && conf) {
    await writeCfg(OPERADOR_PENDENTE_KEY, null);
    if (conf === "nao") return responder("beleza, não mandei nada", "operador: ação cancelada");
    const r = await executarAcoes(pend.acoes, now);
    return responder(r.join("\n") || "feito", `operador: ${r.join("; ")}`);
  }

  const leads = await leadsCitados([body, ...hist.slice(-4).map((f) => f.texto)], now);
  const fichas = (await Promise.all(leads.map((l) => fichaCompleta(l, now)))).join("\n\n");
  const al = await alertasRecentes(now);
  const alertas = al.map((a, i) => `${i === 0 ? "ALERTA MAIS RECENTE" : "alerta"} · código ${a.codigo || "----"} · ${a.lead_name || "sem nome"} · lead_id ${a.lead_id} · faturamento ${a.revenue || "não informado"} · enviado ${a.sent_at}`).join("\n") || "nenhum alerta nos últimos 2 dias";
  const numeros = await import("./sdrRelatorioDono").then((m) => m.numerosParaIa(now)).catch(() => "");
  const geral = await estadoGeral().catch(() => "");

  const system = `Você é o braço direito do Kaue, dono da Mercado Mind, no WhatsApp dele. Ele NÃO é lead. Você cuida do comercial com ele: os leads, a IA que atende os leads, a cadência, os números.
JEITO DE FALAR: como um sócio de confiança conversando no WhatsApp, não como sistema. Natural, direto, com opinião quando ajuda ("eu ligaria pra ele hoje ainda, tá quente"). Responda do tamanho que a pergunta pede: uma linha para coisa simples, um parágrafo curto quando precisa explicar. Pode usar "kkk" se ele rir, "show", "fechou", "tranquilo". Sem listas longas, sem formalidade, sem emoji no começo de toda mensagem. Se não tem o dado, fala que não tem.
O QUE VOCÊ VÊ: o estado da operação, os alertas recentes, os números do comercial e, quando ele cita um lead pelo nome ou pelo final do telefone, a ficha e a conversa inteira desse lead. Use isso para responder de verdade (ex.: "por que a IA não respondeu o Ozeias?" = olhe a conversa e explique).
O QUE VOCÊ FAZ (campo "acoes"; só quando ele pedir claramente):
- registrar_ligacao {codigo, resultado: "falei"|"naoatendeu", resumo}: quando ele conta como foi a ligação de um alerta (sem código = o alerta mais recente).
- enviar_mensagem_lead {lead_id, texto}: quando ele pede para mandar algo para um lead. Escreva o texto no jeito do time (curto, humano, sem formalidade). NÃO é enviado na hora: na "resposta" mostre o texto e pergunte se pode mandar.
- pausar_ia_lead / retomar_ia_lead {lead_id}: parar ou voltar a IA com aquele lead.
- tirar_da_trilha {lead_id, motivo}: tirar o lead da cadência de templates.
- ligar_ia / desligar_ia: a IA de atendimento inteira.
- horario_ia {fim: "HH:MM"}: até que horas a IA responde.
Use só lead_id que aparece nos dados abaixo. Se ele pedir algo que você não consegue fazer daqui, diga o que dá para fazer e onde (painel).
Relatório completo de um período: ele pode mandar "relatório de hoje", "da semana", "do mês", "últimos 15 dias".
Agora: ${new Date(now - 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ")} (Brasília).
ESTADO DA OPERAÇÃO: ${geral}
ALERTAS DE LIGAÇÃO RECENTES:
${alertas}
${numeros ? `NÚMEROS DO COMERCIAL:\n${numeros}\n` : ""}${fichas ? `LEADS CITADOS NA CONVERSA:\n${fichas}\n` : ""}Responda SOMENTE com JSON: {"resposta": "texto para o Kaue", "acoes": [ ... ] }`;
  const wanted = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5", model = wanted in PRICES ? wanted : "claude-sonnet-5-5";
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 });
  const messages: any[] = [];
  for (const f of hist) { const role = f.de === "kaue" ? "user" : "assistant"; if (messages.at(-1)?.role === role) messages.at(-1).content += `\n${f.texto}`; else messages.push({ role, content: f.texto }); }
  if (messages[0]?.role === "assistant") messages.shift();
  if (messages.at(-1)?.role === "user") messages.at(-1).content += `\n${String(body).slice(0, 1200)}`; else messages.push({ role: "user", content: String(body).slice(0, 1200) });
  const r: any = await client.messages.create({ model, max_tokens: 2000, system, messages });
  try {
    const u = r?.usage || {}, pr = PRICES[model];
    const usd = ((u.input_tokens || 0) * pr[0] + (u.output_tokens || 0) * pr[1]) / 1e6;
    await import("./sdrCustos").then((c) => c.registrarUsoIa("operador", (u.input_tokens || 0) + (u.output_tokens || 0), usd, now));
  } catch { /* só estatística */ }
  const bruto = r.content.map((b: any) => (b.type === "text" ? b.text : "")).join("");
  const j = extrairJson(bruto);
  if (!j?.resposta) console.log("[SDR-OPERADOR] modelo sem JSON/resposta:", r.stop_reason, JSON.stringify(bruto.slice(0, 200)));
  const ids = new Set([...leads.map((l) => String(l.id)), ...al.map((a) => a.lead_id)]);
  const acoes: AcaoDono[] = (Array.isArray(j?.acoes) ? j.acoes : []).filter((a: any) => a && typeof a.tipo === "string" && (!("lead_id" in a) || ids.has(String(a.lead_id)))).slice(0, 4);
  // Formato antigo ({acao: "falei"}) continua valendo.
  if (!acoes.length && (j?.acao === "falei" || j?.acao === "naoatendeu")) acoes.push({ tipo: "registrar_ligacao", codigo: j.codigo, resultado: j.acao, resumo: j.resumo });
  const agora = acoes.filter((a) => !precisaConfirmar(a)), depois = acoes.filter(precisaConfirmar);
  const feitos = agora.length ? await executarAcoes(agora, now) : [];
  if (depois.length) await writeCfg(OPERADOR_PENDENTE_KEY, { acoes: depois, at: iso, resumo: depois.map((a) => a.tipo).join(",") } as Pendente);
  let texto = String(j?.resposta || "").trim().slice(0, 1500);
  if (feitos.length && !texto) texto = feitos.join("\n");
  // 04/12: nunca deixa o Kaue no vácuo. Sem JSON, usa o texto que o modelo escreveu; sem nada, pede para repetir.
  if (!texto) { const m = /"resposta"\s*:\s*"([\s\S]*?)"\s*(?:,\s*"acoes"|\}\s*$)/.exec(bruto); if (m) texto = m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').trim().slice(0, 1500); }
  if (!texto) texto = bruto.replace(/```(?:json)?/gi, "").replace(/^\s*\{[\s\S]*\}\s*$/, "").trim().slice(0, 1500);
  if (!texto) texto = "recebi, mas me enrolei aqui pra responder. manda de novo?";
  return responder(texto, `operador: respondido${feitos.length ? ` (${feitos.join("; ")})` : ""}${depois.length ? " (aguardando confirmação)" : ""}`);
}
