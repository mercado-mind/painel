/**
 * Ciclo de aprendizado do Agente de Publicidade, lógica pura (sem banco nem rede).
 *
 * Sem comparação com o gestor, o agente aprende de duas fontes:
 *  1. Resultado em D+7 (código): 7 dias depois da decisão, o alvo é medido de novo. Em simulação nada foi executado,
 *     então o que se mede é se o diagnóstico se sustentou (o problema continuou, a oportunidade se manteve)
 *     e se alguém mexeu no alvo na direção sugerida (aí mede o efeito).
 *  2. Avaliação do dono (concordo/discordo + comentário), lida pelo Aprendiz (agente), que propõe padrões.
 *     Padrão só vale depois que o dono aprova; aprovado, entra nas instruções do decisor.
 *
 * Testado em server/tests/publicidadeAprendizado.test.ts.
 */
import type { Metricas } from "./agente";

/* ───────── Resultado em D+7 ───────── */

export type Previsao = "confirmou" | "nao_confirmou" | "inconclusivo";
export interface Medida { custo: number; unidades: number; receita: number; roas: number; acos: number; cpc: number; cliques: number }
export interface MudancaAlvo { dia: string; tipo: string; antes: string | null; depois: string | null }
export interface ResultadoD7 {
    dia_decisao: string;
    dia_medido: string;
    acao: string;
    antes: Medida | null;
    depois: Medida | null;
    variacao: { roas_pct: number | null; unidades_pct: number | null; custo_pct: number | null };
    mudancas: MudancaAlvo[];
    seguiu_sugestao: boolean;
    previsao: Previsao;
    leitura: string;
}

/** Ações que apontam um problema (o diagnóstico se confirma se o problema continua sem ação). */
const PROBLEMA = new Set(["subir_roas_objetivo", "abrir_tarefa_conversao", "abrir_tarefa_revisao", "pausar", "desligar_visibilidade", "aviso_reposicao"]);
/** Ações que apontam uma oportunidade (se confirma se o bom desempenho se manteve). */
const OPORTUNIDADE = new Set(["ajustar_orcamento", "mover_campanha", "descer_roas_objetivo", "manter"]);
/** Tipo de mudança no Mercado Ads que corresponde a seguir a sugestão. */
const MUDANCA_DA_ACAO: Record<string, string[]> = {
    subir_roas_objetivo: ["campanha_roas"], descer_roas_objetivo: ["campanha_roas"], ajustar_orcamento: ["campanha_orcamento"],
    mover_campanha: ["anuncio_trocou"], pausar: ["anuncio_status", "campanha_status", "anuncio_saiu"], desligar_visibilidade: ["campanha_status"],
    aviso_reposicao: ["anuncio_status"],
};

const r1 = (v: number) => Math.round(v * 10) / 10;
const pct = (a: number, b: number) => (a > 0 ? r1(((b - a) / a) * 100) : null);
export function medida(m?: Partial<Metricas> | null): Medida | null {
    if (!m) return null;
    return { custo: Number(m.custo || 0), unidades: Number(m.unidades || 0), receita: Number(m.receita || 0), roas: Number(m.roas || 0), acos: Number(m.acos || 0), cpc: Number(m.cpc || 0), cliques: Number(m.cliques || 0) };
}

/** Número de um texto da foto diária ("R$ 1.234,56", "ROAS 4,5"). Vírgula é decimal; ponto antes dela é milhar. */
export const num = (s: string | null) => {
    let t = String(s ?? "").replace(/[^\d.,-]/g, "");
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    const n = t ? Number(t) : NaN;
    return Number.isFinite(n) ? n : null;
};

/** A mudança vai na direção da sugestão? (subir ROAS: depois > antes; orçamento: na direção do proposto). */
export function seguiu(acao: string, mudancas: MudancaAlvo[], proposta?: { roas?: number | null; orcamento?: number | null; orcamentoAtual?: number | null }): boolean {
    const tipos = MUDANCA_DA_ACAO[acao];
    if (!tipos) return false;
    return mudancas.some(m => {
        if (!tipos.includes(m.tipo)) return false;
        const a = num(m.antes), d = num(m.depois);
        if (acao === "subir_roas_objetivo") return a != null && d != null && d > a;
        if (acao === "descer_roas_objetivo") return a != null && d != null && d < a;
        if (acao === "ajustar_orcamento" && proposta?.orcamento != null && proposta.orcamentoAtual != null && a != null && d != null)
            return Math.sign(d - a) === Math.sign(proposta.orcamento - proposta.orcamentoAtual);
        if (acao === "pausar" || acao === "desligar_visibilidade") return /paus|inativ|off/i.test(String(m.depois || ""));
        return true;
    });
}

/**
 * Lê a decisão 7 dias depois. Janela usada: 7 dias (a do dia da decisão contra a do dia da medição).
 * - Problema, ninguém mexeu: confirmou se continuou ruim (ROAS não subiu mais de 15% e ainda gastou);
 *   não confirmou se melhorou sozinho mais de 15% (o agente teria mexido sem precisar).
 * - Problema, alguém mexeu como sugerido: confirmou se melhorou (ROAS +15%, ou parou de gastar à toa).
 * - Oportunidade/manter: confirmou se o ROAS ficou em pelo menos 85% do que era e as vendas não caíram mais de 30%.
 * - Sem gasto nas duas pontas, observação ou dados insuficientes: inconclusivo.
 */
export function avaliarD7(e: {
    dia_decisao: string; dia_medido: string; acao: string;
    antes?: Partial<Metricas> | null; depois?: Partial<Metricas> | null; mudancas?: MudancaAlvo[];
    proposta?: { roas?: number | null; orcamento?: number | null; orcamentoAtual?: number | null };
}): ResultadoD7 {
    const antes = medida(e.antes), depois = medida(e.depois), mudancas = e.mudancas || [];
    const variacao = {
        roas_pct: antes && depois ? pct(antes.roas, depois.roas) : null,
        unidades_pct: antes && depois ? pct(antes.unidades, depois.unidades) : null,
        custo_pct: antes && depois ? pct(antes.custo, depois.custo) : null,
    };
    const fez = seguiu(e.acao, mudancas, e.proposta);
    const base = { dia_decisao: e.dia_decisao, dia_medido: e.dia_medido, acao: e.acao, antes, depois, variacao, mudancas, seguiu_sugestao: fez };
    const sai = (previsao: Previsao, leitura: string): ResultadoD7 => ({ ...base, previsao, leitura });

    if (e.acao === "observacao" || e.acao === "dados_insuficientes") return sai("inconclusivo", "Observação: não há previsão para medir.");
    if (!antes || !depois) return sai("inconclusivo", "Sem os números de 7 dias em uma das pontas.");

    if (e.acao === "aviso_reposicao") {
        if (depois.unidades > 0 || fez) return sai("confirmou", fez ? "O anúncio voltou ao ar depois do aviso." : `Voltou a vender (${depois.unidades} un. em 7 dias): a causa era fora do Ads, como o agente disse.`);
        return sai("confirmou", "Continua parado: o aviso de reposição segue valendo.");
    }
    if (antes.custo <= 0 && depois.custo <= 0) return sai("inconclusivo", "Sem gasto nas duas medições.");
    const roasSubiu = antes.roas > 0 ? depois.roas >= antes.roas * 1.15 : depois.roas > 0;

    if (PROBLEMA.has(e.acao)) {
        if (fez) {
            if (roasSubiu || (depois.custo < antes.custo * 0.5 && depois.unidades >= antes.unidades))
                return sai("confirmou", `Seguiram a sugestão e melhorou: ROAS ${antes.roas} → ${depois.roas}.`);
            return sai("nao_confirmou", `Seguiram a sugestão e não melhorou: ROAS ${antes.roas} → ${depois.roas}.`);
        }
        if (roasSubiu) return sai("nao_confirmou", `Melhorou sozinho, sem ninguém mexer: ROAS ${antes.roas} → ${depois.roas}. A mudança seria desnecessária.`);
        if (depois.custo <= 0) return sai("inconclusivo", "Parou de gastar sem mudança registrada no Ads.");
        return sai("confirmou", `O problema continuou sem ação: ROAS ${antes.roas} → ${depois.roas}, ${depois.unidades} un. em 7 dias.`);
    }
    if (OPORTUNIDADE.has(e.acao)) {
        const segurou = depois.roas >= antes.roas * 0.85 && (antes.unidades === 0 || depois.unidades >= antes.unidades * 0.7);
        const quem = fez ? "Seguiram a sugestão" : e.acao === "manter" ? "Mantido" : "Ninguém mexeu";
        return segurou
            ? sai("confirmou", `${quem} e o desempenho se manteve: ROAS ${antes.roas} → ${depois.roas}, vendas ${antes.unidades} → ${depois.unidades}.`)
            : sai("nao_confirmou", `${quem} e o desempenho caiu: ROAS ${antes.roas} → ${depois.roas}, vendas ${antes.unidades} → ${depois.unidades}.`);
    }
    return sai("inconclusivo", "Ação sem regra de medição.");
}

export interface Placar { medidas: number; confirmou: number; nao_confirmou: number; inconclusivo: number; acerto_pct: number | null; por_acao: Record<string, { confirmou: number; nao_confirmou: number; inconclusivo: number; acerto_pct: number | null }> }
export function placar(rs: { acao: string; previsao: Previsao }[]): Placar {
    const p: Placar = { medidas: rs.length, confirmou: 0, nao_confirmou: 0, inconclusivo: 0, acerto_pct: null, por_acao: {} };
    for (const r of rs) {
        p[r.previsao]++;
        const a = (p.por_acao[r.acao] ||= { confirmou: 0, nao_confirmou: 0, inconclusivo: 0, acerto_pct: null });
        a[r.previsao]++;
    }
    const ac = (c: number, n: number) => (c + n > 0 ? Math.round((c / (c + n)) * 100) : null);
    p.acerto_pct = ac(p.confirmou, p.nao_confirmou);
    for (const a of Object.values(p.por_acao)) a.acerto_pct = ac(a.confirmou, a.nao_confirmou);
    return p;
}

/* ───────── Aprendiz (agente): avaliações → padrões propostos ───────── */

export interface CasoAvaliado {
    id: string; dia: string; conta: string; alvo: string; acao: string; regra: string;
    situacao: string | null; sugestao: string | null; porque: string[];
    avaliacao: "concordo" | "discordo" | "comentou"; comentario: string | null;
    d7: { previsao: Previsao; leitura: string } | null;
}
export interface PadraoProposto { id: string; titulo: string; gatilho: string; acao: string; por_que: string; casos: string[]; confianca: string }

export function montarSistemaAprendiz(): string {
    return `Você é o Aprendiz do setor de Publicidade (Mercado Livre Ads) da Mercado Mind. Você não decide sobre contas.
Seu trabalho: ler as decisões que o dono da agência avaliou (concordo, discordo, comentário) e o resultado delas 7 dias depois, e propor PADRÕES — regras curtas que o decisor deve seguir daqui em diante.

Regras:
- Um padrão generaliza o que o dono ensinou. Não é sobre uma conta; é sobre uma situação que se repete (ex.: "anúncio que virou curva A na campanha Black → mover para crescimento, não para rentabilidade").
- Cada padrão cita os casos (ids) que o sustentam. Sem caso, sem padrão. Com 1 caso só, a confiança é no máximo Provável e só se o comentário do dono for explícito.
- Discordância sem comentário só vira padrão se se repetir (2 casos ou mais na mesma ação e situação).
- Resultado em D+7 que não confirmou, repetido na mesma ação, também sugere padrão (ex.: o agente sobe ROAS objetivo cedo demais).
- Não repita um padrão que já está na lista de padrões existentes. Se um existente precisa de ajuste, proponha a versão nova com o mesmo id.
- No máximo 5 padrões, os mais úteis primeiro. Se não houver nada sólido, devolva lista vazia.
- Português simples, frases curtas. Gatilho = quando aplicar (com números da régua quando houver). Ação = o que o decisor faz.

Saída: SÓ um JSON {"padroes": [{"id": "AP-<3 dígitos>", "titulo": "...", "gatilho": "...", "acao": "...", "por_que": "...", "casos": ["<id do caso>", ...], "confianca": "Seguro|Provável|Suposição"}]}`;
}

export function montarPedidoAprendiz(casos: CasoAvaliado[], existentes: { id: string; titulo: string; status: string }[], pl: Placar): string {
    return `<padroes_existentes>\n${JSON.stringify(existentes)}\n</padroes_existentes>\n<placar_d7>\n${JSON.stringify(pl)}\n</placar_d7>\n<casos_avaliados>\n${JSON.stringify(casos)}\n</casos_avaliados>`;
}

export function extrairPadroes(texto: string): PadraoProposto[] | null {
    const t = String(texto || "").replace(/```(json)?/g, "");
    const i = t.indexOf("{"), j = t.lastIndexOf("}");
    if (i < 0 || j <= i) return null;
    try { const o = JSON.parse(t.slice(i, j + 1)); return Array.isArray(o?.padroes) ? o.padroes : null; } catch { return null; }
}

/** Confere cada padrão: campos, casos que existem, 1 caso só exige comentário explícito, sem título repetido. */
export function validarPadroes(ps: PadraoProposto[], casos: CasoAvaliado[], existentes: { id: string; titulo: string; status: string }[]) {
    const porId = new Map(casos.map(c => [c.id, c]));
    const titulos = new Set(existentes.filter(e => e.status !== "rejeitado").map(e => e.titulo.trim().toLowerCase()));
    const aprovados: PadraoProposto[] = [], rejeitados: { padrao: PadraoProposto; motivo: string }[] = [];
    for (const p of (ps || []).slice(0, 5)) {
        const falta = ["id", "titulo", "gatilho", "acao", "por_que", "casos", "confianca"].filter(k => !(p as any)?.[k] || (k === "casos" && !Array.isArray(p.casos)));
        if (falta.length) { rejeitados.push({ padrao: p, motivo: `campos ausentes: ${falta.join(", ")}` }); continue; }
        if (!/^AP-\d{3}$/.test(p.id)) { rejeitados.push({ padrao: p, motivo: "id fora do formato AP-000" }); continue; }
        const validos = p.casos.filter(c => porId.has(c));
        if (!validos.length) { rejeitados.push({ padrao: p, motivo: "nenhum caso citado existe" }); continue; }
        if (validos.length === 1) {
            const c = porId.get(validos[0])!;
            if (!c.comentario || c.comentario.trim().length < 20) { rejeitados.push({ padrao: p, motivo: "1 caso só, sem comentário explícito do dono" }); continue; }
            if (p.confianca === "Seguro") p.confianca = "Provável";
        }
        if (titulos.has(p.titulo.trim().toLowerCase()) && !existentes.some(e => e.id === p.id)) { rejeitados.push({ padrao: p, motivo: "já existe um padrão com esse título" }); continue; }
        aprovados.push({ ...p, casos: validos });
    }
    return { aprovados, rejeitados };
}

/** Texto que entra nas instruções do decisor: só os padrões aprovados pelo dono. */
export function secaoPadroes(ps: { id: string; titulo: string; gatilho: string; acao: string }[]): string {
    if (!ps.length) return "";
    return `## Padrões aprendidos (aprovados pelo dono — valem como regra)\n${ps.map(p => `- ${p.id} ${p.titulo}. Quando: ${p.gatilho}. Faça: ${p.acao}. Cite o id na regra quando aplicar.`).join("\n")}\n`;
}
