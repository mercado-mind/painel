const ITEM_LEVEL_ONLY_ATTRIBUTE_IDS = new Set([
    'SALE_FORMAT',
    'UNITS_PER_PACK',
    'UNITS_PER_PACKAGE',
    'PACKS_NUMBER',
    'SINGLES_NUMBER'
]);

function deduplicateAttributes(attributes: any[]): any[] {
    const attributesById = new Map<string, any>();
    for (const attribute of attributes) {
        if (attribute?.id) attributesById.set(attribute.id, attribute);
    }
    return Array.from(attributesById.values());
}

/**
 * Mantém atributos comerciais comuns ao anúncio fora das variações no fluxo
 * tradicional do Mercado Livre.
 *
 * O ML exige que `attributes` (item), `variations[].attribute_combinations` e
 * `variations[].attributes` sejam disjuntos (cause 146, item.attributes.invalid:
 * "Same attributes are used in more than of item.attributes,
 * variation.attribute_combinations and variation.attributes"). Precedência:
 * 1. eixo da variação (attribute_combinations) sai do item e de variation.attributes;
 * 2. atributo próprio da variação (tag variation_attribute, SKU, GTIN...) sai do item;
 *    a variação que não o recebeu herda o valor que estava no item;
 * 3. atributos de kit (ITEM_LEVEL_ONLY) continuam só no item.
 */
export function normalizeTraditionalVariationPayload(payload: any): any {
    if (!Array.isArray(payload?.variations) || payload.variations.length === 0) {
        return payload;
    }

    let globalAttributes = deduplicateAttributes(Array.isArray(payload.attributes) ? payload.attributes : []);
    const globalAttributeIds = new Set(globalAttributes.map(attribute => attribute.id));

    const combinationsByVariation: any[][] = payload.variations.map((variation: any) =>
        deduplicateAttributes(Array.isArray(variation?.attribute_combinations) ? variation.attribute_combinations : [])
    );
    const axisIds = new Set<string>(
        combinationsByVariation.flatMap(combinations => combinations.map(attribute => attribute.id))
    );

    const attributesByVariation: any[][] = payload.variations.map((variation: any) => {
        const variationAttributes: any[] = [];

        for (const attribute of Array.isArray(variation?.attributes) ? variation.attributes : []) {
            if (!attribute?.id) continue;

            if (ITEM_LEVEL_ONLY_ATTRIBUTE_IDS.has(attribute.id)) {
                // Compatibilidade com uma versão antiga do front: se o atributo
                // veio apenas na variação, promovemos o primeiro valor ao item.
                if (!globalAttributeIds.has(attribute.id) && !axisIds.has(attribute.id)) {
                    globalAttributes.push(attribute);
                    globalAttributeIds.add(attribute.id);
                }
                continue;
            }

            // Eixo da variação não pode se repetir em variation.attributes.
            if (axisIds.has(attribute.id)) continue;

            variationAttributes.push(attribute);
        }

        return deduplicateAttributes(variationAttributes);
    });

    const variationLevelIds = new Set<string>(
        attributesByVariation.flatMap(attributes => attributes.map(attribute => attribute.id))
    );

    // Atributo próprio da variação: a variação que não o trouxe herda o valor do item.
    for (const attributes of attributesByVariation) {
        const ownIds = new Set(attributes.map(attribute => attribute.id));
        for (const attribute of globalAttributes) {
            if (variationLevelIds.has(attribute.id) && !ownIds.has(attribute.id) && !axisIds.has(attribute.id)) {
                attributes.push(attribute);
            }
        }
    }

    globalAttributes = globalAttributes.filter(attribute =>
        !axisIds.has(attribute.id) &&
        (ITEM_LEVEL_ONLY_ATTRIBUTE_IDS.has(attribute.id) || !variationLevelIds.has(attribute.id))
    );

    const variations = payload.variations.map((variation: any, index: number) => ({
        ...variation,
        attribute_combinations: combinationsByVariation[index],
        attributes: attributesByVariation[index]
    }));

    return { ...payload, attributes: globalAttributes, variations };
}

/** Ids por lista, para log curto (a Vercel corta linhas longas do payload). */
export function summarizeVariationPayloadAttributes(payload: any) {
    const ids = (list: any) => (Array.isArray(list) ? list.map((attribute: any) => attribute?.id).filter(Boolean) : []);
    return {
        item_attributes: ids(payload?.attributes),
        variations: Array.isArray(payload?.variations)
            ? payload.variations.map((variation: any) => ({
                attribute_combinations: Array.isArray(variation?.attribute_combinations)
                    ? variation.attribute_combinations.map((attribute: any) => `${attribute?.id}=${attribute?.value_id ?? attribute?.value_name}`)
                    : [],
                attributes: ids(variation?.attributes)
            }))
            : []
    };
}

/** Problemas que o ML recusaria nas combinações; vazio quando está tudo certo. */
export function findVariationCombinationProblems(payload: any): string[] {
    if (!Array.isArray(payload?.variations)) return [];
    const problems: string[] = [];
    const seen = new Map<string, number>();

    payload.variations.forEach((variation: any, index: number) => {
        const combinations = Array.isArray(variation?.attribute_combinations) ? variation.attribute_combinations : [];
        for (const attribute of combinations) {
            const empty = !attribute?.value_name && (!attribute?.value_id || String(attribute.value_id) === '-1');
            if (empty || String(attribute?.value_id) === '-1') {
                problems.push(`Variação ${index + 1}: o atributo ${attribute?.id} está como "Não se aplica" ou vazio; eixos de variação precisam de valor.`);
            }
        }
        const key = combinations
            .map((attribute: any) => `${attribute?.id}=${String(attribute?.value_name ?? attribute?.value_id ?? '').trim().toLowerCase()}`)
            .sort()
            .join('|');
        if (seen.has(key)) {
            problems.push(`Variações ${seen.get(key)! + 1} e ${index + 1} têm a mesma combinação (${key.replace(/\|/g, ', ')}).`);
        } else {
            seen.set(key, index);
        }
    });

    return problems;
}
