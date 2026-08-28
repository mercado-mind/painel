import { OperationEstimator, OperationType } from '../types';
import { estimateListingsSync } from './listings';
import { estimateMetricsRefresh } from './metrics';
import { estimatePriceUpdate } from './pricing';

const estimators: Readonly<Partial<Record<OperationType, OperationEstimator>>> =
    Object.freeze({
        PRICE_UPDATE: estimatePriceUpdate,
        LISTINGS_SYNC: estimateListingsSync,
        METRICS_REFRESH: estimateMetricsRefresh,
    });

export function getOperationEstimator(
    operationType: OperationType,
): OperationEstimator | undefined {
    return estimators[operationType];
}

