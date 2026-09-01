export const executionClasses = [
    'LOCAL',
    'DIRECT',
    'BACKGROUND_FAST',
    'BACKGROUND_HEAVY',
] as const;

export type ExecutionClass = typeof executionClasses[number];

export const priorities = ['P1', 'P2', 'P3', 'P4'] as const;

export type Priority = typeof priorities[number];

export const operationTypes = [
    'LISTINGS_READ',
    'LISTINGS_SYNC',
    'SYNC_STATUS',
    'ITEM_DETAILS',
    'ITEM_EDIT',
    'ITEM_CREATE',
    'ITEM_DUPLICATE',
    'PRICE_READ',
    'PRICE_BATCH',
    'PRICE_CALCULATE',
    'PRICE_UPDATE',
    'PRICING_READ',
    'PRICING_SAVE_LOCAL',
    'PRICING_BULK',
    'PRICING_IMPORT',
    'PRICING_IMPORT_STATUS',
    'PRICING_RECALCULATE_ALL',
    'METRICS_READ',
    'METRICS_REFRESH',
    'ADS_METRICS_REFRESH',
    'SKU_SEARCH',
    'PROMOTIONS_LIST',
    'PROMOTION_ITEMS',
    'PROMOTION_TRANSFER',
    'SIZE_GRID_SEARCH',
    'SIZE_GRID_DETAILS',
    'ACCOUNTS_READ',
    'SHIPPING_MODE',
    'ROBOT_GENERAL_SCAN',
    'ROBOT_PERFORMANCE_SCAN',
    'HEALTH_CACHE_READ',
    'HEALTH_REFRESH',
    'TOKEN_REFRESH',
] as const;

export type OperationType = typeof operationTypes[number];

export type EndpointRequestEstimate = Readonly<Record<string, number>>;

export type OperationEstimate = Readonly<{
    items: number;
    estimatedRequests: Readonly<{
        total: number;
        byEndpoint: EndpointRequestEstimate;
    }>;
    estimatedDurationMs: number;
    confidence: number;
}>;

export type OperationEstimateInput = Readonly<Record<string, unknown>>;

export type OperationEstimator = (
    input: OperationEstimateInput,
) => OperationEstimate;

export type OperationDefinition = Readonly<{
    type: OperationType;
    priority: Priority;
    requiresImmediateResponse: boolean;
    defaultExecutionClass: ExecutionClass;
    hardExecutionClass?: ExecutionClass;
    description: string;
}>;
