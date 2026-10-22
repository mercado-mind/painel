/**
 * Regras puras da "Rotina do dia" do Controle operacional.
 *
 * Tudo aqui é determinístico (recebe "agora" por parâmetro) para poder ser
 * testado sem banco. Datas são sempre comparadas no fuso America/Sao_Paulo
 * e "dia útil" significa segunda a sexta (feriados não são considerados).
 */

export const OPERATIONAL_TIME_ZONE = "America/Sao_Paulo";

const brazilDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: OPERATIONAL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

const DAY_MS = 24 * 60 * 60 * 1000;

/** Data (AAAA-MM-DD) de um timestamp em ms no fuso de São Paulo. */
export function saoPauloDateKey(timestamp: number): string {
    const parts = Object.fromEntries(brazilDateFormatter.formatToParts(new Date(timestamp)).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

function dayNumber(dateKey: string): number {
    const [year, month, day] = dateKey.split("-").map(Number);
    return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

function keyFromDayNumber(value: number): string {
    return new Date(value * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(dateKey: string, days: number): string {
    return keyFromDayNumber(dayNumber(dateKey) + days);
}

/** Diferença em dias de calendário (to - from). */
export function calendarDaysBetween(fromKey: string, toKey: string): number {
    return dayNumber(toKey) - dayNumber(fromKey);
}

export function isBusinessDay(dateKey: string): boolean {
    const weekday = new Date(dayNumber(dateKey) * DAY_MS).getUTCDay();
    return weekday !== 0 && weekday !== 6;
}

/**
 * Dias úteis decorridos entre duas datas: conta os dias de segunda a sexta
 * no intervalo (from, to]. Ex.: atualizada sexta, hoje segunda = 1 dia útil.
 */
export function businessDaysBetween(fromKey: string, toKey: string): number {
    const start = dayNumber(fromKey);
    const end = dayNumber(toKey);
    let count = 0;
    for (let day = start + 1; day <= end; day += 1) {
        if (isBusinessDay(keyFromDayNumber(day))) count += 1;
    }
    return count;
}

/** Dias úteis dentro do intervalo [fromKey, toKey] (inclusive). */
export function businessDaysInRange(fromKey: string, toKey: string): number {
    if (fromKey > toKey) return 0;
    return businessDaysBetween(addDays(fromKey, -1), toKey);
}

export function normalizeText(value: unknown): string {
    return String(value || "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

export type ListKind = "anuncio" | "gerais" | "outra";

export function listKind(listName: unknown): ListKind {
    const normalized = normalizeText(listName);
    if (normalized.includes("anuncio")) return "anuncio";
    if (normalized.includes("gerais") || normalized.includes("geral")) return "gerais";
    return "outra";
}

/**
 * Regra de status mantida da tela atual (decisão do Pedro, 22/10):
 * uma tarefa só é concluída quando o status é "concluido". Qualquer outro
 * status, inclusive os do tipo "done" no ClickUp (criação de anúncio,
 * precificação, promoção, publicidade, solicitações), conta como EM ABERTO.
 */
export function isConcluidoStatus(task: { status?: string | null }): boolean {
    return normalizeText(task.status) === "concluido";
}

/** Aberta = status diferente de "concluido". */
export function isOpenTask(task: { status?: string | null }): boolean {
    return !isConcluidoStatus(task);
}

/** Concluída = status "concluido" com date_done preenchida (data da conclusão). */
export function isCompletedTask(task: { status?: string | null; date_done?: number | null }): boolean {
    return isConcluidoStatus(task) && Number(task.date_done) > 0;
}

export type FlowStage = "stand_by" | "iniciado" | "em_processo" | "revisao" | "concluido";

export function flowStage(task: { status?: string | null }): FlowStage | null {
    if (isConcluidoStatus(task)) return "concluido";
    const status = normalizeText(task.status);
    if (status === "demanda stand by" || status === "stand by") return "stand_by";
    if (status === "iniciado") return "iniciado";
    if (status === "em processo") return "em_processo";
    if (status === "revisao") return "revisao";
    return null;
}

export function isRobotTaskName(name: unknown): boolean {
    return normalizeText(name).startsWith("[robo]");
}

export type SignalKey =
    | "overdue"
    | "dueToday"
    | "dueTomorrow"
    | "unassigned"
    | "stalled"
    | "reviewWaiting"
    | "postponed"
    | "robotStandBy"
    | "noDueDate"
    | "completedToday";

/** Ordem de gravidade usada para ordenar a fila (menor = mais grave). */
export const SIGNAL_SEVERITY: SignalKey[] = [
    "overdue",
    "stalled",
    "unassigned",
    "reviewWaiting",
    "postponed",
    "dueToday",
    "dueTomorrow",
    "robotStandBy",
    "noDueDate",
    "completedToday",
];

/** Sinais que formam a aba "Precisa de atenção". */
export const ATTENTION_SIGNALS: SignalKey[] = ["overdue", "stalled", "unassigned", "reviewWaiting", "postponed"];

/** "Adiada mais de 3 vezes": vencimento alterado estritamente mais de 3 vezes (4 ou mais). */
export const POSTPONED_MIN_CHANGES = 4;

/**
 * Janela de deduplicação dos eventos taskDueDateUpdated do webhook. O evento
 * não traz o id do item de histórico do ClickUp, então eventos da mesma
 * tarefa recebidos a até 10 s do evento anterior são tratados como a mesma
 * alteração (reenvio do webhook ou ajuste em sequência no seletor de data).
 */
export const DUE_DATE_EVENT_DEDUP_WINDOW_MS = 10_000;

/** Conta as alterações de vencimento de uma tarefa a partir dos instantes dos eventos. */
export function countDueDateChanges(receivedAt: Array<number | string | Date>, windowMs = DUE_DATE_EVENT_DEDUP_WINDOW_MS): number {
    const times = receivedAt
        .map((value) => value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value))
        .filter((value) => Number.isFinite(value))
        .sort((a, b) => a - b);
    let count = 0;
    let previous: number | null = null;
    for (const time of times) {
        if (previous === null || time - previous > windowMs) count += 1;
        previous = time;
    }
    return count;
}

export function isPostponedTooOften(changes: number | null | undefined): boolean {
    return Number(changes || 0) >= POSTPONED_MIN_CHANGES;
}

export interface RoutineTaskInput {
    task_id: string;
    name?: string | null;
    status?: string | null;
    status_type?: string | null;
    date_created?: number | null;
    date_done?: number | null;
    due_date?: number | null;
    clickup_updated_at?: number | null;
    assignee_ids?: string[] | null;
    task_data?: any;
}

export interface TaskSignal {
    key: SignalKey;
    label: string;
    /** Valor numérico usado para ordenar dentro do mesmo sinal (maior = mais grave). */
    weight: number;
}

function plural(value: number, singular: string, pluralForm: string) {
    return `${value} ${value === 1 ? singular : pluralForm}`;
}

export function hasAssignee(task: RoutineTaskInput): boolean {
    if (Array.isArray(task.assignee_ids) && task.assignee_ids.length) return true;
    return Array.isArray(task.task_data?.assignees) && task.task_data.assignees.length > 0;
}

/**
 * Calcula todos os sinais de uma tarefa no momento "now".
 * Regras (datas em America/Sao_Paulo):
 * - Atrasada: aberta com vencimento < hoje.
 * - Vence hoje / amanhã: aberta com vencimento = hoje / = amanhã (data literal).
 * - Sem responsável: aberta sem assignee.
 * - Parada: status "iniciado" ou "em processo" sem atualização há >= 2 dias úteis.
 * - Revisão esperando: status "revisão" há >= 1 dia (proxy: clickup_updated_at,
 *   pois o espelho não guarda a data de entrada no status).
 * - Stand by do robô: status "demanda stand by", nome começa com "[ROBÔ]",
 *   criada há >= 3 dias.
 * - Sem data: aberta sem vencimento.
 * - Adiada mais de 3 vezes: vencimento alterado 4+ vezes (eventos do webhook,
 *   deduplicados; só existe histórico desde que o webhook passou a registrar).
 * - Concluída hoje: status "concluido" com date_done = hoje.
 * "Aberta" = status diferente de "concluido" (regra atual da tela).
 */
export function taskSignals(task: RoutineTaskInput, now: number, context: { dueDateChanges?: number } = {}): TaskSignal[] {
    const today = saoPauloDateKey(now);
    const tomorrow = addDays(today, 1);
    const signals: TaskSignal[] = [];

    if (!isOpenTask(task)) {
        if (isCompletedTask(task) && saoPauloDateKey(Number(task.date_done)) === today) {
            signals.push({ key: "completedToday", label: "Concluída hoje", weight: 0 });
        }
        return signals;
    }

    const status = normalizeText(task.status);
    const due = Number(task.due_date) > 0 ? saoPauloDateKey(Number(task.due_date)) : null;
    if (due && due < today) {
        const days = calendarDaysBetween(due, today);
        signals.push({ key: "overdue", label: `Atrasada ${plural(days, "dia", "dias")}`, weight: days });
    } else if (due === today) {
        signals.push({ key: "dueToday", label: "Vence hoje", weight: 0 });
    } else if (due === tomorrow) {
        signals.push({ key: "dueTomorrow", label: "Vence amanhã", weight: 0 });
    }
    if (!due) signals.push({ key: "noDueDate", label: "Sem data", weight: 0 });

    if (!hasAssignee(task)) signals.push({ key: "unassigned", label: "Sem responsável", weight: 0 });

    const updated = Number(task.clickup_updated_at) > 0 ? saoPauloDateKey(Number(task.clickup_updated_at)) : null;
    if ((status === "iniciado" || status === "em processo") && updated) {
        const idle = businessDaysBetween(updated, today);
        if (idle >= 2) signals.push({ key: "stalled", label: `Parada há ${idle} dias úteis`, weight: idle });
    }
    if (status === "revisao" && updated) {
        const waiting = calendarDaysBetween(updated, today);
        if (waiting >= 1) signals.push({ key: "reviewWaiting", label: `Em revisão há ${plural(waiting, "dia", "dias")}`, weight: waiting });
    }
    if (status === "demanda stand by" && isRobotTaskName(task.name ?? task.task_data?.name) && Number(task.date_created) > 0) {
        const age = calendarDaysBetween(saoPauloDateKey(Number(task.date_created)), today);
        if (age >= 3) signals.push({ key: "robotStandBy", label: `Robô em stand by há ${age} dias`, weight: age });
    }
    if (isPostponedTooOften(context.dueDateChanges)) {
        const changes = Number(context.dueDateChanges);
        signals.push({ key: "postponed", label: `Adiada ${changes} vezes`, weight: changes });
    }
    return signals.sort((a, b) => SIGNAL_SEVERITY.indexOf(a.key) - SIGNAL_SEVERITY.indexOf(b.key));
}

/** Comparador de gravidade: sinal mais grave primeiro; dentro dele, maior peso. */
export function compareBySeverity(a: TaskSignal[], b: TaskSignal[]): number {
    const rank = (signals: TaskSignal[]) => signals.length ? SIGNAL_SEVERITY.indexOf(signals[0].key) : SIGNAL_SEVERITY.length;
    const diff = rank(a) - rank(b);
    if (diff) return diff;
    return (b[0]?.weight || 0) - (a[0]?.weight || 0);
}

/**
 * Cliente sem entrega: cliente ativo cuja última conclusão foi há 3 dias
 * ou mais (ou nunca). Retorna os dias sem entrega (null = nunca entregou).
 */
export function daysWithoutDelivery(lastDoneAt: number | null | undefined, now: number): number | null {
    if (!lastDoneAt || !(Number(lastDoneAt) > 0)) return null;
    return calendarDaysBetween(saoPauloDateKey(Number(lastDoneAt)), saoPauloDateKey(now));
}

export function isClientWithoutDelivery(lastDoneAt: number | null | undefined, now: number): boolean {
    const days = daysWithoutDelivery(lastDoneAt, now);
    return days === null || days >= 3;
}
