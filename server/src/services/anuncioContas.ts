/**
 * Contas liberadas para a automação de anúncios.
 *
 * Chave  = ID da lista "Demanda Anúncio" do cliente no ClickUp (o gatilho do fluxo).
 * Valor  = owner_id da conta ML, NO BANCO DO AMBIENTE onde o worker roda, para publicar.
 *
 * Observações:
 * - Os IDs de lista do ClickUp são os mesmos em produção e homologação (mesmo workspace).
 * - O owner_id é por ambiente (o auth.users id muda entre prod e DEV). Os valores abaixo
 *   são os do ambiente de HOMOLOGAÇÃO, onde a automação roda hoje.
 * - Para liberar um novo cliente, basta adicionar { listaDemandaAnuncio: { ownerId, label } }.
 */
export interface ContaAutomacao {
    ownerId: string;
    label: string;
}

export const AUTOMACAO_CONTAS: Record<string, ContaAutomacao> = {
    // DEMO Mercado Mind (conta de teste) — AUTOMACAOMIND
    "1400480000018648": { ownerId: "0acfd5f4-c31c-4b8e-a453-4512195df153", label: "DEMO Mercado Mind" },
    // João — RIBEIRODISTRIBUIDORA
    "901314674656": { ownerId: "ec34070c-045d-4de8-b71d-d8b14b5607dd", label: "João (RIBEIRODISTRIBUIDORA)" },
};

/** Conta liberada para a lista, ou undefined se a lista não participa da automação. */
export function contaPorLista(listId: string | number | null | undefined): ContaAutomacao | undefined {
    if (listId == null) return undefined;
    return AUTOMACAO_CONTAS[String(listId)];
}
