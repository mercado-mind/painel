import assert from 'node:assert/strict';
import test from 'node:test';
import {
    getOperationDefinition,
    operationCatalog,
} from '../src/ml/operations/catalog';
import { operationTypes } from '../src/ml/operations/types';
import { getOperationEstimator } from '../src/ml/operations/estimators';
import { readFileSync } from 'node:fs';
import { ClickUpService } from '../src/services/clickupService';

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

test('promotion transfers are background operations with phase-aware estimates', () => {
    const definition = getOperationDefinition('PROMOTION_TRANSFER');
    assert.equal(definition.priority, 'P3');
    assert.equal(definition.requiresImmediateResponse, false);

    const analysis = getOperationEstimator('PROMOTION_TRANSFER')!({ expectedItems: 100, phase: 'analysis' });
    assert.equal(analysis.estimatedRequests.total, 4);

    const transfer = getOperationEstimator('PROMOTION_TRANSFER')!({ expectedItems: 100, phase: 'transfer' });
    assert.equal(transfer.estimatedRequests.total, 114);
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

test('listing sync never runs Health as fire-and-forget inside the HTTP process', () => {
    const serviceSource = readFileSync(
        new URL('../src/services/mlListingService.ts', import.meta.url),
        'utf8',
    );
    const syncSource = serviceSource
        .split('static async syncListings', 2)[1]
        ?.split('static async syncHealth', 1)[0] || '';

    assert.ok(syncSource.includes(".gte('last_updated', healthCutoff)"));
    assert.ok(syncSource.includes("jobId: `sync-health-v2-${ownerId}-${healthDate}-${i}`"));
    assert.equal(syncSource.includes('this.syncHealth(userId, ownerId).catch'), false);
});

test('listings sync estimator scales details and prices by item count', () => {
    const estimate = getOperationEstimator('LISTINGS_SYNC')!({ expectedItems: 650 });
    assert.equal(estimate.items, 650);
    assert.equal(estimate.estimatedRequests.byEndpoint.item_details_multiget, 33);
    assert.equal(estimate.estimatedRequests.byEndpoint.item_prices, 650);
    assert.equal(estimate.estimatedRequests.total, 690);
});

test('listings sync is exclusive per owner across application instances', () => {
    const serviceSource = readFileSync(
        new URL('../src/services/mlListingService.ts', import.meta.url),
        'utf8',
    );
    const syncEntryPoint = serviceSource
        .split('static async syncListings', 2)[1]
        ?.split('private static async performListingsSync', 1)[0] || '';

    assert.ok(syncEntryPoint.includes('`listings-sync:${ownerId}`'));
    assert.ok(syncEntryPoint.includes('LISTINGS_SYNC_LEASE_SECONDS'));
    assert.ok(syncEntryPoint.includes('LockService.renewLease(lease, leaseSeconds)'));
    assert.ok(syncEntryPoint.includes('clearInterval(renewal)'));
    assert.ok(syncEntryPoint.includes('alreadyRunning: true'));
    assert.ok(syncEntryPoint.includes('LockService.releaseLease(lease)'));
});

test('listings sync has its own three requests per minute HTTP limit', () => {
    const limiterSource = readFileSync(
        new URL('../src/middlewares/rateLimiter.ts', import.meta.url),
        'utf8',
    );
    const routesSource = readFileSync(
        new URL('../src/routes/mlRoutes.ts', import.meta.url),
        'utf8',
    );
    const listingsLimiter = limiterSource
        .split('export const listingsSyncLimiter', 2)[1]
        ?.split('export const refreshLimiter', 1)[0] || '';

    assert.ok(listingsLimiter.includes('windowMs: 60 * 1000'));
    assert.ok(listingsLimiter.includes('max: 3'));
    assert.ok(routesSource.includes('return listingsSyncLimiter(req, res'));
});

test('listings sync is dispatched durably and executed only by the persistent worker', () => {
    const controllerSource = readFileSync(
        new URL('../src/controllers/mlListingController.ts', import.meta.url),
        'utf8',
    );
    const getListingsSource = controllerSource
        .split('async getListings', 2)[1]
        ?.split('async getPricing', 1)[0] || '';
    const workerSource = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');
    const jobServiceSource = readFileSync(
        new URL('../src/services/listingSyncJobService.ts', import.meta.url),
        'utf8',
    );

    assert.ok(getListingsSource.includes('ListingSyncJobService.enqueue(userId, targetOwnerId)'));
    assert.ok(getListingsSource.includes('res.status(202)'));
    assert.equal(getListingsSource.includes('MLListingService.syncListings('), false);
    assert.ok(workerSource.includes('new Worker(LISTING_SYNC_QUEUE'));
    assert.ok(workerSource.includes('ListingSyncJobService.process(job.data)'));
    const listingWorkerSource = workerSource
        .split('new Worker(LISTING_SYNC_QUEUE', 2)[1]
        ?.split('listingSyncWorker.on("failed"', 1)[0] || '';
    assert.ok(listingWorkerSource.includes('concurrency: 2'));
    assert.ok(jobServiceSource.includes("actualExecutor: 'WORKER'"));
    assert.ok(jobServiceSource.includes(".from('ml_listing_sync_jobs')"));
    const queueSource = readFileSync(
        new URL('../src/queues/listingSyncQueue.ts', import.meta.url),
        'utf8',
    );
    assert.ok(queueSource.includes("'listing-sync-v2-queue'"));
});

test('spreadsheet pricing is consumed by a persistent Railway worker without GitHub dispatch', () => {
    const packageSource = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const entrySource = readFileSync(new URL('../src/pricingWorker.ts', import.meta.url), 'utf8');
    const workerSource = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');
    const importSource = readFileSync(
        new URL('../src/services/pricingImportService.ts', import.meta.url),
        'utf8',
    );

    assert.ok(packageSource.includes('"pricing:worker:prod": "node dist/pricingWorker.js"'));
    assert.ok(entrySource.includes('process.env.WORKER_TYPE = "pricing"'));
    assert.ok(workerSource.includes('new Worker(PRICING_IMPORT_QUEUE'));
    assert.ok(workerSource.includes("workerType === 'pricing') return"));
    assert.equal(importSource.includes('api.github.com/repos'), false);
    assert.equal(importSource.includes('dispatchPricingWorker'), false);
});

test('ClickUp task reads seed once and remain DB-first', () => {
    const controllerSource = readFileSync(
        new URL('../src/controllers/clickupController.ts', import.meta.url),
        'utf8',
    );
    const getTasksSource = controllerSource
        .split('async getTasks', 2)[1]
        ?.split('async getTasksSummary', 1)[0] || '';
    const storeSource = readFileSync(
        new URL('../src/services/clickupTaskStore.ts', import.meta.url),
        'utf8',
    );

    assert.ok(getTasksSource.includes('ClickUpTaskStore.ensureListsSeeded(listIds)'));
    assert.ok(getTasksSource.includes('ClickUpTaskStore.getTasks('));
    assert.equal(getTasksSource.includes('ClickUpService.getAllTasksFromLists('), false);
    assert.ok(storeSource.includes('.from("clickup_task_sync_state")'));
    assert.ok(storeSource.includes('.from("clickup_tasks")'));
    assert.ok(storeSource.includes('LockService.acquireLease('));
});

test('ClickUp folder reads seed once and webhook refreshes clients through Realtime', () => {
    const controllerSource = readFileSync(
        new URL('../src/controllers/clickupController.ts', import.meta.url),
        'utf8',
    );
    const folderStoreSource = readFileSync(
        new URL('../src/services/clickupFolderStore.ts', import.meta.url),
        'utf8',
    );
    const webhookSource = readFileSync(
        new URL('../src/controllers/clickupWebhookController.ts', import.meta.url),
        'utf8',
    );
    const webhookJobSource = readFileSync(
        new URL('../src/services/clickupWebhookJobService.ts', import.meta.url),
        'utf8',
    );
    const getFoldersSource = controllerSource
        .split('async getFolders', 2)[1]
        ?.split('async getTasks', 1)[0] || '';

    assert.ok(getFoldersSource.includes('ClickUpFolderStore.getSeededFolders()'));
    assert.equal(getFoldersSource.includes('ClickUpService.getFolders()'), false);
    assert.ok(folderStoreSource.includes('.from("clickup_folders")'));
    assert.ok(folderStoreSource.includes('LockService.acquireLease(INITIAL_SYNC_LOCK'));
    assert.ok(webhookSource.includes('ClickUpWebhookJobService.enqueue(payload)'));
    assert.ok(webhookJobSource.includes('supabase.channel("clickup-events")'));
    assert.ok(webhookJobSource.includes('channel.httpSend('));
    assert.ok(webhookJobSource.includes('"clickup-update"'));
    assert.equal(webhookJobSource.includes('channel.send('), false);
});

test('ClickUp Realtime updates read only the affected cached task', () => {
    const controllerSource = readFileSync(
        new URL('../src/controllers/clickupController.ts', import.meta.url),
        'utf8',
    );
    const getTaskSource = controllerSource
        .split('async getTask(req:', 2)[1]
        ?.split('async getTasksSummary', 1)[0] || '';
    const storeSource = readFileSync(
        new URL('../src/services/clickupTaskStore.ts', import.meta.url),
        'utf8',
    );

    assert.ok(getTaskSource.includes('ClickUpTaskStore.getTaskById('));
    assert.equal(getTaskSource.includes('ClickUpService.getTask('), false);
    assert.ok(storeSource.includes('static async getTaskById('));
    assert.ok(storeSource.includes('.eq("task_id", taskId)'));
});

test('metrics estimator covers only Product Ads requests', () => {
    const estimate = getOperationEstimator('METRICS_REFRESH')!({
        dateFrom: '2026-08-01',
        dateTo: '2026-08-15',
    });
    assert.equal(estimate.items, 1);
    assert.equal(estimate.estimatedRequests.byEndpoint.billing, undefined);
    assert.equal(estimate.estimatedRequests.byEndpoint.orders, undefined);
    assert.equal(estimate.estimatedRequests.byEndpoint.visits, undefined);
    assert.equal(estimate.estimatedRequests.byEndpoint.advertising, 3);
    assert.equal(estimate.estimatedRequests.total, 3);
    assert.equal(estimate.estimatedDurationMs, 15_000);
    assert.ok(estimate.confidence >= 0.9);
});

test('metrics refresh no longer requests commerce KPIs', () => {
    const source = readFileSync('src/services/mlMetricsService.ts', 'utf8');
    const getMetricsBody = source.slice(
        source.indexOf('static async getMetrics('),
        source.indexOf('static async getAdsMetrics('),
    );

    assert.ok(!getMetricsBody.includes('getCommerceSummary('));
    assert.ok(!getMetricsBody.includes('commerceSummaryPromise'));
    assert.match(getMetricsBody, /getOverviewData/);
    assert.match(source, /aggregation_type: 'DAILY'/);
    assert.match(source, /metrics_summary: true/);
    assert.doesNotMatch(source, /const metrics = [^;]*(?:cvr|sov|direct_amount|indirect_amount)/i);
});

test('campaign writes are employee-only, rate limited and use current Ad Groups endpoints', () => {
    const controller = readFileSync('src/controllers/mlCampaignController.ts', 'utf8');
    const routes = readFileSync('src/routes/mlRoutes.ts', 'utf8');

    assert.match(controller, /\['funcionario', 'admin'\]\.includes/);
    assert.match(controller, /MLGateway\.execute/g);
    assert.match(controller, /roas < 1 \|\| roas > 35/);
    assert.match(controller, /product_ads\/ad_groups/);
    assert.match(controller, /'filters\[item_ids\]'/);
    assert.match(controller, /from\('ml_listings'\)/);
    assert.match(controller, /payload\.automatic_budget = false/);
    assert.match(readFileSync('src/services/mlMetricsService.ts', 'utf8'), /ad_group_external_id/);
    assert.doesNotMatch(readFileSync('src/services/mlMetricsService.ts', 'utf8'), /results\.length < limit/);
    assert.match(controller, /product_ads\/campaigns\/\$\{encodeURIComponent\(req\.params\.campaignId\)\}\/ad_groups/);
    assert.match(routes, /router\.post\("\/metrics\/campaigns", syncLimiter/);
    assert.match(routes, /router\.delete\("\/metrics\/campaigns\/:campaignId\/ad-groups", syncLimiter/);
});

test('Health refresh estimates two ML reads per stale eligible item', () => {
    const definition = getOperationDefinition('HEALTH_REFRESH');
    const estimate = getOperationEstimator('HEALTH_REFRESH')!({ items: 24 });
    assert.equal(definition.priority, 'P4');
    assert.equal(definition.hardExecutionClass, 'BACKGROUND_HEAVY');
    assert.equal(estimate.estimatedRequests.total, 48);
    assert.deepEqual(estimate.estimatedRequests.byEndpoint, {
        item_performance: 24,
        purchase_experience: 24,
    });
});

test('sync Health jobs use the cache-only executor instead of robot audit logic', () => {
    const workerSource = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');
    assert.ok(workerSource.includes('new Worker(HEALTH_REFRESH_QUEUE'));
    assert.ok(workerSource.includes('MLHealthRefreshService.refreshBatch(ownerId, itemIds)'));
});

test('Health cache requires a complete localized response while shadow mode can classify performance', () => {
    const serviceSource = readFileSync(
        new URL('../src/services/mlHealthRefreshService.ts', import.meta.url),
        'utf8',
    );

    assert.ok(serviceSource.includes('purchase_experience/integrators?locale=pt_BR'));
    assert.ok(serviceSource.includes('if (!performance) return { snapshot: null, diagnosis: null }'));
    assert.ok(serviceSource.includes('if (!experience) return { snapshot: null, diagnosis }'));
    assert.ok(serviceSource.includes('ml:item-health:v3:'));
    assert.ok(serviceSource.includes('ml:item-health:audit:v1:'));
    assert.ok(serviceSource.includes('isLegacyPartialSnapshot'));
    assert.equal(serviceSource.includes("status === 400 || error.response?.status === 404"), false);
});

test('interactive Health reads never call Mercado Livre on the request path', () => {
    const controllerSource = readFileSync(
        new URL('../src/controllers/mlListingController.ts', import.meta.url),
        'utf8',
    );
    const performanceSource = controllerSource
        .split('async getItemPerformance', 2)[1]
        ?.split('async getItemExperience', 1)[0] || '';
    const experienceSource = controllerSource
        .split('async getItemExperience', 2)[1]
        ?.split('async getSyncStatus', 1)[0] || '';

    for (const methodSource of [performanceSource, experienceSource]) {
        assert.ok(methodSource.includes(".eq('owner_id', ownerId)"));
        assert.ok(methodSource.includes('enqueueItemHealth'));
        assert.equal(methodSource.includes('MLApiClient.get'), false);
        assert.equal(methodSource.includes('getValidAccessToken'), false);
    }
});

test('persistent worker supports safe Railway shutdown', () => {
    const workerSource = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');
    const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

    assert.ok(workerSource.includes("process.once('SIGTERM'"));
    assert.ok(workerSource.includes("process.once('SIGINT'"));
    assert.ok(workerSource.includes('worker.close()'));
    assert.equal(workerSource.includes('worker.close(true)'), false);
    assert.ok(workerSource.includes('WORKER_SHUTDOWN_TIMEOUT_MS'));
    assert.ok(workerSource.includes("worker.on('error'"));
    assert.ok(workerSource.includes('flushObservability()'));
    assert.equal(packageJson.scripts['health:worker:prod'], 'node dist/healthWorker.js');
});

test('task dashboard counters ignore subtasks and keep parent demands', () => {
    const parent = {
        id: 'parent', name: 'Demanda', parent: null, date_created: '1', date_done: null,
        status: { status: 'open', color: '', type: 'open' }, custom_fields: [],
        list: { id: 'ads', name: 'Demanda anúncio' }, tags: [],
    };
    const subtask = {
        ...parent, id: 'child', parent: 'parent', name: 'Criar imagem',
        status: { status: 'complete', color: '', type: 'closed' }, date_done: '2',
    };

    assert.deepEqual(ClickUpService.summarizeTasks([parent, subtask]), {
        total: 1,
        completed: 0,
        open: 1,
        anunciosCriados: 3,
        pesquisaFeita: 0,
    });
});
