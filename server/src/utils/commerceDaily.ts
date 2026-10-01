const TIME_ZONE = 'America/Sao_Paulo';

// On first registration BullMQ can produce a job immediately. Force the first
// run to the next local 10:27, respecting timezone rules on the calendar day.
export function nextCommerceSchedule(now = new Date()): Date {
    const formatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    const nextMinute = Math.floor(now.getTime() / 60_000) * 60_000 + 60_000;
    for (let offset = 0; offset < 48 * 60; offset += 1) {
        const candidate = new Date(nextMinute + offset * 60_000);
        if (formatter.format(candidate) === '10:27') return candidate;
    }
    throw new Error('Não foi possível calcular a próxima execução diária.');
}

export function previousLocalDate(now = new Date()): string {
    const current = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const date = new Date(`${current}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
}

export function sameCommerceResult(
    left: { revenue: number; visits: number; orders: number },
    right: { revenue: number; visits: number; orders: number },
): boolean {
    return left.revenue === right.revenue && left.visits === right.visits && left.orders === right.orders;
}

export function rollingDates(endDate: string, days: number): string[] {
    const end = new Date(`${endDate}T00:00:00Z`);
    if (!Number.isFinite(end.getTime()) || days < 1) return [];
    return Array.from({ length: days }, (_, index) => {
        const date = new Date(end);
        date.setUTCDate(end.getUTCDate() - (days - index - 1));
        return date.toISOString().slice(0, 10);
    });
}
