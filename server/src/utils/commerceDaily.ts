const TIME_ZONE = 'America/Sao_Paulo';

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
