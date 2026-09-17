import assert from 'node:assert/strict';
import test from 'node:test';
import { selectCanonicalOpenTask } from '../src/services/clickupTaskSelection';

function task(id: string, created: string, status = 'demanda stand by', statusType = 'open') {
    return {
        id,
        name: 'MLB: MLB5023705370',
        date_created: created,
        status: { status, type: statusType },
    } as any;
}

test('selects the oldest open ClickUp task as the canonical duplicate', () => {
    const selected = selectCanonicalOpenTask([
        task('newer', '200'),
        task('closed-old', '50', 'concluido', 'closed'),
        task('oldest', '100'),
    ]);
    assert.equal(selected?.id, 'oldest');
});

test('uses the task ID as a stable tie-breaker', () => {
    const selected = selectCanonicalOpenTask([task('task-b', '100'), task('task-a', '100')]);
    assert.equal(selected?.id, 'task-a');
});

test('returns undefined when every duplicate is closed', () => {
    const selected = selectCanonicalOpenTask([task('closed', '100', 'concluido', 'closed')]);
    assert.equal(selected, undefined);
});
