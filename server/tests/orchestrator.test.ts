import assert from 'node:assert/strict';
import test from 'node:test';
import { createExecutionPlan } from '../src/ml/orchestrator/orchestrator';

test('PRICE_CALCULATE receives a direct API execution plan', () => {
    const plan = createExecutionPlan({
        type: 'PRICE_CALCULATE',
        input: { items: 1, hasPromotion: true },
    });

    assert.equal(plan.executionClass, 'DIRECT');
    assert.equal(plan.executor, 'API');
    assert.equal(plan.priority, 'P2');
    assert.equal(plan.reason, 'IMMEDIATE_RESPONSE');
    assert.equal(plan.estimate.estimatedRequests.total, 3);
});

test('METRICS_REFRESH preserves its background worker plan during inline compatibility', () => {
    const plan = createExecutionPlan({
        type: 'METRICS_REFRESH',
        input: { dateFrom: '2026-08-01', dateTo: '2026-08-07' },
    });

    assert.equal(plan.executionClass, 'BACKGROUND_FAST');
    assert.equal(plan.executor, 'WORKER');
    assert.equal(plan.priority, 'P2');
    assert.equal(plan.reason, 'DEFAULT_BACKGROUND_POLICY');
});

test('hard execution policies cannot be weakened by the planner', () => {
    const plan = createExecutionPlan({ type: 'LISTINGS_SYNC', input: { items: 1 } });
    assert.equal(plan.executionClass, 'BACKGROUND_HEAVY');
    assert.equal(plan.executor, 'WORKER');
    assert.equal(plan.reason, 'HARD_BACKGROUND_POLICY');
});

