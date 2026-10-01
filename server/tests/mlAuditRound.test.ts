import assert from 'node:assert/strict';
import test from 'node:test';
import { LockService } from '../src/utils/lock';
import { MLAuditCheckpointStore, catalogRowsNotYetExcludedFilter } from '../src/services/mlAuditCheckpointStore';
import { MLAuditRunStore } from '../src/services/mlAuditRunStore';
import { MLHealthRefreshService } from '../src/services/mlHealthRefreshService';
import { MLAuditRoundService, isInactivePerformanceError, isPermanentPerformanceError, rateLimitDelayMsForError } from '../src/services/mlAuditRoundService';
import { redis } from '../src/config/redis';
import { MLAuditAccountDiagnosticsService } from '../src/services/mlAuditAccountDiagnosticsService';

test('catalog exclusion targets only rows not marked for this run, including NULL', () => {
    const runId = '68b9648d-8902-4209-b560-4ab23960affb';
    assert.equal(catalogRowsNotYetExcludedFilter(runId),
        `last_audit_run_id.is.null,last_audit_run_id.neq.${runId}`);
    assert.throws(() => catalogRowsNotYetExcludedFilter('run-1'), /Invalid audit run ID/);
});

test('only the exact ML inactive-listing 400 is ineligible', () => {
    assert.equal(isInactivePerformanceError({ response: { status: 400, data: {
        message: 'Entity not calculated: Only status active is supported',
    } } }), true);
    assert.equal(isInactivePerformanceError({ response: { status: 400, data: {
        message: 'Invalid request',
    } } }), false);
    assert.equal(isInactivePerformanceError({ response: { status: 429, data: {
        message: 'Entity not calculated: Only status active is supported',
    } } }), false);
});

test('generic 400 and 404 performance responses are permanent per-item failures', () => {
    assert.equal(isPermanentPerformanceError({ response: { status: 400, data: { message: 'bad request' } } }), true);
    assert.equal(isPermanentPerformanceError({ response: { status: 404, data: { message: 'not found' } } }), true);
    assert.equal(isPermanentPerformanceError({ response: { status: 429 } }), false);
    assert.equal(isPermanentPerformanceError({ response: { status: 503 } }), false);
});

test('Retry-After on ML 429 is bounded and other errors do not pause the round', () => {
    assert.equal(rateLimitDelayMsForError({ response: { status: 429, headers: { 'retry-after': '120' } } }), 120_000);
    assert.equal(rateLimitDelayMsForError({ response: { status: 429, headers: { 'retry-after': '9999' } } }), 900_000);
    assert.equal(rateLimitDelayMsForError({ response: { status: 429, headers: {} } }), 60_000);
    assert.equal(rateLimitDelayMsForError({ response: { status: 400, headers: {} } }), 0);
});

test('pilot recovers one client, checkpoints success and never invokes ClickUp', async () => {
    const previousFlag = process.env.ML_SCALABLE_AUDIT_ENABLED;
    process.env.ML_SCALABLE_AUDIT_ENABLED = 'true';
    const calls: string[] = [];
    const originals = {
        get: MLAuditRunStore.get,
        heartbeat: MLAuditRunStore.heartbeat,
        setTotals: MLAuditRunStore.setTotals,
        finish: MLAuditRunStore.finish,
        acquireLease: LockService.acquireLease,
        releaseLease: LockService.releaseLease,
        recoverProcessing: MLAuditCheckpointStore.recoverProcessing,
        releaseDueFailures: MLAuditCheckpointStore.releaseDueFailures,
        excludeCatalog: MLAuditCheckpointStore.excludeCatalog,
        claimRound: MLAuditCheckpointStore.claimRound,
        complete: MLAuditCheckpointStore.complete,
        counts: MLAuditCheckpointStore.counts,
        refreshBatch: MLHealthRefreshService.refreshBatch,
    };
    try {
        MLAuditRunStore.get = async () => ({
            run_id: 'run-1', run_date: '2026-09-16', run_type: 'manual', status: 'running',
            source: 'manual', items_total: 1, items_processed: 0, items_failed: 0,
            metadata: { pilotOwnerId: 'owner-1' },
        });
        MLAuditRunStore.heartbeat = async () => { calls.push('heartbeat'); };
        MLAuditRunStore.setTotals = async () => { calls.push('totals'); };
        MLAuditRunStore.finish = async () => { calls.push('finish'); };
        LockService.acquireLease = async () => ({ key: 'lock:test', token: 'token' });
        LockService.releaseLease = async () => { calls.push('release'); return true; };
        MLAuditCheckpointStore.recoverProcessing = async () => { calls.push('recover'); };
        MLAuditCheckpointStore.releaseDueFailures = async () => { calls.push('retry'); };
        MLAuditCheckpointStore.excludeCatalog = async () => { calls.push('catalog'); };
        let claimed = false;
        MLAuditCheckpointStore.claimRound = async () => {
            if (claimed) return [];
            claimed = true;
            calls.push('claim');
            return [{ id: 'listing-1', owner_id: 'owner-1', item_id: 'MLB1',
                health_last_checked_at: null, health_check_attempts: 0 }];
        };
        MLHealthRefreshService.refreshBatch = async () => {
            calls.push('refresh');
            return { requested: 1, eligible: 1, skippedFresh: 0, refreshed: 1, unsupported: 0 };
        };
        MLAuditCheckpointStore.complete = async () => { calls.push('complete'); };
        MLAuditCheckpointStore.counts = async () => ({ total: 1, settled: 1, completed: 1, failed: 0, ineligible: 0 });

        await MLAuditRoundService.process({ runId: 'run-1', ownerId: 'owner-1', round: 1 });
        assert.deepEqual(calls, ['recover', 'retry', 'catalog', 'claim', 'refresh', 'complete', 'totals', 'heartbeat', 'finish', 'release']);
    } finally {
        Object.assign(MLAuditRunStore, { get: originals.get, heartbeat: originals.heartbeat,
            setTotals: originals.setTotals, finish: originals.finish });
        Object.assign(LockService, { acquireLease: originals.acquireLease, releaseLease: originals.releaseLease });
        Object.assign(MLAuditCheckpointStore, {
            recoverProcessing: originals.recoverProcessing, releaseDueFailures: originals.releaseDueFailures,
            excludeCatalog: originals.excludeCatalog, claimRound: originals.claimRound,
            complete: originals.complete, counts: originals.counts,
        });
        MLHealthRefreshService.refreshBatch = originals.refreshBatch;
        if (previousFlag === undefined) delete process.env.ML_SCALABLE_AUDIT_ENABLED;
        else process.env.ML_SCALABLE_AUDIT_ENABLED = previousFlag;
        redis.disconnect();
    }
});

test('ML 429 stops the round after one request and schedules the next one', async () => {
    const previousFlag = process.env.ML_SCALABLE_AUDIT_ENABLED;
    process.env.ML_SCALABLE_AUDIT_ENABLED = 'true';
    const originals = {
        get: MLAuditRunStore.get, heartbeat: MLAuditRunStore.heartbeat,
        setTotals: MLAuditRunStore.setTotals, finish: MLAuditRunStore.finish,
        acquireLease: LockService.acquireLease, releaseLease: LockService.releaseLease,
        recoverProcessing: MLAuditCheckpointStore.recoverProcessing,
        releaseDueFailures: MLAuditCheckpointStore.releaseDueFailures,
        excludeCatalog: MLAuditCheckpointStore.excludeCatalog,
        claimRound: MLAuditCheckpointStore.claimRound,
        fail: MLAuditCheckpointStore.fail,
        counts: MLAuditCheckpointStore.counts,
        refreshBatch: MLHealthRefreshService.refreshBatch,
    };
    let claims = 0;
    let requests = 0;
    let scheduled: { round: number; delay: number } | undefined;
    try {
        MLAuditRunStore.get = async () => ({
            run_id: 'run-429', run_date: '2026-09-16', run_type: 'manual', status: 'running',
            source: 'manual', items_total: 2, items_processed: 0, items_failed: 0,
            metadata: { pilotOwnerId: 'owner-1' },
        });
        MLAuditRunStore.heartbeat = async () => {};
        MLAuditRunStore.setTotals = async () => {};
        MLAuditRunStore.finish = async () => { throw new Error('run must stay open'); };
        LockService.acquireLease = async () => ({ key: 'lock:429', token: 'token' });
        LockService.releaseLease = async () => true;
        MLAuditCheckpointStore.recoverProcessing = async () => {};
        MLAuditCheckpointStore.releaseDueFailures = async () => {};
        MLAuditCheckpointStore.excludeCatalog = async () => {};
        MLAuditCheckpointStore.claimRound = async () => {
            claims++;
            return [{ id: `listing-${claims}`, owner_id: 'owner-1', item_id: `MLB${claims}`,
                health_last_checked_at: null, health_check_attempts: 0 }];
        };
        MLAuditCheckpointStore.fail = async (_run, _owner, _item, _message, attempts) => {
            assert.equal(attempts, 1);
        };
        MLAuditCheckpointStore.counts = async () => ({ total: 2, settled: 0, completed: 0, failed: 0, ineligible: 0 });
        MLHealthRefreshService.refreshBatch = async () => {
            requests++;
            throw { response: { status: 429, headers: { 'retry-after': '120' } } };
        };

        await MLAuditRoundService.process({ runId: 'run-429', ownerId: 'owner-1', round: 1 },
            async (next, delay) => { scheduled = { round: next.round, delay }; });
        assert.equal(claims, 1);
        assert.equal(requests, 1);
        assert.deepEqual(scheduled, { round: 2, delay: 120_000 });
    } finally {
        Object.assign(MLAuditRunStore, { get: originals.get, heartbeat: originals.heartbeat,
            setTotals: originals.setTotals, finish: originals.finish });
        Object.assign(LockService, { acquireLease: originals.acquireLease, releaseLease: originals.releaseLease });
        Object.assign(MLAuditCheckpointStore, { recoverProcessing: originals.recoverProcessing,
            releaseDueFailures: originals.releaseDueFailures, excludeCatalog: originals.excludeCatalog,
            claimRound: originals.claimRound, fail: originals.fail, counts: originals.counts });
        MLHealthRefreshService.refreshBatch = originals.refreshBatch;
        if (previousFlag === undefined) delete process.env.ML_SCALABLE_AUDIT_ENABLED;
        else process.env.ML_SCALABLE_AUDIT_ENABLED = previousFlag;
    }
});

test('ML 429 during account diagnostics respects Retry-After and requeues the run', async () => {
    const previousFlag = process.env.ML_SCALABLE_AUDIT_ENABLED;
    process.env.ML_SCALABLE_AUDIT_ENABLED = 'true';
    const originals = {
        get: MLAuditRunStore.get,
        acquireLease: LockService.acquireLease,
        releaseLease: LockService.releaseLease,
        collect: MLAuditAccountDiagnosticsService.collect,
    };
    let scheduled: { round: number; delay: number } | undefined;
    let released = false;
    try {
        MLAuditRunStore.get = async () => ({
            run_id: 'run-diagnostics-429', run_date: '2026-09-30', run_type: 'manual', status: 'running',
            source: 'manual', items_total: 0, items_processed: 0, items_failed: 0,
            metadata: { pilotOwnerId: 'owner-1', mode: 'shadow-performance',
                thresholds: { health: 60, experience: 100 } },
        });
        LockService.acquireLease = async () => ({ key: 'lock:diagnostics-429', token: 'token' });
        LockService.releaseLease = async () => { released = true; return true; };
        MLAuditAccountDiagnosticsService.collect = async () => {
            throw { response: { status: 429, headers: { 'retry-after': '75' } } };
        };

        await MLAuditRoundService.process(
            { runId: 'run-diagnostics-429', ownerId: 'owner-1', round: 4 },
            async (next, delay) => { scheduled = { round: next.round, delay }; },
        );

        assert.deepEqual(scheduled, { round: 5, delay: 75_000 });
        assert.equal(released, true);
    } finally {
        MLAuditRunStore.get = originals.get;
        LockService.acquireLease = originals.acquireLease;
        LockService.releaseLease = originals.releaseLease;
        MLAuditAccountDiagnosticsService.collect = originals.collect;
        if (previousFlag === undefined) delete process.env.ML_SCALABLE_AUDIT_ENABLED;
        else process.env.ML_SCALABLE_AUDIT_ENABLED = previousFlag;
    }
});

test('a 201-item client yields after 200 checkpoints and re-enters the queue', async () => {
    const previousFlag = process.env.ML_SCALABLE_AUDIT_ENABLED;
    process.env.ML_SCALABLE_AUDIT_ENABLED = 'true';
    const originals = {
        get: MLAuditRunStore.get, heartbeat: MLAuditRunStore.heartbeat,
        setTotals: MLAuditRunStore.setTotals, finish: MLAuditRunStore.finish,
        acquireLease: LockService.acquireLease, releaseLease: LockService.releaseLease,
        recoverProcessing: MLAuditCheckpointStore.recoverProcessing,
        releaseDueFailures: MLAuditCheckpointStore.releaseDueFailures,
        excludeCatalog: MLAuditCheckpointStore.excludeCatalog,
        claimRound: MLAuditCheckpointStore.claimRound,
        complete: MLAuditCheckpointStore.complete,
        counts: MLAuditCheckpointStore.counts,
        refreshBatch: MLHealthRefreshService.refreshBatch,
    };
    let claims = 0;
    let completed = 0;
    let scheduled: { round: number; delay: number } | undefined;
    try {
        MLAuditRunStore.get = async () => ({
            run_id: 'run-201', run_date: '2026-09-16', run_type: 'manual', status: 'running',
            source: 'manual', items_total: 201, items_processed: 0, items_failed: 0,
            metadata: { pilotOwnerId: 'owner-1' },
        });
        MLAuditRunStore.heartbeat = async () => {};
        MLAuditRunStore.setTotals = async () => {};
        MLAuditRunStore.finish = async () => { throw new Error('run must stay open'); };
        LockService.acquireLease = async () => ({ key: 'lock:201', token: 'token' });
        LockService.releaseLease = async () => true;
        MLAuditCheckpointStore.recoverProcessing = async () => {};
        MLAuditCheckpointStore.releaseDueFailures = async () => {};
        MLAuditCheckpointStore.excludeCatalog = async () => {};
        MLAuditCheckpointStore.claimRound = async () => {
            claims++;
            return [{ id: `listing-${claims}`, owner_id: 'owner-1', item_id: `MLB${claims}`,
                health_last_checked_at: null, health_check_attempts: 0 }];
        };
        MLHealthRefreshService.refreshBatch = async () => ({
            requested: 1, eligible: 1, skippedFresh: 0, refreshed: 1, unsupported: 0,
        });
        MLAuditCheckpointStore.complete = async () => { completed++; };
        MLAuditCheckpointStore.counts = async () => ({
            total: 201, settled: completed, completed, failed: 0, ineligible: 0,
        });

        await MLAuditRoundService.process({ runId: 'run-201', ownerId: 'owner-1', round: 1 },
            async (next, delay) => { scheduled = { round: next.round, delay }; });
        assert.equal(claims, 200);
        assert.equal(completed, 200);
        assert.deepEqual(scheduled, { round: 2, delay: 0 });
    } finally {
        Object.assign(MLAuditRunStore, { get: originals.get, heartbeat: originals.heartbeat,
            setTotals: originals.setTotals, finish: originals.finish });
        Object.assign(LockService, { acquireLease: originals.acquireLease, releaseLease: originals.releaseLease });
        Object.assign(MLAuditCheckpointStore, { recoverProcessing: originals.recoverProcessing,
            releaseDueFailures: originals.releaseDueFailures, excludeCatalog: originals.excludeCatalog,
            claimRound: originals.claimRound, complete: originals.complete, counts: originals.counts });
        MLHealthRefreshService.refreshBatch = originals.refreshBatch;
        if (previousFlag === undefined) delete process.env.ML_SCALABLE_AUDIT_ENABLED;
        else process.env.ML_SCALABLE_AUDIT_ENABLED = previousFlag;
    }
});

test('retry reclaims a processing item without repeating a completed checkpoint', async () => {
    const previousFlag = process.env.ML_SCALABLE_AUDIT_ENABLED;
    process.env.ML_SCALABLE_AUDIT_ENABLED = 'true';
    const originals = {
        get: MLAuditRunStore.get, heartbeat: MLAuditRunStore.heartbeat,
        setTotals: MLAuditRunStore.setTotals, finish: MLAuditRunStore.finish,
        acquireLease: LockService.acquireLease, releaseLease: LockService.releaseLease,
        recoverProcessing: MLAuditCheckpointStore.recoverProcessing,
        releaseDueFailures: MLAuditCheckpointStore.releaseDueFailures,
        excludeCatalog: MLAuditCheckpointStore.excludeCatalog,
        claimRound: MLAuditCheckpointStore.claimRound,
        complete: MLAuditCheckpointStore.complete, fail: MLAuditCheckpointStore.fail,
        counts: MLAuditCheckpointStore.counts,
        refreshBatch: MLHealthRefreshService.refreshBatch,
    };
    let firstState: 'queued' | 'processing' | 'completed' = 'queued';
    let secondState: 'queued' | 'processing' | 'completed' = 'queued';
    let claims = 0;
    const refreshes: string[] = [];
    let recovered = 0;
    let releases = 0;
    try {
        MLAuditRunStore.get = async () => ({
            run_id: 'run-retry', run_date: '2026-09-16', run_type: 'manual', status: 'running',
            source: 'manual', items_total: 2, items_processed: 0, items_failed: 0,
            metadata: { pilotOwnerId: 'owner-1' },
        });
        MLAuditRunStore.heartbeat = async () => {};
        MLAuditRunStore.setTotals = async () => {};
        MLAuditRunStore.finish = async () => {};
        LockService.acquireLease = async () => ({ key: 'lock:retry', token: 'token' });
        LockService.releaseLease = async () => { releases++; return true; };
        MLAuditCheckpointStore.recoverProcessing = async () => {
            recovered++;
            if (secondState === 'processing') secondState = 'queued';
        };
        MLAuditCheckpointStore.releaseDueFailures = async () => {};
        MLAuditCheckpointStore.excludeCatalog = async () => {};
        MLAuditCheckpointStore.claimRound = async () => {
            const itemId = firstState === 'queued' ? 'MLB1'
                : secondState === 'queued' ? 'MLB2' : null;
            if (!itemId) return [];
            if (itemId === 'MLB1') firstState = 'processing';
            else secondState = 'processing';
            claims++;
            return [{ id: `listing-${itemId}`, owner_id: 'owner-1', item_id: itemId,
                health_last_checked_at: null, health_check_attempts: 0 }];
        };
        MLHealthRefreshService.refreshBatch = async (_owner, itemIds) => {
            refreshes.push(itemIds[0]);
            return { requested: 1, eligible: 1, skippedFresh: 0, refreshed: 1, unsupported: 0 };
        };
        let interruptSecond = true;
        MLAuditCheckpointStore.complete = async (_run, _owner, itemIds) => {
            if (itemIds[0] === 'MLB1') {
                firstState = 'completed';
            } else if (interruptSecond) {
                interruptSecond = false;
                throw new Error('checkpoint write interrupted');
            } else {
                secondState = 'completed';
            }
        };
        MLAuditCheckpointStore.fail = async () => { throw new Error('process interrupted'); };
        MLAuditCheckpointStore.counts = async () => ({
            total: 2,
            settled: Number(firstState === 'completed') + Number(secondState === 'completed'),
            completed: Number(firstState === 'completed') + Number(secondState === 'completed'),
            failed: 0, ineligible: 0,
        });

        await assert.rejects(
            MLAuditRoundService.process({ runId: 'run-retry', ownerId: 'owner-1', round: 1 }),
            /process interrupted/,
        );
        assert.equal(firstState, 'completed');
        assert.equal(secondState, 'processing');
        await MLAuditRoundService.process({ runId: 'run-retry', ownerId: 'owner-1', round: 1 });
        assert.equal(secondState, 'completed');
        assert.equal(recovered, 2);
        assert.equal(claims, 3);
        assert.deepEqual(refreshes, ['MLB1', 'MLB2', 'MLB2']);
        assert.equal(releases, 2);
    } finally {
        Object.assign(MLAuditRunStore, { get: originals.get, heartbeat: originals.heartbeat,
            setTotals: originals.setTotals, finish: originals.finish });
        Object.assign(LockService, { acquireLease: originals.acquireLease, releaseLease: originals.releaseLease });
        Object.assign(MLAuditCheckpointStore, { recoverProcessing: originals.recoverProcessing,
            releaseDueFailures: originals.releaseDueFailures, excludeCatalog: originals.excludeCatalog,
            claimRound: originals.claimRound, complete: originals.complete, fail: originals.fail,
            counts: originals.counts });
        MLHealthRefreshService.refreshBatch = originals.refreshBatch;
        if (previousFlag === undefined) delete process.env.ML_SCALABLE_AUDIT_ENABLED;
        else process.env.ML_SCALABLE_AUDIT_ENABLED = previousFlag;
    }
});
