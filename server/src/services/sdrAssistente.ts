/**
 * 06/12: o assistente do Kaue no WhatsApp (número do atendimento → número dele).
 * Conversa com memória, consulta tudo do comercial por ferramentas (gasto no Meta agora, custo por lead, origem,
 * conversas, agenda, leads parados) e manda mensagem por conta própria de manhã e à tarde quando há algo útil.
 * Não mexe no atendimento dos leads: só lê, e as ações que tocam um lead pedem confirmação.
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { PRICES, sdrApiKey } from "./sdrRobot";
import { alertaInstance, alertaNumero, enviarTexto, evoCfg } from "./sdrEvolution";
import { leadsCitados, executarAcoes, alertasRecentes, OPERADOR_CONVERSA_KEY, OPERADOR_PENDENTE_KEY, type AcaoDono } from "./sdrOperador";

const BR = 3 * 3600_000;
const brData = (t: number) => new Date(t - BR).toISOString().slice(0, 10);
const brHora = (iso: string | number) => new Date((typeof iso === "number" ? iso : Date.parse(iso)) - BR).toISOString().slice(5, 16).replace("T", " ").replace(/^(\d\d)-(\d\d)/, "$2/$1");
const reais = (n: number) => `R$ ${n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const LEAD_ACTIONS = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_conversion.messaging_conversation_started_7d"];
const leadsDe = (actions: any[] = []) => { for (const t of LEAD_ACTIONS) { const a = actions.find((x: any) => x.action_type === t); if (a && Number(a.value) > 0) return Number(a.value); } return 0; };

/* ---------- ferramentas (só leitura, menos as ações) ---------- */

async function contaMeta(): Promise<string | null> {
  const { data } = await supabase.from("marketing_meta_daily").select("entity_id").eq("level", "account").order("day", { ascending: false }).limit(1);
  const id = (data as any)?.[0]?.entity_id;
  return id ? (String(id).startsWith("act_") ? String(id) : `act_${id}`) : null;
}
/** Gasto no Meta Ads ao vivo (API), por campanha ou anúncio, com leads e custo por lead. */
export async function gastoMeta(periodo: string, nivel: "campaign" | "ad" = "campaign", fetcher: typeof fetch = fetch): Promise<string> {
  const token = process.env.INST_API_KEY_KAUE?.trim(), conta = await contaMeta();
  if (!token || !conta) return "sem acesso ao Meta Ads (token ou conta)";
  const preset: Record<string, string> = { hoje: "today", ontem: "yesterday", "7d": "last_7d", semana: "this_week_mon_today", mes: "this_month", "mes passado": "last_month", "30d": "last_30d" };
  const p = preset[String(periodo || "hoje").toLowerCase()] || "today";
  const url = new URL(`https://graph.facebook.com/v24.0/${conta}/insights`);
  url.search = new URLSearchParams({ level: nivel, date_preset: p, fields: `${nivel === "ad" ? "ad_name,ad_id," : ""}campaign_name,spend,impressions,clicks,actions`, limit: "100" }).toString();
  try {
    const r = await fetcher(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    const j: any = await r.json();
    if (j?.error) return `Meta respondeu erro: ${String(j.error.message || "").slice(0, 120)}`;
    const rows = (j?.data || []).map((x: any) => ({ nome: nivel === "ad" ? `${x.ad_name} (${x.campaign_name})` : x.campaign_name, gasto: Number(x.spend || 0), leads: leadsDe(x.actions), cliques: Number(x.clicks || 0) }))
      .filter((x: any) => x.gasto > 0).sort((a: any, b: any) => b.gasto - a.gasto);
    if (!rows.length) return `nenhum gasto no período (${periodo})`;
    const tot = rows.reduce((s: any, x: any) => ({ g: s.g + x.gasto, l: s.l + x.leads }), { g: 0, l: 0 });
    return [`Meta Ads · ${periodo} (ao vivo): ${reais(tot.g)} gastos, ${tot.l} leads${tot.l ? `, ${reais(tot.g / tot.l)} por lead` : ""}`,
      ...rows.slice(0, 15).map((x: any) => `- ${x.nome}: ${reais(x.gasto)}, ${x.leads} leads${x.leads ? ` (${reais(x.gasto / x.leads)}/lead)` : ""}, ${x.cliques} cliques`)].join("\n");
  } catch (e: any) { return `não consegui ler o Meta agora (${String(e?.message || e).slice(0, 60)})`; }
}

/** Origem e custo de um lead: campanha/anúncio do formulário e o custo por lead daquele anúncio. */
export async function origemECusto(leadId: string): Promise<string> {
  const { data: l } = await supabase.from("crm_leads").select("id, name, source, campaign, ad, commercial, created_at").eq("id", leadId).maybeSingle();
  if (!l) return "lead não encontrado";
  const campos = (Array.isArray((l as any).commercial) ? (l as any).commercial : []) as any[];
  const utm = (k: string) => String(campos.find((f) => String(f?.label || "").toLowerCase() === k)?.value ?? "").trim();
  const adId = utm("utm_content") || utm("utm_term");
  const linhas = [`Origem de ${l.name}: ${utm("utm_source") || l.source || "?"} / ${utm("utm_medium") || "?"} · campanha ${l.campaign || utm("utm_campaign") || "?"} · anúncio ${l.ad || adId || "?"} · entrou ${brHora(l.created_at)}`];
  if (/^\d{10,}$/.test(adId)) {
    const [{ data: g }, { data: irmaos }] = await Promise.all([
      supabase.from("marketing_meta_daily").select("spend").eq("level", "ad").eq("entity_id", adId),
      supabase.from("crm_leads").select("id").filter("commercial", "cs", JSON.stringify([{ value: adId }])),
    ]);
    const gasto = ((g || []) as any[]).reduce((s, x) => s + Number(x.spend || 0), 0), n = (irmaos || []).length;
    if (gasto > 0) linhas.push(`Anúncio dele: ${reais(gasto)} gastos no total, ${n} leads no CRM vindos dele → ~${reais(n ? gasto / n : gasto)} por lead (base do painel, atualizada até o último sincronismo).`);
  }
  return linhas.join("\n");
}

/** Conversas dos últimos dias: quem parou onde (para revisar por que não avança). */
export async function conversasRecentes(dias = 3, so: "paradas" | "todas" = "todas"): Promise<string> {
  const desde = new Date(Date.now() - Math.min(14, Math.max(1, dias)) * 86_400_000).toISOString();
  const { data } = await supabase.from("sdr_wa_messages").select("phone_key, lead_id, from_me, source, body, at").gte("at", desde).order("at", { ascending: true }).limit(4000);
  const por = new Map<string, any[]>();
  for (const m of (data || []) as any[]) { if (!m.lead_id) continue; (por.get(m.phone_key) || por.set(m.phone_key, []).get(m.phone_key)!).push(m); }
  const ids = [...new Set([...por.values()].map((l) => l[0].lead_id))];
  const { data: ls } = ids.length ? await supabase.from("crm_leads").select("id, name, revenue").in("id", ids) : { data: [] as any[] };
  const nome = new Map(((ls || []) as any[]).map((l) => [l.id, l]));
  const blocos: string[] = [];
  for (const [, l] of [...por.entries()].sort((a, b) => Date.parse(b[1].at(-1).at) - Date.parse(a[1].at(-1).at))) {
    const conversa = l.filter((m) => m.body !== "[template]");
    if (!conversa.some((m) => !m.from_me)) continue; // nunca respondeu: não é conversa
    const parada = l.at(-1).from_me;
    if (so === "paradas" && !parada) continue;
    const ld: any = nome.get(l[0].lead_id) || {};
    blocos.push(`## ${ld.name || "sem nome"} (fat. ${ld.revenue || "?"}) · ${parada ? `parada: nossa última msg ${brHora(l.at(-1).at)}` : "lead falou por último"}\n` +
      conversa.slice(-10).map((m) => `${!m.from_me ? "LEAD" : m.source === "ia" ? "IA" : "TIME"}: ${String(m.body).replace(/\s+/g, " ").slice(0, 160)}`).join("\n"));
    if (blocos.join("\n").length > 14_000) break;
  }
  return blocos.length ? blocos.join("\n\n") : "nenhuma conversa no período";
}

/** Agenda: eventos do Google (se o script tiver a ação) + o que a IA marcou, com conflitos. */
export async function agendaComConflitos(dias = 2, now = Date.now()): Promise<string> {
  const { eventosDaAgenda } = await import("./sdrGoogleAgenda");
  const ini = Date.parse(`${brData(now)}T00:00:00-03:00`), fim = ini + Math.min(7, Math.max(1, dias)) * 86_400_000;
  const ev = await eventosDaAgenda(ini, fim);
  const { data: ia } = await supabase.from("sdr_agenda").select("lead_name, at, status, note").gte("at", new Date(ini).toISOString()).lt("at", new Date(fim).toISOString()).neq("status", "cancelado").order("at");
  const linhas: string[] = [];
  const itens: { t: string; a: number; b: number }[] = [];
  if (ev) for (const e of ev) { const a = Date.parse(e.inicio), b = Date.parse(e.fim); if (!Number.isFinite(a) || e.inicio.length <= 10) continue; itens.push({ t: e.titulo, a, b }); linhas.push(`- ${brHora(a)}–${brHora(b).slice(6)} ${e.titulo}${e.criador ? ` (criado por ${e.criador})` : ""}${e.convidados.length ? ` · convidados: ${e.convidados.join(", ")}` : ""}`); }
  for (const r of (ia || []) as any[]) linhas.push(`- ${brHora(r.at)} [marcado pela IA/painel] ${r.lead_name || "lead"} · ${r.status}${r.note ? ` · ${String(r.note).slice(0, 80)}` : ""}`);
  const conflitos: string[] = [];
  itens.sort((x, y) => x.a - y.a);
  for (let i = 1; i < itens.length; i++) if (itens[i].a < itens[i - 1].b) conflitos.push(`${itens[i - 1].t} × ${itens[i].t} (${brHora(itens[i].a)})`);
  return [ev ? "" : "(eventos do Google indisponíveis: o script da agenda ainda não tem a ação \"eventos\"; mostro só o que a IA marcou)",
    linhas.length ? linhas.join("\n") : "agenda vazia no período", conflitos.length ? `CONFLITOS: ${conflitos.join("; ")}` : ""].filter(Boolean).join("\n");
}

/** Leads que dá para trabalhar: nunca entraram em cadência (por faixa) e conversas paradas há dias. */
export async function leadsParaTrabalhar(): Promise<string> {
  const [{ data: leads }, { data: tr }, rc] = await Promise.all([
    supabase.from("crm_leads").select("id, revenue").not("phone_key", "is", null).limit(5000),
    supabase.from("sdr_trilhas").select("lead_id, saiu_em, motivo_saida"),
    readCfg<any>("sdr_reativacao_cfg", {}),
  ]);
  const em = new Set(((tr || []) as any[]).map((t) => t.lead_id));
  const fora = ((leads || []) as any[]).filter((l) => !em.has(l.id));
  const porFaixa: Record<string, number> = {};
  for (const l of fora) porFaixa[l.revenue || "Não informado"] = (porFaixa[l.revenue || "Não informado"] || 0) + 1;
  const terminaram = ((tr || []) as any[]).filter((t) => t.saiu_em && /terminou/i.test(t.motivo_saida || "")).length;
  return [`Nunca entraram em cadência: ${fora.length} (${Object.entries(porFaixa).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(", ")})`,
    `Terminaram a cadência sem comprar: ${terminaram}`,
    `Reativação diária: ${rc?.ativa ? `ligada, ${rc.porDia || 40}/dia às ${rc.hora || "18:30"}` : "desligada (templates aguardando aprovação da Meta ou desligada por você)"}; já reativados: ${rc?.total || 0}`].join("\n");
}

const FERRAMENTAS: any[] = [
  { name: "numeros", description: "Relatório do comercial num período: leads por origem, gasto em tráfego (base do painel), conversas da IA, ligações, reuniões, vendas e custo do SDR. Períodos: hoje, ontem, semana, mês, mês passado, N dias.", input_schema: { type: "object", properties: { periodo: { type: "string" } }, required: ["periodo"] } },
  { name: "gasto_meta", description: "Gasto no Meta Ads AO VIVO pela API, por campanha ou por anúncio, com leads e custo por lead. Use para 'quanto gastei hoje', 'qual campanha está melhor', 'custo por lead agora'.", input_schema: { type: "object", properties: { periodo: { type: "string", enum: ["hoje", "ontem", "7d", "semana", "mes", "mes passado", "30d"] }, nivel: { type: "string", enum: ["campaign", "ad"] } }, required: ["periodo"] } },
  { name: "buscar_lead", description: "Acha leads pelo nome ou final do telefone e devolve a ficha, a trilha, a agenda e a conversa inteira no WhatsApp.", input_schema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] } },
  { name: "origem_e_custo_do_lead", description: "De onde o lead veio (campanha, anúncio, UTM) e quanto custou (custo por lead do anúncio dele).", input_schema: { type: "object", properties: { lead_id: { type: "string" } }, required: ["lead_id"] } },
  { name: "conversas_recentes", description: "Conversas da IA com os leads nos últimos dias (até 14). 'paradas' = a gente falou por último e o lead sumiu. Use para revisar por que não está vendendo.", input_schema: { type: "object", properties: { dias: { type: "number" }, so: { type: "string", enum: ["paradas", "todas"] } } } },
  { name: "agenda", description: "Agenda do Kaue (Google) e o que a IA marcou, com conflitos de horário.", input_schema: { type: "object", properties: { dias: { type: "number" } } } },
  { name: "leads_para_trabalhar", description: "Quantos leads dá para trabalhar: nunca entraram em cadência (por faixa de faturamento), terminaram sem comprar, e como está a reativação diária.", input_schema: { type: "object", properties: {} } },
  { name: "acao", description: "Executa uma ação que o Kaue pediu claramente. tipos: registrar_ligacao {codigo, resultado: falei|naoatendeu, resumo}; enviar_mensagem_lead {lead_id, texto} (NÃO envia na hora: fica esperando o 'manda' dele; mostre o texto e pergunte); pausar_ia_lead / retomar_ia_lead {lead_id}; tirar_da_trilha {lead_id, motivo}; ligar_ia / desligar_ia; horario_ia {fim: HH:MM}; reativacao {ativa: boolean, porDia?: number} (precisa do 'manda').", input_schema: { type: "object", properties: { tipo: { type: "string" }, lead_id: { type: "string" }, texto: { type: "string" }, codigo: { type: "string" }, resultado: { type: "string" }, resumo: { type: "string" }, motivo: { type: "string" }, fim: { type: "string" }, ativa: { type: "boolean" }, porDia: { type: "number" } }, required: ["tipo"] } },
];

async function rodarFerramenta(nome: string, x: any, now: number, idsOk: Set<string>): Promise<string> {
  try {
    if (nome === "numeros") { const m = await import("./sdrRelatorioDono"); const p = m.periodoDoTexto(String(x?.periodo || "hoje"), now); return p ? m.textoRelatorio(await m.relatorioDono(p, now)) : "período não entendido"; }
    if (nome === "gasto_meta") return gastoMeta(String(x?.periodo || "hoje"), x?.nivel === "ad" ? "ad" : "campaign");
    if (nome === "buscar_lead") {
      const ls = await leadsCitados([String(x?.texto || "")], now);
      if (!ls.length) return "não achei lead com esse nome ou final de telefone (só procuro quem conversou nos últimos 21 dias pelo nome; pelo final do telefone, todos)";
      const { fichaCompleta } = await import("./sdrOperador");
      ls.forEach((l: any) => idsOk.add(String(l.id)));
      return (await Promise.all(ls.map((l: any) => fichaCompleta(l, now)))).join("\n\n");
    }
    if (nome === "origem_e_custo_do_lead") return origemECusto(String(x?.lead_id || ""));
    if (nome === "conversas_recentes") return conversasRecentes(Number(x?.dias) || 3, x?.so === "paradas" ? "paradas" : "todas");
    if (nome === "agenda") return agendaComConflitos(Number(x?.dias) || 2, now);
    if (nome === "leads_para_trabalhar") return leadsParaTrabalhar();
    if (nome === "acao") {
      const a = { ...x } as any;
      if ("lead_id" in a && a.lead_id && !idsOk.has(String(a.lead_id))) return "lead_id desconhecido: busque o lead antes (buscar_lead)";
      if (a.tipo === "enviar_mensagem_lead" || a.tipo === "reativacao") {
        await writeCfg(OPERADOR_PENDENTE_KEY, { acoes: [a], at: new Date(now).toISOString(), resumo: a.tipo });
        return "AGUARDANDO CONFIRMAÇÃO: mostre ao Kaue exatamente o que vai acontecer (o texto, ou a reativação) e pergunte se pode. Só acontece quando ele responder 'manda'/'pode'.";
      }
      return (await executarAcoes([a as AcaoDono], now)).join("; ");
    }
    return "ferramenta desconhecida";
  } catch (e: any) { return `erro: ${String(e?.message || e).slice(0, 120)}`; }
}

const SISTEMA = (agora: string, extra: string) => `Você é o braço direito do Kaue, dono da Mercado Mind, no WhatsApp dele: um sócio de confiança que acompanha o comercial de perto. Ele NÃO é lead.
JEITO: conversa de WhatsApp entre sócios. Natural, direto, com opinião e iniciativa ("eu ligaria pra ele hoje ainda, tá quente"; "o CPL dobrou desde ontem, quer que eu olhe os anúncios?"). Do tamanho que a pergunta pede. Pode rir junto, sem formalidade, sem lista longa, sem emoji em toda mensagem. Questione quando os números não fecham e proponha o próximo passo.
VOCÊ TEM FERRAMENTAS: use sempre que a resposta depender de dado (não chute número). Gasto "agora/hoje" = gasto_meta (ao vivo). Lead citado = buscar_lead. Por que não vende = conversas_recentes e diga o padrão que você viu (onde trava, objeções, o que mudar no criativo ou na abordagem). Pode chamar várias ferramentas antes de responder.
AÇÕES: só quando ele pedir claramente. Mensagem para lead e reativação pedem confirmação (mostre e pergunte).
Ele pode pedir relatório de qualquer período ("relatório de hoje", "da semana").
Agora: ${agora} (Brasília).${extra}
Responda em texto puro para o WhatsApp (sem JSON, sem markdown de títulos).`;

type Fala = { de: "kaue" | "sistema"; texto: string; at: string };
const modelo = () => { const w = process.env.SDR_IA_MODEL?.trim() || "claude-sonnet-5-5"; return w in PRICES ? w : "claude-sonnet-5-5"; };

/** Um turno com ferramentas (até 6 rodadas). Devolve o texto final. */
export async function turnoAssistente(apiKey: string, historico: Fala[], entrada: string, now: number, extra = ""): Promise<{ texto: string; usd: number; tokens: number }> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1 });
  const messages: any[] = [];
  for (const f of historico) { const role = f.de === "kaue" ? "user" : "assistant"; if (messages.at(-1)?.role === role) messages.at(-1).content += `\n${f.texto}`; else messages.push({ role, content: f.texto }); }
  if (messages[0]?.role === "assistant") messages.shift();
  if (messages.at(-1)?.role === "user") messages.at(-1).content += `\n${entrada}`; else messages.push({ role: "user", content: entrada });
  const model = modelo(), pr = PRICES[model];
  const idsOk = new Set<string>((await alertasRecentes(now)).map((a) => a.lead_id));
  let usd = 0, tokens = 0, texto = "";
  for (let i = 0; i < 6; i++) {
    const r: any = await client.messages.create({ model, max_tokens: 1500, system: SISTEMA(brHora(now), extra), tools: FERRAMENTAS, messages });
    const u = r?.usage || {};
    tokens += (u.input_tokens || 0) + (u.output_tokens || 0);
    usd += ((u.input_tokens || 0) * pr[0] + (u.output_tokens || 0) * pr[1]) / 1e6;
    texto = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
    const usos = r.content.filter((b: any) => b.type === "tool_use");
    if (!usos.length || r.stop_reason !== "tool_use") break;
    messages.push({ role: "assistant", content: r.content });
    const resultados = [];
    for (const t of usos) resultados.push({ type: "tool_result", tool_use_id: t.id, content: (await rodarFerramenta(t.name, t.input, now, idsOk)).slice(0, 16_000) });
    messages.push({ role: "user", content: resultados });
  }
  try { await import("./sdrCustos").then((c) => c.registrarUsoIa("operador", tokens, usd, now)); } catch { /* estatística */ }
  return { texto: texto.slice(0, 3000), usd, tokens };
}

/** Conversa com o Kaue (substitui o operador antigo de resposta única). */
export async function conversarComDono(body: string, now: number, numero: string, inst: string, apiKey: string): Promise<{ ok: boolean; summary: string }> {
  const iso = new Date(now).toISOString();
  const hist = (await readCfg<Fala[]>(OPERADOR_CONVERSA_KEY, [])).filter((f) => now - Date.parse(f.at) < 24 * 3600_000).slice(-20);
  const guardar = (resp: string) => writeCfg(OPERADOR_CONVERSA_KEY, [...hist, { de: "kaue", texto: String(body).slice(0, 1500), at: iso }, { de: "sistema", texto: resp.slice(0, 2000), at: new Date(now + 1).toISOString() }].slice(-24));
  const responder = async (txt: string, summary: string) => { const o = await enviarTexto(inst, numero, txt); await guardar(txt); return { ok: o.ok, summary: o.ok ? summary : `assistente: não enviado (${o.error})` }; };
  const { ehConfirmacao } = await import("./sdrOperador");
  const pend = await readCfg<{ acoes: any[]; at: string } | null>(OPERADOR_PENDENTE_KEY, null);
  const conf = ehConfirmacao(body);
  if (pend && now - Date.parse(pend.at) < 30 * 60_000 && conf) {
    await writeCfg(OPERADOR_PENDENTE_KEY, null);
    if (conf === "nao") return responder("beleza, não fiz nada", "assistente: ação cancelada");
    const out: string[] = [];
    for (const a of pend.acoes) {
      if (a.tipo === "reativacao") {
        const rc = await readCfg<any>("sdr_reativacao_cfg", { porDia: 40, hora: "18:30" });
        await writeCfg("sdr_reativacao_cfg", { ...rc, ativa: !!a.ativa, ...(Number(a.porDia) > 0 ? { porDia: Math.min(150, Number(a.porDia)) } : {}) });
        out.push(a.ativa ? `reativação ligada (${Number(a.porDia) || rc.porDia || 40}/dia às ${rc.hora || "18:30"})` : "reativação desligada");
      } else out.push(...(await executarAcoes([a], now)));
    }
    return responder(out.join("\n") || "feito", `assistente: ${out.join("; ")}`);
  }
  const t = await turnoAssistente(apiKey, hist, String(body).slice(0, 1500), now);
  return responder(t.texto || "recebi, mas me enrolei aqui pra responder. manda de novo?", "assistente: respondido");
}

/* ---------- proativo: bom dia e checagem da tarde ---------- */
export const ASSISTENTE_KEY = "sdr_assistente";
type AssistenteCfg = { ativo: boolean; manha: string; tarde: string; feito?: Record<string, string> };
const PADRAO: AssistenteCfg = { ativo: true, manha: "08:20", tarde: "14:10" };

export async function assistenteProativo(now = Date.now()): Promise<string> {
  const cfg = { ...PADRAO, ...(await readCfg<Partial<AssistenteCfg>>(ASSISTENTE_KEY, {})) } as AssistenteCfg;
  if (!cfg.ativo) return "";
  const numero = alertaNumero(), inst = alertaInstance(), apiKey = sdrApiKey();
  if (!numero || !inst || !evoCfg() || !apiKey) return "";
  const p = new Date(now - BR), dia = brData(now), min = p.getUTCHours() * 60 + p.getUTCMinutes();
  const slot = (["manha", "tarde"] as const).find((s) => { const [h, m] = cfg[s].split(":").map(Number); return min >= h * 60 + m && min < h * 60 + m + 50 && cfg.feito?.[s] !== dia; });
  if (!slot) return "";
  await writeCfg(ASSISTENTE_KEY, { ...cfg, feito: { ...(cfg.feito || {}), [slot]: dia } });
  const pedido = slot === "manha"
    ? "[MENSAGEM AUTOMÁTICA DE BOM DIA, não foi o Kaue que escreveu] Monte o bom dia do Kaue: olhe a agenda de hoje (conflitos e reuniões com lead), o gasto de ontem no Meta e o custo por lead, as conversas paradas e os alertas de ligação. Mande UMA mensagem curta com o que importa hoje e uma sugestão concreta (ou uma cobrança, se ele deixou algo pendente). Se não houver nada relevante, ainda assim um bom dia curto com o número principal."
    : "[CHECAGEM AUTOMÁTICA DA TARDE, não foi o Kaue que escreveu] Olhe o gasto de hoje no Meta, conversas paradas e leads quentes sem resposta, alertas de ligação sem registro e a agenda do resto do dia. Só mande algo se houver um ponto que peça ação dele ou uma oportunidade clara; nesse caso, uma mensagem curta com o ponto e a sugestão. Se não houver nada que valha interromper, responda exatamente NADA.";
  const hist = (await readCfg<Fala[]>(OPERADOR_CONVERSA_KEY, [])).filter((f) => now - Date.parse(f.at) < 24 * 3600_000).slice(-10);
  const t = await turnoAssistente(apiKey, hist, pedido, now);
  if (!t.texto || /^nada\.?$/i.test(t.texto.trim())) return `assistente: ${slot} sem nada a dizer`;
  const o = await enviarTexto(inst, numero, t.texto);
  if (o.ok) await writeCfg(OPERADOR_CONVERSA_KEY, [...hist, { de: "sistema", texto: t.texto.slice(0, 2000), at: new Date(now).toISOString() }].slice(-24));
  return o.ok ? `assistente: ${slot} enviado` : `assistente: ${slot} não enviado`;
}
