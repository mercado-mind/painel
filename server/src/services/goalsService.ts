// Aba "Meta": metas por mês (Configurações › Meta) e o realizado do mês.
import { supabase } from "../config/supabase";
import { isMissingTableError } from "./capacityRules";
import { ContractsService } from "./contractsService";
import { FinanceService } from "./financeService";
import { internalPhoneKeys } from "./comercialSync";
import { marketingStore } from "./marketingStore";
import { marketingIncremental, pickResult } from "./marketingIncremental";
import { getComercialSyncQueue } from "../queues/comercialQueue";
import type { GoalsView } from "../middlewares/requireAdmin";
import { OperationalDelayService } from "./operationalDelayService";
import { RENEWAL_BONUS, REVENUE_BONUS } from "./delayRules";
import {
    DEFAULT_GOAL_STAGES, GOAL_FIELDS, GoalMonth, StageEventRow, businessesEnteringStage, daysInMonth, goalStatus, isMonth,
    monthBoundsUtc, monthElapsed, nextMonth, parseGoalInput, renewalsOfMonth,
} from "./goalsRules";

export class GoalsTablesMissingError extends Error {
    constructor() { super("As tabelas de metas ainda não existem neste banco. Rode a migração 20261103090000_metas.sql."); }
}

const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;
const COLUMNS = ["month", ...GOAL_FIELDS.map((f) => f.column), "changed_by", "created_at", "updated_at"].join(", ");

function toGoal(row: any): GoalMonth & { changedBy: string | null; updatedAt: string | null } {
    const out: any = { month: String(row.month).slice(0, 7), changedBy: row.changed_by ?? null, updatedAt: row.updated_at ?? row.created_at ?? null };
    for (const f of GOAL_FIELDS) out[f.key] = row[f.column] === null || row[f.column] === undefined ? null : Number(row[f.column]);
    return out;
}
const toColumns = (goal: Omit<GoalMonth, "month">) => Object.fromEntries(GOAL_FIELDS.map((f) => [f.column, goal[f.key]]));

async function readAll(table: string, columns: string, apply?: (q: any) => any) {
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
        let q = supabase.from(table).select(columns).range(from, from + 999);
        if (apply) q = apply(q);
        const { data, error } = await q;
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    return rows;
}

export class GoalsService {
    static async stages(): Promise<{ meeting: string; noShow: string }> {
        const { data } = await supabase.from("crm_config").select("value").eq("key", "goal_stages").maybeSingle();
        const v: any = data?.value || {};
        return { meeting: String(v.meeting || DEFAULT_GOAL_STAGES.meeting), noShow: String(v.noShow || DEFAULT_GOAL_STAGES.noShow) };
    }

    static async goalOf(month: string) {
        const { data, error } = await supabase.from("goal_months").select(COLUMNS).eq("month", `${month}-01`).maybeSingle();
        if (error) { if (isMissingTableError(error)) throw new GoalsTablesMissingError(); throw error; }
        return data ? toGoal(data) : null;
    }

    /** Configurações › Meta: todas as metas, etapas do CRM e o registro de mudanças. */
    static async settings() {
        const { data, error } = await supabase.from("goal_months").select(COLUMNS).order("month", { ascending: false });
        if (error) { if (isMissingTableError(error)) throw new GoalsTablesMissingError(); throw error; }
        const { data: log } = await supabase.from("goal_log").select("id, action, month, before, after, changed_by, created_at").order("id", { ascending: false }).limit(50);
        const { data: stageRows } = await supabase.from("crm_businesses").select("stage_name");
        const knownStages = [...new Set((stageRows || []).map((r: any) => String(r.stage_name || "")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
        return { month: today().slice(0, 7), goals: (data || []).map(toGoal), stages: await this.stages(), knownStages, log: log || [] };
    }

    /** Cria ou edita a meta de um mês (não mexe nos outros meses). */
    static async saveMonth(month: string, body: any, user: string | null) {
        if (!isMonth(month)) return { errors: ["Mês inválido."] };
        const parsed = parseGoalInput(body);
        if (parsed.errors) return { errors: parsed.errors };
        const before = await this.goalOf(month);
        const now = new Date().toISOString();
        const { error } = await supabase.from("goal_months").upsert({ month: `${month}-01`, ...toColumns(parsed.goal!), changed_by: user, updated_at: now }, { onConflict: "month" });
        if (error) throw error;
        const strip = (g: any) => g && Object.fromEntries(GOAL_FIELDS.map((f) => [f.key, g[f.key]]));
        await supabase.from("goal_log").insert({ action: before ? "editou" : "criou", month: `${month}-01`, before: strip(before), after: strip(parsed.goal), changed_by: user });
        return { month, goal: parsed.goal };
    }

    static async deleteMonth(month: string, user: string | null) {
        if (!isMonth(month)) return { errors: ["Mês inválido."] };
        const before = await this.goalOf(month);
        if (!before) return { errors: ["Esse mês não tem meta."] };
        const { error } = await supabase.from("goal_months").delete().eq("month", `${month}-01`);
        if (error) throw error;
        await supabase.from("goal_log").insert({ action: "excluiu", month: `${month}-01`, before: Object.fromEntries(GOAL_FIELDS.map((f) => [f.key, (before as any)[f.key]])), after: null, changed_by: user });
        return { month };
    }

    static async saveStages(body: any) {
        const meeting = String(body?.meeting || "").trim(), noShow = String(body?.noShow || "").trim();
        if (!meeting || !noShow) return { errors: ["Informe as duas etapas."] };
        const { error } = await supabase.from("crm_config").upsert({ key: "goal_stages", value: { meeting, noShow }, updated_at: new Date().toISOString() }, { onConflict: "key" });
        if (error) throw error;
        return { meeting, noShow };
    }

    /**
     * "Atualizar" da aba Meta: rebusca o gasto da Meta no mês (na hora) e pede a sincronização do CRM ao worker (1 a 3 min).
     * No máximo 1 vez por minuto.
     */
    static async refresh(monthInput: unknown) {
        const day = today();
        const month = isMonth(monthInput) ? monthInput : day.slice(0, 7);
        if (month > day.slice(0, 7)) return { errors: ["Mês futuro: não há dados para atualizar."] };
        const run = await marketingStore.claim("refresh:goals");
        if (!run) return { tooSoon: true };
        try {
            const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
            const meta = await marketingIncremental.ensureMeta({ since: `${month}-01`, until: last < day ? last : day }, true);
            let crmQueued = true;
            await getComercialSyncQueue().add("comercial-refresh", { trigger: "refresh" }, { jobId: `comercial-refresh-${Math.floor(Date.now() / 60_000)}`, removeOnComplete: 50, removeOnFail: 50 })
                .catch((e: any) => { crmQueued = false; console.error("[Meta] fila do CRM:", e?.message || e); });
            await supabase.from("marketing_sync_runs").update({ status: "complete", finished_at: new Date().toISOString() }).eq("id", run);
            return { ok: true, crmQueued, warnings: (meta as any)?.warnings || [], message: crmQueued ? "Gasto da Meta atualizado. CRM na fila: leads e reuniões novos aparecem em 1 a 3 minutos." : "Gasto da Meta atualizado. Não foi possível pedir a atualização do CRM agora." };
        } catch (error) {
            await marketingStore.fail(run).catch(() => undefined);
            throw error;
        }
    }

    /**
     * Aba Meta: meta do mês + realizado de cada indicador.
     * Cada pessoa recebe só os blocos dela: financeiro (todos), operacional (funcionário e admin),
     * marketing (leads, custo por lead, verba) e comercial (reuniões, no-show).
     */
    static async overview(monthInput: unknown, view: GoalsView) {
        const day = today();
        const month = isMonth(monthInput) ? monthInput : day.slice(0, 7);
        const elapsed = monthElapsed(month, day);
        const { since, until } = monthBoundsUtc(month);
        const none = Promise.resolve([] as any[]);
        const [goal, stages, finance, leads, internal, spendRows, events, contracts, operational] = await Promise.all([
            this.goalOf(month),
            this.stages(),
            FinanceService.overview({ month }).catch((e) => { console.error("[Meta] financeiro:", e?.message || e); return null; }),
            view.marketing ? readAll("crm_leads", "id, phone_key, campaign, ad", (q) => q.gte("created_at", since).lt("created_at", until)) : none,
            view.marketing ? internalPhoneKeys() : Promise.resolve(new Set<string>()),
            view.marketing ? readAll("marketing_meta_daily", "day, spend, actions", (q) => q.eq("level", "account").gte("day", `${month}-01`).lt("day", `${nextMonth(month)}-01`)) : none,
            view.comercial ? readAll("crm_stage_events", "business_id, to_stage, moved_at, observed_at", (q) => q.gte("observed_at", since)) : none,
            view.operational ? ContractsService.loadContracts().catch(() => []) : none,
            view.operational ? OperationalDelayService.overview(month, view).catch((e) => { console.error("[Meta] atrasos:", e?.message || e); return { error: "Não foi possível calcular os atrasos agora." }; }) : Promise.resolve(null),
        ]);

        // Leads = resultado de lead que a Meta conta (mesmo número de Marketing › "Leads no período").
        // Se a pessoa preenche de novo, a Meta conta de novo: é mais um resultado pago.
        const actions: Record<string, number> = {};
        for (const r of spendRows as any[]) for (const [k, v] of Object.entries(r.actions || {})) actions[k] = (actions[k] || 0) + Number(v || 0);
        const metaLeads = pickResult(actions);
        const leadsCount = metaLeads.type && metaLeads.type !== "link_click" && metaLeads.type !== "purchase" ? metaLeads.count : 0;
        // Conferência no CRM: pessoas novas no mês com UTM (sem números internos). Quem preenche 2 vezes conta 1.
        const real = leads.filter((l: any) => !l.phone_key || !internal.has(l.phone_key));
        const crmPeople = real.filter((l: any) => l.campaign || l.ad).length;
        const withoutUtm = real.length - crmPeople;
        const spend = round2(spendRows.reduce((t: number, r: any) => t + Number(r.spend || 0), 0));
        const lastSpendDay = spendRows.map((r: any) => String(r.day)).sort().pop() || null;
        const cpl = leadsCount ? round2(spend / leadsCount) : null;
        const meetings = businessesEnteringStage(events as StageEventRow[], stages.meeting, month).length;
        const noShows = businessesEnteringStage(events as StageEventRow[], stages.noShow, month).length;
        const noShowPct = meetings ? Math.round((noShows / meetings) * 1000) / 10 : null;
        const renewal = renewalsOfMonth(contracts, month);
        const received = finance ? Number(finance.kpis.receivedThisMonth || 0) : null;
        const projected = finance?.projected ? Number(finance.projected.gross || 0) : null;

        const g = goal;
        const full = {
            month, day, elapsed: Math.round(elapsed * 1000) / 1000, goal: g, stages,
            revenue: {
                realized: received, projected,
                goal: g?.revenueGoal ?? null, superGoal: g?.revenueSuperGoal ?? null,
                missingToGoal: g?.revenueGoal && received !== null ? round2(Math.max(0, g.revenueGoal - received)) : null,
                missingToSuper: g?.revenueSuperGoal && received !== null ? round2(Math.max(0, g.revenueSuperGoal - received)) : null,
                ...goalStatus(received, g?.revenueGoal ?? null, "up", elapsed),
            },
            leads: { actual: leadsCount, crmPeople, withoutUtm, lastDay: lastSpendDay, goal: g?.leadsGoal ?? null, ...goalStatus(leadsCount, g?.leadsGoal ?? null, "up", elapsed) },
            cpl: { actual: cpl, goal: g?.cplGoal ?? null, ...goalStatus(cpl, g?.cplGoal ?? null, "down", elapsed) },
            adSpend: { actual: spend, goal: g?.adSpendGoal ?? null, lastDay: lastSpendDay, ...goalStatus(spend, g?.adSpendGoal ?? null, "budget", elapsed) },
            meetings: { actual: meetings, goal: g?.meetingsGoal ?? null, stage: stages.meeting, ...goalStatus(meetings, g?.meetingsGoal ?? null, "up", elapsed) },
            noShow: { actual: noShows, pct: noShowPct, goalPct: g?.noShowGoalPct ?? null, stage: stages.noShow, ...goalStatus(noShowPct, g?.noShowGoalPct ?? null, "down", elapsed) },
            renewal: { ...renewal, goalPct: g?.renewalGoalPct ?? null, goalValue: g?.renewalGoalPct ? round2(renewal.dueValue * g.renewalGoalPct / 100) : null, ...goalStatus(renewal.rate, g?.renewalGoalPct ?? null, "up", 1) },
            caveats: [
                "Reuniões e no-show contam quando o negócio cai na etapa do CRM. A sincronização roda de hora em hora: se o negócio passar pela etapa e sair antes disso, não conta.",
                "Leads = resultados de lead contados pela Meta (igual a Marketing: quem preenche de novo conta de novo). Custo por lead = investido ÷ esses leads. Embaixo, a conferência no CRM: pessoas novas com UTM.",
            ],
        };
        const sections = { finance: view.finance, operational: view.operational, marketing: view.marketing, comercial: view.comercial };
        const shownGoal = g && {
            month: g.month, revenueGoal: g.revenueGoal, revenueSuperGoal: g.revenueSuperGoal,
            ...(view.marketing ? { cplGoal: g.cplGoal, leadsGoal: g.leadsGoal, adSpendGoal: g.adSpendGoal } : {}),
            ...(view.comercial ? { meetingsGoal: g.meetingsGoal, noShowGoalPct: g.noShowGoalPct } : {}),
            ...(view.operational ? { renewalGoalPct: g.renewalGoalPct } : {}),
        };
        return {
            month: full.month, day: full.day, elapsed: full.elapsed, goal: view.isAdmin ? g : shownGoal, sections,
            revenue: full.revenue,
            bonus: { revenue: REVENUE_BONUS, renewal: RENEWAL_BONUS },
            ...(view.marketing ? { leads: full.leads, cpl: full.cpl, adSpend: full.adSpend } : {}),
            ...(view.comercial ? { meetings: full.meetings, noShow: full.noShow, stages } : {}),
            ...(view.operational ? { renewal: full.renewal, operational } : {}),
            caveats: [
                ...(view.comercial ? [full.caveats[0]] : []),
                ...(view.marketing ? [full.caveats[1]] : []),
                ...(view.operational ? ["Atraso: conta tarefa principal e subtarefa com responsável e vencimento. Vale até o fim do dia do vencimento. Adiamento feito depois de vencer só sai do atraso se o admin aprovar em Gestão operacional › Aprovar Tarefas."] : []),
            ],
        };
    }
}
