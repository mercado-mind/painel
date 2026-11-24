import { supabase } from "../config/supabase";
import { baseHealth, HealthContract } from "./baseHealthRules";

const todaySaoPaulo = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 100) / 100;

/** O que é aquisição (marketing e comercial), não custo de manter o cliente. */
const ACQUISITION_CATEGORIES = new Set(["Tráfego Pago - Publicidade", "Prestação de serviço", "Investimento"]);
const isAcquisition = (row: any) => row.cost_class === "crescimento" || ACQUISITION_CATEGORIES.has(String(row.category || ""));
/** Imposto sobre faturamento entra pela alíquota, não como custo fixo. */
const isRevenueTax = (row: any) => String(row.description || "").trim().toLowerCase() === "impostos";

/**
 * Custo para manter um cliente no mês = custos do mês (financeiro) sem marketing/comercial
 * e sem o imposto sobre faturamento, ÷ clientes ativos.
 */
export async function costToServe(month: string, activeClients: number) {
    const [{ data, error }, { data: config }] = await Promise.all([
        supabase.from("fin_expenses").select("category, cost_class, description, planned_value, actual_value, status")
            .eq("reference_month", `${month}-01`).neq("status", "cancelado"),
        supabase.from("fin_config").select("key, value").eq("key", "tax_rate").maybeSingle(),
    ]);
    if (error) throw error;
    const byCategory = new Map<string, number>();
    for (const row of data || []) {
        if (isAcquisition(row) || isRevenueTax(row)) continue;
        const v = Number(row.actual_value ?? row.planned_value ?? 0);
        byCategory.set(String(row.category || "Outros"), (byCategory.get(String(row.category || "Outros")) || 0) + v);
    }
    const total = [...byCategory.values()].reduce((a, b) => a + b, 0);
    return {
        month,
        total: round(total),
        perClient: activeClients > 0 ? round(total / activeClients) : null,
        taxRate: Number(config?.value ?? 0.06),
        byCategory: [...byCategory.entries()].map(([category, value]) => ({ category, value: round(value) })).sort((a, b) => b.value - a.value),
    };
}

/** Saúde da base calculada dos contratos de gestão (tabela contracts) + custo de manter o cliente. */
export async function loadBaseHealth(today = todaySaoPaulo()) {
    const { data, error } = await supabase.from("contracts")
        .select("id, ml_token_id, payer_id, store_name, billing, status, monthly_value, total_value, months, start_date, end_date, cancelled_at");
    if (error) throw error;
    const contracts: HealthContract[] = (data || []).map((r: any) => ({
        id: r.id,
        clientKey: r.ml_token_id ? `ml:${r.ml_token_id}` : r.payer_id ? `payer:${r.payer_id}` : `loja:${String(r.store_name || r.id).trim().toLowerCase()}`,
        billing: r.billing, status: r.status,
        monthlyValue: r.monthly_value === null ? null : Number(r.monthly_value),
        totalValue: r.total_value === null ? null : Number(r.total_value),
        months: r.months === null ? null : Number(r.months),
        startDate: r.start_date, endDate: r.end_date, cancelledAt: r.cancelled_at || null,
    }));
    const health = baseHealth(contracts, today);
    const cost = await costToServe(today.slice(0, 7), health.active);
    const perMonthLeft = cost.perClient === null ? null : round(health.ticket * (1 - cost.taxRate) - cost.perClient);
    return {
        ...health,
        cost: {
            ...cost,
            leftPerClientMonth: perMonthLeft,
            leftPct: perMonthLeft === null || !health.ticket ? null : round((perMonthLeft / health.ticket) * 100),
            ltvNet: perMonthLeft === null || health.lifeMonths === null ? null : round(perMonthLeft * health.lifeMonths),
        },
    };
}
