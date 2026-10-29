import { useState } from "react";
import { useWarningToasts } from "@/hooks/useWarningToasts";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Loader2, Sparkles } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiRequest } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { PeriodPicker, RefreshButton, UpdatedAgo, rangeParams, today, type RangeState } from "./MarketingToolbar";

type Daily = { day: string; spend: number; results: number; leads: number; costPerResult: number | null; followersGained: number | null; reels: number; carrossel: number; foto: number; story: number };
type Kpi = { value: number | null; delta: number | null };
type Summary = {
  daily: Daily[]; highlights: string[]; warnings: string[]; updatedAt?: string | null; refreshAvailableIn?: number;
  kpis: {
    spend: Kpi; leads: Kpi; costPerLead: Kpi; costPerResult: Kpi & { results: number }; posts: Kpi;
    funds: { available: number | null; remainingLimit: number | null; currency: string | null } | null;
    followers: { value: number | null; net: number | null };
  };
};

// Paleta única da Visão geral (funciona no claro e no escuro).
const C = { spend: "#2563eb", leads: "#16a34a", cost: "#d97706", followers: "#7c3aed", reels: "#2563eb", carrossel: "#0891b2", foto: "#f59e0b", story: "#db2777" };
const money = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const int = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const short = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const axisMoney = (v: number) => (v >= 1000 ? `R$${Math.round(v / 100) / 10}k` : `R$${Math.round(v)}`);
const tick = { fontSize: 11, fill: "#64748b" };

/** Variação contra o período anterior. `goodWhenUp=false` para custos (subir é ruim). */
function Delta({ value, goodWhenUp = true }: { value: number | null; goodWhenUp?: boolean }) {
  if (value === null || !Number.isFinite(value)) return null;
  const up = value > 0, good = value === 0 ? null : up === goodWhenUp;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return <span className={cn("inline-flex items-center text-xs font-medium", good === null ? "text-slate-500" : good ? "text-emerald-600" : "text-red-600")}><Icon className="h-3.5 w-3.5" />{Math.abs(value).toLocaleString("pt-BR")}%</span>;
}

function KpiCard({ title, value, sub, delta, goodWhenUp, help }: { title: string; value: string; sub?: string; delta?: number | null; goodWhenUp?: boolean; help?: string }) {
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-1"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p><HelpButton title={title} help={help ? HELP[help] : undefined} className="-mr-2 -mt-1" /></div>
        <div className="mt-1 flex items-baseline gap-2"><p className="whitespace-nowrap font-bold leading-tight text-slate-900 [font-size:clamp(1.05rem,1.5vw,1.4rem)]">{value}</p>{delta !== undefined && <Delta value={delta ?? null} goodWhenUp={goodWhenUp} />}</div>
        {sub && <p className="mt-1 truncate text-xs text-slate-500" title={sub}>{sub}</p>}
      </CardContent>
    </Card>
  );
}

function ChartCard({ title, hint, children, empty, help }: { title: string; hint?: string; children: React.ReactNode; empty?: string | null; help?: string }) {
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardHeader className="pb-1"><CardTitle className="flex items-center gap-1 text-sm">{title}<HelpButton title={title} help={help ? HELP[help] : undefined} /></CardTitle>{hint && <p className="text-xs text-slate-500">{hint}</p>}</CardHeader>
      <CardContent className="h-60">{empty ? <p className="flex h-full items-center justify-center text-center text-sm text-slate-400">{empty}</p> : <ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer>}</CardContent>
    </Card>
  );
}

/** Marketing › Visão geral: o resumo de tudo, para bater o olho. O detalhe fica em cada aba. */
export default function MarketingSummary() {
  const [range, setRange] = useState<RangeState>(() => ({ preset: "30", since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), until: today() }));
  const params = rangeParams(range);
  const query = useQuery<Summary>({
    queryKey: ["marketing", "summary", params],
    queryFn: () => apiRequest(`/api/marketing/summary?${new URLSearchParams(params)}`, { noCache: true }) as Promise<Summary>,
    staleTime: 300_000, refetchInterval: 60_000, placeholderData: (prev) => prev, retry: false, refetchOnWindowFocus: false,
  });
  const d = query.data;
  useWarningToasts(d?.warnings);
  useWarningToasts(query.isError && d ? [(query.error as Error)?.message || "Não foi possível atualizar agora; mostrando o que já está salvo."] : []);
  const k = d?.kpis;
  const daily = (d?.daily || []).map((x) => ({ ...x, name: short(x.day) }));
  const funds = k?.funds;
  const hasFollowers = daily.some((x) => x.followersGained !== null);
  const hasPosts = daily.some((x) => x.reels + x.carrossel + x.foto + x.story > 0);
  const hasSpend = daily.some((x) => x.spend > 0 || x.leads > 0);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Marketing · Visão geral</h1>
        <div className="flex flex-wrap items-center gap-2"><PeriodPicker value={range} onChange={setRange} /><UpdatedAgo at={d?.updatedAt} /><RefreshButton tab="overview" range={range} availableIn={d?.refreshAvailableIn} /></div>
      </div>
      {query.isLoading && <div className="flex min-h-[250px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
      {query.isError && !d && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error).message}</CardContent></Card>}
      {d && k && <>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(165px,1fr))]">
          <KpiCard help="mkt.spend" title="Investido (Meta)" value={money(k.spend.value)} delta={k.spend.delta} goodWhenUp={false} sub="vs. período anterior" />
          <KpiCard help="mkt.funds" title="Fundos disponíveis" value={funds?.available != null ? money(funds.available) : funds?.remainingLimit != null ? money(funds.remainingLimit) : "—"}
            sub={funds?.available != null ? "Saldo pré-pago na Meta" : funds?.remainingLimit != null ? "Limite de gastos restante (saldo não informado)" : "Não informado pela Meta"} />
          <KpiCard help="mkt.leads" title="Leads (CRM)" value={int(k.leads.value)} delta={k.leads.delta} sub="vs. período anterior" />
          <KpiCard help="mkt.cpl" title="Custo por lead" value={money(k.costPerLead.value)} delta={k.costPerLead.delta} goodWhenUp={false} sub={`Por resultado (Meta): ${money(k.costPerResult.value)}`} />
          <KpiCard help="mkt.followers" title="Seguidores" value={int(k.followers.value)} sub={k.followers.net == null ? "Ganho no período: —" : `${k.followers.net >= 0 ? "+" : "−"}${int(Math.abs(k.followers.net))} no período`} />
          <KpiCard help="mkt.posts" title="Posts no período" value={int(k.posts.value)} delta={k.posts.delta} sub="Instagram, todos os formatos" />
        </div>

        {d.highlights.length > 0 && (
          <Card className="border-blue-100 bg-blue-50/50 shadow-none">
            <CardContent className="space-y-1 p-4 text-sm text-slate-700">
              {d.highlights.map((h) => <p key={h} className="flex gap-2"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />{h}</p>)}
            </CardContent>
          </Card>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <ChartCard help="mkt.chart.spendLeads" title="Investimento e leads por dia" hint="Barras: investido · linha: leads do CRM" empty={hasSpend ? null : "Sem investimento ou leads no período."}>
            <ComposedChart data={daily} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={tick} minTickGap={16} />
              <YAxis yAxisId="money" tick={tick} width={58} tickFormatter={axisMoney} />
              <YAxis yAxisId="leads" orientation="right" tick={tick} width={30} allowDecimals={false} />
              <Tooltip formatter={(v: number, n: string) => (n === "Investido" ? money(v) : int(v))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="money" dataKey="spend" name="Investido" fill={C.spend} radius={[3, 3, 0, 0]} />
              <Line yAxisId="leads" dataKey="leads" name="Leads" stroke={C.leads} strokeWidth={2} dot={false} />
            </ComposedChart>
          </ChartCard>
          <ChartCard help="mkt.chart.cpr" title="Custo por resultado por dia" hint="Investido ÷ resultados da Meta no dia" empty={daily.some((x) => x.costPerResult !== null) ? null : "Sem resultados da Meta no período."}>
            <LineChart data={daily} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={tick} minTickGap={16} /><YAxis tick={tick} width={58} tickFormatter={axisMoney} />
              <Tooltip formatter={(v: number) => money(v)} />
              <Line dataKey="costPerResult" name="Custo por resultado" stroke={C.cost} strokeWidth={2} dot={false} connectNulls />
            </LineChart>
          </ChartCard>
          <ChartCard help="mkt.chart.followers" title="Seguidores ganhos por dia" hint="Instagram" empty={hasFollowers ? null : "A Meta ainda não entregou seguidores por dia. O painel guarda o total diário e o gráfico se completa com o tempo."}>
            <BarChart data={daily} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={tick} minTickGap={16} /><YAxis tick={tick} width={34} allowDecimals={false} />
              <Tooltip formatter={(v: number) => int(v)} />
              <Bar dataKey="followersGained" name="Seguidores ganhos" fill={C.followers} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ChartCard>
          <ChartCard help="mkt.chart.posts" title="Posts por dia" hint="Por formato" empty={hasPosts ? null : "Nenhum post no período."}>
            <BarChart data={daily} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={tick} minTickGap={16} /><YAxis tick={tick} width={28} allowDecimals={false} />
              <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="reels" name="Reels" stackId="p" fill={C.reels} />
              <Bar dataKey="carrossel" name="Carrossel" stackId="p" fill={C.carrossel} />
              <Bar dataKey="foto" name="Foto" stackId="p" fill={C.foto} />
              <Bar dataKey="story" name="Stories" stackId="p" fill={C.story} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ChartCard>
        </div>
      </>}
    </div>
  );
}
