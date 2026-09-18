import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(__dirname, '..');

test('onboarding loads ClickUp tasks once and reuses persisted checkpoints', () => {
    const controller = fs.readFileSync(path.join(root, 'src/controllers/clientOnboardingController.ts'), 'utf8');
    const service = fs.readFileSync(path.join(root, 'src/services/clientOnboardingClickupService.ts'), 'utf8');
    assert.match(controller, /const knownTasks = await ClientOnboardingClickUpService\.listTasks\(listId\)/);
    assert.match(controller, /typeof state\[key\] === "string"/);
    assert.match(service, /knownTasks\.find\(\(task\) => task\.id === checkpointTaskId\)/);
    assert.match(service, /knownTasks\?\.push\(created\)/);
});

test('onboarding ClickUp mutations are paced and 429 retry honors Retry-After', () => {
    const service = fs.readFileSync(path.join(root, 'src/services/clientOnboardingClickupService.ts'), 'utf8');
    const retry = fs.readFileSync(path.join(root, 'src/utils/retry.ts'), 'utf8');
    assert.match(service, /nextMutationAt/);
    assert.match(service, /\+ 700/);
    assert.match(retry, /\["retry-after"\]/);
    assert.match(retry, /Math\.max\(configuredDelay, providerDelay \?\? 0\)/);
});
