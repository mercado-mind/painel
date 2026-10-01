import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildClickUpCommandKey } from '../src/services/clickupCommandOutboxService';
import { getDevelopmentPilotDeliveryOwner, isDevelopmentAuditOutboxWriteEnabled, isDevelopmentOutboxSimulationEnabled,
    isScalableAuditEnabled } from '../src/services/mlAuditFeature';

const serverRoot = path.resolve(__dirname, '..');
const readSource = (relativePath: string) =>
    fs.readFileSync(path.join(serverRoot, relativePath), 'utf8');

test('dispatcher selects only robot-enabled accounts and creates one audit job per owner/day', () => {
    const source = readSource('src/services/mlRobotService.ts');

    assert.match(source, /\.eq\('is_robot_active', true\)/);
    assert.match(source, /jobId:\s*`audit-\$\{account\.owner_id\}-\$\{today\}`/);
    assert.match(source, /EXCLUDED_ROLES\s*=\s*\['admin', 'funcionario'\]/);
});

test('current performance discovery is active non-catalog inventory batched by fifty', () => {
    const source = readSource('src/services/mlRobotService.ts');

    assert.match(source, /\.eq\('status', 'active'\)/);
    assert.match(source, /\.eq\('catalog_listing', false\)/);
    assert.match(source, /const batchSize = 50/);
});

test('robot keeps ClickUp task deduplication but no longer reads or writes panel alerts', () => {
    const source = readSource('src/services/mlRobotService.ts');

    assert.match(source, /\.from\('ml_robot_tasks'\)/);
    assert.doesNotMatch(source, /\.from\('ml_robot_alerts'\)/);
});

test('client overview no longer fetches or renders robot alert cards', () => {
    const source = fs.readFileSync(
        path.resolve(serverRoot, '..', 'src/pages/ClienteOverview.tsx'),
        'utf8',
    );

    assert.doesNotMatch(source, /useRobotAlertsCache/);
    assert.doesNotMatch(source, /Alertas do Robô/);
    assert.match(source, /Estoque Baixo/);
    assert.match(source, /Qualidade Pendente/);
});

test('scalable audit stays disabled unless explicitly enabled', () => {
    assert.equal(isScalableAuditEnabled({}), false);
    assert.equal(isScalableAuditEnabled({ ML_SCALABLE_AUDIT_ENABLED: 'false' }), false);
    assert.equal(isScalableAuditEnabled({ ML_SCALABLE_AUDIT_ENABLED: ' TRUE ' }), true);
});

test('ClickUp outbox idempotency key is stable and issue-version aware', () => {
    const input = {
        ownerId: 'owner-1',
        itemId: 'MLB123',
        commandType: 'ensure_task',
        issueType: 'quality',
        issueVersion: 'v1',
    };
    const first = buildClickUpCommandKey(input);

    assert.equal(first, buildClickUpCommandKey(input));
    assert.notEqual(first, buildClickUpCommandKey({ ...input, issueVersion: 'v2' }));
    assert.match(first, /^[a-f0-9]{64}$/);
});

test('audit outbox writes require both the explicit flag and the development project', () => {
    const development = 'https://xixiqxoxrhgmwarczrfb.supabase.co';
    const production = 'https://dhgvskszxuhtbjldbkel.supabase.co';
    assert.equal(isDevelopmentAuditOutboxWriteEnabled({
        ML_AUDIT_OUTBOX_WRITE_ENABLED: 'true', SUPABASE_URL: development,
    } as NodeJS.ProcessEnv), true);
    assert.equal(isDevelopmentAuditOutboxWriteEnabled({
        ML_AUDIT_OUTBOX_WRITE_ENABLED: 'false', SUPABASE_URL: development,
    } as NodeJS.ProcessEnv), false);
    assert.equal(isDevelopmentAuditOutboxWriteEnabled({
        ML_AUDIT_OUTBOX_WRITE_ENABLED: 'true', SUPABASE_URL: production,
    } as NodeJS.ProcessEnv), false);
});

test('outbox simulation cannot be enabled against production', () => {
    assert.equal(isDevelopmentOutboxSimulationEnabled({ ML_CLICKUP_OUTBOX_SIMULATION_ENABLED: 'true',
        SUPABASE_URL: 'https://xixiqxoxrhgmwarczrfb.supabase.co' } as NodeJS.ProcessEnv), true);
    assert.equal(isDevelopmentOutboxSimulationEnabled({ ML_CLICKUP_OUTBOX_SIMULATION_ENABLED: 'true',
        SUPABASE_URL: 'https://dhgvskszxuhtbjldbkel.supabase.co' } as NodeJS.ProcessEnv), false);
});

test('real ClickUp delivery requires flag, DEV and an explicit UUID pilot', () => {
    const base = { ML_CLICKUP_OUTBOX_PILOT_DELIVERY_ENABLED: 'true',
        ML_CLICKUP_OUTBOX_PILOT_OWNER_ID: 'ec34070c-045d-4de8-b71d-d8b14b5607dd' };
    assert.equal(getDevelopmentPilotDeliveryOwner({ ...base,
        SUPABASE_URL: 'https://xixiqxoxrhgmwarczrfb.supabase.co' } as NodeJS.ProcessEnv), base.ML_CLICKUP_OUTBOX_PILOT_OWNER_ID);
    assert.equal(getDevelopmentPilotDeliveryOwner({ ...base,
        SUPABASE_URL: 'https://dhgvskszxuhtbjldbkel.supabase.co' } as NodeJS.ProcessEnv), null);
    assert.equal(getDevelopmentPilotDeliveryOwner({ ...base,
        ML_CLICKUP_OUTBOX_PILOT_OWNER_ID: '', SUPABASE_URL: 'https://xixiqxoxrhgmwarczrfb.supabase.co' } as NodeJS.ProcessEnv), null);
});

test('pilot claim and worker are structurally limited to one real command and owner', () => {
    const migration = readSource('../supabase/migrations/20260917141531_add_pilot_clickup_outbox_claim.sql');
    const worker = readSource('src/clickupOutboxPilotWorker.ts');
    assert.match(migration, /command\.command_type = 'UPSERT_AUDIT_TASK'/);
    assert.match(migration, /command\.owner_id = p_owner_id/);
    assert.match(migration, /limit 1/);
    assert.match(worker, /getDevelopmentPilotDeliveryOwner/);
});

test('database claims use short non-blocking SKIP LOCKED transactions', () => {
    const migration = fs.readFileSync(
        path.resolve(serverRoot, '..', 'supabase/migrations/20260916001332_enable_multiple_ml_audit_runs.sql'),
        'utf8',
    );

    assert.match(migration, /for update skip locked/gi);
    assert.match(migration, /security invoker/gi);
    assert.match(migration, /revoke all on function public\.claim_ml_audit_round/);
    assert.match(migration, /revoke all on function public\.claim_clickup_outbox_commands/);
});

test('legacy daily-run queries stay isolated from new audit run types', () => {
    const source = readSource('src/services/robotRunService.ts');
    const filters = source.match(/\.eq\("run_type", "legacy_daily"\)/g) || [];

    assert.equal(filters.length, 5);
});
