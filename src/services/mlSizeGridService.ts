import { MLTokenService } from "./mlTokenService";
import { MLApiClient } from "./mlApiClient";

type MLAttribute = {
    id?: string;
    name?: string;
    value_id?: string | number | null;
    value_name?: string | null;
};

type MLVariation = {
    id?: string | number;
    original_variation_id?: string | number;
    price?: number;
    available_quantity?: number;
    attribute_combinations?: MLAttribute[];
    attributes?: MLAttribute[];
    picture_ids?: string[];
    [key: string]: any;
};

export class MLSizeGridService {
    /**
     * Procura um MLB dentro de IDs, URLs e objetos recebidos pela extensão.
     */
    static extractItemId(...sources: any[]): string | null {
        for (const source of sources) {
            if (!source) continue;

            if (typeof source === "string") {
                const match = source.toUpperCase().match(/MLB[\s-_]?(\d{6,})/);

                if (match) {
                    return `MLB${match[1]}`;
                }
            }

            if (typeof source === "object") {
                const directCandidates = [
                    source.original_item_id,
                    source.originalItemId,
                    source.source_item_id,
                    source.sourceItemId,
                    source.item_id,
                    source.itemId,
                    source.mlb,
                    source.permalink,
                    source.url,
                    source.source_url,
                    source["ID do anúncio"],
                    source["Id do anúncio"],
                    source["Código MLB"],
                    source["Link"],
                    source["URL"],
                ];

                const directResult = this.extractItemId(...directCandidates);

                if (directResult) {
                    return directResult;
                }

                try {
                    const serialized = JSON.stringify(source);
                    const serializedMatch = serialized
                        .toUpperCase()
                        .match(/MLB[\s-_]?(\d{6,})/);

                    if (serializedMatch) {
                        return `MLB${serializedMatch[1]}`;
                    }
                } catch {
                    // Objeto não serializável.
                }
            }
        }

        return null;
    }

    /**
     * Enriquece o payload importado usando os dados oficiais do anúncio.
     */
    static async enrichImportedDraft(
        userId: string,
        ownerId: string,
        originalPayload: any,
        explicitItemId?: string | null
    ): Promise<any> {
        const payload = this.deepClone(originalPayload || {});

        const originalItemId = this.extractItemId(
            explicitItemId,
            payload.original_item_id,
            payload.originalItemId,
            payload.item_id,
            payload.itemId,
            payload.permalink,
            payload.url,
            payload
        );

        if (!originalItemId) {
            console.log(
                "[SizeGrid] Não foi possível identificar o MLB original. " +
                "Draft salvo sem enriquecimento da Guia de Tamanhos."
            );

            payload._import_metadata = {
                ...(payload._import_metadata || {}),
                size_grid_enriched: false,
                size_grid_reason: "original_item_id_not_found",
            };

            return payload;
        }

        console.log(`[SizeGrid] Consultando item original: ${originalItemId}`);

        const { accessToken } =
            await MLTokenService.getValidAccessToken(userId, ownerId);

        const response = await MLApiClient.get(
            `/items/${originalItemId}?include_attributes=all`,
            {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                },
            }
        );

        const originalItem = response.data;

        if (!originalItem?.id) {
            throw new Error(
                `A API do Mercado Livre não retornou os dados do item ${originalItemId}.`
            );
        }

        const sizeGridAttribute = this.findAttribute(
            originalItem.attributes,
            "SIZE_GRID_ID"
        );

        payload._import_metadata = {
            ...(payload._import_metadata || {}),
            original_item_id: originalItemId,
            original_category_id: originalItem.category_id || null,
            original_domain_id: originalItem.domain_id || null,
            imported_at: new Date().toISOString(),
            size_grid_enriched: false,
        };

        if (!sizeGridAttribute) {
            console.log(
                `[SizeGrid] Anúncio ${originalItemId} sem Guia de Tamanhos vinculada.`
            );

            payload._import_metadata.size_grid_reason =
                "size_grid_id_not_found";

            return payload;
        }

        console.log(
            `[SizeGrid] Item original possui SIZE_GRID_ID: ` +
            `${this.getAttributeValue(sizeGridAttribute)}`
        );

        payload.attributes = this.upsertAttribute(
            payload.attributes,
            this.copyAttribute(sizeGridAttribute)
        );

        const originalVariations: MLVariation[] =
            Array.isArray(originalItem.variations)
                ? originalItem.variations
                : [];

        const originalRelations = originalVariations
            .map((variation) => {
                const sizeAttribute = this.findAttribute(
                    variation.attribute_combinations,
                    "SIZE"
                ) || this.findAttribute(variation.attributes, "SIZE");

                const rowAttribute = this.findAttribute(
                    variation.attributes,
                    "SIZE_GRID_ROW_ID"
                ) || this.findAttribute(
                    variation.attribute_combinations,
                    "SIZE_GRID_ROW_ID"
                );

                return {
                    variation,
                    variationId: variation.id,
                    sizeAttribute,
                    rowAttribute,
                    axisKey: this.getVariationAxisKey(variation),
                    sizeValue: this.normalizeValue(
                        this.getAttributeValue(sizeAttribute)
                    ),
                };
            })
            .filter((relation) => relation.sizeAttribute);

        if (originalRelations.length === 0) {
            console.warn(
                `[SizeGrid] O item ${originalItemId} possui SIZE_GRID_ID, ` +
                "mas nenhuma variação com SIZE foi encontrada."
            );

            payload._import_metadata.size_grid_reason =
                "size_variations_not_found";

            return payload;
        }

        if (
            !Array.isArray(payload.variations) ||
            payload.variations.length === 0
        ) {
            console.log(
                "[SizeGrid] O draft não possuía variações estruturadas. " +
                "As variações oficiais do item serão utilizadas."
            );

            payload.variations = originalVariations.map((variation) =>
                this.createDraftVariationFromOriginal(variation)
            );
        }

        const usedOriginalVariationIds = new Set<string>();

        payload.variations = payload.variations.map(
            (draftVariation: MLVariation, index: number) => {
                const matchedRelation = this.matchOriginalVariation(
                    draftVariation,
                    originalRelations,
                    usedOriginalVariationIds
                );

                if (!matchedRelation) {
                    console.warn(
                        `[SizeGrid] Não foi possível relacionar a variação ` +
                        `do draft no índice ${index}.`
                    );

                    return draftVariation;
                }

                if (!matchedRelation.rowAttribute) {
                    console.warn(
                        `[SizeGrid] Variação ${matchedRelation.variationId} → ` +
                        `SIZE ${this.getAttributeValue(
                            matchedRelation.sizeAttribute
                        )} sem SIZE_GRID_ROW_ID.`
                    );

                    return {
                        ...draftVariation,
                        original_variation_id:
                            matchedRelation.variationId,
                    };
                }

                usedOriginalVariationIds.add(
                    String(matchedRelation.variationId)
                );

                const enrichedVariation: MLVariation = {
                    ...draftVariation,
                    original_variation_id:
                        matchedRelation.variationId,
                };

                enrichedVariation.attribute_combinations =
                    this.upsertAttribute(
                        enrichedVariation.attribute_combinations,
                        this.copyAttribute(
                            matchedRelation.sizeAttribute
                        )
                    );

                enrichedVariation.attributes = this.upsertAttribute(
                    enrichedVariation.attributes,
                    this.copyAttribute(
                        matchedRelation.rowAttribute
                    )
                );

                console.log(
                    `[SizeGrid] Variação ${matchedRelation.variationId} → ` +
                    `SIZE ${this.getAttributeValue(
                        matchedRelation.sizeAttribute
                    )} → ROW ${this.getAttributeValue(
                        matchedRelation.rowAttribute
                    )}`
                );

                return enrichedVariation;
            }
        );

        payload._import_metadata.size_grid_enriched = true;
        payload._import_metadata.size_grid_id =
            this.getAttributeValue(sizeGridAttribute);
        payload._import_metadata.size_grid_reason = null;

        console.log("[SizeGrid] Guia preservada no draft.");

        return payload;
    }

    /**
     * Validação executada imediatamente antes da publicação.
     */
    static validatePublicationPayload(payload: any): void {
        if (!payload || typeof payload !== "object") {
            throw new Error("Payload de publicação inválido.");
        }

        const sizeGridAttribute = this.findAttribute(
            payload.attributes,
            "SIZE_GRID_ID"
        );

        if (!sizeGridAttribute) {
            console.log(
                "[SizeGrid] Anúncio sem Guia de Tamanhos vinculada. " +
                "Mantendo comportamento atual."
            );
            return;
        }

        const sizeGridId =
            this.getAttributeValue(sizeGridAttribute);

        console.log(
            `[SizeGrid] Validando guia ${sizeGridId} antes da publicação.`
        );

        const variations: MLVariation[] =
            Array.isArray(payload.variations)
                ? payload.variations
                : [];

        if (variations.length === 0) {
            console.log(
                "[SizeGrid] Item com SIZE_GRID_ID e sem array de variações. " +
                "A guia será enviada como atributo global."
            );
            return;
        }

        const missingRows: string[] = [];
        let variationsWithSize = 0;

        variations.forEach((variation, index) => {
            const sizeAttribute = this.findAttribute(
                variation.attribute_combinations,
                "SIZE"
            ) || this.findAttribute(variation.attributes, "SIZE");

            if (!sizeAttribute) {
                return;
            }

            variationsWithSize += 1;

            const rowAttribute = this.findAttribute(
                variation.attributes,
                "SIZE_GRID_ROW_ID"
            ) || this.findAttribute(
                variation.attribute_combinations,
                "SIZE_GRID_ROW_ID"
            );

            const sizeName =
                this.getAttributeValue(sizeAttribute) ||
                `variação ${index + 1}`;

            if (
                !rowAttribute ||
                !this.getAttributeValue(rowAttribute)
            ) {
                missingRows.push(String(sizeName));
            }
        });

        if (variationsWithSize === 0) {
            throw new Error(
                `O anúncio possui a Guia de Tamanhos ${sizeGridId}, ` +
                "mas nenhuma variação contém o atributo SIZE."
            );
        }

        if (missingRows.length > 0) {
            throw new Error(
                "Não foi possível publicar porque algumas variações de " +
                "tamanho não possuem SIZE_GRID_ROW_ID. " +
                `Tamanhos incompletos: ${missingRows.join(", ")}.`
            );
        }

        console.log(
            `[SizeGrid] Guia ${sizeGridId} validada. ` +
            `${variationsWithSize} variação(ões) relacionada(s).`
        );

        console.log(
            "[SizeGrid] Enviando guia no payload de publicação."
        );
    }

    /**
     * Remove metadados internos que não podem ser enviados ao Mercado Livre.
     */
    static sanitizeForPublication(payload: any): any {
        const sanitized = this.deepClone(payload || {});

        delete sanitized._import_metadata;
        delete sanitized.original_item_id;
        delete sanitized.originalItemId;
        delete sanitized.source_item_id;
        delete sanitized.sourceItemId;
        delete sanitized.item_id;
        delete sanitized.itemId;
        delete sanitized.permalink;
        delete sanitized.source_url;

        if (Array.isArray(sanitized.variations)) {
            sanitized.variations =
                sanitized.variations.map((variation: MLVariation) => {
                    const cleanVariation = { ...variation };

                    delete cleanVariation.id;
                    delete cleanVariation.original_variation_id;

                    return cleanVariation;
                });
        }

        return sanitized;
    }

    private static matchOriginalVariation(
        draftVariation: MLVariation,
        originalRelations: any[],
        usedOriginalVariationIds: Set<string>
    ): any | null {
        const explicitVariationId =
            draftVariation.original_variation_id ||
            draftVariation.id;

        if (explicitVariationId !== undefined) {
            const byId = originalRelations.find(
                (relation) =>
                    String(relation.variationId) ===
                    String(explicitVariationId)
            );

            if (byId) return byId;
        }

        const draftAxisKey =
            this.getVariationAxisKey(draftVariation);

        if (draftAxisKey) {
            const byAxis = originalRelations.find(
                (relation) =>
                    relation.axisKey === draftAxisKey &&
                    !usedOriginalVariationIds.has(
                        String(relation.variationId)
                    )
            );

            if (byAxis) return byAxis;
        }

        const draftSizeAttribute = this.findAttribute(
            draftVariation.attribute_combinations,
            "SIZE"
        ) || this.findAttribute(
            draftVariation.attributes,
            "SIZE"
        );

        const draftSize = this.normalizeValue(
            this.getAttributeValue(draftSizeAttribute)
        );

        if (!draftSize) return null;

        const candidates = originalRelations.filter(
            (relation) =>
                relation.sizeValue === draftSize &&
                !usedOriginalVariationIds.has(
                    String(relation.variationId)
                )
        );

        // Só relaciona exclusivamente por tamanho quando não há ambiguidade.
        // Isso evita ligar o tamanho P da cor preta à linha da cor branca.
        if (candidates.length === 1) {
            return candidates[0];
        }

        return null;
    }

    private static createDraftVariationFromOriginal(
        variation: MLVariation
    ): MLVariation {
        const allowedSpecificAttributes = new Set([
            "SELLER_SKU",
            "GTIN",
            "EAN",
            "SIZE_GRID_ROW_ID",
        ]);

        return {
            original_variation_id: variation.id,
            price: variation.price,
            available_quantity:
                variation.available_quantity ?? 0,
            attribute_combinations: Array.isArray(
                variation.attribute_combinations
            )
                ? variation.attribute_combinations.map((attribute) =>
                    this.copyAttribute(attribute)
                )
                : [],
            attributes: Array.isArray(variation.attributes)
                ? variation.attributes
                    .filter((attribute) =>
                        allowedSpecificAttributes.has(
                            String(attribute.id)
                        )
                    )
                    .map((attribute) =>
                        this.copyAttribute(attribute)
                    )
                : [],
            picture_ids: Array.isArray(variation.picture_ids)
                ? [...variation.picture_ids]
                : [],
        };
    }

    private static getVariationAxisKey(
        variation: MLVariation
    ): string {
        const axisAttributes = Array.isArray(
            variation.attribute_combinations
        )
            ? variation.attribute_combinations
            : [];

        return axisAttributes
            .filter((attribute) => attribute?.id)
            .map((attribute) => {
                const id = String(attribute.id).toUpperCase();
                const value = this.normalizeValue(
                    this.getAttributeValue(attribute)
                );

                return `${id}:${value}`;
            })
            .sort()
            .join("|");
    }

    private static findAttribute(
        attributes: MLAttribute[] | undefined,
        attributeId: string
    ): MLAttribute | null {
        if (!Array.isArray(attributes)) {
            return null;
        }

        return (
            attributes.find(
                (attribute) =>
                    String(attribute?.id).toUpperCase() ===
                    attributeId.toUpperCase()
            ) || null
        );
    }

    private static upsertAttribute(
        attributes: MLAttribute[] | undefined,
        newAttribute: MLAttribute
    ): MLAttribute[] {
        const result = Array.isArray(attributes)
            ? attributes.map((attribute) => ({ ...attribute }))
            : [];

        const index = result.findIndex(
            (attribute) =>
                String(attribute?.id).toUpperCase() ===
                String(newAttribute.id).toUpperCase()
        );

        if (index >= 0) {
            result[index] = {
                ...result[index],
                ...newAttribute,
            };
        } else {
            result.push({ ...newAttribute });
        }

        return result;
    }

    private static copyAttribute(
        attribute: MLAttribute
    ): MLAttribute {
        const copied: MLAttribute = {
            id: attribute.id,
        };

        if (
            attribute.value_id !== undefined &&
            attribute.value_id !== null
        ) {
            copied.value_id = attribute.value_id;
        }

        if (
            attribute.value_name !== undefined &&
            attribute.value_name !== null
        ) {
            copied.value_name = attribute.value_name;
        }

        return copied;
    }

    private static getAttributeValue(
        attribute?: MLAttribute | null
    ): string | number | null {
        if (!attribute) return null;

        if (
            attribute.value_id !== undefined &&
            attribute.value_id !== null &&
            attribute.value_id !== ""
        ) {
            return attribute.value_id;
        }

        if (
            attribute.value_name !== undefined &&
            attribute.value_name !== null &&
            attribute.value_name !== ""
        ) {
            return attribute.value_name;
        }

        return null;
    }

    private static normalizeValue(value: any): string {
        if (value === undefined || value === null) {
            return "";
        }

        return String(value)
            .trim()
            .toUpperCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
    }

    private static deepClone<T>(value: T): T {
        return JSON.parse(JSON.stringify(value));
    }
}
