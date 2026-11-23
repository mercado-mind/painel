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

type Tone = "good" | "warn" | "bad" | "none";
const TONE: Record<Tone, { chip: string; bar: string }> = {
  good: { chip: "bg-emerald-100 text-emerald-700", bar: "bg-emerald-500" },
  warn: { chip: "bg-amber-100 text-amber-800", bar: "bg-amber-500" },
  bad: { chip: "bg-red-100 text-red-700", bar: "bg-red-500" },
  none: { chip: "bg-slate-100 text-slate-600", bar: "bg-slate-300" },
};

function GoalCard({ title, value, goalLabel, pct, tone, status, detail }: { title: string; value: string; goalLabel: string; pct: number | null; tone: Tone; status: string; detail: string }) {
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="space-y-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", TONE[tone].chip)}>{status}</span>
        </div>
        <p className="text-2xl font-bold text-slate-950 tabular-nums">{value}</p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div className={cn("h-full rounded-full", TONE[tone].bar)} style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} />
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span>{goalLabel}</span>
          {pct !== null && <span className="font-semibold tabular-nums text-slate-700">{dec(pct, 0)}%</span>}
        </div>
        <p className="text-xs leading-relaxed text-slate-500">{detail}</p>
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

  const cards = useMemo(() => {
    if (!p) return [];
    const g = p.goals || { revenue: null, ads_investment: null, roas: null, tacos: null };
    const elapsed = p.daysElapsed / p.daysInMonth;
    const proj = p.isCurrentMonth;
    const ritmo = (actual: number, goal: number) => (proj ? actual / (goal * elapsed) : actual / goal);
    const out = [];
    // Faturamento: quanto mais, melhor. No mês corrente, compara com o esperado até o dia.
    if (g.revenue) {
      const r = ritmo(p.actual.revenue, g.revenue);
      const tone: Tone = r >= 1 ? "good" : r >= 0.85 ? "warn" : "bad";
      out.push({ title: "Faturamento total", value: brl(p.actual.revenue), goalLabel: `Meta do mês: ${brl(g.revenue)}`, pct: (p.actual.revenue / g.revenue) * 100, tone,
        status: tone === "good" ? (proj ? "No ritmo" : "Batida") : tone === "warn" ? "Perto" : (proj ? "Abaixo do ritmo" : "Não batida"),
        detail: proj ? `Projeção para o mês: ${brl(p.projection.revenue)}. Esperado até ${dateBr(p.period.to)}: ${brl(g.revenue * elapsed)}.` : `Fechou o mês com ${dec((p.actual.revenue / g.revenue) * 100, 0)}% da meta.` });
    } else out.push({ title: "Faturamento total", value: brl(p.actual.revenue), goalLabel: "Sem meta definida", pct: null, tone: "none" as Tone, status: "Sem meta", detail: proj ? `Projeção para o mês: ${brl(p.projection.revenue)}.` : "" });
    // Investimento em Ads: o ideal é ficar perto do planejado (nem muito abaixo, nem estourar).
    if (g.ads_investment) {
      const r = ritmo(p.actual.adsInvestment, g.ads_investment);
      const tone: Tone = r > 1.1 ? "bad" : r >= 0.85 ? "good" : "warn";
      out.push({ title: "Investimento em Ads", value: brl(p.actual.adsInvestment), goalLabel: `Planejado no mês: ${brl(g.ads_investment)}`, pct: (p.actual.adsInvestment / g.ads_investment) * 100, tone,
        status: tone === "good" ? "Dentro do planejado" : tone === "bad" ? "Acima do planejado" : "Abaixo do planejado",
        detail: proj ? `Projeção para o mês: ${brl(p.projection.adsInvestment)}.` : `Investiu ${dec((p.actual.adsInvestment / g.ads_investment) * 100, 0)}% do planejado.` });
    } else out.push({ title: "Investimento em Ads", value: brl(p.actual.adsInvestment), goalLabel: "Sem meta definida", pct: null, tone: "none" as Tone, status: "Sem meta", detail: "" });
    // ROAS: quanto maior, melhor (meta = mínimo).
    if (g.roas) {
      const r = p.actual.roas / g.roas;
      const tone: Tone = r >= 1 ? "good" : r >= 0.85 ? "warn" : "bad";
      out.push({ title: "ROAS", value: `${dec(p.actual.roas)}x`, goalLabel: `Meta: no mínimo ${dec(g.roas)}x`, pct: r * 100, tone, status: tone === "good" ? "Na meta" : tone === "warn" ? "Perto" : "Abaixo", detail: `Cada R$ 1 investido trouxe R$ ${dec(p.actual.roas)} em vendas pelos anúncios.` });
    } else out.push({ title: "ROAS", value: `${dec(p.actual.roas)}x`, goalLabel: "Sem meta definida", pct: null, tone: "none" as Tone, status: "Sem meta", detail: "" });
    // TACOS: quanto menor, melhor (meta = máximo).
    if (g.tacos) {
      const r = p.actual.tacos / g.tacos;
      const tone: Tone = r <= 1 ? "good" : r <= 1.15 ? "warn" : "bad";
      out.push({ title: "TACOS", value: `${dec(p.actual.tacos)}%`, goalLabel: `Meta: no máximo ${dec(g.tacos)}%`, pct: Math.min(100, r * 100), tone, status: tone === "good" ? "Na meta" : tone === "warn" ? "Perto do limite" : "Acima do limite", detail: "Quanto do faturamento foi gasto em Ads. Quanto menor, melhor." });
    } else out.push({ title: "TACOS", value: `${dec(p.actual.tacos)}%`, goalLabel: "Sem meta definida", pct: null, tone: "none" as Tone, status: "Sem meta", detail: "" });
    return out;
  }, [p]);

  return (
    <div className="space-y-5">
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="flex flex-col gap-3 p-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">Metas do cliente</p>
            <p className="mt-1 text-xs text-slate-500">Faturamento, investimento em Ads, ROAS e TACOS do mês contra as metas definidas em Configurações › Metas por cliente. Visível só para o time.</p>
          </div>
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
                <span>Este cliente ainda não tem metas. Defina em <Link className="font-semibold underline" to="/controle-operacional/configuracoes?aba=metas">Configurações › Metas por cliente</Link>.</span>
              </CardContent>
            </Card>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((c) => <GoalCard key={c.title} {...c} />)}
          </div>
          {!p.actual.adsAvailable && <p className="text-xs text-slate-500">Sem dados de publicidade neste período: investimento, ROAS e TACOS podem aparecer zerados.</p>}
        </>
      )}
    </div>
  );
}
