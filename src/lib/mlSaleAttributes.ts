const SALE_ATTRIBUTE_IDS = ['SALE_FORMAT', 'UNITS_PER_PACK'] as const;
type SaleAttribute = { id: string; value_name: string; value_id?: string };

function firstCardValue(value: unknown): unknown {
    return Array.isArray(value) ? value[0] : value;
}

/** Converts the values shown in a variation card into item attributes. */
export function getVariationSaleAttributes(
    cardAttributes: Record<string, unknown>,
    categoryAttributes: any[],
    globalAttributes: any[]
): any[] {
    const attributes = SALE_ATTRIBUTE_IDS.flatMap<SaleAttribute>(id => {
        const selected = firstCardValue(cardAttributes[id]);
        if (selected === undefined || selected === null || selected === '') return [];

        const valueName = typeof selected === 'object'
            ? String((selected as any).value_name ?? (selected as any).value_number ?? '')
            : String(selected);
        if (!valueName || valueName === 'Não se aplica') return [];

        if (id === 'UNITS_PER_PACK') {
            return [{ id, value_name: valueName.replace(/[^0-9]/g, '') }];
        }

        const definition = categoryAttributes.find(attribute => attribute.id === id);
        const option = definition?.values?.find((value: any) => value.name === valueName);
        return [{
            id,
            value_id: option?.id ? String(option.id) : undefined,
            value_name: valueName
        }];
    });

    const selectedFormat = attributes.find(attribute => attribute.id === 'SALE_FORMAT');
    const globalFormat = globalAttributes.find(attribute => attribute.id === 'SALE_FORMAT');
    const formatName = String(selectedFormat?.value_name ?? globalFormat?.value_name ?? '').trim().toLowerCase();

    // A unidade exibida no cartão prevalece sobre qualquer quantidade global de um kit.
    if (formatName === 'unidade' || formatName === 'unidad') {
        return [...attributes.filter(attribute => attribute.id !== 'UNITS_PER_PACK'), {
            id: 'UNITS_PER_PACK', value_name: '1'
        }];
    }

    return attributes;
}
