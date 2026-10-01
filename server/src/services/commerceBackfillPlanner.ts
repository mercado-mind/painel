import { rollingDates } from '../utils/commerceDaily';

export const INITIAL_COMMERCE_BACKFILL_DAYS = 30;

export function missingCommerceDates(
    endDate: string,
    existingDates: Iterable<string>,
    days = INITIAL_COMMERCE_BACKFILL_DAYS,
): string[] {
    const existing = new Set(existingDates);
    return rollingDates(endDate, days).filter(date => !existing.has(date));
}
