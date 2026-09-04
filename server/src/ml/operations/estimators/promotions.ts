import { OperationEstimate, OperationEstimateInput } from '../types';
import { createEstimate, nonNegativeInteger } from './common';

export function estimatePromotionTransfer(input: OperationEstimateInput): OperationEstimate {
    const items = nonNegativeInteger(input.expectedItems, 0);
    const sourcePages = Math.max(1, Math.ceil(items / 50));
    if (input.phase === 'analysis') {
        return createEstimate(items, {
            'GET /seller-promotions/promotions/:id/items': sourcePages * 2,
        }, Math.max(1_000, sourcePages * 500), items > 0 ? 0.8 : 0.3);
    }
    return createEstimate(items, {
        'GET /seller-promotions/promotions/:id/items': sourcePages * 2,
        'POST /seller-promotions/items/:id': items,
        'GET /seller-promotions/promotions/:id/items?reconcile': sourcePages * 5,
    }, Math.max(1_000, 230_000 + sourcePages * 3_500 + items * 750), items > 0 ? 0.8 : 0.35);
}
