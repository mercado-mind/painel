import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

export type LeadDistribution = Array<{ name: string; value: number }>;
const COLORS = ["#2563eb", "#14b8a6", "#f59e0b", "#8b5cf6", "#f97316", "#0e7490", "#e11d48", "#64748b"];

function Distribution({ title, data, total }: { title: string; data: LeadDistribution; total: number }) {
  return <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 md:p-5">
    <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
    {!total ? <p className="flex min-h-52 items-center justify-center text-sm text-slate-500">Sem leads para os filtros selecionados.</p> :
      <div className="mt-2 grid items-center gap-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <div className="h-52 min-w-0" role="img" aria-label={`${title}: ${total} leads; valores detalhados na legenda`}>
          <ResponsiveContainer width="100%" height="100%"><PieChart>
            <Pie data={data} dataKey="value" nameKey="name" outerRadius={78} strokeWidth={2} isAnimationActive={false}>
              {data.map((item, index) => <Cell key={item.name} fill={item.name === "Não informado" ? "#cbd5e1" : COLORS[index % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={(value: number) => [`${value} leads`, "Quantidade"]} />
          </PieChart></ResponsiveContainer>
        </div>
        <ul className="max-h-56 space-y-2 overflow-y-auto pr-1 text-sm">{data.map((item, index) => <li key={item.name} className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 items-start gap-2 text-slate-600"><span aria-hidden="true" className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.name === "Não informado" ? "#cbd5e1" : COLORS[index % COLORS.length] }} /><span className="break-words">{item.name}</span></span>
          <span className="shrink-0 tabular-nums text-slate-900">{item.value} <span className="text-xs text-slate-400">({Math.round(item.value / total * 100)}%)</span></span>
        </li>)}</ul>
      </div>}
  </section>;
}

export default function LeadDistributionCharts({ revenue, marketplace, total, complete }: { revenue: LeadDistribution; marketplace: LeadDistribution; total: number; complete: boolean }) {
  return <div className="space-y-2">
    <p className="text-xs text-slate-500">Distribuição de {total} leads dos filtros selecionados, considerando todas as páginas.{!complete && " Consulta parcial."}</p>
    <div className="grid min-w-0 gap-4 xl:grid-cols-2"><Distribution title="Faturamento declarado" data={revenue} total={total} /><Distribution title="Já vende em marketplace?" data={marketplace} total={total} /></div>
  </div>;
}
