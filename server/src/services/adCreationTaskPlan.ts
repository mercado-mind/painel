import { businessDueDate } from "../utils/businessDueDate";

/**
 * Plano das 3 tarefas do fluxo de criação de anúncio (/create-task):
 * - pai: "Tipo de entrega" = Criação de anúncio; vence criação + 5 dias úteis,
 *   a menos que o usuário tenha informado uma data (nunca sobrescrita);
 * - subtarefa "Criação de imagem": Tipo = "Gerar imagem" (id resolvido pelo
 *   nome; sem o campo se não existir); vence criação + 3 dias úteis;
 * - subtarefa "Criação de anúncio": Tipo = Criação de anúncio; vence criação + 5 dias úteis.
 */
export interface AdCreationPlan {
    parent: { dueDate: number; dueSource: "manual" | "regra-5-dias-uteis"; deliveryType: "adCreation" };
    image: { dueDate: number; deliveryOptionId: string | null };
    ad: { dueDate: number; deliveryType: "adCreation" };
}

export function buildAdCreationPlan(input: { createdAt: number; manualDueDate?: number | null; imageOptionId: string | null }): AdCreationPlan {
    const plus3 = businessDueDate(input.createdAt, 3).timestamp;
    const plus5 = businessDueDate(input.createdAt, 5).timestamp;
    return {
        parent: input.manualDueDate
            ? { dueDate: input.manualDueDate, dueSource: "manual", deliveryType: "adCreation" }
            : { dueDate: plus5, dueSource: "regra-5-dias-uteis", deliveryType: "adCreation" },
        image: { dueDate: plus3, deliveryOptionId: input.imageOptionId },
        ad: { dueDate: plus5, deliveryType: "adCreation" },
    };
}
