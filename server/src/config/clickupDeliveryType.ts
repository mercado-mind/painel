/**
 * Campo personalizado "Tipo de entrega" (lista suspensa) do ClickUp, no espaço
 * dos clientes 90137342754. Único lugar com os ids; cada um aceita override por
 * variável de ambiente (lidas na hora do uso).
 *
 * O painel preenche o campo ao CRIAR tarefas em 3 fluxos:
 * - adCreation      → "Criação de anúncio"  (POST /create-task: tarefa pai e subtarefa "Criação de anúncio")
 * - imageGeneration → "Gerar imagem"        (subtarefa "Criação de imagem" do /create-task)
 * - marketResearch  → "Pesquisa de mercado" (POST /create-market-research)
 * - robotFix        → "Correção do robô"    (tarefas [ROBÔ] do robô e da auditoria/outbox)
 * No read model (task_data.custom_fields) o ClickUp devolve o valor como orderindex.
 */
export const DELIVERY_TYPE_DEFAULTS = {
    fieldId: "29cf8521-5f59-49e1-955e-a0d246e2022a",
    options: {
        adCreation: "19ec5e42-984d-421c-aebc-d75621d3af1a",
        marketResearch: "0efc20be-43be-4640-b855-13560086e7ce",
        robotFix: "d71bc76f-39b8-4b51-8b19-46a4f441910b",
        imageGeneration: "43462913-c5a7-4fd5-a5ab-15fd880ddf55", // "Gerar imagem" (orderindex 9)
    },
} as const;

export type DeliveryTypeKind = keyof typeof DELIVERY_TYPE_DEFAULTS.options;

const ENV_OVERRIDES: Record<DeliveryTypeKind, string> = {
    adCreation: "CLICKUP_DELIVERY_TYPE_OPTION_AD_CREATION",
    marketResearch: "CLICKUP_DELIVERY_TYPE_OPTION_MARKET_RESEARCH",
    robotFix: "CLICKUP_DELIVERY_TYPE_OPTION_ROBOT_FIX",
    imageGeneration: "CLICKUP_DELIVERY_TYPE_OPTION_IMAGE",
};

export function deliveryTypeFieldId(env: Record<string, string | undefined> = process.env): string {
    return String(env.CLICKUP_DELIVERY_TYPE_FIELD_ID || "").trim() || DELIVERY_TYPE_DEFAULTS.fieldId;
}

export function deliveryTypeField(kind: DeliveryTypeKind, env: Record<string, string | undefined> = process.env) {
    const value = String(env[ENV_OVERRIDES[kind]] || "").trim() || DELIVERY_TYPE_DEFAULTS.options[kind];
    return { id: deliveryTypeFieldId(env), value };
}

/**
 * Tipo de entrega de cada grupo do robô (opções criadas no ClickUp em 04/11/2026, aprovadas pelo Pedro).
 * Chave = tipo de erro do robô (sem o prefixo QUALITY_) ou da auditoria. Grupo sem tipo próprio cai em "Correção do robô".
 */
export const ROBOT_DELIVERY_OPTIONS: Record<string, { option: string; name: string }> = {
    FULL_INVENTORY_LOW_HEALTH: { option: "e502b111-36f3-466c-9aa9-821e2fdd8007", name: "Correção Robô - Full com saúde baixa" },
    COMPETITION: { option: "8a38cd19-fbdc-46c2-9604-3164c7b0804f", name: "Correção Robô - Perdendo catálogo" },
    CATALOG_ELIGIBILITY: { option: "bf4b8104-5985-45eb-8fa6-b79d07811ead", name: "Correção Robô - Elegível ao catálogo" },
    PRICE_DIVERGENCE: { option: "e38f7080-5db3-4eff-ad8f-684f00d7adfd", name: "Correção Robô - Preço painel × ML" },
    PRICE_TO_WIN_GAP: { option: "ae05fc4d-2ec4-4099-8984-fee18e763f48", name: "Correção Robô - Preço para ganhar catálogo" },
    MODERATION: { option: "573bf5fb-663a-443a-86d1-3d4d383bdde5", name: "Correção Robô - Moderação/Pausado" },
    INCORRECT_CATEGORY: { option: "5c1187bc-b454-48cc-907a-0fbd2f390c00", name: "Correção Robô - Categoria divergente" },
    PURCHASE_EXPERIENCE_ISSUE: { option: "5d2a299d-cdbc-4070-83c2-863014ae6c6c", name: "Correção Robô - Experiência de compra" },
    UP_PROMOTIONS: { option: "950fdf2c-d4eb-4693-a0d9-b3ededbafe45", name: "Correção Robô - Promoções" },
    UP_PRICE: { option: "3d5a6e2b-7e65-479e-b9ea-12ee718d798d", name: "Correção Robô - Preço/Atacado" },
    UP_PICTURES: { option: "a0ee581d-24f6-498c-9d40-e94c535bcbb3", name: "Correção Robô - Imagens" },
    UP_TECHNICAL_SPECIFICATIONS_MAIN: { option: "cd394a50-2bde-4c91-b30c-059cb981e544", name: "Correção Robô - Ficha técnica" },
    UP_GTIN: { option: "c4f8f90f-560c-47b7-9c3d-45e7fa1ea670", name: "Correção Robô - Código universal (GTIN)" },
};
const ROBOT_ALIASES: Record<string, string> = { PRICE_PANEL_VS_ML: "PRICE_DIVERGENCE" };

/** Opção do "Tipo de entrega" para um grupo do robô; sem tipo próprio → "Correção do robô". */
export function robotDeliveryOptionId(errorType: string, env: Record<string, string | undefined> = process.env): string {
    const key = String(errorType || "").replace(/^QUALITY_/, "");
    return ROBOT_DELIVERY_OPTIONS[ROBOT_ALIASES[key] || key]?.option || deliveryTypeField("robotFix", env).value;
}

/** Cópia do payload com o "Tipo de entrega" = esta opção (substitui se já existir). */
export function withDeliveryOption<T extends Record<string, any>>(payload: T, optionId: string, env: Record<string, string | undefined> = process.env): T {
    const fieldId = deliveryTypeFieldId(env);
    const others = Array.isArray(payload.custom_fields) ? payload.custom_fields.filter((item: any) => item?.id !== fieldId) : [];
    return { ...payload, custom_fields: [...others, { id: fieldId, value: optionId }] };
}

/** Cópia do payload com o campo "Tipo de entrega" (substitui se já existir). */
export function withDeliveryType<T extends Record<string, any>>(payload: T, kind: DeliveryTypeKind, env: Record<string, string | undefined> = process.env): T {
    const field = deliveryTypeField(kind, env);
    const others = Array.isArray(payload.custom_fields)
        ? payload.custom_fields.filter((item: any) => item?.id !== field.id)
        : [];
    return { ...payload, custom_fields: [...others, field] };
}

/** Remove o campo "Tipo de entrega" (usado no fallback quando a lista não tem o campo). */
export function withoutDeliveryType<T extends Record<string, any>>(payload: T, env: Record<string, string | undefined> = process.env): T {
    if (!Array.isArray(payload.custom_fields)) return payload;
    const fieldId = deliveryTypeFieldId(env);
    const rest = payload.custom_fields.filter((item: any) => item?.id !== fieldId);
    const copy: any = { ...payload };
    if (rest.length) copy.custom_fields = rest; else delete copy.custom_fields;
    return copy;
}

/** Opções usadas pelas convenções do time (o mapeamento orderindex → option_id usa sempre a lista viva do campo). */
export const DELIVERY_OPTION_IDS = {
    ...DELIVERY_TYPE_DEFAULTS.options,
    conversion: "c745a39e-825e-492b-842b-61543e5284b0",
    advertising: "cd1b1819-1163-43aa-9eae-727f8125a63d",
    other: "becc348a-71f1-4c80-be61-01b6d3c4c8bf",
} as const;
