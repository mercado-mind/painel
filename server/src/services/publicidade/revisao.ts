/**
 * Lógica pura da aba Publicidade (sem banco): revisão dos itens da base e resumo da coleta diária.
 * Testada em server/tests/publicidade.test.ts.
 */
export const PUB_REVISOES_KEY = "pub_revisoes";
export const JANELAS_VALIDAS = ["30d", "15d", "7d", "d1"];
export const STATUS_REVISAO = ["ok", "corrigir", "duvida"] as const;
export type StatusRevisao = (typeof STATUS_REVISAO)[number];
export type Revisao = { status: StatusRevisao; nota: string; por: string; em: string };
export type Revisoes = Record<string, Revisao>;

const NOTA_MAX = 1000;

/** Aplica uma marcação de revisão. status vazio/null remove a marcação. Só aceita ids que existem na base. */
export function aplicarRevisao(atual: Revisoes, body: any, idsValidos: Set<string>, por: string, agora: Date): { revisoes: Revisoes } | { error: string } {
    const id = String(body?.id || "");
    if (!idsValidos.has(id)) return { error: "Item desconhecido." };
    const status = body?.status == null || body?.status === "" ? null : String(body.status);
    const nota = String(body?.nota ?? "").trim().slice(0, NOTA_MAX);
    const revisoes = { ...atual };
    if (status === null) { delete revisoes[id]; return { revisoes }; }
    if (!(STATUS_REVISAO as readonly string[]).includes(status)) return { error: "Status inválido." };
    if (status !== "ok" && !nota) return { error: "Escreva o que precisa ser corrigido ou qual é a dúvida." };
    revisoes[id] = { status: status as StatusRevisao, nota, por, em: agora.toISOString() };
    return { revisoes };
}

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
