import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { effectiveGatewayRank, shouldYieldPromotedTurn } from '../src/ml/gateway/gatewayPolicy';
import { mlGatewayBuckets } from '../src/ml/gateway/gatewayContract';

test('Gateway V1 exposes only its supported buckets', () => {
    assert.deepEqual(mlGatewayBuckets, ['global', 'billing']);
});

test('P1 is never changed by aging', () => {
    assert.equal(effectiveGatewayRank(0, 60_000, 4_000), 0);
});

test('background P2 competes with interactive P2 after one aging interval', () => {
    assert.equal(effectiveGatewayRank(2, 3_999, 4_000), 2);
    assert.equal(effectiveGatewayRank(2, 4_000, 4_000), 1);
});

test('lower lanes are promoted progressively without overtaking P1', () => {
    assert.equal(effectiveGatewayRank(4, 4_000, 4_000), 3);
    assert.equal(effectiveGatewayRank(4, 8_000, 4_000), 2);
    assert.equal(effectiveGatewayRank(4, 12_000, 4_000), 1);
    assert.equal(effectiveGatewayRank(4, 60_000, 4_000), 1);
});

test('invalid aging configuration keeps the original rank', () => {
    assert.equal(effectiveGatewayRank(3, 10_000, 0), 3);
});

test('a second promoted request yields when a native peer is pending', () => {
    assert.equal(shouldYieldPromotedTurn(true, true, true), true);
    assert.equal(shouldYieldPromotedTurn(true, false, true), false);
});

test('promotion keeps flowing when no native peer is waiting', () => {
    assert.equal(shouldYieldPromotedTurn(true, true, false), false);
    assert.equal(shouldYieldPromotedTurn(false, true, true), false);
});

test('durable background operations wait for capacity instead of failing with the API timeout', () => {
    const gateway = readFileSync(new URL('../src/ml/gateway/mlGateway.ts', import.meta.url), 'utf8');
    assert.match(gateway, /execution_class.*BACKGROUND/s);
    assert.match(gateway, /ML_GLOBAL_DURABLE_MAX_WAIT_MS, 120_000/);
    assert.match(gateway, /ML_GLOBAL_INTERACTIVE_MAX_WAIT_MS, 60_000/);
});
