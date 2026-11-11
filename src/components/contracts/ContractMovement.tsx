import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Scale } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { addDaysIso, calendarMonth, Period, PeriodPicker, periodLabel } from "@/components/PeriodPicker";
import { contractMovement, EXIT_LABEL, MovementContract } from "@/lib/contractMovement";

const date = (value: string) => value.slice(0, 10).split("-").reverse().join("/");
const todaySp = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Jurídico › Contratos: quantos clientes entraram × quantos saíram no período, com a lista de quem. */
export function ContractMovement({ contracts }: { contracts: MovementContract[] }) {
  const today = useMemo(todaySp, []);
  const presets = useMemo(() => {
    const month = calendarMonth(today);
    return [
      { label: "Este mês", period: month },
      { label: "Mês anterior", period: calendarMonth(today, -1) },
      { label: "Últimos 30 dias", period: { from: addDaysIso(today, -29), to: today } },
      { label: "Últimos 90 dias", period: { from: addDaysIso(today, -89), to: today } },
      { label: "Este ano", period: { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` } },
    ];
  }, [today]);
  const [period, setPeriod] = useState<Period>(presets[0].period);
  const [open, setOpen] = useState<null | "entries" | "exits">(null);
  const m = useMemo(() => contractMovement(contracts, period.from, period.to, today), [contracts, period, today]);

  const exitDetail = [
    m.exitsByKind.cancelado && `${m.exitsByKind.cancelado} ${m.exitsByKind.cancelado === 1 ? "cancelou" : "cancelaram"}`,
    m.exitsByKind.nao_renovado && `${m.exitsByKind.nao_renovado} não ${m.exitsByKind.nao_renovado === 1 ? "renovou" : "renovaram"}`,
    m.exitsByKind.encerrado && `${m.exitsByKind.encerrado} ${m.exitsByKind.encerrado === 1 ? "venceu" : "venceram"} sem renovar`,
  ].filter(Boolean).join(" · ");

  const tile = (key: "entries" | "exits", label: string, value: number, sub: string, tone: string, Icon: typeof ArrowUpRight) => (
    <button type="button" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}
      className={cn("min-w-0 rounded-xl border p-4 text-left transition hover:shadow-sm", open === key ? "border-blue-300 bg-blue-50/60" : "border-slate-200 bg-white")}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <Icon className={cn("h-4 w-4", tone)} />
      </div>
      <p className={cn("mt-1 text-3xl font-extrabold", tone)}>{value}</p>
      <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
        {sub || (value ? "" : "Nenhum no período")}
        {value > 0 && <span className="ml-auto inline-flex items-center gap-0.5 font-medium text-blue-700">{open === key ? "Esconder" : "Ver quem"}<ChevronDown className={cn("h-3 w-3 transition", open === key && "rotate-180")} /></span>}
      </p>
    </button>
  );

  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="space-y-4 pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-base font-extrabold text-slate-950">Entradas e saídas de clientes</p>
            <p className="text-xs text-slate-500">Conta clientes, não contratos: renovação não é entrada nem saída. {periodLabel(period)}.</p>
          </div>
          <PeriodPicker label="Período" value={period} onChange={(p) => { setPeriod(p); setOpen(null); }} presets={presets} className="w-full sm:w-[300px]" />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {tile("entries", "Entraram", m.entries.length, m.entries.length ? "Primeiro contrato no período" : "", "text-emerald-700", ArrowUpRight)}
          {tile("exits", "Saíram", m.exits.length, exitDetail, "text-red-700", ArrowDownRight)}
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Saldo</p><Scale className="h-4 w-4 text-slate-500" /></div>
            <p className={cn("mt-1 text-3xl font-extrabold", m.balance > 0 ? "text-emerald-700" : m.balance < 0 ? "text-red-700" : "text-slate-900")}>{m.balance > 0 ? `+${m.balance}` : m.balance}</p>
            <p className="mt-1 text-xs text-slate-500">Entraram − saíram</p>
          </div>
        </div>

        {open === "exits" && m.exits.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Saída</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Formato</th><th className="px-3 py-2">Motivo</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.exits.map((e) => (
                  <tr key={e.client}>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{e.storeName}</td>
                    <td className="px-3 py-2.5">{EXIT_LABEL[e.kind]}</td>
                    <td className="px-3 py-2.5">{date(e.date)}</td>
                    <td className="px-3 py-2.5">{e.format}</td>
                    <td className="px-3 py-2.5 text-slate-600">{e.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {open === "entries" && m.entries.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Início do contrato</th><th className="px-3 py-2">Formato</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.entries.map((e) => (
                  <tr key={e.client}>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{e.storeName}</td>
                    <td className="px-3 py-2.5">{date(e.date)}</td>
                    <td className="px-3 py-2.5">{e.format}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
