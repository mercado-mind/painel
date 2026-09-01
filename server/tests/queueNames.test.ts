import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveQueueNamespace } from '../src/queues/queueNames';

test('derives an isolated namespace from the Supabase project ref', () => {
    assert.equal(resolveQueueNamespace({
        SUPABASE_URL: 'https://dhgvskszxuhtbjldbkel.supabase.co',
    }), 'dhgvskszxuhtbjldbkel');

    assert.equal(resolveQueueNamespace({
        SUPABASE_URL: 'https://xixiqxoxrhgmwarczrfb.supabase.co',
    }), 'xixiqxoxrhgmwarczrfb');
});

test('explicit namespace overrides the database-derived namespace', () => {
    assert.equal(resolveQueueNamespace({
        QUEUE_NAMESPACE: 'Production Main',
        SUPABASE_URL: 'https://dev-project.supabase.co',
    }), 'production-main');
});

test('uses a safe fallback when no project URL is configured', () => {
    assert.equal(resolveQueueNamespace({ NODE_ENV: 'test' }), 'test');
    assert.equal(resolveQueueNamespace({}), 'local');
});
