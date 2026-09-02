import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');

test('daily collection and user backfill use distinct durable queues', () => {
    const queueSource = read('src/queues/metricsDailyQueue.ts');
    const snapshotSource = read('src/services/metricsDailySnapshotService.ts');

    assert.match(queueSource, /metrics-daily-snapshot-queue/);
    assert.match(queueSource, /metrics-backfill-snapshot-queue/);
    assert.match(snapshotSource, /queueType: 'daily' \| 'backfill' = 'backfill'/);
    assert.match(snapshotSource, /enqueueOwnerDate\(ownerId, metricDate, 1, 'daily'\)/);
});

test('persistent background worker consumes only the backfill metrics queue', () => {
    const workerSource = read('src/worker.ts');

    assert.match(workerSource, /workerType === "metrics-backfill" \|\| workerType === "background"/);
    assert.match(workerSource, /new Worker\(METRICS_BACKFILL_QUEUE/);
    assert.match(workerSource, /worker:metrics-backfill/);
});

test('backfill yields its ML budget while a healthy daily run is active', () => {
    const snapshotSource = read('src/services/metricsDailySnapshotService.ts');
    const workerSource = read('src/worker.ts');

    assert.match(snapshotSource, /waitForDailyPriority/);
    assert.match(snapshotSource, /eq\('status', 'running'\)/);
    assert.match(snapshotSource, /gte\('heartbeat_at', healthySince\)/);
    assert.match(workerSource, /MetricsDailyRunService\.heartbeat\(metricDate\)/);
});

test('daily and backfill workers checkpoint completed Billing batches', () => {
    const metricsSource = read('src/services/mlMetricsService.ts');

    assert.match(metricsSource, /worker:metrics-daily/);
    assert.match(metricsSource, /worker:metrics-backfill/);
    assert.match(metricsSource, /MetricsBillingBatchService\.saveCompleted/);
});

test('Billing budget defaults to at most three requests per minute with extended wait', () => {
    const gatewaySource = read('src/ml/gateway/mlGateway.ts');

    assert.match(gatewaySource, /ML_BILLING_MIN_INTERVAL_MS, 20_000/);
    assert.match(gatewaySource, /ML_BILLING_MAX_WAIT_MS, 180_000/);
});
