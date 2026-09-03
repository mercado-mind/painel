import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
test('promotion transfer uses an isolated durable queue handled by the background worker', () => {
    const queue = readFileSync(resolve(process.cwd(), 'src/queues/promotionTransferQueue.ts'), 'utf8');
    assert.match(queue, /PROMOTION_TRANSFER_QUEUE = 'promotion-transfer-v1-queue'/);
    const worker = readFileSync(resolve(process.cwd(), 'src/worker.ts'), 'utf8');
    assert.match(worker, /new Worker\(PROMOTION_TRANSFER_QUEUE/);
    assert.match(worker, /workerType === "background" \|\| workerType === "all"/);
});

test('promotion jobs are internal, RLS-protected and service-role only', () => {
    const migration = readFileSync(resolve(process.cwd(), '../supabase/migrations/20260903215055_create_ml_promotion_transfer_jobs.sql'), 'utf8');
    assert.match(migration, /enable row level security/i);
    assert.match(migration, /revoke all .* anon, authenticated/i);
    assert.match(migration, /grant all .* service_role/i);
});
