import { MLTokenService } from "./mlTokenService";
import { MLApiClient } from "./mlApiClient";

type MLAttribute = {
    id?: string;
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

type SizeGridRelation = {
    variationId?: string | number;
    size: MLAttribute;
    row: MLAttribute | null;
    axisKey: string;
    normalizedSize: string;
};

export class MLSizeGridService {
    static extractItemId(...sources: any[]): string | null {
        for (const source of sources) {
            if (!source) continue;

            if (typeof source === "string") {
                const match = source.toUpperCase().match(/MLB[\s_-]?(\d{6,})/);
                if (match) return `MLB${match[1]}`;
            }

            if (typeof source === "object") {
                const direct = this.extractItemId(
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
                    source["Código MLB"],
                    source["Link"],
                    source["URL"]
                );
                if (direct) return direct;

                try {
                    const match = JSON.stringify(source)
                        .toUpperCase()
                        .match(/MLB[\s_-]?(\d{6,})/);
                    if (match) return `MLB${match[1]}`;
                } catch {
                    // Ignora objetos que não podem ser serializados.
                }
            }
        }

        return null;
    }

    static async enrichImportedDraft(
        userId: string,
        ownerId: string,
        originalPayload: any,
        explicitItemId?: string | null
    ): Promise<any> {
        const payload = this.clone(originalPayload || {});
        const originalItemId = this.extractItemId(explicitItemId, payload);

        if (!originalItemId) {
            console.log("[SizeGrid] MLB original não identificado");
            payload._import_metadata = {
                size_grid_enriched: false,
                size_grid_reason: "original_item_id_not_found"
            };
            return payload;
        }

        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const response = await MLApiClient.get(
            `/items/${originalItemId}?include_attributes=all`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const originalItem = response.data;

        if (!originalItem?.id) {
            throw new Error(`Item original ${originalItemId} não encontrado`);
        }

        payload._import_metadata = {
            original_item_id: originalItemId,
            size_grid_enriched: false,
            imported_at: new Date().toISOString()
        };

        const grid = this.findAttribute(originalItem.attributes, "SIZE_GRID_ID");
        if (!grid) {
            console.log("[SizeGrid] Anúncio sem Guia de Tamanhos vinculada");
            payload._import_metadata.size_grid_reason = "size_grid_id_not_found";
            return payload;
        }

        console.log(
            `[SizeGrid] Item original possui SIZE_GRID_ID: ${this.attributeValue(grid)}`
        );
        payload.attributes = this.upsert(payload.attributes, this.copyAttribute(grid));

        const originalVariations: MLVariation[] = Array.isArray(originalItem.variations)
            ? originalItem.variations
            : [];

        const relations: SizeGridRelation[] = originalVariations
            .map((variation): SizeGridRelation | null => {
                const size =
                    this.findAttribute(variation.attribute_combinations, "SIZE") ||
                    this.findAttribute(variation.attributes, "SIZE");
                if (!size) return null;

                const row =
                    this.findAttribute(variation.attributes, "SIZE_GRID_ROW_ID") ||
                    this.findAttribute(variation.attribute_combinations, "SIZE_GRID_ROW_ID");

                return {
                    variationId: variation.id,
                    size,
                    row,
                    axisKey: this.axisKey(variation),
                    normalizedSize: this.normalize(this.attributeValue(size))
                };
            })
            .filter((relation): relation is SizeGridRelation => relation !== null);

        if (!Array.isArray(payload.variations) || payload.variations.length === 0) {
            payload.variations = originalVariations.map((variation) =>
                this.copyOriginalVariation(variation)
            );
        }

        const usedVariationIds = new Set<string>();

        payload.variations = (payload.variations || []).map(
            (draftVariation: MLVariation, index: number) => {
                const relation = this.matchVariation(
                    draftVariation,
                    relations,
                    usedVariationIds
                );

                if (!relation) {
                    console.warn(
                        `[SizeGrid] Variação do draft no índice ${index} não relacionada`
                    );
                    return draftVariation;
                }

                const enriched: MLVariation = {
                    ...draftVariation,
                    original_variation_id: relation.variationId,
                    attribute_combinations: this.upsert(
                        draftVariation.attribute_combinations,
                        this.copyAttribute(relation.size)
                    )
                };

                if (!relation.row) {
                    console.warn(
                        `[SizeGrid] SIZE ${this.attributeValue(relation.size)} sem SIZE_GRID_ROW_ID`
                    );
                    return enriched;
                }

                enriched.attributes = this.upsert(
                    draftVariation.attributes,
                    this.copyAttribute(relation.row)
                );
                usedVariationIds.add(String(relation.variationId));

                console.log(
                    `[SizeGrid] Variação ${relation.variationId} → SIZE ${this.attributeValue(
                        relation.size
                    )} → ROW ${this.attributeValue(relation.row)}`
                );

                return enriched;
            }
        );

        payload._import_metadata.size_grid_enriched = true;
        payload._import_metadata.size_grid_id = this.attributeValue(grid);
        payload._import_metadata.size_grid_reason = null;

        console.log("[SizeGrid] Guia preservada no draft");
        return payload;
    }

    static validatePublicationPayload(payload: any): void {
        const grid = this.findAttribute(payload?.attributes, "SIZE_GRID_ID");
        if (!grid) {
            console.log("[SizeGrid] Anúncio sem Guia de Tamanhos vinculada");
            return;
        }

        const variations: MLVariation[] = Array.isArray(payload.variations)
            ? payload.variations
            : [];
        if (variations.length === 0) return;

        const missingRows: string[] = [];
        let sizesFound = 0;

        variations.forEach((variation, index) => {
            const size =
                this.findAttribute(variation.attribute_combinations, "SIZE") ||
                this.findAttribute(variation.attributes, "SIZE");
            if (!size) return;

            sizesFound += 1;
            const row =
                this.findAttribute(variation.attributes, "SIZE_GRID_ROW_ID") ||
                this.findAttribute(variation.attribute_combinations, "SIZE_GRID_ROW_ID");

            if (!row || !this.attributeValue(row)) {
                missingRows.push(
                    String(this.attributeValue(size) || `variação ${index + 1}`)
                );
            }
        });

        if (sizesFound === 0) {
            throw new Error(
                "O anúncio possui Guia de Tamanhos, mas nenhuma variação possui SIZE"
            );
        }

        if (missingRows.length > 0) {
            throw new Error(
                `SIZE_GRID_ROW_ID ausente nos tamanhos: ${missingRows.join(", ")}`
            );
        }

        console.log("[SizeGrid] Guia validada para publicação");
    }

    static sanitizeForPublication(payload: any): any {
        const clean = this.clone(payload || {});
        delete clean._import_metadata;
        delete clean.original_item_id;
        delete clean.originalItemId;
        delete clean.source_item_id;
        delete clean.sourceItemId;
        delete clean.item_id;
        delete clean.itemId;
        delete clean.permalink;
        delete clean.source_url;

        if (Array.isArray(clean.variations)) {
            clean.variations = clean.variations.map((variation: MLVariation) => {
                const sanitized = { ...variation };
                delete sanitized.id;
                delete sanitized.original_variation_id;
                return sanitized;
            });
        }

        return clean;
    }

    private static matchVariation(
        draft: MLVariation,
        relations: SizeGridRelation[],
        usedIds: Set<string>
    ): SizeGridRelation | null {
        const explicitId = draft.original_variation_id || draft.id;
        if (explicitId !== undefined) {
            const byId = relations.find(
                (relation) => String(relation.variationId) === String(explicitId)
            );
            if (byId) return byId;
        }

        const draftAxisKey = this.axisKey(draft);
        if (draftAxisKey) {
            const byAxis = relations.find(
                (relation) =>
                    relation.axisKey === draftAxisKey &&
                    !usedIds.has(String(relation.variationId))
            );
            if (byAxis) return byAxis;
        }

        const size =
            this.findAttribute(draft.attribute_combinations, "SIZE") ||
            this.findAttribute(draft.attributes, "SIZE");
        const normalizedSize = this.normalize(this.attributeValue(size));
        if (!normalizedSize) return null;

        const candidates = relations.filter(
            (relation) =>
                relation.normalizedSize === normalizedSize &&
                !usedIds.has(String(relation.variationId))
        );

        return candidates.length === 1 ? candidates[0] : null;
    }

    private static copyOriginalVariation(variation: MLVariation): MLVariation {
        const allowed = new Set([
            "SELLER_SKU",
            "GTIN",
            "EAN",
            "SIZE_GRID_ROW_ID"
        ]);

        return {
            original_variation_id: variation.id,
            price: variation.price,
            available_quantity: variation.available_quantity ?? 0,
            attribute_combinations: (variation.attribute_combinations || []).map(
                (attribute) => this.copyAttribute(attribute)
            ),
            attributes: (variation.attributes || [])
                .filter((attribute) => allowed.has(String(attribute.id)))
                .map((attribute) => this.copyAttribute(attribute)),
            picture_ids: Array.isArray(variation.picture_ids)
                ? [...variation.picture_ids]
                : []
        };
    }

    private static axisKey(variation: MLVariation): string {
        return (variation.attribute_combinations || [])
            .filter((attribute) => attribute?.id)
            .map(
                (attribute) =>
                    `${String(attribute.id).toUpperCase()}:${this.normalize(
                        this.attributeValue(attribute)
                    )}`
            )
            .sort()
            .join("|");
    }

    private static findAttribute(
        attributes: MLAttribute[] | undefined,
        id: string
    ): MLAttribute | null {
        if (!Array.isArray(attributes)) return null;
        return (
            attributes.find(
                (attribute) =>
                    String(attribute?.id).toUpperCase() === id.toUpperCase()
            ) || null
        );
    }

    private static upsert(
        attributes: MLAttribute[] | undefined,
        incoming: MLAttribute
    ): MLAttribute[] {
        const result = Array.isArray(attributes)
            ? attributes.map((attribute) => ({ ...attribute }))
            : [];
        const index = result.findIndex(
            (attribute) =>
                String(attribute?.id).toUpperCase() ===
                String(incoming.id).toUpperCase()
        );

        if (index >= 0) result[index] = { ...result[index], ...incoming };
        else result.push({ ...incoming });

        return result;
    }

    private static copyAttribute(attribute: MLAttribute): MLAttribute {
        const result: MLAttribute = { id: attribute.id };
        if (attribute.value_id !== undefined && attribute.value_id !== null) {
            result.value_id = attribute.value_id;
        }
        if (attribute.value_name !== undefined && attribute.value_name !== null) {
            result.value_name = attribute.value_name;
        }
        return result;
    }

    private static attributeValue(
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

    private static normalize(value: any): string {
        if (value === undefined || value === null) return "";
        return String(value)
            .trim()
            .toUpperCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
    }

    private static clone<T>(value: T): T {
        return JSON.parse(JSON.stringify(value));
    }
}
