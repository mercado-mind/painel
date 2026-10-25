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

/**
 * Catálogo conhecido das opções do "Tipo de entrega" (fallback quando a API do
 * ClickUp não responde; a fonte normal é a leitura do campo com cache).
 */
export const KNOWN_DELIVERY_OPTIONS: Array<{ id: string; name: string; color: string | null }> = [
    { id: DELIVERY_TYPE_DEFAULTS.options.adCreation, name: "Criação de anúncio", color: null },
    { id: DELIVERY_TYPE_DEFAULTS.options.imageGeneration, name: "Gerar imagem", color: null },
    { id: DELIVERY_TYPE_DEFAULTS.options.marketResearch, name: "Pesquisa de mercado", color: null },
    { id: "c745a39e-825e-492b-842b-61543e5284b0", name: "Conversão", color: null },
    { id: DELIVERY_TYPE_DEFAULTS.options.robotFix, name: "Correção do robô", color: null },
    { id: "cd1b1819-1163-43aa-9eae-727f8125a63d", name: "Publicidade", color: null },
    { id: "4229d7f6-b729-4489-b347-88e79f05b5fe", name: "Precificação", color: null },
    { id: "eb7d23c7-3684-4c4c-87cf-f686ff4d6d9f", name: "Promoção", color: null },
    { id: "becc348a-71f1-4c80-be61-01b6d3c4c8bf", name: "Outro", color: null },
];

export const DELIVERY_OPTION_IDS = {
    ...DELIVERY_TYPE_DEFAULTS.options,
    conversion: "c745a39e-825e-492b-842b-61543e5284b0",
    advertising: "cd1b1819-1163-43aa-9eae-727f8125a63d",
    other: "becc348a-71f1-4c80-be61-01b6d3c4c8bf",
} as const;
