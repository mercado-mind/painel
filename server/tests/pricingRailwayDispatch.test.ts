import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('recalculo total depende somente da fila consumida pelo Railway', () => {
    const controller = readFileSync(new URL('../src/controllers/mlPriceController.ts', import.meta.url), 'utf8');
    assert.ok(controller.includes('getPricingQueue()'));
    assert.ok(controller.includes('Recalculo total enfileirado para o worker Railway'));
    assert.ok(!controller.includes('api.github.com/repos'));
    assert.ok(!controller.includes("event_type: 'recalculate_prices'"));
});
