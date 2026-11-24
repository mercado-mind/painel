import { supabase } from "../config/supabase";
import { baseHealth, HealthContract } from "./baseHealthRules";

const todaySaoPaulo = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/** Saúde da base calculada dos contratos de gestão (tabela contracts). */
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
    return baseHealth(contracts, today);
}
