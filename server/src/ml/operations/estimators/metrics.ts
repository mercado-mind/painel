import { OperationEstimator } from '../types';
import { createEstimate } from './common';

const DAY_MS = 86_400_000;

function inclusiveDays(dateFrom: unknown, dateTo: unknown): number {
    const from = Date.parse(String(dateFrom || ''));
    const to = Date.parse(String(dateTo || ''));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 1;
    return Math.max(1, Math.ceil((to - from) / DAY_MS) + 1);
}

export const estimateMetricsRefresh: OperationEstimator = (input) => {
    const days = inclusiveDays(input.dateFrom, input.dateTo);
    const orderPages = Math.max(1, Math.ceil(days / 2));
    const billingBatches = Math.max(1, Math.ceil(days / 3));
    const advertisingRequests = 3;
    const visitsRequests = 1;
    const minimumBillingDurationMs = Math.ceil(billingBatches / 4) * 60_000;

    return createEstimate(
        days,
        {
            orders: orderPages,
            billing: billingBatches,
            advertising: advertisingRequests,
            visits: visitsRequests,
        },
        minimumBillingDurationMs,
        0.3,
    );
};

