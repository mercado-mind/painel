/**
 * Foto diária do estado das campanhas e anúncios (lógica pura, sem banco).
 * Um dia é comparado com o anterior e só as diferenças viram "mudanças".
 * Testada em server/tests/publicidadeFoto.test.ts.
 */

export interface EstadoCampanha { nome: string; status: string; roas: number | null; orcamento: number | null }
export interface EstadoAnuncio { titulo: string; status: string; campanha: string }
export interface Estado { campanhas: Record<string, EstadoCampanha>; anuncios: Record<string, EstadoAnuncio> }

export type Origem = "gestor" | "sistema";
export interface Mudanca {
    origem: Origem;
    tipo: string;
    entidade: "campanha" | "anuncio";
    entidade_id: string;
    nome: string;
    campanha: string;
    antes: string;
    depois: string;
}

const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
};
const semCampanha = (id: unknown) => !id || ["0", "null", "undefined"].includes(String(id));

/** Monta o estado a partir do payload gravado pela coleta (qualquer janela: o estado é o atual). */
export function montarEstado(payload: any): Estado {
    const campanhas: Estado["campanhas"] = {};
    for (const c of Array.isArray(payload?.campaigns) ? payload.campaigns : []) {
        const id = String(c?.id ?? "");
        if (!id) continue;
        campanhas[id] = { nome: String(c.name || ""), status: String(c.status || "").toLowerCase(), roas: num(c.roas_target), orcamento: num(c.budget) };
    }
    const anuncios: Estado["anuncios"] = {};
    for (const a of Array.isArray(payload?.ads) ? payload.ads : []) {
        const id = String(a?.item_id ?? "");
        if (!id) continue;
        anuncios[id] = { titulo: String(a.title || ""), status: String(a.status || "").toUpperCase(), campanha: semCampanha(a.campaign_id) ? "" : String(a.campaign_id) };
    }
    return { campanhas, anuncios };
}

/** Status que o próprio Mercado Ads define a partir do anúncio (sem anúncio ativo no grupo, em espera, excluído), não o gestor. */
const STATUS_DO_SISTEMA = new Set(["HOLD", "EMPTY", "DELETED"]);
const ROTULO_STATUS: Record<string, string> = {
    ACTIVE: "ativo", PAUSED: "pausado no Ads", HOLD: "item pausado no ML", EMPTY: "sem anúncio ativo (EMPTY)", DELETED: "excluído", IDLE: "sem campanha",
    active: "ativa", paused: "pausada",
};
const rot = (s: string) => ROTULO_STATUS[s] || s || "—";
const brl = (v: number | null) => (v === null ? "—" : `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}/dia`);
const roas = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}x`);

/**
 * Diferenças entre duas fotos da mesma conta.
 * Regras de origem:
 * - campanha criada, removida, pausada/ativada, ROAS objetivo ou orçamento mudou → gestor;
 * - anúncio entrou, saiu ou trocou de campanha → gestor;
 * - anúncio em campanha que passou a ativo/pausado no Ads → gestor;
 * - anúncio em campanha cujo status mudou por estoque, item pausado ou excluído no ML → sistema;
 * - anúncio fora de campanha nas duas fotos → ignorado (é ruído de estoque, não decisão de Ads).
 */
export function diferencas(antes: Estado, depois: Estado): Mudanca[] {
    const out: Mudanca[] = [];
    const nomeCamp = (id: string) => depois.campanhas[id]?.nome || antes.campanhas[id]?.nome || (id ? `campanha ${id}` : "sem campanha");

    for (const id of new Set([...Object.keys(antes.campanhas), ...Object.keys(depois.campanhas)])) {
        const a = antes.campanhas[id], d = depois.campanhas[id];
        const base = { origem: "gestor" as Origem, entidade: "campanha" as const, entidade_id: id, nome: (d || a)!.nome, campanha: (d || a)!.nome };
        if (!a) { out.push({ ...base, tipo: "campanha_criada", antes: "—", depois: `${rot(d!.status)}, ROAS ${roas(d!.roas)}, ${brl(d!.orcamento)}` }); continue; }
        if (!d) { out.push({ ...base, tipo: "campanha_removida", antes: `${rot(a.status)}, ROAS ${roas(a.roas)}`, depois: "—" }); continue; }
        if (a.status !== d.status) out.push({ ...base, tipo: "campanha_status", antes: rot(a.status), depois: rot(d.status) });
        if (a.roas !== d.roas) out.push({ ...base, tipo: "campanha_roas", antes: roas(a.roas), depois: roas(d.roas) });
        if (a.orcamento !== d.orcamento) out.push({ ...base, tipo: "campanha_orcamento", antes: brl(a.orcamento), depois: brl(d.orcamento) });
    }

    for (const id of new Set([...Object.keys(antes.anuncios), ...Object.keys(depois.anuncios)])) {
        const a = antes.anuncios[id], d = depois.anuncios[id];
        const campA = a?.campanha || "", campD = d?.campanha || "";
        if (!campA && !campD) continue;
        const titulo = (d || a)!.titulo;
        if (campA !== campD) {
            const tipo = !campA ? "anuncio_entrou" : !campD ? "anuncio_saiu" : "anuncio_trocou";
            out.push({ origem: "gestor", tipo, entidade: "anuncio", entidade_id: id, nome: titulo, campanha: nomeCamp(campD || campA), antes: campA ? nomeCamp(campA) : "sem campanha", depois: campD ? nomeCamp(campD) : "sem campanha" });
            continue;
        }
        if (a && d && a.status !== d.status) {
            const sistema = STATUS_DO_SISTEMA.has(a.status) || STATUS_DO_SISTEMA.has(d.status);
            out.push({ origem: sistema ? "sistema" : "gestor", tipo: "anuncio_status", entidade: "anuncio", entidade_id: id, nome: titulo, campanha: nomeCamp(campD), antes: rot(a.status), depois: rot(d.status) });
        }
    }
    return out;
}

/** Texto curto do que mudou, para a tela. */
export const ROTULO_TIPO: Record<string, string> = {
    campanha_criada: "Campanha criada", campanha_removida: "Campanha removida", campanha_status: "Status da campanha",
    campanha_roas: "ROAS objetivo", campanha_orcamento: "Orçamento diário",
    anuncio_entrou: "Entrou em campanha", anuncio_saiu: "Saiu da campanha", anuncio_trocou: "Trocou de campanha", anuncio_status: "Status do anúncio",
};

export interface LinhaEstado { owner_id: string; dia: string; estado: Estado; dia_anterior: string | null; estado_anterior: Estado | null }

/**
 * Próxima linha de estado e as mudanças do dia.
 * - Primeira foto da conta: só guarda, sem mudanças (não há com o que comparar).
 * - Dia novo: a foto atual vira a anterior.
 * - Mesmo dia (rodada repetida): compara de novo com a anterior guardada, sem duplicar.
 */
export function proximaFoto(atual: LinhaEstado | null, ownerId: string, dia: string, estado: Estado): { linha: LinhaEstado; mudancas: Mudanca[] | null } {
    if (!atual) return { linha: { owner_id: ownerId, dia, estado, dia_anterior: null, estado_anterior: null }, mudancas: null };
    if (atual.dia === dia) {
        const linha = { ...atual, estado };
        return { linha, mudancas: atual.estado_anterior ? diferencas(atual.estado_anterior, estado) : null };
    }
    return { linha: { owner_id: ownerId, dia, estado, dia_anterior: atual.dia, estado_anterior: atual.estado }, mudancas: diferencas(atual.estado, estado) };
}
