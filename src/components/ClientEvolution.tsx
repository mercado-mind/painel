import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowRight, Check, ChevronsUpDown, Clock, Download, FileImage, FileText, Loader2 } from "lucide-react";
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
  entryDate: string; contractId: number | null; daysWithUs: number;
  baseline: { status: "pending" | "complete" | "partial" | "unavailable"; frozenAt: string | null; attempts: number };
  before: Totals; after: Totals | null;
  variation: Record<"revenue" | "visits" | "adsInvestment" | "adsRevenue" | "roas" | "tacos", number | null> | null;
  daily: Array<{ date: string; period: "before" | "after"; revenue: number; visits: number; adsInvestment: number | null; adsRevenue: number | null }>;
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
  const text = `${value > 0 ? "▲" : value < 0 ? "▼" : ""} ${Math.abs(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}${points ? " p.p." : "%"}`;
  return <span className={cn("rounded-full px-2.5 py-1 text-xs font-extrabold", flat ? "bg-slate-100 text-slate-600" : good ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>{text}</span>;
}

function BaselineNotice({ data }: { data: EvolutionView }) {
  const { status } = data.baseline;
  const b = data.before;
  const range = `${dateBr(b.from)} a ${dateBr(b.to)}`;
  if (status === "complete") {
    return <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><Check className="mt-0.5 h-4 w-4 shrink-0" /> Base "antes" completa: 30 de 30 dias ({range}).</div>;
  }
  if (status === "pending") {
    return <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"><Clock className="mt-0.5 h-4 w-4 shrink-0" /> Coletando o "antes" ({range}): {b.daysWithData} de 30 dias de vendas e {b.adsDays} de 30 de publicidade até agora. Os números ainda podem mudar.</div>;
  }
  if (status === "unavailable") {
    return <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Sem dados do "antes" ({range}): o contrato começou antes de o painel ter dados deste cliente. A comparação não está disponível.</div>;
  }
  return <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Base "antes" parcial ({range}): {b.daysWithData} de 30 dias de vendas e {b.adsDays} de 30 de publicidade. A comparação usa só esses dias; o Mercado Livre não devolve publicidade com mais de 90 dias.</div>;
}

const METRIC_LABEL = { revenue: "Faturamento", visits: "Visitas", adsInvestment: "Investimento em ads", adsRevenue: "Faturamento ads" } as const;
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "cliente";
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 200)));

export default function ClientEvolution() {
  const [ownerId, setOwnerId] = useState("");
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<"revenue" | "visits" | "adsInvestment" | "adsRevenue">("revenue");
  const clients = useQuery<EvolutionClient[]>({ queryKey: ["evolucao", "clientes"], queryFn: () => apiGet("/api/evolucao/clientes") as Promise<EvolutionClient[]>, staleTime: 5 * 60_000 });
  const view = useQuery<EvolutionView>({ queryKey: ["evolucao", ownerId], queryFn: () => apiGet(`/api/evolucao/clientes/${ownerId}`) as Promise<EvolutionView>, enabled: !!ownerId, staleTime: 5 * 60_000 });
  const selected = clients.data?.find((c) => c.ownerId === ownerId);
  const data = view.data;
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
            <p className="mt-1 text-xs text-slate-500">Os 30 dias antes do início do contrato comparados com os últimos 30 dias. Visível só para o time.</p>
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
                        <CommandItem key={c.ownerId} value={`${c.name} ${c.ownerId}`} onSelect={() => { setOwnerId(c.ownerId); setOpen(false); }}>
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
      {ownerId && view.isLoading && <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
      {ownerId && view.isError && <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(view.error as Error).message}</CardContent></Card>}

      {data && (
        <div ref={reportRef} className={cn("space-y-5 bg-background", exporting && "p-6")}>
          {exporting && (
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <img src="/logo.menu.png" alt="Mercado Mind" className="h-9 w-9 object-contain" />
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
              {data.after && <p className="text-xs text-slate-500">Antes: {dateBr(data.before.from)} a {dateBr(data.before.to)} · Agora: {dateBr(data.after.from)} a {dateBr(data.after.to)}{data.after.days < 30 ? ` (${data.after.days} dias)` : ""}</p>}
            </div>
          </div>

          <BaselineNotice data={data} />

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
                          <p className="text-[11px] font-bold tracking-widest text-slate-500">ANTES</p>
                          <p className="text-lg font-semibold text-slate-500">{noBefore ? "sem dados" : m.fmt(data.before)}</p>
                        </div>
                        <ArrowRight className="mb-1.5 h-4 w-4 text-slate-400" aria-hidden />
                        <div>
                          <p className="text-[11px] font-bold tracking-widest text-blue-700">AGORA</p>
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
                  <p className="text-xs text-slate-500">A linha marca o início do contrato. Cinza = antes, azul = com a Mercado Mind.</p>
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
                    <Bar dataKey="value" isAnimationActive={!exporting} radius={[3, 3, 0, 0]} shape={(props: any) => <rect x={props.x} y={props.y} width={props.width} height={props.height} rx={2} fill={props.payload.period === "before" ? "#B8C4D9" : "#0840A5"} />} />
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
                      <td className="px-3 py-3 font-bold">Antes (30 dias)</td>
                      <td className="px-3 py-3">{data.before.daysWithData ? brl(data.before.revenue) : "—"}</td>
                      <td className="px-3 py-3">{data.before.daysWithData ? int(data.before.visits) : "—"}</td>
                      <td className="px-3 py-3">{data.before.adsDays ? brl(data.before.adsInvestment) : "—"}</td>
                      <td className="px-3 py-3">{data.before.adsDays ? brl(data.before.adsRevenue) : "—"}</td>
                      <td className="px-3 py-3">{x(data.before.roas)}</td><td className="px-3 py-3">{pct(data.before.tacos)}</td>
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
              <p className="text-xs text-slate-500">Dados do Mercado Livre coletados diariamente pelo painel. O "antes" são os 30 dias anteriores ao início do contrato, guardados uma vez.</p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
