import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
test('dispatcher creates one durable job per client and worker has bounded concurrency', () => {
    const dispatcher = readFileSync(new URL('../src/commerceDailyDispatcher.ts', import.meta.url), 'utf8');
    const worker = readFileSync(new URL('../src/commerceDailyWorker.ts', import.meta.url), 'utf8');
    const processor = readFileSync(new URL('../src/services/commerceDailyJobProcessor.ts', import.meta.url), 'utf8');
    const queue = readFileSync(new URL('../src/queues/commerceDailyQueue.ts', import.meta.url), 'utf8');
    assert.ok(dispatcher.includes("queue.add('collect-client'"));
    assert.ok(dispatcher.includes('commerceDailyJobId(job.ownerId, job.metricDate)'));
    assert.ok(dispatcher.includes('INITIAL_COMMERCE_BACKFILL_DAYS'));
    assert.ok(dispatcher.includes('missingCommerceDates'));
    assert.ok(dispatcher.includes("select('owner_id,metric_date,ads_collected_at')"));
    assert.ok(dispatcher.includes('if (row.ads_collected_at) coverage.advertising.add(metricDate)'));
    assert.ok(dispatcher.includes("if (missingCommerce.has(metricDate)) scopes.push('commerce')"));
    assert.ok(dispatcher.includes("if (missingAdvertising.has(metricDate)) scopes.push('advertising')"));
    assert.ok(dispatcher.includes('retryCompleted: true'));
    assert.ok(processor.includes('CommerceDailyJobStore.markCompleted'));
    assert.ok(dispatcher.includes('adsReconciliationDays: isDailyTarget ? undefined : 1'));
    assert.ok(queue.includes('`commerce-daily-${metricDate}-${ownerId}`'));
    assert.ok(queue.includes('attempts: 5'));
    assert.ok(worker.includes('COMMERCE_WORKER_CONCURRENCY || 3'));
    assert.ok(worker.includes('processCommerceDailyJob'));
    assert.ok(processor.includes('job.updateData({ ...job.data, scopes: failedScopes })'));
    assert.ok(processor.includes('job.updateData({ ...job.data, scopes: [] })'));
    assert.ok(processor.includes('new UnrecoverableError(error.message)'));
    assert.ok(processor.includes('CommerceDailyJobStore.markCompleted'));
    assert.ok(processor.includes('CommerceDailyJobStore.markFailed'));
    assert.ok(worker.includes("new Worker<PricingBatchJob>('pricing-batch-queue'"));
    assert.ok(worker.includes('PRICING_WORKER_CONCURRENCY'));
    assert.ok(worker.includes('MLPriceService.processRecalculateBatch'));
    assert.ok(!worker.includes("new Worker<PricingBatchJob>('pricing-import-queue'"));
    assert.ok(worker.includes("process.once('SIGTERM'"));
});

test('successful ML OAuth schedules the idempotent initial metrics backfill', () => {
    const authController = readFileSync(new URL('../src/controllers/authController.ts', import.meta.url), 'utf8');
    assert.ok(authController.includes('dispatchCommerceInitialBackfill(ownerId)'));
    assert.ok(authController.includes('scheduler diário também repara os dias ausentes'));
});

test('production pilot requires explicit scope and does not start the scheduler', () => {
    const pilot = readFileSync(new URL('../src/commerceProdPilot.ts', import.meta.url), 'utf8');
    assert.ok(pilot.includes("COMMERCE_PROD_PILOT_ENABLED !== 'true'"));
    assert.ok(pilot.includes("projectRef !== 'dhgvskszxuhtbjldbkel'"));
    assert.ok(pilot.includes("metricDate > previousLocalDate()"));
    assert.ok(pilot.includes("await queue.getJobCounts('waiting', 'active', 'delayed', 'paused', 'waiting-children')"));
    assert.ok(pilot.includes('attempts: 1'));
    assert.ok(pilot.includes('job.waitUntilFinished(events'));
    assert.ok(!pilot.includes('new Worker'));
    assert.ok(!pilot.includes('commerceDailyScheduler'));
});

test('Railway scheduler owns the daily Sao Paulo schedule', () => {
    const source = readFileSync(new URL('../src/commerceDailyScheduler.ts', import.meta.url), 'utf8');
    assert.ok(source.includes("pattern: '27 10 * * *'"));
    assert.ok(source.includes("tz: 'America/Sao_Paulo'"));
    assert.ok(source.includes('upsertJobScheduler'));
    assert.ok(source.includes('job.data.metricDate || previousLocalDate()'));
    assert.ok(source.includes('job.updateData({ metricDate })'));
    assert.ok(source.includes('concurrency: 1'));
});
