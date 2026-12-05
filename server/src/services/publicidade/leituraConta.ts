/**
 * Leitura da conta por código (live de 05/11/2026, LIVE-0511): contas prontas que o decisor recebe em fatos.leitura_conta.
 * - concentração do faturamento (quantos itens fazem 70%) e quem são os campeões;
 * - campeões misturados com anúncio novo ou sem venda na mesma campanha;
 * - simulação de remanejamento de verba com o ROAS de 7 dias (de quem devolve pouco para quem devolve muito e está no teto);
 * - próxima data sazonal.
 * Puro: sem banco, testável.
 */
import type { Regua } from "./config";
import type { ItemContexto } from "./agente";
import { etapaDaCampanha } from "./sinais";

type J = { cost?: number; revenue?: number; units?: number; clicks?: number };
export interface CampanhaComp { id: string; name: string; status: string; budget: number | null; roas_target: number | null; j: Record<string, J> }
export interface AnuncioComp { item_id: string; mlb_id: string | null; ad_group_id?: string; title: string; status: string; campaign_id: string; campaign_name: string; j: Record<string, J> }

export interface LeituraConta {
    concentracao: { itens_para_70pct: number; risco: boolean; campeoes: { anuncio: string; participacao_pct: number; campanha: string }[] } | null;
    campeoes_misturados: { campanha: string; campeoes: string[]; novos_ou_sem_venda: number; exemplos: string[] }[];
    campanhas_7d: { campanha: string; etapa: string; orcamento_diario: number | null; gasto_7d: number; teto_7d: number | null; no_teto: boolean; roas_7d: number | null }[];
    remanejamento: { de: string; para: string; valor_dia: number; roas_7d_de: number; roas_7d_para: number; faturamento_mes_perdido: number; faturamento_mes_ganho: number }[];
    data_sazonal: { nome: string; data: string; dias: number } | null;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const roas = (m?: J) => (m && (m.cost || 0) > 0 ? r2((m.revenue || 0) / (m.cost || 1)) : null);

/** Datas sazonais do varejo no Brasil (ano da data de referência e o seguinte). */
export function datasSazonais(ano: number): { nome: string; data: string }[] {
    const d = (m: number, dia: number) => `${ano}-${String(m).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    const nDomingo = (m: number, n: number) => { const p = new Date(Date.UTC(ano, m - 1, 1)); const off = (7 - p.getUTCDay()) % 7; return d(m, 1 + off + 7 * (n - 1)); };
    const ultSexta = (m: number) => { const u = new Date(Date.UTC(ano, m, 0)); const back = (u.getUTCDay() - 5 + 7) % 7; return d(m, u.getUTCDate() - back); };
    return [
        { nome: "Dia do Consumidor", data: d(3, 15) }, { nome: "Dia das Mães", data: nDomingo(5, 2) }, { nome: "Dia dos Namorados", data: d(6, 12) },
        { nome: "Dia dos Pais", data: nDomingo(8, 2) }, { nome: "Dia das Crianças", data: d(10, 12) }, { nome: "11.11", data: d(11, 11) },
        { nome: "Black Friday", data: ultSexta(11) }, { nome: "Natal", data: d(12, 25) },
    ];
}

export function proximaDataSazonal(hoje: string, janelaDias = 60): LeituraConta["data_sazonal"] {
    const ano = Number(hoje.slice(0, 4)), t0 = Date.parse(`${hoje}T12:00:00Z`);
    const prox = [...datasSazonais(ano), ...datasSazonais(ano + 1)]
        .map(x => ({ ...x, dias: Math.round((Date.parse(`${x.data}T12:00:00Z`) - t0) / 864e5) }))
        .filter(x => x.dias >= 0 && x.dias <= janelaDias).sort((a, b) => a.dias - b.dias)[0];
    return prox || null;
}

export function leituraDaConta(e: { campanhas: CampanhaComp[]; anuncios: AnuncioComp[]; itemDe?: (ad: any) => ItemContexto | null; regua: Regua; metaRoas: number; hoje: string }): LeituraConta {
    // Itens: um por anúncio, com a participação no faturamento da conta (aba Métricas).
    const itens = e.anuncios.map(a => ({ a, it: e.itemDe?.(a) || null }));
    const comPart = itens.filter(x => (x.it as any)?.participacao_faturamento_pct > 0).sort((x, y) => (y.it as any).participacao_faturamento_pct - (x.it as any).participacao_faturamento_pct);
    let acum = 0; const campeoes: typeof comPart = [];
    for (const x of comPart) { if (acum >= 70) break; campeoes.push(x); acum += (x.it as any).participacao_faturamento_pct; }
    const concentracao = comPart.length ? {
        itens_para_70pct: acum >= 70 ? campeoes.length : comPart.length, risco: acum >= 70 && campeoes.length <= 3,
        campeoes: campeoes.slice(0, 8).map(x => ({ anuncio: x.a.title, participacao_pct: r2((x.it as any).participacao_faturamento_pct), campanha: x.a.campaign_name })),
    } : null;

    // Campeões dividindo campanha com anúncio novo ou sem venda.
    const ids = new Set(campeoes.map(x => x.a.mlb_id || x.a.item_id));
    const porCamp = new Map<string, typeof itens>();
    for (const x of itens) if (x.a.status === "active") porCamp.set(String(x.a.campaign_id), [...(porCamp.get(String(x.a.campaign_id)) || []), x]);
    const campeoes_misturados: LeituraConta["campeoes_misturados"] = [];
    for (const [, xs] of porCamp) {
        const cps = xs.filter(x => ids.has(x.a.mlb_id || x.a.item_id));
        if (!cps.length) continue;
        const fracos = xs.filter(x => !ids.has(x.a.mlb_id || x.a.item_id) && (!x.it || x.it.unidades_30d === 0 || (x.it.dias_com_venda_14d ?? 1) === 0));
        if (fracos.length) campeoes_misturados.push({ campanha: xs[0].a.campaign_name, campeoes: cps.map(x => x.a.title).slice(0, 4), novos_ou_sem_venda: fracos.length, exemplos: fracos.map(x => x.a.title).slice(0, 3) });
    }

    // Campanhas no 7d: teto (orçamento × 7) e ROAS; simulação de remanejamento.
    const camps = e.campanhas.filter(c => c.status === "active" || (c.j?.["7d"]?.cost || 0) > 0).map(c => {
        const g7 = c.j?.["7d"]?.cost || 0, teto = c.budget ? c.budget * 7 : null;
        return { c, etapa: etapaDaCampanha(c.name || "", c.roas_target ?? null, e.regua) as string, g7, teto, noTeto: teto != null && g7 >= teto * 0.9, r7: roas(c.j?.["7d"]) };
    });
    const campanhas_7d = camps.map(x => ({ campanha: x.c.name, etapa: x.etapa, orcamento_diario: x.c.budget, gasto_7d: r2(x.g7), teto_7d: x.teto, no_teto: x.noTeto, roas_7d: x.r7 }));
    const receptoras = camps.filter(x => x.noTeto && x.r7 != null && x.r7 >= e.metaRoas).sort((a, b) => (b.r7 || 0) - (a.r7 || 0));
    // Visibilidade não é doadora: é investimento de giro (LIVE-0511).
    const doadoras = camps.filter(x => x.etapa !== "visibilidade" && x.c.budget && x.g7 > 0 && x.r7 != null && x.r7 < e.metaRoas * 0.8).sort((a, b) => (a.r7 || 0) - (b.r7 || 0));
    const remanejamento: LeituraConta["remanejamento"] = [];
    for (let i = 0; i < Math.min(3, doadoras.length, receptoras.length); i++) {
        const d = doadoras.at(i)!, r = receptoras.at(i)!;
        const valor = r2(Math.max(5, Math.round((d.c.budget || 0) * 0.3)));
        remanejamento.push({ de: d.c.name, para: r.c.name, valor_dia: valor, roas_7d_de: d.r7!, roas_7d_para: r.r7!, faturamento_mes_perdido: r2(valor * 30 * d.r7!), faturamento_mes_ganho: r2(valor * 30 * r.r7!) });
    }
    return { concentracao, campeoes_misturados, campanhas_7d, remanejamento, data_sazonal: proximaDataSazonal(e.hoje) };
}
