/**
 * Visão geral da Operação SDR · IA (27/11): status do sistema, KPIs do período, funil, próximas ligações,
 * checklist da estreia e o log do que aconteceu. Só lê o banco do painel (e o estado do número no Evolution):
 * nenhuma chamada ao DataCrazy, para respeitar o limite do CRM.
 */
import { supabase } from "../config/supabase";
import { readCfg } from "./comercialData";
import { phoneKey } from "./comercialSync";
import { SDR_IA_CFG_KEY, SDR_IA_USO_KEY, IA_CFG_PADRAO, cleanIaCfg, type IaCfg } from "./sdrIa";
import { SDR_IA_LOG_KEY, type IaLog } from "./sdrIaRunner";
import { NOME_TRILHA, CATEGORIAS_SAIDA, PASSOS_TRILHA, PASSO_AULA, PASSOS_POS, resultadosPorTrilha, type Trilha } from "./sdrTrilhas";

export const SDR_IA_USO_MES_KEY = "sdr_ia_uso_mes";
export type UsoMes = Record<string, { tokens: number; usd: number; respostas: number }>;

const DIA = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
/** "2000-01-01": registro de aviso da IA sem quiz (não é lead do quiz). */
const SEM_QUIZ = (s: string | null | undefined) => !s || s.startsWith("2000-");

export type Evento = { at: string; tipo: "quiz" | "alerta" | "ia" | "lead" | "ligacao" | "trilha" | "saida" | "voce" | "erro"; nome: string; texto: string; leadId?: string | null };
export type ItemCheck = { id: string; titulo: string; ok: boolean | null; detalhe: string };

type Alerta = { lead_id: string; lead_name: string | null; revenue: string | null; alerta: boolean; created_at: string; sent_at: string | null; error: string | null; codigo: string | null };
type LinhaTrilha = { lead_id: string; nome: string | null; phone_key: string | null; trilha: Trilha; entrou_em: string; saiu_em: string | null; motivo_saida: string | null; pausado_em: string | null; retomado_em: string | null; enviados: any[] | null };
type Agenda = { id: number; lead_id: string; lead_name: string | null; at: string; status: string; source: string | null; created_by: string | null; created_at: string; note?: string | null };
const ehMeetAg = (g: Agenda) => /^Google Meet/i.test(String(g.note || ""));
type Msg = { phone_key: string; lead_id: string | null; from_me: boolean; source: string; at: string };
type Nota = { lead_id: string; body: string; created_at: string };

/** Funil do período a partir das linhas já filtradas (sem os telefones de teste, quando pedido). */
export function montarFunil(a: { quiz: Alerta[]; msgs: Msg[]; agenda: Agenda[]; notas: Nota[]; trilhas: LinhaTrilha[] }) {
  const ids = new Set(a.quiz.map((x) => x.lead_id));
  const responderam = new Set(a.msgs.filter((m) => !m.from_me && m.lead_id && ids.has(m.lead_id)).map((m) => m.lead_id!));
  const marcaram = new Set(a.agenda.filter((x) => ids.has(x.lead_id)).map((x) => x.lead_id));
  const falaram = new Set([...a.notas.filter((n) => /^Liga[cç][aã]o \(Kaue\): (?!n[aã]o atendeu)/i.test(n.body)).map((n) => n.lead_id), ...a.trilhas.filter((t) => /falou por telefone|falou com o time/i.test(t.motivo_saida || "")).map((t) => t.lead_id)].filter((id) => ids.has(id)));
  const compraram = new Set(a.trilhas.filter((t) => /comprou/i.test(t.motivo_saida || "") && ids.has(t.lead_id)).map((t) => t.lead_id));
  return [
    { etapa: "Preencheram o quiz", n: ids.size },
    { etapa: "Responderam no WhatsApp", n: responderam.size },
    { etapa: "Ligação marcada", n: marcaram.size },
    { etapa: "Falaram por telefone", n: falaram.size },
    { etapa: "Compraram", n: compraram.size },
  ];
}

/** Mediana, em segundos, entre a mensagem do lead e a resposta da IA logo depois. */
export function tempoResposta(msgs: Msg[]): number | null {
  const porTel = new Map<string, Msg[]>();
  for (const m of msgs) porTel.set(m.phone_key, [...(porTel.get(m.phone_key) || []), m]);
  const ts: number[] = [];
  for (const ms of porTel.values()) {
    const ord = ms.sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
    for (let i = 1; i < ord.length; i++) if (ord[i].source === "ia" && !ord[i - 1].from_me) ts.push((Date.parse(ord[i].at) - Date.parse(ord[i - 1].at)) / 1000);
  }
  if (!ts.length) return null;
  ts.sort((x, y) => x - y);
  return Math.round(ts[Math.floor(ts.length / 2)]);
}

const titulo = (cod: string) => [...PASSOS_TRILHA, PASSO_AULA, ...PASSOS_POS].find((p) => p.cod === cod)?.titulo || cod;
const corta = (t: string, n = 140) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/** Log único do que aconteceu, do mais novo para o mais antigo. */
export function montarLog(a: { alertas: Alerta[]; iaLog: IaLog[]; agenda: Agenda[]; trilhas: LinhaTrilha[]; notas: Nota[] }, desde: number, max = 80): Evento[] {
  const ev: Evento[] = [];
  for (const x of a.alertas) {
    if (!SEM_QUIZ(x.created_at)) ev.push({ at: x.created_at, tipo: "quiz", nome: x.lead_name || "Lead", leadId: x.lead_id, texto: `Preencheu o quiz · ${x.revenue || "faturamento em branco"}${x.alerta ? ` · alerta #${x.codigo || "----"}` : ""}` });
    if (x.sent_at) ev.push({ at: x.sent_at, tipo: "alerta", nome: x.lead_name || "Lead", leadId: x.lead_id, texto: `Aviso enviado no seu WhatsApp · #${x.codigo || "----"}` });
    if (x.error) ev.push({ at: x.sent_at || x.created_at, tipo: "erro", nome: x.lead_name || "Lead", leadId: x.lead_id, texto: `Alerta não saiu: ${corta(x.error, 80)}` });
  }
  for (const l of a.iaLog) {
    ev.push({ at: l.at, tipo: l.erro ? "erro" : "ia", nome: l.nome, leadId: l.leadId?.startsWith("tel:") ? null : l.leadId, texto: l.erro ? `IA não respondeu: ${corta(l.erro, 90)}` : `IA: “${corta(l.ia, 150)}”${l.bloqueada ? " · filtro de segurança ajustou" : ""}${l.ligacao ? ` · marcou ${l.ligacao}` : ""}` });
    if (l.lead) ev.push({ at: iso(Date.parse(l.at) - 1000), tipo: "lead", nome: l.nome, leadId: l.leadId?.startsWith("tel:") ? null : l.leadId, texto: `Lead: “${corta(l.lead, 150)}”` });
  }
  for (const g of a.agenda) ev.push({ at: g.created_at, tipo: "ligacao", nome: g.lead_name || "Lead", leadId: g.lead_id, texto: `${ehMeetAg(g) ? "Reunião (Meet)" : "Ligação"} ${g.status === "cancelada" ? "cancelada" : g.status === "remarcada" ? "remarcada" : "marcada"} para ${new Date(g.at).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}${g.created_by ? ` · por ${/^ia$/i.test(g.created_by) ? "IA" : g.created_by}` : ""}` });
  for (const t of a.trilhas) {
    for (const e of t.enviados || []) if (e?.at) ev.push({ at: e.at, tipo: e.erro ? "erro" : "trilha", nome: t.nome || "Lead", leadId: t.lead_id, texto: `${NOME_TRILHA[t.trilha]} · ${e.cod} ${titulo(e.cod)} · ${e.pulado ? "pulado" : e.erro ? `erro: ${corta(String(e.erro), 60)}` : e.modo === "real" ? "enviado" : "simulado"}` });
    if (t.pausado_em) ev.push({ at: t.pausado_em, tipo: "trilha", nome: t.nome || "Lead", leadId: t.lead_id, texto: `${NOME_TRILHA[t.trilha]} · pausou: o lead respondeu e a IA conversa` });
    if (t.saiu_em) ev.push({ at: t.saiu_em, tipo: "saida", nome: t.nome || "Lead", leadId: t.lead_id, texto: `Saiu da trilha ${NOME_TRILHA[t.trilha]}: ${t.motivo_saida || "sem motivo"}` });
  }
  for (const n of a.notas) ev.push({ at: n.created_at, tipo: "voce", nome: "", leadId: n.lead_id, texto: corta(n.body, 160) });
  return ev.filter((e) => Date.parse(e.at) >= desde).sort((x, y) => Date.parse(y.at) - Date.parse(x.at)).slice(0, max);
}

export async function painelSdr(dias: number, comTestes: boolean, estadoNumero: () => Promise<string>, now = Date.now()) {
  dias = [1, 7, 30, 90].includes(dias) ? dias : 7;
  const desde = now - dias * DIA, desdeIso = iso(desde);
  const iaCfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  const { trilhasCfg, gastoDoMes, GRUPO_KEY, VIGIA_KEY } = await import("./sdrTrilhasRunner");
  const tCfg = await trilhasCfg();
  const testesTel = new Set([...iaCfg.telefonesTeste, ...tCfg.soTelefones].map((t) => phoneKey(t)).filter(Boolean) as string[]);
  const fim8 = (t: string | null | undefined) => String(t || "").replace(/\D/g, "").slice(-8);
  const testes8 = new Set([...testesTel].map(fim8));

  const [alertasR, trilhasR, agendaR, msgsR, notasR, proximasR, iaLog, usoDia, usoMes, grupo, vigia, estado] = await Promise.all([
    supabase.from("sdr_alertas_ligacao").select("lead_id, lead_name, revenue, alerta, created_at, sent_at, error, codigo").or(`created_at.gte.${desdeIso},sent_at.gte.${desdeIso}`).limit(2000),
    supabase.from("sdr_trilhas").select("lead_id, nome, phone_key, trilha, entrou_em, saiu_em, motivo_saida, pausado_em, retomado_em, enviados").or(`entrou_em.gte.${desdeIso},saiu_em.is.null`).limit(3000),
    supabase.from("sdr_agenda").select("id, lead_id, lead_name, at, status, source, created_by, created_at, note").gte("created_at", desdeIso).order("created_at", { ascending: false }).limit(1000),
    supabase.from("sdr_wa_messages").select("phone_key, lead_id, from_me, source, at").gte("at", desdeIso).order("at", { ascending: true }).limit(8000),
    supabase.from("sdr_lead_notas").select("lead_id, body, created_at").like("author", "Kaue%").gte("created_at", desdeIso).limit(1000),
    supabase.from("sdr_agenda").select("id, lead_id, lead_name, at, status, source, created_by, created_at, note").eq("status", "agendada").gte("at", iso(now - 2 * 3600_000)).order("at", { ascending: true }).limit(12),
    readCfg<IaLog[]>(SDR_IA_LOG_KEY, []),
    readCfg<{ dia: string; tokens: number; usd: number }>(SDR_IA_USO_KEY, { dia: "", tokens: 0, usd: 0 }),
    readCfg<UsoMes>(SDR_IA_USO_MES_KEY, {}),
    readCfg<any>(GRUPO_KEY, null),
    readCfg<{ caiuEm: string | null }>(VIGIA_KEY, { caiuEm: null }),
    estadoNumero().catch(() => "erro"),
  ]);

  // Telefone de teste: pelos 8 últimos dígitos (o mesmo lead pode ter o telefone com ou sem 9).
  const trilhasTodas = (trilhasR.data || []) as LinhaTrilha[];
  const { data: leadsTel } = await supabase.from("crm_leads").select("id, phone_key").in("id", [...new Set([...(alertasR.data || []).map((x: any) => x.lead_id), ...((agendaR.data || []) as Agenda[]).map((x) => x.lead_id)])].slice(0, 900));
  const telDoLead = new Map<string, string>(((leadsTel || []) as any[]).map((l) => [String(l.id), String(l.phone_key || "")]));
  for (const t of trilhasTodas) if (t.phone_key) telDoLead.set(t.lead_id, t.phone_key);
  // Teste: telefone de teste OU nome com "teste"/"simulação" (lead de teste apagado do CRM perde o telefone, mas o nome fica nos registros).
  const nomeTeste = (n?: string | null) => /\bteste\b|simula[cç][aã]o|simulacao|simulacoa/i.test(String(n || ""));
  const ehTeste = (leadId: string | null | undefined, tel?: string | null, nome?: string | null) => nomeTeste(nome) || testes8.has(fim8(tel || (leadId ? telDoLead.get(leadId) : "")));
  const ok = <T,>(rows: T[], f: (r: T) => boolean) => (comTestes ? rows : rows.filter((r) => !f(r)));

  const alertas = ok((alertasR.data || []) as Alerta[], (x) => ehTeste(x.lead_id, null, (x as any).lead_name));
  const quiz = alertas.filter((x) => !SEM_QUIZ(x.created_at) && Date.parse(x.created_at) >= desde);
  const trilhas = ok(trilhasTodas, (x) => ehTeste(x.lead_id, x.phone_key, (x as any).nome));
  const trilhasPeriodo = trilhas.filter((t) => Date.parse(t.entrou_em) >= desde);
  const agenda = ok((agendaR.data || []) as Agenda[], (x) => ehTeste(x.lead_id, null, x.lead_name));
  const msgs = ok((msgsR.data || []) as Msg[], (x) => testes8.has(fim8(x.phone_key)));
  const notas = ok((notasR.data || []) as Nota[], (x) => ehTeste(x.lead_id));
  const iaLogP = ok((iaLog || []).filter((l) => Date.parse(l.at) >= desde), (l) => (l.leadId?.startsWith("tel:") ? true : ehTeste(l.leadId, null, l.nome)));

  const respostasIa = msgs.filter((m) => m.source === "ia");
  const conversasIa = new Set(respostasIa.map((m) => m.phone_key));
  const leadsFalaram = new Set(msgs.filter((m) => !m.from_me).map((m) => m.phone_key));
  const qualificados = quiz.filter((x) => x.alerta);
  const falei = notas.filter((n) => /^Liga[cç][aã]o \(Kaue\): (?!n[aã]o atendeu)/i.test(n.body)).length;
  const naoAtendeu = notas.filter((n) => /^Liga[cç][aã]o \(Kaue\): n[aã]o atendeu/i.test(n.body)).length;
  const porIa = agenda.filter((g) => /^ia$/i.test(g.created_by || "") || g.source === "ia");
  const mes = new Date(now - 3 * 3600_000).toISOString().slice(0, 7);
  const usoHoje = usoDia.dia === new Date(now - 3 * 3600_000).toISOString().slice(0, 10) ? usoDia : { tokens: 0, usd: 0 };
  const gasto = await gastoDoMes(tCfg, now).catch(() => ({ envios: 0, gasto: 0 }));
  const ativos = trilhas.filter((t) => !t.saiu_em);

  const kpis = {
    quiz: quiz.length,
    qualificados: qualificados.length,
    porTrilha: (["publicidade", "comunidade", "curso"] as Trilha[]).map((t) => ({ trilha: t, nome: NOME_TRILHA[t], n: trilhasPeriodo.filter((x) => x.trilha === t).length })),
    alertasEnviados: alertas.filter((x) => x.alerta && x.sent_at && Date.parse(x.sent_at) >= desde).length,
    alertasPendentes: alertas.filter((x) => x.alerta && !x.sent_at && !x.error && !SEM_QUIZ(x.created_at)).length,
    alertasErro: alertas.filter((x) => x.error && Date.parse(x.sent_at || x.created_at) >= desde).length,
    falei, naoAtendeu,
    ligacoesMarcadas: new Set(agenda.filter((g) => g.status !== "cancelada").map((g) => g.lead_id)).size,
    ligacoesPelaIa: new Set(porIa.map((g) => g.lead_id)).size,
    reunioesMeet: new Set(agenda.filter((g) => g.status !== "cancelada" && ehMeetAg(g)).map((g) => g.lead_id)).size,
    reunioesLigacao: new Set(agenda.filter((g) => g.status !== "cancelada" && !ehMeetAg(g)).map((g) => g.lead_id)).size,
    conversasIa: conversasIa.size,
    respostasIa: respostasIa.length,
    leadsQueFalaram: leadsFalaram.size,
    tempoRespostaSeg: tempoResposta(msgs),
    bloqueadas: iaLogP.filter((l) => l.bloqueada).length,
    errosIa: iaLogP.filter((l) => l.erro).length,
    trilhaAtivos: ativos.filter((t) => !t.pausado_em).length,
    trilhaPausados: ativos.filter((t) => t.pausado_em).length,
    compras: trilhas.filter((t) => /comprou/i.test(t.motivo_saida || "") && t.saiu_em && Date.parse(t.saiu_em) >= desde).length,
    custoIaHoje: usoHoje.usd, tokensHoje: usoHoje.tokens, tetoTokensDia: iaCfg.tetoTokensDia,
    custoIaMes: usoMes[mes]?.usd ?? null, respostasIaMes: usoMes[mes]?.respostas ?? null,
    gastoTemplatesMes: gasto.gasto, enviosTemplatesMes: gasto.envios, tetoTemplatesMes: tCfg.orcamentoMes,
  };

  const saidas = Object.fromEntries([...CATEGORIAS_SAIDA.map(([n]) => [n, 0]), ["Outro", 0]]) as Record<string, number>;
  for (const t of trilhas.filter((x) => x.saiu_em && Date.parse(x.saiu_em) >= desde)) { const c = CATEGORIAS_SAIDA.find(([, re]) => re.test(t.motivo_saida || "")); saidas[c ? c[0] : "Outro"]++; }

  const estadoNumero2 = estado === "open" ? "conectado" : estado;
  const real = process.env.SDR_TRILHAS_REAL?.trim() === "true";
  const checklist: ItemCheck[] = [
    { id: "numero", titulo: "Número do atendimento conectado", ok: estado === "open", detalhe: estado === "open" ? "MM ATENDIMENTO conectado no Evolution." : `Estado: ${estadoNumero2}. Reconecte na aba IA (QR Code).` },
    { id: "alerta", titulo: "Alerta de ligação no seu WhatsApp", ok: !!process.env.SDR_ALERTA_NUMERO?.trim(), detalhe: "Lead de R$ 30 mil+ chega com código; responda \"#### falei + resumo\" ou \"#### não atendeu\"." },
    { id: "templates", titulo: "Templates aprovados na Meta", ok: true, detalhe: "Os 23 da cadência aprovados. P5, P6, M1 e R1 oferecem a análise por Google Meet (quem já está na cadência)." },
    { id: "fluxos", titulo: "Fluxo dos templates no DataCrazy ligado", ok: true, detalhe: "Fluxo \"Trilhas · templates (painel)\" ligado em 29/11: a tag \"Trilha X\" dispara o template do passo. Os fluxos antigos (1º contato v4, Cadência D1-D7, convites da aula) estão desligados." },
    { id: "real", titulo: "Trilhas em envio real", ok: tCfg.modo === "real" && real, detalhe: tCfg.modo === "real" ? "Enviando de verdade." : real ? "Liberado: troque para envio real na aba Trilhas." : "Em simulação até os fluxos estarem prontos." },
    { id: "ia", titulo: "IA respondendo todos os leads", ok: iaCfg.ativa && iaCfg.escopo !== "teste", detalhe: !iaCfg.ativa ? "IA desligada." : iaCfg.escopo === "teste" ? "Só responde os telefones de teste. Libere na aba IA na estreia." : "Respondendo todos." },
    { id: "tema", titulo: "Tema da aula desta semana", ok: !!tCfg.aulaTema?.trim(), detalhe: tCfg.aulaTema?.trim() ? `"${tCfg.aulaTema}" às ${tCfg.aulaHora}.` : "Vazio: o C3 e o convite da aula não saem. Preencha na aba Trilhas (a rotina de quarta preenche pela planilha)." },
    { id: "grupo", titulo: "Leitura do grupo da comunidade", ok: !!grupo && !grupo.erro, detalhe: grupo?.erro ? "Número dos grupos (MM GROUPS) desconectado: quem entra no grupo não sai sozinho da trilha." : grupo ? `${grupo.telefones} pessoas no grupo.` : "Ainda não lido." },
    { id: "teto", titulo: "Teto do mês dos templates", ok: tCfg.orcamentoMes > 0, detalhe: `R$ ${tCfg.orcamentoMes.toLocaleString("pt-BR")} · gasto R$ ${gasto.gasto.toFixed(2).replace(".", ",")}.` },
  ];

  const log = montarLog({ alertas, iaLog: iaLogP, agenda, trilhas, notas }, desde);
  const proximas = ((proximasR.data || []) as Agenda[]).filter((g) => comTestes || !ehTeste(g.lead_id, null, g.lead_name)).map((g) => ({ id: g.id, leadId: g.lead_id, nome: g.lead_name, at: g.at, meet: ehMeetAg(g), link: /https:\/\/meet\.google\.com\/[a-z0-9-]+/i.exec(String(g.note || ""))?.[0] || null, porIa: /^ia$/i.test(g.created_by || "") || g.source === "ia" }));

  return {
    dias, comTestes, geradoEm: iso(now),
    status: {
      ia: { ativa: iaCfg.ativa, escopo: iaCfg.escopo, horario: iaCfg.horario },
      trilhas: { ativa: tCfg.ativa, modo: tCfg.modo, realLiberado: real },
      numero: estadoNumero2, numeroCaiuEm: vigia?.caiuEm || null,
      grupo: grupo ? { ok: !grupo.erro, telefones: grupo.telefones, at: grupo.at } : null,
    },
    kpis, saidas,
    funil: montarFunil({ quiz, msgs, agenda, notas, trilhas }),
    resultados: resultadosPorTrilha(trilhasPeriodo as any, tCfg.custo),
    proximas, checklist, log,
    testesOcultos: comTestes ? 0 : new Set([...(alertasR.data || []).filter((x: any) => ehTeste(x.lead_id)).map((x: any) => x.lead_id), ...trilhasTodas.filter((x) => ehTeste(x.lead_id, x.phone_key)).map((x) => x.lead_id)]).size,
  };
}
