import assert from 'node:assert/strict';
import test from 'node:test';
import {
    getOperationDefinition,
    operationCatalog,
} from '../src/ml/operations/catalog';
import { operationTypes } from '../src/ml/operations/types';
import { getOperationEstimator } from '../src/ml/operations/estimators';
import { readFileSync } from 'node:fs';

test('catalog defines every declared operation exactly once', () => {
    assert.equal(operationCatalog.size, operationTypes.length);
    for (const operationType of operationTypes) {
        assert.equal(getOperationDefinition(operationType).type, operationType);
    }
});

test('DB-first reads are hard-local operations', () => {
    for (const operationType of [
        'LISTINGS_READ',
        'PRICING_READ',
        'PRICING_SAVE_LOCAL',
        'ACCOUNTS_READ',
        'METRICS_READ',
        'SYNC_STATUS',
        'HEALTH_CACHE_READ',
    ] as const) {
        const definition = getOperationDefinition(operationType);
        assert.equal(definition.defaultExecutionClass, 'LOCAL');
        assert.equal(definition.hardExecutionClass, 'LOCAL');
    }
});

test('heavy operations cannot be executed directly', () => {
    for (const operationType of [
        'LISTINGS_SYNC',
        'PRICING_BULK',
        'PRICING_IMPORT',
        'PRICING_RECALCULATE_ALL',
        'ROBOT_GENERAL_SCAN',
        'ROBOT_PERFORMANCE_SCAN',
        'HEALTH_REFRESH',
    ] as const) {
        const definition = getOperationDefinition(operationType);
        assert.equal(definition.defaultExecutionClass, 'BACKGROUND_HEAVY');
        assert.equal(definition.hardExecutionClass, 'BACKGROUND_HEAVY');
        assert.equal(definition.requiresImmediateResponse, false);
    }
});

test('interactive writes retain P1 direct policy', () => {
    for (const operationType of ['ITEM_EDIT', 'PRICE_UPDATE'] as const) {
        const definition = getOperationDefinition(operationType);
        assert.equal(definition.priority, 'P1');
        assert.equal(definition.defaultExecutionClass, 'DIRECT');
        assert.equal(definition.requiresImmediateResponse, true);
    }
});

test('price update estimator describes the current four-request flow', () => {
    const estimate = getOperationEstimator('PRICE_UPDATE')!({});
    assert.equal(estimate.items, 1);
    assert.equal(estimate.estimatedRequests.total, 4);
    assert.deepEqual(estimate.estimatedRequests.byEndpoint, {
        item_details: 1,
        listing_prices: 1,
        shipping_options: 1,
        item_update: 1,
    });
});

test('price calculate estimator describes its three-request flow', () => {
    const estimate = getOperationEstimator('PRICE_CALCULATE')!({ hasPromotion: true });
    assert.equal(estimate.estimatedRequests.total, 3);
    assert.deepEqual(estimate.estimatedRequests.byEndpoint, {
        item_details: 1,
        listing_prices: 1,
        shipping_options: 1,
    });
});

test('local pricing save estimates no Mercado Livre requests', () => {
    const definition = getOperationDefinition('PRICING_SAVE_LOCAL');
    const estimate = getOperationEstimator('PRICING_SAVE_LOCAL')!({});
    assert.equal(definition.defaultExecutionClass, 'LOCAL');
    assert.equal(definition.hardExecutionClass, 'LOCAL');
    assert.equal(estimate.estimatedRequests.total, 0);
    assert.deepEqual(estimate.estimatedRequests.byEndpoint, {});
});

test('local final price flow never writes ml_listings or Mercado Livre item price', () => {
    const serviceSource = readFileSync(
        new URL('../src/services/mlPriceService.ts', import.meta.url),
        'utf8',
    );
    const methodSource = serviceSource
        .split('static async updateLocalFinalPrice', 2)[1]
        ?.split('static async recalculateAllForOwner', 1)[0] || '';

    assert.ok(methodSource.includes(".from('item_pricing')"));
    assert.equal(methodSource.includes(".from('ml_listings')"), false);
    assert.equal(methodSource.includes('MLListingService.editItem'), false);
});

test('listings sync estimator scales details and prices by item count', () => {
    const estimate = getOperationEstimator('LISTINGS_SYNC')!({ expectedItems: 650 });
    assert.equal(estimate.items, 650);
    assert.equal(estimate.estimatedRequests.byEndpoint.item_details_multiget, 33);
    assert.equal(estimate.estimatedRequests.byEndpoint.item_prices, 650);
    assert.equal(estimate.estimatedRequests.total, 690);
});

test('metrics estimator includes all expected Billing batches', () => {
    const estimate = getOperationEstimator('METRICS_REFRESH')!({
        dateFrom: '2026-08-01',
        dateTo: '2026-08-15',
    });
    assert.equal(estimate.items, 15);
    assert.equal(estimate.estimatedRequests.byEndpoint.billing, 20);
    assert.equal(estimate.estimatedRequests.total, 32);
    assert.equal(estimate.estimatedDurationMs, 295_000);
    assert.ok(estimate.confidence >= 0.5);
});
