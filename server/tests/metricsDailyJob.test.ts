import assert from 'node:assert/strict';
import test from 'node:test';
import { metricsDailyOperationId } from '../src/ml/jobs/metricsDailyJob';

const OWNER_A = '1de447c6-8003-493b-8bb2-a415a5ca0e5b';
const OWNER_B = 'f2260425-929d-46b0-9e07-579d266a302f';

test('daily Metrics operation id is a stable UUID', () => {
    const first = metricsDailyOperationId(OWNER_A, '2026-08-28');
    const retry = metricsDailyOperationId(OWNER_A, '2026-08-28');

    assert.equal(first, retry);
    assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('daily Metrics operation id changes by owner and date', () => {
    const base = metricsDailyOperationId(OWNER_A, '2026-08-28');

    assert.notEqual(base, metricsDailyOperationId(OWNER_B, '2026-08-28'));
    assert.notEqual(base, metricsDailyOperationId(OWNER_A, '2026-08-27'));
});
