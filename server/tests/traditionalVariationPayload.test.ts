import assert from 'node:assert/strict';
import test from 'node:test';
import {
    findVariationCombinationProblems,
    normalizeTraditionalVariationPayload
} from '../src/services/traditionalVariationPayload';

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

test('cause 146: item, combinações e atributos da variação ficam disjuntos', () => {
    // Caso real de 20/10/2026 (MLB12443): atributos com tag variation_attribute
    // preenchidos no formulário geral saíam no item E em cada variação (herança),
    // e o ML recusava com "Same attributes are used in more than of ...".
    const payload = {
        title: 'Dinossauro monta e desmonta',
        category_id: 'MLB12443',
        attributes: [
            { id: 'BRAND', value_name: 'Pretty Little Baby' },
            { id: 'HEIGHT', value_name: '15 cm' },
            { id: 'LINE', value_name: 'Dinossauro' },
            { id: 'PIECES_NUMBER', value_id: '-1', value_name: null }
        ],
        variations: [
            {
                attribute_combinations: [
                    { id: 'PIECES_NUMBER', value_name: '1' },
                    { id: 'CHARACTER_VERSION', value_name: 'Dinossauro' }
                ],
                attributes: [
                    { id: 'SELLER_SKU', value_name: 'DINO-1' },
                    { id: 'HEIGHT', value_name: '15 cm' },
                    { id: 'CHARACTER_VERSION', value_name: 'Dinossauro' }
                ]
            },
            {
                attribute_combinations: [
                    { id: 'PIECES_NUMBER', value_name: '2' },
                    { id: 'CHARACTER_VERSION', value_name: 'Dinossauro' }
                ],
                attributes: [{ id: 'SELLER_SKU', value_name: 'DINO-2' }]
            }
        ]
    };

    const normalized = normalizeTraditionalVariationPayload(payload);
    const itemIds = normalized.attributes.map((attribute: any) => attribute.id);
    assert.deepEqual(itemIds, ['BRAND', 'LINE']);

    for (const variation of normalized.variations) {
        const comboIds = variation.attribute_combinations.map((attribute: any) => attribute.id);
        const ownIds = variation.attributes.map((attribute: any) => attribute.id);
        const all = [...itemIds, ...comboIds, ...ownIds];
        assert.equal(new Set(all).size, all.length, `ids repetidos entre as listas: ${all.join(', ')}`);
        assert.ok(ownIds.includes('HEIGHT'), 'a variação que não trouxe HEIGHT herda o valor do item');
    }
    assert.deepEqual(findVariationCombinationProblems(normalized), []);
});

test('recusa combinação "Não se aplica" e combinação repetida antes de chamar o ML', () => {
    const payload = {
        variations: [
            { attribute_combinations: [{ id: 'PIECES_NUMBER', value_id: '-1', value_name: null }, { id: 'CHARACTER_VERSION', value_name: 'Dinossauro' }] },
            { attribute_combinations: [{ id: 'PIECES_NUMBER', value_name: '1' }, { id: 'CHARACTER_VERSION', value_name: 'Dinossauro' }] },
            { attribute_combinations: [{ id: 'PIECES_NUMBER', value_name: '1' }, { id: 'CHARACTER_VERSION', value_name: 'Dinossauro' }] }
        ]
    };
    const problems = findVariationCombinationProblems(payload);
    assert.equal(problems.length, 2);
    assert.match(problems[0], /PIECES_NUMBER/);
    assert.match(problems[1], /Variações 2 e 3/);
});

test('anúncio com variações que já funcionava sai idêntico (sem atributos repetidos)', () => {
    const payload = {
        title: 'Camiseta básica',
        category_id: 'MLB31447',
        attributes: [
            { id: 'BRAND', value_name: 'Marca' },
            { id: 'MODEL', value_name: 'Básica' },
            { id: 'SALE_FORMAT', value_name: 'Unidade' }
        ],
        variations: [
            {
                price: 49.9,
                available_quantity: 10,
                attribute_combinations: [{ id: 'COLOR', value_id: '52049', value_name: 'Preto' }, { id: 'SIZE', value_name: 'M' }],
                attributes: [{ id: 'SELLER_SKU', value_name: 'CAM-PRE-M' }, { id: 'GTIN', value_name: '7890000000011' }],
                picture_ids: ['1']
            },
            {
                price: 49.9,
                available_quantity: 5,
                attribute_combinations: [{ id: 'COLOR', value_id: '52049', value_name: 'Preto' }, { id: 'SIZE', value_name: 'G' }],
                attributes: [{ id: 'SELLER_SKU', value_name: 'CAM-PRE-G' }],
                picture_ids: ['1']
            }
        ]
    };
    assert.deepEqual(normalizeTraditionalVariationPayload(payload), payload);
    assert.deepEqual(findVariationCombinationProblems(payload), []);
});

test('cópia da escala: SKU novo no item e nas variações fica só nas variações', () => {
    // Caso real de 21/10/2026: o anúncio MLB5439629983 subiu, mas as 2 cópias da
    // escala falharam com cause 146, porque o SKU da cópia foi gravado no item e em
    // cada variação (clonePayloadForScaling).
    const scaledCopy = {
        title: 'Dinossauro monta e desmonta',
        attributes: [
            { id: 'BRAND', value_name: 'Pretty Little Baby' },
            { id: 'SELLER_SKU', value_name: 'DINO-COPIA-1' }
        ],
        variations: [1, 2].map(n => ({
            seller_custom_field: 'DINO-COPIA-1',
            attribute_combinations: [{ id: 'PIECES_NUMBER', value_name: String(n) }],
            attributes: [
                { id: 'HEIGHT', value_name: '15 cm' },
                { id: 'GTIN', value_name: `789000000000${n}` },
                { id: 'SELLER_SKU', value_name: 'DINO-COPIA-1' }
            ]
        }))
    };

    const normalized = normalizeTraditionalVariationPayload(scaledCopy);
    assert.deepEqual(normalized.attributes.map((attribute: any) => attribute.id), ['BRAND']);
    for (const variation of normalized.variations) {
        assert.deepEqual(variation.attributes.map((attribute: any) => attribute.id), ['HEIGHT', 'GTIN', 'SELLER_SKU']);
        assert.equal(variation.seller_custom_field, 'DINO-COPIA-1');
    }
});

test('não altera payload simples sem variações', () => {
    const payload = { title: 'Produto simples', attributes: [{ id: 'BRAND', value_name: 'Marca' }] };
    assert.equal(normalizeTraditionalVariationPayload(payload), payload);
});
