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
 */
export function normalizeTraditionalVariationPayload(payload: any): any {
    if (!Array.isArray(payload?.variations) || payload.variations.length === 0) {
        return payload;
    }

    const globalAttributes = deduplicateAttributes(Array.isArray(payload.attributes) ? payload.attributes : []);
    const globalAttributeIds = new Set(globalAttributes.map(attribute => attribute.id));

    const variations = payload.variations.map((variation: any) => {
        const variationAttributes: any[] = [];

        for (const attribute of Array.isArray(variation?.attributes) ? variation.attributes : []) {
            if (!attribute?.id) continue;

            if (ITEM_LEVEL_ONLY_ATTRIBUTE_IDS.has(attribute.id)) {
                // Compatibilidade com uma versão antiga do front: se o atributo
                // veio apenas na variação, promovemos o primeiro valor ao item.
                if (!globalAttributeIds.has(attribute.id)) {
                    globalAttributes.push(attribute);
                    globalAttributeIds.add(attribute.id);
                }
                continue;
            }

            variationAttributes.push(attribute);
        }

        return {
            ...variation,
            attribute_combinations: deduplicateAttributes(
                Array.isArray(variation?.attribute_combinations) ? variation.attribute_combinations : []
            ),
            attributes: deduplicateAttributes(variationAttributes)
        };
    });

    return { ...payload, attributes: globalAttributes, variations };
}
