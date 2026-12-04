/**
 * Agente de Publicidade em MODO SOMBRA (otimização semanal), lógica pura (sem banco e sem IA).
 * - montarPacote: o código junta os fatos (4 janelas, sinais, mudanças, régua). O agente só vê isso.
 * - instrucoes: o texto vem da aba Agente (o que o Pedro editou vale).
 * - conferir: o código confere cada decisão do agente antes de ela aparecer (números, alvo, regras duras).
 * O agente nunca altera nada no Mercado Livre: só propõe. Testado em server/tests/publicidadeAgente.test.ts.
 */
import * as z from "zod/v4";
import { FRENTES, GERAIS, type Regua } from "./config";
import type { ClassificacaoConta } from "./sinais";

type M = { clicks: number; cost: number; units: number; revenue: number; impressions?: number };
const r2 = (v: number) => Math.round(v * 100) / 100;
const metr = (m?: M) => !m ? null : {
    custo: r2(m.cost), receita: r2(m.revenue), cliques: m.clicks, vendas: m.units,
    roas: m.cost > 0 ? r2(m.revenue / m.cost) : null, acos_pct: m.revenue > 0 ? r2(m.cost / m.revenue * 100) : null,
    cpc: m.clicks > 0 ? r2(m.cost / m.clicks) : null, conversao_pct: m.clicks > 0 ? r2(m.units / m.clicks * 100) : null,
};
const JANELAS = ["30d", "15d", "7d", "d1"] as const;

export interface Pacote {
    conta: { owner_id: string; cliente: string; janelas: Record<string, ReturnType<typeof metr>>; faturamento_7d: number | null; faturamento_30d: number | null; sinais: { id: string; rotulo: string; detalhe: string }[] };
    campanhas: { id: string; nome: string; etapa: string; status: string; roas_objetivo: number | null; orcamento_dia: number | null; janelas: Record<string, ReturnType<typeof metr>>; sinais: { id: string; rotulo: string; detalhe: string }[] }[];
    anuncios: { id: string; titulo: string; campanha: string; etapa: string | null; status: string; preco: number | null; estoque: number | null; no_inicio: boolean; janelas: Record<string, ReturnType<typeof metr>>; sinais: { id: string; rotulo: string; detalhe: string }[] }[];
    mudancas_7d: { dia: string; origem: string; o_que: string; alvo: string; antes: string; depois: string }[];
    regua: Regua;
    anuncios_rotina: number;
}

/** Junta os fatos. Só anúncios COM sinal entram detalhados; os demais são rotina (contados). */
export function montarPacote(input: {
    owner_id: string; cliente: string; comp: { janelas: Record<string, any>; campanhas: any[]; anuncios: any[] };
    classificacao: ClassificacaoConta; mudancas: any[]; regua: Regua; fat: { fat7: number | null; fat30: number | null };
}): Pacote {
    const { comp, classificacao: c } = input;
    const jan = (j: Record<string, M | undefined>) => Object.fromEntries(JANELAS.map(k => [k, metr(j?.[k])]));
    const campSinais = new Map(c.campanhas.map(x => [x.id, x]));
    const adSinais = new Map(c.anuncios.map(x => [x.chave, x]));
    const totalJ = Object.fromEntries(JANELAS.map(k => [k, metr(comp.janelas?.[k]?.totals?.campaigns)]));
    return {
        conta: { owner_id: input.owner_id, cliente: input.cliente, janelas: totalJ, faturamento_7d: input.fat.fat7, faturamento_30d: input.fat.fat30, sinais: c.conta.map(s => ({ id: s.id, rotulo: s.rotulo, detalhe: s.detalhe })) },
        campanhas: comp.campanhas.filter(x => x.status === "active" || (x.j?.["30d"]?.cost || 0) > 0).map(x => ({
            id: String(x.id), nome: x.name, etapa: campSinais.get(String(x.id))?.etapa || "", status: x.status, roas_objetivo: x.roas_target, orcamento_dia: x.budget,
            janelas: jan(x.j), sinais: (campSinais.get(String(x.id))?.sinais || []).map(s => ({ id: s.id, rotulo: s.rotulo, detalhe: s.detalhe })),
        })),
        anuncios: comp.anuncios.filter(a => adSinais.has(a.mlb_id || a.item_id)).map(a => {
            const s = adSinais.get(a.mlb_id || a.item_id)!;
            return { id: String(a.mlb_id || a.item_id), titulo: a.title, campanha: a.campaign_name || "sem campanha", etapa: s.etapa, status: a.status, preco: s.preco, estoque: s.estoque, no_inicio: s.inicio, janelas: jan(a.j), sinais: s.sinais.map(x => ({ id: x.id, rotulo: x.rotulo, detalhe: x.detalhe })) };
        }),
        mudancas_7d: (input.mudancas || []).slice(0, 60).map(m => ({ dia: m.dia, origem: m.origem, o_que: m.rotulo || m.tipo, alvo: m.nome, antes: m.antes, depois: m.depois })),
        regua: input.regua,
        anuncios_rotina: Math.max(0, comp.anuncios.filter(a => (a.j?.["30d"]?.cost || 0) + (a.j?.["7d"]?.cost || 0) > 0).length - adSinais.size),
    };
}

/** Texto do sistema: o que está na aba Agente (Geral + Otimização semanal) + o formato de saída. */
export function instrucoes(listas: Record<string, string[]>): string {
    const bloco = (id: string, titulo: string) => `## ${titulo}\n${(listas[id] || []).map(l => `- ${l}`).join("\n")}`;
    const otm = FRENTES.find(f => f.key === "otimizacao-semanal")!;
    return [
        "Você é o Agente de Publicidade da Mercado Mind em MODO SOMBRA: propõe decisões de Mercado Ads para comparação com o gestor humano. Nada do que você propõe é executado.",
        "Use SOMENTE os fatos do pacote entre <pacote></pacote>. Não invente número, causa, contexto, margem, estoque ou histórico. Se faltar dado para decidir, a ação é \"dados_insuficientes\" e você diz o que falta.",
        "Os sinais (S1–S11) foram calculados pelo código: são pontos de atenção, não decisões. Decida com o contexto todo (as 4 janelas, a etapa da campanha, as mudanças recentes, preço e estoque).",
        ...GERAIS.map(b => bloco(b.id, b.titulo)),
        `# Frente: ${otm.titulo}`,
        ...otm.blocos.filter(b => !b.id.endsWith("-comparar") && !b.id.endsWith("-quando")).map(b => bloco(b.id, b.titulo)),
        "## Saída",
        "- Uma decisão por anúncio com sinal, por campanha com sinal e, se couber, para a conta. Anúncio sem sinal é rotina: não decida sobre ele.",
        "- Em numeros_citados, liste cada número da evidência exatamente como está no pacote (janela, métrica, valor). O código confere: número que não existe descarta a decisão.",
        "- Pausar só quando o pacote mostra que a correção já foi tentada e não funcionou (mudanças anteriores). Sem isso, a ação certa é revisar_anuncio.",
        "- Responda SOMENTE com JSON válido no formato pedido, sem texto antes ou depois.",
    ].join("\n\n");
}

export const ACOES = ["manter", "revisar_anuncio", "mover_campanha", "subir_roas_objetivo", "baixar_roas_objetivo", "subir_orcamento", "baixar_orcamento", "pausar", "repor_estoque", "confirmar_com_gestor", "dados_insuficientes"] as const;
export const METRICAS = ["custo", "receita", "cliques", "vendas", "roas", "acos_pct", "cpc", "conversao_pct", "preco", "estoque", "roas_objetivo", "orcamento_dia"] as const;

export const SaidaSchema = z.object({
    resumo_da_conta: z.string().describe("2 a 4 frases: como a conta está e o que mais pesa, citando números do pacote."),
    decisoes: z.array(z.object({
        alvo_tipo: z.enum(["anuncio", "campanha", "conta"]),
        alvo_id: z.string().describe("id do anúncio (campo id), da campanha (campo id) ou o owner_id da conta, exatamente como no pacote"),
        acao: z.enum(ACOES),
        destino: z.string().optional().describe("campanha de destino quando a ação é mover_campanha; valor novo quando muda ROAS objetivo ou orçamento"),
        regra: z.string().describe("o item da régua/configuração que embasa (ex.: 'otm-matriz: muitos cliques e nenhuma venda', 'S6')"),
        evidencia: z.object({ "30d": z.string(), "7d": z.string(), ontem: z.string() }).describe("o que cada janela mostra, com números"),
        tendencia: z.enum(["melhorando", "estavel", "piorando", "sem_dado"]),
        confianca: z.enum(["Seguro", "Provável", "Suposição"]),
        alternativa_descartada: z.string(),
        o_que_mudaria: z.string(),
        numeros_citados: z.array(z.object({ janela: z.enum(["30d", "15d", "7d", "d1", "atual"]), metrica: z.enum(METRICAS), valor: z.number() })).min(1),
    })),
});
export type Saida = z.infer<typeof SaidaSchema>;
export type Decisao = Saida["decisoes"][number];

export interface Conferida extends Decisao { alvo_nome: string; valida: boolean; motivo: string | null }

/** O código confere cada decisão. Inválida fica registrada (aprendizado), mas não aparece como proposta. */
export function conferir(saida: Saida, p: Pacote): Conferida[] {
    const anuncios = new Map(p.anuncios.map(a => [a.id, a]));
    const campanhas = new Map(p.campanhas.map(c => [c.id, c]));
    const pausouAntes = new Set(p.mudancas_7d.filter(m => m.origem === "gestor").map(m => m.alvo));
    return saida.decisoes.map(d => {
        const motivos: string[] = [];
        let alvo_nome = "";
        let fonte: { janelas: Record<string, any>; extra: Record<string, number | null> } | null = null;
        if (d.alvo_tipo === "anuncio") {
            const a = anuncios.get(d.alvo_id);
            if (!a) motivos.push("anúncio não está entre os que têm sinal");
            else { alvo_nome = a.titulo; fonte = { janelas: a.janelas, extra: { preco: a.preco, estoque: a.estoque } }; }
        } else if (d.alvo_tipo === "campanha") {
            const c = campanhas.get(d.alvo_id);
            if (!c) motivos.push("campanha não existe no pacote");
            else { alvo_nome = c.nome; fonte = { janelas: c.janelas, extra: { roas_objetivo: c.roas_objetivo, orcamento_dia: c.orcamento_dia } }; }
        } else {
            alvo_nome = p.conta.cliente; fonte = { janelas: p.conta.janelas, extra: {} };
        }
        if (fonte) for (const n of d.numeros_citados) {
            const real = n.janela === "atual" ? fonte.extra[n.metrica] : fonte.janelas?.[n.janela]?.[n.metrica];
            const ok = typeof real === "number" && Math.abs(real - n.valor) <= Math.max(0.02 * Math.abs(real), 0.06);
            if (!ok) { motivos.push(`número não confere: ${n.metrica} ${n.janela} = ${n.valor}${typeof real === "number" ? ` (dado: ${real})` : " (não existe no pacote)"}`); break; }
        }
        if (d.acao === "pausar" && !pausouAntes.has(alvo_nome)) motivos.push("pausar sem correção anterior registrada: pela regra, primeiro revisar o anúncio");
        if (d.acao === "pausar" && d.alvo_tipo === "campanha" && /visib/i.test(alvo_nome)) motivos.push("desligar visibilidade exige instrução do cliente registrada");
        return { ...d, alvo_nome, valida: motivos.length === 0, motivo: motivos.length ? motivos.join("; ") : null };
    });
}
