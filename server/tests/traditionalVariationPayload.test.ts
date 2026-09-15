import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeTraditionalVariationPayload } from '../src/services/traditionalVariationPayload';

test('mantém atributos do kit no item e remove suas cópias das variações', () => {
    const payload = {
        family_name: 'Produto de teste',
        category_id: 'MLB29319',
        attributes: [
            { id: 'BRAND', value_name: 'Marca' },
            { id: 'SALE_FORMAT', value_name: 'Kit' },
            { id: 'UNITS_PER_PACK', value_name: '3' }
        ],
        variations: [{
            attribute_combinations: [
                { id: 'COLOR', value_name: 'Azul' },
                { id: 'COLOR', value_name: 'Azul' }
            ],
            attributes: [
                { id: 'SELLER_SKU', value_name: 'SKU-AZUL' },
                { id: 'GTIN', value_name: '7890000000001' },
                { id: 'SALE_FORMAT', value_name: 'Kit' },
                { id: 'UNITS_PER_PACK', value_name: '3' },
                { id: 'PACKS_NUMBER', value_name: '1' },
                { id: 'SINGLES_NUMBER', value_name: '3' },
                null
            ]
        }]
    };

    const normalized = normalizeTraditionalVariationPayload(payload);
    assert.deepEqual(normalized.attributes.map((attribute: any) => attribute.id), [
        'BRAND', 'SALE_FORMAT', 'UNITS_PER_PACK', 'PACKS_NUMBER', 'SINGLES_NUMBER'
    ]);
    assert.deepEqual(
        normalized.variations[0].attributes.map((attribute: any) => attribute.id),
        ['SELLER_SKU', 'GTIN']
    );
    assert.deepEqual(
        normalized.variations[0].attribute_combinations.map((attribute: any) => attribute.id),
        ['COLOR']
    );
    assert.equal(payload.variations[0].attributes.length, 7, 'não deve modificar o payload original');
});

test('não altera payload simples sem variações', () => {
    const payload = { title: 'Produto simples', attributes: [{ id: 'BRAND', value_name: 'Marca' }] };
    assert.equal(normalizeTraditionalVariationPayload(payload), payload);
});
