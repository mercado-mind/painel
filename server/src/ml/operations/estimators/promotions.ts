import { OperationEstimate, OperationEstimateInput } from '../types';
import { createEstimate, nonNegativeInteger } from './common';

export function estimatePromotionTransfer(input: OperationEstimateInput): OperationEstimate {
    const items = nonNegativeInteger(input.expectedItems, 0);
    const sourcePages = Math.max(1, Math.ceil(items / 50));
    if (input.phase === 'analysis') {
        return createEstimate(items, {
            'GET /seller-promotions/promotions/:id/items': sourcePages,
            'GET /seller-promotions/promotions/:id/items?item_id': items,
        }, Math.max(1_000, sourcePages * 250 + items * 400), items > 0 ? 0.8 : 0.3);
    }
    return createEstimate(items, {
        'GET /seller-promotions/promotions/:id/items': sourcePages,
        'GET /seller-promotions/promotions/:id/items?item_id': items,
        'POST /seller-promotions/items/:id': items,
        'GET /seller-promotions/promotions/:id/items?confirm': items * 3,
    }, Math.max(1_000, sourcePages * 250 + items * 1_750), items > 0 ? 0.75 : 0.35);
}
