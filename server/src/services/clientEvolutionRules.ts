// Evolução do cliente (antes × depois da Mercado Mind): regras puras, testadas em tests/clientEvolution.test.ts.

/** "Antes" = os 30 dias anteriores ao dia em que o cliente conectou o Mercado Livre. */
export const BASELINE_DAYS = 30;
/** O Mercado Livre só devolve publicidade dos últimos 90 dias. */
export const ADS_HISTORY_DAYS = 90;
/** Quantos dias, no máximo, uma abertura de tela coloca na fila (o resto entra nas próximas aberturas). */
export const MAX_DAYS_PER_REQUEST = 62;

export interface DailyMetrics {
    metric_date: string;
    total_revenue: number | string | null;
    visits: number | string | null;
    orders?: number | string | null;
    ads_revenue: number | string | null;
    ads_investment: number | string | null;
    ads_collected_at?: string | null;
}

export interface PeriodTotals {
    from: string;
    to: string;
    days: number;
    daysWithData: number;
    adsDays: number;
    revenue: number;
    visits: number;
    orders: number;
    adsInvestment: number;
    adsRevenue: number;
    /** Faturamento de ads ÷ investimento, sobre a soma do período (nunca média de dias). */
    roas: number | null;
    /** Investimento ÷ faturamento total, em %, sobre a soma do período. */
    tacos: number | null;
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function addDays(date: string, days: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

export function datesBetween(from: string, to: string): string[] {
    const out: string[] = [];
    for (let d = from; d <= to && out.length < 4000; d = addDays(d, 1)) out.push(d);
    return out;
}

/** Janela do "antes": de entrada-30 até entrada-1. */
export function baselineWindow(entryDate: string) {
    return { from: addDays(entryDate, -BASELINE_DAYS), to: addDays(entryDate, -1) };
}

export function totals(rows: DailyMetrics[], from: string, to: string): PeriodTotals {
    const inRange = rows.filter((r) => r.metric_date >= from && r.metric_date <= to);
    const ads = inRange.filter((r) => r.ads_collected_at);
    const revenue = inRange.reduce((s, r) => s + num(r.total_revenue), 0);
    const adsInvestment = ads.reduce((s, r) => s + num(r.ads_investment), 0);
    const adsRevenue = ads.reduce((s, r) => s + num(r.ads_revenue), 0);
    return {
        from, to,
        days: datesBetween(from, to).length,
        daysWithData: new Set(inRange.map((r) => r.metric_date)).size,
        adsDays: new Set(ads.map((r) => r.metric_date)).size,
        revenue: round2(revenue),
        visits: inRange.reduce((s, r) => s + num(r.visits), 0),
        orders: inRange.reduce((s, r) => s + num(r.orders), 0),
        adsInvestment: round2(adsInvestment),
        adsRevenue: round2(adsRevenue),
        roas: ads.length && adsInvestment > 0 ? round2(adsRevenue / adsInvestment) : null,
        tacos: ads.length && revenue > 0 ? round2((adsInvestment / revenue) * 100) : null,
    };
}

/**
 * Dias dos períodos abertos na tela que ainda não estão na tabela diária e que o Mercado Livre ainda devolve
 * (publicidade só nos últimos 90 dias; nada de hoje). Mais recentes primeiro.
 */
export function daysToFetch(periods: Array<{ from: string; to: string }>, have: { commerce: Set<string>; advertising: Set<string> }, lastDay: string) {
    const adsFloor = addDays(lastDay, -(ADS_HISTORY_DAYS - 1));
    const wanted = new Set<string>();
    for (const p of periods) for (const d of datesBetween(p.from, p.to)) if (d <= lastDay) wanted.add(d);
    const out: Array<{ date: string; scopes: Array<"commerce" | "advertising"> }> = [];
    for (const date of [...wanted].sort().reverse()) {
        const scopes: Array<"commerce" | "advertising"> = [];
        if (!have.commerce.has(date)) scopes.push("commerce");
        if (!have.advertising.has(date) && date >= adsFloor) scopes.push("advertising");
        if (scopes.length) out.push({ date, scopes });
    }
    return out;
}

/** Situação do "antes" (30 dias antes do contrato) com o que a tabela diária tem e o que está na fila. */
export function baselineState(t: PeriodTotals, fetching: number): "complete" | "collecting" | "partial" | "unavailable" {
    if (t.daysWithData === t.days && t.adsDays === t.days) return "complete";
    if (fetching > 0) return "collecting";
    return t.daysWithData === 0 ? "unavailable" : "partial";
}

/** Variação em %, ou em pontos para métricas que já são % (TACOS). null quando não há base. */
export function variation(before: number | null, after: number | null, kind: "percent" | "points" = "percent") {
    if (before === null || after === null) return null;
    if (kind === "points") return round2(after - before);
    if (before === 0) return null;
    return round2(((after - before) / before) * 100);
}

export interface ContractLite { id: number; status: string | null; start_date: string | null; previous_contract_id: number | null }

/**
 * Entrada = início do relacionamento pelo contrato (não pela conexão do ML, que o cliente pode refazer).
 * Pega o contrato atual (o ativo mais recente; sem ativo, o mais recente de qualquer status) e volta pelas
 * renovações (previous_contract_id) até o primeiro. Um contrato "novo" sem vínculo é um recomeço.
 */
export function contractEntry(contracts: ContractLite[]): { date: string; contractId: number } | null {
    const dated = contracts.filter((c) => c.start_date);
    if (!dated.length) return null;
    const byStart = [...dated].sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)) || b.id - a.id);
    let current = byStart.find((c) => c.status === "ativo") || byStart[0];
    const byId = new Map(contracts.map((c) => [Number(c.id), c]));
    const seen = new Set<number>([Number(current.id)]);
    while (current.previous_contract_id != null) {
        const prev = byId.get(Number(current.previous_contract_id));
        if (!prev?.start_date || seen.has(Number(prev.id))) break;
        seen.add(Number(prev.id));
        current = prev;
    }
    return { date: String(current.start_date).slice(0, 10), contractId: Number(current.id) };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PERIOD_DAYS = 400;

/** Período escolhido na tela (de/até). Corta no último dia fechado; null quando não veio nada. */
export function parsePeriod(from: unknown, to: unknown, lastDay: string): { from: string; to: string } | null {
    if (from == null && to == null) return null;
    const a = String(from || ""), b = String(to || "");
    if (!ISO_DATE.test(a) || !ISO_DATE.test(b) || Number.isNaN(Date.parse(`${a}T00:00:00Z`)) || Number.isNaN(Date.parse(`${b}T00:00:00Z`))) {
        throw Object.assign(new Error("Período inválido."), { status: 400 });
    }
    const end = b > lastDay ? lastDay : b;
    if (a > end) throw Object.assign(new Error("A data inicial precisa ser antes da final (e até ontem)."), { status: 400 });
    if (datesBetween(a, end).length > MAX_PERIOD_DAYS) throw Object.assign(new Error(`Escolha no máximo ${MAX_PERIOD_DAYS} dias por período.`), { status: 400 });
    return { from: a, to: end };
}

/** Mês 1 = entrada até entrada+29, Mês 2 = +30 a +59…, até ontem. */
export function monthBuckets(entryDate: string, lastDay: string) {
    const out: Array<{ index: number; from: string; to: string; complete: boolean }> = [];
    for (let i = 0; i < 36; i++) {
        const from = addDays(entryDate, i * 30);
        if (from > lastDay) break;
        const end = addDays(from, 29);
        out.push({ index: i + 1, from, to: end > lastDay ? lastDay : end, complete: end <= lastDay });
    }
    return out;
}
