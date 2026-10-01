import assert from 'node:assert/strict';
import test from 'node:test';
import {
    discoverListingIdsForStatus,
    type ListingSearchParams
} from '../src/services/listingIdDiscovery';

test('mantém offset para status com até 1.000 anúncios', async () => {
    const calls: ListingSearchParams[] = [];
    const allIds = Array.from({ length: 298 }, (_, index) => `MLB${index + 1}`);

    const result = await discoverListingIdsForStatus({
        status: 'paused',
        fetchPage: async (params) => {
            calls.push(params);
            const offset = Number(params.offset || 0);
            return {
                paging: { total: allIds.length },
                results: allIds.slice(offset, offset + 100)
            };
        }
    });

    assert.equal(result.mode, 'offset');
    assert.equal(result.ids.length, 298);
    assert.deepEqual(calls.map(call => call.offset), [0, 100, 200]);
    assert.equal(calls.some(call => 'search_type' in call || 'scroll_id' in call), false);
});

test('usa scan sem offset e descobre os 1.863 anúncios', async () => {
    const calls: ListingSearchParams[] = [];
    const allIds = Array.from({ length: 1863 }, (_, index) => `MLB${index + 1}`);
    let scanIndex = 0;

    const result = await discoverListingIdsForStatus({
        status: 'active',
        fetchPage: async (params) => {
            calls.push(params);

            if (params.search_type !== 'scan') {
                return { paging: { total: allIds.length }, results: allIds.slice(0, 100) };
            }

            const results = allIds.slice(scanIndex, scanIndex + 100);
            scanIndex += results.length;
            return {
                paging: { total: allIds.length },
                results,
                scroll_id: results.length > 0 ? 'controlled-scroll-id' : null
            };
        }
    });

    const scanCalls = calls.filter(call => call.search_type === 'scan');
    assert.equal(result.mode, 'scan');
    assert.equal(result.ids.length, 1863);
    assert.equal(new Set(result.ids).size, 1863);
    assert.equal(scanCalls.length, 20);
    assert.equal(scanCalls.some(call => 'offset' in call), false);
    assert.equal('scroll_id' in scanCalls[0], false);
    assert.equal(scanCalls.slice(1).every(call => call.scroll_id === 'controlled-scroll-id'), true);
});

test('rejeita scan truncado para preservar o banco local', async () => {
    let firstCall = true;

    await assert.rejects(
        discoverListingIdsForStatus({
            status: 'active',
            fetchPage: async () => {
                if (firstCall) {
                    firstCall = false;
                    return { paging: { total: 1863 }, results: Array.from({ length: 100 }, (_, i) => `probe-${i}`) };
                }
                return { paging: { total: 1863 }, results: null, scroll_id: null };
            }
        }),
        /terminou incompleto/
    );
});

test('preserva filtros adicionais em todas as páginas da descoberta', async () => {
    const calls: ListingSearchParams[] = [];
    const allIds = Array.from({ length: 150 }, (_, index) => `MLB${index + 1}`);

    const result = await discoverListingIdsForStatus({
        status: 'active',
        params: { tags: 'catalog_listing_eligible' },
        fetchPage: async params => {
            calls.push(params);
            const offset = Number(params.offset || 0);
            return { paging: { total: allIds.length }, results: allIds.slice(offset, offset + 100) };
        },
    });

    assert.equal(result.ids.length, 150);
    assert.deepEqual(calls.map(call => call.tags), [
        'catalog_listing_eligible', 'catalog_listing_eligible',
    ]);
});
