import assert from 'node:assert/strict';
import test from 'node:test';
import { getVariationSaleAttributes } from '../../src/lib/mlSaleAttributes';

const categoryAttributes = [{
    id: 'SALE_FORMAT',
    values: [{ id: '1', name: 'Unidade' }, { id: '2', name: 'Kit' }]
}];

test('a variação Unidade substitui o Kit global e envia uma unidade', () => {
    const attributes = getVariationSaleAttributes(
        { SALE_FORMAT: ['Unidade'] },
        categoryAttributes,
        [{ id: 'SALE_FORMAT', value_id: '2', value_name: 'Kit' }, { id: 'UNITS_PER_PACK', value_name: '3' }]
    );

    assert.deepEqual(attributes, [
        { id: 'SALE_FORMAT', value_id: '1', value_name: 'Unidade' },
        { id: 'UNITS_PER_PACK', value_name: '1' }
    ]);
});

test('o número preenchido no cartão é enviado para um Kit', () => {
    const attributes = getVariationSaleAttributes(
        { SALE_FORMAT: ['Kit'], UNITS_PER_PACK: ['4'] },
        categoryAttributes,
        []
    );

    assert.deepEqual(attributes, [
        { id: 'SALE_FORMAT', value_id: '2', value_name: 'Kit' },
        { id: 'UNITS_PER_PACK', value_name: '4' }
    ]);
});
