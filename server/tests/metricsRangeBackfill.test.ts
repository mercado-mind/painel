import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const snapshotSource = readFileSync(new URL('../src/services/metricsDailySnapshotService.ts', import.meta.url), 'utf8');
const controllerSource = readFileSync(new URL('../src/controllers/mlMetricsController.ts', import.meta.url), 'utf8');
const refreshSource = readFileSync(new URL('../src/services/metricsRefreshJobService.ts', import.meta.url), 'utf8');

test('missing snapshot ranges use one aggregate refresh job instead of one job per day', () => {
    assert.doesNotMatch(snapshotSource, /for \(const date of missingDates\)/);
    assert.match(snapshotSource, /from\('ml_metrics_refresh_jobs'\)/);
    assert.match(controllerSource, /MetricsRefreshJobService\.enqueue/);
});

test('legacy order warnings do not invalidate Product Ads history', () => {
    assert.doesNotMatch(snapshotSource, /warning\.code === 'ORDERS_UNAVAILABLE'/);
    assert.doesNotMatch(snapshotSource, /warning\?\.code === 'ORDERS_UNAVAILABLE'/);
    assert.doesNotMatch(refreshSource, /ML_ORDERS_INCOMPLETE/);
});

test('interactive metrics bypass snapshots and use a protected one-hour direct cache', () => {
    assert.match(controllerSource, /distributedSingleFlight/);
    assert.match(controllerSource, /ml-metrics:overview/);
    assert.match(controllerSource, /resultTtlSeconds: 3600/);
    assert.doesNotMatch(controllerSource, /MetricsDailySnapshotService\.readRange/);
});
