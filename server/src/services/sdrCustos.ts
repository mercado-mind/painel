/**
 * Custos da operação SDR (02/12): o que a IA e os templates gastaram, dia a dia.
 * IA: registrada a cada chamada (resposta, retomada, conversa com o dono, simulador), em US$.
 * Templates: contados direto do histórico das trilhas (cada envio real sem erro × custo do template).
 */
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "./comercialData";

export const SDR_IA_USO_DIAS_KEY = "sdr_ia_uso_dias";
export type TipoUso = "resposta" | "retomada" | "operador" | "simulador" | "audio";
export type UsoDia = { tokens: number; usd: number } & Partial<Record<TipoUso, number>> & { usdPorTipo?: Partial<Record<TipoUso, number>> };

/** Dia em São Paulo (YYYY-MM-DD). */
export const diaSp = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);

/** Soma uma chamada no registro do dia. Nunca derruba quem chamou. */
export async function registrarUsoIa(tipo: TipoUso, tokens: number, usd: number, now = Date.now()): Promise<void> {
  try {
    const dia = diaSp(now);
    const tudo = await readCfg<Record<string, UsoDia>>(SDR_IA_USO_DIAS_KEY, {});
    const d: UsoDia = tudo[dia] || { tokens: 0, usd: 0 };
    const pt = { ...(d.usdPorTipo || {}) };
    pt[tipo] = Math.round(((pt[tipo] || 0) + (usd || 0)) * 1e6) / 1e6;
    tudo[dia] = { ...d, tokens: d.tokens + (tokens || 0), usd: Math.round((d.usd + (usd || 0)) * 1e6) / 1e6, [tipo]: (d[tipo] || 0) + 1, usdPorTipo: pt };
    for (const k of Object.keys(tudo).sort().slice(0, -400)) delete tudo[k];
    await writeCfg(SDR_IA_USO_DIAS_KEY, tudo);
  } catch { /* só estatística */ }
}

export const USD_BRL = 5.4;
type Envio = { cod: string; at: string; modo?: string; erro?: string | null; pulado?: boolean };

/** Relatório de custos entre duas datas (YYYY-MM-DD, inclusivas, horário de SP). */
export async function relatorioCustos(de: string, ate: string, custoTemplate: number, titulo: (cod: string) => string, now = Date.now()) {
  const ini = Date.parse(`${de}T00:00:00-03:00`), fim = Date.parse(`${ate}T23:59:59.999-03:00`);
  const dias: string[] = [];
  for (let t = ini; t <= fim && dias.length < 400; t += 86_400_000) dias.push(diaSp(t + 3 * 3600_000));
  const base = Object.fromEntries(dias.map((d) => [d, { dia: d, templates: 0, envios: 0, ia: 0, respostas: 0, retomadas: 0, outrasIa: 0 }]));

  // Templates: envios reais sem erro (o plano B "B0" é mensagem comum, não template pago).
  const { data: tr } = await supabase.from("sdr_trilhas").select("lead_id, trilha, enviados").gte("updated_at", new Date(ini - 1).toISOString()).limit(5000);
  const porPasso = new Map<string, { cod: string; titulo: string; trilha: string; envios: number; custo: number }>();
  const porTrilha = new Map<string, { trilha: string; envios: number; custo: number; leads: Set<string> }>();
  for (const l of (tr || []) as { lead_id: string; trilha: string; enviados: Envio[] | null }[]) {
    for (const e of l.enviados || []) {
      const t = Date.parse(e.at);
      if (e.modo !== "real" || e.erro || e.pulado || e.cod === "B0" || e.cod === "A1h" || !(t >= ini && t <= fim)) continue;
      const b = base[diaSp(t)];
      if (b) { b.envios++; b.templates = Math.round((b.templates + custoTemplate) * 100) / 100; }
      const p = porPasso.get(e.cod) || { cod: e.cod, titulo: titulo(e.cod), trilha: l.trilha, envios: 0, custo: 0 };
      p.envios++; p.custo = Math.round(p.envios * custoTemplate * 100) / 100; porPasso.set(e.cod, p);
      const q = porTrilha.get(l.trilha) || { trilha: l.trilha, envios: 0, custo: 0, leads: new Set<string>() };
      q.envios++; q.custo = Math.round(q.envios * custoTemplate * 100) / 100; q.leads.add(l.lead_id); porTrilha.set(l.trilha, q);
    }
  }

  // IA: registro diário (começou em 02/12). Antes disso só existe o total do mês, mostrado à parte.
  const usoDias = await readCfg<Record<string, UsoDia>>(SDR_IA_USO_DIAS_KEY, {});
  const iaTipo: Record<TipoUso, { chamadas: number; brl: number }> = { resposta: { chamadas: 0, brl: 0 }, retomada: { chamadas: 0, brl: 0 }, operador: { chamadas: 0, brl: 0 }, simulador: { chamadas: 0, brl: 0 }, audio: { chamadas: 0, brl: 0 } };
  let tokens = 0;
  for (const d of dias) {
    const u = usoDias[d];
    if (!u) continue;
    const b = base[d];
    b.ia = Math.round(u.usd * USD_BRL * 100) / 100;
    b.respostas = u.resposta || 0; b.retomadas = u.retomada || 0; b.outrasIa = (u.operador || 0) + (u.simulador || 0);
    tokens += u.tokens;
    for (const k of Object.keys(iaTipo) as TipoUso[]) { iaTipo[k].chamadas += u[k] || 0; iaTipo[k].brl = Math.round((iaTipo[k].brl + (u.usdPorTipo?.[k] || 0) * USD_BRL) * 100) / 100; }
  }
  const registroDesde = Object.keys(usoDias).sort()[0] || null;

  // Para custo por resultado: leads do quiz e reuniões/ligações marcadas no período (sem testes por nome).
  const teste = (n: string | null) => /teste|simula/i.test(String(n || ""));
  const { data: leads } = await supabase.from("crm_leads").select("id, name").gte("created_at", new Date(ini).toISOString()).lte("created_at", new Date(fim).toISOString()).limit(5000);
  const { data: ag } = await supabase.from("sdr_agenda").select("lead_id, lead_name, status, note").gte("created_at", new Date(ini).toISOString()).lte("created_at", new Date(fim).toISOString()).neq("status", "cancelada").limit(2000);
  const nLeads = (leads || []).filter((l: any) => !teste(l.name)).length;
  const agOk = (ag || []).filter((g: any) => !teste(g.lead_name));
  const reunioes = new Set(agOk.map((g: any) => g.lead_id)).size;

  const serie = dias.map((d) => base[d]);
  const totTemplates = Math.round(serie.reduce((n, x) => n + x.templates, 0) * 100) / 100;
  const totIa = Math.round(serie.reduce((n, x) => n + x.ia, 0) * 100) / 100;
  const total = Math.round((totTemplates + totIa) * 100) / 100;
  return {
    de, ate, geradoEm: new Date(now).toISOString(), custoTemplate, registroIaDesde: registroDesde,
    totais: { total, templates: totTemplates, envios: serie.reduce((n, x) => n + x.envios, 0), ia: totIa, tokens, respostas: iaTipo.resposta.chamadas, retomadas: iaTipo.retomada.chamadas },
    porResultado: { leads: nLeads, reunioes, porLead: nLeads ? Math.round((total / nLeads) * 100) / 100 : null, porReuniao: reunioes ? Math.round((total / reunioes) * 100) / 100 : null },
    serie,
    porPasso: [...porPasso.values()].sort((a, b) => b.custo - a.custo),
    porTrilha: [...porTrilha.values()].map((x) => ({ trilha: x.trilha, envios: x.envios, custo: x.custo, leads: x.leads.size, porLead: x.leads.size ? Math.round((x.custo / x.leads.size) * 100) / 100 : 0 })).sort((a, b) => b.custo - a.custo),
    iaPorTipo: (Object.keys(iaTipo) as TipoUso[]).map((k) => ({ tipo: k, ...iaTipo[k] })).filter((x) => x.chamadas),
    meses: Object.entries(await readCfg<Record<string, { tokens: number; usd: number; respostas: number }>>("sdr_ia_uso_mes", {})).sort().map(([mes, v]) => ({ mes, ia: Math.round(v.usd * USD_BRL * 100) / 100, respostas: v.respostas })),
  };
}

/** Avisa no seu WhatsApp quando a IA passa de 80% e de 100% do teto diário de tokens (uma vez por dia cada). */
export async function avisarTetoTokens(tokensHoje: number, teto: number, now = Date.now()): Promise<void> {
  try {
    if (!teto) return;
    const pct = (tokensHoje / teto) * 100;
    const marco = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
    if (!marco) return;
    const dia = diaSp(now);
    const av = await readCfg<{ dia: string; marcos: number[] }>("sdr_ia_teto_aviso", { dia: "", marcos: [] });
    const marcos = av.dia === dia ? av.marcos : [];
    if (marcos.includes(marco)) return;
    await writeCfg("sdr_ia_teto_aviso", { dia, marcos: [...marcos, marco] });
    const { alertaNumero, alertaInstance, enviarTexto } = await import("./sdrEvolution");
    const n = alertaNumero(), i = alertaInstance();
    if (n && i) await enviarTexto(i, n, marco === 100
      ? `⛔ *IA parada por hoje*: bateu o teto de ${teto.toLocaleString("pt-BR")} tokens. Ninguém recebe resposta até a meia-noite, a menos que você suba o teto em IA e ajustes › Horário e limites.`
      : `⚠️ *IA em 80% do teto de tokens de hoje* (${tokensHoje.toLocaleString("pt-BR")} de ${teto.toLocaleString("pt-BR")}). Se bater 100%, ela para até a meia-noite. Dá para subir o teto em IA e ajustes › Horário e limites.`);
  } catch { /* só aviso */ }
}
