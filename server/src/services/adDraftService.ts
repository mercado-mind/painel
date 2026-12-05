import { supabase } from "../config/supabase";
import { MLListingService } from "./mlListingService";
import { scavioProduct } from "./scavioService";
import { isPainelGeneratedField, normName } from "./scavioRules";
import type { NormalizedSpec } from "./scavioRules";

/**
 * Montagem do rascunho de anúncio automático.
 *  - referenceLookup: puxa o anúncio de referência pelo Scavio e junta os atributos preenchíveis
 *    da categoria (mesma fonte da criação de anúncio: MLListingService.getCategoryAttributes),
 *    já pré-preenchidos (valor + value_id) com a ficha do Scavio.
 *  - saveDraft: grava o rascunho confirmado pelo cliente (alimenta a automação).
 */

// Campo que o cliente confere. Espelha o modelo usado na criação de anúncio:
// quando tem `options`, vira dropdown; senão, texto / número+unidade / sim-não.
export type ConfirmField = {
    id: string;
    name: string;
    valueType: string;                 // list | string | number | number_unit | boolean
    options: { id: string; name: string }[];
    allowedUnits: { id: string; name: string }[];
    required: boolean;
    allowOther: boolean;               // aceita valor fora da lista
    value: string;                     // value_name escolhido/pré-preenchido
    valueId: string | null;            // value_id quando veio de uma opção da lista
    fromReference: boolean;
};

/** Monta os campos de conferência a partir dos atributos ricos do ML + a ficha da referência. */
function buildFields(mlAttrs: any[], specs: NormalizedSpec[]): ConfirmField[] {
    const byName = new Map(specs.map((s) => [normName(s.name), s.value]));
    const byId = new Map(specs.filter((s) => s.id).map((s) => [s.id as string, s.value]));

    return mlAttrs
        .filter((a) => !a?.tags?.hidden && !isPainelGeneratedField({ id: a?.id, name: a?.name }))
        .map((a): ConfirmField => {
            const options = Array.isArray(a?.values)
                ? a.values.map((v: any) => ({ id: String(v?.id ?? ""), name: String(v?.name ?? "") })).filter((o: any) => o.name)
                : [];
            const allowedUnits = Array.isArray(a?.allowed_units)
                ? a.allowed_units.map((u: any) => ({ id: String(u?.id ?? ""), name: String(u?.name ?? u?.id ?? "") })).filter((u: any) => u.name)
                : [];
            const valueType: string = a?.value_type || (options.length ? "list" : "string");
            const required = Boolean(a?.tags?.required || a?.tags?.catalog_required || a?.tags?.conditional_required);
            const allowOther = Boolean(a?.tags?.others_allowed) || valueType === "string" || valueType === "number" || valueType === "number_unit";

            const isClosed = (valueType === "list" || valueType === "boolean") && options.length > 0;
            const refValue = byId.get(a.id) ?? byName.get(normName(a.name)) ?? "";
            let value = refValue;
            let valueId: string | null = null;
            if (options.length && refValue) {
                const hit = options.find((o: { id: string; name: string }) => normName(o.name) === normName(refValue));
                if (hit) { value = hit.name; valueId = hit.id || null; }
                else if (isClosed) { value = ""; }   // lista fechada: não guarda valor que o ML não aceita; cliente escolhe.
            }
            return { id: a.id, name: a.name, valueType, options, allowedUnits, required, allowOther, value, valueId, fromReference: Boolean(value) };
        });
}

export async function referenceLookup(userId: string, ownerId: string | undefined, link: string) {
    if (!link?.trim()) throw Object.assign(new Error("Informe o link de referência."), { status: 400 });

    // 1) Scavio: dados do anúncio de referência (aceita o link direto, inclusive /up/).
    const { normalized, raw } = await scavioProduct({ url: link.trim() });

    // Ficha a partir da própria referência (fallback quando a categoria não estiver acessível):
    // toda a ficha técnica do anúncio, menos o que o painel gera sozinho (EAN/GTIN, SKU, Modelo, Linha).
    const fichaDaReferencia: ConfirmField[] = normalized.specs
        .filter((s) => !isPainelGeneratedField(s))
        .map((s) => ({
            id: s.id || `ref:${normName(s.name)}`, name: s.name, valueType: "string", options: [], allowedUnits: [],
            required: false, allowOther: true, value: s.value, valueId: null, fromReference: true,
        }));

    // 2) Atributos preenchíveis da categoria (mesma fonte da criação), pré-preenchidos com a referência.
    let category: { id: string | null; path: string[]; requiredFields: ConfirmField[]; otherFieldsCount: number } = {
        id: normalized.categoryId, path: normalized.categoryPath, requiredFields: fichaDaReferencia, otherFieldsCount: 0,
    };
    if (normalized.categoryId) {
        try {
            const mlAttrs = await MLListingService.getCategoryAttributes(userId, ownerId as string, normalized.categoryId);
            const campos = buildFields(Array.isArray(mlAttrs) ? mlAttrs : [], normalized.specs);
            // Mostra TODOS os atributos preenchíveis da categoria (igual à criação de anúncio manual),
            // pré-preenchidos com a referência — não só os obrigatórios/os que o Scavio trouxe.
            // O cliente preenche o que faltar e marca "Não se aplica" no resto.
            const nomesConhecidos = new Set(campos.map((f) => normName(f.name)));
            const extrasDaReferencia = fichaDaReferencia.filter((f) => !nomesConhecidos.has(normName(f.name)));
            category = {
                id: normalized.categoryId,
                path: normalized.categoryPath,
                requiredFields: [...campos, ...extrasDaReferencia],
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
    confirmedSpecs?: { id?: string | null; name: string; value: string; valueId?: string | null }[];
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
