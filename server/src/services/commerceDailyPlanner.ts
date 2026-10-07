import type { CommerceDailyJob } from '../queues/commerceDailyQueue';
import { rollingDates } from '../utils/commerceDaily';
import { missingCommerceDates } from './commerceBackfillPlanner';

export type CommerceAccount = {
    owner_id: string;
    ml_user_id: string;
    client_name: string | null;
    plano: string | null;
    is_robot_active: boolean | null;
};

export type CommerceCoverage = {
    commerce: Set<string>;
    advertising: Set<string>;
};

export function planCommerceJobs(
    account: CommerceAccount,
    endDate: string,
    days: number,
    accountCoverage: CommerceCoverage,
    dailyTarget?: string,
): CommerceDailyJob[] {
    const missingCommerce = new Set(missingCommerceDates(endDate, accountCoverage.commerce, days));
    const missingAdvertising = new Set(missingCommerceDates(endDate, accountCoverage.advertising, days));
    const commerceBackfillInProgress = accountCoverage.commerce.size < days;
    const advertisingBackfillInProgress = accountCoverage.advertising.size < days;
    return rollingDates(endDate, days).filter(date =>
        missingCommerce.has(date) || missingAdvertising.has(date) || date === dailyTarget).map(metricDate => {
        const isDailyTarget = metricDate === dailyTarget;
        const scopes: CommerceDailyJob['scopes'] = [];
        if (missingCommerce.has(metricDate) || isDailyTarget) scopes.push('commerce');
        if (missingAdvertising.has(metricDate) || isDailyTarget) scopes.push('advertising');
        return {
            ownerId: String(account.owner_id),
            mlUserId: String(account.ml_user_id),
            clientName: String(account.client_name || account.ml_user_id),
            metricDate,
            scopes,
            commerceReconciliationDays: isDailyTarget && !commerceBackfillInProgress ? undefined : 1,
            adsReconciliationDays: isDailyTarget && !advertisingBackfillInProgress ? undefined : 1,
        };
    });
}
