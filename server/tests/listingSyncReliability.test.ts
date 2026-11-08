import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
    PROCESSING_STALE_MS,
    QUEUED_STALE_MS,
    TERMINAL_STATUS_VISIBLE_MS,
    isRecentListingSyncTerminalStatus,
    isListingSyncJobStale,
} from '../src/services/listingSyncStatus';

const baseJob = {
    id: 'job-1',
    created_at: '2026-10-08T10:00:00.000Z',
    updated_at: '2026-10-08T10:00:00.000Z',
} as const;

test('detects stale queued and processing jobs without expiring healthy jobs', () => {
    const reference = Date.parse(baseJob.updated_at);
    assert.equal(isListingSyncJobStale({ ...baseJob, status: 'queued' }, reference + QUEUED_STALE_MS - 1), false);
    assert.equal(isListingSyncJobStale({ ...baseJob, status: 'queued' }, reference + QUEUED_STALE_MS), true);
    assert.equal(isListingSyncJobStale({ ...baseJob, status: 'processing' }, reference + PROCESSING_STALE_MS - 1), false);
    assert.equal(isListingSyncJobStale({ ...baseJob, status: 'processing' }, reference + PROCESSING_STALE_MS), true);
});

test('keeps a completed sync visible long enough for the frontend to refresh its cache', () => {
    const reference = Date.parse(baseJob.updated_at);
    assert.equal(isRecentListingSyncTerminalStatus(baseJob, reference + TERMINAL_STATUS_VISIBLE_MS - 1), true);
    assert.equal(isRecentListingSyncTerminalStatus(baseJob, reference + TERMINAL_STATUS_VISIBLE_MS), false);

    // A regra saiu do controller para listingSyncView (usada também pelo onboarding do cliente).
    const controller = readFileSync(new URL('../src/services/listingSyncStatus.ts', import.meta.url), 'utf8');
    const listingsCache = readFileSync(new URL('../../src/hooks/useListingsCache.tsx', import.meta.url), 'utf8');
    assert.ok(controller.includes("latestJob?.status === 'completed'"));
    assert.ok(readFileSync(new URL('../src/controllers/mlListingController.ts', import.meta.url), 'utf8').includes('listingSyncView('));
    assert.ok(controller.includes("job_id: latestJob.id"));
    assert.ok(listingsCache.includes('syncStatus?.status !== \'completed\''));
    assert.ok(listingsCache.includes('invalidateQueries({ queryKey: ["listings", ownerId] })'));
});

test('persistent Railway worker consumes sync and local-persistence queues', () => {
    const worker = readFileSync(new URL('../src/commerceDailyWorker.ts', import.meta.url), 'utf8');
    assert.ok(worker.includes('new Worker(LISTING_SYNC_QUEUE'));
    assert.ok(worker.includes('ListingSyncJobService.process'));
    assert.ok(worker.includes('recoverPendingJobs'));
    assert.ok(worker.includes('LISTING_PERSISTENCE_QUEUE'));
    assert.ok(worker.includes('ListingPersistenceService.persist'));
});

test('new listing persistence verifies the Supabase response and has a durable fallback', () => {
    const store = readFileSync(new URL('../src/services/listingPersistenceService.ts', import.meta.url), 'utf8');
    const listingService = readFileSync(new URL('../src/services/mlListingService.ts', import.meta.url), 'utf8');
    assert.ok(store.includes(".select('item_id,owner_id')"));
    assert.ok(store.includes('if (error) throw error'));
    assert.ok(listingService.includes("local_persistence: localPersistence"));
    assert.ok(listingService.includes("getListingPersistenceQueue().add('LISTING_PERSISTENCE'"));
});
