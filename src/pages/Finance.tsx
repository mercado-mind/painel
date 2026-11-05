import { Fragment, useState } from "react";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet, apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CostsView, PaymentsView, SearchBox, matches } from "@/components/finance/PaymentsCostsViews";
import { EntryRowActions, ExpenseRowActions, ManualEntryButton, ManualExitButton, type OpenInvoice } from "@/components/finance/FinanceManual";
import { CardsView } from "@/components/finance/CardsView";

interface Overview {
  month: string;
  taxRate: number;
  asaas: { configured: boolean; receipts: number;
    webhook?: { configured: boolean; lastEventAt: string | null };
    deletedRecent?: Array<{ client: string | null; dueDate: string | null; amount: number; deletedAt: string }>;
    lastRun: { kind: string; started_at: string; finished_at: string | null; ok: boolean | null; rows_read: number; rows_written: number; error: string | null } | null };
  kpis: {
    mrr: number; activeMensal: number; ticket: number; operationalCost: number; profit: number; margin: number | null;
    totalCost: number; variableCost: number; variableCategories: string[]; receivableThisMonth: number; overdue: number;
    renewalNextMonth: { month: string; count: number; ticket: number; estimated: number; list: Array<{ storeName: string; endDate: string }> };
    cardSpend?: Array<{ name: string; method: string; value: number }>;
    receivedThisMonth?: number; receivedPctOfMrr?: number | null; openCostsThisMonth?: number;
  };
  projected?: { gross: number; taxes: number; costs: number; profit: number; margin: number | null; receivable: number; paidCosts: number; pendingCosts: number; contracted: { total: number; mensal: number; prepaid: number; count: number }; overdue: number };
  receivables: {
    open: Array<{ month: string; amount: number; count: number }>;
    openList: Array<{ client: string | null; dueDate: string | null; amount: number }>;
    overdue: number;
    overdueList: Array<{ client: string | null; dueDate: string | null; amount: number }>;
    dueSoon?: Array<{ client: string | null; dueDate: string | null; amount: number }>;
  };
  openInvoices?: OpenInvoice[];
  dre: { lines: Array<{ key: string; label: string; value: number; pct: number | null }>; byCategory: Array<{ costClass: string; category: string; value: number }>; items?: Record<string, Array<{ date: string | null; description: string | null; category: string | null; value: number }>> };
  dreByMonth: Array<{ month: string; gross: number; net: number; operational: number; profit: number; margin: number | null }>;
  cash: Array<{ month: string; inflow: number; outflow: number; balance: number; pendingOut: number }>;
  entriesOfMonth: Array<{ id: number | null; date: string; client: string | null; amount: number; model: string | null; method?: string | null; notes?: string | null; manual?: boolean; asaas?: boolean; source?: string | null }>;
  expensesOfMonth: Array<{ id: number; source: string; description: string | null; category: string | null; costClass: string; status: string; value: number; paidAt: string | null; dueDate: string | null; purchaseDate?: string | null; cardId?: number | null; paymentMethod?: string | null; costType?: string; installmentTotal?: number | null; legacy?: boolean }>;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
const date = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const CLASS: Record<string, string> = { operacao: "Operação", crescimento: "Crescimento", protecao: "Proteção" };

function Kpi({ label, value, hint, tone, help }: { label: string; value: string; hint?: string; tone?: string; help?: string }) {
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-1"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p><HelpButton title={label} help={help ? HELP[help] : undefined} className="-mr-2 -mt-1" /></div>
        <p className={cn("mt-1 whitespace-nowrap font-bold leading-tight text-slate-900 [font-size:clamp(1.05rem,1.6vw,1.5rem)]", tone)}>{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      </CardContent>
    </Card>
  );
}

const PIE_COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2", "#db2777", "#65a30d", "#ea580c", "#475569"];
const VIEWS: Record<string, string> = { central: "Central", dre: "DRE", "entradas-saidas": "Entradas e saídas", "a-receber": "A receber", custos: "Custos", pagamentos: "Pagamentos", cartoes: "Cartões" };
const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Central · Financeiro (somente admin, regime de caixa): DRE, entradas e saídas, a receber. */
export default function Finance() {
  const { view = "central" } = useParams();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7));
  const [syncing, setSyncing] = useState(false);
  const [q, setQ] = useState("");
  const [openLine, setOpenLine] = useState<string | null>(null);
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
          {view === "central" && <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
            <Kpi help="fin.mrr" label="MRR (contratado)" value={brl(data.kpis.mrr)} hint={`Recebido no mês: ${brl(data.kpis.receivedThisMonth || 0)}${data.kpis.receivedPctOfMrr === null || data.kpis.receivedPctOfMrr === undefined ? "" : ` (${String(data.kpis.receivedPctOfMrr).replace(".", ",")}%)`} · ${data.kpis.activeMensal} contratos`} />
            <Kpi help="fin.ticket" label="Ticket médio" value={brl(data.kpis.ticket)} hint="MRR ÷ contratos MRR ativos" />
            <Kpi help="fin.receivable" label="A receber (projetado)" value={brl(data.projected?.receivable ?? 0)} hint={`Contratos do mês que ainda não entraram${data.projected?.overdue ? ` · inclui vencidos de meses anteriores: ${brl(data.projected.overdue)}` : ""}`} tone={data.projected?.overdue ? "text-amber-700" : undefined} />
            <Kpi help="fin.totalCost" label="Custo pago no mês" value={brl(data.kpis.totalCost)} hint={`Ainda em aberto: ${brl(data.kpis.openCostsThisMonth || 0)}`} />
            <Kpi help="fin.variableCost" label="Custo variável" value={brl(data.kpis.variableCost)} hint="Saída do caixa: fonte Caixa, pago no mês" />
            <Kpi help="fin.profit" label="Lucro líquido (realizado)" value={brl(data.kpis.profit)} tone={data.kpis.profit < 0 ? "text-red-600" : "text-emerald-700"} hint={`Recebido ${brl(data.kpis.receivedThisMonth || 0)} − impostos − custos pagos`} />
            <Kpi help="fin.margin" label="Margem (realizada)" value={data.kpis.margin === null ? "—" : `${String(data.kpis.margin).replace(".", ",")}%`} hint={data.kpis.margin === null ? "Ainda não entrou dinheiro no mês" : "Lucro realizado ÷ receita recebida"} />
            <Kpi help="fin.renewal" label={`Renovação ${monthName(next.month)}`} value={brl(next.estimated)} hint={`${next.count} contratos × ${brl(next.ticket)}`} />
            {(data.kpis.cardSpend || []).map((c) => <Kpi key={c.method} help="fin.cards.spend" label={`Gasto no mês · ${c.method}`} value={brl(c.value)} hint="Pela data da compra · não mexe no caixa" />)}
          </div>}

          {view === "central" && data.projected && (
            <div className="space-y-2">
              <p className="flex items-center gap-1 text-sm font-semibold text-slate-700">Projetado do mês (o que ainda deve entrar e sair)<HelpButton title="Projetado do mês" help={HELP["fin.proj"]} /></p>
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
                <Kpi help="fin.proj.gross" label="Receita projetada" value={brl(data.projected.gross)} hint={`Contratos do mês ${brl(data.projected.contracted.total)}${data.projected.overdue ? ` + vencidos de meses anteriores ${brl(data.projected.overdue)}` : ""} · já entrou ${brl(data.kpis.receivedThisMonth || 0)}`} />
                <Kpi help="fin.proj.costs" label="Custo projetado" value={brl(data.projected.costs)} hint={`Pago ${brl(data.projected.paidCosts)} + pendente ${brl(data.projected.pendingCosts)}`} />
                <Kpi help="fin.proj.profit" label="Lucro projetado" value={brl(data.projected.profit)} tone={data.projected.profit < 0 ? "text-red-600" : "text-emerald-700"} hint={`Impostos ${brl(data.projected.taxes)}`} />
                <Kpi help="fin.proj.margin" label="Margem projetada" value={data.projected.margin === null ? "—" : `${String(data.projected.margin).replace(".", ",")}%`} hint="Lucro projetado ÷ receita projetada" />
              </div>
            </div>
          )}

          {view === "central" && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="min-w-0 border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="flex items-center gap-1 text-base">Entradas × saídas pagas<HelpButton title="Entradas × saídas pagas" help={HELP["fin.chart.cash"]} /></CardTitle></CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.cash.map((m) => ({ ...m, name: monthName(m.month) }))}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={12} /><YAxis fontSize={11} width={70} tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`} />
                      <Tooltip formatter={(v: number) => brl(v)} /><Legend />
                      <Bar dataKey="inflow" name="Entradas" fill="#16a34a" radius={[3, 3, 0, 0]} /><Bar dataKey="outflow" name="Saídas" fill="#dc2626" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card className="min-w-0 border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="flex items-center gap-1 text-base">Receita bruta e lucro líquido<HelpButton title="Receita bruta e lucro líquido" help={HELP["fin.chart.dre"]} /></CardTitle></CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.dreByMonth.map((m) => ({ ...m, name: monthName(m.month) }))}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={12} /><YAxis fontSize={11} width={70} tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`} />
                      <Tooltip formatter={(v: number) => brl(v)} /><Legend />
                      <Line dataKey="gross" name="Receita bruta" stroke="#2563eb" strokeWidth={2} /><Line dataKey="profit" name="Lucro líquido" stroke="#16a34a" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>
          )}

          {view === "custos" && <CostsView month={month} />}
          {view === "pagamentos" && <PaymentsView month={month} />}
          {view === "cartoes" && <CardsView month={month} />}

          {view === "dre" && (
            <div className="space-y-5">
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">DRE de {monthName(data.month)}<HelpButton title="DRE" help={HELP["fin.dre"]} /></CardTitle><p className="text-xs text-slate-500">Clique numa linha para ver cada entrada e saída com a data.</p></CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-sm">
                      <tbody className="divide-y divide-slate-100">
                        {data.dre.lines.map((l) => {
                          const items = data.dre.items?.[l.key];
                          const isOpen = openLine === l.key && !!items;
                          return (
                            <Fragment key={l.key}>
                              <tr className={cn(["net", "contribution", "profit"].includes(l.key) && "font-semibold", l.key === "profit" && "border-t-2 border-slate-300", items?.length && "cursor-pointer hover:bg-slate-50")} onClick={() => items?.length && setOpenLine(isOpen ? null : l.key)}>
                                <td className="py-2 pr-3 text-slate-800"><span className="inline-flex items-center gap-1">{items?.length ? (isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />) : <span className="w-4" />}{l.label}{items?.length ? <span className="text-xs font-normal text-slate-400">({items.length})</span> : null}</span></td>
                                <td className={cn("whitespace-nowrap py-2 pr-3 text-right", l.value < 0 && "text-red-600")}>{brl(l.value)}</td>
                                <td className="py-2 text-right text-xs text-slate-500">{l.pct === null ? "—" : `${l.pct}%`}</td>
                              </tr>
                              {isOpen && items!.map((it, i) => (
                                <tr key={`${l.key}-${i}`} className="bg-slate-50 text-xs text-slate-600">
                                  <td className="py-1.5 pl-8 pr-3">{date(it.date)} · {it.description || "—"} {it.category && <span className="text-slate-400">· {it.category}</span>}</td>
                                  <td className={cn("whitespace-nowrap py-1.5 pr-3 text-right", l.key !== "gross" && "text-red-600")}>{l.key === "gross" ? brl(it.value) : brl(-it.value)}</td>
                                  <td />
                                </tr>
                              ))}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                    <p className="mt-3 text-xs text-slate-500">Pelo caixa: o que entrou e o que foi pago no mês. Imposto = {Math.round(data.taxRate * 1000) / 10}% da receita bruta. Resultado final = lucro líquido.</p>
                  </CardContent>
                </Card>
            </div>
          )}

          {view === "central" && (
            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">Gastos por categoria<HelpButton title="Gastos por categoria" help={HELP["fin.byCategory"]} /></CardTitle></CardHeader>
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
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">Projeção de renovação · {monthName(next.month)}<HelpButton title="Projeção de renovação" help={HELP["fin.projection"]} /></CardTitle><p className="text-xs text-slate-500">{next.count} contratos terminam × ticket médio {brl(next.ticket)} = {brl(next.estimated)}</p></CardHeader>
                  <CardContent>
                    {next.list.length ? <ul className="divide-y divide-slate-100 text-sm">{next.list.map((c) => <li key={`${c.storeName}-${c.endDate}`} className="flex justify-between py-2"><span>{c.storeName}</span><span className="text-slate-500">{date(c.endDate)}</span></li>)}</ul> : <p className="text-sm text-slate-400">Nenhum contrato termina no mês seguinte.</p>}
                  </CardContent>
                </Card>
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">Últimos 6 meses<HelpButton title="Últimos 6 meses" help={HELP["fin.last6"]} /></CardTitle></CardHeader>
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SearchBox value={q} onChange={setQ} />
                <div className="flex gap-2"><ManualEntryButton invoices={data.openInvoices || []} /><ManualExitButton month={month} /></div>
              </div>
              <Card className="min-w-0 border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="flex items-center gap-1 text-base">Entradas e saídas por mês<HelpButton title="Entradas e saídas por mês" help={HELP["fin.cashByMonth"]} /></CardTitle></CardHeader>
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
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">Entradas de {monthName(data.month)}<HelpButton title="Entradas do mês" help={HELP["fin.entries"]} /></CardTitle></CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.entriesOfMonth.filter((e) => matches(q, e.client)).map((e, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0">{date(e.date)} · {e.client} <span className="text-xs text-slate-500">{e.model}{e.manual ? " · manual" : ""}{e.asaas ? " · Asaas (recebido)" : ""}</span></span><span className="flex items-center gap-1 whitespace-nowrap">{brl(e.amount)}<EntryRowActions entry={e} /></span></li>)}
                    </ul>
                  </CardContent>
                </Card>
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">Saídas de {monthName(data.month)}<HelpButton title="Saídas do mês" help={HELP["fin.exits"]} /></CardTitle></CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.expensesOfMonth.filter((e) => matches(q, e.description, e.category)).map((e, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0">{e.description} <span className="text-xs text-slate-500">{CLASS[e.costClass]} · {e.status}</span></span><span className="flex items-center gap-1 whitespace-nowrap">{brl(e.value)}<ExpenseRowActions row={e} /></span></li>)}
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
                    {data.asaas.webhook && (
                      <p className="text-xs text-slate-500">
                        Webhook: {!data.asaas.webhook.configured ? "falta o token neste ambiente" : data.asaas.webhook.lastEventAt ? `último aviso do Asaas ${dateTime(data.asaas.webhook.lastEventAt)}` : "configurado, nenhum aviso recebido ainda"}
                      </p>
                    )}
                  </div>
                  <Button type="button" variant="outline" onClick={sync} disabled={syncing || !data.asaas.configured}>{syncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Sincronizar Asaas</Button>
                </CardContent>
              </Card>
              <Card className="min-w-0 border-amber-200 bg-amber-50/40 shadow-sm">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0"><CardTitle className="flex items-center gap-1 text-base">Faturas vencendo nos próximos 7 dias<HelpButton title="Faturas vencendo nos próximos 7 dias" help={HELP["fin.dueSoon"]} /></CardTitle><ManualEntryButton invoices={data.openInvoices || []} /></CardHeader>
                <CardContent>
                  {data.receivables.dueSoon?.length ? (
                    <ul className="divide-y divide-amber-100 text-sm">{data.receivables.dueSoon.map((r, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{r.client || "—"}</span><span className="whitespace-nowrap text-slate-600">{date(r.dueDate)} · {brl(r.amount)}</span></li>)}</ul>
                  ) : <p className="text-sm text-slate-400">Nenhuma fatura vence nos próximos 7 dias.</p>}
                </CardContent>
              </Card>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="min-w-0 border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">Em aberto (a vencer) · {monthName(data.month)}<HelpButton title="Em aberto (a vencer)" help={HELP["fin.open"]} /></CardTitle></CardHeader>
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
                  <CardHeader><CardTitle className="flex items-center gap-1 text-base">Vencidos · {brl(data.receivables.overdue)}<HelpButton title="Vencidos" help={HELP["fin.overdue"]} /></CardTitle></CardHeader>
                  <CardContent>
                    {data.receivables.overdueList.length ? (
                      <ul className="divide-y divide-slate-100 text-sm">
                        {data.receivables.overdueList.map((r, i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{r.client || "—"}</span><span className="whitespace-nowrap text-red-600">{date(r.dueDate)} · {brl(r.amount)}</span></li>)}
                      </ul>
                    ) : <p className="text-sm text-slate-400">Nenhuma cobrança vencida.</p>}
                  </CardContent>
                </Card>
              </div>
              <Card className="min-w-0 border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="flex items-center gap-1 text-base">Excluídas no Asaas · últimos 30 dias<HelpButton title="Excluídas no Asaas" help={HELP["fin.deleted"]} /></CardTitle></CardHeader>
                <CardContent>
                  {data.asaas.deletedRecent?.length ? (
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.asaas.deletedRecent.map((r, i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-2"><span className="min-w-0 truncate">{r.client || "—"}</span><span className="whitespace-nowrap text-slate-600">venc. {date(r.dueDate)} · {brl(r.amount)} · excluída {dateTime(r.deletedAt)}</span></li>)}
                    </ul>
                  ) : <p className="text-sm text-slate-400">Nenhuma cobrança excluída nos últimos 30 dias.</p>}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
