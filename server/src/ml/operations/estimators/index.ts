import { OperationEstimator, OperationType } from '../types';
import { estimateListingsSync } from './listings';
import { estimateMetricsRefresh } from './metrics';
import { estimatePriceCalculate, estimatePriceUpdate, estimatePricingSaveLocal } from './pricing';
import { estimateHealthRefresh } from './health';
import { estimatePromotionTransfer } from './promotions';

const estimators: Readonly<Partial<Record<OperationType, OperationEstimator>>> =
    Object.freeze({
        PRICE_UPDATE: estimatePriceUpdate,
        PRICE_CALCULATE: estimatePriceCalculate,
        PRICING_SAVE_LOCAL: estimatePricingSaveLocal,
        LISTINGS_SYNC: estimateListingsSync,
        METRICS_REFRESH: estimateMetricsRefresh,
        HEALTH_REFRESH: estimateHealthRefresh,
        PROMOTION_TRANSFER: estimatePromotionTransfer,
    });

export function getOperationEstimator(
    operationType: OperationType,
): OperationEstimator | undefined {
    return estimators[operationType];
}
