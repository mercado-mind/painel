/** Metas mensais por cliente (uma por cliente e por mês) e o andamento do mês (dados de ml_client_commerce_daily). */
import { supabase } from "../config/supabase";
import { previousLocalDate } from "../utils/commerceDaily";
import { sumCommerceDaily } from "./clientCommerceMetricsService";

export type ClientGoal = { revenue: number | null; ads_investment: number | null; roas: number | null; tacos: number | null };
const FIELDS = ["revenue", "ads_investment", "roas", "tacos"] as const;

export class GoalError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export function cleanGoal(body: any): ClientGoal {
  const out: any = {};
  for (const f of FIELDS) {
    const v = body?.[f];
    if (v === null || v === undefined || v === "") { out[f] = null; continue; }
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n) || n < 0) throw new GoalError(400, `Valor inválido em ${f}.`);
    if (f === "tacos" && n > 100) throw new GoalError(400, "TACOS é um percentual de 0 a 100.");
    out[f] = Math.round(n * 100) / 100;
  }
  return out;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export function assertMonth(month: unknown): string {
  const m = String(month ?? "");
  if (!MONTH.test(m)) throw new GoalError(400, "Mês inválido (use AAAA-MM).");
  return m;
}

const num = (v: any) => (v === null || v === undefined ? null : Number(v));

/** Metas de todos os clientes em um mês. */
export async function listGoals(month: string): Promise<Record<string, ClientGoal & { updated_at: string }>> {
  const { data, error } = await supabase.from("client_goals").select("owner_id, revenue, ads_investment, roas, tacos, updated_at").eq("month", assertMonth(month));
  if (error) throw new GoalError(500, "Não foi possível carregar as metas.");
  return Object.fromEntries((data || []).map((r: any) => [r.owner_id, { revenue: num(r.revenue), ads_investment: num(r.ads_investment), roas: num(r.roas), tacos: num(r.tacos), updated_at: r.updated_at }]));
}

export async function saveGoal(ownerId: string, month: string, goal: ClientGoal, by: string) {
  const { error } = await supabase.from("client_goals").upsert(
    { owner_id: ownerId, month: assertMonth(month), ...goal, updated_at: new Date().toISOString(), updated_by: by },
    { onConflict: "owner_id,month" },
  );
  if (error) throw new GoalError(500, "Não foi possível salvar as metas.");
}

/** Copia as metas de um mês para outro. Nunca sobrescreve: só entra quem ainda não tem meta no mês de destino. */
export async function copyGoals(fromMonth: string, toMonth: string, by: string): Promise<{ copied: number; skipped: number }> {
  const from = assertMonth(fromMonth), to = assertMonth(toMonth);
  if (from === to) throw new GoalError(400, "Escolha meses diferentes para copiar.");
  const [source, target] = await Promise.all([
    supabase.from("client_goals").select("owner_id, revenue, ads_investment, roas, tacos").eq("month", from),
    supabase.from("client_goals").select("owner_id").eq("month", to),
  ]);
  if (source.error || target.error) throw new GoalError(500, "Não foi possível copiar as metas.");
  const already = new Set((target.data || []).map((r: any) => r.owner_id));
  const rows = (source.data || []).filter((r: any) => !already.has(r.owner_id)).map((r: any) => ({
    owner_id: r.owner_id, month: to, revenue: r.revenue, ads_investment: r.ads_investment, roas: r.roas, tacos: r.tacos, updated_at: new Date().toISOString(), updated_by: by,
  }));
  if (rows.length) {
    const { error } = await supabase.from("client_goals").upsert(rows, { onConflict: "owner_id,month", ignoreDuplicates: true });
    if (error) throw new GoalError(500, "Não foi possível copiar as metas.");
  }
  return { copied: rows.length, skipped: (source.data || []).length - rows.length };
}

const pad = (n: number) => String(n).padStart(2, "0");
export function monthRange(month: string, yesterday: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new GoalError(400, "Mês inválido (use AAAA-MM).");
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = `${month}-01`;
  const last = `${month}-${pad(daysInMonth)}`;
  if (from > yesterday) throw new GoalError(400, "Esse mês ainda não tem dias fechados.");
  const to = last < yesterday ? last : yesterday;
  const daysElapsed = Number(to.slice(8, 10));
  return { from, to, daysInMonth, daysElapsed, isCurrentMonth: to !== last };
}

export async function goalProgress(ownerId: string, month?: string) {
  const yesterday = previousLocalDate();
  const range = monthRange(month || yesterday.slice(0, 7), yesterday);
  const [{ data: account }, { data: goalRow }, { data: rows, error }] = await Promise.all([
    supabase.from("ml_tokens").select("owner_id, client_name").eq("owner_id", ownerId).limit(1).maybeSingle(),
    supabase.from("client_goals").select("revenue, ads_investment, roas, tacos, updated_at").eq("owner_id", ownerId).eq("month", range.from.slice(0, 7)).maybeSingle(),
    supabase.from("ml_client_commerce_daily")
      .select("metric_date,total_revenue,visits,orders,ads_revenue,ads_investment,roas,tacos,ads_organic_revenue,ads_collected_at,ads_audit_data")
      .eq("owner_id", ownerId).gte("metric_date", range.from).lte("metric_date", range.to).order("metric_date"),
  ]);
  if (error) throw new GoalError(500, "Não foi possível carregar os números do mês.");
  if (!account) throw new GoalError(404, "Cliente não encontrado.");
  const actual = sumCommerceDaily((rows || []) as any);
  const daysWithData = new Set((rows || []).map((r: any) => r.metric_date)).size;
  const factor = range.isCurrentMonth && range.daysElapsed > 0 ? range.daysInMonth / range.daysElapsed : 1;
  return {
    client: { ownerId, name: account.client_name || "Cliente" },
    month: range.from.slice(0, 7),
    period: { from: range.from, to: range.to },
    daysElapsed: range.daysElapsed, daysInMonth: range.daysInMonth, isCurrentMonth: range.isCurrentMonth, daysWithData,
    goals: goalRow ? { revenue: num(goalRow.revenue), ads_investment: num(goalRow.ads_investment), roas: num(goalRow.roas), tacos: num(goalRow.tacos) } : null,
    actual: { revenue: actual.revenue, adsInvestment: actual.adsInvestment, adsRevenue: actual.adsRevenue, roas: actual.roas, tacos: actual.tacos, adsAvailable: actual.adsAvailable },
    projection: { revenue: Math.round(actual.revenue * factor * 100) / 100, adsInvestment: Math.round(actual.adsInvestment * factor * 100) / 100 },
  };
}
