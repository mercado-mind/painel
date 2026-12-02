/**
 * Relatório do dono (02/12): os números do comercial pelo WhatsApp do Kaue.
 * - Pedido a qualquer hora ("relatório", "resumo da semana", "como foi ontem?") ou pergunta solta ("quanto gastei de tráfego no mês?").
 * - Fechamento do dia, todo dia no horário configurado (padrão 19h30), só se teve movimento.
 * Só lê o banco e manda para o número do dono (instância de alertas). Não mexe no atendimento dos leads.
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";
import { faturamentoDoQuiz, cleanIaCfg, SDR_IA_CFG_KEY, IA_CFG_PADRAO, FATURAMENTO_PUBLICIDADE, type IaCfg } from "./sdrIa";
import { alertaInstance, alertaNumero, enviarTexto, evoCfg } from "./sdrEvolution";

const BR = 3 * 3600_000, DIA = 86_400_000;
export const diaBr = (t: number) => new Date(t - BR).toISOString().slice(0, 10);
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const fim8 = (s: string | null | undefined) => String(s || "").replace(/\D/g, "").slice(-8);
const ehTesteNome = (n: string | null | undefined) => /\bteste\b|simula/i.test(String(n || ""));

export type Periodo = { de: string; ate: string; titulo: string };
/** "hoje", "ontem", "semana" (7 dias), "mês" (desde o dia 1), "últimos N dias". Padrão: hoje. */
export function periodoDoTexto(txt: string, now = Date.now()): Periodo {
  const t = String(txt || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const hoje = diaBr(now);
  const n = /(\d{1,2})\s*dias/.exec(t);
  if (n) { const k = Math.min(90, Math.max(1, Number(n[1]))); return { de: diaBr(now - (k - 1) * DIA), ate: hoje, titulo: `últimos ${k} dias` }; }
  if (/\bontem\b/.test(t)) { const d = diaBr(now - DIA); return { de: d, ate: d, titulo: `ontem (${ddmm(d)})` }; }
  if (/\bm[eê]s\b|\bmes\b|mensal/.test(t)) {
    if (/passado|anterior/.test(t)) {
      const ini = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`); ini.setUTCMonth(ini.getUTCMonth() - 1);
      const de = ini.toISOString().slice(0, 10), ate = diaBr(Date.parse(`${hoje.slice(0, 7)}-01T12:00:00-03:00`) - DIA);
      return { de, ate, titulo: `mês passado (${ddmm(de)} a ${ddmm(ate)})` };
    }
    return { de: `${hoje.slice(0, 7)}-01`, ate: hoje, titulo: `mês até hoje (${ddmm(`${hoje.slice(0, 7)}-01`)} a ${ddmm(hoje)})` };
  }
  if (/semana/.test(t)) return { de: diaBr(now - 6 * DIA), ate: hoje, titulo: `últimos 7 dias (${ddmm(diaBr(now - 6 * DIA))} a ${ddmm(hoje)})` };
  return { de: hoje, ate: hoje, titulo: `hoje (${ddmm(hoje)})` };
}

export type Relatorio = {
  periodo: Periodo;
  leads: { total: number; anuncio: number; instagram: number; outros: number; qualificados: number };
  trafego: { gasto: number | null; dadosAte: string | null; porLeadAnuncio: number | null; parcialAte?: string | null };
  ia: { conversas: number; responderam: number; respostas: number };
  ligacoes: { falei: number; naoAtendeu: number };
  reunioes: { marcadas: number; porReuniao: number | null };
  vendas: { gestao: number; gestaoValor: number; hubla: number };
  custoSdr: number;
  agora: { conversando: number; naTrilha: number; proximas: { quando: string; nome: string }[] };
};

/** Junta os números do período (Brasília). Telefones de teste e nomes "teste" ficam de fora. */
export async function relatorioDono(p: Periodo, now = Date.now()): Promise<Relatorio> {
  const ini = Date.parse(`${p.de}T00:00:00-03:00`), fim = Date.parse(`${p.ate}T23:59:59.999-03:00`);
  const iIso = new Date(ini).toISOString(), fIso = new Date(fim).toISOString();
  const iaCfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
  const testes = new Set([...(iaCfg.telefonesTeste || []), alertaNumero() || ""].map(fim8).filter((x) => x.length === 8));
  const ehTeste = (nome: string | null | undefined, tel: string | null | undefined) => ehTesteNome(nome) || testes.has(fim8(tel));

  const [leadsR, metaR, ultMetaR, syncR, msgsR, notasR, agR, bizR, trR, hublaR, proxR] = await Promise.all([
    supabase.from("crm_leads").select("id, name, phone_key, source, campaign, ad, revenue").gte("created_at", iIso).lte("created_at", fIso).limit(5000),
    supabase.from("marketing_meta_daily").select("spend").eq("level", "campaign").gte("day", p.de).lte("day", p.ate).limit(5000),
    supabase.from("marketing_meta_daily").select("day").eq("level", "campaign").order("day", { ascending: false }).limit(1),
    supabase.from("marketing_sync_runs").select("finished_at").like("resource_key", "fill:meta:%").eq("status", "complete").order("finished_at", { ascending: false }).limit(1),
    supabase.from("sdr_wa_messages").select("phone_key, from_me, source").gte("at", iIso).lte("at", fIso).limit(10000),
    supabase.from("sdr_lead_notas").select("body").like("author", "Kaue%").gte("created_at", iIso).lte("created_at", fIso).limit(1000),
    supabase.from("sdr_agenda").select("lead_id, lead_name, status").gte("created_at", iIso).lte("created_at", fIso).neq("status", "cancelada").limit(2000),
    supabase.from("crm_businesses").select("lead_name, total").eq("status", "won").gte("last_moved_at", iIso).lte("last_moved_at", fIso).limit(500),
    supabase.from("sdr_trilhas").select("nome, phone_key, saiu_em, motivo_saida, pausado_em").or(`saiu_em.is.null,saiu_em.gte.${iIso}`).limit(5000),
    supabase.from("hubla_webhook_events").select("invoice_status").eq("sandbox", false).eq("invoice_status", "paid").gte("received_at", iIso).lte("received_at", fIso).limit(1000),
    supabase.from("sdr_agenda").select("lead_name, at").eq("status", "agendada").gte("at", new Date(now).toISOString()).order("at", { ascending: true }).limit(3),
  ]);

  const leads = ((leadsR.data || []) as any[]).filter((l) => !ehTeste(l.name, l.phone_key));
  const anuncio = (l: any) => [l.campaign, l.ad].some((x) => x && String(x).trim() && String(x).trim() !== "link_in_bio");
  const insta = (l: any) => /^instagram-kaue/i.test(String(l.source || ""));
  const nInsta = leads.filter(insta).length, nAnuncio = leads.filter((l) => !insta(l) && anuncio(l)).length;
  const qualificados = leads.filter((l) => (faturamentoDoQuiz(l.revenue) ?? 0) >= FATURAMENTO_PUBLICIDADE).length;

  const gasto = metaR.error ? null : Math.round(((metaR.data || []) as any[]).reduce((s, r) => s + Number(r.spend || 0), 0) * 100) / 100;
  const msgs = ((msgsR.data || []) as any[]).filter((m) => !testes.has(fim8(m.phone_key)));
  const ia = msgs.filter((m) => m.source === "ia");
  const notas = (notasR.data || []) as any[];
  const ag = ((agR.data || []) as any[]).filter((g) => !ehTesteNome(g.lead_name));
  const reunioes = new Set(ag.map((g) => g.lead_id)).size;
  const won = ((bizR.data || []) as any[]).filter((b) => !ehTesteNome(b.lead_name));
  const trilhas = ((trR.data || []) as any[]).filter((t) => !ehTeste(t.nome, t.phone_key));
  const comprouTrilha = trilhas.filter((t) => t.saiu_em && Date.parse(t.saiu_em) >= ini && Date.parse(t.saiu_em) <= fim && /comprou/i.test(t.motivo_saida || "")).length;

  let custoSdr = 0;
  try {
    const { relatorioCustos } = await import("./sdrCustos");
    const { trilhasCfg } = await import("./sdrTrilhasRunner");
    custoSdr = (await relatorioCustos(p.de, p.ate, (await trilhasCfg()).custo, (c) => c, now)).totais.total;
  } catch { /* sem custo */ }

  return {
    periodo: p,
    leads: { total: leads.length, anuncio: nAnuncio, instagram: nInsta, outros: leads.length - nAnuncio - nInsta, qualificados },
    trafego: {
      gasto, dadosAte: ((ultMetaR.data || []) as any[])[0]?.day ?? null, porLeadAnuncio: gasto != null && nAnuncio ? Math.round((gasto / nAnuncio) * 100) / 100 : null,
      // O gasto de hoje vem da última leitura da Meta: se foi de manhã, o número de hoje está incompleto.
      parcialAte: (() => { const f = Date.parse(((syncR.data || []) as any[])[0]?.finished_at || ""); return p.ate === diaBr(now) && f && diaBr(f) === p.ate && now - f > 3600_000 ? new Date(f - BR).toISOString().slice(11, 16) : null; })(),
    },
    ia: { conversas: new Set(ia.map((m) => m.phone_key)).size, responderam: new Set(msgs.filter((m) => !m.from_me).map((m) => m.phone_key)).size, respostas: ia.length },
    ligacoes: { falei: notas.filter((n) => /^Liga[cç][aã]o \(Kaue\): (?!n[aã]o atendeu)/i.test(n.body)).length, naoAtendeu: notas.filter((n) => /^Liga[cç][aã]o \(Kaue\): n[aã]o atendeu/i.test(n.body)).length },
    reunioes: { marcadas: reunioes, porReuniao: reunioes && gasto != null ? Math.round(((gasto + custoSdr) / reunioes) * 100) / 100 : null },
    vendas: { gestao: won.length, gestaoValor: Math.round(won.reduce((s, b) => s + Number(b.total || 0), 0) * 100) / 100, hubla: Math.max(((hublaR.data || []) as any[]).length, comprouTrilha) },
    custoSdr,
    agora: {
      conversando: trilhas.filter((t) => !t.saiu_em && t.pausado_em).length,
      naTrilha: trilhas.filter((t) => !t.saiu_em && !t.pausado_em).length,
      proximas: ((proxR.data || []) as any[]).filter((g) => !ehTesteNome(g.lead_name)).map((g) => ({
        quando: `${ddmm(diaBr(Date.parse(g.at)))} ${new Date(Date.parse(g.at) - BR).toISOString().slice(11, 16)}`, nome: String(g.lead_name || "lead").split(" ")[0],
      })),
    },
  };
}

/** Texto curto para o WhatsApp. */
export function textoRelatorio(r: Relatorio, cabeca = "📊 *Relatório"): string {
  const L = r.leads;
  const origem = [L.anuncio && `${L.anuncio} anúncio`, L.instagram && `${L.instagram} Instagram`, L.outros && `${L.outros} outros`].filter(Boolean).join(" · ");
  const trafego = r.trafego.gasto == null ? "sem dado de gasto" : `${brl(r.trafego.gasto)} gastos${r.trafego.porLeadAnuncio != null ? ` · ${brl(r.trafego.porLeadAnuncio)} por lead de anúncio` : ""}${r.trafego.dadosAte && r.trafego.dadosAte < r.periodo.ate ? ` (gasto até ${ddmm(r.trafego.dadosAte)})` : r.trafego.parcialAte ? ` (gasto de hoje só até ${r.trafego.parcialAte}; o dia completo entra amanhã)` : ""}`;
  const vendas = [r.vendas.gestao ? `${r.vendas.gestao} gestão (${brl(r.vendas.gestaoValor)})` : "", r.vendas.hubla ? `${r.vendas.hubla} curso/comunidade` : ""].filter(Boolean).join(" · ") || "nenhuma registrada";
  const prox = r.agora.proximas.length ? r.agora.proximas.map((p) => `${p.quando} ${p.nome}`).join(", ") : "nenhuma marcada";
  return [
    `${cabeca}: ${r.periodo.titulo}*`,
    `*Leads:* ${L.total} novo${L.total === 1 ? "" : "s"}${origem ? ` (${origem})` : ""}${L.qualificados ? ` · ${L.qualificados} com R$ 30 mil+` : ""}`,
    `*Tráfego:* ${trafego}`,
    `*IA:* conversou com ${r.ia.conversas} · ${r.ia.responderam} responderam`,
    `*Ligações:* ${r.ligacoes.falei} falou · ${r.ligacoes.naoAtendeu} não atendeu`,
    `*Reuniões marcadas:* ${r.reunioes.marcadas}${r.reunioes.porReuniao != null ? ` · ${brl(r.reunioes.porReuniao)} por reunião (tráfego + SDR)` : ""}`,
    `*Vendas:* ${vendas}`,
    `*Custo do SDR:* ${brl(r.custoSdr)} (IA + templates)`,
    `*Agora:* ${r.agora.conversando} conversando com a IA · ${r.agora.naTrilha} na cadência · próximas reuniões: ${prox}`,
  ].join("\n");
}

/* ---------- Fechamento do dia ---------- */
export const FECHAMENTO_KEY = "sdr_fechamento_dono";
export type FechamentoCfg = { ativo: boolean; hora: string; ultimo?: string | null };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export async function lerFechamento(): Promise<FechamentoCfg> {
  const c = await readCfg<Partial<FechamentoCfg>>(FECHAMENTO_KEY, {});
  return { ativo: c.ativo !== false, hora: HHMM.test(String(c.hora)) ? String(c.hora) : "19:30", ultimo: c.ultimo ?? null };
}
export async function salvarFechamento(c: Partial<FechamentoCfg>) { await writeCfg(FECHAMENTO_KEY, { ...(await lerFechamento()), ...c }); }

/** Rotina (a cada 15 min): na janela do horário, manda o fechamento do dia uma vez. Dia sem movimento não manda. */
export async function fechamentoDoDia(now = Date.now()): Promise<string> {
  const c = await lerFechamento();
  if (!c.ativo) return "fechamento desligado";
  const hoje = diaBr(now), min = Math.floor((now - Date.parse(`${hoje}T00:00:00-03:00`)) / 60_000);
  const alvo = Number(c.hora.slice(0, 2)) * 60 + Number(c.hora.slice(3));
  if (min < alvo || min >= alvo + 30 || c.ultimo === hoje) return "fechamento: fora da hora";
  const numero = alertaNumero(), inst = alertaInstance();
  if (!numero || !inst || !evoCfg()) return "fechamento: sem número";
  await salvarFechamento({ ultimo: hoje }); // marca antes: duas rodadas na mesma janela não mandam duas vezes
  const r = await relatorioDono({ de: hoje, ate: hoje, titulo: `hoje (${ddmm(hoje)})` }, now);
  if (!r.leads.total && !r.ia.conversas && !r.reunioes.marcadas && !r.vendas.gestao && !r.vendas.hubla) return "fechamento: dia sem movimento";
  const texto = `${textoRelatorio(r, "🌙 *Fechamento do dia")}\n\n_Peça "relatório da semana", "do mês" ou pergunte qualquer número. "Desliga fechamento" para parar._`;
  const o = await enviarTexto(inst, numero, texto);
  return o.ok ? "fechamento enviado" : `fechamento não saiu (${o.error})`;
}

/** Comandos do dono sobre relatório. null = não é comando de relatório (segue para a IA do operador). */
export async function comandoRelatorio(body: string, now = Date.now()): Promise<string | null> {
  const t = String(body || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  if (/^(desliga(r)?|para(r)?|pausa(r)?|cancela(r)?) (o )?fechamento\b/.test(t)) { await salvarFechamento({ ativo: false }); return "Feito: fechamento do dia desligado. \"Liga fechamento\" para voltar."; }
  const hora = /fechamento\s+(?:as|às|a)?\s*(\d{1,2})(?:[:h](\d{2}))?\s*h?/.exec(t);
  if (/^(liga(r)?|ativa(r)?|volta(r)?) (o )?fechamento\b/.test(t) || (hora && /^(muda|mudar|coloca|colocar|fechamento)/.test(t))) {
    const h = hora ? `${String(Math.min(23, Number(hora[1]))).padStart(2, "0")}:${hora[2] || "00"}` : undefined;
    await salvarFechamento({ ativo: true, ...(h && HHMM.test(h) ? { hora: h } : {}) });
    const c = await lerFechamento();
    return `Feito: fechamento do dia ligado, todo dia às ${c.hora}.`;
  }
  if (/^(relatorio|resumo|fechamento|numeros|balanco|metricas|report)\b|^(me )?(manda|mande|passa|quero)( o| um)? (relatorio|resumo|fechamento|numeros)|^como (foi|foram|ta|esta|estao) (o |a |as |os )?(dia|hoje|ontem|semana|mes|numeros|vendas)\b/.test(t)) {
    return textoRelatorio(await relatorioDono(periodoDoTexto(t, now), now), "📊 *Relatório");
  }
  return null;
}

/** Números para a IA do operador responder perguntas soltas ("quanto gastei de tráfego na semana?"). */
export async function numerosParaIa(now = Date.now()): Promise<string> {
  const ps = [periodoDoTexto("hoje", now), periodoDoTexto("semana", now), periodoDoTexto("mes", now)];
  const rs = await Promise.all(ps.map((p) => relatorioDono(p, now).catch(() => null)));
  return rs.filter(Boolean).map((r) => textoRelatorio(r!, "•").replace(/\*/g, "")).join("\n\n");
}
