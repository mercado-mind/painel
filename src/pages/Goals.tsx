import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Loader2, RefreshCw } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MonthPicker } from "@/components/MonthPicker";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { OperationalDelaysCard, type OperationalData } from "@/components/goals/OperationalDelaysCard";

type Status = "sem_meta" | "batida" | "no_ritmo" | "abaixo" | "ok" | "acima";
interface Metric { actual: number | null; goal: number | null; pct: number | null; expected: number | null; status: Status }
interface Overview {
  month: string; day: string; elapsed: number;
  goal: Record<string, number | null> | null;
  revenue: { realized: number | null; projected: number | null; goal: number | null; superGoal: number | null; missingToGoal: number | null; missingToSuper: number | null; pct: number | null; expected: number | null; status: Status };
  sections: { finance: boolean; operational: boolean; marketing: boolean; comercial: boolean };
  bonus: { revenue: { goal: number; superGoal: number; extras: string }; renewal: { perPerson: number } };
  leads?: Metric & { withoutUtm?: number; crmPeople?: number }; cpl?: Metric; adSpend?: Metric & { lastDay: string | null }; meetings?: Metric & { stage: string };
  noShow?: { actual: number; pct: number | null; goalPct: number | null; stage: string; status: Status };
  operational?: OperationalData | null;
  renewal?: {
    count: number; renewedCount: number; dueValue: number; renewedValue: number; openValue: number; rate: number | null; goalPct: number | null; goalValue: number | null; status: Status;
    list: Array<{ storeName: string; contractId: number | string; endDate: string; monthlyValue: number; renewed: boolean; renewedMonthlyValue: number | null; outcome: string | null }>;
  };
  caveats: string[];
}

const brl = (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: digits }));
const short = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(v, 0));
const int = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("pt-BR"));
const pctTxt = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const date = (d: string) => d.split("-").reverse().join("/");
const monthTitle = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

const CHIP: Record<Status, { label: string; cls: string } | null> = {
  sem_meta: null,
  batida: { label: "Meta batida", cls: "bg-emerald-100 text-emerald-700" },
  no_ritmo: { label: "No ritmo", cls: "bg-emerald-50 text-emerald-700" },
  abaixo: { label: "Abaixo do ritmo", cls: "bg-amber-100 text-amber-800" },
  ok: { label: "Dentro da meta", cls: "bg-emerald-100 text-emerald-700" },
  acima: { label: "Acima do limite", cls: "bg-red-100 text-red-700" },
};
function Chip({ status, final }: { status: Status; final?: boolean }) {
  const c = CHIP[status];
  const label = final && status === "abaixo" ? "Abaixo da meta" : c?.label;
  return c ? <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", c.cls)}>{label}</span> : null;
}

/** Barra com dois limitadores: marca da meta no meio e a super meta no fim. */
function RevenueHero({ r, month, bonus }: { r: Overview["revenue"]; month: string; bonus: Overview["bonus"]["revenue"] }) {
  const realized = r.realized ?? 0;
  const projected = r.projected ?? 0;
  const goal = r.goal;
  const end = Math.max(r.superGoal || 0, goal ? goal * 1.25 : 0, projected, realized, 1);
  const at = (v: number) => `${Math.min(100, Math.max(0, (v / end) * 100))}%`;
  const headline = !goal ? "Sem meta de faturamento"
    : realized >= goal ? (r.superGoal && realized < r.superGoal ? `${brl(r.superGoal - realized)} para a super meta` : "Super meta batida")
    : `${brl(goal - realized)} para atingir a meta`;
  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#0b2a4a] via-[#123e62] to-[#1b5e72] p-5 text-white shadow-sm md:p-6">
      <div className="grid gap-6 md:grid-cols-[minmax(0,300px)_1fr] md:items-center">
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-sm text-white/80">Meta de faturamento · {monthTitle(month)}<HelpButton title="Meta de faturamento" help={HELP["goal.revenue"]} className="text-white/70 hover:text-white" /></p>
          <p className="mt-1 text-2xl font-bold leading-tight md:text-3xl">{headline}</p>
          <p className="mt-2 text-xs text-white/75">
            {brl(realized)} recebido{goal ? ` de ${brl(goal)} · ${pctTxt(r.pct)}` : ""}
          </p>
          {r.projected !== null && <p className="text-xs text-white/60">Projetado no mês: {brl(projected)}</p>}
          <p className="mt-2 text-xs text-amber-100">Bônus: {brl(bonus.goal, 0)} por pessoa na meta · {brl(bonus.superGoal, 0)} na super meta · {bonus.extras}</p>
        </div>
        <div className="min-w-0 pt-6">
          <div className="relative h-4 rounded-full bg-white/15 ring-1 ring-white/20">
            {projected > realized && <div className="absolute inset-y-0 left-0 rounded-full bg-white/25" style={{ width: at(projected) }} title={`Projetado ${brl(projected)}`} />}
            <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-300 to-emerald-400" style={{ width: at(realized) }} title={`Recebido ${brl(realized)}`} />
            {goal && (
              <div className="absolute -top-6 bottom-[-6px] w-0" style={{ left: at(goal) }}>
                <span className="absolute -top-0.5 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold">Meta {short(goal)}</span>
                <div className="absolute top-4 h-[calc(100%-1rem)] w-[3px] -translate-x-1/2 rounded bg-white" />
              </div>
            )}
            {r.superGoal && (
              <div className="absolute -top-1.5 -bottom-1.5 w-0" style={{ left: at(r.superGoal) }}>
                <div className="absolute inset-y-0 w-[3px] -translate-x-1/2 rounded bg-amber-300" />
                <span className="absolute top-full mt-1 -translate-x-full whitespace-nowrap text-[11px] font-semibold text-amber-200">Super meta {short(r.superGoal)}</span>
              </div>
            )}
          </div>
          <div className="mt-8 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/70">
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-3 rounded bg-emerald-400" />Recebido</span>
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-3 rounded bg-white/30" />Projetado (a receber + vencidos)</span>
            {r.missingToSuper !== null && realized < (goal || 0) && <span>Super meta: faltam {brl(r.missingToSuper)}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function GoalCard({ title, help, value, goalText, sub, progress, status, tone, final }: { title: string; help: string; value: string; goalText: string | null; sub?: string; progress: number | null; status: Status; tone?: "down"; final?: boolean }) {
  const width = progress === null ? 0 : Math.min(100, Math.max(0, progress));
  const bar = status === "acima" ? "bg-red-500" : status === "abaixo" ? "bg-amber-500" : "bg-emerald-500";
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">{title}<HelpButton title={title} help={HELP[help]} className="-mt-0.5" /></p>
          <Chip status={status} final={final} />
        </div>
        <p className="text-2xl font-bold leading-tight text-slate-900">{value}</p>
        <p className="text-xs text-slate-500">{goalText ?? "Sem meta para este mês"}</p>
        {progress !== null && (
          <div className="h-2 rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(width)} aria-valuemin={0} aria-valuemax={100} aria-label={title}>
            <div className={cn("h-2 rounded-full", tone === "down" && status === "ok" ? "bg-emerald-500" : bar)} style={{ width: `${width}%` }} />
          </div>
        )}
        {sub && <p className="text-xs text-slate-500">{sub}</p>}
      </CardContent>
    </Card>
  );
}

const OUTCOME: Record<string, string> = { renovado: "Renovado", em_negociacao: "Em negociação", nao_renovado: "Não renovou" };

/** Aba Meta: meta do mês × realizado. Cada pessoa vê só os blocos dela (o servidor filtra). As metas se configuram em Configurações › Meta. */
export default function Goals() {
  const [month, setMonth] = useState(() => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7));
  const query = useQuery<Overview>({ queryKey: ["goals", "overview", month], queryFn: () => apiGet("/api/goals/overview", { month }) as Promise<Overview>, staleTime: 60_000 });
  const d = query.data;
  const { toast } = useToast();
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    try {
      setRefreshing(true);
      const r = await apiPost("/api/goals/refresh", { month }) as { message?: string; crmQueued?: boolean };
      toast({ title: "Atualizando", description: r.message });
      await queryClient.invalidateQueries({ queryKey: ["goals"] });
      // O CRM é sincronizado pelo worker: busca de novo quando ele termina.
      if (r.crmQueued) for (const ms of [60_000, 150_000]) setTimeout(() => queryClient.invalidateQueries({ queryKey: ["goals"] }), ms);
    } catch (error: unknown) {
      toast({ title: "Não foi possível atualizar", description: error instanceof Error ? error.message : "", variant: "destructive" });
    } finally { setRefreshing(false); }
  };
  const paceText = (m: Metric, fmt: (v: number) => string) => (m.expected !== null && d && d.elapsed > 0 && d.elapsed < 1 ? `Para estar no ritmo hoje: ${fmt(m.expected)}` : undefined);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Meta</h1>
        <div className="flex items-center gap-2">
          <MonthPicker value={month} onChange={setMonth} />
          <Button type="button" variant="outline" size="sm" className="h-9" disabled={refreshing} onClick={refresh}><RefreshCw className={cn("mr-1 h-4 w-4", refreshing && "animate-spin")} />Atualizar</Button>
        </div>
      </div>

      {query.isLoading && <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
      {query.isError && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar a meta."}</CardContent></Card>}

      {d && (
        <>
          {!d.goal && (
            <Card className="border-blue-200 bg-blue-50"><CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm text-blue-900">
              <span>Ainda não há meta para {monthTitle(d.month)}. Os números abaixo mostram só o realizado.</span>
              {isAdmin && <Button asChild size="sm"><Link to="/configuracoes/meta">Definir a meta do mês</Link></Button>}
            </CardContent></Card>
          )}

          <RevenueHero r={d.revenue} month={d.month} bonus={d.bonus.revenue} />

          {d.sections.operational && d.operational && <OperationalDelaysCard d={d.operational} isAdmin={isAdmin} />}

          {(d.leads || d.meetings || d.renewal) && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {d.leads && <GoalCard title="Leads gerados" help="goal.leads" value={int(d.leads.actual)} status={d.leads.status}
              goalText={d.leads.goal !== null ? `Meta: ${int(d.leads.goal)} · ${pctTxt(d.leads.pct)}` : null} progress={d.leads.pct} sub={[paceText(d.leads, int), d.leads.crmPeople !== undefined ? `No CRM: ${int(d.leads.crmPeople)} pessoas novas com UTM${d.leads.withoutUtm ? ` (+${int(d.leads.withoutUtm)} sem UTM, quiz não concluído)` : ""}` : null].filter(Boolean).join(" · ") || undefined} />}
            {d.cpl && <GoalCard title="Custo por lead" help="goal.cpl" value={brl(d.cpl.actual)} status={d.cpl.status} tone="down"
              goalText={d.cpl.goal !== null ? `Máximo: ${brl(d.cpl.goal)}` : null} progress={d.cpl.pct} />}
            {d.adSpend && <GoalCard title="Investimento em tráfego" help="goal.spend" value={brl(d.adSpend.actual)} status={d.adSpend.status}
              goalText={d.adSpend.goal !== null ? `Verba: ${brl(d.adSpend.goal)} · ${pctTxt(d.adSpend.pct)} usado` : null} progress={d.adSpend.pct}
              sub={[paceText(d.adSpend, (v) => brl(v)), d.adSpend.lastDay ? `Dados da Meta até ${date(d.adSpend.lastDay)}` : null].filter(Boolean).join(" · ") || undefined} />}
            {d.meetings && <GoalCard title="Reuniões agendadas" help="goal.meetings" value={int(d.meetings.actual)} status={d.meetings.status}
              goalText={d.meetings.goal !== null ? `Meta: ${int(d.meetings.goal)} · ${pctTxt(d.meetings.pct)}` : null} progress={d.meetings.pct}
              sub={[paceText(d.meetings, int), `Etapa: ${d.meetings.stage}`].filter(Boolean).join(" · ")} />}
            {d.noShow && d.meetings && <GoalCard title="No-show" help="goal.noshow" value={pctTxt(d.noShow.pct)} status={d.noShow.status} tone="down"
              goalText={d.noShow.goalPct !== null ? `Máximo: ${pctTxt(d.noShow.goalPct)}` : null}
              progress={d.noShow.goalPct && d.noShow.pct !== null ? Math.round((d.noShow.pct / d.noShow.goalPct) * 1000) / 10 : null}
              sub={`${int(d.noShow.actual)} de ${int(d.meetings.actual)} agendadas · Etapa: ${d.noShow.stage}`} />}
            {d.renewal && <GoalCard title="Renovação do mês" help="goal.renewal" value={pctTxt(d.renewal.rate)} status={d.renewal.status} final
              goalText={d.renewal.goalPct !== null ? `Meta: ${pctTxt(d.renewal.goalPct)}${d.renewal.goalValue !== null ? ` (${brl(d.renewal.goalValue)}/mês)` : ""}` : null}
              progress={d.renewal.goalPct && d.renewal.rate !== null ? Math.round((d.renewal.rate / d.renewal.goalPct) * 1000) / 10 : null}
              sub={`${d.renewal.renewedCount} de ${d.renewal.count} contratos · ${brl(d.renewal.renewedValue)} de ${brl(d.renewal.dueValue)}/mês · Bônus: ${brl(d.bonus.renewal.perPerson, 0)} por pessoa do operacional ao bater a meta`} />}
          </div>
          )}

          {d.renewal && <Card className="min-w-0 border-slate-200 shadow-sm">
            <CardHeader><CardTitle className="text-base">Contratos que vencem em {monthTitle(d.month)}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              {d.renewal.list.length === 0 ? <p className="text-sm text-slate-500">Nenhum contrato vence neste mês.</p> : (
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 pr-3">Cliente</th><th className="pb-2 pr-3">Vence</th><th className="pb-2 pr-3">Mensal</th><th className="pb-2">Situação</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {d.renewal.list.map((r) => (
                      <tr key={String(r.contractId)}>
                        <td className="py-2 pr-3 font-medium">{r.storeName}</td>
                        <td className="py-2 pr-3">{date(r.endDate)}</td>
                        <td className="py-2 pr-3">{brl(r.monthlyValue)}</td>
                        <td className="py-2">
                          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", r.renewed ? "bg-emerald-100 text-emerald-700" : r.outcome === "nao_renovado" ? "bg-red-100 text-red-700" : r.outcome === "em_negociacao" ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600")}>
                            {r.outcome ? OUTCOME[r.outcome] || r.outcome : "Em aberto"}
                          </span>
                          {r.renewed && r.renewedMonthlyValue !== null && <span className="ml-2 text-xs text-slate-500">novo: {brl(r.renewedMonthlyValue)}/mês</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>}

          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">{d.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
        </>
      )}
    </div>
  );
}
