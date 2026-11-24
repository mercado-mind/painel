import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Check, ChevronsUpDown, Loader2, Target } from "lucide-react";
import { apiGet } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface GoalClient { ownerId: string; name: string; plan: string | null; entryDate: string | null }
interface Progress {
  client: { ownerId: string; name: string };
  month: string;
  period: { from: string; to: string };
  daysElapsed: number; daysInMonth: number; isCurrentMonth: boolean; daysWithData: number;
  goals: { revenue: number | null; ads_investment: number | null; roas: number | null; tacos: number | null } | null;
  actual: { revenue: number; adsInvestment: number; adsRevenue: number; roas: number; tacos: number; adsAvailable: boolean };
  projection: { revenue: number; adsInvestment: number };
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dec = (n: number, d = 2) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dateBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;

const pctOf = (v: number, g: number) => (g > 0 ? (v / g) * 100 : 0);

/** Barra de meta: o valor alcançado fica em cima do ponto onde a barra chegou; a meta fica no fim. */
function GoalBar({ value, goal, fmt, light = false }: { value: number; goal: number; fmt: (n: number) => string; light?: boolean }) {
  const pct = Math.max(0, Math.min(100, pctOf(value, goal)));
  const align = pct < 12 ? "translate-x-0" : pct > 88 ? "-translate-x-full" : "-translate-x-1/2";
  return (
    <div className="pt-8">
      <div className="relative">
        <span className={cn("absolute -top-8 whitespace-nowrap text-sm font-bold tabular-nums", align, light ? "text-white" : "text-slate-900")} style={{ left: `${pct}%` }}>{fmt(value)}</span>
        <div className={cn("h-3 w-full overflow-hidden rounded-full", light ? "bg-white/25" : "bg-slate-100")}>
          <div className={cn("h-full rounded-full", light ? "bg-white" : "bg-primary")} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className={cn("mt-2 flex justify-between text-xs tabular-nums", light ? "text-white/75" : "text-slate-500")}>
        <span>0</span>
        <span className="font-semibold">{fmt(goal)}</span>
      </div>
    </div>
  );
}

function SmallGoal({ title, value, goalText, note, bar }: { title: string; value: string; goalText: string; note?: string; bar?: number | null }) {
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="space-y-2 p-5">
        <p className="text-sm font-medium text-slate-500">{title}</p>
        <p className="text-2xl font-bold text-slate-950 tabular-nums">{value}</p>
        {bar !== undefined && bar !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, bar))}%` }} /></div>
        )}
        <p className="text-xs text-slate-500">{goalText}</p>
        {note && <p className="text-xs font-medium text-slate-600">{note}</p>}
      </CardContent>
    </Card>
  );
}

export default function ClientGoals() {
  const [ownerId, setOwnerId] = useState("");
  const [open, setOpen] = useState(false);
  const months = useMemo(() => {
    const today = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    today.setDate(today.getDate() - 1);
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    });
  }, []);
  const [month, setMonth] = useState(months[0]);
  const clients = useQuery<GoalClient[]>({ queryKey: ["evolucao", "clientes"], queryFn: () => apiGet("/api/evolucao/clientes") as Promise<GoalClient[]>, staleTime: 5 * 60_000 });
  const progress = useQuery<Progress>({
    queryKey: ["client-goals", ownerId, month],
    queryFn: () => apiGet(`/api/client-goals/${ownerId}/progress?month=${month}`) as Promise<Progress>,
    enabled: !!ownerId, staleTime: 5 * 60_000, placeholderData: keepPreviousData,
  });
  const selected = clients.data?.find((c) => c.ownerId === ownerId);
  const p = progress.data?.client.ownerId === ownerId ? progress.data : undefined;

  return (
    <div className="space-y-5">
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="flex flex-col gap-3 p-5 lg:flex-row lg:items-end lg:justify-between">
          <p className="text-sm font-semibold text-slate-900">Metas por cliente</p>
          <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto">
            <label className="w-full space-y-1 text-xs font-medium text-slate-500 sm:w-[200px]">
              Mês
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger id="goals-month" className="h-10 bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>{months.map((m) => <SelectItem key={m} value={m}>{monthLabel(m)}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="w-full space-y-1 text-xs font-medium text-slate-500 sm:w-[320px]">
              Cliente
              <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                  <Button id="goals-client" variant="outline" role="combobox" aria-expanded={open} className="flex h-10 w-full min-w-0 justify-between bg-background px-3 font-normal">
                    <span className="truncate">{selected?.name || "Escolha um cliente"}</span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[320px] p-0" align="end">
                  <Command>
                    <CommandInput placeholder="Buscar cliente..." />
                    <CommandList>
                      <CommandEmpty>{clients.isLoading ? "Carregando…" : "Nenhum cliente encontrado."}</CommandEmpty>
                      <CommandGroup>
                        {(clients.data || []).map((c) => (
                          <CommandItem key={c.ownerId} value={`${c.name} ${c.ownerId}`} onSelect={() => { setOwnerId(c.ownerId); setOpen(false); }}>
                            <Check className={cn("mr-2 h-4 w-4", ownerId === c.ownerId ? "opacity-100" : "opacity-0")} />
                            <span className="truncate">{c.name}</span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </label>
          </div>
        </CardContent>
      </Card>

      {!ownerId && <Card className="border-slate-200"><CardContent className="p-10 text-center text-sm text-slate-500">Escolha um cliente para ver as metas dele.</CardContent></Card>}
      {ownerId && progress.isLoading && <div className="flex min-h-[240px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
      {ownerId && progress.isError && <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(progress.error as Error).message}</CardContent></Card>}
      {p && (
        <>
          <p className="text-xs text-slate-500">
            {monthLabel(p.month)} · dias fechados de {dateBr(p.period.from)} a {dateBr(p.period.to)} ({p.daysElapsed} de {p.daysInMonth} dias){p.daysWithData < p.daysElapsed ? ` · ${p.daysWithData} dias com dados de vendas` : ""}.
          </p>
          {!p.goals && (
            <Card className="border-amber-200 bg-amber-50">
              <CardContent className="flex items-center gap-3 p-4 text-sm text-amber-900">
                <Target className="h-4 w-4 shrink-0" />
                <span>Este cliente ainda não tem metas para {monthLabel(p.month)}. Defina em <Link className="font-semibold underline" to={`/controle-operacional/configuracoes?aba=metas&mes=${p.month}`}>Configurações › Configurar metas</Link>.</span>
              </CardContent>
            </Card>
          )}
          {(() => {
            const g = p.goals || { revenue: null, ads_investment: null, roas: null, tacos: null };
            const falta = g.revenue ? g.revenue - p.actual.revenue : 0;
            return (
              <>
                <Card className="border-0 bg-gradient-to-br from-primary to-[#124675] text-white shadow-md">
                  <CardContent className="space-y-4 p-6 sm:p-8">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold uppercase tracking-wider text-white/75">Meta de faturamento · {monthLabel(p.month)}</p>
                      {g.revenue ? <p className="text-sm font-semibold text-white/75 tabular-nums">{dec(pctOf(p.actual.revenue, g.revenue), 0)}% da meta</p> : null}
                    </div>
                    {g.revenue ? (
                      <>
                        <GoalBar value={p.actual.revenue} goal={g.revenue} fmt={brl} light />
                        <p className="text-lg font-semibold tabular-nums">
                          {falta > 0 ? <>Faltam <span className="font-bold">{brl(falta)}</span> para a meta</> : <>Meta batida, <span className="font-bold">{brl(-falta)}</span> acima</>}
                        </p>
                      </>
                    ) : (
                      <div className="space-y-1">
                        <p className="text-4xl font-bold tabular-nums">{brl(p.actual.revenue)}</p>
                        <p className="text-sm text-white/75">Faturado no mês. Sem meta definida.</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
                <div className="grid gap-4 sm:grid-cols-3">
                  <SmallGoal title="Investimento em Ads" value={brl(p.actual.adsInvestment)} bar={g.ads_investment ? pctOf(p.actual.adsInvestment, g.ads_investment) : null}
                    goalText={g.ads_investment ? `Planejado no mês: ${brl(g.ads_investment)}` : "Sem meta definida"}
                    note={g.ads_investment ? (g.ads_investment - p.actual.adsInvestment >= 0 ? `Restam ${brl(g.ads_investment - p.actual.adsInvestment)} do planejado` : `${brl(p.actual.adsInvestment - g.ads_investment)} acima do planejado`) : undefined} />
                  <SmallGoal title="ROAS" value={`${dec(p.actual.roas)}x`} bar={g.roas ? pctOf(p.actual.roas, g.roas) : null}
                    goalText={g.roas ? `Meta: no mínimo ${dec(g.roas)}x` : "Sem meta definida"}
                    note={g.roas ? (p.actual.roas >= g.roas ? "Na meta" : `${dec(g.roas - p.actual.roas)}x abaixo da meta`) : undefined} />
                  <SmallGoal title="TACOS" value={`${dec(p.actual.tacos)}%`} bar={g.tacos ? pctOf(p.actual.tacos, g.tacos) : null}
                    goalText={g.tacos ? `Meta: no máximo ${dec(g.tacos)}%` : "Sem meta definida"}
                    note={g.tacos ? (p.actual.tacos <= g.tacos ? "Dentro do limite" : `${dec(p.actual.tacos - g.tacos)} p.p. acima do limite`) : undefined} />
                </div>
              </>
            );
          })()}
          {!p.actual.adsAvailable && <p className="text-xs text-slate-500">Sem dados de publicidade neste período: investimento, ROAS e TACOS podem aparecer zerados.</p>}
        </>
      )}
    </div>
  );
}
