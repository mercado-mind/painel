import assert from 'node:assert/strict';
import test from 'node:test';
import { hasPriceDivergence, isLosingCompetition } from '../src/services/mlAuditDiagnosticRules';
import { fetchAllAuditRows } from '../src/services/auditPagination';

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

test('audit database pagination does not truncate clients above one thousand listings', async () => {
    const source = Array.from({ length: 2166 }, (_, index) => ({ item_id: `MLB${index + 1}` }));
    const ranges: Array<[number, number]> = [];
    const rows = await fetchAllAuditRows(async (from, to) => {
        ranges.push([from, to]);
        return { data: source.slice(from, to + 1), error: null };
    });

    assert.equal(rows.length, 2166);
    assert.equal(new Set(rows.map(row => row.item_id)).size, 2166);
    assert.deepEqual(ranges, [[0, 499], [500, 999], [1000, 1499], [1500, 1999], [2000, 2499]]);
});
