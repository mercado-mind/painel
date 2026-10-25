import { previousLocalDate, rollingDates } from './commerceDaily';

const SAO_PAULO_TIME_ZONE = 'America/Sao_Paulo';

// Todo dia grava ontem. Na segunda regrava a semana que fechou (seg a dom),
// para pegar as devoluções que chegaram depois do dia.
export function itemSalesDatesToCollect(now = new Date(), backfillDays = 0): string[] {
    const yesterday = previousLocalDate(now);
    if (backfillDays > 0) return rollingDates(yesterday, backfillDays);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: SAO_PAULO_TIME_ZONE, weekday: 'long' }).format(now);
    return rollingDates(yesterday, weekday === 'Monday' ? 7 : 1);
}
