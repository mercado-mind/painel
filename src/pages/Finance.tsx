import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { apiGet, apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CostsView, PaymentsView } from "@/components/finance/PaymentsCostsViews";

interface Overview {
  month: string;
  taxRate: number;
  asaas: { configured: boolean; receipts: number; lastRun: { kind: string; started_at: string; finished_at: string | null; ok: boolean | null; rows_read: number; rows_written: number; error: string | null } | null };
  kpis: {
    mrr: number; activeMensal: number; ticket: number; operationalCost: number; profit: number; margin: number | null;
    totalCost: number; variableCost: number; variableCategories: string[]; receivableThisMonth: number; overdue: number;
    renewalNextMonth: { month: string; count: number; ticket: number; estimated: number; list: Array<{ storeName: string; endDate: string }> };
  };
  receivables: {
    open: Array<{ month: string; amount: number; count: number }>;
    openList: Array<{ client: string | null; dueDate: string | null; amount: number }>;
    overdue: number;
    overdueList: Array<{ client: string | null; dueDate: string | null; amount: number }>;
  };
  dre: { lines: Array<{ key: string; label: string; value: number; pct: number | null }>; byCategory: Array<{ costClass: string; category: string; value: number }> };
  dreByMonth: Array<{ month: string; gross: number; net: number; operational: number; profit: number; margin: number | null }>;
  cash: Array<{ month: string; inflow: number; outflow: number; balance: number; pendingOut: number }>;
  entriesOfMonth: Array<{ date: string; client: string | null; amount: number; model: string | null }>;
  expensesOfMonth: Array<{ description: string | null; category: string | null; costClass: string; status: string; value: number; paidAt: string | null }>;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
const date = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const CLASS: Record<string, string> = { operacao: "Operação", crescimento: "Crescimento", protecao: "Proteção" };

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className={cn("mt-1 whitespace-nowrap font-bold leading-tight text-slate-900 [font-size:clamp(1.05rem,1.6vw,1.5rem)]", tone)}>{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      </CardContent>
    </Card>
  );
}

const PIE_COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2", "#db2777", "#65a30d", "#ea580c", "#475569"];
const VIEWS: Record<string, string> = { dre: "DRE", "entradas-saidas": "Entradas e saídas", "a-receber": "A receber", custos: "Custos", pagamentos: "Pagamentos" };
const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Central · Financeiro (somente admin, regime de caixa): DRE, entradas e saídas, a receber. */
export default function Finance() {
  const { view = "dre" } = useParams();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7));
  const [syncing, setSyncing] = useState(false);
  const query = useQuery<Overview>({
    queryKey: ["finance", "overview", month],
    queryFn: () => apiGet("/api/finance/overview", { month }) as Promise<Overview>,
    staleTime: 60_000,
  });
  const data = query.data;
  const sync = async () => {
    try {
      setSyncing(true);
      const r = await apiPost("/api/finance/asaas-sync") as { customers: number; payments: number; customersLinked: number };
      toast({ title: "Asaas sincronizado", description: `${r.customers} clientes, ${r.payments} cobranças lidas.` });
    } catch (error: unknown) {
      toast({ title: "Falha ao sincronizar o Asaas", description: error instanceof Error ? error.message : "", variant: "destructive" });
    } finally {
      setSyncing(false);
      await queryClient.invalidateQueries({ queryKey: ["finance"] });
    }
  };
  const pieData = (data?.dre.byCategory || []).filter((c) => c.value > 0);
  const pieTotal = pieData.reduce((t, c) => t + c.value, 0);
  const next = data?.kpis.renewalNextMonth;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Financeiro · {VIEWS[view] || "DRE"}</h1>
        <Input aria-label="Mês" type="month" className="h-9 w-40" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </div>

      {query.isLoading && <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
      {query.isError && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar o financeiro."}</CardContent></Card>}

      {data && next && (
        <>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
            <Kpi label="MRR" value={brl(data.kpis.mrr)} hint={`${data.kpis.activeMensal} contratos MRR ativos`} />
            <Kpi label="Ticket médio" value={brl(data.kpis.ticket)} hint="MRR ÷ contratos MRR ativos" />
            <Kpi label="A receber (este mês)" value={brl(data.kpis.receivableThisMonth)} hint={data.kpis.overdue ? `Vencidos: ${brl(data.kpis.overdue)}` : "Cobranças em aberto no Asaas"} />
            <Kpi label="Custo total do mês" value={brl(data.kpis.totalCost)} hint="Tudo o que foi pago no mês" />
            <Kpi label="Custo variável" value={brl(data.kpis.variableCost)} hint="Saída do caixa: fonte Caixa, pago no mês" />
            <Kpi label="Lucro líquido" value={brl(data.kpis.profit)} tone={data.kpis.profit < 0 ? "text-red-600" : "text-emerald-700"} />
            <Kpi label="Margem" value={data.kpis.margin === null ? "—" : `${data.kpis.margin}%`} hint="Lucro líquido ÷ receita bruta" />
            <Kpi label={`Renovação ${monthName(next.month)}`} value={brl(next.estimated)} hint={`${next.count} contratos × ${brl(next.ticket)}`} />
          </div>

          {view === "custos" && <CostsView month={month} />}
          {view === "pagamentos" && <PaymentsView month={month} />}

          {view === "dre" && (
            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">DRE de {monthName(data.month)}</CardTitle></CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-sm">
                      <tbody className="divide-y divide-slate-100">
                        {data.dre.lines.map((l) => (
                          <tr key={l.key} className={cn(["net", "contribution", "profit"].includes(l.key) && "font-semibold")}>
                            <td className="py-2 pr-3 text-slate-800">{l.label}</td>
                            <td className={cn("whitespace-nowrap py-2 pr-3 text-right", l.value < 0 && "text-red-600")}>{brl(l.value)}</td>
                            <td className="py-2 text-right text-xs text-slate-500">{l.pct === null ? "—" : `${l.pct}%`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-3 text-xs text-slate-500">Pelo caixa: o que entrou e o que foi pago no mês. Imposto = {Math.round(data.taxRate * 1000) / 10}% da receita bruta.</p>
                  </CardContent>
                </Card>
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Gastos por categoria</CardTitle></CardHeader>
                  <CardContent>
                    {pieData.length ? (
                      <div className="grid items-center gap-4 sm:grid-cols-2">
                        <div className="h-56">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie data={pieData} dataKey="value" nameKey="category" innerRadius="45%" outerRadius="85%" paddingAngle={1}>
                                {pieData.map((c, i) => <Cell key={`${c.costClass}-${c.category}`} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                              </Pie>
                              <Tooltip formatter={(value: number) => brl(value)} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <ul className="space-y-1 text-sm">
                          {pieData.map((c, i) => (
                            <li key={`${c.costClass}-${c.category}`} className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} /><span className="truncate">{c.category}</span></span>
                              <span className="whitespace-nowrap text-slate-600">{brl(c.value)} · {pieTotal ? Math.round((c.value / pieTotal) * 1000) / 10 : 0}%</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : <p className="text-sm text-slate-400">Nenhum gasto pago no mês.</p>}
                  </CardContent>
                </Card>
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Projeção de renovação · {monthName(next.month)}</CardTitle><p className="text-xs text-slate-500">{next.count} contratos terminam × ticket médio {brl(next.ticket)} = {brl(next.estimated)}</p></CardHeader>
                  <CardContent>
                    {next.list.length ? <ul className="divide-y divide-slate-100 text-sm">{next.list.map((c) => <li key={`${c.storeName}-${c.endDate}`} className="flex justify-between py-2"><span>{c.storeName}</span><span className="text-slate-500">{date(c.endDate)}</span></li>)}</ul> : <p className="text-sm text-slate-400">Nenhum contrato termina no mês seguinte.</p>}
                  </CardContent>
                </Card>
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Últimos 6 meses</CardTitle></CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Mês</th><th className="pb-2 text-right">Receita bruta</th><th className="pb-2 text-right">Custo operacional</th><th className="pb-2 text-right">Lucro líquido</th><th className="pb-2 text-right">Margem</th></tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.dreByMonth.map((m) => (
                          <tr key={m.month}><td className="py-2">{monthName(m.month)}</td><td className="whitespace-nowrap py-2 text-right">{brl(m.gross)}</td><td className="whitespace-nowrap py-2 text-right">{brl(m.operational)}</td><td className={cn("whitespace-nowrap py-2 text-right", m.profit < 0 && "text-red-600")}>{brl(m.profit)}</td><td className="py-2 text-right">{m.margin === null ? "—" : `${m.margin}%`}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {view === "entradas-saidas" && (
            <div className="space-y-5">
              <Card className="min-w-0 border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="text-base">Entradas e saídas por mês</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Mês</th><th className="pb-2 text-right">Entradas</th><th className="pb-2 text-right">Saídas pagas</th><th className="pb-2 text-right">Saldo</th><th className="pb-2 text-right">Saídas pendentes</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.cash.map((m) => (
                        <tr key={m.month}><td className="py-2">{monthName(m.month)}</td><td className="whitespace-nowrap py-2 text-right text-emerald-700">{brl(m.inflow)}</td><td className="whitespace-nowrap py-2 text-right text-red-600">{brl(m.outflow)}</td><td className={cn("whitespace-nowrap py-2 text-right font-semibold", m.balance < 0 && "text-red-600")}>{brl(m.balance)}</td><td className="whitespace-nowrap py-2 text-right text-slate-500">{brl(m.pendingOut)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Entradas de {monthName(data.month)}</CardTitle></CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.entriesOfMonth.map((e, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0">{date(e.date)} · {e.client} <span className="text-xs text-slate-500">{e.model}</span></span><span className="whitespace-nowrap">{brl(e.amount)}</span></li>)}
                    </ul>
                  </CardContent>
                </Card>
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Saídas de {monthName(data.month)}</CardTitle></CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.expensesOfMonth.map((e, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0">{e.description} <span className="text-xs text-slate-500">{CLASS[e.costClass]} · {e.status}</span></span><span className="whitespace-nowrap">{brl(e.value)}</span></li>)}
                    </ul>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {view === "a-receber" && (
            <div className="space-y-5">
              <Card className="min-w-0 border-slate-200 shadow-sm">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">Asaas {data.asaas.configured ? "conectado" : "não configurado neste ambiente"}</p>
                    <p className="text-xs text-slate-500">
                      {data.asaas.lastRun
                        ? `Última sincronização: ${dateTime(data.asaas.lastRun.finished_at || data.asaas.lastRun.started_at)} · ${data.asaas.lastRun.ok ? `${data.asaas.lastRun.rows_written} cobranças gravadas` : `erro: ${data.asaas.lastRun.error || "falhou"}`}`
                        : "Ainda não sincronizado."} · {data.asaas.receipts} cobranças no painel
                    </p>
                  </div>
                  <Button type="button" variant="outline" onClick={sync} disabled={syncing || !data.asaas.configured}>{syncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Sincronizar Asaas</Button>
                </CardContent>
              </Card>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Em aberto (a vencer)</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(120px,1fr))]">
                      {data.receivables.open.map((m) => <div key={m.month} className="rounded-md border border-slate-200 p-2"><p className="text-xs text-slate-500">{monthName(m.month)} · {m.count}</p><p className="whitespace-nowrap font-semibold">{brl(m.amount)}</p></div>)}
                    </div>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.receivables.openList.map((r, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{r.client || "—"}</span><span className="whitespace-nowrap text-slate-600">{date(r.dueDate)} · {brl(r.amount)}</span></li>)}
                    </ul>
                  </CardContent>
                </Card>
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Vencidos · {brl(data.receivables.overdue)}</CardTitle></CardHeader>
                  <CardContent>
                    {data.receivables.overdueList.length ? (
                      <ul className="divide-y divide-slate-100 text-sm">
                        {data.receivables.overdueList.map((r, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{r.client || "—"}</span><span className="whitespace-nowrap text-red-600">{date(r.dueDate)} · {brl(r.amount)}</span></li>)}
                      </ul>
                    ) : <p className="text-sm text-slate-400">Nenhuma cobrança vencida.</p>}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
