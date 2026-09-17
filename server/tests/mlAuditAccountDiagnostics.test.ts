import assert from 'node:assert/strict';
import test from 'node:test';
import { hasPriceDivergence, isLosingCompetition } from '../src/services/mlAuditDiagnosticRules';

test('competition only flags catalog items with both comparable prices and non-winning status', () => {
    assert.equal(isLosingCompetition({ status: 'losing', current_price: 100, price_to_win: 95 }), true);
    assert.equal(isLosingCompetition({ status: 'winning', current_price: 100, price_to_win: 95 }), false);
    assert.equal(isLosingCompetition({ status: 'losing', current_price: 100 }), false);
});

test('price divergence uses the lowest positive ML price and legacy R$ 3 tolerance', () => {
    assert.equal(hasPriceDivergence(100, [110, 102]), false);
    assert.equal(hasPriceDivergence(100, [110, 104]), true);
    assert.equal(hasPriceDivergence(100, [0, -2, 'invalid']), false);
    assert.equal(hasPriceDivergence(null, [10]), false);
});
