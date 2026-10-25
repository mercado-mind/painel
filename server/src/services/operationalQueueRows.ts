/**
 * Linhas da "Fila de tarefas" com subtarefas (regras puras, testáveis).
 *
 * - A linha é sempre da tarefa PAI; as subtarefas visíveis vão em `children`.
 * - Subtarefas visíveis: abertas (status diferente de "concluido"), de pai
 *   aberto (pai concluído = entregue) e cujo pai NÃO é tarefa do robô
 *   (nome começando com "[ROBÔ]").
 * - Todos os sinais valem para pai e subtarefa; a contagem é por ITEM.
 * - Com filtro de responsável, só contam os itens dele; o pai aparece como
 *   contexto (counted=false) quando só uma subtarefa é dele.
 * - Ordenação pela gravidade do pior item (pai ou subtarefa).
 */
import { ATTENTION_SIGNALS, SignalKey, TaskSignal, compareBySeverity, isOpenTask, isRobotTaskName, SIGNAL_SEVERITY } from "./operationalRoutineRules";

export type QueueFilterKey = "all" | "attention" | SignalKey;

export interface QueueItem {
    taskId: string;
    name: string;
    signals: TaskSignal[];
    counted: boolean;
    [key: string]: any;
}

export interface QueueRow<T extends QueueItem = QueueItem> {
    parent: T;
    children: T[];
}

export function isRobotParent(parent: { name?: string | null; task_data?: any }): boolean {
    return isRobotTaskName(parent?.name ?? parent?.task_data?.name);
}

/** Subtarefas que aparecem na fila para um pai. */
export function visibleChildren<S extends { status?: string | null }>(parent: { name?: string | null; status?: string | null; task_data?: any }, subtasks: S[]): S[] {
    if (!isOpenTask(parent) || isRobotParent(parent)) return [];
    return subtasks.filter((subtask) => isOpenTask(subtask));
}

export function itemMatches(item: QueueItem, key: QueueFilterKey): boolean {
    if (!item.counted) return false;
    if (key === "all") return !item.completed;
    if (key === "attention") return item.signals.some((signal) => ATTENTION_SIGNALS.includes(signal.key));
    return item.signals.some((signal) => signal.key === key);
}

export function rowItems<T extends QueueItem>(row: QueueRow<T>): T[] {
    return [row.parent, ...row.children];
}

/** O pai aparece no filtro se ele ou qualquer subtarefa tiver o sinal. */
export function rowMatches(row: QueueRow, key: QueueFilterKey): boolean {
    return rowItems(row).some((item) => itemMatches(item, key));
}

/** Contagem por ITEM (pai e subtarefas contam separadamente). */
export function countByItem(rows: QueueRow[], key: QueueFilterKey): number {
    return rows.reduce((total, row) => total + rowItems(row).filter((item) => itemMatches(item, key)).length, 0);
}

export const ALL_FILTER_KEYS: QueueFilterKey[] = ["all", "attention", ...SIGNAL_SEVERITY];

export function countsByItem(rows: QueueRow[]): Record<QueueFilterKey, number> {
    return Object.fromEntries(ALL_FILTER_KEYS.map((key) => [key, countByItem(rows, key)])) as Record<QueueFilterKey, number>;
}

/** Pior conjunto de sinais entre os itens contados da linha. */
export function worstSignals(row: QueueRow): TaskSignal[] {
    return rowItems(row)
        .filter((item) => item.counted)
        .map((item) => item.signals)
        .sort(compareBySeverity)[0] || [];
}

export function sortRowsBySeverity<T extends QueueRow>(rows: T[]): T[] {
    return [...rows].sort((a, b) => compareBySeverity(worstSignals(a), worstSignals(b))
        || Number(a.parent.dueDate || Number.MAX_SAFE_INTEGER) - Number(b.parent.dueDate || Number.MAX_SAFE_INTEGER)
        || a.parent.taskId.localeCompare(b.parent.taskId));
}

/**
 * Busca global (ignora o filtro): nome ou ID do pai ou de qualquer subtarefa
 * visível. Achou pela subtarefa → a linha vem expandida nela.
 */
export function searchRows<T extends QueueRow>(rows: T[], term: string): Array<{ row: T; matchedChildIds: string[] }> {
    const needle = term.trim().toLowerCase();
    if (!needle) return [];
    const hit = (item: QueueItem) => item.name.toLowerCase().includes(needle) || item.taskId.toLowerCase().includes(needle);
    return rows
        .map((row) => ({ row, parentHit: hit(row.parent), matchedChildIds: row.children.filter(hit).map((child) => child.taskId) }))
        .filter((result) => result.parentHit || result.matchedChildIds.length)
        .map(({ row, matchedChildIds }) => ({ row, matchedChildIds }));
}
