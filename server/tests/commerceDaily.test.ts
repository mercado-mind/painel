import assert from 'node:assert/strict';
import test from 'node:test';
import { previousLocalDate, sameCommerceResult } from '../src/utils/commerceDaily';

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
