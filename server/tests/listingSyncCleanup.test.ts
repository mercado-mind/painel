import assert from 'node:assert/strict';
import test from 'node:test';
import { findOrphanListingIds } from '../src/services/listingSyncCleanup';

test('does not delete valid items regardless of synchronization duration', () => {
    const persisted = ['MLB-ACTIVE-1', 'MLB-ACTIVE-2', 'MLB-PAUSED-1'];
    const discovered = new Set(persisted);

    assert.deepEqual(findOrphanListingIds(persisted, discovered), []);
});

test('returns only IDs that no longer exist in the complete ML discovery', () => {
    const persisted = ['MLB-ACTIVE-1', 'MLB-PAUSED-1', 'MLB-REMOVED'];
    const discovered = new Set(['MLB-ACTIVE-1', 'MLB-PAUSED-1', 'MLB-NEW']);

    assert.deepEqual(findOrphanListingIds(persisted, discovered), ['MLB-REMOVED']);
});

test('supports accounts larger than the Supabase default page size', () => {
    const persisted = Array.from({ length: 1500 }, (_, index) => `MLB-${index}`);
    const discovered = new Set(persisted);

    assert.deepEqual(findOrphanListingIds(persisted, discovered), []);
});
