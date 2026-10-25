/**
 * Listas internas (fora das pastas de clientes ativos) que entram na conta de
 * capacidade da Gestão operacional. Funções puras (sem banco/Redis) para teste.
 */

export interface ExtraList { id: string; name: string }
export interface CapacityClient { ownerId: string; clientName: string }

/** Cliente das tarefas de lista interna quando o nome não casa com nenhum cliente ativo. */
export const INTERNAL_LIST_CLIENT = "Lista interna";
export const EXTRA_LISTS_SETTING_KEY = "extra_lists";

/** Padrão (sem nada salvo): a agenda semanal de Publicidade já entra ligada. */
export const DEFAULT_EXTRA_LISTS: ExtraList[] = [{ id: "1400480000006579", name: "Publicidade – Agenda Semanal" }];

/** Lê o valor salvo em ops_capacity_settings (chave extra_lists). Sem valor salvo → padrão. */
export function parseExtraLists(value: unknown): ExtraList[] {
    if (value === undefined || value === null) return DEFAULT_EXTRA_LISTS.map((list) => ({ ...list }));
    const wrapped = (value as { lists?: unknown })?.lists;
    const raw: unknown[] = Array.isArray(value) ? value : Array.isArray(wrapped) ? wrapped : [];
    const seen = new Set<string>();
    const lists: ExtraList[] = [];
    for (const item of raw) {
        const id = String(typeof item === "object" && item ? (item as { id?: unknown }).id ?? "" : item ?? "").trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        lists.push({ id, name: String((item as { name?: unknown } | null)?.name || "").trim() || id });
    }
    return lists;
}

export function normalizeName(value: string): string {
    return String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Nomes candidatos tirados do título: "[PUBLICIDADE] Busque Box (Pac Film) — 26/10"
 * → "Busque Box" e "Pac Film". Tira as etiquetas entre colchetes do começo e o
 * que vem depois de " — ", " – " ou " - " (data, observação).
 */
export function clientNameCandidates(taskName: string): string[] {
    let name = String(taskName || "").trim();
    while (/^\[[^\]]*\]/.test(name)) name = name.replace(/^\[[^\]]*\]\s*/, "");
    name = name.split(/\s+[—–-]\s+/)[0] || "";
    const inParens = [...name.matchAll(/\(([^)]*)\)/g)].map((match) => match[1]);
    const base = name.replace(/\([^)]*\)/g, " ");
    return [base, ...inParens].map(normalizeName).filter((candidate) => candidate.length >= 3);
}

/**
 * Cliente ativo pelo nome da tarefa, sem diferenciar maiúsculas/acentos/símbolos.
 * Casa por igualdade (vale mais) ou quando um nome começa com o outro
 * ("Due Master Store" ↔ "Due Master"; "Pac Film" ↔ "PAC FILM EMBALAGENS").
 * Empate entre clientes diferentes → null (fica "Lista interna").
 */
export function clientFromTaskName<T extends CapacityClient>(taskName: string, clients: T[]): T | null {
    const candidates = clientNameCandidates(taskName);
    if (!candidates.length) return null;
    let best: { score: number; clients: Map<string, T> } = { score: 0, clients: new Map() };
    for (const client of clients) {
        const target = normalizeName(client.clientName);
        if (target.length < 3) continue;
        let score = 0;
        for (const candidate of candidates) {
            if (candidate === target) score = Math.max(score, 2);
            else if (target.startsWith(candidate) || candidate.startsWith(target)) score = Math.max(score, 1);
        }
        if (!score) continue;
        if (score > best.score) best = { score, clients: new Map([[client.ownerId, client]]) };
        else if (score === best.score) best.clients.set(client.ownerId, client);
    }
    return best.clients.size === 1 ? [...best.clients.values()][0] : null;
}

export interface CapacityListEntry { ownerId: string | null; clientName: string; listName: string; internal?: boolean }

/**
 * Listas da conta de capacidade: as dos clientes ativos + as internas ligadas.
 * Lista que já é de cliente ativo continua como está (não duplica).
 */
export function capacityListMap(
    clientByList: Map<string, { ownerId: string; clientName: string; listName?: string }>,
    extraLists: ExtraList[],
): Map<string, CapacityListEntry> {
    const result = new Map<string, CapacityListEntry>();
    for (const [listId, client] of clientByList) result.set(listId, { ownerId: client.ownerId, clientName: client.clientName, listName: String(client.listName || "") });
    for (const list of extraLists) {
        if (result.has(list.id)) continue;
        result.set(list.id, { ownerId: null, clientName: INTERNAL_LIST_CLIENT, listName: list.name, internal: true });
    }
    return result;
}

/** Cliente de uma tarefa da conta: lista de cliente → o cliente; lista interna → pelo nome, senão "Lista interna". */
export function capacityClientFor<T extends CapacityClient>(entry: CapacityListEntry | undefined, taskName: string, clients: T[]): { ownerId: string | null; clientName: string } {
    if (!entry) return { ownerId: null, clientName: "Cliente não identificado" };
    if (!entry.internal) return { ownerId: entry.ownerId, clientName: entry.clientName };
    const client = clientFromTaskName(taskName, clients);
    return client ? { ownerId: client.ownerId, clientName: client.clientName } : { ownerId: null, clientName: INTERNAL_LIST_CLIENT };
}
