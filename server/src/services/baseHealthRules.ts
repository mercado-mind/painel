/**
 * Saúde da base: LTV, churn, tempo médio de vida e saída por mês de casa.
 * Regras puras (sem banco), calculadas a partir dos contratos de gestão.
 *
 * - Cliente = contratos do mesmo cliente (ml_token_id, senão pagador, senão nome da loja).
 * - Ativo = tem algum contrato com status "ativo" (inclui renovação em negociação).
 * - Saída = sem contrato ativo; data = cancelamento ou fim do último contrato.
 * - Churn mensal = saídas ÷ meses-cliente (soma do tempo de casa de todos).
 * - Tempo médio = 1 ÷ churn. LTV = ticket médio × tempo médio.
 * - Taxa de saída do mês N = saídas no mês N ÷ clientes que chegaram ao mês N.
 *   Saída até 7 dias depois do vencimento conta no mês do vencimento.
 */
export type HealthContract = {
    id: number | string;
    clientKey: string;
    billing: string;
    status: string;
    monthlyValue: number | null;
    totalValue: number | null;
    months: number | null;
    startDate: string;
    endDate: string;
    cancelledAt: string | null;
};

export const MONTH_DAYS = 30.4375;
/** Mês com menos clientes que isso é "poucos dados": não decide pior mês nem estabilidade. */
export const MIN_SAMPLE = 10;
/** Abaixo dessa taxa mensal de saída, o cliente está "estável". */
export const STABLE_RATE = 0.05;
/** Saída mensal padrão depois da 1ª renovação, para projeção (prudente enquanto há pouco histórico). */
export const DEFAULT_TAIL = 0.08;
const GRACE_MONTHS = 0.25; // ~7 dias

const days = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
const minDate = (a: string, b: string) => (a < b ? a : b);
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

export function monthlyOf(c: HealthContract): number {
    if (c.billing === "pre_pago" && c.totalValue && c.months) return c.totalValue / c.months;
    return Number(c.monthlyValue || 0);
}

export type ClientLife = { key: string; start: string; end: string | null; tenure: number; revenue: number };

export function clientLives(contracts: HealthContract[], today: string): ClientLife[] {
    const byClient = new Map<string, HealthContract[]>();
    for (const c of contracts) {
        if (!c.startDate || c.startDate > today) continue;
        byClient.set(c.clientKey, [...(byClient.get(c.clientKey) || []), c]);
    }
    const out: ClientLife[] = [];
    for (const [key, list] of byClient) {
        const start = list.reduce((m, c) => minDate(m, c.startDate), list[0].startDate);
        const active = list.some((c) => c.status === "ativo");
        const stopOf = (c: HealthContract) => (c.status === "cancelado" && c.cancelledAt ? c.cancelledAt : c.endDate);
        const end = active ? null : list.reduce((m, c) => (stopOf(c) > m ? stopOf(c) : m), stopOf(list[0]));
        const until = end ? minDate(end, today) : today;
        const tenure = Math.max(days(start, until), 0) / MONTH_DAYS;
        let revenue = 0;
        for (const c of list) {
            const stop = minDate(minDate(stopOf(c), until), today);
            const elapsed = Math.max(days(c.startDate, stop), 0);
            const period = days(c.startDate, c.endDate);
            // Pré-pago: o total pago, proporcional ao tempo do contrato já corrido. Mensal: mensalidade × meses.
            revenue += c.billing === "pre_pago" && c.totalValue && period > 0
                ? c.totalValue * Math.min(elapsed / period, 1)
                : (elapsed / MONTH_DAYS) * monthlyOf(c);
        }
        out.push({ key, start, end, tenure, revenue });
    }
    return out;
}

/** Mês de casa em que a saída aconteceu (1 = primeiro mês). */
export function exitMonth(tenure: number): number {
    return Math.max(1, Math.ceil(tenure - GRACE_MONTHS));
}

export function baseHealth(contracts: HealthContract[], today: string, horizon = 12) {
    const lives = clientLives(contracts, today);
    const churned = lives.filter((l) => l.end);
    const exposure = lives.reduce((t, l) => t + l.tenure, 0);
    const revenue = lives.reduce((t, l) => t + l.revenue, 0);
    const churn = exposure > 0 ? churned.length / exposure : 0;
    const ticket = exposure > 0 ? revenue / exposure : 0;
    const life = churn > 0 ? 1 / churn : null;
    const ltv = life !== null ? ticket * life : null;

    const byMonth = Array.from({ length: horizon }, (_, i) => {
        const month = i + 1;
        const reached = lives.filter((l) => (l.end ? exitMonth(l.tenure) >= month : l.tenure > month - 1));
        const exits = churned.filter((l) => exitMonth(l.tenure) === month).length;
        const rate = reached.length ? exits / reached.length : 0;
        return { month, reached: reached.length, exits, rate: round(rate, 4), enoughData: reached.length >= MIN_SAMPLE };
    });
    const reliable = byMonth.filter((m) => m.enoughData);
    const worst = reliable.reduce<(typeof byMonth)[number] | null>((w, m) => (m.exits > 0 && (!w || m.rate > w.rate) ? m : w), null);
    let stableFrom: number | null = null;
    if (worst) {
        const after = reliable.filter((m) => m.month > worst.month);
        const first = after.find((m, i) => after.slice(i).every((x) => x.rate < STABLE_RATE));
        stableFrom = first ? first.month : null;
    }

    // Pontos de partida da projeção: saída nos 2 primeiros meses, renovação no 3º e saída depois.
    const rateOf = (m: number) => byMonth.find((x) => x.month === m)?.rate ?? 0;
    const early = 1 - (1 - rateOf(1)) * (1 - rateOf(2));
    const renewal = 1 - rateOf(3);
    const lateExposure = lives.reduce((t, l) => t + Math.max(l.tenure - 3, 0), 0);
    const lateExits = churned.filter((l) => exitMonth(l.tenure) > 3).length;
    const observedTail = lateExposure > 0 ? lateExits / lateExposure : null;

    return {
        today,
        clients: lives.length,
        active: lives.length - churned.length,
        churned: churned.length,
        clientMonths: round(exposure, 1),
        churnMonthly: round(churn, 4),
        ticket: round(ticket),
        lifeMonths: life === null ? null : round(life, 1),
        ltv: ltv === null ? null : round(ltv),
        churnedAvgLife: churned.length ? round(churned.reduce((t, l) => t + l.tenure, 0) / churned.length, 1) : null,
        worstMonth: worst ? { month: worst.month, rate: worst.rate } : null,
        stableFrom,
        byMonth,
        projectionDefaults: {
            early: round(early, 4),
            renewal: round(renewal, 4),
            // Usa o observado quando já há histórico suficiente depois da 1ª renovação; senão, um padrão prudente.
            tail: observedTail !== null && lateExposure >= 20 ? round(observedTail, 4) : DEFAULT_TAIL,
            observedTail: observedTail === null ? null : round(observedTail, 4),
        },
        rules: { minSample: MIN_SAMPLE, stableRate: STABLE_RATE },
    };
}
