// Aba "Meta": regras puras (sem banco) para medir o realizado do mês contra a meta.
import type { Contract } from "./contractsRules";

export interface GoalMonth {
    month: string; // YYYY-MM
    revenueGoal: number | null;
    revenueSuperGoal: number | null;
    cplGoal: number | null;
    leadsGoal: number | null;
    meetingsGoal: number | null;
    noShowGoalPct: number | null;
    adSpendGoal: number | null;
    renewalGoalPct: number | null;
}

export const GOAL_FIELDS: Array<{ key: keyof Omit<GoalMonth, "month">; column: string; label: string; integer?: boolean; pct?: boolean }> = [
    { key: "revenueGoal", column: "revenue_goal", label: "Meta de faturamento" },
    { key: "revenueSuperGoal", column: "revenue_super_goal", label: "Super meta de faturamento" },
    { key: "cplGoal", column: "cpl_goal", label: "Custo por lead" },
    { key: "leadsGoal", column: "leads_goal", label: "Leads", integer: true },
    { key: "meetingsGoal", column: "meetings_goal", label: "Reuniões agendadas", integer: true },
    { key: "noShowGoalPct", column: "no_show_goal_pct", label: "No-show", pct: true },
    { key: "adSpendGoal", column: "ad_spend_goal", label: "Investimento em tráfego" },
    { key: "renewalGoalPct", column: "renewal_goal_pct", label: "Renovação", pct: true },
];

export const DEFAULT_GOAL_STAGES = { meeting: "Reunião agendada", noShow: "No-show" };

const round2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
/** Comparação de nomes de etapa sem acento e sem diferença de maiúsculas/espaços. */
export const foldStage = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s_-]+/g, " ").trim().toLowerCase();

export function isMonth(m: unknown): m is string {
    return typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
}
export function nextMonth(month: string): string {
    const [y, m] = month.split("-").map(Number);
    return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
}
export function daysInMonth(month: string): number {
    const [y, m] = month.split("-").map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
/** Mês de um instante no horário de São Paulo (UTC-3). */
export function spMonth(iso: string | null | undefined): string | null {
    if (!iso) return null;
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return null;
    return new Date(t - 3 * 3_600_000).toISOString().slice(0, 7);
}
/** Início e fim do mês (São Paulo) em UTC, para filtrar timestamps. */
export function monthBoundsUtc(month: string) {
    return { since: `${month}-01T03:00:00.000Z`, until: `${nextMonth(month)}-01T03:00:00.000Z` };
}

/** Quanto do mês já passou (0 a 1). Mês passado = 1; mês futuro = 0. `day` = hoje (YYYY-MM-DD, São Paulo). */
export function monthElapsed(month: string, day: string): number {
    const current = day.slice(0, 7);
    if (month < current) return 1;
    if (month > current) return 0;
    return Math.min(1, Number(day.slice(8, 10)) / daysInMonth(month));
}

/** Validação do formulário: números positivos (ou vazio), % entre 0 e 100, super meta ≥ meta. */
export function parseGoalInput(body: any): { goal?: Omit<GoalMonth, "month">; errors?: string[] } {
    const errors: string[] = [];
    const out: any = {};
    for (const f of GOAL_FIELDS) {
        const raw = body?.[f.key];
        if (raw === null || raw === undefined || String(raw).trim() === "") { out[f.key] = null; continue; }
        const text = String(raw).replace(/^R\$\s*/, "").replace(/%$/, "").trim();
        // "80.000,50" (formato brasileiro) ou "80000.5"
        const value = typeof raw === "number" ? raw : Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text);
        if (!Number.isFinite(value)) { errors.push(`${f.label}: valor inválido.`); continue; }
        if (f.pct ? value < 0 || value > 100 : value <= 0) { errors.push(f.pct ? `${f.label}: use um % entre 0 e 100.` : `${f.label}: precisa ser maior que zero.`); continue; }
        if (f.integer && !Number.isInteger(value)) { errors.push(`${f.label}: use um número inteiro.`); continue; }
        if (f.key === "renewalGoalPct" && value === 0) { errors.push(`${f.label}: precisa ser maior que zero.`); continue; }
        out[f.key] = f.integer ? value : round2(value);
    }
    if (out.revenueGoal !== null && out.revenueSuperGoal !== null && out.revenueGoal !== undefined && out.revenueSuperGoal !== undefined && out.revenueSuperGoal < out.revenueGoal)
        errors.push("A super meta precisa ser maior ou igual à meta.");
    if (out.revenueSuperGoal !== null && out.revenueSuperGoal !== undefined && (out.revenueGoal === null || out.revenueGoal === undefined))
        errors.push("Defina a meta de faturamento antes da super meta.");
    if (!errors.length && GOAL_FIELDS.every((f) => out[f.key] === null)) errors.push("Preencha pelo menos uma meta.");
    return errors.length ? { errors } : { goal: out };
}

export interface StageEventRow { business_id: string; to_stage: string | null; moved_at: string | null; observed_at: string | null }

/**
 * Negócios que CAÍRAM na etapa no mês (cada negócio conta 1 vez no mês, mesmo se voltar e cair de novo).
 * Data = quando o CRM diz que moveu (moved_at); sem ela, quando a sincronização viu (observed_at).
 */
export function businessesEnteringStage(events: StageEventRow[], stage: string, month: string): string[] {
    const target = foldStage(stage);
    if (!target) return [];
    const ids = new Set<string>();
    for (const e of events) {
        if (foldStage(e.to_stage) !== target) continue;
        if (spMonth(e.moved_at || e.observed_at) !== month) continue;
        ids.add(String(e.business_id));
    }
    return [...ids];
}

/** Valor mensal de um contrato (MRR = mensalidade; pré-pago = total ÷ meses). */
export function monthlyValueOf(c: Pick<Contract, "billing" | "monthlyValue" | "totalValue" | "months">): number {
    if (c.billing === "mensal") return Number(c.monthlyValue || 0);
    return c.months ? round2(Number(c.totalValue || 0) / c.months) : Number(c.totalValue || 0);
}

/** Renovação do mês: contratos que vencem no mês; renovado = tem contrato seguinte (renovação) ligado. */
export function renewalsOfMonth<T extends Contract>(contracts: T[], month: string) {
    const byPrev = new Map<string, T>();
    for (const c of contracts) if (c.previousContractId != null && c.status !== "cancelado") byPrev.set(String(c.previousContractId), c);
    const due = contracts.filter((c) => c.status !== "cancelado" && String(c.endDate || "").slice(0, 7) === month);
    const list = due.map((c) => {
        const next = byPrev.get(String(c.id));
        return {
            storeName: c.storeName, contractId: c.id, endDate: c.endDate, monthlyValue: monthlyValueOf(c),
            renewed: !!next, renewedMonthlyValue: next ? monthlyValueOf(next) : null,
            outcome: next ? "renovado" : c.renewalOutcome || (c.status === "encerrado" ? "nao_renovado" : null),
        };
    }).sort((a, b) => a.endDate.localeCompare(b.endDate));
    const renewed = list.filter((r) => r.renewed);
    const dueValue = round2(list.reduce((t, r) => t + r.monthlyValue, 0));
    const renewedValue = round2(renewed.reduce((t, r) => t + r.monthlyValue, 0));
    return {
        count: list.length, renewedCount: renewed.length, dueValue, renewedValue,
        openValue: round2(dueValue - renewedValue),
        rate: list.length ? Math.round((renewed.length / list.length) * 1000) / 10 : null,
        list,
    };
}

export type Direction = "up" | "down" | "budget";
/** Situação de um indicador contra a meta. up = quanto mais melhor; down = quanto menos melhor (máximo); budget = verba. */
export function goalStatus(actual: number | null, goal: number | null, direction: Direction, elapsed: number) {
    if (goal === null || goal === undefined || actual === null || actual === undefined) return { pct: null, expected: null, status: "sem_meta" as const };
    const pct = goal > 0 ? Math.round((actual / goal) * 1000) / 10 : null;
    if (direction === "down") return { pct, expected: goal, status: actual <= goal ? ("ok" as const) : ("acima" as const) };
    const expected = round2(goal * elapsed);
    if (direction === "budget") return { pct, expected, status: actual > goal ? ("acima" as const) : actual >= expected * 0.9 ? ("ok" as const) : ("abaixo" as const) };
    if (actual >= goal) return { pct, expected, status: "batida" as const };
    return { pct, expected, status: elapsed > 0 && actual >= expected * 0.9 ? ("no_ritmo" as const) : ("abaixo" as const) };
}
