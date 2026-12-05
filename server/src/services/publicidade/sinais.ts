/**
 * Classificação por código (S1–S12): só parâmetros e fatos medidos contra a régua.
 * Não decide nada. Marca o que foge da rotina para o agente julgar com o contexto todo.
 * Testada em server/tests/publicidadeSinais.test.ts.
 */
import type { Regua } from "./config";

type M = { impressions?: number; clicks: number; cost: number; units: number; revenue: number };
interface Ad { item_id: string; mlb_id: string | null; title: string; status: string; campaign_id: string; campaign_name: string; j: Record<string, M | undefined> }
interface Camp { id: string; name: string; status: string; roas_target: number | null; budget: number | null; j: Record<string, M | undefined> }
export interface Listing { price: number | null; estoque: number | null }
export interface Faturamento { fat30: number | null; fat7: number | null }

export type Tom = "bad" | "warn" | "info" | "ok";
export interface Sinal { id: string; rotulo: string; detalhe: string; tom: Tom }
export type Etapa = "visibilidade" | "crescimento" | "rentabilidade" | "incubadora" | "catalogo" | "outra";

const roasDe = (m?: M) => (m && m.cost > 0 ? m.revenue / m.cost : null);
const acosDe = (m?: M) => (m && m.revenue > 0 ? (m.cost / m.revenue) * 100 : null);
const f2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f1 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const brl = (v: number) => `R$ ${f2(v)}`;
const x = (v: number | null) => (v == null ? "—" : `${f1(v)}x`);

/** Etapa do funil pelo nome da campanha; sem nome conhecido, pela faixa do ROAS objetivo. */
export function etapaDaCampanha(nome: string, roasObj: number | null, r: Regua): Etapa {
    const n = nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (/incub/.test(n)) return "incubadora";
    if (/catalog/.test(n)) return "catalogo";
    if (/visib|curva c/.test(n)) return "visibilidade";
    if (/cresc|curva b/.test(n)) return "crescimento";
    if (/rentab|curva a/.test(n)) return "rentabilidade";
    if (roasObj == null) return "outra";
    return roasObj <= r.visRoasMax ? "visibilidade" : roasObj <= r.cresRoasMax ? "crescimento" : "rentabilidade";
}

export const normalizarTitulo = (t: string) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export interface ClassificacaoConta {
    conta: Sinal[];
    campanhas: { id: string; nome: string; etapa: Etapa; sinais: Sinal[] }[];
    anuncios: { chave: string; titulo: string; campanha: string; etapa: Etapa | null; preco: number | null; estoque: number | null; inicio: boolean; sinais: Sinal[] }[];
    cobertura: { anunciosComGasto: number; comPreco: number };
}

/**
 * Classifica uma conta.
 * - ads e campanhas: saída de comparativo() (janelas 30d, 15d, 7d, d1).
 * - listing(ad): preço e estoque do anúncio, quando o painel conhece (pode faltar).
 */
export function classificar(ads: Ad[], camps: Camp[], r: Regua, listing: (ad: Ad) => Listing | null, fat: Faturamento): ClassificacaoConta {
    const etapaPorCamp = new Map(camps.map(c => [c.id, etapaDaCampanha(c.name, c.roas_target, r)]));
    const queda = 1 - r.quedaPiorandoPct / 100;

    // Conta (S11)
    const tot = (k: string) => camps.reduce((s, c) => { const m = c.j[k]; return m ? { cost: s.cost + m.cost, revenue: s.revenue + m.revenue } : s; }, { cost: 0, revenue: 0 });
    const t30 = tot("30d"), t7 = tot("7d");
    const conta: Sinal[] = [];
    const r30 = t30.cost > 0 ? t30.revenue / t30.cost : null, r7 = t7.cost > 0 ? t7.revenue / t7.cost : null;
    if (r7 != null && r7 <= r.roasConta) conta.push({ id: "S11", rotulo: "ROAS da conta abaixo da meta", detalhe: `ROAS 7d ${x(r7)} (meta acima de ${x(r.roasConta)})`, tom: "warn" });
    if (r7 != null && r30 != null && r7 < r30 * queda) conta.push({ id: "S11", rotulo: "Conta piorando", detalhe: `ROAS ${x(r30)} em 30d → ${x(r7)} em 7d`, tom: "bad" });
    if (fat.fat7 && fat.fat7 > 0 && t7.cost > 0) {
        const tacos = (t7.cost / fat.fat7) * 100;
        if (tacos >= r.tacosMax) conta.push({ id: "S11", rotulo: "TACOS acima", detalhe: `TACOS 7d ${f1(tacos)}% (abaixo de ${f1(r.tacosMax)}%)`, tom: "warn" });
    }

    // Campanhas (S9 e ROAS real × objetivo)
    const campanhas = camps.filter(c => c.status === "active" || (c.j["7d"]?.cost || 0) > 0).map(c => {
        const sinais: Sinal[] = [];
        const m7 = c.j["7d"], m30 = c.j["30d"], rr7 = roasDe(m7), rr30 = roasDe(m30);
        if (c.budget && m7 && m7.cost >= c.budget * 7 * 0.9) sinais.push({ id: "S9", rotulo: "Limitada pelo orçamento", detalhe: `gastou ${brl(m7.cost)} em 7d de ${brl(c.budget * 7)} possíveis`, tom: "info" });
        if (rr7 != null && c.roas_target && m7 && m7.clicks >= r.cliquesPorVenda && rr7 < c.roas_target * queda) sinais.push({ id: "S5", rotulo: "ROAS abaixo do objetivo", detalhe: `ROAS 7d ${x(rr7)} com objetivo ${x(c.roas_target)}`, tom: "warn" });
        if (rr7 != null && rr30 != null && m7 && m7.clicks >= r.cliquesPorVenda && rr7 < rr30 * queda) sinais.push({ id: "S5", rotulo: "Piorando", detalhe: `ROAS ${x(rr30)} em 30d → ${x(rr7)} em 7d`, tom: "bad" });
        return { id: c.id, nome: c.name, etapa: etapaPorCamp.get(c.id) || "outra", sinais };
    }).filter(c => c.sinais.length);

    let anunciosComGasto = 0, comPreco = 0;
    const anuncios = ads.map(ad => {
        const m30 = ad.j["30d"], m7 = ad.j["7d"];
        const gasto = (m30?.cost || 0) + (m7?.cost || 0) > 0;
        const lst = listing(ad);
        if (gasto) { anunciosComGasto++; if (lst?.price) comPreco++; }
        // Campanha que não veio na lista (removida ou de outro tipo): sem etapa, para não chutar.
        const etapa = ad.campaign_id ? etapaPorCamp.get(ad.campaign_id) ?? null : null;
        // "No início" (proxy até a pendência ser decidida): não gastou nada antes dos últimos 7 dias.
        const inicio = !!m7 && m7.cost > 0 && (m30?.cost || 0) - m7.cost < 0.01;
        const sinais: Sinal[] = [];
        if (m7 && m7.clicks > 0) {
            const cpc = m7.cost / m7.clicks, conv = (m7.units / m7.clicks) * 100, rr7 = roasDe(m7), rr30 = roasDe(m30), ac = acosDe(m7);
            // S1 CPC × preço
            if (lst?.price) {
                const limite = lst.price > r.cpcTetoAcimaDe ? r.cpcTeto : lst.price * r.cpcPctPreco / 100;
                // Junção dos fatores: até a margem tolerada, CPC acima só vira sinal se o ACOS também estiver acima.
                const margem = limite * (1 + r.cpcMargemPct / 100);
                const acosAlto = ac != null && ac > r.acosMax;
                if (cpc > margem || (cpc > limite && acosAlto)) {
                    const naMargem = cpc <= margem;
                    const consciente = etapa === "visibilidade" && m7.units > 0;
                    sinais.push({ id: "S1", rotulo: naMargem ? "CPC na margem com ACOS alto" : consciente ? "CPC acima, em visibilidade" : "CPC acima do ideal",
                        detalhe: `CPC ${brl(cpc)} com limite ${brl(limite)} (preço ${brl(lst.price)}${naMargem ? `, margem até ${brl(margem)}` : ""})${naMargem ? `; ACOS ${f1(ac!)}%` : consciente ? "; já vendendo: pode ser estratégia consciente" : ""}`,
                        tom: consciente && !naMargem ? "info" : "warn" });
                }
            }
            // S2 cliques sem venda
            const minCliques = inicio ? r.cliquesSemVendaNovo : r.cliquesPorVenda;
            if (m7.units === 0 && m7.clicks >= minCliques) sinais.push({ id: "S2", rotulo: "Cliques sem venda", detalhe: `${m7.clicks} cliques e nenhuma venda em 7d (limite ${minCliques}${inicio ? ", anúncio no início" : ""})`, tom: "bad" });
            // S3 conversão baixa (com venda)
            if (m7.units > 0 && m7.clicks >= r.cliquesPorVenda && conv < r.conversaoMin) sinais.push({ id: "S3", rotulo: "Conversão baixa", detalhe: `${f1(conv)}% em 7d (mínimo ${f1(r.conversaoMin)}%)${ac != null && ac <= r.acosMax ? "; ACOS saudável" : ""}`, tom: ac != null && ac <= r.acosMax ? "info" : "warn" });
            // S4 ACOS
            if (ac != null && ac > r.acosMax && m7.clicks >= r.cliquesPorVenda) sinais.push({ id: "S4", rotulo: "ACOS acima", detalhe: `ACOS ${f1(ac)}% em 7d (até ${f1(r.acosMax)}%)`, tom: "warn" });
            // S5 piorando
            if (rr7 != null && rr30 != null && m7.clicks >= r.cliquesPorVenda && rr7 < rr30 * queda) sinais.push({ id: "S5", rotulo: "Piorando", detalhe: `ROAS ${x(rr30)} em 30d → ${x(rr7)} em 7d`, tom: "bad" });
            // S6 pronto para subir de etapa
            if (rr7 != null && m7.units >= 2) {
                if (etapa === "visibilidade" && rr7 >= r.cresRoasMin) sinais.push({ id: "S6", rotulo: "Pronto para crescimento", detalhe: `ROAS 7d ${x(rr7)} e ${m7.units} vendas, em visibilidade`, tom: "ok" });
                if (etapa === "crescimento" && rr7 >= r.rentRoasMin && rr30 != null && rr30 >= r.rentRoasMin) sinais.push({ id: "S6", rotulo: "Pronto para rentabilidade", detalhe: `ROAS ${x(rr30)} em 30d e ${x(rr7)} em 7d, em crescimento`, tom: "ok" });
                if (etapa === "incubadora" && rr7 >= r.rentRoasMin) sinais.push({ id: "S6", rotulo: "Bom na incubadora", detalhe: `ROAS 7d ${x(rr7)} e ${m7.units} vendas`, tom: "ok" });
            }
        }
        const rr30 = roasDe(m30);
        // S7 bom fora de campanha
        if (!ad.campaign_id && rr30 != null && rr30 > r.roasConta && (m30?.units || 0) >= 2) sinais.push({ id: "S7", rotulo: "Bom e fora de campanha", detalhe: `ROAS ${x(rr30)} e ${m30!.units} vendas em 30d; hoje sem campanha`, tom: "warn" });
        // S8 sem estoque com bom ROAS
        // EMPTY no Ads = grupo sem anúncio ativo. Pode ser falta de estoque, mas também anúncio pausado ou inativo:
        // só chama de "sem estoque" quando o painel confirma estoque zero.
        if (ad.status === "EMPTY" && rr30 != null && rr30 > r.roasConta && (m30?.units || 0) >= 2) {
            const est = lst?.estoque;
            if (est === 0) sinais.push({ id: "S8", rotulo: "Sem estoque", detalhe: `ROAS ${x(rr30)} em 30d e estoque zero: pedir reposição`, tom: "info" });
            else sinais.push({ id: "S8", rotulo: "Sem anúncio ativo", detalhe: `o Ads marca o grupo como vazio (EMPTY), com ROAS ${x(rr30)} em 30d${est != null ? `; o painel mostra estoque ${est}: conferir se o anúncio está pausado ou inativo` : "; estoque não confirmado"}`, tom: "warn" });
        }
        return { chave: ad.mlb_id || ad.item_id, titulo: ad.title, campanha: ad.campaign_name, etapa, preco: lst?.price ?? null, estoque: lst?.estoque ?? null, inicio, sinais };
    }).filter(a => a.sinais.length);

    return { conta, campanhas, anuncios, cobertura: { anunciosComGasto, comPreco } };
}
