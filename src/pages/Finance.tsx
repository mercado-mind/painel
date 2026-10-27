import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiGet } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

interface Overview {
  month: string;
  regime: "caixa" | "competencia";
  taxRate: number;
  kpis: { mrr: number; activeMensal: number; ticket: number; operationalCost: number; profit: number; margin: number | null };
  receivables: { months: Array<{ month: string; scheduled: number; asaas: number; total: number }>; overdue: number };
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
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className={cn("mt-1 text-2xl font-bold text-slate-900", tone)}>{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      </CardContent>
    </Card>
  );
}

/** Central · Financeiro (somente admin): KPIs, DRE, entradas e saídas. */
export default function Finance() {
  const [month, setMonth] = useState(() => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7));
  const [regime, setRegime] = useState<"caixa" | "competencia">("caixa");
  const query = useQuery<Overview>({
    queryKey: ["finance", "overview", month, regime],
    queryFn: () => apiGet("/api/finance/overview", { month, regime }) as Promise<Overview>,
    staleTime: 60_000,
  });
  const data = query.data;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Central · Financeiro</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Mês" type="month" className="h-9 w-40" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          <div className="flex rounded-md border border-slate-200 p-0.5 text-sm">
            {(["caixa", "competencia"] as const).map((r) => (
              <button key={r} type="button" onClick={() => setRegime(r)} className={cn("rounded px-3 py-1", regime === r ? "bg-slate-900 text-white" : "text-slate-600")}>{r === "caixa" ? "Caixa" : "Competência"}</button>
            ))}
          </div>
        </div>
      </div>

      {query.isLoading && <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
      {query.isError && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar o financeiro."}</CardContent></Card>}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi label="MRR" value={brl(data.kpis.mrr)} hint={`${data.kpis.activeMensal} contratos MRR ativos`} />
            <Kpi label="Ticket médio" value={brl(data.kpis.ticket)} hint="MRR ÷ contratos MRR ativos" />
            <Kpi label="A receber (este mês)" value={brl(data.receivables.months[0]?.total || 0)} hint={data.receivables.overdue ? `Vencido: ${brl(data.receivables.overdue)}` : "Parcelas MRR a partir de hoje + Asaas pendente"} />
            <Kpi label="Custo operacional" value={brl(data.kpis.operationalCost)} hint="Classe Operação no mês" />
            <Kpi label="Lucro líquido" value={brl(data.kpis.profit)} tone={data.kpis.profit < 0 ? "text-red-600" : "text-emerald-700"} />
            <Kpi label="Margem" value={data.kpis.margin === null ? "—" : `${data.kpis.margin}%`} hint="Lucro líquido ÷ receita bruta" />
          </div>

          <Tabs defaultValue="dre">
            <TabsList>
              <TabsTrigger value="dre">DRE</TabsTrigger>
              <TabsTrigger value="caixa">Entradas e saídas</TabsTrigger>
              <TabsTrigger value="receber">A receber</TabsTrigger>
            </TabsList>

            <TabsContent value="dre" className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">DRE de {monthName(data.month)} · {data.regime === "caixa" ? "caixa" : "competência"}</CardTitle></CardHeader>
                  <CardContent>
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-slate-100">
                        {data.dre.lines.map((l) => (
                          <tr key={l.key} className={cn(["net", "contribution", "profit"].includes(l.key) && "font-semibold")}>
                            <td className="py-2 pr-3 text-slate-800">{l.label}</td>
                            <td className={cn("py-2 pr-3 text-right", l.value < 0 && "text-red-600")}>{brl(l.value)}</td>
                            <td className="py-2 text-right text-xs text-slate-500">{l.pct === null ? "—" : `${l.pct}%`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-3 text-xs text-slate-500">Caixa: o que entrou e saiu no mês. Competência: MRR no mês + TCV dividido pelos meses do contrato; despesas pelo mês de referência. Imposto = {Math.round(data.taxRate * 1000) / 10}% da receita bruta.</p>
                  </CardContent>
                </Card>
                <Card className="border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Despesas do mês por categoria</CardTitle></CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.dre.byCategory.map((c) => (
                        <li key={`${c.costClass}-${c.category}`} className="flex justify-between py-2"><span>{c.category} <span className="text-xs text-slate-500">{CLASS[c.costClass]}</span></span><span>{brl(c.value)}</span></li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>
              <Card className="border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="text-base">Últimos 6 meses</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Mês</th><th className="pb-2 text-right">Receita bruta</th><th className="pb-2 text-right">Receita líquida</th><th className="pb-2 text-right">Custo operacional</th><th className="pb-2 text-right">Lucro líquido</th><th className="pb-2 text-right">Margem</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.dreByMonth.map((m) => (
                        <tr key={m.month}><td className="py-2">{monthName(m.month)}</td><td className="py-2 text-right">{brl(m.gross)}</td><td className="py-2 text-right">{brl(m.net)}</td><td className="py-2 text-right">{brl(m.operational)}</td><td className={cn("py-2 text-right", m.profit < 0 && "text-red-600")}>{brl(m.profit)}</td><td className="py-2 text-right">{m.margin === null ? "—" : `${m.margin}%`}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="caixa" className="space-y-5">
              <Card className="border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="text-base">Entradas e saídas por mês (caixa)</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Mês</th><th className="pb-2 text-right">Entradas</th><th className="pb-2 text-right">Saídas pagas</th><th className="pb-2 text-right">Saldo</th><th className="pb-2 text-right">Saídas pendentes</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.cash.map((m) => (
                        <tr key={m.month}><td className="py-2">{monthName(m.month)}</td><td className="py-2 text-right text-emerald-700">{brl(m.inflow)}</td><td className="py-2 text-right text-red-600">{brl(m.outflow)}</td><td className={cn("py-2 text-right font-semibold", m.balance < 0 && "text-red-600")}>{brl(m.balance)}</td><td className="py-2 text-right text-slate-500">{brl(m.pendingOut)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Entradas de {monthName(data.month)}</CardTitle></CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.entriesOfMonth.map((e, i) => <li key={i} className="flex justify-between py-2"><span>{date(e.date)} · {e.client} <span className="text-xs text-slate-500">{e.model}</span></span><span>{brl(e.amount)}</span></li>)}
                    </ul>
                  </CardContent>
                </Card>
                <Card className="border-slate-200 shadow-sm">
                  <CardHeader><CardTitle className="text-base">Saídas de {monthName(data.month)}</CardTitle></CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {data.expensesOfMonth.map((e, i) => <li key={i} className="flex justify-between gap-2 py-2"><span>{e.description} <span className="text-xs text-slate-500">{CLASS[e.costClass]} · {e.status}</span></span><span>{brl(e.value)}</span></li>)}
                    </ul>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="receber">
              <Card className="border-slate-200 shadow-sm">
                <CardHeader><CardTitle className="text-base">O que ainda falta entrar</CardTitle><p className="text-xs text-slate-500">Parcelas dos contratos MRR ativos a partir de hoje + cobranças pendentes do Asaas (quando conectado).</p></CardHeader>
                <CardContent>
                  <table className="w-full text-sm">
                    <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Mês</th><th className="pb-2 text-right">Parcelas MRR</th><th className="pb-2 text-right">Asaas pendente</th><th className="pb-2 text-right">Total</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.receivables.months.map((m) => <tr key={m.month}><td className="py-2">{monthName(m.month)}</td><td className="py-2 text-right">{brl(m.scheduled)}</td><td className="py-2 text-right">{brl(m.asaas)}</td><td className="py-2 text-right font-semibold">{brl(m.total)}</td></tr>)}
                    </tbody>
                  </table>
                  {data.receivables.overdue > 0 && <p className="mt-3 text-sm text-red-600">Vencido no Asaas: {brl(data.receivables.overdue)}</p>}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
