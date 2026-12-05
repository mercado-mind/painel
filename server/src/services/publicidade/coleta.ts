/**
 * Lógica pura da aba Publicidade (sem banco): resumo da coleta diária, comparação entre janelas e rodadas.
 * Testada em server/tests/publicidade.test.ts.
 */
export const JANELAS_VALIDAS = ["30d", "15d", "7d", "d1"];

export interface LinhaColeta {
    owner_id: string; janela: string; date_from: string; date_to: string; status: string; error: string | null;
    warnings: string[] | null; duration_ms: number | null; collected_at: string; ml_user_id?: string | null;
    totals?: { ads?: any; campaigns?: any } | null; coverage?: { cost_pct: number; revenue_pct: number } | null;
}

const spDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const addDays = (date: string, days: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

/**
 * Resumo da caixa: por conta, as 4 janelas com status, totais e se o dado é do dia.
 * "Do dia" = a janela termina em ontem (São Paulo). Linha de dia anterior nunca conta como atual.
 */
export function resumoDaColeta(linhas: LinhaColeta[], nomes: Map<string, string>, agora: Date) {
    const ontem = addDays(spDay(agora), -1);
    const contas = new Map<string, { owner_id: string; cliente: string; janelas: Record<string, any>; ultima: string | null }>();
    for (const l of linhas) {
        const id = String(l.owner_id);
        if (!contas.has(id)) contas.set(id, { owner_id: id, cliente: nomes.get(id) || "Conta sem nome", janelas: {}, ultima: null });
        const c = contas.get(id)!;
        const doDia = String(l.date_to) === ontem;
        c.janelas[l.janela] = {
            status: l.status, doDia, date_from: l.date_from, date_to: l.date_to, collected_at: l.collected_at, error: l.error,
            avisos: Array.isArray(l.warnings) ? l.warnings : [], duration_ms: l.duration_ms,
            campanhas: l.totals?.campaigns || null, anuncios: l.totals?.ads || null, coverage: l.coverage || null,
        };
        if (!c.ultima || String(l.collected_at) > c.ultima) c.ultima = String(l.collected_at);
    }
    const lista = [...contas.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
    const todas = lista.flatMap(c => Object.values(c.janelas) as any[]);
    const doDia = todas.filter(j => j.doDia);
    return {
        ontem,
        contas: lista,
        resumo: {
            contas: lista.length,
            janelas: todas.length,
            completasDoDia: doDia.filter(j => j.status === "completo").length,
            parciaisDoDia: doDia.filter(j => j.status === "parcial").length,
            errosDoDia: doDia.filter(j => j.status === "erro").length,
            antigas: todas.length - doDia.length,
            ultimaColeta: lista.reduce<string | null>((m, c) => (c.ultima && (!m || c.ultima > m) ? c.ultima : m), null),
        },
    };
}

/* ───────── Comparação entre janelas, por anúncio ───────── */
type M = { impressions: number; clicks: number; cost: number; cpc: number; units: number; revenue: number; roas: number; acos: number; cvr: number };
type AdRow = { item_id: string; mlb_id: string | null; title: string; status: string; campaign_id: string; campaign_name: string; metrics: M };
type CampRow = { id: string; name: string; status: string; strategy: string | null; roas_target: number | null; budget: number | null; metrics: M };
export interface JanelaPayload { janela: string; date_from: string; date_to: string; status: string; error: string | null; warnings: string[]; collected_at: string; payload: any }

/** Junta as 4 janelas de uma conta: uma linha por anúncio e por campanha, com as métricas de cada janela lado a lado. */
export function comparativo(linhas: JanelaPayload[]) {
    const janelas: Record<string, any> = {};
    const ads = new Map<string, { item_id: string; mlb_id: string | null; ad_group_id?: string; title: string; status: string; campaign_id: string; campaign_name: string; j: Record<string, M> }>();
    const camps = new Map<string, { id: string; name: string; status: string; strategy: string | null; roas_target: number | null; budget: number | null; j: Record<string, M> }>();
    for (const l of linhas) {
        const p = l.payload || {};
        janelas[l.janela] = { status: l.status, error: l.error, warnings: Array.isArray(l.warnings) ? l.warnings : [], date_from: l.date_from, date_to: l.date_to, collected_at: l.collected_at, totals: p.totals || null, coverage: p.coverage || null };
        for (const a of (p.ads || []) as AdRow[]) {
            const k = a.mlb_id || a.item_id;
            const cur = ads.get(k) || { item_id: a.item_id, mlb_id: a.mlb_id, ad_group_id: (a as any).ad_group_id, title: a.title, status: a.status, campaign_id: a.campaign_id, campaign_name: a.campaign_name, j: {} };
            // A janela mais curta é a foto mais recente do status e da campanha.
            if (l.janela === "d1" || l.janela === "7d" || !cur.title) Object.assign(cur, { title: a.title || cur.title, status: a.status, campaign_id: a.campaign_id, campaign_name: a.campaign_name });
            cur.j[l.janela] = a.metrics;
            ads.set(k, cur);
        }
        for (const c of (p.campaigns || []) as CampRow[]) {
            const cur = camps.get(c.id) || { id: c.id, name: c.name, status: c.status, strategy: c.strategy, roas_target: c.roas_target, budget: c.budget, j: {} };
            if (l.janela === "d1" || l.janela === "7d") Object.assign(cur, { status: c.status, roas_target: c.roas_target, budget: c.budget });
            cur.j[l.janela] = c.metrics;
            camps.set(c.id, cur);
        }
    }
    const gasto30 = (x: { j: Record<string, M> }) => x.j["30d"]?.cost ?? x.j["7d"]?.cost ?? 0;
    return {
        janelas,
        campanhas: [...camps.values()].sort((a, b) => gasto30(b) - gasto30(a)),
        anuncios: [...ads.values()].sort((a, b) => gasto30(b) - gasto30(a)),
    };
}

/* ───────── Rodadas ───────── */
export interface Rodada { inicio: string; fim: string; contas: number; completas: number; parciais: number; erros: number; interrompida: boolean; motivo?: string; porConta?: { owner_id: string; cliente?: string; status: string }[] }

/** Normaliza o histórico de rodadas gravado pelo coletor (mais recente primeiro). */
export function rodadasValidas(x: unknown): Rodada[] {
    if (!Array.isArray(x)) return [];
    return x.filter((r: any) => r && typeof r.inicio === "string").sort((a: any, b: any) => String(b.inicio).localeCompare(String(a.inicio))).slice(0, 60);
}
