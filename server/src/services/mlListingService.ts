import { MLTokenService } from "./mlTokenService";
import { MLApiClient } from "./mlApiClient";
import { supabase } from "../config/supabase";
import { LockService } from "../utils/lock";
import FormData from "form-data";
import { discoverListingIdsForStatus } from "./listingIdDiscovery";
import {
    findVariationCombinationProblems,
    normalizeTraditionalVariationPayload,
    summarizeVariationPayloadAttributes
} from "./traditionalVariationPayload";
import { ListingPersistenceService, LocalListingRow } from "./listingPersistenceService";
import { getListingPersistenceQueue } from "../queues/listingPersistenceQueue";
import { withRetry } from "../utils/retry";

interface DuplicationOptions {
    owner_id: string;
    item_id: string;
    new_title: string;
    gtin?: string;
    custom_sku?: string;
    manual_attributes?: Record<string, any>;
    long_tail?: string;
    ignore_gtin?: boolean;
    variation_skus?: Record<string, string>;
    description_text?: string;
}

export class MLListingService {
    private static CACHE_TTL_MS = 10 * 60 * 1000;
    private static categoryAttributesCache = new Map<string, { data: any; timestamp: number }>();
    private static sizeGridCache = new Map<string, { data: any; timestamp: number }>();

    private static async updateSyncStatus(ownerId: string, status: 'idle' | 'syncing' | 'completed' | 'error', progress: number = 0) {
        try {
            await supabase
                .from('ml_tokens')
                .update({
                    sync_status: status,
                    sync_progress: progress,
                    updated_at: new Date().toISOString()
                } as any) // Cast to any because the type might not have been updated yet
                .eq('owner_id', ownerId);
        } catch (err) {
            console.error(`[MLListingService] Erro ao atualizar status de sync:`, err);
        }
    }

    static async getItemDetails(userId: string, ownerId: string, itemId: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        const response = await MLApiClient.get(`/items/${itemId}?include_attributes=all`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });

        const itemData = response.data;
        let skuInputs = [];
        let hasVariations = false;

        if (itemData.variations && itemData.variations.length > 0) {
            hasVariations = true;
            skuInputs = itemData.variations.map((v: any) => {
                const name = v.attribute_combinations?.map((attr: any) => attr.value_name).join(' / ') || `Variação ${v.id}`;
                const skuAttr = v.attributes?.find((attr: any) => attr.id === 'SELLER_SKU');
                return {
                    id: v.id,
                    name: name,
                    sku: skuAttr?.value_name || ''
                };
            });
        } else {
            hasVariations = false;
            const skuAttr = itemData.attributes?.find((attr: any) => attr.id === 'SELLER_SKU');
            skuInputs = [{
                id: itemData.id,
                name: itemData.title,
                sku: skuAttr?.value_name || ''
            }];
        }

        return {
            ...itemData,
            sku_inputs: skuInputs,
            has_variations: hasVariations
        };
    }

    private static isConditionalActive(attrId: string, payload: any): boolean {
        const emptyReasonMatch = attrId.match(/^EMPTY_(.+)_REASON$/);
        if (emptyReasonMatch) {
            const baseAttrId = emptyReasonMatch[1];
            const baseAttr = payload.attributes?.find((a: any) => a.id === baseAttrId);
            const hasBaseValue = baseAttr && (baseAttr.value_name || baseAttr.value_id);
            return !hasBaseValue;
        }
        return true;
    }

    private static classifyAttribute(
        attrId: string,
        attrDef: any,
        hasVariations: boolean,
        isRequired: boolean = false
    ): 'GLOBAL' | 'VARIATION_COMBINATION' | 'VARIATION_SPECIFIC' | 'FORBIDDEN' {
        const forbiddenAttributes = [
            'FAMILY_ID', 'PARENT_SKU', 'PRODUCT_IDENTIFIER',
            'HAZMAT_TRANSPORTABILITY', 'IS_DANGEROUS_GOOD',
            'IS_TOM_BRAND', 'IS_EMERGING_BRAND', 'IS_HIGHLIGHT_BRAND',
            'FILTRABLE_GENDER', 'AGE_GROUP'
        ];

        if (forbiddenAttributes.includes(attrId)) return 'FORBIDDEN';
        if (attrDef?.tags?.read_only) return 'FORBIDDEN';
        if (isRequired) return 'GLOBAL';

        if (hasVariations) {
            const variationSpecific = ['GTIN', 'SELLER_SKU', 'SIZE_GRID_ROW_ID'];
            if (variationSpecific.includes(attrId)) return 'VARIATION_SPECIFIC';

            const variationCombinationAttrs = ['COLOR', 'SIZE', 'PATTERN_NAME'];
            if (variationCombinationAttrs.includes(attrId)) return 'VARIATION_COMBINATION';

            if (attrDef?.tags?.allow_variations) return 'VARIATION_COMBINATION';
        }

        return 'GLOBAL';
    }

    private static generateGTIN13(): string {
        const prefix = '789';
        const randomDigits = Math.floor(Math.random() * 1000000000).toString().padStart(9, '0');
        const first12 = prefix + randomDigits;
        let sum = 0;
        for (let i = 0; i < 12; i++) {
            const digit = parseInt(first12[i]);
            sum += (i % 2 === 0) ? digit : digit * 3;
        }
        const checkDigit = (10 - (sum % 10)) % 10;
        return first12 + checkDigit;
    }

    /**
     * Limpa atributos que devem ser puramente numéricos de sufixos indevidos (ex: "500 cm" -> "500")
     */
    private static sanitizePayloadAttributes(attributes: any[]): any[] {
        if (!attributes || !Array.isArray(attributes)) return attributes;
        return attributes.map(attr => {
            if (['UNITS_PER_PACK', 'UNITS_PER_PACKAGE'].includes(attr.id)) {
                if (attr.value_name && typeof attr.value_name === 'string') {
                    const onlyNumbers = attr.value_name.replace(/[^0-9]/g, '');
                    if (onlyNumbers && onlyNumbers !== attr.value_name) {
                        console.log(`[MLListingService] Saneando atributo ${attr.id}: "${attr.value_name}" -> "${onlyNumbers}"`);
                        return { ...attr, value_name: onlyNumbers };
                    }
                }
            }
            return attr;
        });
    }

    private static clonePayloadForScaling(originalPayload: any, scalingItem: any): any {
        const payload = JSON.parse(JSON.stringify(originalPayload));
        
        // Sanear atributos do original antes de clonar (segurança extra)
        if (payload.attributes) {
            payload.attributes = this.sanitizePayloadAttributes(payload.attributes);
        }
        if (payload.variations) {
            payload.variations.forEach((v: any) => {
                if (v.attributes) v.attributes = this.sanitizePayloadAttributes(v.attributes);
            });
        }

        // 1. Atualizar Título
        if (scalingItem.title) {
            if (payload.title !== undefined) payload.title = scalingItem.title;
            if (payload.family_name !== undefined) payload.family_name = scalingItem.title;
        }

        // 2. Atualizar SKU
        if (scalingItem.custom_sku || scalingItem.sku) {
            const finalSku = scalingItem.custom_sku || scalingItem.sku;
            payload.seller_custom_field = finalSku;
            
            // Atualizar também no array de atributos para garantir consistência
            if (payload.attributes && Array.isArray(payload.attributes)) {
                payload.attributes = payload.attributes.filter((a: any) => a.id !== 'SELLER_SKU');
                payload.attributes.push({ id: 'SELLER_SKU', value_name: finalSku });
            }

            // Se tiver variações, atualizar o SKU em cada uma
            if (payload.variations && payload.variations.length > 0) {
                payload.variations.forEach((v: any) => {
                    v.seller_custom_field = finalSku;
                    if (v.attributes && Array.isArray(v.attributes)) {
                        v.attributes = v.attributes.filter((a: any) => a.id !== 'SELLER_SKU');
                        v.attributes.push({ id: 'SELLER_SKU', value_name: finalSku });
                    }
                });
            }
        }

        // 3. Gerar Novo GTIN para a cópia (Essencial para não ser bloqueado como duplicado)
        if (payload.variations && payload.variations.length > 0) {
            payload.variations.forEach((v: any) => {
                v.attributes = (v.attributes || []).filter((a: any) => a.id !== 'GTIN' && a.id !== 'EAN');
                v.attributes.push({ id: 'GTIN', value_name: this.generateGTIN13() });
            });
        } else {
            payload.attributes = (payload.attributes || []).filter((a: any) => a.id !== 'GTIN' && a.id !== 'EAN');
            payload.attributes.push({ id: 'GTIN', value_name: this.generateGTIN13() });
        }

        // 4. Lógica da Calda Longa (MODEL ou LINE) - Prioridade ao MODEL conforme plano
        if (scalingItem.long_tail) {
            const attributes = payload.attributes || [];
            const modelAttr = attributes.find((a: any) => a.id === 'MODEL');
            const lineAttr = attributes.find((a: any) => a.id === 'LINE');

            if (modelAttr) {
                modelAttr.value_name = scalingItem.long_tail;
                modelAttr.value_id = null;
            } else if (lineAttr) {
                lineAttr.value_name = scalingItem.long_tail;
                lineAttr.value_id = null;
            } else {
                // Fallback: Adiciona como MODEL
                attributes.push({ id: 'MODEL', value_name: scalingItem.long_tail });
            }
            payload.attributes = attributes;
        }

        // 5. Cópia com variações (fluxo tradicional): o SKU acima entra no item e
        // nas variações; o ML recusa atributo repetido (cause 146). Mesma
        // separação de listas do anúncio original. Sem variações, nada muda.
        if (Array.isArray(payload.variations) && payload.variations.length > 0) {
            return normalizeTraditionalVariationPayload(payload);
        }

        return payload;
    }

    static async duplicateItem(userId: string, options: DuplicationOptions) {
        const { owner_id, item_id, new_title, gtin, custom_sku, manual_attributes, long_tail, ignore_gtin, variation_skus, description_text } = options;
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, owner_id);

        // 1. Verificar modo da conta e dados do item
        const userMeResponse = await MLApiClient.get("/users/me", {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        // Contas User Product continuam com family_name (comportamento anterior).
        // Contas tradicionais exigem title: o ML recusa family_name nelas
        // ("The field family name is invalid" + "[title]" obrigatório).
        const meTags = Array.isArray(userMeResponse.data?.tags) ? userMeResponse.data.tags : [];
        const isCatalogMode = meTags.includes('user_product_seller');
        console.log(`[MLListingService] Duplicar: conta ${isCatalogMode ? 'NOVO (UP)' : 'ANTIGO'} -> ${isCatalogMode ? 'family_name' : 'title'}`);

        const itemResponse = await MLApiClient.get(`/items/${item_id}?include_attributes=all`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        const itemData = itemResponse.data;

        // 2. Buscar atributos da categoria
        let categoryData: any[] = [];
        const cachedCat = this.categoryAttributesCache.get(itemData.category_id);
        if (cachedCat && (Date.now() - cachedCat.timestamp) < this.CACHE_TTL_MS) {
            categoryData = cachedCat.data;
        } else {
            const catResp = await MLApiClient.get(`/categories/${itemData.category_id}/attributes`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });
            categoryData = catResp.data;
            this.categoryAttributesCache.set(itemData.category_id, { data: categoryData, timestamp: Date.now() });
        }

        if (itemData.variations && itemData.variations.length > 0) {
            console.log(`[MLListingService] Original Item Variations[0]:`, JSON.stringify(itemData.variations[0]));
        }

        const allAttributesMap = new Map<string, any>();
        const requiredAttributesMap = new Map<string, any>();
        categoryData.forEach((attr: any) => {
            allAttributesMap.set(attr.id, attr);
            if (attr.tags?.required) requiredAttributesMap.set(attr.id, attr);
        });

        // 3. Montar Payload Base
        const payload: any = {
            category_id: itemData.category_id,
            price: itemData.price,
            currency_id: itemData.currency_id,
            available_quantity: itemData.available_quantity,
            buying_mode: itemData.buying_mode,
            listing_type_id: itemData.listing_type_id,
            condition: itemData.condition,
        };

        if (isCatalogMode) payload.family_name = new_title;
        else payload.title = new_title;

        if (itemData.pictures && itemData.pictures.length > 0) {
            payload.pictures = itemData.pictures.slice(0, 60).map((pic: any) => ({
                source: pic.secure_url || pic.url
            }));
        }

        const hasVariations = itemData.variations && itemData.variations.length > 0;

        // Atributos Globais
        let filteredAttributes = (itemData.attributes || [])
            .map((attr: any) => {
                const attrDef = allAttributesMap.get(attr.id);
                const isRequired = requiredAttributesMap.has(attr.id);
                const classification = this.classifyAttribute(attr.id, attrDef, hasVariations, isRequired);
                return { ...attr, classification };
            })
            .filter((attr: any) => {
                if (!attr.id) return false;
                if (attr.classification === 'FORBIDDEN') return false;
                if (hasVariations && (attr.classification === 'VARIATION_COMBINATION' || attr.classification === 'VARIATION_SPECIFIC')) return false;
                if (!attr.value_name && !attr.value_id) return false;

                if (attr.id === 'GTIN' || attr.id === 'EAN') {
                    if (!ignore_gtin || gtin) return false;
                }
                return true;
            })
            .map((attr: any) => ({
                id: attr.id,
                value_id: attr.value_id,
                value_name: attr.value_name
            }));

        payload.attributes = filteredAttributes;

        if (!hasVariations) {
            if (gtin) {
                payload.attributes = payload.attributes.filter((a: any) => a.id !== 'GTIN' && a.id !== 'EAN');
                payload.attributes.push({ id: 'GTIN', value_name: gtin });
            } else if (!ignore_gtin) {
                payload.attributes = payload.attributes.filter((a: any) => a.id !== 'GTIN' && a.id !== 'EAN');
                payload.attributes.push({ id: 'GTIN', value_name: this.generateGTIN13() });
            }

            if (custom_sku) {
                payload.attributes = payload.attributes.filter((a: any) => a.id !== 'SELLER_SKU');
                payload.attributes.push({ id: 'SELLER_SKU', value_name: custom_sku });
            }
        }

        // Sobrescrever com atributos manuais ou calda longa
        if (long_tail) {
            const modelAttr = payload.attributes.find((a: any) => a.id === 'MODEL');
            if (modelAttr) modelAttr.value_name = long_tail;
            else payload.attributes.push({ id: 'MODEL', value_name: long_tail });

            const lineAttr = payload.attributes.find((a: any) => a.id === 'LINE');
            if (lineAttr) lineAttr.value_name = long_tail;
            else payload.attributes.push({ id: 'LINE', value_name: long_tail });
        }

        if (manual_attributes) {
            Object.entries(manual_attributes).forEach(([id, value]) => {
                const existing = payload.attributes.find((a: any) => a.id === id);
                if (existing) existing.value_name = value;
                else payload.attributes.push({ id, value_name: value });
            });
        }

        // Variações
        if (hasVariations) {
            payload.variations = itemData.variations.map((v: any, idx: number) => {
                let combinations = (v.attribute_combinations || [])
                    .map((c: any) => {
                        let finalId = c.id;
                        if (!finalId && c.name) {
                            const found = categoryData.find((attr: any) =>
                                attr.name?.toLowerCase() === c.name.toLowerCase() ||
                                attr.id?.toLowerCase() === c.name.toLowerCase()
                            );
                            if (found) finalId = found.id;
                        }
                        return { id: finalId, value_id: c.value_id, value_name: c.value_name };
                    })
                    .filter((c: any) => c.id);

                if (combinations.length === 0 && v.attributes) {
                    v.attributes.forEach((a: any) => {
                        const def = allAttributesMap.get(a.id);
                        if (def?.tags?.allow_variations || ['COLOR', 'SIZE', 'PATTERN_NAME'].includes(a.id)) {
                            combinations.push({ id: a.id, value_id: a.value_id, value_name: a.value_name });
                        }
                    });
                }

                const varPayload: any = {
                    price: v.price,
                    available_quantity: v.available_quantity,
                    attribute_combinations: combinations,
                    attributes: (v.attributes || [])
                        .filter((a: any) => {
                            if (!a.id) return false;
                            if (combinations.some((c: any) => c.id === a.id)) return false;
                            if (a.id === 'GTIN' || a.id === 'EAN') return false;
                            return ['GTIN', 'SELLER_SKU', 'SIZE_GRID_ROW_ID', 'EAN', 'BRAND', 'MODEL'].includes(a.id);
                        })
                        .map((a: any) => ({ id: a.id, value_id: a.value_id, value_name: a.value_name })),
                    picture_ids: [] as string[]
                };

                if (v.picture_ids && v.picture_ids.length > 0 && itemData.pictures) {
                    const varSources = v.picture_ids.map((id: string) => {
                        const pic = itemData.pictures.find((p: any) => p.id === id);
                        return pic ? (pic.secure_url || pic.url) : null;
                    }).filter(Boolean);

                    if (varSources.length > 0) {
                        varPayload.picture_ids = varSources;
                    }
                }

                const originalSku = v.attributes?.find((a: any) => a.id === 'SELLER_SKU')?.value_name;
                varPayload.seller_custom_field = variation_skus?.[v.id] || custom_sku || originalSku;

                if (!ignore_gtin) {
                    varPayload.attributes.push({ id: 'GTIN', value_name: this.generateGTIN13() });
                }

                return varPayload;
            });
        } else {
            payload.seller_custom_field = custom_sku || itemData.seller_custom_field;
        }

        if (itemData.shipping) {
            payload.shipping = {
                mode: itemData.shipping.mode,
                free_shipping: itemData.shipping.free_shipping,
                local_pick_up: itemData.shipping.local_pick_up
            };
        }

        // Conta tradicional com variações: mesmas regras de listas disjuntas da criação.
        if (!isCatalogMode && Array.isArray(payload.variations) && payload.variations.length > 0) {
            const normalized = normalizeTraditionalVariationPayload(payload);
            Object.assign(payload, normalized);
            console.log(`[MLListingService] Duplicar - atributos por lista:`, JSON.stringify(summarizeVariationPayloadAttributes(payload)));
        }

        // 4. Loop de Validação e Auto-correção
        let lastValidationResponse: any = null;
        for (let i = 0; i < 3; i++) {
            try {
                await MLApiClient.post("/items/validate", payload, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });
                lastValidationResponse = null;
                break;
            } catch (err: any) {
                lastValidationResponse = err.response?.data;
                const causes = lastValidationResponse.cause || [];
                const errors = causes;

                if (errors.length === 0) {
                    lastValidationResponse = null;
                    break;
                }

                let corrected = false;
                for (const err of errors) {
                    let attrIds: string[] = [];
                    const multiMatch = err.message.match(/\[([A-Z_,\s]+)\]/);
                    if (multiMatch) attrIds = multiMatch[1].split(',').map((id: string) => id.trim());
                    else {
                        const single = err.message.match(/attribute: ([A-Z_]+)/)?.[1];
                        if (single) attrIds = [single];
                    }

                    for (const id of attrIds) {
                        if (!payload.attributes.find((a: any) => a.id === id)) {
                            const original = itemData.attributes?.find((a: any) => a.id === id);
                            if (original && (original.value_name || original.value_id)) {
                                payload.attributes.push({ id, value_id: original.value_id, value_name: original.value_name });
                                corrected = true;
                            } else {
                                const def = allAttributesMap.get(id);
                                if (def?.tags?.default_value) {
                                    payload.attributes.push({ id, value_name: def.tags.default_value });
                                    corrected = true;
                                } else if (def?.value_type === 'boolean') {
                                    payload.attributes.push({ id, value_name: 'false' });
                                    corrected = true;
                                }
                            }
                        }
                    }

                    if (err.code === "item.pictures.max" && payload.pictures && payload.pictures.length > 60) {
                        payload.pictures = payload.pictures.slice(0, 60);
                        corrected = true;
                    }

                    if (err.code === "item.title.length.invalid" || err.message?.includes("60 characters")) {
                        const currentTitle = payload.title || payload.family_name || "";
                        if (currentTitle.length > 60) {
                            if (payload.title) payload.title = currentTitle.substring(0, 60);
                            else payload.family_name = currentTitle.substring(0, 60);
                            corrected = true;
                        }
                    }

                    if (err.code?.includes("shipping") || err.message?.toLowerCase().includes("shipping")) {
                        payload.shipping = payload.shipping || { mode: "me2", free_shipping: false, local_pick_up: false };
                        if (err.code === "shipping.free_shipping.cost_exceeded") {
                            payload.shipping.free_shipping = false;
                            corrected = true;
                        }
                        if (err.code === "shipping.lost_me1_by_user") {
                            payload.shipping.mode = "me2";
                            corrected = true;
                        }
                    }
                }
                if (!corrected) break;
            }
        }

        if (lastValidationResponse) {
            const errors = lastValidationResponse.cause?.filter((c: any) => c.type === 'error') || [];
            if (errors.length > 0) {
                const missing = errors.filter((c: any) => c.code?.includes("missing") || c.message?.includes("required")).flatMap((c: any) => {
                    let ids: string[] = [];
                    const multiMatch = c.message.match(/\[([A-Z_,\s]+)\]/);
                    if (multiMatch) ids = multiMatch[1].split(',').map((id: string) => id.trim());
                    else {
                        const single = c.message.match(/attribute: ([A-Z_]+)/)?.[1];
                        if (single) ids = [single];
                    }
                    return ids.map(id => {
                        const def = allAttributesMap.get(id);
                        return { id, name: def?.name || id, value_type: def?.value_type || 'string', values: def?.values || [] };
                    });
                });
                if (missing.length > 0) return { needs_manual_input: true, missing_attributes: missing };
                throw new Error(`Erro na validação do ML: ${JSON.stringify(lastValidationResponse)}`);
            }
        }

        // 5. Criação Final
        let createResp;
        try {
            try {
                createResp = await MLApiClient.post("/items", payload, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });
            } catch (err: any) {
                const data = err.response?.data || {};
                const isInvalidFields = data.message === "body.invalid_fields" || data.error === "body.invalid_fields" || (typeof data.error === 'string' && data.error.includes("invalid_fields"));
                const errorMsg = (data.message || "") + (data.error || "");

                if (isInvalidFields && (errorMsg.includes("[title]") || errorMsg.includes("[family_name]"))) {
                    console.log("[MLListingService] Retrying duplication with swapped title/family_name...");
                    const retryPayload = { ...payload };
                    if (errorMsg.includes("[title]")) {
                        retryPayload.family_name = payload.title || payload.family_name;
                        delete retryPayload.title;
                    } else {
                        retryPayload.title = payload.title || payload.family_name;
                        delete retryPayload.family_name;
                    }
                    createResp = await MLApiClient.post("/items", retryPayload, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    });
                } else {
                    throw err;
                }
            }

            const newItem = createResp.data;

            // Usar descrição fornecida ou buscar do original
            let finalDescription = description_text;
            if (!finalDescription) {
                const descResp = await MLApiClient.get(`/items/${item_id}/description`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }).catch(() => null);
                finalDescription = descResp?.data?.plain_text;
            }

            if (finalDescription) {
                await MLApiClient.post(`/items/${newItem.id}/description`, {
                    plain_text: finalDescription
                }, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }).catch(() => null);
            }

            // 6. Inserir imediatamente no banco local (ml_listings)
            let resolvedSku = '';
                if (newItem.variations && newItem.variations.length > 0) {
                    for (const variation of newItem.variations) {
                        if (variation.attributes && Array.isArray(variation.attributes)) {
                            const skuAttr = variation.attributes.find((a: any) => a.id === 'SELLER_SKU');
                            if (skuAttr?.value_name) {
                                resolvedSku = skuAttr.value_name;
                                break;
                            }
                        }
                    }
                } else {
                    const attrs: any[] = Array.isArray(newItem.attributes) ? newItem.attributes : [];
                    const skuAttr = attrs.find(
                        (a) => a?.id?.toUpperCase?.() === 'SELLER_SKU' || a?.name?.toUpperCase?.() === 'SKU'
                    );
                    resolvedSku = skuAttr?.value_name || (Array.isArray(skuAttr?.values) ? skuAttr.values[0]?.name : undefined) || newItem.seller_custom_field || '';
                }

            const localPersistence = await this.persistItemToDb(owner_id, newItem, resolvedSku);

            return { success: true, new_item_id: newItem.id, permalink: newItem.permalink, local_persistence: localPersistence };
        } catch (error: any) {
            console.error("[MLListingService] Erro na duplicação:", error.response?.data || error.message);
            throw error;
        }
    }

    static async editItem(userId: string, ownerId: string, itemId: string, updates: any) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        try {
            const response = await MLApiClient.put(`/items/${itemId}`, updates, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });

            // Update local database immediately
            if (response.data) {
                const dbUpdates: any = {
                    last_synced_at: new Date().toISOString()
                };

                if (updates.title) dbUpdates.title = updates.title;
                if (updates.price) dbUpdates.price = updates.price;
                if (updates.available_quantity !== undefined) dbUpdates.available_quantity = updates.available_quantity;
                if (updates.status) dbUpdates.status = updates.status;

                await supabase
                    .from('ml_listings')
                    .update(dbUpdates)
                    .eq('item_id', itemId)
                    .eq('owner_id', ownerId);

                console.log(`[MLListingService] Local database updated for ${itemId} with:`, JSON.stringify(dbUpdates));
            }

            return { success: true, item: response.data };
        } catch (error: any) {
            console.error("[MLListingService] Erro ao editar item:", error.response?.data || error.message);
            throw error;
        }
    }

    /**
     * Sincroniza os anúncios do Mercado Livre para a tabela local ml_listings
     */
    static async syncListings(userId: string, ownerId: string) {
        const lockKey = `listings-sync:${ownerId}`;
        const leaseSeconds = Math.min(300, Math.max(30, Number(process.env.LISTINGS_SYNC_LEASE_SECONDS) || 90));
        const lease = await LockService.acquireLease(lockKey, leaseSeconds);

        if (!lease) {
            const currentItems = await this.getListingsFromDb(ownerId);
            console.log(`[MLListingService] Sincronizacao ja ativa para ${ownerId}; reutilizando estado atual.`);
            return { count: currentItems.length, alreadyRunning: true };
        }

        const renewal = setInterval(() => {
            void LockService.renewLease(lease, leaseSeconds).then((renewed) => {
                if (!renewed) console.error(`[MLListingService] Lease de sincronizacao perdido para ${ownerId}.`);
            }).catch((error: any) => {
                console.error(`[MLListingService] Falha ao renovar lease de sincronizacao para ${ownerId}:`, error.message);
            });
        }, Math.max(10_000, Math.floor(leaseSeconds * 1_000 / 3)));
        renewal.unref();

        try {
            const result = await this.performListingsSync(userId, ownerId);
            return { ...result, alreadyRunning: false };
        } finally {
            clearInterval(renewal);
            try {
                await LockService.releaseLease(lease);
            } catch (error: any) {
                console.error(`[MLListingService] Falha ao liberar lock de sincronizacao para ${ownerId}:`, error.message);
            }
        }
    }

    private static async performListingsSync(userId: string, ownerId: string) {
        console.log(`[MLListingService] 🔄 Iniciando sincronização completa de anúncios para ${ownerId}`);
        const { logSystemEvent } = await import("../utils/logger");
        await logSystemEvent('info', `Iniciando sincronização de anúncios para conta ${ownerId}`, { ownerId });

        await this.updateSyncStatus(ownerId, 'syncing', 5);
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);

        const statuses = ['active', 'paused', 'closed', 'under_review', 'inactive', 'payment_required'];
        let allItemIdsSet = new Set<string>();
        let totalExpected = 0;
        let discoveryComplete = true;

        for (const status of statuses) {
            console.log(`[MLListingService] Buscando IDs com status: ${status}...`);

            try {
                const discovery = await discoverListingIdsForStatus({
                    status,
                    fetchPage: async (params) => {
                        const response = await MLApiClient.get(`/users/${mlUserId}/items/search`, {
                            params,
                            headers: { Authorization: `Bearer ${accessToken}` }
                        });
                        return response.data;
                    },
                    log: (message) => console.log(`[MLListingService] ${message}`)
                });

                totalExpected += discovery.totalExpected;
                discovery.ids.forEach(id => allItemIdsSet.add(id));
            } catch (err: any) {
                console.error(`[MLListingService] Erro ao buscar IDs (${status}):`, err.response?.data || err.message);
                discoveryComplete = false;
            }
        }

        const allItemIds = Array.from(allItemIdsSet);

        if (!discoveryComplete) {
            throw new Error('A descoberta de anúncios no Mercado Livre foi incompleta; o banco local foi preservado e o job será repetido.');
        }

        if (allItemIds.length === 0) {
            console.log(`[MLListingService] ⚠️ Nenhum anúncio encontrado para sincronizar (Esperados: ${totalExpected}).`);
            // Mesmo se não houver anúncios no ML, devemos limpar o banco local para esta conta
            const { error: clearError } = await supabase
                .from('ml_listings')
                .delete()
                .eq('owner_id', ownerId);
            
            if (clearError) console.error("[MLListingService] Erro ao limpar banco vazio:", clearError.message);
            
            await this.updateSyncStatus(ownerId, 'completed', 100);
            setTimeout(() => this.updateSyncStatus(ownerId, 'idle', 0), 2000);
            return { count: 0 };
        }

        await this.updateSyncStatus(ownerId, 'syncing', 30);
        console.log(`[MLListingService] 📦 Detalhando ${allItemIds.length} anúncios reais (Estimativa inicial total: ${totalExpected})`);

        const batchSize = 20;
        let syncedCount = 0;
        let failedBatchCount = 0;

        for (let i = 0; i < allItemIds.length; i += batchSize) {
            const batchIds = allItemIds.slice(i, i + batchSize).join(',');
            try {
                const detailsResponse = await MLApiClient.get(
                    `/items?ids=${batchIds}&include_attributes=all`,
                    { headers: { Authorization: `Bearer ${accessToken}` } }
                );

                const itemBodies = detailsResponse.data
                    .filter((wrapper: any) => wrapper.body && wrapper.body.id)
                    .map((wrapper: any) => wrapper.body);

                if (itemBodies.length === 0) continue;

                // Buscar preços promocionais (Menor preço das campanhas) em paralelo para o lote
                const currentBatchIds = itemBodies.map((b: any) => b.id);
                const { MLPriceService } = await import("./mlPriceService.js");
                const promoPrices = await MLPriceService.getMultipleItemPrices(userId, ownerId, currentBatchIds);
                const priceMap = new Map(promoPrices.filter(p => p.price !== null).map(p => [p.item_id, p.price]));

                const items = itemBodies.map((item: any) => {
                    let resolvedSku = '';
                    if (item.variations && item.variations.length > 0) {
                        for (const variation of item.variations) {
                            if (variation.attributes && Array.isArray(variation.attributes)) {
                                const skuAttr = variation.attributes.find((a: any) => a.id === 'SELLER_SKU');
                                if (skuAttr?.value_name) {
                                    resolvedSku = skuAttr.value_name;
                                    break;
                                }
                            }
                        }
                    } else {
                        const attrs: any[] = Array.isArray(item.attributes) ? item.attributes : [];
                        const skuAttr = attrs.find(
                            (a) =>
                                a?.id?.toUpperCase?.() === 'SELLER_SKU' ||
                                a?.name?.toUpperCase?.() === 'SKU'
                        );
                        resolvedSku = skuAttr?.value_name || (Array.isArray(skuAttr?.values) ? skuAttr.values[0]?.name : undefined) || item.seller_custom_field || '';
                    }

                    // Usar o menor preço da campanha encontrada, caso contrário usa o preço base
                    const lowestPrice = priceMap.get(item.id) || item.price;

                    return {
                        owner_id: ownerId,
                        item_id: item.id,
                        title: item.title,
                        price: lowestPrice,
                        available_quantity: item.available_quantity || 0,
                        status: item.status,
                        permalink: item.permalink,
                        thumbnail: item.thumbnail,
                        catalog_listing: item.catalog_listing || false,
                        shipping_mode: item.shipping?.mode || null,
                        logistic_type: item.shipping?.logistic_type || null,
                        sku: resolvedSku || null,
                        date_created: item.date_created,
                        last_synced_at: new Date().toISOString()
                    };
                });

                if (items.length > 0) {
                    const { error } = await supabase
                        .from('ml_listings')
                        .upsert(items, { onConflict: 'item_id,owner_id' });

                    if (error) throw error;
                    syncedCount += items.length;
                    const progress = 30 + Math.floor((syncedCount / allItemIds.length) * 40); // 30% a 70%
                    await this.updateSyncStatus(ownerId, 'syncing', progress);
                }
                const remainingCount = allItemIds.length - syncedCount;
                const progressMsg = `Sincronizados ${syncedCount}/${allItemIds.length} anúncios para ${ownerId}. Faltam ${remainingCount} itens...`;
                console.log(`[MLListingService] ${progressMsg}`);

                // Enviar para log de sistema para aparecer no Dashboard Admin
                await logSystemEvent('info', progressMsg, { ownerId, syncedCount, total: allItemIds.length });

                if (allItemIds.length > 100) {
                    await new Promise(r => setTimeout(r, 100));
                }
            } catch (err: any) {
                failedBatchCount += 1;
                console.error(`[MLListingService] Erro ao sincronizar lote:`, err.message);
            }
        }

        if (failedBatchCount > 0) {
            throw new Error(`${failedBatchCount} lote(s) de anúncios não foram persistidos; a faxina foi cancelada e o job será repetido.`);
        }

        // --- ETAPA DE FAXINA (CLEANUP) ---
        // Remove somente IDs que comprovadamente não foram devolvidos pelo ML.
        // A duração da sincronização não pode definir se um anúncio é órfão.
        try {
            console.log(`[MLListingService] 🧹 Iniciando faxina de anúncios órfãos para ${ownerId}...`);

            if (!discoveryComplete) {
                console.warn(`[MLListingService] Faxina ignorada para ${ownerId}: a descoberta de IDs no ML foi incompleta.`);
            } else {
                const persistedIds: string[] = [];
                const dbPageSize = 1000;

                for (let from = 0; ; from += dbPageSize) {
                    const { data: page, error: dbError } = await supabase
                        .from('ml_listings')
                        .select('item_id')
                        .eq('owner_id', ownerId)
                        .order('item_id', { ascending: true })
                        .range(from, from + dbPageSize - 1);

                    if (dbError) throw dbError;
                    persistedIds.push(...(page || []).map((item) => item.item_id));
                    if (!page || page.length < dbPageSize) break;
                }

                const { findOrphanListingIds } = await import('./listingSyncCleanup');
                const idsToRemove = findOrphanListingIds(persistedIds, allItemIdsSet);

                if (idsToRemove.length === 0) {
                    console.log(`[MLListingService] ✨ Nenhum anúncio órfão encontrado.`);
                } else {
                    console.log(`[MLListingService] 🗑️ Removendo ${idsToRemove.length} anúncios órfãos (antigos e não encontrados no ML).`);

                    const deleteBatchSize = 100;
                    for (let i = 0; i < idsToRemove.length; i += deleteBatchSize) {
                        const { error: deleteError } = await supabase
                            .from('ml_listings')
                            .delete()
                            .in('item_id', idsToRemove.slice(i, i + deleteBatchSize))
                            .eq('owner_id', ownerId);

                        if (deleteError) throw deleteError;
                    }

                    await logSystemEvent('info', `Faxina concluída: ${idsToRemove.length} anúncios antigos removidos por estarem inativos no ML.`, { ownerId, removedCount: idsToRemove.length });
                }
            }
        } catch (cleanupErr: any) {
            console.error(`[MLListingService] Erro durante a fase de faxina:`, cleanupErr.message);
        }

        console.log(`[MLListingService] ✅ Camada 1 concluída para ${ownerId}. Foram ${syncedCount} itens sincronizados.`);
        await logSystemEvent('info', `Sincronização de anúncios concluída para conta ${ownerId}`, { ownerId, syncedCount });

        // IMPORTANTE: Marca como completo IMEDIATAMENTE após a Camada 1.
        // Isso evita que o frontend fique travado no "Loading Loop" se a Camada 2 (Saúde) demorar ou for morta pelo Vercel.
        await this.updateSyncStatus(ownerId, 'completed', 100);

        // --- ETAPA 2: CAMADA DE SAÚDE (Análise de Qualidade e Melhorias ML) ---
        // Apenas itens elegíveis com cache ausente/vencido entram na fila durável.
        try {
            const healthCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
            const eligibleHealthItems: Array<{ item_id: string }> = [];
            const databasePageSize = 1000;
            for (let from = 0; ; from += databasePageSize) {
                const { data, error } = await supabase
                    .from('ml_listings')
                    .select('item_id')
                    .eq('owner_id', ownerId)
                    .eq('status', 'active')
                    .eq('catalog_listing', false)
                    .range(from, from + databasePageSize - 1);

                if (error) throw error;
                eligibleHealthItems.push(...(data || []));
                if (!data || data.length < databasePageSize) break;
            }

            const eligibleHealthIds = (eligibleHealthItems || []).map((item) => item.item_id);
            let freshHealthIds = new Set<string>();
            if (eligibleHealthIds.length > 0) {
                const freshHealth: any[] = [];
                for (let from = 0; ; from += databasePageSize) {
                    const { data, error } = await supabase
                        .from('ml_item_health_cache')
                        .select('item_id, experience_color, experience_value, experience_summary')
                        .eq('owner_id', ownerId)
                        .gte('last_updated', healthCutoff)
                        .range(from, from + databasePageSize - 1);

                    if (error) throw error;
                    freshHealth.push(...(data || []));
                    if (!data || data.length < databasePageSize) break;
                }
                freshHealthIds = new Set(freshHealth
                    .filter((item) => !(
                        item.experience_color === 'gray'
                        && Number(item.experience_value) === 0
                        && item.experience_summary === 'Sem problemas'
                    ))
                    .map((item) => item.item_id));
            }

            const staleHealthIds = eligibleHealthIds.filter((itemId) => !freshHealthIds.has(itemId));
            const { getHealthRefreshQueue } = await import("../queues/healthQueue");
            const queue = getHealthRefreshQueue();
            if (staleHealthIds.length > 0) {
                const healthBatchSize = 50;
                const healthDate = new Date().toISOString().slice(0, 10);
                for (let i = 0; i < staleHealthIds.length; i += healthBatchSize) {
                    const batch = staleHealthIds.slice(i, i + healthBatchSize);
                    await queue.add(`sync-health-${ownerId}-${i}`, {
                        ownerId,
                        itemIds: batch,
                        source: 'listing_sync',
                    }, {
                        jobId: `sync-health-v2-${ownerId}-${healthDate}-${i}`,
                    });
                }
                console.log(`[MLListingService] 🚀 Camada 2: ${staleHealthIds.length}/${eligibleHealthIds.length} itens vencidos enfileirados para ${ownerId}.`);
            } else {
                console.log(`[MLListingService] ✅ Camada 2: cache de Health atualizado para os ${eligibleHealthIds.length} itens elegíveis de ${ownerId}.`);
            }
        } catch (err: any) {
            console.error(`[MLListingService] Não foi possível enfileirar a Camada 2 de Health para ${ownerId}:`, err.message);
            await logSystemEvent('error', `Falha ao enfileirar Health para conta ${ownerId}`, {
                ownerId,
                error: err.message,
            });
        }

        // Retorna para IDLE após 5 segundos
        setTimeout(() => this.updateSyncStatus(ownerId, 'idle', 0), 5000);

        return { count: syncedCount };
    }

    static async syncHealth(userId: string, ownerId: string) {
        console.log(`[MLListingService] 🏥 Analisando saúde dos anúncios para ${ownerId}...`);

        // Nota: Não chamamos updateSyncStatus para 'syncing' aqui se rodar em background 
        // para dar por encerrado o fluxo principal no frontend.
        // O progresso da saúde agora é enriquecimento em background.

        const { logSystemEvent } = await import("../utils/logger");
        await logSystemEvent('info', `Iniciando sincronização de saúde/performance em background para conta ${ownerId}`, { ownerId });

        const { data: eligibleItems, error } = await supabase
            .from('ml_listings')
            .select('item_id, catalog_listing, status')
            .eq('owner_id', ownerId)
            .eq('status', 'active')
            .eq('catalog_listing', false);

        if (error) {
            console.error(`[MLListingService] Erro ao buscar itens para saúde:`, error.message);
            return;
        }

        if (!eligibleItems || eligibleItems.length === 0) {
            console.log(`[MLListingService] ℹ️ Nenhum item qualificado para saúde encontrado.`);
            return;
        }

        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const batchSize = 5;

        try {
            for (let i = 0; i < eligibleItems.length; i += batchSize) {
                const batch = eligibleItems.slice(i, i + batchSize);

                const results = await Promise.all(batch.map(async (item) => {
                    try {
                        const perfResp = await MLApiClient.get(`/item/${item.item_id}/performance`, {
                            headers: { Authorization: `Bearer ${accessToken}` }
                        }).catch(err => {
                            if (err.response?.status === 400) return { data: null };
                            throw err;
                        });

                        const expResp = await MLApiClient.get(`/reputation/items/${item.item_id}/purchase_experience/integrators`, {
                            headers: { Authorization: `Bearer ${accessToken}` }
                        }).catch(err => {
                            if (err.response?.status === 400) return { data: null };
                            throw err;
                        });

                        const perf = perfResp?.data;
                        const exp = expResp?.data;

                        if (!perf && !exp) return null;

                        return {
                            item_id: item.item_id,
                            owner_id: ownerId,
                            health_score: perf?.score || 0,
                            health_level: perf?.level_wording || perf?.level || 'Básica',
                            health_pending_titles: (perf?.buckets || []).flatMap((b: any) =>
                                (b.variables || []).filter((v: any) => v.status !== 'COMPLETED').map((v: any) => {
                                    const title = v.title;
                                    const firstRuleWithLink = (v.rules || []).find((r: any) => r.status !== 'COMPLETED' && r.wordings?.link);
                                    const link = firstRuleWithLink ? firstRuleWithLink.wordings.link : null;
                                    return JSON.stringify({ title, link });
                                })
                            ),
                            experience_color: exp?.reputation?.color || 'gray',
                            experience_value: exp?.reputation?.value || 0,
                            experience_summary: exp?.metrics_details?.problems?.[0]?.level_three?.title?.text || exp?.title?.text || 'Sem problemas',
                            last_updated: new Date().toISOString()
                        };
                    } catch (e: any) {
                        console.error(`[MLListingService] Erro ao processar item ${item.item_id}:`, e.message);
                        return null;
                    }
                }));

                const validResults = results.filter(Boolean);
                if (validResults.length > 0) {
                    await supabase.from('ml_item_health_cache').upsert(validResults, { onConflict: 'item_id,owner_id' });
                }

                const healthProgress = 75 + Math.floor((Math.min(i + batchSize, eligibleItems.length) / eligibleItems.length) * 25);

                const remainingHealth = eligibleItems.length - Math.min(i + batchSize, eligibleItems.length);
                const healthMsg = `Processando saúde para ${ownerId}: ${Math.min(i + batchSize, eligibleItems.length)}/${eligibleItems.length}. Faltam ${remainingHealth}.`;
                await logSystemEvent('info', healthMsg, { ownerId });

                if (i + batchSize < eligibleItems.length) {
                    await new Promise(r => setTimeout(r, 600)); // Delay um pouco maior para evitar Rate Limit
                }
            }

            console.log(`[MLListingService] ✅ Camada 2 concluída para ${ownerId}.`);
            await logSystemEvent('info', `Sincronização de saúde concluída para conta ${ownerId}`, { ownerId });
            await this.updateSyncStatus(ownerId, 'completed', 100);
        } catch (err: any) {
            console.error(`[MLListingService] Erro fatal na sincronização de saúde:`, err.message);
            await logSystemEvent('error', `Erro crítico na sincronização de saúde para ${ownerId}: ${err.message}`, { ownerId });
            await this.updateSyncStatus(ownerId, 'error', 0);
        } finally {
            // Retorna para idle após 5 segundos independente de erro ou sucesso
            setTimeout(() => this.updateSyncStatus(ownerId, 'idle', 0), 5000);
        }
    }

    static async getListingsPage(ownerId: string, page: number, pageSize: number = 50, search: string = '') {
        const safePage = Math.max(1, Math.trunc(page));
        const safePageSize = Math.min(50, Math.max(1, Math.trunc(pageSize)));
        const from = (safePage - 1) * safePageSize;
        let query = supabase
            .from('ml_listings')
            .select('*', { count: 'exact' })
            .eq('owner_id', ownerId)
            .order('display_status_priority', { ascending: true })
            .order('last_synced_at', { ascending: false });

        const safeSearch = search.trim().replace(/[^a-zA-Z0-9À-ÿ _-]/g, ' ').trim();
        if (safeSearch) {
            query = query.or(
                `item_id.ilike.%${safeSearch}%,sku.ilike.%${safeSearch}%,title.ilike.%${safeSearch}%`
            );
        }

        const { data, error, count } = await query
            .range(from, from + safePageSize - 1);

        if (error) throw error;

        const items = (data || []).map(item => ({
            id: item.item_id,
            title: item.title,
            price: item.price,
            available_quantity: item.available_quantity,
            status: item.status,
            permalink: item.permalink,
            thumbnail: item.thumbnail,
            catalog_listing: item.catalog_listing,
            shipping_mode: item.shipping_mode,
            logistic_type: item.logistic_type,
            sku: item.sku,
            date_created: item.date_created,
            last_synced_at: item.last_synced_at
        }));
        const total = count || 0;

        return {
            items,
            pagination: {
                page: safePage,
                page_size: safePageSize,
                total,
                total_pages: Math.max(1, Math.ceil(total / safePageSize))
            }
        };
    }

    static async getListingsFromDb(ownerId: string) {
        const { data, error } = await supabase
            .from('ml_listings')
            .select('*')
            .eq('owner_id', ownerId)
            .order('display_status_priority', { ascending: true })
            .order('last_synced_at', { ascending: false });

        if (error) {
            console.error("[MLListingService] Erro ao buscar anúncios do BD:", error.message);
            throw error;
        }

        return data.map(item => ({
            id: item.item_id,
            title: item.title,
            price: item.price,
            available_quantity: item.available_quantity,
            status: item.status,
            permalink: item.permalink,
            thumbnail: item.thumbnail,
            catalog_listing: item.catalog_listing,
            shipping_mode: item.shipping_mode,
            logistic_type: item.logistic_type,
            sku: item.sku,
            date_created: item.date_created,
            last_synced_at: item.last_synced_at
        }));
    }

    // --- PROFISSIONAL CREATION FLOW (FROM ZERO) ---

    static async predictCategory(userId: string, ownerId: string, title: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const response = await MLApiClient.get(`/sites/MLB/domain_discovery/search?q=${encodeURIComponent(title)}`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        return response.data; // Retorna array de categorias sugeridas
    }

    static async getRootCategories(userId: string, ownerId: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const response = await MLApiClient.get('/sites/MLB/categories', {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        return response.data;
    }

    static async getCategory(userId: string, ownerId: string, categoryId: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
        const response = await MLApiClient.get(`/categories/${categoryId}`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        return response.data;
    }

    static async getCategoryAttributes(userId: string, owner_id: string, categoryId: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, owner_id);
        const response = await MLApiClient.get(`/categories/${categoryId}/attributes`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });

        // Filtramos atributos proibidos ou read-only para não poluir o front
        const forbidden = ['PARENT_SKU', 'FAMILY_ID', 'PRODUCT_IDENTIFIER', 'HAZMAT_TRANSPORTABILITY'];
        return (response.data || []).filter((attr: any) => {
            if (attr.tags?.read_only) return false;
            if (forbidden.includes(attr.id)) return false;
            return true;
        });
    }

    static async getCategorySizeGrids(userId: string, owner_id: string, categoryId: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, owner_id);
        try {
            const response = await MLApiClient.get(`/categories/${categoryId}/size_charts`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });
            return response.data;
        } catch (e) {
            return null;
        }
    }

    static async getUserSizeGrids(userId: string, owner_id: string, domain_id: string, attributes?: any[]) {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, owner_id);

        // Garante que o domain_id esteja limpo (sem MLB-) de forma robusta
        let resolvedDomain = domain_id.trim().replace(/^MLB-/i, '').toUpperCase();

        if (/^MLB\d+$/i.test(domain_id) || /^\d+$/.test(domain_id)) {
            try {
                const catResp = await MLApiClient.get(`/categories/${domain_id}`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });
                resolvedDomain = (catResp.data?.domain_id || domain_id).trim().replace(/^MLB-/i, '').toUpperCase();
                console.log(`[MLListingService] domain_id resolvido de ${domain_id} -> ${resolvedDomain}`);
            } catch (e) {
                console.warn(`[MLListingService] Nao foi possivel resolver domain para ${domain_id}, usando como está.`);
            }
        }

        console.log(`[MLListingService] Buscando tabelas de medidas para o domínio ${resolvedDomain}...`);
        const payload: any = {
            domain_id: resolvedDomain,
            site_id: "MLB",
            seller_id: Number(mlUserId),
        };

        if (attributes && attributes.length > 0) {
            // SEGUE ESTRITAMENTE O DOC buscar.grid.md (Linha 825)
            // O endpoint /catalog/charts/search EXIGE o array 'values'
            payload.attributes = attributes.map((attr: any) => {
                const val = attr.values?.[0] || {};

                // Monta o objeto de valor conforme o doc
                const valueObj: any = {};
                if (val.id || attr.value_id) valueObj.id = String(val.id || attr.value_id);
                if (val.name || attr.value_name) valueObj.name = val.name || attr.value_name;

                return {
                    id: attr.id,
                    values: [valueObj]
                };
            }).filter((a: any) => a.values[0].id || a.values[0].name);

            console.log(`[MLListingService] Payload de Busca de Tabela:\n`, JSON.stringify(payload, null, 2));
        }

        const response = await MLApiClient.post('/catalog/charts/search?offset=0&limit=100', payload, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });

        if (response.data && response.data.charts) {
            return response.data.charts;
        }
        return [];
    }

    static async uploadPicture(userId: string, ownerId: string, fileBuffer: Buffer, fileName: string, contentType: string) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        const form = new FormData();
        form.append('file', fileBuffer, {
            filename: fileName,
            contentType: contentType
        });

        console.log(`[MLListingService] Subindo imagem para ML: ${fileName} (${contentType})`);

        const response = await MLApiClient.post('https://api.mercadolibre.com/pictures/items/upload', form, {
            headers: {
                ...form.getHeaders(),
                Authorization: `Bearer ${accessToken}`
            }
        });

        return response.data;
    }

    static async createItemFromZero(userId: string, ownerId: string, data: any) {
        // Buscamos o token e o ID do usuário ML real que será usado
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, ownerId);

        // 1. Verificar se o usuário é "User Product Seller" (Novo Fluxo)
        // Buscamos pelo ml_user_id para garantir que pegamos os dados da conta certa
        // A tag retornada pela API do Mercado Livre é a fonte de verdade. Assim,
        // contas ainda no modelo tradicional continuam enviando `title`, enquanto
        // contas já habilitadas mantêm o fluxo de User Products com `family_name`.
        const userResponse = await MLApiClient.get(`/users/${mlUserId}`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        const userTags = Array.isArray(userResponse.data?.tags) ? userResponse.data.tags : [];
        const isUserProductSeller = userTags.includes('user_product_seller');
        const hasVariations = Array.isArray(data.variations) && data.variations.length > 0;

        console.log(`[MLListingService] Conta ML: ${mlUserId}`);
        console.log(`[MLListingService] Identificando fluxo: ${isUserProductSeller ? 'NOVO (UP)' : 'ANTIGO'}. Variações: ${hasVariations}`);

        // --- FLUXO 1: NOVO MODELO (UM POST POR VARIAÇÃO) ---
        if (isUserProductSeller && hasVariations) {
            console.log(`[MLListingService] Iniciando publicação no NOVO FLUXO (Loop de itens independentes)`);
            const familyName = data.title || data.family_name;
            const results: any[] = [];

            for (const variation of data.variations) {
                try {
                    const sku = variation.attributes?.find((a: any) => a.id === 'SELLER_SKU')?.value_name ||
                        variation.attributes?.find((a: any) => a.id === 'GTIN')?.value_name || 'N/A';

                    console.log(`[MLListingService] Publicando variação SKU: ${sku}`);

                    // Montar Payload Independente (conforme docs/novo.fluxo.subir.anuncio.md)
                    const itemPayload: any = {
                        family_name: familyName,
                        category_id: data.category_id,
                        price: variation.price,
                        available_quantity: variation.available_quantity,
                        condition: data.condition,
                        currency_id: data.currency_id,
                        buying_mode: "buy_it_now",
                        listing_type_id: data.listing_type_id,
                        listing_source: data.listing_source,
                        sale_terms: data.sale_terms,
                        shipping: data.shipping,
                        seller_custom_field: sku !== 'N/A' ? sku : undefined,
                        pictures: (variation.picture_ids || []).map((id: string) => ({ id })),
                        attributes: this.sanitizePayloadAttributes(Array.from([
                            ...(data.attributes || []), // Atributos fixos do Root
                            ...(variation.attribute_combinations || []), // Atributos de eixo (COLOR, SIZE)
                            ...(variation.attributes || []) // Atributos específicos (SKU, GTIN, GRID_ID)
                        ].reduce((map, attr) => {
                            // Deduplicação: Atributos da variação sobrescrevem os do Root
                            map.set(attr.id, attr);
                            return map;
                        }, new Map()).values()))
                    };

                    console.log(`[MLListingService] Payload final da variação:\n`, JSON.stringify(itemPayload, null, 2));

                    const resp = await MLApiClient.post("/items", itemPayload, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    });

                    const newItem = resp.data;

                    // Descrição (obrigatória em cada item independente)
                    if (data.description_text) {
                        await MLApiClient.post(`/items/${newItem.id}/description`, {
                            plain_text: data.description_text
                        }, { headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => { });
                    }

                    // Salvar no Banco Individualmente
                    const localPersistence = await this.persistItemToDb(ownerId, newItem, sku);

                    results.push({
                        success: true,
                        item_id: newItem.id,
                        sku: sku,
                        permalink: newItem.permalink,
                        title: familyName,
                        local_persistence: localPersistence,
                    });

                    // Scaling (Escala Imediata - Agora usando Payload em Memória)
                    if (data.scaling && data.scaling.quantity > 0) {
                        console.log(`[MLListingService] Iniciando escala de ${data.scaling.quantity} cópias para o item ${newItem.id}`);
                        for (let i = 0; i < data.scaling.quantity; i++) {
                            try {
                                const scalingItem = data.scaling.items?.[i] || {};
                                const scaledPayload = this.clonePayloadForScaling(itemPayload, scalingItem);
                                
                                console.log(`[MLListingService] Enviando cópia ${i + 1} para ML...`);
                                const dupResp = await MLApiClient.post("/items", scaledPayload, {
                                    headers: { Authorization: `Bearer ${accessToken}` }
                                });
                                
                                const dupItem = dupResp.data;

                                // Descrição da cópia
                                if (data.description_text) {
                                    await MLApiClient.post(`/items/${dupItem.id}/description`, {
                                        plain_text: data.description_text
                                    }, { headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => { });
                                }

                                // Salvar cópia no banco
                                const dupSku = scalingItem.custom_sku || scalingItem.sku || sku;
                                const duplicatePersistence = await this.persistItemToDb(ownerId, dupItem, dupSku);

                                results.push({
                                    success: true,
                                    item_id: dupItem.id,
                                    sku: dupSku,
                                    permalink: dupItem.permalink,
                                    title: dupItem.title,
                                    is_duplicate: true,
                                    local_persistence: duplicatePersistence,
                                });
                            } catch (e: any) {
                                console.error(`[MLListingService] Erro ao escalar cópia independente ${i + 1}:`, e.response?.data || e.message);
                                results.push({
                                    success: false,
                                    error: e.response?.data || { message: e.message },
                                    sku: data.scaling.items?.[i]?.custom_sku || data.scaling.items?.[i]?.sku || sku,
                                    title: data.scaling.items?.[i]?.title || familyName,
                                    is_duplicate: true
                                });
                            }
                        }
                    }

                } catch (err: any) {
                    const mlError = err.response?.data || { message: err.message };
                    console.error(`[MLListingService] Erro na variação:`, mlError);
                    results.push({
                        success: false,
                        error: mlError,
                        sku: variation.attributes?.find((a: any) => a.id === 'SELLER_SKU')?.value_name
                    });
                }
            }

            return { success: true, mode: 'new_flow', results };
        }

        // --- FLUXO 2: MODELO ANTIGO OU ITEM SIMPLES ---
        let createResp;
        const { scaling, description_text, ...itemPayload } = data;

        // Deduplicação de atributos antes de prosseguir
        if (itemPayload.attributes && Array.isArray(itemPayload.attributes)) {
            const attrMap = new Map();
            itemPayload.attributes.forEach((a: any) => attrMap.set(a.id, a));
            itemPayload.attributes = Array.from(attrMap.values());
        }

        let currentPayload: any = { ...itemPayload };
        if (currentPayload.attributes) {
            currentPayload.attributes = this.sanitizePayloadAttributes(currentPayload.attributes);
        }

        if (!isUserProductSeller) {
            currentPayload = normalizeTraditionalVariationPayload(currentPayload);

            if (hasVariations) {
                // Log curto: a Vercel corta a linha do payload completo antes das variações.
                console.log(`[MLListingService] Atributos por lista (Fluxo Tradicional):`, JSON.stringify(summarizeVariationPayloadAttributes(currentPayload)));

                const combinationProblems = findVariationCombinationProblems(currentPayload);
                if (combinationProblems.length > 0) {
                    console.error(`[MLListingService] Variações recusadas antes do envio ao ML:`, combinationProblems);
                    const validationError: any = new Error(combinationProblems[0]);
                    validationError.response = {
                        status: 400,
                        data: {
                            message: combinationProblems.join(' '),
                            error: 'variation_validation_error',
                            status: 400,
                            cause: combinationProblems.map(message => ({
                                type: 'error',
                                code: 'item.variations.invalid',
                                message
                            }))
                        }
                    };
                    throw validationError;
                }
            }

            const finalTitle = currentPayload.title || currentPayload.family_name;
            currentPayload.title = finalTitle;
            delete currentPayload.family_name;
        } else {
            const initialTitle = currentPayload.title || currentPayload.family_name;
            if (initialTitle) {
                currentPayload.family_name = initialTitle;
                delete currentPayload.title;
            }
        }

        let lastError: any = null;

        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                console.log(`[MLListingService] Tentativa ${attempt + 1} - Usando: ${currentPayload.title ? 'title' : 'family_name'}`);

                if (attempt === 0) {
                    console.log(`[MLListingService] Payload Enviado (Fluxo Tradicional):\n`, JSON.stringify(currentPayload, null, 2));
                }

                createResp = await MLApiClient.post("/items", currentPayload, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });
                lastError = null;
                break;
            } catch (err: any) {
                lastError = err;
                const errorData = err.response?.data || {};
                const causes = errorData.cause || [];
                const errorBody = JSON.stringify(errorData).toLowerCase();
                let corrected = false;

                if (attempt === 0) {
                    console.error(`[MLListingService] Detalhe do Erro na Tentativa 1:`, JSON.stringify(errorData, null, 2));

                    if (hasVariations) {
                        console.error('[MLListingService] Erro com variações detectado no fluxo antigo.');
                    }

                    const isNameError = errorBody.includes("title") || errorBody.includes("family_name") || errorData.message?.includes("invalid_fields");
                    if (isNameError) {
                        const toggleValue = currentPayload.family_name || currentPayload.title;
                        if (currentPayload.family_name) {
                            currentPayload.title = toggleValue;
                            delete currentPayload.family_name;
                        } else {
                            currentPayload.family_name = toggleValue;
                            delete currentPayload.title;
                        }
                        corrected = true;
                        console.log("[MLListingService] Ajustando campo de nome para fallback simples...");
                    }
                }

                if (!corrected) {
                    const invalidAttrs = causes
                        .filter((c: any) => c.code?.includes("invalid") || c.message?.includes("not valid"))
                        .map((c: any) => c.message.match(/Attribute \[([A-Z_]+)\]/)?.[1])
                        .filter((id: string) => id && !['SIZE', 'SIZE_GRID_ID', 'SIZE_GRID_ROW_ID', 'COLOR'].includes(id));

                    if (invalidAttrs.length > 0) {
                        currentPayload.attributes = currentPayload.attributes.filter((a: any) => !invalidAttrs.includes(a.id));
                        corrected = true;
                        console.log(`[MLListingService] Removendo atributos inválidos: ${invalidAttrs.join(", ")}`);
                    }
                }

                if (!corrected) {
                    // GTIN obrigatório ausente (categorias que exigem código universal).
                    // Gera um GTIN-13 válido com o mesmo mecanismo dos fluxos de variação/duplicação,
                    // de modo que o create-zero se auto-cure tanto no botão manual quanto na automação.
                    const precisaGtin = causes.some((c: any) =>
                        (c.code === 'item.attribute.missing_conditional_required' || /required/i.test(c.code || '')) &&
                        /\bGTIN\b/.test(c.message || c.references?.join(' ') || ''));
                    const jaTemGtin = (currentPayload.attributes || []).some((a: any) => a.id === 'GTIN' || a.id === 'EAN');
                    if (precisaGtin && !jaTemGtin) {
                        currentPayload.attributes = currentPayload.attributes || [];
                        currentPayload.attributes.push({ id: 'GTIN', value_name: this.generateGTIN13() });
                        corrected = true;
                        console.log('[MLListingService] GTIN obrigatório ausente — gerando GTIN-13 automaticamente.');
                    }
                }

                if (!corrected) break;
            }
        }

        if (lastError) throw lastError;

        const newItem = createResp.data;

        // Pós-Processo: Descrição
        if (data.description_text) {
            await MLApiClient.post(`/items/${newItem.id}/description`, {
                plain_text: data.description_text
            }, { headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => { });
        }

        // Salvar no Banco Local
        const localPersistence = await this.persistItemToDb(ownerId, newItem, data.seller_custom_field);

        const results: any[] = [{
            success: true,
            item_id: newItem.id,
            sku: data.seller_custom_field || '',
            permalink: newItem.permalink,
            title: newItem.title,
            local_persistence: localPersistence,
        }];

        // Scaling (Escala Imediata - Usando Payload em Memória)
        if (data.scaling && data.scaling.quantity > 0) {
            console.log(`[MLListingService] Iniciando escala tradicional de ${data.scaling.quantity} cópias para o item ${newItem.id}`);
            for (let i = 0; i < data.scaling.quantity; i++) {
                try {
                    const scalingItem = data.scaling.items?.[i] || {};
                    const scaledPayload = this.clonePayloadForScaling(currentPayload, scalingItem);

                    console.log(`[MLListingService] Enviando cópia tradicional ${i + 1} para ML...`);
                    const dupResp = await MLApiClient.post("/items", scaledPayload, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    });

                    const dupItem = dupResp.data;

                    // Pós-Processo: Descrição da cópia
                    if (data.description_text) {
                        await MLApiClient.post(`/items/${dupItem.id}/description`, {
                            plain_text: data.description_text
                        }, { headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => { });
                    }

                    // Salvar no Banco Local
                    const dupSku = scalingItem.custom_sku || scalingItem.sku || data.seller_custom_field || '';
                    const duplicatePersistence = await this.persistItemToDb(ownerId, dupItem, dupSku);

                    results.push({
                        success: true,
                        item_id: dupItem.id,
                        sku: dupSku,
                        permalink: dupItem.permalink,
                        title: dupItem.title,
                        is_duplicate: true,
                        local_persistence: duplicatePersistence,
                    });
                } catch (e: any) {
                    console.error(`[MLListingService] Erro ao escalar cópia ${i + 1}:`, e.response?.data || e.message);
                    results.push({
                        success: false,
                        error: e.response?.data || { message: e.message },
                        sku: data.scaling.items?.[i]?.custom_sku || data.scaling.items?.[i]?.sku || data.seller_custom_field || '',
                        title: data.scaling.items?.[i]?.title || newItem.title,
                        is_duplicate: true
                    });
                }
            }
        }

        return { success: true, results };
    }

    /**
     * Helper para persistir um item recém criado no banco de dados local
     */
    /**
     * Mesma regra da sincronização completa (performListingsSync): com variações,
     * o SKU é o SELLER_SKU da primeira variação que tiver; sem variações, o
     * SELLER_SKU dos atributos do item. Só é usado quando não veio SKU explícito.
     */
    private static resolveItemSkuFromAttributes(item: any): string {
        if (Array.isArray(item?.variations) && item.variations.length > 0) {
            for (const variation of item.variations) {
                const skuAttr = Array.isArray(variation?.attributes)
                    ? variation.attributes.find((a: any) => a?.id === 'SELLER_SKU')
                    : undefined;
                if (skuAttr?.value_name) return skuAttr.value_name;
                if (variation?.seller_custom_field) return variation.seller_custom_field;
            }
            return '';
        }
        const attrs: any[] = Array.isArray(item?.attributes) ? item.attributes : [];
        const skuAttr = attrs.find((a) => a?.id?.toUpperCase?.() === 'SELLER_SKU' || a?.name?.toUpperCase?.() === 'SKU');
        return skuAttr?.value_name || (Array.isArray(skuAttr?.values) ? skuAttr.values[0]?.name : undefined) || '';
    }

    private static async persistItemToDb(ownerId: string, newItem: any, customSku?: string): Promise<'persisted' | 'queued' | 'failed'> {
        const fallbackThumbnail = newItem.pictures?.[0]?.secure_url || newItem.pictures?.[0]?.url || '';
        const dbItem: LocalListingRow = {
            owner_id: ownerId,
            item_id: newItem.id,
            title: newItem.title || newItem.family_name || null,
            price: newItem.price ?? null,
            available_quantity: newItem.available_quantity ?? 0,
            status: newItem.status || null,
            permalink: newItem.permalink || null,
            thumbnail: newItem.thumbnail || fallbackThumbnail || null,
            catalog_listing: newItem.catalog_listing ?? false,
            shipping_mode: newItem.shipping?.mode || null,
            logistic_type: newItem.shipping?.logistic_type || null,
            sku: customSku || newItem.seller_custom_field || this.resolveItemSkuFromAttributes(newItem) || null,
            date_created: newItem.date_created || new Date().toISOString(),
            last_synced_at: new Date().toISOString(),
        };

        try {
            await ListingPersistenceService.persist(dbItem);
            console.log(`[MLListingService] Anúncio ${newItem.id} confirmado no banco local.`);
            return 'persisted';
        } catch (error: any) {
            console.error(`[MLListingService] Persistência imediata de ${newItem.id} falhou; enfileirando recuperação:`, error.message);
            try {
                await withRetry(() => getListingPersistenceQueue().add('LISTING_PERSISTENCE', { row: dbItem }, {
                    jobId: `${ownerId}-${newItem.id}`,
                }), { attempts: 3, delaysMs: [500, 1_500, 4_000], label: `queue listing ${newItem.id}` });
                return 'queued';
            } catch (queueError: any) {
                console.error(`[MLListingService] Não foi possível enfileirar a persistência de ${newItem.id}:`, queueError.message);
                return 'failed';
            }
        }
    }

    /**
     * Cria uma nova tabela de medidas (Size Chart) no Mercado Livre
     */
    static async createSizeChart(userId: string, ownerId: string, chartData: any) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        // Garante que o domain_id esteja limpo
        if (chartData.domain_id) {
            chartData.domain_id = chartData.domain_id.trim().replace(/^MLB-/i, '').toUpperCase();
        }

        console.log(`[MLListingService] Criando Size Chart para o domínio: ${chartData.domain_id}`);

        const response = await MLApiClient.post('/catalog/charts', chartData, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            }
        });

        return response.data;
    }

    /**
     * Busca a ficha técnica da tabela de medidas para um domínio específico
     */
    static async getChartTechnicalSheet(userId: string, ownerId: string, domainId: string, attributes: any[] = []) {
        const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);

        // Se for um ID de categoria (numérico), tenta resolver para Domain ID primeiro
        let resolvedDomainId = domainId;
        if (/^MLB\d+$/i.test(domainId) || /^\d+$/.test(domainId)) {
            try {
                const catResp = await MLApiClient.get(`/categories/${domainId}`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });
                if (catResp.data?.domain_id) {
                    resolvedDomainId = catResp.data.domain_id;
                    console.log(`[MLListingService] domain_id resolvido de ${domainId} -> ${resolvedDomainId}`);
                }
            } catch (e) {
                console.warn(`[MLListingService] Não foi possível resolver domain para ${domainId}, usando como está.`);
            }
        }

        // Prepara variações do domain_id baseado no resolvido
        const cleanDomain = resolvedDomainId.trim().replace(/^MLB-/i, '').toUpperCase();
        const prefixedDomain = `MLB-${cleanDomain}`;

        // Tentaremos as variações mais comuns de endpoint e domain_id
        // A documentação e a prática variam entre singular/plural e com/sem prefixo
        const variations = [
            { url: '/catalog/charts/technical_spec', domain: prefixedDomain },
            { url: '/catalog/charts/technical_spec', domain: cleanDomain },
            { url: '/catalog/charts/technical_sheets', domain: prefixedDomain },
            { url: '/catalog/charts/technical_sheets', domain: cleanDomain },
            { url: '/catalog/charts/technical_sheet', domain: prefixedDomain },
            { url: '/catalog/charts/technical_sheet', domain: cleanDomain },
        ];

        let lastError: any = null;

        // Tentar primeiro o novo endpoint sugerido na documentação (POST /domains/:id/technical_specs?section=grids)
        try {
            console.log(`[MLListingService] Tentando novo endpoint technical_specs para ${cleanDomain}...`);
            // Filtrar apenas atributos que podem ser relevantes para a ficha técnica (remover metadados)
            const filteredAttrs = attributes.map(a => ({
                id: a.id,
                value_id: a.value_id,
                value_name: a.value_name
            })).filter(a => a.value_id || a.value_name);

            const response = await MLApiClient.post(`https://api.mercadolibre.com/domains/${prefixedDomain}/technical_specs?section=grids`,
                { attributes: filteredAttrs },
                { headers: { Authorization: `Bearer ${accessToken}` } }
            );
            
            if (response.data) {
                console.log(`[MLListingService] Sucesso no novo endpoint technical_specs para ${prefixedDomain}`);
                return response.data;
            }
        } catch (e: any) {
            console.warn(`[MLListingService] Falha no novo endpoint technical_specs (${e.response?.status}), tentando variações legado...`);
        }

        for (const variation of variations) {
            try {
                console.log(`[MLListingService] Tentando ficha técnica legado em ${variation.url} com ${variation.domain}...`);
                const response = await MLApiClient.get(variation.url, {
                    params: {
                        domain_id: variation.domain,
                        site_id: 'MLB'
                    },
                    headers: { Authorization: `Bearer ${accessToken}` }
                });
                
                if (response.data) {
                    console.log(`[MLListingService] Sucesso na ficha técnica: ${variation.url} (${variation.domain})`);
                    return response.data;
                }
            } catch (error: any) {
                lastError = error;
                // Se for erro de autorização ou algo grave, não adianta tentar as outras variações de URL
                if (error.response?.status === 401 || error.response?.status === 403) {
                    break;
                }
                // Continua tentando se for 404 ou 405 (Method Not Allowed)
            }
        }

        console.error(`[MLListingService] Todas as tentativas de buscar ficha técnica falharam para ${domainId}`);
        throw lastError || new Error("Não foi possível encontrar o endpoint de ficha técnica");
    }
}
