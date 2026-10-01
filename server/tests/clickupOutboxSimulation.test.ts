import assert from 'node:assert/strict';
import test from 'node:test';
import { ClickUpCommandOutboxService, ClickUpOutboxCommand } from '../src/services/clickupCommandOutboxService';
import { ClickUpOutboxSimulationService } from '../src/services/clickupOutboxSimulationService';

function command(overrides: Partial<ClickUpOutboxCommand> = {}): ClickUpOutboxCommand {
    return { id: 'command-1', idempotency_key: 'key', owner_id: 'owner', item_id: 'MLB1',
        command_type: 'PREVIEW_AUDIT_TASK', payload: { previewOnly: true, clickupDeliveryEnabled: false },
        status: 'processing', attempts: 0, next_attempt_at: new Date().toISOString(), ...overrides };
}

test('simulation accepts safe preview commands without a ClickUp dependency', async () => {
    const originals = { claim: ClickUpCommandOutboxService.claimPreviewDue,
        simulated: ClickUpCommandOutboxService.markPreviewSimulated,
        retry: ClickUpCommandOutboxService.markRetry };
    const simulated: string[] = [];
    try {
        ClickUpCommandOutboxService.claimPreviewDue = async () => [command()];
        ClickUpCommandOutboxService.markPreviewSimulated = async (item) => { simulated.push(item.id); };
        ClickUpCommandOutboxService.markRetry = async () => { throw new Error('must not retry'); };
        assert.deepEqual(await ClickUpOutboxSimulationService.processBatch(),
            { claimed: 1, simulated: 1, failed: 0 });
        assert.deepEqual(simulated, ['command-1']);
    } finally {
        ClickUpCommandOutboxService.claimPreviewDue = originals.claim;
        ClickUpCommandOutboxService.markPreviewSimulated = originals.simulated;
        ClickUpCommandOutboxService.markRetry = originals.retry;
    }
});

test('simulation rejects a preview whose safety payload was altered', async () => {
    const originals = { claim: ClickUpCommandOutboxService.claimPreviewDue,
        simulated: ClickUpCommandOutboxService.markPreviewSimulated,
        retry: ClickUpCommandOutboxService.markRetry };
    let dead = false;
    try {
        ClickUpCommandOutboxService.claimPreviewDue = async () => [command({
            payload: { previewOnly: true, clickupDeliveryEnabled: true },
        })];
        ClickUpCommandOutboxService.markPreviewSimulated = async () => { throw new Error('must not simulate'); };
        ClickUpCommandOutboxService.markRetry = async (_id, _attempts, _message, _retryAt, isDead) => {
            dead = Boolean(isDead);
        };
        assert.deepEqual(await ClickUpOutboxSimulationService.processBatch(),
            { claimed: 1, simulated: 0, failed: 1 });
        assert.equal(dead, true);
    } finally {
        ClickUpCommandOutboxService.claimPreviewDue = originals.claim;
        ClickUpCommandOutboxService.markPreviewSimulated = originals.simulated;
        ClickUpCommandOutboxService.markRetry = originals.retry;
    }
});
