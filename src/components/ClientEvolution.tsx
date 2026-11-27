import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowRight, Check, ChevronsUpDown, Clock, Download, FileImage, FileText, Loader2, RotateCcw } from "lucide-react";
import { addDaysIso, calendarMonth, Period, periodDays, PeriodPicker, PeriodPreset, periodLabel } from "@/components/PeriodPicker";
import { toast } from "sonner";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

interface Totals {
  from: string; to: string; days: number; daysWithData: number; adsDays: number;
  revenue: number; visits: number; orders: number; adsInvestment: number; adsRevenue: number; roas: number | null; tacos: number | null;
}
interface EvolutionView {
  client: { ownerId: string; name: string; plan: string | null; mlUserId: string };
  entryDate: string; contractId: number | null; daysWithUs: number; lastDay: string; firstDataDate: string | null;
  baseline: { status: "collecting" | "complete" | "partial" | "unavailable"; window: Period };
  collection: { missingDays: number; fetching: number; failed: number; eligible: boolean | null; queuedNow: number };
  periods: { base: Period & { isBaseline: boolean }; compare: (Period & { isDefault: boolean }) | null };
  before: Totals; after: Totals | null; baselineTotals: Totals;
  variation: Record<"revenue" | "visits" | "adsInvestment" | "adsRevenue" | "roas" | "tacos", number | null> | null;
  daily: Array<{ date: string; period: "before" | "after"; zone: "base" | "compare" | null; revenue: number; visits: number; adsInvestment: number | null; adsRevenue: number | null }>;
  months: Array<{ index: number; from: string; to: string; complete: boolean; totals: Totals }>;
}
interface EvolutionClient { ownerId: string; name: string; plan: string | null; entryDate: string | null }

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const int = (n: number) => n.toLocaleString("pt-BR");
const dateBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const shortBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const x = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}x`);
const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

type MetricKey = "revenue" | "visits" | "adsInvestment" | "adsRevenue" | "roas" | "tacos";
const METRICS: Array<{ key: MetricKey; label: string; hint: string; fmt: (t: Totals) => string; lowerIsBetter?: boolean; points?: boolean; ads?: boolean }> = [
  { key: "revenue", label: "Faturamento", hint: "Vendas brutas no Mercado Livre", fmt: (t) => brl(t.revenue) },
  { key: "visits", label: "Visitas", hint: "Visitas nos anúncios", fmt: (t) => int(t.visits) },
  { key: "adsInvestment", label: "Investimento em ads", hint: "Gasto em Mercado Ads", fmt: (t) => brl(t.adsInvestment), ads: true },
  { key: "adsRevenue", label: "Faturamento ads", hint: "Vendas atribuídas à publicidade", fmt: (t) => brl(t.adsRevenue), ads: true },
  { key: "roas", label: "ROAS", hint: "Faturamento de ads ÷ investimento", fmt: (t) => x(t.roas), ads: true },
  { key: "tacos", label: "TACOS", hint: "Investimento ÷ faturamento total: menor é melhor", fmt: (t) => pct(t.tacos), lowerIsBetter: true, points: true, ads: true },
];

function Delta({ value, lowerIsBetter, points }: { value: number | null; lowerIsBetter?: boolean; points?: boolean }) {
  if (value === null) return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500">sem base</span>;
  const good = lowerIsBetter ? value < 0 : value > 0;
  const flat = Math.abs(value) < 0.05;
  const text = `${flat ? "" : value > 0 ? "▲" : "▼"} ${Math.abs(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}${points ? " p.p." : "%"}`;
  return <span className={cn("rounded-full px-2.5 py-1 text-xs font-extrabold", flat ? "bg-slate-100 text-slate-600" : good ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>{text}</span>;
}

function BaselineNotice({ data }: { data: EvolutionView }) {
  const { status } = data.baseline;
  const b = data.before;
  const range = `${dateBr(b.from)} a ${dateBr(b.to)}`;
  if (status === "complete") {
    return <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><Check className="mt-0.5 h-4 w-4 shrink-0" /> Base "antes" completa: 30 de 30 dias ({range}).</div>;
  }
  if (status === "collecting") {
    return <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"><Clock className="mt-0.5 h-4 w-4 shrink-0" /> Buscando no Mercado Livre os dias que faltam do "antes" ({range}): {b.daysWithData} de 30 dias de vendas e {b.adsDays} de 30 de publicidade até agora. A tela se atualiza sozinha.</div>;
  }
  if (status === "unavailable") {
    return <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Sem dados do "antes" ({range}): o Mercado Livre não devolveu esses dias{data.collection.eligible === false ? " (cliente fora da coleta diária: planos Gestão ou Publicidade com robô ativo)" : ""}. A comparação não está disponível.</div>;
  }
  return <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Base "antes" parcial ({range}): {b.daysWithData} de 30 dias de vendas e {b.adsDays} de 30 de publicidade. A comparação usa só esses dias{data.collection.eligible === false ? " (cliente fora da coleta diária: planos Gestão ou Publicidade com robô ativo, então os dias que faltam não são buscados)" : "; publicidade com mais de 90 dias o Mercado Livre não devolve"}.</div>;
}

const METRIC_LABEL = { revenue: "Faturamento", visits: "Visitas", adsInvestment: "Investimento em ads", adsRevenue: "Faturamento ads" } as const;
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "cliente";
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 200)));

/** Dias dos períodos abertos sendo buscados na coleta (a mesma das Métricas do cliente). */
function CollectionNotice({ data }: { data: EvolutionView }) {
  const { fetching, failed } = data.collection;
  if (!fetching && !failed) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900" data-export-hide="true">
      {fetching ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>
        {fetching > 0 && `Buscando ${fetching} ${fetching === 1 ? "dia" : "dias"} no Mercado Livre para os períodos escolhidos. A tela se atualiza sozinha.`}
        {fetching > 0 && failed > 0 && " "}
        {failed > 0 && `${failed} ${failed === 1 ? "dia não pôde ser buscado" : "dias não puderam ser buscados"} (a coleta diária tenta de novo os últimos 30 dias).`}
      </span>
    </div>
  );
}

function CoverageNotice({ data }: { data: EvolutionView }) {
  const gaps = [
    { label: "Base", t: data.before },
    ...(data.after ? [{ label: "Comparado", t: data.after }] : []),
  ].filter(({ t }) => t.daysWithData < t.days || t.adsDays < t.days);
  if (!gaps.length) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{gaps.map(({ label, t }) => `${label} (${periodLabel(t)}): ${t.daysWithData} de ${t.days} dias de vendas e ${t.adsDays} de ${t.days} de publicidade`).join(" · ")}. A comparação usa só os dias com dados.</span>
    </div>
  );
}

export default function ClientEvolution() {
  const [ownerId, setOwnerId] = useState("");
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<"revenue" | "visits" | "adsInvestment" | "adsRevenue">("revenue");
  const clients = useQuery<EvolutionClient[]>({ queryKey: ["evolucao", "clientes"], queryFn: () => apiGet("/api/evolucao/clientes") as Promise<EvolutionClient[]>, staleTime: 5 * 60_000 });
  // null = padrão (base: 30 dias antes do contrato · comparado: últimos 30 dias)
  // Períodos escolhidos (sempre os dois, com o mesmo número de dias); null = padrão.
  const [chosen, setChosen] = useState<{ base: Period; compare: Period } | null>(null);
  const params = new URLSearchParams();
  if (chosen) {
    params.set("baseFrom", chosen.base.from); params.set("baseTo", chosen.base.to);
    params.set("compareFrom", chosen.compare.from); params.set("compareTo", chosen.compare.to);
  }
  const qs = params.toString();
  const view = useQuery<EvolutionView>({
    queryKey: ["evolucao", ownerId, qs],
    queryFn: () => apiGet(`/api/evolucao/clientes/${ownerId}${qs ? `?${qs}` : ""}`) as Promise<EvolutionView>,
    enabled: !!ownerId, staleTime: 5 * 60_000, placeholderData: keepPreviousData,
    // Enquanto a coleta busca dias que faltam, atualiza a cada 20 s.
    refetchInterval: (query) => (query.state.data?.collection?.fetching ? 20_000 : false),
  });
  const chooseClient = (id: string) => { setOwnerId(id); setChosen(null); };
  const selected = clients.data?.find((c) => c.ownerId === ownerId);
  // Se um período escolhido der erro, continua mostrando o último resultado (com os filtros) e o aviso.
  const [lastGood, setLastGood] = useState<EvolutionView | undefined>();
  useEffect(() => { if (view.data && !view.isPlaceholderData) setLastGood(view.data); }, [view.data, view.isPlaceholderData]);
  const shown = view.data ?? lastGood;
  const data = shown?.client.ownerId === ownerId ? shown : undefined;
  const custom = !!chosen;
  const currentBase: Period | null = data ? { from: data.periods.base.from, to: data.periods.base.to } : null;
  const currentCompare: Period | null = data?.periods.compare ? { from: data.periods.compare.from, to: data.periods.compare.to } : null;
  const baseLength = currentBase ? periodDays(currentBase) : 30;
  // Nova base: o comparado segue com o mesmo número de dias, mantendo o último dia dele.
  const applyBase = (next: Period) => {
    if (!data) return;
    const n = periodDays(next);
    let end = currentCompare?.to || data.lastDay;
    let start = addDaysIso(end, -(n - 1));
    if (data.firstDataDate && start < data.firstDataDate) { start = data.firstDataDate; end = addDaysIso(start, n - 1); }
    if (end > data.lastDay) { end = data.lastDay; start = addDaysIso(end, -(n - 1)); }
    setChosen({ base: next, compare: { from: start, to: end } });
  };
  const applyCompare = (next: Period) => { if (currentBase) setChosen({ base: currentBase, compare: next }); };

  const presets = useMemo(() => {
    if (!data) return { base: [] as PeriodPreset[], compare: [] as PeriodPreset[] };
    const last = data.lastDay;
    const clip = (p: Period): Period => ({ from: p.from, to: p.to > last ? last : p.to });
    const firstMonth = clip({ from: data.entryDate, to: addDaysIso(data.entryDate, 29) });
    const n = baseLength;
    const lastN = { from: addDaysIso(last, -(n - 1)), to: last };
    const afterEntry = { from: data.entryDate, to: addDaysIso(data.entryDate, n - 1) };
    const afterBase = { from: addDaysIso(data.periods.base.to, 1), to: addDaysIso(data.periods.base.to, n) };
    const prevMonth = calendarMonth(last, -1);
    const entryMonth = clip(calendarMonth(data.entryDate));
    const valid = (list: PeriodPreset[]) => list.filter((p) => p.period.from <= p.period.to && p.period.from <= last);
    return {
      base: valid([
        { label: "30 dias antes do contrato", period: data.baseline.window },
        { label: "1º mês com a gente", period: firstMonth, hint: `30 dias a partir de ${periodLabel({ from: data.entryDate, to: data.entryDate })}` },
        { label: "Mês em que entrou", period: entryMonth },
        { label: "Mês anterior", period: prevMonth },
      ]),
      // Só períodos com o mesmo tamanho da base.
      compare: valid([
        { label: `Últimos ${n} ${n === 1 ? "dia" : "dias"}`, period: lastN },
        { label: "A partir do início do contrato", period: afterEntry },
        { label: "Logo depois da base", period: afterBase },
      ]),
    };
  }, [data, baseLength]);
  const marks = data ? { contractStart: data.entryDate, beforeWindow: data.baseline.window } : undefined;
  const isBaseline = data?.periods.base.isBaseline ?? true;
  const isDefaultCompare = data?.periods.compare?.isDefault ?? true;
  const baseTag = isBaseline ? "ANTES" : "BASE";
  const compareTag = isDefaultCompare ? "AGORA" : "COMPARADO";
  const reportRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState<null | "pdf" | "png">(null);

  // Exporta a área do relatório exatamente como aparece na tela (cabeçalho com a marca, sem os botões).
  async function exportReport(kind: "pdf" | "png") {
    if (!data || !reportRef.current || exporting) return;
    setExporting(kind);
    try {
      await nextFrame();
      const node = reportRef.current;
      const { toPng } = await import("html-to-image");
      const png = await toPng(node, {
        pixelRatio: 2, backgroundColor: "#ffffff", cacheBust: true,
        filter: (el) => !(el instanceof HTMLElement && el.dataset.exportHide === "true"),
      });
      const name = `evolucao-${slug(data.client.name)}-${todayIso()}`;
      if (kind === "png") {
        const a = document.createElement("a");
        a.href = png; a.download = `${name}.png`; a.click();
      } else {
        const { jsPDF } = await import("jspdf");
        const w = node.offsetWidth, h = node.offsetHeight, pad = 24;
        const pdf = new jsPDF({ orientation: w + pad * 2 > h + pad * 2 ? "landscape" : "portrait", unit: "px", format: [w + pad * 2, h + pad * 2], hotfixes: ["px_scaling"] });
        pdf.addImage(png, "PNG", pad, pad, w, h);
        pdf.save(`${name}.pdf`);
      }
    } catch (error) {
      console.error("[Evolução] exportar:", error);
      toast.error("Não foi possível gerar o arquivo. Tente de novo.");
    } finally {
      setExporting(null);
    }
  }

  const chart = useMemo(() => (data?.daily || []).map((d) => ({ ...d, label: shortBr(d.date), value: d[metric] ?? 0 })), [data, metric]);
  const fmtAxis = (n: number) => (metric === "visits" ? int(n) : n >= 1000 ? `R$ ${Math.round(n / 1000)}k` : `R$ ${Math.round(n)}`);

  return (
    <div className="space-y-5">
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">Evolução do cliente com a Mercado Mind</p>
            <p className="mt-1 text-xs text-slate-500">Por padrão, os 30 dias antes do início do contrato comparados com os últimos 30 dias. Dá para escolher quaisquer dois períodos. Visível só para o time.</p>
          </div>
          <label className="w-full space-y-1 text-xs font-medium text-slate-500 sm:w-[320px]">
            Cliente
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" aria-expanded={open} className="flex h-10 w-full min-w-0 justify-between bg-background px-3 font-normal">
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
                        <CommandItem key={c.ownerId} value={`${c.name} ${c.ownerId}`} onSelect={() => { chooseClient(c.ownerId); setOpen(false); }}>
                          <Check className={cn("mr-2 h-4 w-4", ownerId === c.ownerId ? "opacity-100" : "opacity-0")} />
                          <span className="truncate">{c.name}</span>
                          <span className="ml-auto pl-2 text-[11px] text-slate-400">{c.entryDate ? dateBr(c.entryDate) : "sem contrato"}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </label>
        </CardContent>
      </Card>

      {clients.isError && <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(clients.error as Error).message}</CardContent></Card>}
      {!ownerId && !clients.isError && <Card className="border-slate-200"><CardContent className="p-10 text-center text-sm text-slate-500">Escolha um cliente para ver a evolução dele.</CardContent></Card>}
      {ownerId && view.isLoading && !data && <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
      {ownerId && view.isError && <Card data-export-hide="true" className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(view.error as Error).message}</CardContent></Card>}

      {data && (
        <div ref={reportRef} className={cn("space-y-5 bg-background", exporting && "p-6")}>
          {exporting && (
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <img src="/LOGO.128.png" alt="Mercado Mind" className="h-9 w-9 rounded-lg object-contain" />
                <div>
                  <p className="text-base font-extrabold text-slate-950">Mercado Mind</p>
                  <p className="text-xs text-slate-500">Relatório de evolução do cliente</p>
                </div>
              </div>
              <p className="text-xs text-slate-500">Gerado em {dateBr(todayIso())}</p>
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-950">{data.client.name}</h2>
              <p className="text-sm text-slate-500">Contrato iniciado em {dateBr(data.entryDate)} · {data.daysWithUs} dia(s) com a gente{data.client.plan ? ` · Plano ${data.client.plan}` : ""}</p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div data-export-hide="true">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" disabled={!!exporting}>
                      {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                      {exporting ? "Gerando…" : "Exportar relatório"}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => exportReport("pdf")}><FileText className="mr-2 h-4 w-4" /> PDF</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => exportReport("png")}><FileImage className="mr-2 h-4 w-4" /> Imagem (PNG)</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {data.after && <p className="text-xs text-slate-500">{isBaseline ? "Antes" : "Base"}: {periodLabel(data.before)} · {isDefaultCompare ? "Agora" : "Comparado"}: {periodLabel(data.after)}{data.after.days < 30 ? ` (${data.after.days} dias)` : ""}</p>}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end" data-export-hide="true">
            <PeriodPicker label="Período base" value={currentBase!} onChange={applyBase} presets={presets.base} marks={marks} minDate={data.firstDataDate} maxDate={data.lastDay} />
            <ArrowRight className="mx-auto mb-3 hidden h-4 w-4 text-slate-400 sm:block" aria-hidden />
            <PeriodPicker label={`Comparar com (${baseLength} ${baseLength === 1 ? "dia" : "dias"})`} tone="blue" value={currentCompare || { from: data.lastDay, to: data.lastDay }} onChange={applyCompare} presets={presets.compare} marks={marks} minDate={data.firstDataDate} maxDate={data.lastDay} fixedLength={baseLength} />
            <Button type="button" variant="ghost" size="sm" className="h-10" disabled={!custom} onClick={() => setChosen(null)}>
              <RotateCcw className="mr-2 h-4 w-4" /> Padrão
            </Button>
          </div>
          {view.isFetching && <p className="text-xs text-slate-500" data-export-hide="true"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" /> Atualizando…</p>}

          {isBaseline ? <BaselineNotice data={data} /> : <CoverageNotice data={data} />}
          {!(isBaseline && data.baseline.status === "collecting" && !data.collection.failed) && <CollectionNotice data={data} />}
          {data.after && data.after.from < data.entryDate && data.after.to >= data.entryDate && (
            <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" /> O período comparado começa antes do início do contrato ({dateBr(data.entryDate)}): o cliente está há {data.daysWithUs} dia(s) com a gente.
            </div>
          )}

          {!data.after ? (
            <Card className="border-slate-200"><CardContent className="p-6 text-sm text-slate-500">O contrato começou hoje (ou ainda vai começar): o "agora" aparece a partir do dia seguinte ao início.</CardContent></Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {METRICS.map((m) => {
                const noBeforeAds = m.ads && data.before.adsDays === 0;
                const noBefore = data.before.daysWithData === 0 || noBeforeAds;
                return (
                  <Card key={m.key} className="border-slate-200 shadow-sm">
                    <CardContent className="space-y-3 p-5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900">{m.label}</p>
                        <Delta value={data.variation?.[m.key] ?? null} lowerIsBetter={m.lowerIsBetter} points={m.points} />
                      </div>
                      <div className="flex items-end gap-4">
                        <div>
                          <p className="text-[11px] font-bold tracking-widest text-slate-500">{baseTag}</p>
                          <p className="text-lg font-semibold text-slate-500">{noBefore ? "sem dados" : m.fmt(data.before)}</p>
                        </div>
                        <ArrowRight className="mb-1.5 h-4 w-4 text-slate-400" aria-hidden />
                        <div>
                          <p className="text-[11px] font-bold tracking-widest text-blue-700">{compareTag}</p>
                          <p className="text-2xl font-extrabold tracking-tight text-slate-950">{m.ads && data.after!.adsDays === 0 ? "sem ads" : m.fmt(data.after!)}</p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500">{m.hint}</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-base font-extrabold text-slate-950">Por dia · {METRIC_LABEL[metric]}</p>
                  <p className="text-xs text-slate-500">A linha marca o início do contrato. Cinza = {isBaseline ? "antes" : "período base"}, azul = {isDefaultCompare ? "agora" : "período comparado"}.</p>
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Indicador do gráfico" data-export-hide="true">
                  {([["revenue", "Faturamento"], ["visits", "Visitas"], ["adsInvestment", "Invest. ads"], ["adsRevenue", "Fat. ads"]] as const).map(([key, label]) => (
                    <Button key={key} type="button" size="sm" variant={metric === key ? "default" : "outline"} onClick={() => setMetric(key)}>{label}</Button>
                  ))}
                </div>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart} margin={{ top: 16, right: 8, left: 8, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#EEF2F9" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} interval="preserveStartEnd" minTickGap={24} />
                    <YAxis tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={fmtAxis} width={60} />
                    <Tooltip formatter={(v: number) => (metric === "visits" ? int(v) : brl(v))} labelFormatter={(l) => `Dia ${l}`} />
                    <ReferenceLine x={shortBr(data.entryDate)} stroke="#081226" strokeDasharray="4 4" label={{ value: "Início do contrato", position: "insideTopLeft", fontSize: 11, fill: "#081226" }} />
                    <Bar dataKey="value" isAnimationActive={false} radius={[3, 3, 0, 0]} shape={(props: { x?: number; y?: number; width?: number; height?: number; payload: { zone: string | null } }) => <rect x={props.x} y={props.y} width={props.width} height={props.height} rx={2} fill={props.payload.zone === "compare" ? "#0840A5" : props.payload.zone === "base" ? "#8A9BB8" : "#E2E8F0"} />} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="space-y-3 p-5">
              <p className="text-base font-extrabold text-slate-950">Mês a mês</p>
              <div className={cn(!exporting && "overflow-x-auto")}>
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="text-xs text-slate-500"><tr>
                    <th className="px-3 py-2 font-semibold">Período</th><th className="px-3 py-2 font-semibold">Faturamento</th><th className="px-3 py-2 font-semibold">Visitas</th>
                    <th className="px-3 py-2 font-semibold">Invest. ads</th><th className="px-3 py-2 font-semibold">Fat. ads</th><th className="px-3 py-2 font-semibold">ROAS</th><th className="px-3 py-2 font-semibold">TACOS</th>
                  </tr></thead>
                  <tbody>
                    <tr className="border-t bg-slate-50">
                      <td className="px-3 py-3 font-bold">Antes do contrato (30 dias)</td>
                      <td className="px-3 py-3">{data.baselineTotals.daysWithData ? brl(data.baselineTotals.revenue) : "—"}</td>
                      <td className="px-3 py-3">{data.baselineTotals.daysWithData ? int(data.baselineTotals.visits) : "—"}</td>
                      <td className="px-3 py-3">{data.baselineTotals.adsDays ? brl(data.baselineTotals.adsInvestment) : "—"}</td>
                      <td className="px-3 py-3">{data.baselineTotals.adsDays ? brl(data.baselineTotals.adsRevenue) : "—"}</td>
                      <td className="px-3 py-3">{x(data.baselineTotals.roas)}</td><td className="px-3 py-3">{pct(data.baselineTotals.tacos)}</td>
                    </tr>
                    {data.months.map((m) => (
                      <tr key={m.index} className="border-t">
                        <td className="px-3 py-3 font-bold">Mês {m.index} <span className="font-normal text-slate-500">({shortBr(m.from)} a {shortBr(m.to)}{m.complete ? "" : ", em andamento"})</span></td>
                        <td className="px-3 py-3">{brl(m.totals.revenue)}</td><td className="px-3 py-3">{int(m.totals.visits)}</td>
                        <td className="px-3 py-3">{m.totals.adsDays ? brl(m.totals.adsInvestment) : "—"}</td><td className="px-3 py-3">{m.totals.adsDays ? brl(m.totals.adsRevenue) : "—"}</td>
                        <td className="px-3 py-3">{x(m.totals.roas)}</td><td className="px-3 py-3">{pct(m.totals.tacos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500">Dados do Mercado Livre coletados diariamente pelo painel. O "antes" são os 30 dias anteriores ao início do contrato.</p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
