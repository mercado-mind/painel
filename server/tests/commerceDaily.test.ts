import assert from 'node:assert/strict';
import test from 'node:test';
import { nextCommerceSchedule, previousLocalDate, rollingDates, sameCommerceResult } from '../src/utils/commerceDaily';
import { missingCommerceDates } from '../src/services/commerceBackfillPlanner';

test('first scheduler registration waits until the next 10:27 in São Paulo', () => {
    assert.equal(nextCommerceSchedule(new Date('2026-09-17T12:00:00Z')).toISOString(), '2026-09-17T13:27:00.000Z');
    assert.equal(nextCommerceSchedule(new Date('2026-09-17T14:00:00Z')).toISOString(), '2026-09-18T13:27:00.000Z');
});

const result = (revenue: number, visits: number, orders: number) => ({
    revenue, visits, orders, conversion_rate: visits ? orders / visits * 100 : 0,
    audit: { api_paging_total: orders, fetched_orders: orders, included_orders: orders, status_counts: {}, discarded_out_of_range: 0, excluded_admin_pack_cancellations: 0 },
});

test('daily commerce collector resolves yesterday in Sao Paulo', () => {
    assert.equal(previousLocalDate(new Date('2026-09-10T02:30:00Z')), '2026-09-08');
    assert.equal(previousLocalDate(new Date('2026-09-10T12:00:00Z')), '2026-09-09');
});

test('daily commerce validation requires revenue, visits and orders to match', () => {
    assert.equal(sameCommerceResult(result(100, 20, 2), result(100, 20, 2)), true);
    assert.equal(sameCommerceResult(result(100, 20, 2), result(99, 20, 2)), false);
    assert.equal(sameCommerceResult(result(100, 20, 2), result(100, 21, 2)), false);
    assert.equal(sameCommerceResult(result(100, 20, 2), result(100, 20, 3)), false);
});

test('advertising collector reconciles a rolling fourteen-day window ending on target date', () => {
    const dates = rollingDates('2026-09-09', 14);
    assert.equal(dates.length, 14);
    assert.equal(dates[0], '2026-08-27');
    assert.equal(dates.at(-1), '2026-09-09');
});

test('initial backfill plans only missing dates in the rolling thirty-day window', () => {
    const allDates = rollingDates('2026-09-29', 30);
    const existing = allDates.slice(-6);
    const missing = missingCommerceDates('2026-09-29', existing);
    assert.equal(missing.length, 24);
    assert.equal(missing[0], allDates[0]);
    assert.equal(missing.at(-1), allDates[23]);
    assert.deepEqual(missingCommerceDates('2026-09-29', allDates), []);
});
