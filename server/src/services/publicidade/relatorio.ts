/**
 * Relatório semanal (pub-relatorio), lógica pura. Depois da análise semanal, monta a mensagem da conta para o cliente
 * no formato do SOP: como foi a semana, o que foi feito/recomendado e o que depende do cliente.
 * Fase 1: fica como RASCUNHO no painel para o dono aprovar ou editar; nada é enviado.
 * O validador confere que todo valor em R$ e todo ROAS citado existe nos números dados. Testes em publicidadeRelatorio.test.ts.
 */

export interface InsumosRelatorio {
    conta: string;
    semana: { ate: string; investimento_7d: number; receita_7d: number; roas_7d: number | null; vendas_7d: number; media_semanal_30d: { investimento: number; receita: number; roas: number | null; vendas: number } };
    metas: { investimento: number | null; roas: number | null } | null;
    postura: string;
    mudancas: { alvo: string; sugestao: string; porque: string }[];
    tarefas: { alvo: string; sugestao: string }[];
    pedidos_do_cliente: { id: string; pedido: string }[];
    fora_do_ads: string[];
    /** Conversa a ter com o cliente sobre o ritmo de investimento (gasto acima do combinado). */
    alinhar_com_cliente?: string | null;
    /** Ritmo do mês: gasto até ontem e projeção contra a meta de investimento. */
    ritmo_mes?: { gasto_mes: number; projecao_mes: number; meta_investimento: number | null; pct_projecao: number | null } | null;
    /** Remanejamento simulado (LIVE-0511) e próxima data sazonal. */
    remanejamento?: { de: string; para: string; valor_dia: number; faturamento_mes_perdido: number; faturamento_mes_ganho: number }[];
    data_sazonal?: { nome: string; data: string; dias: number } | null;
}

export interface Relatorio { mensagem: string; destaques: string[]; depende_do_cliente: string[]; leitura_cliente?: string[]; fora_do_ads_cliente?: { item: string; o_que_fazemos: string }[] }

export function montarSistemaRelatorio(listas: Record<string, string[]>): string {
    const l = (t: string, xs?: string[]) => (xs?.length ? `## ${t}\n${xs.map(x => `- ${x}`).join("\n")}\n` : "");
    return [`Você escreve o relatório semanal de Publicidade (Mercado Livre Ads) que a Mercado Mind manda para o cliente no WhatsApp.
Fase atual: o agente recomenda e a equipe executa. Então escreva "recomendamos"/"vamos ajustar", nunca "ajustamos" ou "alteramos" (nada foi executado ainda).`,
        l("Estrutura do relatório", listas["rel-estrutura"]), l("O que considerar", listas["rel-le"]), l("O que entregar", listas["rel-entrega"]),
        `## Regras
- Use só os números dados. Valores em R$ com vírgula decimal (R$ 1.234,56). ROAS com uma casa (ROAS 7,3).
- Curto: no máximo 12 linhas. Tom próximo e profissional, sem jargão. *negrito* do WhatsApp só nos números-chave.
- Compare a semana com a média semanal dos últimos 30 dias. Não invente causa.
- A lógica que o cliente precisa enxergar é gastar melhor, não mais: verba no que já vende, tirada do que devolve pouco. Se houver remanejamento, explique com os números dados (o que sai, para onde vai, o que se espera ganhar).
- Se houver data_sazonal próxima, diga o que estamos fazendo para ela (posicionar os anúncios antes, verba e estoque garantidos) e o que depende do cliente (estoque).
- Termine com o que depende do cliente (estoque, preço, aprovação), se houver. Se houver alinhar_com_cliente, faça essa pergunta ao cliente com os números dados, de forma direta e sem alarme.
- Sem emoji.

- fora_do_ads_cliente: até 6 pontos fora da publicidade (preço, estoque, promoção, fotos, experiência de compra), um por produto, escritos para o cliente: o que vimos e o que estamos fazendo ou precisamos dele, em 1 frase. Sem termos internos (tarefa, HOLD, stand by, robô, curva, etapa, nome de campanha, ROAS objetivo).
- leitura_cliente: 3 frases curtas para a apresentação ao cliente (o que a semana mostrou, em linguagem de cliente, com número): sem jargão interno (contenção, régua, postura, ACOS, curva), sem nomes de regra.

Saída: SÓ um JSON {"mensagem": "...", "destaques": ["..."], "depende_do_cliente": ["..."], "leitura_cliente": ["...", "...", "..."], "fora_do_ads_cliente": [{"item": "<produto>", "o_que_fazemos": "<1 frase para o cliente>"}]}`].filter(Boolean).join("\n");
}

export function montarPedidoRelatorio(i: InsumosRelatorio): string { return `<dados>\n${JSON.stringify(i)}\n</dados>`; }

export function extrairRelatorio(texto: string): Relatorio | null {
    const t = String(texto || "").replace(/```(json)?/g, "");
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try {
        const o = JSON.parse(t.slice(a, b + 1));
        if (typeof o?.mensagem !== "string" || !o.mensagem.trim()) return null;
        return { mensagem: o.mensagem.trim(), destaques: Array.isArray(o.destaques) ? o.destaques.map(String).slice(0, 6) : [], depende_do_cliente: Array.isArray(o.depende_do_cliente) ? o.depende_do_cliente.map(String).slice(0, 6) : [], leitura_cliente: Array.isArray(o.leitura_cliente) ? o.leitura_cliente.map(String).slice(0, 4) : [],
            fora_do_ads_cliente: Array.isArray(o.fora_do_ads_cliente) ? o.fora_do_ads_cliente.filter((x: any) => x && x.item && x.o_que_fazemos).slice(0, 6).map((x: any) => ({ item: String(x.item).slice(0, 90), o_que_fazemos: String(x.o_que_fazemos).slice(0, 220) })) : [] };
    } catch { return null; }
}

const brNum = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

/** Todos os números do insumo (para conferir o texto). */
function numerosDe(v: unknown, out: number[] = []): number[] {
    if (typeof v === "number" && Number.isFinite(v)) out.push(v);
    // Números dentro dos textos das decisões (ex.: "ROAS 7d de 20,9") também valem: vieram de decisões já validadas.
    else if (typeof v === "string") for (const m of v.matchAll(/\d[\d.]*(?:,\d+)?/g)) { const n = brNum(m[0]); if (Number.isFinite(n)) out.push(n); }
    else if (Array.isArray(v)) v.forEach(x => numerosDe(x, out));
    else if (v && typeof v === "object") Object.values(v).forEach(x => numerosDe(x, out));
    return out;
}

/** Confere R$ e ROAS citados contra os números dados (1% de folga, arredondamento). */
export function validarRelatorio(r: Relatorio, i: InsumosRelatorio): string[] {
    const ok = numerosDe(i);
    const bate = (n: number) => ok.some(x => Math.abs(x - n) <= Math.max(0.6, Math.abs(x) * 0.01));
    const erros: string[] = [];
    const comNumeros = [r.mensagem, ...(r.leitura_cliente || []), ...(r.fora_do_ads_cliente || []).map(x => x.o_que_fazemos)].join("\n");
    for (const m of comNumeros.matchAll(/R\$\s*([\d.]+(?:,\d+)?)/g)) { const n = brNum(m[1]); if (!bate(n)) erros.push(`valor R$ ${m[1]} não está nos dados`); }
    for (const m of comNumeros.matchAll(/ROAS\s*(?:de\s*)?([\d]+(?:,\d+)?)/gi)) { const n = brNum(m[1]); if (!bate(n)) erros.push(`ROAS ${m[1]} não está nos dados`); }
    if (/\b(ajustamos|alteramos|pausamos|movemos|subimos|reduzimos)\b/i.test(r.mensagem)) erros.push("fase de recomendação: não diga que algo já foi feito");
    if (r.mensagem.split("\n").length > 16) erros.push("mensagem longa demais (máximo 12 linhas)");
    return erros;
}

/** Números da semana a partir dos totais da conta (janelas 7d e 30d). */
export function semanaDe(totais: Partial<Record<"30d" | "7d", { custo: number; receita: number; roas: number; unidades: number }>>, ate: string): InsumosRelatorio["semana"] {
    const s7 = totais["7d"], s30 = totais["30d"];
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const m = s30 ? { investimento: r2(s30.custo * 7 / 30), receita: r2(s30.receita * 7 / 30), roas: s30.custo > 0 ? r2(s30.receita / s30.custo) : null, vendas: Math.round(s30.unidades * 7 / 30) } : { investimento: 0, receita: 0, roas: null, vendas: 0 };
    return { ate, investimento_7d: s7?.custo || 0, receita_7d: s7?.receita || 0, roas_7d: s7 && s7.custo > 0 ? s7.roas : null, vendas_7d: s7?.unidades || 0, media_semanal_30d: m };
}
