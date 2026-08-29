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
    // O Gateway V1 permite um lote de Billing no caminho interativo e encerra
    // os restantes para preservar o orçamento global.
    const billingBatches = Math.max(1, Math.ceil(orderPages * 2.5));
    const advertisingRequests = 3;
    const visitsRequests = 1;

    return createEstimate(
        days,
        {
            orders: orderPages,
            billing: billingBatches,
            advertising: advertisingRequests,
            visits: visitsRequests,
        },
        Math.max(25_000, 10_000 + Math.max(0, billingBatches - 1) * 15_000),
        0.5,
    );
};
