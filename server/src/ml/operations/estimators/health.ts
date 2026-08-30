import { OperationEstimator } from '../types';
import { createEstimate, nonNegativeInteger } from './common';

export const estimateHealthRefresh: OperationEstimator = (input) => {
    const items = nonNegativeInteger(input.items);
    return createEstimate(
        items,
        {
            item_performance: items,
            purchase_experience: items,
        },
        Math.max(2_000, items * 800),
        0.9,
    );
};
