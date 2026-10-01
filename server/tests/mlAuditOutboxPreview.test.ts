import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAuditOutboxPreview, summarizePreview } from '../src/services/mlAuditOutboxPreview';

test('outbox preview mirrors legacy issue groups and deduplicates each item/type', () => {
    const commands = buildAuditOutboxPreview({
        ownerId: 'owner-1', issueVersion: 'shadow-v1:2026-09-16',
        account: {
            catalogEligibility: ['MLB0'], moderations: ['MLB1', 'MLB1'], competition: ['MLB2'],
            fullLowHealth: ['MLB3'],
        },
        performance: {
            quality: [{ itemId: 'MLB5', keys: ['UP_PRICE', 'UP_PRICE', 'UP_GTIN'] }],
            experience: ['MLB6', 'MLB6'],
        },
    });

    assert.equal(commands.length, 6);
    assert.ok(commands.every((command) => command.commandType === 'PREVIEW_AUDIT_TASK'));
    assert.deepEqual(summarizePreview(commands), {
        CATALOG_ELIGIBILITY: 1,
        COMPETITION: 1,
        FULL_INVENTORY_LOW_HEALTH: 1,
        MODERATION: 1,
        QUALITY_UP_GTIN: 1,
        QUALITY_UP_PRICE: 1,
    });
    assert.equal(new Set(commands.map((command) => command.idempotencyKey)).size, commands.length);
});

test('preview keys are stable for a run version and change with the issue version', () => {
    const input = {
        ownerId: 'owner-1',
        account: { catalogEligibility: [], moderations: ['MLB1'], competition: [],
            fullLowHealth: [] },
        performance: { quality: [], experience: [] },
    };
    const first = buildAuditOutboxPreview({ ...input, issueVersion: 'v1' })[0].idempotencyKey;
    const repeated = buildAuditOutboxPreview({ ...input, issueVersion: 'v1' })[0].idempotencyKey;
    const next = buildAuditOutboxPreview({ ...input, issueVersion: 'v2' })[0].idempotencyKey;
    assert.equal(first, repeated);
    assert.notEqual(first, next);
});
