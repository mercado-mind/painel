import { OperationEstimator } from '../types';
import { createEstimate, nonNegativeInteger } from './common';

const SEARCH_STATUSES = 6;
const SEARCH_PAGE_SIZE = 100;
const DETAILS_BATCH_SIZE = 20;

export const estimateListingsSync: OperationEstimator = (input) => {
    const items = nonNegativeInteger(input.expectedItems);
    const searchRequests = Math.max(
        SEARCH_STATUSES,
        Math.ceil(items / SEARCH_PAGE_SIZE),
    );
    const detailRequests = Math.ceil(items / DETAILS_BATCH_SIZE);

    return createEstimate(
        items,
        {
            listings_search: searchRequests,
            item_details_multiget: detailRequests,
            item_prices: items,
        },
        Math.max(5_000, (searchRequests + detailRequests + items) * 350),
        items > 0 ? 0.65 : 0.25,
    );
};

