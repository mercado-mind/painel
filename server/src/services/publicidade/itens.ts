/**
 * Grupo do Mercado Ads → anúncios (MLBs). Lógica pura, testada em server/tests/publicidadeItens.test.ts.
 *
 * O ad_groups/search devolve o id do GRUPO: em catálogo é o produto do catálogo e em User Product
 * é a família, não o MLB. Sem o MLB não há preço nem estoque (ml_listings), e o sinal de CPC
 * não roda. A coleta resolve os grupos uma vez e guarda; o preço e o estoque vêm do ml_listings,
 * que o painel já mantém atualizado.
 */

export interface GrupoParaResolver { ad_group_id: string; item_id: string; gasto30: number; emCampanha: boolean }
export const ITENS_LIMITES = { maxPorConta: 400, validadeDias: 7, esperaMs: 300 };

const semCampanha = (id: unknown) => !id || ["0", "null", "undefined"].includes(String(id));

/**
 * Quais grupos precisam de chamada ao Mercado Livre hoje:
 * - têm gasto em 30 dias ou estão ativos em campanha;
 * - o id do grupo não é um MLB que o painel já conhece;
 * - não foram resolvidos nos últimos 7 dias.
 * Ordem: mais gasto primeiro (se o limite cortar, corta o que menos pesa).
 */
export function gruposParaResolver(ads: any[], conhecidos: Set<string>, resolvidosRecentes: Set<string>, max = ITENS_LIMITES.maxPorConta): GrupoParaResolver[] {
    const out: GrupoParaResolver[] = [];
    for (const a of ads || []) {
        const gid = String(a?.ad_group_id || "");
        if (!gid || resolvidosRecentes.has(gid)) continue;
        if (conhecidos.has(String(a.item_id || "").toUpperCase())) continue;
        const gasto30 = Number(a?.metrics?.cost || 0);
        const emCampanha = !semCampanha(a.campaign_id) && String(a.status || "").toUpperCase() === "ACTIVE";
        if (gasto30 <= 0 && !emCampanha) continue;
        out.push({ ad_group_id: gid, item_id: String(a.item_id || ""), gasto30, emCampanha });
    }
    return out.sort((x, y) => y.gasto30 - x.gasto30).slice(0, max);
}

export interface ItemDoGrupo { item_id: string; price: number | null }
export interface ListingInfo { price: number | null; estoque: number | null }

/**
 * Preço e estoque de um grupo a partir dos MLBs dele.
 * Preço: o do ml_listings (atual); sem ele, o que o Ads informou. Vários MLBs com preços diferentes → o menor
 * (é o que limita o CPC; a régua fica do lado conservador). Estoque: soma dos MLBs conhecidos.
 */
export function precoEstoqueDoGrupo(itens: ItemDoGrupo[], listing: (mlb: string) => ListingInfo | undefined): { price: number | null; estoque: number | null; mlbs: string[] } {
    if (!itens.length) return { price: null, estoque: null, mlbs: [] };
    const precos: number[] = [];
    let estoque: number | null = null;
    for (const it of itens) {
        const l = listing(it.item_id.toUpperCase());
        const p = l?.price ?? it.price;
        if (p != null && p > 0) precos.push(p);
        if (l?.estoque != null) estoque = (estoque ?? 0) + l.estoque;
    }
    return { price: precos.length ? Math.min(...precos) : null, estoque, mlbs: itens.map(i => i.item_id) };
}
