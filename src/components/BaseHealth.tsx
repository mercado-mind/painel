import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiGet } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type BaseHealthData = {
  today: string;
  clients: number;
  active: number;
  churned: number;
  clientMonths: number;
  churnMonthly: number;
  ticket: number;
  lifeMonths: number | null;
  ltv: number | null;
  churnedAvgLife: number | null;
  worstMonth: { month: number; rate: number } | null;
  stableFrom: number | null;
  byMonth: Array<{ month: number; reached: number; exits: number; rate: number; enoughData: boolean }>;
  projectionDefaults: { early: number; renewal: number; tail: number; observedTail: number | null };
  rules: { minSample: number; stableRate: number };
  cost: {
    month: string; total: number; perClient: number | null; taxRate: number;
    byCategory: Array<{ category: string; value: number }>;
    leftPerClientMonth: number | null; leftPct: number | null; ltvNet: number | null;
  };
};
const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" });

const brl = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
const pct = (n: number, d = 1) => `${(n * 100).toFixed(d).replace(".", ",")}%`;
const months = (n: number | null) => (n === null ? "—" : `${n.toFixed(1).replace(".", ",")} meses`);

export function useBaseHealth() {
  return useQuery<BaseHealthData>({ queryKey: ["base-health"], queryFn: () => apiGet("/api/base-health") as Promise<BaseHealthData>, staleTime: 10 * 60_000 });
}

function Stat({ label, value, hint, tone = "plain" }: { label: string; value: string; hint?: string; tone?: "plain" | "warn" | "good" }) {
  const styles = {
    plain: "border-slate-200 bg-white text-slate-500 [&_b]:text-primary",
    warn: "border-orange-200 bg-orange-50 text-orange-800 [&_b]:text-orange-800",
    good: "border-emerald-200 bg-emerald-50 text-emerald-800 [&_b]:text-emerald-800",
  }[tone];
  return (
    <div className={cn("min-w-0 rounded-xl border p-4 shadow-sm", styles)}>
      <p className="text-sm font-medium">{label}</p>
      <b className="mt-1 block whitespace-nowrap text-[1.6rem] font-bold leading-tight">{value}</b>
      {hint && <p className="mt-1 text-xs">{hint}</p>}
    </div>
  );
}

/** LTV em destaque + cartões. `full` mostra também o ponto de estabilidade. */
export function BaseHealthCards({ data, full = false }: { data: BaseHealthData; full?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gradient-to-br from-primary to-[#124675] px-6 py-5 text-white shadow-md">
        <div>
          <p className="text-sm font-medium text-white/75">Quanto cada cliente deixa para nós ao longo da vida (LTV)</p>
          <p className="mt-1 text-4xl font-bold tabular-nums">{brl(data.ltv)}</p>
        </div>
        <div className="text-sm text-white/80 sm:text-right">
          <p>{brl(data.ticket)} por mês × {months(data.lifeMonths)}</p>
          {data.cost.ltvNet !== null && <p>Depois do imposto e do custo de manter: <b className="text-white">{brl(data.cost.ltvNet)}</b></p>}
        </div>
      </div>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(190px,1fr))]">
        <Stat label="Ticket médio" value={brl(data.ticket)} hint="Quanto cada cliente paga por mês" />
        <Stat label="Tempo médio que fica" value={months(data.lifeMonths)} hint="Da entrada até a saída" />
        <Stat label="Churn mensal" value={pct(data.churnMonthly)} hint="Dos clientes ativos saem por mês" />
        <Stat tone="warn" label="Mês em que mais sai" value={data.worstMonth ? `${data.worstMonth.month}º mês` : "—"} hint={data.worstMonth ? `${pct(data.worstMonth.rate, 0)} dos que chegam nele saem` : "Ainda sem saídas suficientes"} />
        <Stat label="Custo para manter um cliente" value={data.cost.perClient === null ? "—" : `${brl(data.cost.perClient)}/mês`} hint={`Custos de ${monthName(data.cost.month)} sem marketing ÷ ${data.active} ativos`} />
        <Stat tone={data.cost.leftPct !== null && data.cost.leftPct < 50 ? "warn" : "good"} label="Sobra por cliente" value={data.cost.leftPerClientMonth === null ? "—" : `${brl(data.cost.leftPerClientMonth)}/mês`} hint={data.cost.leftPct === null ? undefined : `${String(data.cost.leftPct).replace(".", ",")}% do ticket · ticket − ${pct(data.cost.taxRate, 0)} de imposto − custo`} />
        {full && <Stat tone="good" label="Depois daqui é difícil sair" value={data.stableFrom ? `${data.stableFrom}º mês` : "—"} hint={data.stableFrom ? `Saída abaixo de ${pct(data.rules.stableRate, 0)} ao mês` : "Ainda sem dados suficientes"} />}
      </div>
    </div>
  );
}

function ExitChart({ data }: { data: BaseHealthData }) {
  const max = Math.max(0.3, ...data.byMonth.filter((m) => m.enoughData).map((m) => m.rate));
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-primary">Em qual mês de casa o cliente mais sai</h2>
          <span className="text-xs text-slate-500">% dos clientes que chegaram ao mês e saíram nele</span>
        </div>
        <div role="img" aria-label="Taxa de saída por mês de casa" className="relative grid h-52 grid-cols-12 items-end gap-2 border-b border-slate-300">
          <div aria-hidden="true" className="absolute inset-x-0 border-t border-dashed border-emerald-600" style={{ bottom: `${(data.rules.stableRate / max) * 100}%` }} />
          {data.byMonth.map((m) => {
            const color = !m.enoughData ? "bg-slate-200" : m.rate > 0.15 ? "bg-orange-700" : "bg-[#124675]";
            return (
              <div key={m.month} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-xs font-semibold text-slate-800">{m.enoughData ? pct(m.rate, 0) : "—"}</span>
                <div className={cn("w-full rounded-t", color)} style={{ height: `${Math.max((m.rate / max) * 100, 2)}%` }} />
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-12 gap-2 text-center">
          {data.byMonth.map((m) => (
            <div key={m.month} className="flex flex-col"><span className="text-xs font-semibold text-slate-800">{m.month}º</span><span className="text-[11px] text-slate-500">{m.reached} clientes</span></div>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-orange-700" />Mês crítico (acima de 15%)</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="w-4 border-t-2 border-dashed border-emerald-600" />Linha de estabilidade ({pct(data.rules.stableRate, 0)})</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-slate-200" />Poucos dados (menos de {data.rules.minSample} clientes)</span>
        </div>
      </CardContent>
    </Card>
  );
}

function CostBreakdown({ data }: { data: BaseHealthData }) {
  const c = data.cost;
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="space-y-3 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-primary">Custo para manter um cliente</h2>
          <span className="text-xs text-slate-500">Custos de {monthName(c.month)} lançados no financeiro, sem marketing e comercial</span>
        </div>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          <Stat label="Custo total para operar" value={brl(c.total)} hint="no mês" />
          <Stat label="Clientes ativos" value={String(data.active)} />
          <Stat label="Por cliente" value={c.perClient === null ? "—" : `${brl(c.perClient)}/mês`} hint="custo ÷ clientes ativos" />
          <Stat label="Para sobrar 50%" value={c.perClient === null ? "—" : `${brl(c.perClient / (1 - 0.5 - c.taxRate))}/mês`} hint={`ticket mínimo = custo ÷ (1 − 50% − ${pct(c.taxRate, 0)} de imposto)`} />
        </div>
        <ul className="divide-y divide-slate-100 text-sm">
          {c.byCategory.map((row) => (
            <li key={row.category} className="flex justify-between py-2"><span className="text-slate-700">{row.category}</span><span className="font-semibold tabular-nums text-slate-900">{brl(row.value)}</span></li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Slider({ label, value, display, min, max, step, onChange }: { label: string; value: number; display: string; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex justify-between"><span>{label}</span><b>{display}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-7 w-full accent-[#124675]" />
    </label>
  );
}

function Projection({ data }: { data: BaseHealthData }) {
  const start = useMemo(() => ({
    sales: 6,
    ticket: Math.round(data.ticket / 100) * 100 || 2000,
    early: Math.round(data.projectionDefaults.early * 100),
    renewal: Math.round(data.projectionDefaults.renewal * 100),
    tail: Math.round(data.projectionDefaults.tail * 100),
  }), [data]);
  const [p, setP] = useState(start);
  const set = (k: keyof typeof p) => (v: number) => setP((s) => ({ ...s, [k]: v }));
  const result = useMemo(() => {
    const rate = (age: number) => (age <= 2 ? 1 - Math.sqrt(1 - p.early / 100) : age === 3 ? 1 - p.renewal / 100 : p.tail / 100);
    let survive = 1, life = 0;
    for (let m = 1; m <= 240; m++) { const r = rate(m); life += survive * (1 - r / 2); survive *= 1 - r; }
    let base = data.active;
    let cohorts: Array<{ age: number; n: number }> = [];
    const series: number[] = [];
    for (let t = 1; t <= 12; t++) {
      base *= 1 - 1 / Math.max(life, 1);
      cohorts = cohorts.map((c) => ({ age: c.age + 1, n: c.n * (1 - rate(c.age + 1)) }));
      cohorts.push({ age: 1, n: p.sales * (1 - rate(1)) });
      series.push(base + cohorts.reduce((a, c) => a + c.n, 0));
    }
    return { life, ltv: life * p.ticket, series, clients12: series[11], mrr12: series[11] * p.ticket };
  }, [p, data.active]);
  const top = Math.max(...result.series, 1);
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-primary">Projeção: o que acontece se mudarmos os números</h2>
          <Button variant="outline" size="sm" onClick={() => setP(start)}>Voltar aos números reais</Button>
        </div>
        <div className="flex flex-wrap gap-6">
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3">
            <Slider label="Vendas novas por mês" value={p.sales} display={String(p.sales)} min={0} max={20} step={1} onChange={set("sales")} />
            <Slider label="Ticket médio" value={p.ticket} display={brl(p.ticket)} min={1000} max={5000} step={100} onChange={set("ticket")} />
            <Slider label="Saída antes do 1º vencimento" value={p.early} display={`${p.early}%`} min={0} max={40} step={1} onChange={set("early")} />
            <Slider label="Renovação no 1º vencimento" value={p.renewal} display={`${p.renewal}%`} min={30} max={100} step={1} onChange={set("renewal")} />
            <Slider label="Saída mensal depois da 1ª renovação" value={p.tail} display={`${p.tail}%`} min={1} max={20} step={1} onChange={set("tail")} />
            <p className="text-xs text-slate-500">
              Os controles começam nos números reais da base. A saída depois da renovação começa em {Math.round(data.projectionDefaults.tail * 100)}% por prudência
              {data.projectionDefaults.observedTail !== null ? ` (observado até hoje: ${pct(data.projectionDefaults.observedTail)})` : ""}.
            </p>
          </div>
          <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Tempo médio de vida" value={months(result.life)} />
              <Stat label="LTV projetado" value={brl(result.ltv)} />
              <Stat label="Clientes ativos em 12 meses" value={String(Math.round(result.clients12))} hint={`Hoje: ${data.active}`} />
              <Stat label="MRR em 12 meses" value={brl(result.mrr12)} />
            </div>
            <div role="img" aria-label="Projeção de clientes ativos nos próximos 12 meses" className="grid h-28 grid-cols-12 items-end gap-1.5 border-b border-slate-300">
              {result.series.map((v, i) => (
                <div key={i} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className="text-[11px] text-slate-700">{Math.round(v)}</span>
                  <div className="w-full rounded-t bg-[#124675]" style={{ height: `${Math.max((v / top) * 80, 2)}%` }} />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-12 gap-1.5 text-center text-[11px] text-slate-500">{result.series.map((_, i) => <span key={i}>M{i + 1}</span>)}</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function BaseHealthLoader({ children }: { children: (data: BaseHealthData) => React.ReactNode }) {
  const q = useBaseHealth();
  if (q.isLoading) return <div className="flex min-h-[160px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (q.isError || !q.data) return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{(q.error as Error)?.message || "Não foi possível carregar a saúde da base."}</CardContent></Card>;
  return <>{children(q.data)}</>;
}

/** Tela completa (Gestão Operacional › Saúde da base). */
export default function BaseHealthPage() {
  return (
    <BaseHealthLoader>
      {(data) => (
        <div className="space-y-5">
          <p className="text-sm text-slate-500">Base analisada: {data.clients} clientes ({data.active} ativos, {data.churned} saíram) · {String(data.clientMonths).replace(".", ",")} meses-cliente</p>
          <BaseHealthCards data={data} full />
          <ExitChart data={data} />
          <CostBreakdown data={data} />
          <Projection data={data} />
          <details className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
            <summary className="cursor-pointer font-bold text-primary">Como calculamos</summary>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-slate-700">
              <li>Churn mensal = clientes que saíram ÷ soma dos meses que todos os clientes ficaram (meses-cliente).</li>
              <li>Tempo médio = 1 ÷ churn. LTV = ticket médio × tempo médio.</li>
              <li>Taxa de saída do mês N = saídas no mês N ÷ clientes que chegaram ao mês N. Saída até 7 dias depois do vencimento conta no mês do vencimento.</li>
              <li>Mês em que mais sai = maior taxa entre os meses com pelo menos {data.rules.minSample} clientes.</li>
              <li>Depois daqui é difícil sair = primeiro mês, depois do pior, a partir do qual todos os meses com dados suficientes ficam abaixo de {pct(data.rules.stableRate, 0)}.</li>
              <li>Custo para manter um cliente = custos do mês no financeiro, sem marketing, comercial e imposto sobre faturamento, ÷ clientes ativos.</li>
              <li>Sobra por cliente = ticket − imposto − custo para manter. LTV líquido = sobra por mês × tempo médio.</li>
              <li>Fonte: contratos cadastrados no painel. Um cliente com renovação conta como um cliente só.</li>
            </ul>
          </details>
        </div>
      )}
    </BaseHealthLoader>
  );
}
