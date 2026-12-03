import { supabase } from "../config/supabase";
import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";
import { scavioProduct } from "./scavioService";
import { prefillRequiredFields, isPainelGeneratedField, normName } from "./scavioRules";

/**
 * Montagem do rascunho de anúncio automático.
 *  - referenceLookup: puxa o anúncio de referência pelo Scavio e junta os campos OBRIGATÓRIOS
 *    da categoria (API oficial do ML), já pré-preenchidos com as specs do Scavio.
 *  - saveDraft: grava o rascunho confirmado pelo cliente (alimenta a automação).
 */

async function mlToken(userId: string, ownerId?: string): Promise<string> {
    const { accessToken } = await MLTokenService.getValidAccessToken(userId, ownerId);
    return accessToken;
}

async function categoryAttributes(token: string, categoryId: string) {
    const [attrsRes, catRes] = await Promise.all([
        MLApiClient.get(`/categories/${categoryId}/attributes`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
        MLApiClient.get(`/categories/${categoryId}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
    ]);
    const attrs: any[] = Array.isArray(attrsRes?.data) ? attrsRes!.data : [];
    // Atributos preenchíveis da categoria (não escondidos, não somente-leitura) e que o painel NÃO gera sozinho.
    const fields = attrs
        .filter((a) => !a?.tags?.hidden && !a?.tags?.read_only && !isPainelGeneratedField({ id: a?.id, name: a?.name }))
        .map((a) => ({
            id: a.id,
            name: a.name,
            required: Boolean(a?.tags?.required || a?.tags?.catalog_required || a?.tags?.conditional_required),
        }));
    const path = Array.isArray(catRes?.data?.path_from_root) ? catRes!.data.path_from_root.map((c: any) => c.name) : [];
    return { fields, path };
}

export async function referenceLookup(userId: string, ownerId: string | undefined, link: string) {
    if (!link?.trim()) throw Object.assign(new Error("Informe o link de referência."), { status: 400 });

    // 1) Scavio: dados do anúncio de referência (aceita o link direto, inclusive /up/).
    const { normalized, raw } = await scavioProduct({ url: link.trim() });

    // Ficha a partir da própria referência (fallback quando a categoria não estiver acessível):
    // toda a ficha técnica do anúncio, menos o que o painel gera sozinho (EAN/GTIN, SKU, Modelo, Linha).
    const fichaDaReferencia = normalized.specs
        .filter((s) => !isPainelGeneratedField(s))
        .map((s) => ({ id: s.id || `ref:${normName(s.name)}`, name: s.name, value: s.value, fromReference: true, required: false }));

    // 2) Categoria publicada + atributos preenchíveis (API oficial do ML), pré-preenchidos com a referência.
    let category: { id: string | null; path: string[]; requiredFields: any[]; otherFieldsCount: number } = {
        id: normalized.categoryId, path: normalized.categoryPath, requiredFields: fichaDaReferencia, otherFieldsCount: 0,
    };
    if (normalized.categoryId) {
        try {
            const token = await mlToken(userId, ownerId);
            const attrs = await categoryAttributes(token, normalized.categoryId);
            const preenchidos = prefillRequiredFields(attrs.fields, normalized.specs);
            // Mostra para o cliente o que importa: obrigatórios + o que a referência preencheu.
            const paraConferir = preenchidos.filter((f) => f.required || f.fromReference);
            // Garante que specs da referência sem atributo correspondente na categoria também apareçam.
            const idsConhecidos = new Set(preenchidos.map((f) => normName(f.name)));
            const extrasDaReferencia = fichaDaReferencia.filter((f) => !idsConhecidos.has(normName(f.name)));
            category = {
                id: normalized.categoryId,
                path: attrs.path.length ? attrs.path : normalized.categoryPath,
                requiredFields: [...paraConferir, ...extrasDaReferencia],
                otherFieldsCount: 0,
            };
        } catch {
            // Sem token/categoria acessível: segue com a ficha da própria referência.
        }
    }

    return { reference: normalized, raw, category };
}

export type SaveDraftInput = {
    ownerId?: string;
    listId?: string;
    productName: string;
    referenceLink?: string;
    categoryId?: string | null;
    categoryPath?: string[];
    reference?: any;
    scavioRaw?: any;
    confirmedSpecs?: { id?: string | null; name: string; value: string }[];
    dimensions?: { altura?: string; largura?: string; comprimento?: string; peso?: string };
    cost?: number | null;
    stock?: number | null;
    warrantyDays?: number | null;
    flex?: string | null;
    description?: string | null;
    clickupTaskId?: string | null;
};

export async function saveDraft(userId: string, input: SaveDraftInput): Promise<{ id: string }> {
    if (!input.productName?.trim()) throw Object.assign(new Error("Nome do produto é obrigatório."), { status: 400 });
    const { data, error } = await supabase
        .from("ad_drafts")
        .insert({
            owner_id: input.ownerId ?? null,
            created_by: userId,
            list_id: input.listId ?? null,
            clickup_task_id: input.clickupTaskId ?? null,
            product_name: input.productName.trim(),
            reference_link: input.referenceLink ?? null,
            category_id: input.categoryId ?? null,
            category_path: input.categoryPath ?? null,
            reference: input.reference ?? null,
            scavio_raw: input.scavioRaw ?? null,
            confirmed_specs: input.confirmedSpecs ?? [],
            dimensions: input.dimensions ?? null,
            cost: input.cost ?? null,
            stock: input.stock ?? null,
            warranty_days: input.warrantyDays ?? null,
            flex: input.flex ?? null,
            description: input.description ?? null,
            status: "confirmado",
        })
        .select("id")
        .single();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return { id: data!.id };
}
