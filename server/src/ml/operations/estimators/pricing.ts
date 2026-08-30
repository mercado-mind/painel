import { OperationEstimator } from '../types';
import { createEstimate } from './common';

export const estimatePriceUpdate: OperationEstimator = () => createEstimate(
    1,
    {
        item_details: 1,
        listing_prices: 1,
        shipping_options: 1,
        item_update: 1,
    },
    3_000,
    0.85,
);

export const estimatePriceCalculate: OperationEstimator = () => createEstimate(
    1,
    {
        item_details: 1,
        listing_prices: 1,
        shipping_options: 1,
    },
    4_000,
    0.9,
);

export const estimatePricingSaveLocal: OperationEstimator = () => createEstimate(
    1,
    {},
    100,
    1,
);
