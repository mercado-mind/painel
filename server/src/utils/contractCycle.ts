const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface ContractCycle {
    start: Date;
    end: Date;
    startTimestamp: number;
    endTimestamp: number;
}

export function parseLocalDate(value: string | null | undefined): Date | null {
    if (!value) return null;
    const match = DATE_ONLY_PATTERN.exec(value.trim());
    if (match) {
        const [, year, month, day] = match;
        return new Date(Number(year), Number(month) - 1, Number(day));
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function addOneMonthClamped(value: Date, resetDay: number): Date {
    const next = new Date(value.getFullYear(), value.getMonth() + 1, 1);
    const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(resetDay, lastDay));
    next.setHours(0, 0, 0, 0);
    return next;
}

export function getMonthlyContractCycle(
    dataInicio: string | null | undefined,
    now: Date = new Date(),
): ContractCycle | null {
    const contractStart = parseLocalDate(dataInicio);
    if (!contractStart) return null;

    contractStart.setHours(0, 0, 0, 0);
    const resetDay = contractStart.getDate();
    const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const currentMonthLastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    currentStart.setDate(Math.min(resetDay, currentMonthLastDay));
    currentStart.setHours(0, 0, 0, 0);

    if (now.getTime() < currentStart.getTime()) {
        const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const previousMonthLastDay = new Date(
            previousMonth.getFullYear(),
            previousMonth.getMonth() + 1,
            0,
        ).getDate();
        currentStart.setFullYear(previousMonth.getFullYear(), previousMonth.getMonth(), Math.min(resetDay, previousMonthLastDay));
    }

    const start = currentStart.getTime() < contractStart.getTime() ? contractStart : currentStart;
    const end = addOneMonthClamped(start, resetDay);
    return {
        start,
        end,
        startTimestamp: start.getTime(),
        endTimestamp: end.getTime(),
    };
}
