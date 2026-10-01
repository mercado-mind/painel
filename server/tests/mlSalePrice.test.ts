import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchMarketplaceSalePrice } from '../src/services/mlSalePrice';

test('uses the current marketplace offer instead of the base or quantity price', async () => {
    const result = await fetchMarketplaceSalePrice('MLB4901916897', 'test-token', async (url, config) => {
        assert.equal(url, '/items/MLB4901916897/sale_price?context=channel_marketplace');
        assert.equal(config.headers.Authorization, 'Bearer test-token');
        return { data: { amount: 38.90, regular_amount: 60, currency_id: 'BRL' } };
    });
    assert.deepEqual(result, { item_id: 'MLB4901916897', price: 38.90, original_price: 60 });
});

test('clears the original price when there is no active discount', async () => {
    for (const regular_amount of [null, undefined, 60, 50]) {
        const result = await fetchMarketplaceSalePrice('MLB1', 'test', async () => ({ data: { amount: 60, regular_amount } }));
        assert.equal(result.price, 60);
        assert.equal(result.original_price, null);
    }
});

test('rejects invalid prices and propagates upstream errors', async () => {
    for (const amount of [null, undefined, 0, -1, '38.90', NaN, Infinity]) {
        await assert.rejects(fetchMarketplaceSalePrice('MLB1', 'test', async () => ({ data: { amount } })));
    }
    await assert.rejects(fetchMarketplaceSalePrice('MLB1', 'test', async () => { throw new Error('rate limited'); }), /rate limited/);
});
