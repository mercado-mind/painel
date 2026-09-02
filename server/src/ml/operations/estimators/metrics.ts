import { OperationEstimator } from '../types';
import { createEstimate } from './common';

export const estimateMetricsRefresh: OperationEstimator = () => createEstimate(
    1,
    // Advertiser, campaigns and daily series. TACOS comes from Product Ads;
    // Orders, Billing and visits are no longer requested by this screen.
    { advertising: 3 },
    15_000,
    0.9,
);
