const fs = require('fs');

let content = fs.readFileSync('src/pages/Index.tsx', 'utf-8');

const fromStr = `                                    {creationStep === 5 && (
                                        <Button disabled={isDuplicating || !scratchData.title || !scratchData.price || scratchData.images.length === 0 || (!!manualAttributes['SIZE_GRID_ID'] && !manualAttributes['SIZE_GRID_ROW_ID'])} onClick={async () => {
                                            setIsDuplicating(true);
                                            try {
                                                const payload = {
                                                    owner_id: selectedOwnerId,
                                                    data: {
                                                        title: scratchData.title,
                                                        category_id: suggestedCategories.find(c => c.domain_id === scratchData.category_id)?.category_id || scratchData.category_id,
                                                        price: Number(scratchData.price),
                                                        available_quantity: Number(scratchData.available_quantity),
                                                        condition: scratchData.condition,
                                                        currency_id: "BRL",
                                                        listing_type_id: scratchData.listing_type_id,
                                                        family_name: scratchData.title,
                                                        pictures: scratchData.images.filter(i => !i.loading).map(img => ({ id: img.id })),
                                                        attributes: [
                                                            ...(scratchData.ean ? [{ id: "EAN", value_name: scratchData.ean }] : []),
                                                            ...Object.entries(manualAttributes).map(([id, val]: [string, any]) => {`;


const replacement = `                                    {creationStep === 5 && (
                                        <Button 
                                            disabled={
                                                isDuplicating || 
                                                !scratchData.title || 
                                                !scratchData.price || 
                                                (hasVariations ? variationsCards.length === 0 || variationsCards.some(c => c.images.length === 0 || c.sizes.length === 0) : scratchData.images.length === 0) || 
                                                (!hasVariations && !!manualAttributes['SIZE_GRID_ID'] && !manualAttributes['SIZE_GRID_ROW_ID'])
                                            } 
                                            onClick={async () => {
                                            setIsDuplicating(true);
                                            try {
                                                const globalAttributes = Object.entries(manualAttributes)
                                                    .map(([id, val]: [string, any]) => {
                                                        // Dimensões e Peso
                                                        const attr = categoryAttributes.find(a => a.id === id);
                                                        if (attr?.value_type === 'number_unit' || id.includes('PACKAGE_') || val.value_number !== undefined) {
                                                            const num = Number(val.value_number);
                                                            if (isNaN(num) || (num === 0 && !id.includes('PACKAGE_'))) return null;
                                                            let unit = val.value_unit || attr?.default_unit || (id.includes('WEIGHT') ? 'g' : 'cm');
                                                            return { id, value_name: \`\${num} \${unit}\` };
                                                        }
                                                        if (!val.value_id && !val.value_name) return null;
                                                        return { id, value_id: val.value_id ? String(val.value_id) : undefined, value_name: val.value_name };
                                                    }).filter(Boolean);

                                                let payloadData: any = {
                                                    title: scratchData.title,
                                                    category_id: suggestedCategories.find(c => c.domain_id === scratchData.category_id)?.category_id || scratchData.category_id,
                                                    price: Number(scratchData.price),
                                                    condition: scratchData.condition,
                                                    currency_id: "BRL",
                                                    listing_type_id: scratchData.listing_type_id,
                                                    family_name: scratchData.title,
                                                    description_text: scratchData.description,
                                                };

                                                if (!hasVariations) {
                                                    payloadData.available_quantity = Number(scratchData.available_quantity);
                                                    payloadData.seller_custom_field = scratchData.sku;
                                                    payloadData.pictures = scratchData.images.filter(i => !i.loading).map(img => ({ id: img.id }));
                                                    payloadData.attributes = [
                                                        ...(scratchData.ean ? [{ id: "EAN", value_name: scratchData.ean }] : []),
                                                        ...globalAttributes.map((a: any) => {
                                                            if (a.id === 'SIZE' && manualAttributes['SIZE_GRID_ID']) {
                                                                const selectedGrid = sizeGrids?.find(g => String(g.id) === String(manualAttributes['SIZE_GRID_ID']?.value_id));
                                                                const sizeAttr = selectedGrid?.rows?.find((r: any) => String(r.id) === String(manualAttributes['SIZE_GRID_ROW_ID']?.value_id))?.attributes?.find((at: any) => at.id === 'SIZE');
                                                                return { id: "SIZE", value_name: sizeAttr?.values?.[0]?.name || a.value_name };
                                                            }
                                                            return a;
                                                        })
                                                    ];
                                                } else {
                                                    payloadData.attributes = globalAttributes.filter((a: any) => categoryAttributes.find(ca => ca.id === a.id && !ca.tags?.allow_variations));
                                                    
                                                    // Montar nó de variations
                                                    payloadData.variations = variationsCards.flatMap(card => {
                                                        return card.sizes.map(sz => {
                                                            const comb = categoryAttributes
                                                                .filter(a => a.tags?.allow_variations && a.id !== 'SIZE')
                                                                .map(a => ({
                                                                    id: a.id,
                                                                    value_name: card.attributes[a.id]
                                                                })).filter(a => a.value_name);
                                                            
                                                            comb.push({ id: 'SIZE', value_name: sz.sizeValue });

                                                            const attrs = [
                                                                ...(sz.sku ? [{ id: 'SELLER_SKU', value_name: sz.sku }] : []),
                                                                ...(sz.ean ? [{ id: 'EAN', value_name: sz.ean }] : []),
                                                                ...(sz.rowId ? [{ id: 'SIZE_GRID_ROW_ID', value_id: sz.rowId }] : []),
                                                                ...(manualAttributes['SIZE_GRID_ID'] ? [{ id: 'SIZE_GRID_ID', value_id: String(manualAttributes['SIZE_GRID_ID']?.value_id) }] : [])
                                                            ];

                                                            return {
                                                                price: Number(scratchData.price),
                                                                available_quantity: Number(sz.quantity),
                                                                attribute_combinations: comb,
                                                                attributes: attrs,
                                                                picture_ids: card.images.filter(i => !i.loading && i.id).map(i => i.id)
                                                            };
                                                        });
                                                    });
                                                }

                                                const payload = {
                                                    owner_id: selectedOwnerId,
                                                    data: payloadData,
                                                    scaling: batchQuantity > 1 ? {
                                                        quantity: batchQuantity - 1,
                                                        items: duplicationsData.slice(0, batchQuantity - 1).map(d => ({
                                                            title: d.title || scratchData.title,
                                                            long_tail: d.longTail,
                                                            custom_sku: d.sku || scratchData.sku
                                                        }))
                                                    } : null
                                                };
`;

let startIdx = content.indexOf(fromStr);
if (startIdx !== -1) {
    let before = content.slice(0, startIdx);
    
    // now we need to find where the old payload construction ended to append the after.
    const endStr = `const resp = await apiPost('/api/ml/listings/create-zero', payload);`;
    let endIdx = content.indexOf(endStr, startIdx);
    if (endIdx !== -1) {
        let after = content.slice(endIdx);
        let newContent = before + replacement + after;
        fs.writeFileSync('src/pages/Index.tsx', newContent, 'utf-8');
        console.log("Patch payload realizado com sucesso!");
    } else {
        console.error("Não encontrou o fim do bloco payload (const resp = ...)");
    }
} else {
    console.error("Não encontrou a string base do payload!");
}
`;

fs.writeFileSync('patchPayload.cjs', content, 'utf-8');
