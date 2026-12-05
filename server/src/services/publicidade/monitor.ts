/**
 * Acompanhamento diário (monitor), lógica pura. Olha o dia anterior (janela d1) contra os 7 dias e só alerta.
 * SOP: monitorar todo dia, alterar só no ciclo semanal, salvo estouro. Por isso:
 *  - o decisor faz a análise completa de cada conta uma vez por semana (dia fixo por conta, de segunda a sexta);
 *  - nos outros dias, só as contas com alerta grave chamam o decisor, focado nos alvos do alerta (frente acompanhamento_diario).
 * Testado em server/tests/publicidadeMonitor.test.ts.
 */
import type { Regua } from "./config";
import { metricas } from "./agente";

export type TipoAlerta = "estouro_orcamento" | "cpc_disparado" | "cliques_sem_venda" | "parou_de_gastar" | "meta_mes_estourando";
export interface Alerta { tipo: TipoAlerta; grave: boolean; alvo_id: string; alvo_nome: string; detalhe: string; numeros: Record<string, number | null> }

export const ROTULO_ALERTA: Record<TipoAlerta, string> = {
    estouro_orcamento: "Estouro de orçamento", cpc_disparado: "CPC disparado", cliques_sem_venda: "Muitos cliques sem venda",
    parou_de_gastar: "Campanha parou de gastar", meta_mes_estourando: "Meta do mês estourando",
};

type M = { clicks: number; cost: number; units: number; revenue: number };
type Camp = { id: string; name: string; status: string; budget: number | null; j: Record<string, M> };
type Ad = { item_id: string; mlb_id: string | null; title: string; status: string; campaign_id: string; j: Record<string, M> };

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Alertas de uma conta a partir da coleta do dia.
 * - Estouro: gasto de ontem acima do orçamento diário + estouroOrcPct (grave).
 * - CPC disparado: CPC de ontem acima do CPC de 7 dias + cpcDisparadoPct (100% = o dobro), com 10+ cliques ontem (grave em anúncio com gasto relevante).
 * - Cliques sem venda: anúncio com cliquesSemVendaDia+ cliques ontem e 0 venda (grave).
 * - Parou de gastar: campanha ativa que gastava nos 7 dias e ontem gastou 0 (não grave: costuma ser estoque ou anúncio pausado).
 * - Meta do mês: gasto do mês projetado acima de 110% da meta de investimento (grave; o estratégico vira contenção).
 */
export function alertasDaConta(comp: { campanhas: Camp[]; anuncios: Ad[] }, regua: Regua, mes?: { gastoMes: number; diaDoMes: number; diasNoMes: number; metaInvestimento: number | null } | null): Alerta[] {
    const out: Alerta[] = [];
    for (const c of comp.campanhas) {
        if (c.status !== "active") continue;
        const d1 = metricas(c.j["d1"]), s7 = metricas(c.j["7d"]);
        if (d1 && c.budget && c.budget > 0 && d1.custo > c.budget * (1 + regua.estouroOrcPct / 100))
            out.push({ tipo: "estouro_orcamento", grave: true, alvo_id: `CAMP-${c.id}`, alvo_nome: c.name, detalhe: `Gastou R$ ${d1.custo.toFixed(2)} ontem com orçamento de R$ ${c.budget.toFixed(2)}/dia (+${Math.round((d1.custo / c.budget - 1) * 100)}%).`, numeros: { gasto_ontem: d1.custo, orcamento: c.budget } });
        if (d1 && s7 && d1.cliques >= 10 && s7.cpc > 0 && d1.cpc > s7.cpc * (1 + regua.cpcDisparadoPct / 100))
            out.push({ tipo: "cpc_disparado", grave: d1.custo >= 20, alvo_id: `CAMP-${c.id}`, alvo_nome: c.name, detalhe: `CPC de ontem R$ ${d1.cpc.toFixed(2)} contra R$ ${s7.cpc.toFixed(2)} na média de 7 dias.`, numeros: { cpc_ontem: d1.cpc, cpc_7d: s7.cpc, cliques_ontem: d1.cliques } });
        if (s7 && s7.custo > 0 && (!d1 || d1.custo === 0) && s7.custo / 7 >= 5)
            out.push({ tipo: "parou_de_gastar", grave: false, alvo_id: `CAMP-${c.id}`, alvo_nome: c.name, detalhe: `Gastava R$ ${(s7.custo / 7).toFixed(2)}/dia na média de 7 dias e ontem não gastou.`, numeros: { gasto_7d: s7.custo, gasto_ontem: d1?.custo ?? 0 } });
    }
    for (const a of comp.anuncios) {
        const d1 = metricas(a.j["d1"]), s7 = metricas(a.j["7d"]);
        if (!d1) continue;
        const id = a.mlb_id || a.item_id;
        if (d1.cliques >= regua.cliquesSemVendaDia && d1.unidades === 0)
            out.push({ tipo: "cliques_sem_venda", grave: true, alvo_id: id, alvo_nome: a.title, detalhe: `${d1.cliques} cliques ontem e nenhuma venda (R$ ${d1.custo.toFixed(2)} gastos).`, numeros: { cliques_ontem: d1.cliques, gasto_ontem: d1.custo, vendas_7d: s7?.unidades ?? null } });
        else if (s7 && d1.cliques >= 10 && s7.cpc > 0 && d1.cpc > s7.cpc * (1 + regua.cpcDisparadoPct / 100) && d1.custo >= 10)
            out.push({ tipo: "cpc_disparado", grave: true, alvo_id: id, alvo_nome: a.title, detalhe: `CPC de ontem R$ ${d1.cpc.toFixed(2)} contra R$ ${s7.cpc.toFixed(2)} na média de 7 dias.`, numeros: { cpc_ontem: d1.cpc, cpc_7d: s7.cpc, cliques_ontem: d1.cliques } });
    }
    if (mes?.metaInvestimento && mes.diaDoMes > 0) {
        const proj = r2((mes.gastoMes / mes.diaDoMes) * mes.diasNoMes);
        if (proj > mes.metaInvestimento * 1.1)
            out.push({ tipo: "meta_mes_estourando", grave: true, alvo_id: "CONTA", alvo_nome: "Conta", detalhe: `No ritmo de ${mes.diaDoMes} dias, o mês fecha em R$ ${proj.toFixed(0)} de Ads contra meta de R$ ${mes.metaInvestimento.toFixed(0)}.`, numeros: { gasto_mes: r2(mes.gastoMes), projecao: proj, meta: mes.metaInvestimento } });
    }
    return out;
}

/** Dia fixo da análise semanal da conta: 1 (segunda) a 5 (sexta), espalhando as contas pela semana. */
export function diaSemanalDaConta(ownerId: string): number {
    let h = 0;
    for (const ch of ownerId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return (h % 5) + 1;
}

/** Dia da semana em São Paulo (0 = domingo). */
export function diaDaSemanaSP(d: Date): number {
    return new Date(d.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })).getDay();
}
