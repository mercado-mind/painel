/**
 * Financeiro da Central (somente admin): entradas, saídas, DRE e KPIs.
 * Lê as tabelas fin_* (histórico importado do banco financeiro) + contratos.
 */
import { supabase } from "../config/supabase";
import { isMissingTableError } from "./capacityRules";
import { ContractsService } from "./contractsService";
import { addMonths } from "./contractsRules";
import { Entry, Expense, Regime, buildDre, cashByMonth, mrrKpis, receivables } from "./financeRules";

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

export class FinanceService {
    static async overview(params: { month?: string; regime?: string }) {
        const day = today();
        const month = /^\d{4}-\d{2}$/.test(String(params.month || "")) ? String(params.month) : day.slice(0, 7);
        const regime: Regime = params.regime === "competencia" ? "competencia" : "caixa";
        const [entryRows, expenseRows, config, contracts, asaasRows, legacy] = await Promise.all([
            readAll("fin_entries", "id, entry_date, amount, contract_model, client_name, legacy_contract_id"),
            readAll("fin_expenses", "id, reference_month, due_date, paid_at, planned_value, actual_value, status, cost_class, category, description"),
            supabase.from("fin_config").select("key, value"),
            ContractsService.loadContracts(),
            supabase.from("contract_receipts").select("id, contract_id, due_date, amount, status").is("contract_id", null).in("status", ["pendente", "vencido"]),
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
        }));
        const months = Array.from({ length: 6 }, (_, i) => addMonths(`${month}-01`, i - 5).slice(0, 7));
        const dre = buildDre({ month, regime, entries, expenses, taxRate });
        const kpis = mrrKpis(contracts, day);
        return {
            month, regime, taxRate,
            kpis: { ...kpis, operationalCost: dre.operational, profit: dre.profit, margin: dre.margin },
            receivables: receivables(contracts, day, (asaasRows.data || []).map((r: any) => ({ dueDate: r.due_date, amount: Number(r.amount), status: r.status }))),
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
