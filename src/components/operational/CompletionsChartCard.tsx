import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Dados do /api/clickup/operational-summary usados no gráfico. */
export interface CompletionsData {
  cards: { completed: number };
  completedPeriod?: { total: number; businessDays: number; averagePerBusinessDay: number };
  completedByDay: Array<{ date: string; completed: number }>;
}

function EmptyChart({ message }: { message: string }) {
  return <div className="flex h-[280px] items-center justify-center text-sm text-slate-400">{message}</div>;
}

/** "Conclusões ao longo do período" (Controle operacional e Gestão operacional). */
export function CompletionsChartCard({ data }: { data: CompletionsData | undefined }) {
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardHeader className="space-y-2">
        <CardTitle className="text-base">Conclusões ao longo do período</CardTitle>
        {data && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
            <span>Total: <strong className="text-slate-800">{data.completedPeriod?.total ?? data.cards.completed}</strong></span>
            <span>Média por dia útil: <strong className="text-slate-800">{(data.completedPeriod?.averagePerBusinessDay ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</strong></span>
            <span>{data.completedPeriod?.businessDays ?? 0} dias úteis no período</span>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {data?.completedByDay.length ? (
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={data.completedByDay}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(value) => value.slice(5).split("-").reverse().join("/")} tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} />
              <Tooltip labelFormatter={(value) => String(value).split("-").reverse().join("/")} formatter={(value: number) => [value, "Concluídas"]} />
              <Line type="monotone" dataKey="completed" stroke="#7c3aed" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : <EmptyChart message="Nenhuma conclusão para mostrar." />}
      </CardContent>
    </Card>
  );
}
