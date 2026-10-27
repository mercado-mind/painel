/**
 * Financeiro da Central (somente admin): entradas, saídas, DRE e KPIs.
 * Lê as tabelas fin_* (histórico importado do banco financeiro) + contratos.
 */
import { supabase } from "../config/supabase";
import { isMissingTableError } from "./capacityRules";
import { ContractsService } from "./contractsService";
import { addMonths } from "./contractsRules";
import { Entry, Expense, FixedCost, asaasReceivables, buildDre, cashByMonth, costsSummary, dueDateForMonth, fixedCostActiveIn, monthCosts, mrrKpis, nextMonthRenewalProjection, paymentListMonth, paymentsSummary } from "./financeRules";

export class FinanceTablesMissingError extends Error {
    constructor() { super("As tabelas do Financeiro ainda não foram criadas neste banco."); }
}

const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

async function readAll(table: string, columns: string) {
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(table).select(columns).order("id").range(from, from + 999);
        if (error) {
            if (isMissingTableError(error)) throw new FinanceTablesMissingError();
            throw error;
        }
        rows.push(...(data || []));
        if ((data || []).length < 1000) break;
    }
    return rows;
}

const EXPENSE_COLUMNS = "id, source, fixed_cost_id, funding_source, reference_month, due_date, paid_at, planned_value, actual_value, status, cost_class, category, description, payment_method, notes";
const FIXED_COLUMNS = "id, legacy_id, description, category, cost_class, monthly_value, payment_method, due_day, start_month, end_month, status, funding_source, notes";
const CLASSES = ["operacao", "crescimento", "protecao"];
const SOURCES = ["Caixa operacional", "Caixa"];

function toExpense(row: any): Expense & { id: number; source: string; paymentMethod: string | null; notes: string | null; fixedCostId: number | null } {
    return {
        id: row.id, source: row.source, fixedCostId: row.fixed_cost_id, referenceMonth: row.reference_month, dueDate: row.due_date, paidAt: row.paid_at,
        plannedValue: row.planned_value === null ? null : Number(row.planned_value), actualValue: row.actual_value === null ? null : Number(row.actual_value),
        status: row.status, costClass: row.cost_class, category: row.category, description: row.description,
        fundingSource: row.funding_source, variable: String(row.funding_source || "").trim() === "Caixa",
        paymentMethod: row.payment_method || null, notes: row.notes || null,
    };
}

function toFixed(row: any): FixedCost & Record<string, any> {
    return {
        id: row.id, legacyId: row.legacy_id, description: row.description, category: row.category, costClass: row.cost_class,
        monthlyValue: Number(row.monthly_value || 0), paymentMethod: row.payment_method, dueDay: row.due_day,
        startMonth: row.start_month, endMonth: row.end_month, status: row.status, fundingSource: row.funding_source || "Caixa operacional", notes: row.notes,
    };
}

const monthParam = (value: unknown) => (/^\d{4}-\d{2}$/.test(String(value || "")) ? String(value) : new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7));
const num = (value: unknown) => (value === "" || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));

export class FinanceService {
    /**
     * Gera/atualiza os lançamentos do mês a partir dos custos fixos vigentes
     * (como o financeiro antigo): não mexe nos já pagos; remove pendentes de
     * custos que deixaram de valer no mês.
     */
    static async renewPayments(month: string) {
        const [{ data: costs, error: costsError }, { data: existing, error: existingError }] = await Promise.all([
            supabase.from("fin_fixed_costs").select(FIXED_COLUMNS),
            supabase.from("fin_expenses").select("id, fixed_cost_id, status").eq("reference_month", `${month}-01`).not("fixed_cost_id", "is", null),
        ]);
        if (costsError) throw costsError;
        if (existingError) throw existingError;
        const byCost = new Map((existing || []).map((row: any) => [Number(row.fixed_cost_id), row]));
        let created = 0, updated = 0, removed = 0;
        for (const raw of costs || []) {
            const cost = toFixed(raw);
            const current: any = byCost.get(Number(cost.id));
            if (!fixedCostActiveIn(cost, month)) {
                if (current && current.status === "pendente") {
                    const { error } = await supabase.from("fin_expenses").delete().eq("id", current.id);
                    if (error) throw error;
                    removed += 1;
                }
                continue;
            }
            const row = {
                fixed_cost_id: cost.id, reference_month: `${month}-01`, due_date: dueDateForMonth(month, cost.dueDay),
                description: cost.description, category: cost.category, cost_class: cost.costClass, planned_value: cost.monthlyValue,
                payment_method: cost.paymentMethod, funding_source: cost.fundingSource,
            };
            if (!current) {
                const { error } = await supabase.from("fin_expenses").insert({ ...row, source: "custo_fixo", status: "pendente" });
                if (error) throw error;
                created += 1;
            } else if (current.status !== "pago") {
                const { error } = await supabase.from("fin_expenses").update(row).eq("id", current.id);
                if (error) throw error;
                updated += 1;
            }
        }
        return { created, updated, removed };
    }

    /** Aba Pagamentos: lançamentos do mês (custos fixos + avulsos) e cards previsto/pago/em aberto. */
    static async payments(monthInput: unknown) {
        const month = monthParam(monthInput);
        await this.renewPayments(month);
        const rows = (await readAll("fin_expenses", EXPENSE_COLUMNS)).map(toExpense);
        const list = rows.filter((e) => e.status !== "cancelado" && paymentListMonth(e) === month)
            .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)) || a.id - b.id);
        return { month, summary: paymentsSummary(rows, month), rows: list };
    }

    /** Aba Custos: todos os custos fixos (inclusive inativos), avulsos do mês e cards. */
    static async costs(monthInput: unknown) {
        const month = monthParam(monthInput);
        const [fixedRows, expenseRows] = await Promise.all([readAll("fin_fixed_costs", FIXED_COLUMNS), readAll("fin_expenses", EXPENSE_COLUMNS)]);
        const fixed = fixedRows.map(toFixed).sort((a, b) => String(a.status).localeCompare(String(b.status)) || String(a.description).localeCompare(String(b.description), "pt-BR"));
        const expenses = expenseRows.map(toExpense);
        return {
            month,
            summary: { ...costsSummary(expenses, month), activeFixed: fixed.filter((c) => fixedCostActiveIn(c, month)).length, totalFixed: fixed.length },
            fixed,
            oneOff: expenses.filter((e) => e.source !== "custo_fixo" && paymentListMonth(e) === month),
        };
    }

    static async saveFixedCost(body: any, id?: string) {
        const row: any = {
            description: String(body?.description || "").trim(), category: body?.category ? String(body.category) : null,
            cost_class: CLASSES.includes(body?.costClass) ? body.costClass : "operacao",
            monthly_value: num(body?.monthlyValue) ?? 0, payment_method: body?.paymentMethod || null,
            due_day: Math.min(31, Math.max(1, num(body?.dueDay) ?? 5)),
            start_month: /^\d{4}-\d{2}/.test(String(body?.startMonth || "")) ? `${String(body.startMonth).slice(0, 7)}-01` : null,
            end_month: /^\d{4}-\d{2}/.test(String(body?.endMonth || "")) ? `${String(body.endMonth).slice(0, 7)}-01` : null,
            status: body?.status === "Inativo" ? "Inativo" : "Ativo",
            funding_source: SOURCES.includes(body?.fundingSource) ? body.fundingSource : "Caixa operacional",
            notes: body?.notes || null,
        };
        if (!row.description) return { errors: ["Informe a descrição do custo."] };
        if (!row.start_month) return { errors: ["Informe o mês de início."] };
        const result = id
            ? await supabase.from("fin_fixed_costs").update(row).eq("id", id).select("id").single()
            : await supabase.from("fin_fixed_costs").insert(row).select("id").single();
        if (result.error) throw result.error;
        await this.renewPayments(monthParam(body?.month));
        return { id: result.data?.id };
    }

    static async saveOneOff(body: any, id?: string) {
        const date = String(body?.date || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { errors: ["Informe a data do gasto."] };
        const value = num(body?.value);
        if (!value || value <= 0) return { errors: ["Informe o valor."] };
        const status = body?.status === "pago" ? "pago" : "pendente";
        const row: any = {
            source: "avulsa", description: String(body?.description || "").trim() || "Gasto avulso", category: body?.category || "Sem categoria",
            cost_class: CLASSES.includes(body?.costClass) ? body.costClass : "operacao", reference_month: `${date.slice(0, 7)}-01`,
            due_date: date, paid_at: status === "pago" ? date : null, planned_value: value, actual_value: value, status,
            payment_method: body?.paymentMethod || null, funding_source: SOURCES.includes(body?.fundingSource) ? body.fundingSource : "Caixa operacional",
            notes: body?.notes || null,
        };
        const result = id
            ? await supabase.from("fin_expenses").update(row).eq("id", id).eq("source", "avulsa").select("id").single()
            : await supabase.from("fin_expenses").insert(row).select("id").single();
        if (result.error) throw result.error;
        return { id: result.data?.id };
    }

    /** Dar baixa: marca como pago, com data e valor realizado. */
    static async pay(id: string, body: any) {
        const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.paidAt || "")) ? String(body.paidAt) : new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
        const value = num(body?.value);
        const { error } = await supabase.from("fin_expenses").update({ status: "pago", paid_at: paidAt, ...(value !== null ? { actual_value: value } : {}) }).eq("id", id);
        if (error) throw error;
        return { id };
    }

    /** Última sincronização do Asaas (para mostrar na tela). */
    static async asaasStatus() {
        const [{ data: runs }, { count }] = await Promise.all([
            supabase.from("integration_runs").select("kind, started_at, finished_at, ok, rows_read, rows_written, error").eq("integration", "asaas").order("id", { ascending: false }).limit(1),
            supabase.from("contract_receipts").select("id", { count: "exact", head: true }).eq("source", "asaas"),
        ]);
        return { configured: Boolean(process.env.ASAAS_API_KEY?.trim()), lastRun: runs?.[0] || null, receipts: count || 0 };
    }

    /** Sincroniza o Asaas sozinho se a última leitura tiver mais de 1 hora (falha não derruba a tela). */
    static async autoSyncAsaas() {
        if (!process.env.ASAAS_API_KEY?.trim()) return;
        const { data } = await supabase.from("integration_runs").select("started_at").eq("integration", "asaas").order("id", { ascending: false }).limit(1);
        const last = data?.[0]?.started_at ? Date.parse(String(data[0].started_at)) : 0;
        if (Date.now() - last < 60 * 60_000) return;
        const now = Date.now() - 3 * 3_600_000;
        const from = new Date(now - 120 * 86_400_000).toISOString().slice(0, 10);
        const to = new Date(now + 180 * 86_400_000).toISOString().slice(0, 10);
        await ContractsService.syncAsaas({ from, to }).catch((error) => console.warn("[Finance] Sync automático do Asaas falhou:", error?.response?.status || error?.message));
    }

    static async overview(params: { month?: string }) {
        const day = today();
        const month = /^\d{4}-\d{2}$/.test(String(params.month || "")) ? String(params.month) : day.slice(0, 7);
        const regime = "caixa" as const; // Pedro: só caixa
        await this.autoSyncAsaas();
        const [entryRows, expenseRows, config, contracts, asaasRows, legacy] = await Promise.all([
            readAll("fin_entries", "id, entry_date, amount, contract_model, client_name, legacy_contract_id"),
            readAll("fin_expenses", "id, source, fixed_cost_id, funding_source, reference_month, due_date, paid_at, planned_value, actual_value, status, cost_class, category, description"),
            supabase.from("fin_config").select("key, value"),
            ContractsService.loadContracts(),
            supabase.from("contract_receipts").select("id, contract_id, payer_id, due_date, amount, status, description, raw").in("status", ["pendente", "vencido"]),
            supabase.from("fin_legacy_contracts").select("legacy_id, months"),
        ]);
        if (config.error) throw config.error;
        const taxRate = Number((config.data || []).find((row: any) => row.key === "tax_rate")?.value ?? 0.06);
        const monthsByLegacy = new Map((legacy.data || []).map((row: any) => [Number(row.legacy_id), Number(row.months || 0)]));
        const entries: Entry[] = entryRows.map((row) => ({
            entryDate: String(row.entry_date), amount: Number(row.amount), contractModel: row.contract_model, clientName: row.client_name,
            months: row.legacy_contract_id ? monthsByLegacy.get(Number(row.legacy_contract_id)) ?? null : null,
        }));
        const expenses: Expense[] = expenseRows.map((row) => ({
            referenceMonth: row.reference_month, dueDate: row.due_date, paidAt: row.paid_at,
            plannedValue: row.planned_value === null ? null : Number(row.planned_value), actualValue: row.actual_value === null ? null : Number(row.actual_value),
            status: row.status, costClass: row.cost_class, category: row.category, description: row.description,
            fundingSource: row.funding_source, variable: String(row.funding_source || "").trim() === "Caixa",
        }));
        const { data: payerRows } = await supabase.from("payers").select("id, name");
        const payerName = new Map((payerRows || []).map((p: any) => [String(p.id), String(p.name)]));
        const asaasOpen = (asaasRows.data || []).map((r: any) => ({
            dueDate: r.due_date, amount: Number(r.amount), status: r.status,
            client: (r.payer_id && payerName.get(String(r.payer_id))) || r.description || r.raw?.customer || null,
        }));
        const months = Array.from({ length: 6 }, (_, i) => addMonths(`${month}-01`, i - 5).slice(0, 7));
        const dre = buildDre({ month, regime, entries, expenses, taxRate });
        const kpis = mrrKpis(contracts, day);
        const costs = monthCosts(expenses, month);
        const costCards = costsSummary(expenses, month);
        const receivables = asaasReceivables(asaasOpen, day);
        return {
            month, regime, taxRate,
            asaas: await this.asaasStatus(),
            kpis: {
                ...kpis, operationalCost: dre.operational, profit: dre.profit, margin: dre.margin,
                totalCost: costs.total, variableCost: costCards.cashOutflow, variableCategories: costs.variableCategories,
                receivableThisMonth: receivables.open[0]?.amount || 0, overdue: receivables.overdue,
                renewalNextMonth: nextMonthRenewalProjection(contracts, day, kpis.ticket),
            },
            receivables,
            dre,
            dreByMonth: months.map((m) => {
                const d = buildDre({ month: m, regime, entries, expenses, taxRate });
                return { month: m, gross: d.gross, net: d.net, operational: d.operational, profit: d.profit, margin: d.margin };
            }),
            cash: cashByMonth(entries, expenses, months),
            entriesOfMonth: entryRows.filter((r) => String(r.entry_date).startsWith(month)).map((r) => ({ date: r.entry_date, client: r.client_name, amount: Number(r.amount), model: r.contract_model })),
            expensesOfMonth: expenseRows.filter((r) => String(r.reference_month || "").startsWith(month)).map((r) => ({
                description: r.description, category: r.category, costClass: r.cost_class, status: r.status,
                value: Number(r.actual_value ?? r.planned_value ?? 0), paidAt: r.paid_at,
            })),
        };
    }
}
