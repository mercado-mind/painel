import test from 'node:test';
import assert from 'node:assert/strict';
import { itemSalesDatesToCollect } from '../src/utils/itemSalesDaily';

test('dia comum grava só ontem', () => {
    assert.deepEqual(itemSalesDatesToCollect(new Date('2026-10-28T08:00:00Z')), ['2026-10-27']);
});

test('segunda regrava a semana que fechou (seg a dom)', () => {
    assert.deepEqual(itemSalesDatesToCollect(new Date('2026-10-26T08:00:00Z')), [
        '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25',
    ]);
});

test('carga inicial pega os N dias até ontem', () => {
    const dates = itemSalesDatesToCollect(new Date('2026-10-28T08:00:00Z'), 14);
    assert.equal(dates.length, 14);
    assert.equal(dates[0], '2026-10-14');
    assert.equal(dates.at(-1), '2026-10-27');
});
