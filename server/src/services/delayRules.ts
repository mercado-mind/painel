// Meta de atraso do operacional: regras puras (sem banco), testadas em server/tests/delayRules.test.ts.
//
// Conta: tarefa principal e subtarefa, com responsável e com vencimento. Cada tarefa é avaliada sozinha
// (tarefa principal aberta com as subtarefas concluídas continua aberta).
// Atrasada = entregue depois do fim do dia do vencimento (São Paulo) ou ainda aberta com o vencimento passado.
// "Demanda stand by" conta como aberta. Tarefa que ainda não venceu e está aberta fica "a vencer" (fora da conta).

export const DAY_MS = 86_400_000;
const SP_OFFSET_MS = 3 * 3_600_000; // São Paulo, UTC-3 (sem horário de verão)

/** Bônus combinados com o Pedro (sessão do Conselho de 03/11/2026). */
export const OPERATIONAL_BONUS = {
    individualMaxPct: 10, // meta individual: até 10% de atraso
    groupBands: [
        { maxPct: 10, value: 200 }, // grupo também até 10%: R$ 150 + R$ 50
        { maxPct: 15, value: 150 },
    ],
    groupAboveValue: 0, // grupo acima de 15%: sem bônus (só existem as duas faixas)
};
export const REVENUE_BONUS = { goal: 200, superGoal: 350, extras: "1 dia de folga para a melhor entrega + churrasco" };
export const RENEWAL_BONUS = { perPerson: 100 };

/** Início do dia (São Paulo) do instante, em ms UTC. */
export function startOfDaySp(ms: number): number {
    return Math.floor((ms - SP_OFFSET_MS) / DAY_MS) * DAY_MS + SP_OFFSET_MS;
}
/** Fim do dia do vencimento: a entrega vale até 23:59:59 do dia (São Paulo). */
export function endOfDaySp(ms: number): number {
    return startOfDaySp(ms) + DAY_MS;
}
/** Dia (YYYY-MM-DD) e mês (YYYY-MM) de um instante em São Paulo. */
export const spDay = (ms: number) => new Date(ms - SP_OFFSET_MS).toISOString().slice(0, 10);
export const spMonthOf = (ms: number) => spDay(ms).slice(0, 7);
/** "2026-11-10" → meio-dia desse dia em São Paulo (ms). Usado para a nova data oficial. */
export function dayToMs(day: string): number | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const ms = Date.parse(`${day}T12:00:00.000-03:00`);
    return Number.isNaN(ms) || spDay(ms) !== day ? null : ms;
}

const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
};

export interface DueChange {
    previousDue: number | null;
    newDue: number | null;
    changedAt: number;
    changedById: string | null;
    changedByName: string | null;
}

/** Lê a mudança de vencimento do webhook (history_items com field = "due_date"). */
export function dueChangeFromPayload(payload: any, receivedAt: number): DueChange | null {
    const items = Array.isArray(payload?.history_items) ? payload.history_items : [];
    const item = items.find((i: any) => i?.field === "due_date");
    if (!item) return null;
    const previousDue = num(item.before), newDue = num(item.after);
    if (previousDue === newDue) return null;
    return {
        previousDue, newDue,
        changedAt: num(item.date) ?? receivedAt,
        changedById: item.user?.id !== undefined && item.user?.id !== null ? String(item.user.id) : null,
        changedByName: item.user?.username || item.user?.email || null,
    };
}

/**
 * Vai para "Aprovar Tarefas": adiamento (ou retirada do vencimento) feito depois que o vencimento anterior já tinha passado.
 * Pôr o primeiro vencimento, antecipar ou adiar antes de vencer não entra.
 */
export function needsReview(change: Pick<DueChange, "previousDue" | "newDue" | "changedAt">): boolean {
    if (change.previousDue === null) return false;
    if (change.changedAt < endOfDaySp(change.previousDue)) return false;
    return change.newDue === null || change.newDue > change.previousDue;
}

export type ChangeStatus = "livre" | "pendente" | "contabilizar" | "nao_contabilizar";
export interface StoredChange {
    previousDue: number | null;
    newDue: number | null;
    changedAt: number;
    needsReview: boolean;
    status: ChangeStatus;
    officialDue: number | null;
}

/**
 * Vencimento que vale para a meta.
 * - Sem adiamento contestado: o vencimento atual do ClickUp.
 * - Adiamento pendente ou "contabilizar": vale a data de ANTES do adiamento (continua atrasada).
 *   Enquanto isso, novas mudanças não tiram o atraso.
 * - "Não contabilizar": vale a nova data oficial definida pelo admin (a tarefa ganha novo prazo e volta a ficar em aberto).
 */
export function officialDueOf(currentDue: number | null, changes: StoredChange[]): { due: number | null; contested: boolean; forgiven: boolean } {
    let due: number | null | undefined;
    let locked = false;
    let forgiven = false;
    for (const c of [...changes].sort((a, b) => a.changedAt - b.changedAt)) {
        if (!c.needsReview) {
            if (!locked && !forgiven) due = undefined; // segue o ClickUp
            continue;
        }
        if (c.status === "nao_contabilizar" && c.officialDue !== null) {
            due = c.officialDue; locked = false; forgiven = true;
        } else if (!locked) {
            due = forgiven && due !== undefined ? due : c.previousDue;
            locked = true; forgiven = false;
        }
    }
    if (locked) return { due: due ?? null, contested: true, forgiven: false };
    if (forgiven) return { due: due ?? null, contested: false, forgiven: true };
    return { due: currentDue, contested: false, forgiven: false };
}

export type Evaluation = "no_prazo" | "atrasada_entregue" | "atrasada_aberta" | "a_vencer";
export function evaluateTask(officialDue: number, doneAt: number | null, now: number): Evaluation {
    const deadline = endOfDaySp(officialDue);
    if (doneAt !== null) return doneAt < deadline ? "no_prazo" : "atrasada_entregue";
    return now >= deadline ? "atrasada_aberta" : "a_vencer";
}
export const isLate = (e: Evaluation) => e === "atrasada_entregue" || e === "atrasada_aberta";

export interface TaskForDelay {
    id: string;
    name: string;
    listName: string | null;
    status: string | null;
    url: string | null;
    assigneeIds: string[];
    officialDue: number;
    contested: boolean;
    forgiven: boolean;
    evaluation: Evaluation;
}

export interface DelayCount { total: number; late: number; onTime: number; upcoming: number; pct: number | null }
function countOf(tasks: TaskForDelay[]): DelayCount {
    const late = tasks.filter((t) => isLate(t.evaluation)).length;
    const upcoming = tasks.filter((t) => t.evaluation === "a_vencer").length;
    const total = tasks.length - upcoming;
    return { total, late, onTime: total - late, upcoming, pct: total ? Math.round((late / total) * 1000) / 10 : null };
}

export function groupBand(pct: number | null): { label: string; value: number } {
    if (pct === null) return { label: "Sem tarefas avaliadas", value: 0 };
    for (const b of OPERATIONAL_BONUS.groupBands) if (pct <= b.maxPct) return { label: `Grupo até ${b.maxPct}%`, value: b.value };
    return { label: `Grupo acima de ${OPERATIONAL_BONUS.groupBands[OPERATIONAL_BONUS.groupBands.length - 1].maxPct}%: sem bônus`, value: OPERATIONAL_BONUS.groupAboveValue };
}

export interface TeamMember { id: string; name: string; email: string | null }

/** Grupo = todas as tarefas com algum membro do time como responsável (cada tarefa uma vez). Individual = tarefas da pessoa. */
export function summarizeDelays(tasks: TaskForDelay[], team: TeamMember[]) {
    const teamIds = new Set(team.map((m) => m.id));
    const groupTasks = tasks.filter((t) => t.assigneeIds.some((id) => teamIds.has(id)));
    const group = countOf(groupTasks);
    const band = groupBand(group.pct);
    const people = team.map((m) => {
        const mine = groupTasks.filter((t) => t.assigneeIds.includes(m.id));
        const count = countOf(mine);
        const hit = count.pct !== null && count.pct <= OPERATIONAL_BONUS.individualMaxPct;
        return {
            ...m, ...count,
            hitIndividual: hit,
            bonus: hit ? band.value : 0,
            openLate: mine.filter((t) => t.evaluation === "atrasada_aberta").length,
            standBy: mine.filter((t) => t.evaluation === "atrasada_aberta" && /stand/i.test(t.status || "")).length,
            lateTasks: mine.filter((t) => isLate(t.evaluation)).sort((a, b) => a.officialDue - b.officialDue),
        };
    });
    return {
        group: { ...group, band },
        people,
        bonusTotal: people.reduce((s, p) => s + p.bonus, 0),
        contested: groupTasks.filter((t) => t.contested).length,
    };
}
