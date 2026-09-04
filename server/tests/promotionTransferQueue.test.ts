import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
test('promotion transfer uses an isolated durable queue handled by the background worker', () => {
    const queue = readFileSync(resolve(process.cwd(), 'src/queues/promotionTransferQueue.ts'), 'utf8');
    assert.match(queue, /PROMOTION_TRANSFER_QUEUE = scopedQueueName\('promotion-transfer-v1-queue'\)/);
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

test('eligibility analysis uses paginated campaign snapshots instead of one request per item', () => {
    const service = readFileSync(resolve(process.cwd(), 'src/services/mlPromotionService.ts'), 'utf8');
    const analysis = service.split('static async analyzePromotionTransfer', 2)[1] || '';

    assert.match(analysis, /Promise\.all/);
    assert.match(analysis, /targetItemsById\.get/);
    assert.doesNotMatch(analysis, /findPromotionItem\(/);
    assert.match(service, /progressBatchSize = 20/);

    const estimator = readFileSync(resolve(process.cwd(), 'src/ml/operations/estimators/promotions.ts'), 'utf8');
    const analysisEstimate = estimator.split("if (input.phase === 'analysis')", 2)[1]?.split('return createEstimate', 2)[1] || '';
    assert.doesNotMatch(analysisEstimate.split('}', 2)[0] || '', /items\?item_id/);
});

test('transfer review defaults to the promotional price from the source campaign', () => {
    const page = readFileSync(resolve(process.cwd(), '../src/pages/PromotionsCenter.tsx'), 'utf8');

    assert.match(page, /source_promotional_price \|\| item\.price \|\| item\.new_price/);
    assert.match(page, /Preço na origem/);
    assert.match(page, /Desconto atual/);
});

test('transfer does not block a price outside the advertised destination range', () => {
    const service = readFileSync(resolve(process.cwd(), 'src/services/mlPromotionService.ts'), 'utf8');
    const transfer = service.split('static async transferPromotionItems', 2)[1]?.split('static async analyzePromotionTransfer', 2)[0] || '';

    assert.doesNotMatch(transfer, /priceToKeep\s*[<>]\s*(minimum|maximum)/);
    assert.match(transfer, /outcome: 'accepted_pending_confirmation'/);
    assert.match(transfer, /reconciliationDelaysMs/);
    assert.match(transfer, /isConfirmedPromotionStatus/);
});

test('promotion transfer is detached from the modal after it enters the queue', () => {
    const page = readFileSync(resolve(process.cwd(), '../src/pages/PromotionsCenter.tsx'), 'utf8');
    const transferHandler = page.split('const handleTransfer = async', 2)[1]?.split('const sourcePromo = useMemo', 2)[0] || '';

    assert.doesNotMatch(transferHandler, /waitForTransferJob/);
    assert.match(transferHandler, /Transferência iniciada em segundo plano/);
    assert.match(page, /accepted_pending_confirmation/);
});

test('transfer history groups jobs by start date and expands each start time', () => {
    const page = readFileSync(resolve(process.cwd(), '../src/pages/PromotionsCenter.tsx'), 'utf8');

    assert.match(page, /transferHistoryByDate/);
    assert.match(page, /job\.started_at \|\| job\.created_at/);
    assert.match(page, /toLocaleDateString\('pt-BR'\)/);
    assert.match(page, /toLocaleTimeString\('pt-BR'/);
    assert.match(page, /<details key=\{job\.id\}/);
    assert.match(page, /group-open:rotate-90/);
});
