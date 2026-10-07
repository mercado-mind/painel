import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { planCommerceJobs } from '../src/services/commerceDailyPlanner';
import { rollingDates } from '../src/utils/commerceDaily';
test('dispatcher creates one durable job per client and worker has bounded concurrency', () => {
    const dispatcher = readFileSync(new URL('../src/commerceDailyDispatcher.ts', import.meta.url), 'utf8');
    const worker = readFileSync(new URL('../src/commerceDailyWorker.ts', import.meta.url), 'utf8');
    const processor = readFileSync(new URL('../src/services/commerceDailyJobProcessor.ts', import.meta.url), 'utf8');
    const queue = readFileSync(new URL('../src/queues/commerceDailyQueue.ts', import.meta.url), 'utf8');
    assert.ok(dispatcher.includes("queue.add('collect-client'"));
    assert.ok(dispatcher.includes('commerceDailyJobId(job.ownerId, job.metricDate)'));
    assert.ok(dispatcher.includes('INITIAL_COMMERCE_BACKFILL_DAYS'));
    assert.ok(dispatcher.includes("select('owner_id,metric_date,ads_collected_at')"));
    assert.ok(dispatcher.includes('if (row.ads_collected_at) coverage.advertising.add(metricDate)'));
    assert.ok(dispatcher.includes('planCommerceJobs(account, endDate, days, accountCoverage, dailyTarget)'));
    assert.ok(dispatcher.includes('retryCompleted: true'));
    assert.ok(processor.includes('CommerceDailyJobStore.markCompleted'));
    assert.ok(queue.includes('`commerce-daily-${metricDate}-${ownerId}`'));
    assert.ok(queue.includes('attempts: 5'));
    assert.ok(worker.includes('COMMERCE_WORKER_CONCURRENCY || 3'));
    assert.ok(worker.includes('processCommerceDailyJob'));
    assert.ok(worker.includes("execution_class: 'BACKGROUND_HEAVY'"));
    assert.ok(worker.includes("priority: 'P3'"));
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

test('planner distinguishes a new client, a complete client and partial advertising coverage', () => {
    const endDate = '2026-10-05';
    const dates = rollingDates(endDate, 30);
    const account = {
        owner_id: 'owner-1', ml_user_id: '123', client_name: 'Teste', plano: 'Gestão', is_robot_active: true,
    };

    const newClient = planCommerceJobs(account, endDate, 30, { commerce: new Set(), advertising: new Set() }, endDate);
    assert.equal(newClient.length, 30);
    assert.ok(newClient.every(job => job.commerceReconciliationDays === 1 && job.adsReconciliationDays === 1));
    assert.ok(newClient.every(job => job.scopes.includes('commerce') && job.scopes.includes('advertising')));

    const complete = planCommerceJobs(account, endDate, 30, {
        commerce: new Set(dates), advertising: new Set(dates),
    }, endDate);
    assert.equal(complete.length, 1);
    assert.deepEqual(complete[0].scopes, ['commerce', 'advertising']);
    assert.equal(complete[0].commerceReconciliationDays, undefined);
    assert.equal(complete[0].adsReconciliationDays, undefined);

    const partialAds = planCommerceJobs(account, endDate, 30, {
        commerce: new Set(dates), advertising: new Set(dates.slice(-10)),
    }, endDate);
    assert.equal(partialAds.length, 21);
    assert.deepEqual(partialAds[0].scopes, ['advertising']);
    assert.equal(partialAds.at(-1)?.commerceReconciliationDays, undefined);
    assert.equal(partialAds.at(-1)?.adsReconciliationDays, 1);
});

test('daily collection reconciles revised ML history and repairs old job state', () => {
    const collector = readFileSync(new URL('../src/commerceDaily.ts', import.meta.url), 'utf8');
    const store = readFileSync(new URL('../src/services/commerceDailyJobStore.ts', import.meta.url), 'utf8');
    const gateway = readFileSync(new URL('../src/ml/gateway/mlGateway.ts', import.meta.url), 'utf8');
    assert.ok(collector.includes('COMMERCE_RECONCILIATION_DAYS = 14'));
    assert.ok(collector.includes('rollingDates(metricDate, requestedCommerceReconciliationDays)'));
    assert.ok(collector.includes("source_version: 'commerce_daily_v2_reconciled'"));
    assert.ok(collector.includes("markReconciledScope(String(account.owner_id), commerceDate, 'commerce')"));
    assert.ok(collector.includes("markReconciledScope(String(account.owner_id), adsDate, 'advertising')"));
    assert.ok(store.includes("['failed', 'retry'].includes(String(data.status))"));
    assert.ok(gateway.includes('ML_GLOBAL_BACKGROUND_MAX_WAIT_MS, 180_000'));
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
