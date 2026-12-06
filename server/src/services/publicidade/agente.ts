/**
 * Agente de Publicidade (decisor), lógica pura, sem banco nem rede.
 *
 * Ciclo de uma conta:
 *   coleta + classificação (sinais.ts) → montarFatos → estrategia (contexto do cliente)
 *   → montarSistema/montarPedido (instruções da aba Agente) → modelo → extrairDecisoes
 *   → validar (conferência por código) → grava (agenteDeps.ts) → compara com o gestor (compararLinhas).
 *
 * Fase 1 (simulação): nada é executado. Toda decisão sai com executar=false e o validador barra o contrário.
 * Testado em server/tests/publicidadeAgente.test.ts.
 */
import type { Regua } from "./config";
import type { Ficha } from "./estrategico";
import type { ClassificacaoConta, Etapa } from "./sinais";
import { etapaDaCampanha } from "./sinais";

/* ───────── Fatos ───────── */

type M = { clicks: number; cost: number; units: number; revenue: number };
export type Metricas = { custo: number; cliques: number; unidades: number; receita: number; roas: number; acos: number; cpc: number; conversao: number; ticket_medio: number };
export type JanelaK = "30d" | "15d" | "7d" | "d1";
const JANS: JanelaK[] = ["30d", "15d", "7d", "d1"];

const r2 = (v: number) => Math.round(v * 100) / 100;
export function metricas(m?: M | null): Metricas | undefined {
    if (!m) return undefined;
    const cost = Number(m.cost) || 0, rev = Number(m.revenue) || 0, cl = Number(m.clicks) || 0, un = Number(m.units) || 0;
    return {
        custo: r2(cost), cliques: cl, unidades: un, receita: r2(rev),
        roas: cost > 0 ? r2(rev / cost) : 0, acos: rev > 0 ? r2((cost / rev) * 100) : 0,
        cpc: cl > 0 ? r2(cost / cl) : 0, conversao: cl > 0 ? r2((un / cl) * 100) : 0, ticket_medio: un > 0 ? r2(rev / un) : 0,
    };
}

export interface Alvo {
    tipo: "campanha" | "anuncio";
    nome: string;
    etapa: Etapa | null;
    campanha?: string;
    status?: string;
    roas_objetivo?: number | null;
    orcamento_diario?: number | null;
    preco?: number | null;
    estoque?: number | null;
    sinais: string[];
    janelas: Partial<Record<JanelaK, Metricas>>;
    historico_correcoes: { data: string; sem_melhora: boolean; acao?: string; leitura?: string }[];
    /** Sinais do painel sobre o anúncio (os da análise semanal do gestor): experiência de compra, pendências de saúde do ML, tarefas do robô. */
    sinais_painel?: { experiencia_de_compra: string | null; pendencias_ml: string[]; tarefas_do_robo: string[] } | null;
    /** Anúncio: grupo do Mercado Ads (é por ele que a API move ou pausa o anúncio). */
    ad_group_id?: string | null;
    /** Anúncio: a campanha onde está hoje (nome, etapa, ROAS objetivo). */
    campanha_atual?: { id: string; nome: string; etapa: Etapa | null; roas_objetivo: number | null } | null;
    /** Anúncio: o item no painel (todas as vendas, Ads + orgânico), curva ABC e tendência. */
    item?: ItemContexto | null;
}
export interface ItemContexto {
    curva: "A" | "B" | "C" | null;
    curva_anterior: "A" | "B" | "C" | null;
    unidades_30d: number; receita_30d: number; unidades_7d: number; receita_7d: number;
    unidades_30d_anterior: number; receita_30d_anterior: number;
    participacao_ads_pct: number | null;
    tendencia_vendas: "subindo" | "estável" | "caindo" | "sem venda";
    /** Unidades por dia nos últimos 14 dias (todos os canais), do mais antigo para ontem: mostra venda recorrente ou espigada. */
    vendas_14d?: number[];
    dias_com_venda_7d?: number; dias_com_venda_14d?: number;
    /** Dias seguidos vendendo até ontem. "Vende todo dia" = 7 ou mais. */
    dias_seguidos_vendendo?: number;
    /** Quanto o item representa no faturamento da conta em 30 dias (todos os canais), em %. */
    participacao_faturamento_pct?: number;
    /** Quantas variações (MLBs) do grupo do Ads foram somadas. */
    variacoes?: number;
}
export interface Metas { faturamento: number | null; investimento: number | null; roas: number | null; tacos: number | null }
export interface TarefaResumo { id: string; nome: string; status: string; responsavel: string; data: string }
export interface Fatos {
    conta: string;
    owner_id: string;
    dia: string;
    fase: "simulacao" | "execucao";
    regua: Regua;
    totais: Partial<Record<JanelaK, Metricas>>;
    metas: Metas | null;
    instrucoes_externas: { id: string; texto: string; fonte: string }[];
    tarefas_recentes: TarefaResumo[];
    mensagens_cliente?: { autor: string; texto: string; em: string }[];
    /** O que o dono disse das decisões anteriores (discordo + comentário). O agente não repete o erro. */
    correcoes_dono?: { dia: string; conta: string; alvo: string; acao_agente: string; avaliacao: string; comentario: string | null }[];
    alvos: Record<string, Alvo>;
    /** Conta grande dividida em lotes: o que este lote decide (campanhas ou um grupo de anúncios). */
    lote?: { n: number; de: number; escopo: "campanhas" | "anuncios" | "tudo" };
    /** Ficha do cliente montada pelo estratégico (pedidos, o que não mexer, produtos foco, o que acontece fora do Ads). */
    ficha_cliente?: Ficha;
    /** Frente da execução: análise semanal completa ou acompanhamento diário (só os alvos com alerta). */
    frente?: "otimizacao_semanal" | "acompanhamento_diario" | "reestruturacao";
    /** Acompanhamento diário: os alertas do monitor que motivaram esta execução. */
    alertas?: { tipo: string; grave: boolean; alvo_id: string; alvo_nome: string; detalhe: string; numeros: Record<string, number | null> }[];
    /** Ritmo do mês: gasto até ontem + ritmo dos últimos 7 dias × dias que faltam, contra a meta de investimento. */
    ritmo_mes?: RitmoMes;
    /** Contas prontas da leitura da conta (LIVE-0511): concentração, campeões misturados, remanejamento simulado, data sazonal. */
    leitura_conta?: import("./leituraConta").LeituraConta;
}

export interface RitmoMes {
    mes: string; dias_no_mes: number; dias_passados: number; dias_restantes: number;
    gasto_mes: number; dias_com_dado: number; dias_estimados: number;
    ritmo_dia_7d: number; projecao_mes: number; meta_investimento: number | null; pct_projecao: number | null;
}

/**
 * Projeção do gasto do mês. dias_passados = do dia 1 até ontem; dias_restantes = de hoje ao fim do mês.
 * Dia sem registro no livro (antes de o livro existir, coleta que falhou) é estimado pelo ritmo de 7 dias e contado em dias_estimados.
 */
export function ritmoDoMes(gastos: { dia: string; custo: number }[], custo7d: number, hoje: string, meta: number | null, exato?: { ate: string; custo: number } | null): RitmoMes {
    const mes = hoje.slice(0, 7), [y, m] = mes.split("-").map(Number);
    const diasNoMes = new Date(Date.UTC(y, m, 0)).getUTCDate(), passados = Number(hoje.slice(8, 10)) - 1;
    const doMes = gastos.filter(g => String(g.dia).slice(0, 7) === mes && String(g.dia) < hoje);
    const ritmo = r2((custo7d || 0) / 7);
    // Leitura exata do mês (Mercado Ads, dia 1 até "ate") + livro diário dos dias depois dela; o que faltar, estimado pelo ritmo.
    const base = exato && String(exato.ate).slice(0, 7) === mes && String(exato.ate) < hoje ? exato : null;
    const depois = base ? doMes.filter(g => String(g.dia) > String(base.ate)) : doMes;
    const comDado = base ? Number(String(base.ate).slice(8, 10)) + depois.length : doMes.length;
    const estimados = Math.max(0, passados - comDado);
    const gasto = r2((base ? Number(base.custo) || 0 : 0) + depois.reduce((t, g) => t + (Number(g.custo) || 0), 0) + estimados * ritmo);
    const restantes = diasNoMes - passados, proj = r2(gasto + ritmo * restantes);
    return { mes, dias_no_mes: diasNoMes, dias_passados: passados, dias_restantes: restantes, gasto_mes: gasto, dias_com_dado: comDado, dias_estimados: estimados,
        ritmo_dia_7d: ritmo, projecao_mes: proj, meta_investimento: meta, pct_projecao: meta ? r2((proj / meta) * 100) : null };
}

export interface EntradaFatos {
    conta: string; ownerId: string; dia: string; regua: Regua;
    comp: { campanhas: any[]; anuncios: any[] };
    classificacao: ClassificacaoConta;
    metas: Metas | null;
    tarefas: TarefaResumo[];
    maxAnuncios?: number;
    itemDe?: (ad: any) => ItemContexto | null;
    sinaisDe?: (ad: any) => Alvo["sinais_painel"];
    /** Acompanhamento diário: só estes alvos (anúncio pelo MLB, campanha como CAMP-<id>), mesmo sem sinal. */
    foco?: Set<string>;
    /** Reestruturação: todos os anúncios com gasto ou ativos, não só os com sinal. */
    todos?: boolean;
}

/**
 * Monta o pacote de fatos que o agente recebe: todas as campanhas ativas ou com gasto,
 * e os anúncios com sinal (os de maior gasto primeiro, até maxAnuncios). Anúncio sem sinal é rotina.
 */
export function montarFatos(e: EntradaFatos): Fatos {
    const alvos: Record<string, Alvo> = {};
    const totais: Partial<Record<JanelaK, M>> = {};
    for (const c of e.comp.campanhas) {
        for (const j of JANS) {
            const m = c.j?.[j]; if (!m) continue;
            const t = totais[j] || { clicks: 0, cost: 0, units: 0, revenue: 0 };
            totais[j] = { clicks: t.clicks + (m.clicks || 0), cost: t.cost + (m.cost || 0), units: t.units + (m.units || 0), revenue: t.revenue + (m.revenue || 0) };
        }
        const gasto = (c.j?.["30d"]?.cost || 0) + (c.j?.["7d"]?.cost || 0);
        if (c.status !== "active" && gasto <= 0) continue;
        if (e.foco && !e.foco.has(`CAMP-${c.id}`) && !e.comp.anuncios.some((a: any) => e.foco!.has(a.mlb_id || a.item_id) && String(a.campaign_id) === String(c.id))) continue;
        const sinaisCamp = e.classificacao.campanhas.find(x => x.id === c.id)?.sinais || [];
        alvos[`CAMP-${c.id}`] = {
            tipo: "campanha", nome: c.name, etapa: etapaDaCampanha(c.name || "", c.roas_target ?? null, e.regua), status: c.status,
            roas_objetivo: c.roas_target ?? null, orcamento_diario: c.budget ?? null,
            sinais: sinaisCamp.map(s => `${s.id} ${s.rotulo}: ${s.detalhe}`),
            janelas: Object.fromEntries(JANS.filter(j => c.j?.[j]).map(j => [j, metricas(c.j[j])!])),
            historico_correcoes: [],
        };
    }
    const comSinal = new Map(e.classificacao.anuncios.map(a => [a.chave, a]));
    const anuncios = e.comp.anuncios
        .filter(a => e.foco ? e.foco.has(a.mlb_id || a.item_id) : e.todos ? (a.status === "active" || (a.j?.["30d"]?.cost || 0) > 0) : comSinal.has(a.mlb_id || a.item_id))
        .sort((a, b) => ((b.j?.["30d"]?.cost || 0) + (b.j?.["7d"]?.cost || 0)) - ((a.j?.["30d"]?.cost || 0) + (a.j?.["7d"]?.cost || 0)))
        .slice(0, e.maxAnuncios ?? 60);
    for (const a of anuncios) {
        const k = a.mlb_id || a.item_id, cls = comSinal.get(k) || { etapa: null, preco: null, estoque: null, sinais: [] as { id: string; rotulo: string; detalhe: string }[] } as any;
        const camp = e.comp.campanhas.find((c: any) => String(c.id) === String(a.campaign_id));
        const item = e.itemDe?.(a) || null;
        if (item && a.j?.["30d"]) item.participacao_ads_pct = item.receita_30d > 0 ? r2(Math.min(100, ((a.j["30d"].revenue || 0) / item.receita_30d) * 100)) : null;
        alvos[k] = {
            tipo: "anuncio", nome: a.title, etapa: cls.etapa, campanha: a.campaign_name || "", status: a.status, ad_group_id: a.ad_group_id ? String(a.ad_group_id) : null,
            campanha_atual: camp ? { id: String(camp.id), nome: camp.name, etapa: etapaDaCampanha(camp.name || "", camp.roas_target ?? null, e.regua), roas_objetivo: camp.roas_target ?? null } : null,
            item,
            preco: cls.preco, estoque: cls.estoque,
            sinais: cls.sinais.map(s => `${s.id} ${s.rotulo}: ${s.detalhe}`),
            janelas: Object.fromEntries(JANS.filter(j => a.j?.[j]).map(j => [j, metricas(a.j[j])!])),
            historico_correcoes: [],
            ...(() => { const sp = e.sinaisDe?.(a); return sp ? { sinais_painel: sp } : {}; })(),
        };
    }
    return {
        conta: e.conta, owner_id: e.ownerId, dia: e.dia, fase: "simulacao", regua: e.regua,
        totais: Object.fromEntries(JANS.filter(j => totais[j]).map(j => [j, metricas(totais[j])!])),
        metas: e.metas, instrucoes_externas: [], tarefas_recentes: e.tarefas.slice(0, 25), alvos,
    };
}

/* ───────── Instruções do cliente e histórico de correções ───────── */

/** Mensagens do cliente no grupo (não do gestor) viram instruções externas com id estável WA-AAAAMMDDHHMM. */
export function instrucoesDoGrupo(msgs: { autor: string; texto: string; em: string; doGestor: boolean }[]): { id: string; texto: string; fonte: string }[] {
    const vistos = new Set<string>();
    return msgs.filter(m => !m.doGestor && m.texto.trim().length >= 12 && m.em).slice(-20).map(m => {
        let id = `WA-${m.em.slice(0, 16).replace(/\D/g, "")}`, n = 2;
        while (vistos.has(id)) id = `WA-${m.em.slice(0, 16).replace(/\D/g, "")}-${n++}`;
        vistos.add(id);
        return { id, texto: m.texto.slice(0, 500), fonte: `WhatsApp · ${m.autor} · ${m.em.slice(0, 10).split("-").reverse().join("/")}` };
    });
}

const CORRECOES = new Set(["abrir_tarefa_conversao", "abrir_tarefa_revisao", "subir_roas_objetivo", "descer_roas_objetivo", "mover_campanha", "ajustar_orcamento"]);
/**
 * Histórico de correções por alvo, a partir das decisões anteriores medidas em D+7:
 * correção sugerida (tarefa ou ajuste) cujo problema continuou → sem_melhora. Mais recente primeiro.
 */
export function historicoDasDecisoes(linhas: { alvo_id: string; dia: string; acao: string; resultado_d7: any }[]): Map<string, Alvo["historico_correcoes"]> {
    const out = new Map<string, Alvo["historico_correcoes"]>();
    for (const l of [...linhas].sort((a, b) => b.dia.localeCompare(a.dia))) {
        const r = l.resultado_d7;
        if (!CORRECOES.has(l.acao) || !r?.previsao) continue;
        const problema = ["abrir_tarefa_conversao", "abrir_tarefa_revisao", "subir_roas_objetivo"].includes(l.acao);
        const semMelhora = problema ? r.previsao === "confirmou" : r.previsao === "nao_confirmou";
        out.set(l.alvo_id, [...(out.get(l.alvo_id) || []), { data: l.dia, sem_melhora: semMelhora, acao: l.acao, leitura: String(r.leitura || "").slice(0, 200) }].slice(0, 5));
    }
    return out;
}

/* ───────── Item: curva ABC e vendas totais (aba Métricas) ───────── */

export interface VendaDia { item_id: string; title: string | null; metric_date: string; revenue: number; units: number }

/** Curva ABC por receita (80/15/5): A até 80% acumulado, B até 95%, C o resto. */
export function curvaABC(receitas: Map<string, number>): Map<string, "A" | "B" | "C"> {
    const lista = [...receitas.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const total = lista.reduce((s, [, v]) => s + v, 0), out = new Map<string, "A" | "B" | "C">();
    let acum = 0;
    for (const [k, v] of lista) { const antes = acum / total; acum += v; out.set(k, antes < 0.8 ? "A" : antes < 0.95 ? "B" : "C"); }
    return out;
}

/** Recorrência a partir das unidades por dia (14 dias, do mais antigo para ontem). */
export function recorrencia(v: number[]): Pick<ItemContexto, "vendas_14d" | "dias_com_venda_7d" | "dias_com_venda_14d" | "dias_seguidos_vendendo"> {
    let seguidos = 0;
    for (let i = v.length - 1; i >= 0 && v.at(i)! > 0; i--) seguidos++;
    return { vendas_14d: v, dias_com_venda_7d: v.slice(-7).filter(x => x > 0).length, dias_com_venda_14d: v.filter(x => x > 0).length, dias_seguidos_vendendo: seguidos };
}

/**
 * Contexto de cada item a partir das vendas diárias de todos os canais (ml_item_sales_daily):
 * curva ABC dos últimos 30 dias e dos 30 anteriores, vendas em 30d e 7d e tendência (7d contra a média semanal de 30d).
 * Devolve mapas por MLB e por título normalizado (para anúncio que a coleta traz só pelo grupo).
 */
export function contextoDosItens(vendas: VendaDia[], ontem: string): { porId: Map<string, ItemContexto>; porTitulo: Map<string, ItemContexto | null> } {
    const d = (n: number) => { const x = new Date(`${ontem}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
    const ini30 = d(29), ini7 = d(6), ini60 = d(59);
    const ini14 = d(13);
    const ag = new Map<string, { title: string; r30: number; u30: number; r7: number; u7: number; rAnt: number; uAnt: number; dia14: number[] }>();
    for (const v of vendas) {
        const dia = String(v.metric_date).slice(0, 10);
        if (dia < ini60 || dia > ontem) continue;
        const k = String(v.item_id).toUpperCase();
        const a = ag.get(k) || { title: String(v.title || ""), r30: 0, u30: 0, r7: 0, u7: 0, rAnt: 0, uAnt: 0, dia14: new Array(14).fill(0) };
        const r = Number(v.revenue) || 0, u = Number(v.units) || 0;
        if (dia >= ini14) { const i = Math.round((Date.parse(dia) - Date.parse(ini14)) / 864e5); if (i >= 0 && i < 14) a.dia14.splice(i, 1, a.dia14.at(i)! + u); }
        if (dia >= ini30) { a.r30 += r; a.u30 += u; if (dia >= ini7) { a.r7 += r; a.u7 += u; } } else { a.rAnt += r; a.uAnt += u; }
        if (!a.title && v.title) a.title = String(v.title);
        ag.set(k, a);
    }
    const c30 = curvaABC(new Map([...ag].map(([k, a]) => [k, a.r30]))), cAnt = curvaABC(new Map([...ag].map(([k, a]) => [k, a.rAnt])));
    const porId = new Map<string, ItemContexto>(), porTitulo = new Map<string, ItemContexto | null>();
    for (const [k, a] of ag) {
        const semana = a.u30 / (30 / 7);
        const tend = a.u30 === 0 ? "sem venda" : a.u7 > semana * 1.15 ? "subindo" : a.u7 < semana * 0.85 ? "caindo" : "estável";
        const ctx: ItemContexto = { curva: c30.get(k) || null, curva_anterior: cAnt.get(k) || null, unidades_30d: a.u30, receita_30d: r2(a.r30), unidades_7d: a.u7, receita_7d: r2(a.r7), unidades_30d_anterior: a.uAnt, receita_30d_anterior: r2(a.rAnt), participacao_ads_pct: null, tendencia_vendas: tend, ...recorrencia(a.dia14) };
        porId.set(k, ctx);
        const t = String(a.title || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
        if (t) porTitulo.set(t, porTitulo.has(t) ? null : ctx);
    }
    return { porId, porTitulo };
}

/**
 * Anúncio com várias variações (catálogo, grupo do Ads) = um item só para a análise: soma as vendas de todas
 * e fica com a melhor curva. Antes pegava só a 1ª variação e os números não batiam com o Ads.
 */
export function somarContextos(cs: ItemContexto[]): ItemContexto | null {
    if (!cs.length) return null;
    if (cs.length === 1) return { ...cs[0] };
    const ord = (c: ItemContexto["curva"]) => (c === "A" ? 0 : c === "B" ? 1 : c === "C" ? 2 : 3);
    const melhor = (k: "curva" | "curva_anterior") => cs.map(c => c[k]).sort((a, b) => ord(a) - ord(b))[0] ?? null;
    const soma = (k: keyof ItemContexto) => cs.reduce((t, c) => t + (Number(c[k]) || 0), 0);
    const u30 = soma("unidades_30d"), u7 = soma("unidades_7d"), semana = u30 / (30 / 7);
    return {
        curva: melhor("curva"), curva_anterior: melhor("curva_anterior"),
        unidades_30d: u30, receita_30d: r2(soma("receita_30d")), unidades_7d: u7, receita_7d: r2(soma("receita_7d")),
        unidades_30d_anterior: soma("unidades_30d_anterior"), receita_30d_anterior: r2(soma("receita_30d_anterior")),
        participacao_ads_pct: null, tendencia_vendas: u30 === 0 ? "sem venda" : u7 > semana * 1.15 ? "subindo" : u7 < semana * 0.85 ? "caindo" : "estável",
        variacoes: cs.length,
        ...recorrencia(Array.from({ length: 14 }, (_, i) => cs.reduce((t, c) => t + (c.vendas_14d?.at(i) || 0), 0))),
    } as ItemContexto;
}

/* ───────── Estratégico (v0, por código) ───────── */

export type Postura = "crescer" | "dentro_do_plano" | "acima_do_ritmo" | "contencao" | "recuperar" | "sem_meta";
export interface Estrategia { postura: Postura; gasto30: number; metaInvestimento: number | null; pctMeta: number | null; roas30: number | null; roas7: number | null; restricoes: string[]; prioridades: string[]; projecaoMes?: number | null; pctProjecao?: number | null; conversaCliente?: string | null }

/**
 * Leitura estratégica da conta a partir das metas do mês e da tendência.
 * - gasto 30d acima de 110% da meta de investimento → contenção (nenhuma decisão aumenta verba);
 * - ROAS 7d abaixo do 30d além do corte de "piorando" → recuperar;
 * - gasto abaixo de 70% da meta com ROAS 7d na meta → crescer (aumentos em degraus).
 */
export function estrategia(f: Fatos): Estrategia {
    const g30 = f.totais["30d"]?.custo || 0, r30 = f.totais["30d"]?.roas || null, r7 = f.totais["7d"]?.roas || null;
    const meta = f.metas?.investimento || null, pct = meta ? r2((g30 / meta) * 100) : null;
    const queda = 1 - f.regua.quedaPiorandoPct / 100;
    const metaRoas = f.metas?.roas || f.regua.roasConta;
    // Com o livro do mês, vale a projeção (gasto até ontem + ritmo de 7 dias × dias que faltam); sem ele, o gasto de 30 dias.
    const rm = f.ritmo_mes && meta ? f.ritmo_mes : null, pp = rm?.pct_projecao ?? null;
    let postura: Postura = meta ? "dentro_do_plano" : "sem_meta";
    const resultadoBom = r7 != null && r7 >= metaRoas * 0.9 && !(r30 != null && r7 < r30 * queda);
    const acima = pp != null ? pp > 105 : pct != null && pct > 110;
    // Gasto acima do combinado NÃO é corte automático: cortar verba pode derrubar o faturamento.
    // Resultado bom → acima_do_ritmo (manter, remanejar, alinhar com o cliente). Resultado ruim também → contenção.
    if (acima && resultadoBom) postura = "acima_do_ritmo";
    else if (acima) postura = "contencao";
    else if (r7 != null && r30 != null && r7 < r30 * queda) postura = "recuperar";
    else if ((pp != null ? pp < 80 : pct != null && pct < 70) && r7 != null && r7 >= metaRoas) postura = "crescer";
    const restricoes: string[] = [], prioridades: string[] = [];
    const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const ritmoTxt = rm ? `gasto até ontem ${brl(rm.gasto_mes)} em ${rm.dias_passados} dias${rm.dias_estimados ? ` (${rm.dias_estimados} estimados pelo ritmo, o livro diário ainda está enchendo)` : ""}, ritmo de ${brl(rm.ritmo_dia_7d)}/dia nos últimos 7 dias × ${rm.dias_restantes} dias que faltam = ${brl(rm.projecao_mes)}, ${pp}% da meta de ${brl(meta!)}` : `gasto de 30 dias em ${pct}% da meta mensal de investimento`;
    let conversaCliente: string | null = null;
    if (postura === "acima_do_ritmo") {
        prioridades.push(`Gasto acima do combinado, mas com resultado na meta (ROAS 7d ${r7} contra meta ${metaRoas}): ${ritmoTxt}. NÃO cortar orçamento por causa disso. Manter o que funciona; se precisar, remanejar verba das campanhas de pior ROAS para as de melhor, sem aumentar o total. A decisão de seguir acima do combinado é do cliente.`);
        conversaCliente = `O resultado está bom (ROAS ${r7} nos últimos 7 dias, meta ${metaRoas}), mas o ritmo leva o investimento do mês a ${rm ? brl(rm.projecao_mes) : `${pct}% da meta`} contra ${brl(meta!)} combinados. Perguntar ao cliente se seguimos nesse ritmo ou se ajustamos para caber no valor combinado.`;
    }
    if (postura === "contencao") {
        restricoes.push(`Gasto acima do combinado e resultado abaixo da meta (ROAS 7d ${r7 ?? "—"} contra meta ${metaRoas}): ${ritmoTxt}. Nenhuma decisão aumenta verba. Antes de cortar: remanejar verba das campanhas de pior ROAS para as de melhor e subir o ROAS objetivo das ineficientes. Corte de orçamento só em campanha com ROAS abaixo da meta nos últimos 7 dias, no máximo 30% por ciclo, comparando de novo depois de 7 dias.`);
        conversaCliente = `O investimento está acima do combinado (${rm ? `projeção de ${brl(rm.projecao_mes)}` : `${pct}% da meta`} contra ${brl(meta!)}) e o resultado abaixo da meta. Avisar o cliente do ajuste gradual que vamos fazer.`;
    }
    if (postura === "recuperar") restricoes.push("Conta piorando: não aumentar verba antes de entender a queda; checar estoque, preço e anúncios parados.");
    if (postura === "crescer") prioridades.push(rm ? `Há espaço de verba (projeção do mês em ${pp}% da meta): aumentar em degraus só onde o ROAS passa de ${metaRoas}.` : `Há espaço de verba (${pct}% da meta): aumentar em degraus só onde o ROAS passa de ${metaRoas}.`);
    if (postura === "sem_meta") restricoes.push("Conta sem meta do mês no painel: seguir a régua padrão e não aumentar verba.");
    return { postura, gasto30: g30, metaInvestimento: meta, pctMeta: pct, roas30: r30, roas7: r7, restricoes, prioridades, projecaoMes: rm?.projecao_mes ?? null, pctProjecao: pp, conversaCliente };
}

/* ───────── Instruções (vêm da aba Agente) ───────── */

export const ACOES = [
    "manter", "mover_campanha", "subir_roas_objetivo", "descer_roas_objetivo", "ajustar_orcamento", "pausar",
    "desligar_visibilidade", "abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao", "observacao", "dados_insuficientes",
] as const;
export type Acao = typeof ACOES[number];
export const ROTULO_ACAO: Record<Acao, string> = {
    manter: "Manter", mover_campanha: "Mover de campanha", subir_roas_objetivo: "Subir ROAS objetivo", descer_roas_objetivo: "Descer ROAS objetivo",
    ajustar_orcamento: "Ajustar orçamento", pausar: "Pausar", desligar_visibilidade: "Desligar visibilidade",
    abrir_tarefa_conversao: "Tarefa de conversão", abrir_tarefa_revisao: "Tarefa de revisão", aviso_reposicao: "Avisar reposição",
    observacao: "Observação", dados_insuficientes: "Dados insuficientes",
};

const lista = (titulo: string, itens: string[] | undefined) => (itens?.length ? `## ${titulo}\n${itens.map(i => `- ${i}`).join("\n")}\n` : "");

export function montarSistema(listas: Record<string, string[]>, regua: Regua, padroesAprovados = ""): string {
    return [
        "Você é o decisor de Publicidade (Mercado Livre Ads) da Mercado Mind. Fase 1: SIMULAÇÃO. Você decide e registra; nada é executado e nada vai ao cliente. Suas decisões são avaliadas pelo dono da agência e medidas 7 dias depois.",
        lista("Papel", listas["gerais-papel"]),
        lista("Regras invioláveis", listas["gerais-inviolaveis"]),
        lista("Como o Mercado Livre funciona (ROAS e orçamento)", listas["gerais-mercado"]),
        lista("Como decidir (otimização semanal)", listas["otm-decide"]),
        lista("Matriz de causa-raiz", listas["otm-matriz"]),
        padroesAprovados,
        `## Régua vigente\n${JSON.stringify(regua)}\nFaixas de ROAS objetivo: visibilidade ${regua.visRoasMin} a ${regua.visRoasMax}; crescimento ${regua.cresRoasMin} a ${regua.cresRoasMax}; rentabilidade ${regua.rentRoasMin} ou mais; incubadora ${regua.incubRoasMin} a ${regua.incubRoasMax}; catálogo ${regua.catalogoRoasMin} ou mais.\n`,
        `## Como trabalhar
- Decida só sobre alvos que têm sinal ou que o contexto estratégico manda olhar. Alvo sem sinal é rotina: não decida.
- Leia os fatores juntos: CPC com ACOS, conversão com ticket, 30d contra 7d (diverge → vale o 7d). Se já funciona, mantém (P-R00).
- A meta do cliente manda na régua: a régua vigente já usa a meta de ROAS do mês do cliente quando ela existe (ACOS aceitável = 100 / meta de ROAS). Se o cliente pediu no grupo um ROAS mais agressivo (aceita retorno menor para faturar mais), é esse o corte que vale: cite o id WA-... e não trate como ineficiente o que está dentro do combinado.
- Gasto acima do combinado não se resolve cortando orçamento de cara: corte pode derrubar o faturamento. Com resultado bom, mantém e remaneja; com resultado ruim, remaneja e sobe ROAS objetivo antes de cortar, e corte é no máximo 30% por ciclo.
- leitura_conta traz contas prontas (LIVE-0511). concentracao: quantos itens fazem 70% do faturamento; com risco=true, proponha diluir (tarefa ou observação na campanha dos campeões). campeoes_misturados: campanha com campeão junto de anúncio novo ou sem venda; proponha separar (mover os fracos, nunca o campeão para a etapa errada). campanhas_7d e remanejamento: antes de aumentar ou cortar verba, use a simulação (valor por dia, faturamento do mês perdido de um lado e ganho do outro com o ROAS 7d) e cite os números. data_sazonal: a menos de 30 dias de uma data, priorize posicionar os anúncios da data (ROAS subindo em degraus, verba e estoque garantidos) e não pause anúncio vendendo; a menos de 7 dias, nenhum corte de verba em campanha que vende.
- Mudança de orçamento traz em "projecao" a conta com o ROAS 7d: gasto mensal novo × ROAS 7d = faturamento projetado (e o que se perde do outro lado, se for remanejamento).
- Vá até a última camada antes de decidir e mostre isso em "fatores": o Ads (30d, 15d, 7d), o item (curva, participação no faturamento da conta, recorrência de venda, estoque), o cliente (pedido no grupo, ficha, nao_mexer, produtos_foco), os sinais do painel, a meta e a postura da conta, e o histórico (correções anteriores, avaliações do dono). Um anúncio com CPC alto mas que pesa no faturamento, que o cliente pediu para vender (estoque encalhado) ou que está começando a vender todo dia pede tratamento diferente de um anúncio isolado.
- Respeite o contexto estratégico (postura, restrições). Em contenção, o total de verba não sobe; a ordem é: 1) remanejar (leitura_conta.remanejamento: um ajustar_orcamento para menos na campanha que devolve pouco e outro para mais na que devolve muito e está no teto, com valores que somem zero ou menos); 2) subir o ROAS objetivo das ineficientes; 3) só então cortar. Visibilidade é a última a perder verba (é investimento de giro). Se não usar o remanejamento sugerido, diga por quê.
- instrucoes_externas são as mensagens do cliente no grupo de WhatsApp (id WA-...). Pedido de meta, teto de gasto, produto ou "não mexer" vale acima da régua: cite o id em instrucao_externa_id e no porquê. Mensagem que não é pedido (dúvida, agradecimento) não é instrução: ignore.
- ficha_cliente é a leitura do estratégico sobre o cliente: respeite nao_mexer e os pedidos_do_cliente (cite o id WA-... no porquê), priorize produtos_foco e trate fora_do_ads como causa antes de mexer em campanha.
- historico_correcoes de cada alvo vem das suas decisões anteriores medidas 7 dias depois. sem_melhora=true significa que a correção sugerida antes (tarefa, ajuste) não resolveu: só então pausar passa a ser uma opção.
- Causa fora do Ads (anúncio parado, estoque, preço) vira aviso ou tarefa, não mudança de campanha.
- sinais_painel do anúncio são os mesmos da análise semanal do gestor: experiência de compra ruim ou em alerta, pendências do Mercado Livre (preço para recuperar exposição, promoção, catálogo, estoque) e tarefas do robô ainda abertas. Conversão baixa com um desses sinais é causa de oferta: tarefa antes de mexer em campanha, citando o sinal no porquê. Subir de etapa um anúncio com experiência ruim ou preço acima do competitivo exige dizer por que vale mesmo assim.
- Cite só números que estão nos fatos, exatamente com a métrica e a janela de onde vieram. Números do item (vendas totais, curva) usam janela "item".
- NUNCA decida no primeiro dado. Toda mudança cruza pelo menos 2 fatores: Ads (30d, 15d, 7d) + o item na aba Métricas (curva ABC atual e anterior, vendas totais de todos os canais, quanto vem do Ads, tendência). Ex.: mover de campanha porque o item virou curva A (antes B), vende todo dia e o ROAS 7d sustenta a etapa seguinte — não só porque o CPC está alto.
- Conversão baixa só no Ads com o item vendendo bem no orgânico não é problema de oferta: é campanha/lance.
- Venda recorrente: use dias_seguidos_vendendo, dias_com_venda_7d e vendas_14d do item (unidades por dia, do mais antigo para ontem). "Vende todo dia" = 7 dias seguidos ou mais vendendo; venda concentrada em 1 ou 2 dias é espigada, não recorrente. Cite com janela "item".
- Etapas sobem UMA por ciclo: visibilidade → crescimento → rentabilidade. Nunca de visibilidade direto para rentabilidade, mesmo com item curva A: primeiro crescimento para absorver, e diga no proximo_passo quando sobe de novo (ex.: "mantendo as vendas em crescimento, semana que vem rentabilidade").
- Antes de subir de etapa por CPC, pese o tamanho do problema: CPC pouco acima do limite com o anúncio começando a vender pode segurar mais um ciclo na etapa atual para se qualificar (registre isso em proximo_passo). CPC muito acima com venda recorrente justifica subir uma etapa já.
- correcoes_dono são as avaliações do dono da agência sobre suas decisões anteriores (desta conta e de outras). Elas valem como regra aprendida: não repita o que ele marcou como errado e aplique o que ele explicou. Quando uma correção mudar sua decisão, diga isso no porquê.
- Decida sobre todos os alvos que pedem ação, os de maior impacto em investimento primeiro. Alvo sem nada a fazer não precisa de decisão. Explique o porquê com o detalhe que a decisão pedir.

## Saída
Responda SÓ com um JSON: {"decisoes": [ ... ]}. Cada decisão:
{"alvo_id": "<chave do alvo nos fatos>", "acao": "<uma de: ${ACOES.join(", ")}>", "regra": "<S1..S12, P-R00..P-R20, AP-000 (padrão aprendido) ou id da regra>",
 "evidencia": [{"janela": "30d|15d|7d|d1|item", "metrica": "custo|cliques|unidades|receita|roas|acos|cpc|conversao|ticket_medio (ou, com janela item: unidades_30d|receita_30d|unidades_7d|receita_7d|unidades_30d_anterior|receita_30d_anterior|participacao_ads_pct|participacao_faturamento_pct|dias_seguidos_vendendo|dias_com_venda_7d|dias_com_venda_14d)", "valor": <número>}],
 "tendencia": "<subindo|estável|caindo + 1 frase>", "confianca": "Seguro|Provável|Suposição",
 "situacao": "<como está hoje, em linguagem simples: campanha, etapa, ROAS objetivo, curva do item. Ex.: Na Campanha Black (ROAS obj. 5); item curva A, antes B>",
 "sugestao": "<o que mudar, de → para. Ex.: Mover para Rentabilidade com ROAS obj. 12>",
 "porque": ["<fator 1 com número>", "<fator 2 com número>", "<fator 3, opcional>"],
 "motivo": "<1 frase resumindo a decisão para o dono da agência>",
 "alternativa_descartada": "<o que não fazer e por quê>", "muda_se": "<o que mudaria a decisão>", "fatores": [{"fonte": "ads|item|cliente|painel|meta|historico", "leitura": "<o que esse fator mostra, com número ou id WA-...>", "peso": "a_favor|contra|neutro"}], "proximo_passo": "<o que vem no próximo ciclo se der certo; obrigatório em mover_campanha>", "executar": false,
 "roas_objetivo_proposto": <número, só para subir/descer ROAS e opcional para mover>, "etapa_destino": "<só para mover_campanha>",
 "orcamento_proposto": <número, só para ajustar_orcamento>, "projecao": "<só para ajustar_orcamento: gasto mensal novo × ROAS 7d = faturamento projetado>", "checagens_pausa": {"conversao_natural": true, "cpc": true, "acos": true} (só para pausar),
 "instrucao_externa_id": "<só para desligar_visibilidade>", "falta": ["<só para dados_insuficientes>"]}
Confiança Seguro exige pelo menos 2 evidências.
FORMA CURTA para manter, observacao e dados_insuficientes (não há mudança, então não escreva redação): só {"alvo_id", "acao", "regra", "evidencia" (1 ou 2 números), "confianca", "porque": ["<1 frase com número>"], "executar": false} e, em dados_insuficientes, "falta". Não preencha tendencia, situacao, sugestao, motivo, alternativa_descartada, muda_se nem fatores nessas três ações.`,
    ].filter(Boolean).join("\n");
}

export const FONTES_FATOR = new Set(["ads", "item", "cliente", "painel", "meta", "historico"]);

/** Funil de etapas: visibilidade → crescimento → rentabilidade. Incubadora e catálogo ficam fora da escada. */
export const ORDEM_ETAPA: Record<string, number> = { visibilidade: 0, crescimento: 1, rentabilidade: 2 };

export const ACOES_DIARIO = new Set(["observacao", "abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao", "subir_roas_objetivo", "ajustar_orcamento", "manter", "dados_insuficientes"]);
const FRENTE_DIARIA = `<frente>ACOMPANHAMENTO DIÁRIO. O monitor encontrou os alertas em fatos.alertas. Decida só sobre os alvos desses alertas.
O SOP manda alterar só no ciclo semanal, salvo estouro. Então:
- Sem estouro (estouro_orcamento ou meta_mes_estourando): só observacao, tarefa ou aviso — nenhuma mudança de campanha.
- Com estouro: pode conter verba (ajustar_orcamento para MENOS que o orçamento atual, ou subir_roas_objetivo). Nunca aumentar verba.
- Um dia ruim isolado não é tendência: compare com 7d e 30d antes de pedir qualquer coisa. Ações permitidas: ${[...ACOES_DIARIO].join(", ")}.</frente>\n`;

const FRENTE_REESTRUTURACAO = (listas: Record<string, string[]>) => `<frente>REESTRUTURAÇÃO (proposta). A conta inteira está em fatos.alvos (todos os anúncios ativos ou com gasto). Monte o plano de reorganização do funil seguindo os passos e padrões abaixo, na ordem. Nada é executado: a execução depende da autorização do cliente.
${(listas["ree-decide"] || []).map(x => `- ${x}`).join("\n")}
Padrões da aula (P-R):
${(listas["ree-padroes"] || []).map(x => `- ${x}`).join("\n")}
Cenário sem publicidade:
${(listas["ree-zero"] || []).map(x => `- ${x}`).join("\n")}
Use regra P-R.. em cada decisão. Até 50 decisões (o limite de 20 não vale aqui). Comece pelas campanhas (rotular, unir, criar visibilidade) e depois os anúncios, curva C, B e A.</frente>\n`;

/**
 * Conta com muitos alvos vira lotes: o 1º decide as campanhas; os seguintes decidem grupos de anúncios
 * (com as campanhas junto, como contexto). Cada lote cabe com folga numa resposta e mantém o detalhe.
 */
export function dividirEmLotes(f: Fatos, tamanho = 15): { fatos: Fatos; n: number; de: number }[] {
    const camps = Object.entries(f.alvos).filter(([, a]) => a.tipo === "campanha");
    const ads = Object.entries(f.alvos).filter(([, a]) => a.tipo === "anuncio");
    if (camps.length + ads.length <= tamanho + 3) return [{ fatos: f, n: 1, de: 1 }];
    const grupos: [string, Alvo][][] = [];
    for (let i = 0; i < ads.length; i += tamanho) grupos.push(ads.slice(i, i + tamanho));
    const de = 1 + grupos.length;
    const out: { fatos: Fatos; n: number; de: number }[] = [{ fatos: { ...f, alvos: Object.fromEntries(camps), lote: { n: 1, de, escopo: "campanhas" } }, n: 1, de }];
    grupos.forEach((g, i) => out.push({ fatos: { ...f, alvos: Object.fromEntries([...camps, ...g]), lote: { n: i + 2, de, escopo: "anuncios" } }, n: i + 2, de }));
    return out;
}

const LOTE = (f: Fatos) => !f.lote || f.lote.de <= 1 ? "" : f.lote.escopo === "campanhas"
    ? `<lote>Parte ${f.lote.n} de ${f.lote.de}: decida só sobre as CAMPANHAS. Os anúncios vêm nas próximas partes.</lote>\n`
    : `<lote>Parte ${f.lote.n} de ${f.lote.de}: decida só sobre os ANÚNCIOS desta parte. As campanhas estão aqui como contexto e já foram decididas na parte 1: não repita decisão de campanha.</lote>\n`;

export function montarPedido(f: Fatos, est: Estrategia, correcao?: string[], listas?: Record<string, string[]>): string {
    const base = `${LOTE(f)}${f.frente === "acompanhamento_diario" ? FRENTE_DIARIA : f.frente === "reestruturacao" ? FRENTE_REESTRUTURACAO(listas || {}) : ""}<contexto_estrategico>\n${JSON.stringify(est)}\n</contexto_estrategico>\n<fatos>\n${JSON.stringify(f)}\n</fatos>`;
    return correcao?.length
        ? `${base}\n\nO validador em código rejeitou parte da sua resposta anterior. As outras decisões já foram aceitas: NÃO as repita. Devolva {"decisoes": [...]} SÓ com as decisões corrigidas destes alvos (ou sem elas, se o número não existe nos fatos).\n${correcao.map(c => `- ${c}`).join("\n")}`
        : base;
}

/**
 * Extrai {"decisoes":[...]} do texto do modelo (com ou sem cerca de código).
 * Se a resposta veio cortada no meio, aproveita as decisões completas até o corte em vez de perder tudo.
 */
export function extrairDecisoes(texto: string): Decisao[] | null {
    const t = String(texto || "").replace(/```(json)?/g, "");
    const i = t.indexOf("{"), j = t.lastIndexOf("}");
    if (i < 0 || j <= i) return null;
    try {
        const o = JSON.parse(t.slice(i, j + 1));
        const arr = Array.isArray(o) ? o : o?.decisoes;
        if (Array.isArray(arr)) return arr;
    } catch { /* cortada: tenta aproveitar abaixo */ }
    const a = t.indexOf("[", t.indexOf("decisoes"));
    if (a < 0) return null;
    const out: Decisao[] = [];
    let nivel = 0, ini = -1, str = false, esc = false;
    for (let k = a + 1; k < t.length; k++) {
        const c = t[k];
        if (str) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') str = false; continue; }
        if (c === '"') { str = true; continue; }
        if (c === "{") { if (nivel === 0) ini = k; nivel++; }
        else if (c === "}") { nivel--; if (nivel === 0 && ini >= 0) { try { out.push(JSON.parse(t.slice(ini, k + 1))); } catch { /* ignora */ } ini = -1; } }
        else if (c === "]" && nivel === 0) break;
    }
    return out.length ? out : null;
}

/* ───────── Validador (conferência por código) ───────── */

export interface Evidencia { janela: string; metrica: string; valor: number }
export interface Decisao {
    alvo_id: string; acao: string; regra: string; evidencia: Evidencia[]; tendencia: string; confianca: string;
    motivo?: string; alternativa_descartada: string; muda_se: string; executar: boolean;
    situacao?: string; sugestao?: string; porque?: string[];
    roas_objetivo_proposto?: number; etapa_destino?: string; orcamento_proposto?: number; proximo_passo?: string; projecao?: string;
    fatores?: { fonte: string; leitura: string; peso: string }[];
    checagens_pausa?: Record<string, boolean>; instrucao_externa_id?: string; falta?: string[];
}
const OBRIG = ["alvo_id", "acao", "regra", "evidencia", "tendencia", "confianca", "alternativa_descartada", "muda_se", "executar", "situacao", "sugestao", "porque"] as const;
/** Forma curta (sem mudança: manter, observação, dados insuficientes): sem redação de alternativa/muda_se/tendência/situação/sugestão. */
const OBRIG_CURTA = ["alvo_id", "acao", "regra", "evidencia", "confianca", "executar", "porque"] as const;
export const SEM_MUDANCA = new Set(["manter", "observacao", "dados_insuficientes"]);
const METRICAS_ITEM = ["unidades_30d", "receita_30d", "unidades_7d", "receita_7d", "unidades_30d_anterior", "receita_30d_anterior", "participacao_ads_pct", "participacao_faturamento_pct", "dias_seguidos_vendendo", "dias_com_venda_7d", "dias_com_venda_14d"];
const CONF = new Set(["Seguro", "Provável", "Suposição"]);

function bate(dec: unknown, real: number) {
    const d = Number(dec);
    return Number.isFinite(d) && Math.abs(d - real) <= Math.max(0.01, Math.abs(real) * 0.01);
}

export function faixaRoas(etapa: string | null | undefined, r: Regua): [number, number | null] | null {
    switch (etapa) {
        case "visibilidade": return [r.visRoasMin, r.visRoasMax];
        case "crescimento": return [r.cresRoasMin, r.cresRoasMax];
        case "rentabilidade": return [r.rentRoasMin, null];
        case "incubadora": return [r.incubRoasMin, r.incubRoasMax];
        case "catalogo": return [r.catalogoRoasMin, null];
        default: return null;
    }
}

export function validarUma(d: Decisao, f: Fatos): string[] {
    const curta = SEM_MUDANCA.has(String(d?.acao));
    const faltando = (curta ? OBRIG_CURTA : OBRIG).filter(c => !(c in (d || {})));
    if (faltando.length) return [`campos obrigatórios ausentes: ${faltando.join(", ")}`];
    const mot: string[] = [];
    if (!(ACOES as readonly string[]).includes(d.acao)) mot.push(`ação desconhecida: ${d.acao}`);
    if (!CONF.has(d.confianca)) mot.push("confiança deve ser Seguro, Provável ou Suposição");
    if (!String(d.regra || "").trim()) mot.push("regra vazia");
    if (!Array.isArray(d.evidencia)) return [...mot, "evidência deve ser uma lista"];
    const alvo = f.alvos[d.alvo_id];
    if (!alvo) return [...mot, `alvo ${d.alvo_id} não existe nos fatos`];
    if (f.fase === "simulacao" && d.executar !== false) mot.push("fase de simulação: executar tem que ser false");
    if (d.acao !== "dados_insuficientes" && !d.evidencia.length) mot.push("decisão sem evidência numérica");
    for (const e of d.evidencia) {
        if (e?.janela === "item") {
            const real = (alvo.item as any)?.[e.metrica];
            if (!METRICAS_ITEM.includes(e.metrica) || real == null) mot.push(`evidência cita ${e.metrica} do item, que não existe nos dados`);
            else if (!bate(e.valor, real)) mot.push(`evidência ${e.metrica} do item: citou ${e.valor}, dado real é ${real}`);
            continue;
        }
        if (!JANS.includes(e?.janela as JanelaK)) { mot.push(`janela inválida: ${e?.janela}`); continue; }
        const real = (alvo.janelas[e.janela as JanelaK] as any)?.[e.metrica];
        if (real == null) mot.push(`evidência cita ${e.metrica} em ${e.janela}, que não existe nos dados`);
        else if (!bate(e.valor, real)) mot.push(`evidência ${e.metrica} ${e.janela}: citou ${e.valor}, dado real é ${real}`);
    }
    if (d.confianca === "Seguro" && d.evidencia.length < 2) mot.push("confiança Seguro exige pelo menos 2 evidências");
    // Nunca decidir no primeiro dado: mudança exige pelo menos 2 fatores no porquê e evidência de mais de uma janela (ou do item).
    if (!SEM_MUDANCA.has(d.acao)) {
        if (!Array.isArray(d.porque) || d.porque.filter(p => String(p).trim()).length < 2) mot.push("mudança exige pelo menos 2 fatores no porquê");
        const fontes = new Set(d.evidencia.map(e => e?.janela));
        if (fontes.size < 2) mot.push("mudança exige evidência de mais de uma janela (ou do item), não um dado só");
        if (d.acao === "mover_campanha" && !d.evidencia.some(e => e?.janela === "item") && alvo.item) mot.push("mover de campanha exige olhar o item (curva e vendas totais), não só o Ads");
    }
    if (curta) { if (!Array.isArray(d.porque) || !d.porque.some(p => String(p).trim())) mot.push("sem mudança: diga em 1 frase o porquê"); }
    else if (!String(d.situacao || "").trim() || !String(d.sugestao || "").trim()) mot.push("situação de hoje e sugestão são obrigatórias");
    if (d.acao === "dados_insuficientes" && !d.falta?.length) mot.push("dados_insuficientes exige a lista do que falta");
    if (d.acao === "pausar") {
        for (const c of ["conversao_natural", "cpc", "acos"]) if (d.checagens_pausa?.[c] !== true) mot.push(`pausar exige checagem de ${c}`);
        if (!alvo.historico_correcoes.some(c => c.sem_melhora)) mot.push("pausar exige correção anterior registrada sem melhora");
    }
    if (d.acao === "desligar_visibilidade") {
        if (alvo.etapa !== "visibilidade") mot.push("desligar_visibilidade só vale para campanha de visibilidade");
        if (!f.instrucoes_externas.some(i => i.id === d.instrucao_externa_id)) mot.push("desligar visibilidade exige instrução externa registrada");
    }
    // Fatores considerados: mudança no Ads cruza pelo menos 3 fontes; tarefa, pelo menos 2.
    const MUDA = ["mover_campanha", "subir_roas_objetivo", "descer_roas_objetivo", "ajustar_orcamento", "pausar", "desligar_visibilidade"];
    const TAREFA = ["abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao"];
    if (MUDA.includes(d.acao) || TAREFA.includes(d.acao)) {
        const fs = Array.isArray(d.fatores) ? d.fatores.filter(x => x && FONTES_FATOR.has(String(x.fonte)) && String(x.leitura || "").trim()) : [];
        const fontes = new Set(fs.map(x => String(x.fonte)));
        // Acompanhamento diário (contenção de estouro) é mais urgente: 2 fontes bastam.
        const min = MUDA.includes(d.acao) && f.frente !== "acompanhamento_diario" ? 3 : 2;
        if (fontes.size < min) mot.push(`fatores: ${MUDA.includes(d.acao) ? "mudança no Ads" : "tarefa"} precisa cruzar pelo menos ${min} fontes (ads, item, cliente, painel, meta, historico); veio ${fontes.size}`);
    }
    if (d.acao === "ajustar_orcamento" && !String(d.projecao || "").trim()) mot.push("ajustar_orcamento exige projecao (gasto mensal novo × ROAS 7d = faturamento projetado)");
    if (d.acao === "ajustar_orcamento" && alvo.orcamento_diario != null && Number(d.orcamento_proposto) > Number(alvo.orcamento_diario)) {
        const r7 = alvo.janelas?.["7d"]?.roas ?? null, meta = f.metas?.roas || f.regua.roasConta;
        if (r7 == null || r7 < meta * 0.9) mot.push(`aumento de orçamento com ROAS 7d ${r7 ?? "—"} abaixo da meta ${meta}: o 7d não sustenta (projete com o 7d, não com o 30d)`);
    }
    const saz = f.leitura_conta?.data_sazonal;
    if (saz && saz.dias <= 7 && d.acao === "pausar" && (alvo.janelas?.["7d"]?.unidades || 0) > 0) mot.push(`${saz.nome} em ${saz.dias} dias: não pausar anúncio que está vendendo na semana da data`);
    if (d.acao === "ajustar_orcamento" && alvo.orcamento_diario != null && Number(d.orcamento_proposto) > 0 && Number(d.orcamento_proposto) < Number(alvo.orcamento_diario) * 0.7)
        mot.push(`corte de orçamento acima de 30% num ciclo (${alvo.orcamento_diario} → ${d.orcamento_proposto}): corte em degraus e compare depois de 7 dias`);
    if (d.acao === "mover_campanha") {
        // Funil sobe uma etapa por ciclo (visibilidade → crescimento → rentabilidade). Descer pode pular (matriz: boa conversão sem visitas volta para visibilidade).
        const deE = ORDEM_ETAPA[String(alvo.etapa || "")], paraE = ORDEM_ETAPA[String(d.etapa_destino || "")];
        if (deE != null && paraE != null && paraE - deE > 1) mot.push(`salto de etapa: ${alvo.etapa} → ${d.etapa_destino}. Sobe uma etapa por ciclo (primeiro crescimento)`);
        if (!String(d.proximo_passo || "").trim()) mot.push("mover_campanha exige proximo_passo (o que vem no próximo ciclo)");
    }
    if (["subir_roas_objetivo", "descer_roas_objetivo", "mover_campanha"].includes(d.acao)) {
        const p = d.roas_objetivo_proposto;
        if (d.acao !== "mover_campanha" && (p == null || !Number.isFinite(Number(p)))) mot.push("ajuste de ROAS objetivo exige roas_objetivo_proposto");
        if (p != null) {
            const etapa = d.etapa_destino || alvo.etapa;
            const fx = faixaRoas(etapa, f.regua);
            if (!fx) mot.push(`etapa sem faixa de ROAS objetivo: ${etapa}`);
            else if (p < fx[0] || (fx[1] != null && p > fx[1])) mot.push(`ROAS objetivo ${p} fora da faixa de ${etapa} (${fx[0]} a ${fx[1] ?? "sem teto"})`);
        }
    }
    if (d.acao === "ajustar_orcamento" && !(Number(d.orcamento_proposto) > 0)) mot.push("ajustar_orcamento exige orcamento_proposto");
    // Acompanhamento diário: SOP altera só no ciclo semanal, salvo estouro (e estouro só contém verba).
    if (f.frente === "acompanhamento_diario") {
        if (!ACOES_DIARIO.has(d.acao)) mot.push(`no acompanhamento diário a ação ${d.acao} não é permitida (só no ciclo semanal)`);
        const estouro = (f.alertas || []).some(a => (a.tipo === "estouro_orcamento" && a.alvo_id === d.alvo_id) || a.tipo === "meta_mes_estourando");
        if (["subir_roas_objetivo", "ajustar_orcamento"].includes(d.acao) && !estouro) mot.push("no acompanhamento diário, mudar ROAS ou orçamento só com estouro");
        if (d.acao === "ajustar_orcamento" && alvo.orcamento_diario != null && Number(d.orcamento_proposto) >= alvo.orcamento_diario) mot.push("no acompanhamento diário, orçamento só pode diminuir");
    }
    return mot;
}

export interface Validacao { aprovadas: Decisao[]; rejeitadas: { decisao: Decisao; motivos: string[] }[]; passou: boolean }

/** Confere todas as decisões. Também barra aumento de verba quando a estratégia é de contenção. */
export function validar(decisoes: Decisao[], f: Fatos, est?: Estrategia): Validacao {
    const aprovadas: Decisao[] = [], rejeitadas: { decisao: Decisao; motivos: string[] }[] = [], vistos = new Set<string>();
    // Remanejamento (LIVE-0511): na contenção, um aumento é permitido quando o mesmo pacote corta pelo menos o mesmo valor em outra campanha.
    const delta = (d: Decisao) => d?.acao === "ajustar_orcamento" && f.alvos[d.alvo_id]?.orcamento_diario != null ? Number(d.orcamento_proposto) - Number(f.alvos[d.alvo_id].orcamento_diario) : 0;
    const cortes = (decisoes || []).reduce((t, d) => t + Math.min(0, delta(d)), 0), aumentos = (decisoes || []).reduce((t, d) => t + Math.max(0, delta(d)), 0);
    const remaneja = aumentos > 0 && aumentos <= -cortes;
    for (const d of decisoes || []) {
        const mot = validarUma(d, f);
        const k = `${d?.alvo_id}|${d?.acao}`;
        if (vistos.has(k)) mot.push("decisão repetida para o mesmo alvo e ação");
        vistos.add(k);
        if (est?.postura === "contencao" && d?.acao === "ajustar_orcamento") {
            const atual = f.alvos[d.alvo_id]?.orcamento_diario;
            if (atual != null && Number(d.orcamento_proposto) > atual && !remaneja) mot.push("estratégia de contenção: não pode aumentar orçamento (só remanejar: cortar pelo menos o mesmo valor em outra campanha no mesmo pacote)");
        }
        if (mot.length) rejeitadas.push({ decisao: d, motivos: mot }); else aprovadas.push(d);
    }
    return { aprovadas, rejeitadas, passou: rejeitadas.length === 0 };
}

/* ───────── Comparação agente × gestor ───────── */

export type Lado = "os_dois" | "diferente" | "so_agente" | "so_gestor";
export interface MudancaGestor { tipo: string; entidade: string; entidade_id: string; nome: string; antes: string; depois: string }
export interface LinhaComparacao { alvo_id: string; lado: Lado; gestor: string; decisaoIdx: number | null }

const numDe = (s: string) => { const m = String(s || "").replace(/\./g, "").replace(",", ".").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };

/** Converte uma mudança da foto diária na ação equivalente do agente. */
export function acaoDaMudanca(m: MudancaGestor): string {
    switch (m.tipo) {
        case "campanha_roas": { const a = numDe(m.antes), d = numDe(m.depois); return a != null && d != null ? (d > a ? "subir_roas_objetivo" : "descer_roas_objetivo") : "ajustar_roas"; }
        case "campanha_orcamento": return "ajustar_orcamento";
        case "campanha_status": case "anuncio_status": return /paus|inativ/i.test(m.depois) ? "pausar" : "ativar";
        case "anuncio_trocou": case "anuncio_entrou": case "anuncio_saiu": return "mover_campanha";
        default: return m.tipo;
    }
}
const SEM_ACAO = new Set(["manter", "observacao", "dados_insuficientes", "abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao"]);

/**
 * Cruza as decisões do agente (dia D) com as mudanças do gestor na foto seguinte (D+1).
 * - agente propôs ação de Ads e o gestor fez a mesma no mesmo alvo → os_dois;
 * - os dois mexeram no alvo de jeitos diferentes → diferente;
 * - agente propôs manter/observar/tarefa e o gestor não mexeu → os_dois (manteve);
 * - agente propôs e o gestor não mexeu → so_agente; gestor mexeu sem decisão do agente → so_gestor.
 * Sem a foto do dia seguinte, o lado do gestor fica "aguardando".
 */
export function compararLinhas(decisoes: { alvo_id: string; acao: string }[], mudancas: MudancaGestor[] | null): (LinhaComparacao | { alvo_id: string; lado: "aguardando"; gestor: string; decisaoIdx: number })[] {
    if (mudancas == null) return decisoes.map((d, i) => ({ alvo_id: d.alvo_id, lado: "aguardando" as const, gestor: "aguardando a foto do dia seguinte", decisaoIdx: i }));
    const porAlvo = new Map<string, MudancaGestor[]>();
    for (const m of mudancas) { const k = m.entidade === "campanha" ? `CAMP-${m.entidade_id}` : m.entidade_id; porAlvo.set(k, [...(porAlvo.get(k) || []), m]); }
    const usados = new Set<string>(), out: LinhaComparacao[] = [];
    decisoes.forEach((d, i) => {
        const ms = porAlvo.get(d.alvo_id) || [];
        const texto = ms.map(m => `${m.tipo.replace(/_/g, " ")}: ${m.antes} → ${m.depois}`).join("; ");
        let lado: Lado;
        if (!ms.length) lado = SEM_ACAO.has(d.acao) ? "os_dois" : "so_agente";
        else lado = ms.some(m => acaoDaMudanca(m) === d.acao) ? "os_dois" : "diferente";
        if (ms.length) usados.add(d.alvo_id);
        out.push({ alvo_id: d.alvo_id, lado, gestor: texto || (SEM_ACAO.has(d.acao) ? "não mexeu" : "não fez"), decisaoIdx: i });
    });
    for (const [k, ms] of porAlvo) if (!usados.has(k)) out.push({ alvo_id: k, lado: "so_gestor", gestor: ms.map(m => `${m.nome}: ${m.tipo.replace(/_/g, " ")} ${m.antes} → ${m.depois}`).join("; "), decisaoIdx: null });
    return out;
}
