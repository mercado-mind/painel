import { Fragment, useEffect, useState } from "react";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ExternalLink, Loader2, Settings2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiPut, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import MarketingAccountFundsLazy from "@/components/marketing/MarketingAccountFunds";
import { PeriodPicker, RefreshButton, UpdatedAgo, rangeParams, today, type RangeState } from "@/components/marketing/MarketingToolbar";

type Step = { key: string; label: string; count: number; pct: number | null };
type Funnel = { steps: Step[]; leadToMeeting: number | null; meetingToWon: number | null; leadToWon: number | null; respondedPct: number | null; respondedBase: number };
type Base = { updatedAt?: string | null; refreshAvailableIn?: number; caveats: string[] };

// Reorganização de 24/11: o Comercial tem só a Visão geral aqui. Funil por responsável entra nela; Origem vai para Tráfego pago;
// Parados, Perdas e Atividade vão para a Operação SDR (os componentes são exportados e reaproveitados lá).
const C = { lead: "#2563eb", meeting: "#7c3aed", won: "#16a34a", inbound: "#0891b2", outbound: "#f59e0b" };
const tick = { fontSize: 11, fill: "#64748b" };
const int = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const pctTxt = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("pt-BR")}%`);
const money = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const short = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const dateTime = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const duration = (min: number | null | undefined) => (min == null ? "—" : min < 60 ? `${Math.round(min)} min` : min < 1440 ? `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}` : `${Math.round((min / 1440) * 10) / 10} dias`);

function Kpi({ title, value, sub, tone, help, to }: { title: string; value: string; sub?: string; tone?: string; help?: string; to?: string }) {
  const card = <Card className={cn("min-w-0 border-slate-200 shadow-sm", to && "transition hover:border-blue-300 hover:shadow")}><CardContent className="p-4">
    <div className="flex items-start justify-between gap-1"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p><HelpButton title={title} help={help ? HELP[help] : undefined} className="-mr-2 -mt-1" /></div>
    <p className={cn("mt-1 whitespace-nowrap font-bold leading-tight text-slate-900 [font-size:clamp(1.05rem,1.5vw,1.4rem)]", tone)}>{value}</p>
    {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
  </CardContent></Card>;
  return to ? <Link to={to} className="block" aria-label={`Ver lista: ${title}`}>{card}</Link> : card;
}
function Loading() { return <div className="flex min-h-[220px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-blue-600" /></div>; }
function ErrorBox({ error }: { error: unknown }) { return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{(error as Error)?.message || "Erro ao carregar."}</CardContent></Card>; }

/** Funil horizontal: barra proporcional + quantidade + % do total. */
function FunnelBars({ steps }: { steps: Step[] }) {
  const max = Math.max(1, ...steps.map((s) => s.count));
  return <div className="space-y-2">{steps.map((s, i) => (
    <div key={s.key} className="grid grid-cols-[8.5rem_1fr_5.5rem] items-center gap-3 text-sm">
      <span className="truncate text-slate-700">{s.label}</span>
      <div className="h-7 rounded bg-slate-100"><div className="h-7 rounded bg-blue-600/85" style={{ width: `${Math.max(2, (s.count / max) * 100)}%`, opacity: 1 - i * 0.12 }} /></div>
      <span className="whitespace-nowrap text-right tabular-nums"><b>{int(s.count)}</b> <span className="text-xs text-slate-500">{pctTxt(s.pct)}</span></span>
    </div>
  ))}</div>;
}

function useComercial<T>(path: string, params: Record<string, string> = {}) {
  return useQuery<T & Base>({
    queryKey: ["comercial", path, params],
    queryFn: () => apiRequest(`/api/comercial/${path}?${new URLSearchParams(params)}`, { noCache: true }) as Promise<T & Base>,
    staleTime: 60_000, refetchInterval: 60_000, placeholderData: (prev) => prev, retry: false, refetchOnWindowFocus: false,
  });
}

/** Comercial (somente admin) › Visão geral: os 4 números, o custo da aquisição e a conversão por responsável. */
export default function Comercial() {
  const [range, setRange] = useState<RangeState>(() => ({ preset: "30", since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), until: today() }));
  const params = rangeParams(range);
  const [meta, setMeta] = useState<Base | null>(null);
  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Comercial · Visão geral</h1>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodPicker value={range} onChange={setRange} />
          <UpdatedAgo at={meta?.updatedAt} />
          <RefreshButton tab="comercial" endpoint="/api/comercial/refresh" queryKey="comercial" availableIn={meta?.refreshAvailableIn} />
        </div>
      </div>
      <OverviewView params={params} onMeta={setMeta} />
    </div>
  );
}
/** Período padrão (30 dias) para quando estes blocos aparecem fora do Comercial, sem seletor de período. */
export function useDefaultComercialParams() {
  const [range] = useState<RangeState>(() => ({ preset: "30", since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), until: today() }));
  return rangeParams(range);
}
export type ComercialBase = Base;
export type ViewProps = { params: Record<string, string>; onMeta: (m: Base) => void };
function useMeta<T extends Base>(q: { data?: T }, onMeta: (m: Base) => void) {
  const d = q.data;
  useEffect(() => { if (d) onMeta({ updatedAt: d.updatedAt, refreshAvailableIn: d.refreshAvailableIn, caveats: d.caveats }); }, [d?.updatedAt, d?.refreshAvailableIn]); // eslint-disable-line react-hooks/exhaustive-deps
}

function OverviewView({ params, onMeta }: ViewProps) {
  const q = useComercial<{ funnel: Funnel; cycleDays: number | null; cycleBase: number; speedToLeadMinutes: number | null; speedBase: number; under5min: number | null; daily: Array<{ day: string; leads: number; meetings: number; won: number }>;
    closings: Array<{ leadId: string; name: string | null; owner: string | null; value: number | null; leadAt: string; wonAt: string; days: number; campaign: string | null }>; wonValue: number;
    notResponded: number; notRespondedPct: number | null; withConversation: number; waitingLead3d: number; awaitingUs: number; stalledDeals: number; spend: number | null; spendUntil: string | null }>("overview", params);
  useMeta(q, onMeta);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data, f = d.funnel;
  return <div className="space-y-5">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
      <Kpi help="com.leadMeeting" title="Lead → Reunião" value={pctTxt(f.leadToMeeting)} sub={`${int(f.steps[2].count)} de ${int(f.steps[0].count)} leads`} />
      <Kpi help="com.meetingWon" title="Reunião → Fechamento" value={pctTxt(f.meetingToWon)} sub={`Lead → Fechamento: ${pctTxt(f.leadToWon)}`} />
      <Kpi help="com.cycle" title="Ciclo de venda" value={d.cycleDays == null ? "—" : `${d.cycleDays.toLocaleString("pt-BR")} dias`} sub={`Mediana, ${d.cycleBase} venda(s) no período`} />
      <Kpi help="com.closings" title="Fechamentos no período" value={int(d.closings.length)} sub={`${d.wonValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })} fechados`} />
      <Kpi help="com.responded" title="Leads novos que responderam" value={pctTxt(f.respondedPct)} sub={`dos que entraram no período · 1ª resposta nossa em ${duration(d.speedToLeadMinutes)} (mediana)`} />
    </div>
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
      <Kpi help="com.notRespondedOv" title="Não responderam" value={int(d.notResponded)} tone={d.notResponded ? "text-amber-700" : undefined} sub={`${pctTxt(d.notRespondedPct)} dos ${int(d.withConversation)} com conversa · ver lista`} to="/comercial/operacao-sdr?aba=conversas&filtro=nao_respondeu" />
      <Kpi help="com.waiting3d" title="Parados +3 dias sem retorno" value={int(d.waitingLead3d)} tone={d.waitingLead3d ? "text-red-600" : undefined} sub={`Negócios parados +3 dias na etapa: ${int(d.stalledDeals)} · ver lista`} to="/comercial/operacao-sdr?aba=conversas&filtro=aguardando_lead_3d" />
      <Kpi help="com.awaitingUs" title="Aguardando nós" value={int(d.awaitingUs)} tone={d.awaitingUs ? "text-red-600" : undefined} sub="Lead falou por último · ver lista" to="/comercial/operacao-sdr?aba=conversas&filtro=aguardando_nos" />
    </div>
    {(() => {
      // Só o que veio de anúncio (mesma regra de Tráfego pago); orgânico fica fora da conta de custo.
      const pg = (d as any).pago as { leads: number; meetings: number; won: number } | undefined;
      const leads = pg?.leads ?? 0, meetings = pg?.meetings ?? 0, won = pg?.won ?? 0;
      const per = (n: number) => (d.spend != null && n ? money(d.spend / n) : "—");
      const ate = d.spendUntil ? `gasto salvo até ${short(d.spendUntil)}` : "sem gasto salvo";
      return <div className="space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Custo da aquisição</p>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(165px,1fr))]">
          <Kpi help="mkt.spend" title="Investido (Meta)" value={money(d.spend)} sub={ate} to="/comercial/trafego" />
          <Kpi help="mkt.cpl" title="Custo por lead" value={per(leads)} sub={`investido ÷ ${int(leads)} leads de anúncio`} to="/comercial/trafego" />
          <Kpi title="Custo por reunião" value={per(meetings)} sub={`investido ÷ ${int(meetings)} reuniões de leads de anúncio`} to="/comercial/trafego" />
          <Kpi title="Custo por venda" value={per(won)} sub={`investido ÷ ${int(won)} vendas de leads de anúncio`} to="/comercial/trafego" />
        </div></div>;
    })()}
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Funil do período<HelpButton title="Funil do período" help={HELP["com.funnel"]} /></CardTitle><p className="text-xs text-slate-500">Cada etapa conta no dia em que aconteceu, mesmo que o lead tenha entrado antes. % sobre os leads que entraram no período.</p></CardHeader>
        <CardContent><FunnelBars steps={f.steps} /></CardContent></Card>
      <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-1"><CardTitle className="flex items-center gap-1 text-sm">Leads, reuniões e vendas por dia em que aconteceram<HelpButton title="Leads, reuniões e vendas por dia" help={HELP["com.daily"]} /></CardTitle></CardHeader>
        <CardContent className="h-64">{d.daily.length ? <ResponsiveContainer width="100%" height="100%">
          <BarChart data={d.daily.map((x) => ({ ...x, name: short(x.day) }))} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={tick} minTickGap={16} /><YAxis tick={tick} width={28} allowDecimals={false} />
            <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="leads" name="Leads" fill={C.lead} radius={[3, 3, 0, 0]} /><Bar dataKey="meetings" name="Reuniões" fill={C.meeting} radius={[3, 3, 0, 0]} /><Bar dataKey="won" name="Vendas" fill={C.won} radius={[3, 3, 0, 0]} />
          </BarChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-slate-400">Nenhum lead no período.</p>}</CardContent></Card>
    </div>
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Fechamentos no período<HelpButton title="Fechamentos no período" help={HELP["com.closings"]} /></CardTitle><p className="text-xs text-slate-500">Quem fechou no período, não importa quando entrou.</p></CardHeader>
      <CardContent>{d.closings.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm">
        <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 pr-3">Lead</th><th className="pb-2 pr-3">Responsável</th><th className="pb-2 pr-3">Entrou</th><th className="pb-2 pr-3">Fechou</th><th className="pb-2 pr-3">Dias</th><th className="pb-2 text-right">Valor</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{[...d.closings].sort((a, b) => b.wonAt.localeCompare(a.wonAt)).map((c) => <tr key={c.leadId}>
          <td className="py-2 pr-3 font-medium text-slate-900">{c.name || "—"}</td><td className="py-2 pr-3">{c.owner || "—"}</td>
          <td className="py-2 pr-3">{new Date(c.leadAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
          <td className="py-2 pr-3">{new Date(c.wonAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
          <td className="py-2 pr-3">{c.days.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</td>
          <td className="py-2 text-right">{c.value ? c.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : "—"}</td>
        </tr>)}</tbody></table></div> : <p className="py-6 text-center text-sm text-slate-400">Nenhum fechamento no período.</p>}</CardContent></Card>
  </div>;
}

export function FunnelView({ params, onMeta, part }: ViewProps & { part?: "owners" | "open" }) {
  const q = useComercial<{ total: Funnel; owners: Array<Funnel & { owner: string }>; openByStage: Array<{ stage: string; count: number }> }>("funnel", params);
  useMeta(q, onMeta);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  return <div className="space-y-5">
    {part !== "open" && <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Conversão etapa a etapa, por responsável<HelpButton title="Conversão etapa a etapa, por responsável" help={HELP["com.byOwner"]} /></CardTitle></CardHeader>
      <CardContent className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
        <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Responsável</th>{d.total.steps.map((s) => <th key={s.key} className="pb-2 text-right">{s.label}</th>)}<th className="pb-2 text-right">Lead → Reunião</th><th className="pb-2 text-right">Reunião → Fech.</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {[{ owner: "Total", ...d.total }, ...d.owners].map((o) => <tr key={o.owner} className={cn(o.owner === "Total" && "font-semibold")}>
            <td className="py-2">{o.owner}</td>{o.steps.map((s) => <td key={s.key} className="py-2 text-right tabular-nums">{int(s.count)} <span className="text-xs font-normal text-slate-400">{s.key === "lead" ? "" : pctTxt(s.pct)}</span></td>)}
            <td className="py-2 text-right">{pctTxt(o.leadToMeeting)}</td><td className="py-2 text-right">{pctTxt(o.meetingToWon)}</td></tr>)}
        </tbody></table></CardContent></Card>}
    {part !== "owners" && <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Negócios abertos por etapa (hoje)<HelpButton title="Negócios abertos por etapa (hoje)" help={HELP["com.openByStage"]} /></CardTitle></CardHeader>
      <CardContent><ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">{d.openByStage.map((s) => <li key={s.stage} className="flex justify-between border-b border-slate-100 py-1"><span className="truncate text-slate-700">{s.stage}</span><b className="tabular-nums">{int(s.count)}</b></li>)}</ul></CardContent></Card>}
  </div>;
}

export function StalledView({ onMeta }: { onMeta: (m: Base) => void }) {
  const qc = useQueryClient();
  const q = useComercial<{ limits: Record<string, number>; rows: Array<{ id: string; lead_name: string | null; pipeline_name: string | null; stage_name: string; attendant_name: string | null; days: number; limit: number; last_moved_at: string; url: string }> }>("stalled");
  useMeta(q, onMeta);
  const [editing, setEditing] = useState<Record<string, string> | null>(null);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const save = async () => { if (!editing) return; await apiPut("/api/comercial/stall-limits", Object.fromEntries(Object.entries(editing).map(([k, v]) => [k, Number(v)]))); setEditing(null); await qc.invalidateQueries({ queryKey: ["comercial"] }); };
  return <div className="space-y-5">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
      <Kpi help="com.stalled" title="Negócios parados" value={int(d.rows.length)} tone={d.rows.length ? "text-red-600" : undefined} sub="Acima do limite da etapa" />
      <Kpi help="com.stalled" title="Mais antigo" value={d.rows[0] ? `${d.rows[0].days} dias` : "—"} sub={d.rows[0]?.lead_name || undefined} />
    </div>
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
        <div><CardTitle className="flex items-center gap-1 text-sm">Parados (só exibição, sem alerta)<HelpButton title="Parados (só exibição, sem alerta)" help={HELP["com.stalled"]} /></CardTitle><p className="text-xs text-slate-500">Relógio = última mudança de etapa. Só mudar de etapa zera a contagem.</p></div>
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(Object.fromEntries(Object.entries(d.limits).map(([k, v]) => [k, String(v)])))}><Settings2 className="mr-1 h-4 w-4" />Limites por etapa</Button>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {editing && <div className="mb-4 rounded-lg border border-slate-200 p-3">
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]">{Object.keys(editing).map((k) => <label key={k} className="text-xs text-slate-600">{k} (dias)<Input type="number" min={0} max={90} className="h-8" value={editing[k]} onChange={(e) => setEditing({ ...editing, [k]: e.target.value })} /></label>)}</div>
          <div className="mt-3 flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button><Button type="button" size="sm" onClick={save}>Salvar limites</Button></div>
        </div>}
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Lead</th><th className="pb-2 text-left">Etapa</th><th className="pb-2 text-left">Responsável</th><th className="pb-2 text-right">Dias parado</th><th className="pb-2 text-left">Última movimentação</th><th className="pb-2" /></tr></thead>
          <tbody className="divide-y divide-slate-100">{d.rows.map((r) => <tr key={r.id}>
            <td className="py-2 font-medium text-slate-900">{r.lead_name || "—"}</td><td className="py-2">{r.stage_name} <span className="text-xs text-slate-400">{r.pipeline_name}</span></td>
            <td className="py-2">{r.attendant_name || "Sem responsável"}</td><td className="py-2 text-right font-semibold text-red-600 tabular-nums">{r.days}</td>
            <td className="py-2 text-slate-500">{dateTime(r.last_moved_at)}</td>
            <td className="py-2 text-right"><a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">DataCrazy<ExternalLink className="h-3 w-3" /></a></td></tr>)}</tbody>
        </table>{!d.rows.length && <p className="py-6 text-center text-sm text-slate-500">Nenhum negócio parado acima do limite.</p>}
      </CardContent></Card>
  </div>;
}

type TrafRow = { id: string | null; name: string; leads: number; meetings: number; won: number; wonValue: number; spend: number | null; costPerLead: number | null; costPerMeeting: number | null; costPerSale: number | null };
type TrafCamp = TrafRow & { tipo: "meta" | "utm_quebrada" | "sem_anuncio"; revenue: Record<string, number>; ads: TrafRow[]; list: { id: string; name: string; revenue: string; createdAt: string; ad: string | null; inPeriod: boolean; meeting: boolean; won: boolean; wonValue: number }[] };
type MetaLinha = { id: string; results: number; resultType: string | null; status: string; impressions: number; clicks: number };
const brl0 = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
/** Tráfego pago num lugar só: gasto e leads contados pela Meta ao lado dos leads, reuniões e vendas do CRM, por campanha → anúncio → lead. */
export function TrafegoView({ params, onMeta }: ViewProps) {
  const q = useComercial<{ rows: TrafCamp[]; spendTotal: number; spendUntil: string | null }>("origin", { ...params, by: "campaign" });
  // Contagem da própria Meta (pixel/formulário), no mesmo período. Só leitura do que o painel já guarda.
  const meta = useQuery<{ campaigns: MetaLinha[]; ads: MetaLinha[]; accounts: MetaLinha[] }>({ queryKey: ["marketing", "overview", "ads", params], queryFn: () => apiRequest(`/api/marketing/overview?${new URLSearchParams({ ...params, view: "ads" })}`, { noCache: true }) as Promise<any>, staleTime: 300_000, retry: false, refetchOnWindowFocus: false });
  useMeta(q, onMeta);
  const [aberto, setAberto] = useState<string | null>(null);
  const [openLead, setOpenLead] = useState<string | null>(null);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const leadMeta = (x: MetaLinha | undefined) => (x && (x.resultType || "").includes("lead") ? x.results : null);
  const mCamp = new Map((meta.data?.campaigns || []).map((c) => [c.id, c])), mAd = new Map((meta.data?.ads || []).map((c) => [c.id, c]));
  const metaTotal = (meta.data?.accounts || []).filter((a) => (a.resultType || "").includes("lead")).reduce((s2, a) => s2 + a.results, 0);
  const deAnuncio = d.rows.filter((r) => r.tipo !== "sem_anuncio"), soma = (k: "leads" | "meetings" | "won" | "wonValue", rs = deAnuncio) => rs.reduce((s2, r) => s2 + r[k], 0);
  const L = soma("leads"), M = soma("meetings"), W = soma("won"), spend = d.spendTotal;
  const per = (n: number) => (n && spend ? brl0(spend / n) : "—");
  const sem = d.rows.find((r) => r.tipo === "sem_anuncio"), quebrada = d.rows.find((r) => r.tipo === "utm_quebrada");
  const faixas = (r: Record<string, number>) => Object.entries(r).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(" · ");
  const th = "px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500", td = "px-3 py-2 text-right tabular-nums";
  const linha = (r: TrafRow, metaN: number | null) => <>
    <td className={td}>{brl0(r.spend)}</td><td className={cn(td, "text-slate-500")}>{metaN == null ? "—" : metaN}</td><td className={cn(td, "font-semibold")}>{r.leads}</td><td className={td}>{brl0(r.costPerLead)}</td>
    <td className={td}>{r.meetings}</td><td className={td}>{brl0(r.costPerMeeting)}</td><td className={td}>{r.won}{r.wonValue ? <span className="block text-[11px] text-slate-500">{brl0(r.wonValue)}</span> : null}</td><td className={td}>{brl0(r.costPerSale)}</td></>;
  const titulo = (r: TrafCamp) => r.tipo === "sem_anuncio" ? "Sem anúncio (orgânico, link da bio ou direto)" : r.tipo === "utm_quebrada" ? "Veio de anúncio, mas o link não diz qual campanha" : r.name;
  return <div className="space-y-4">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
      <Kpi title="Investido na Meta" value={brl0(spend)} sub={d.spendUntil ? `dados até ${d.spendUntil.split("-").reverse().slice(0, 2).join("/")}` : "no período"} />
      <Kpi title="Leads de anúncio no CRM" value={int(L)} sub={`custo por lead ${per(L)}${meta.data ? ` · a Meta contou ${int(metaTotal)}` : ""}`} />
      <Kpi title="Reuniões" value={int(M)} sub={`custo por reunião ${per(M)}`} />
      <Kpi title="Vendas" value={int(W)} sub={`${brl0(soma("wonValue"))} · custo por venda ${per(W)}`} />
      <Kpi title="Orgânico no mesmo período" value={int(sem?.leads || 0)} sub={`${sem?.meetings || 0} reuniões · ${sem?.won || 0} vendas · fora das contas de custo`} />
    </div>
    <details className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"><summary className="cursor-pointer font-semibold text-slate-800">Por que a Meta conta um número e o CRM outro?</summary>
      <p className="mt-1">A coluna <b>Leads (Meta)</b> é o que o pixel ou o formulário da Meta registrou e atribuiu ao anúncio. <b>Leads no CRM</b> são as pessoas que de fato chegaram ao CRM vindas de um link de anúncio. Os dois quase nunca batem: o pixel falha em alguns celulares e navegadores, a Meta só atribui dentro da janela dela, e algumas pessoas chegam pelo link do anúncio sem o pixel disparar. <b>Para custo por lead, reunião e venda vale o CRM</b>, que é gente de verdade.{quebrada?.leads ? ` ${quebrada.leads} lead(s) vieram com o parâmetro do link quebrado (ex.: “aberto”, “{{ad.id}}”): corrigir a URL desses anúncios faz eles aparecerem na campanha certa.` : ""}</p></details>
    <MarketingAccountFundsLazy />
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="text-sm">Resultado por campanha</CardTitle>
      <p className="text-xs text-slate-500">Leads contam pela entrada no período; reuniões e vendas pela data em que aconteceram, na campanha do lead. Clique para abrir os anúncios e os leads.</p></CardHeader>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-50"><tr><th className={cn(th, "text-left")}>Campanha</th><th className={th}>Gasto</th><th className={th}>Leads (Meta)</th><th className={th}>Leads no CRM</th><th className={th}>R$/lead</th><th className={th}>Reuniões</th><th className={th}>R$/reunião</th><th className={th}>Vendas</th><th className={th}>R$/venda</th></tr></thead>
        <tbody>{d.rows.map((r) => { const k = r.id || r.tipo, on = aberto === k, mc = r.id ? mCamp.get(r.id) : undefined; return <Fragment key={k}>
          <tr className={cn("cursor-pointer border-t border-slate-100 hover:bg-slate-50", r.tipo !== "meta" && "bg-slate-50/60")} onClick={() => setAberto(on ? null : k)}>
            <td className="px-3 py-2"><div className="flex items-start gap-1"><ChevronRight className={cn("mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform", on && "rotate-90")} /><div className="min-w-0"><b className="block">{titulo(r)}</b>
              <span className="text-xs text-slate-500">{mc ? (mc.status === "ACTIVE" ? "ativa · " : "pausada · ") : ""}{faixas(r.revenue) || (r.tipo === "meta" && !r.leads ? "gastou e não trouxe lead no período" : "")}</span></div></div></td>
            {linha(r, r.tipo === "meta" ? leadMeta(mc) : null)}</tr>
          {on && <tr className="bg-slate-50/60"><td colSpan={9} className="px-3 py-3">
            {r.tipo === "meta" && r.ads.length > 0 && <><p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Anúncios</p>
              <table className="mb-3 w-full text-sm"><tbody>{r.ads.map((a) => <tr key={a.id || a.name} className="border-t border-slate-100"><td className="px-3 py-1.5 text-left">{a.name}</td>{linha(a, a.id ? leadMeta(mAd.get(a.id)) : null)}</tr>)}</tbody></table></>}
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Leads ({r.list.length})</p>
            {r.list.length ? <div className="divide-y divide-slate-100 rounded border border-slate-200 bg-white">{r.list.slice(0, 50).map((l) => <button key={l.id} type="button" onClick={() => setOpenLead(l.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-left text-sm hover:bg-blue-50">
              <b>{l.name}</b><span className="text-xs text-slate-500">{l.revenue} · entrou {l.createdAt.slice(8, 10)}/{l.createdAt.slice(5, 7)}{!l.inPeriod && " (antes do período)"}{l.ad ? ` · ${l.ad}` : ""}</span>
              {l.meeting && <span className="rounded bg-blue-50 px-1.5 text-xs font-semibold text-blue-800">reunião</span>}{l.won && <span className="rounded bg-emerald-50 px-1.5 text-xs font-semibold text-emerald-800">venda {brl0(l.wonValue)}</span>}</button>)}
              {r.list.length > 50 && <p className="px-3 py-1.5 text-xs text-slate-500">Mostrando 50 de {r.list.length}.</p>}</div> : <p className="text-xs text-slate-500">Nenhum lead no período.</p>}
          </td></tr>}</Fragment>; })}</tbody></table></div>
    </Card>
    <LeadDrawer id={openLead} onClose={() => setOpenLead(null)} />
  </div>;
}

export function OriginView({ params, onMeta }: ViewProps) {
  const [by, setBy] = useState<"campaign" | "ad">("campaign");
  const q = useComercial<{ rows: Array<{ name: string; leads: number; meetings: number; won: number; revenue: Record<string, number>; spend: number | null; costPerLead: number | null; costPerMeeting: number | null }> }>("origin", { ...params, by });
  useMeta(q, onMeta);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const buckets = [...new Set(d.rows.flatMap((r) => Object.keys(r.revenue)))];
  return <div className="space-y-5">
    <div role="group" aria-label="Agrupar por" className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
      {([["campaign", "Campanha"], ["ad", "Anúncio"]] as const).map(([v, t]) => <button key={v} type="button" onClick={() => setBy(v)} className={cn("h-8 rounded px-3 text-sm", by === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{t}</button>)}
    </div>
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Leads e fechamentos por {by === "ad" ? "anúncio" : "campanha"} × faixa de faturamento<HelpButton title="Origem dos leads" help={HELP["com.origin"]} /></CardTitle>
      <p className="text-xs text-slate-500">Custo vem do Meta Ads do painel (por campanha, mesmo nome).</p></CardHeader>
      <CardContent className="overflow-x-auto"><table className="w-full min-w-[860px] text-sm">
        <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">{by === "ad" ? "Anúncio" : "Campanha"}</th>{buckets.map((b) => <th key={b} className="pb-2 text-right">{b}</th>)}<th className="pb-2 text-right">Leads</th><th className="pb-2 text-right">Reuniões</th><th className="pb-2 text-right">Fechou</th>{by === "campaign" && <><th className="pb-2 text-right">Custo/lead</th><th className="pb-2 text-right">Custo/reunião</th></>}</tr></thead>
        <tbody className="divide-y divide-slate-100">{d.rows.map((r) => <tr key={r.name}>
          <td className="max-w-[260px] truncate py-2 font-medium" title={r.name}>{r.name}</td>{buckets.map((b) => <td key={b} className="py-2 text-right tabular-nums text-slate-600">{r.revenue[b] || ""}</td>)}
          <td className="py-2 text-right font-semibold tabular-nums">{int(r.leads)}</td><td className="py-2 text-right tabular-nums">{int(r.meetings)}</td><td className="py-2 text-right tabular-nums">{int(r.won)}</td>
          {by === "campaign" && <><td className="py-2 text-right">{money(r.costPerLead)}</td><td className="py-2 text-right">{money(r.costPerMeeting)}</td></>}</tr>)}</tbody>
      </table>{!d.rows.length && <p className="py-6 text-center text-sm text-slate-500">Nenhum lead no período.</p>}</CardContent></Card>
  </div>;
}

export function ActivityView({ params, onMeta, compact }: ViewProps & { compact?: boolean }) {
  type Row = { id: string; name: string | null; createdAt: string; owner: string; responded: boolean; hasConversation: boolean; speedMinutes: number | null; inbound: number; outbound: number; state: State; waitingSince: string | null; lastDirection: "lead" | "nos" | null };
  const q = useComercial<{ speedMedian: number | null; under5min: number | null; responded: number; notResponded: number; noConversation: number; awaitingUs: number; awaitingLead: number;
    messagesPerDay: Array<{ day: string; inbound: number; outbound: number }>; leads: Row[] }>("activity", params);
  useMeta(q, onMeta);
  const [search, setSearch] = useSearchParams();
  const filter = search.get("filtro") || "todos";
  const setFilter = (f: string) => { const next = new URLSearchParams(search); if (f === "todos") next.delete("filtro"); else next.set("filtro", f); setSearch(next, { replace: true }); };
  const [openLead, setOpenLead] = useState<string | null>(null);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const now = Date.now();
  const FILTERS: Array<[string, string, (l: Row) => boolean]> = [
    ["todos", "Todos", () => true],
    ["respondeu", "Responderam", (l) => l.responded],
    ["nao_respondeu", "Não responderam (em aberto)", (l) => l.hasConversation && !l.responded],
    ["aguardando_nos", "Aguardando nós", (l) => l.state === "aguardando_nos"],
    ["aguardando_lead_3d", "Sem retorno +3 dias", (l) => l.state === "aguardando_lead" && !!l.waitingSince && now - Date.parse(l.waitingSince) > 3 * 86_400_000],
    ["sem_conversa", "Sem conversa", (l) => l.state === "sem_conversa"],
  ];
  const active = FILTERS.find((f) => f[0] === filter) || FILTERS[0];
  const rows = d.leads.filter(active[2]);
  const series = d.messagesPerDay;
  return <div className="space-y-5">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
      <Kpi help="com.speed" title="Speed to lead" value={duration(d.speedMedian)} sub={`Mediana · ${pctTxt(d.under5min)} em até 5 min`} />
      {!compact && <Kpi help="com.respondedCount" title="Responderam" value={int(d.responded)} tone="text-emerald-700" />}
      {!compact && <Kpi help="com.notResponded" title="Não responderam" value={int(d.notResponded)} tone="text-amber-700" />}
      <Kpi help="com.noConversation" title="Sem conversa ligada" value={int(d.noConversation)} sub="Telefone errado ou sem WhatsApp" />
      {!compact && <Kpi help="com.awaitingUs" title="Aguardando nós" value={int(d.awaitingUs)} tone={d.awaitingUs ? "text-red-600" : undefined} sub="Lead falou por último" />}
    </div>
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-1"><CardTitle className="flex items-center gap-1 text-sm">Mensagens por dia (WhatsApp Coex)<HelpButton title="Mensagens por dia (WhatsApp Coex)" help={HELP["com.messages"]} /></CardTitle>
        <span className="text-xs text-slate-500">Só conversas com os leads do período</span></CardHeader>
      <CardContent className="h-56">{series.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={series.map((x) => ({ ...x, name: short(x.day) }))} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={tick} minTickGap={16} /><YAxis tick={tick} width={30} allowDecimals={false} /><Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="outbound" name="Enviadas por nós" fill={C.outbound} radius={[3, 3, 0, 0]} /><Bar dataKey="inbound" name="Recebidas" fill={C.inbound} radius={[3, 3, 0, 0]} />
      </BarChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-slate-400">Sem mensagens no período.</p>}</CardContent></Card>
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="space-y-2 pb-2"><CardTitle className="flex items-center gap-1 text-sm">Leads do período: respondeu ou não<HelpButton title="Leads do período: respondeu ou não" help={HELP["com.leadList"]} /></CardTitle>
        <div className="flex flex-wrap gap-1.5">{FILTERS.map(([v, t, fn]) => <button key={v} type="button" onClick={() => setFilter(v)} className={cn("rounded-full border px-3 py-1 text-xs", filter === v ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>{t} <span className="opacity-70">{d.leads.filter(fn).length}</span></button>)}</div></CardHeader>
      <CardContent className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm">
        <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Lead</th><th className="pb-2 text-left">Entrou</th><th className="pb-2 text-left">Responsável</th><th className="pb-2 text-left">Situação</th><th className="pb-2 text-left">Conversa</th><th className="pb-2 text-right">1º contato</th><th className="pb-2 text-right">Msgs (nós / lead)</th><th /></tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map((l) => <tr key={l.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenLead(l.id)}>
          <td className="py-2 font-medium text-blue-700">{l.name || "—"}</td><td className="py-2 text-slate-500">{dateTime(l.createdAt)}</td><td className="py-2">{l.owner}</td>
          <td className="py-2">{l.responded ? <span className="text-emerald-700">Respondeu</span> : l.hasConversation ? <span className="text-amber-700">Não respondeu</span> : <span className="text-slate-400">Sem conversa ligada</span>}</td>
          <td className="py-2"><StateBadge state={l.state} since={l.waitingSince} /></td>
          <td className="py-2 text-right">{duration(l.speedMinutes)}</td><td className="py-2 text-right tabular-nums">{l.outbound} / {l.inbound}</td><td className="py-2 text-right"><ChevronRight className="inline h-4 w-4 text-slate-400" /></td></tr>)}</tbody>
      </table>{!rows.length && <p className="py-6 text-center text-sm text-slate-500">Nenhum lead neste filtro.</p>}</CardContent></Card>
    <LeadDrawer id={openLead} onClose={() => setOpenLead(null)} />
  </div>;
}

type State = "aguardando_lead" | "aguardando_nos" | "sem_conversa";
const ago = (iso: string | null) => (iso ? duration((Date.now() - Date.parse(iso)) / 60_000) : "—");
function StateBadge({ state, since }: { state: State; since: string | null }) {
  if (state === "sem_conversa") return <span className="text-xs text-slate-400">Sem conversa</span>;
  if (state === "aguardando_nos") return <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">Aguardando nós · {ago(since)}</span>;
  return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Aguardando lead · {ago(since)}</span>;
}

type LeadDetail = {
  lead: { id: string; name: string | null; created_at: string; source: string | null; tags: string[]; campaign: string | null; ad: string | null; revenue: string | null; marketplace: string | null; commercial: Array<{ label: string; value: string }>; phone_masked: string | null };
  url: string; facts: { state: State; waitingSince: string | null; lastDirection: "lead" | "nos" | null; firstContactAt: string | null; speedMinutes: number | null; inbound: number; outbound: number; responded: boolean; owner: string };
  messages: { total: number; lastAt: string | null };
  deals: Array<{ id: string; pipeline_name: string | null; stage_name: string | null; status: string | null; attendant_name: string | null; total: number | null; daysInStage: number | null; url: string }>;
};
/** Gaveta com tudo o que temos do lead. */
function LeadDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery<LeadDetail>({ queryKey: ["comercial", "lead", id], queryFn: () => apiRequest(`/api/comercial/lead/${id}`, { noCache: true }) as Promise<LeadDetail>, enabled: !!id, retry: false });
  const d = q.data;
  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="grid grid-cols-[9rem_1fr] gap-2 border-b border-slate-100 py-1.5 text-sm"><span className="text-slate-500">{k}</span><span className="min-w-0 break-words text-slate-900">{v || "—"}</span></div>;
  return <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
      <SheetHeader><SheetTitle>{d?.lead.name || "Lead"}</SheetTitle><SheetDescription>Tudo o que o painel tem deste lead (somente leitura).</SheetDescription></SheetHeader>
      {q.isLoading && <Loading />}
      {q.isError && <ErrorBox error={q.error} />}
      {d && <div className="mt-4 space-y-5">
        <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm text-blue-700 hover:bg-slate-50">Abrir no DataCrazy<ExternalLink className="h-3.5 w-3.5" /></a>
        <section><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Lead</h3>
          <Row k="Telefone" v={d.lead.phone_masked} /><Row k="Entrou em" v={dateTime(d.lead.created_at)} /><Row k="Origem" v={d.lead.source} />
          <Row k="Campanha" v={d.lead.campaign} /><Row k="Anúncio" v={d.lead.ad} /><Row k="Faturamento" v={d.lead.revenue} /><Row k="Vende em marketplace" v={d.lead.marketplace} />
          <Row k="Responsável" v={d.facts.owner} /><Row k="Tags" v={(d.lead.tags || []).join(", ")} />
          {(d.lead.commercial || []).filter((f) => !/^utm_/i.test(f.label)).map((f) => <Row key={f.label} k={f.label} v={f.value} />)}
        </section>
        <section><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Conversa (WhatsApp Coex)</h3>
          <Row k="Situação" v={<StateBadge state={d.facts.state} since={d.facts.waitingSince} />} />
          <Row k="Última mensagem" v={d.facts.lastDirection ? `${d.facts.lastDirection === "lead" ? "Do lead" : "Nossa"} · ${d.facts.waitingSince ? dateTime(d.facts.waitingSince) : "—"}` : null} />
          <Row k="1º contato nosso" v={d.facts.firstContactAt ? `${dateTime(d.facts.firstContactAt)} (${duration(d.facts.speedMinutes)} depois de entrar)` : null} />
          <Row k="Mensagens" v={`${d.facts.outbound} nossas · ${d.facts.inbound} do lead`} />
        </section>
        <section><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Negócios</h3>
          {d.deals.length ? d.deals.map((b) => <div key={b.id} className="mb-2 rounded-lg border border-slate-200 p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><b>{b.pipeline_name} › {b.stage_name}</b><a href={b.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">DataCrazy<ExternalLink className="h-3 w-3" /></a></div>
            <p className="mt-1 text-xs text-slate-500">{b.status === "won" ? "Ganho" : b.status === "lost" ? "Perdido" : "Em aberto"} · {b.daysInStage ?? "—"} dia(s) nesta etapa · {b.attendant_name || "Sem responsável"}{b.total ? ` · ${money(b.total)}` : ""}</p>
          </div>) : <p className="text-sm text-slate-400">Nenhum negócio.</p>}
        </section>
      </div>}
    </SheetContent>
  </Sheet>;
}

export function LossesView({ params, onMeta }: ViewProps) {
  const q = useComercial<{ total: number; needsReasons: boolean; reasons: Array<{ name: string; count: number }>; stages: Array<{ name: string; count: number }>; list: Array<{ id: string; lead: string | null; stage: string | null; reason: string | null; owner: string | null; lastMovedAt: string | null }> }>("losses", params);
  useMeta(q, onMeta);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const listCard = (title: string, items: Array<{ name: string; count: number }>, help: string) => <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">{title}<HelpButton title={title} help={HELP[help]} /></CardTitle></CardHeader>
    <CardContent>{items.length ? <ul className="space-y-1 text-sm">{items.map((i) => <li key={i.name} className="flex justify-between border-b border-slate-100 py-1"><span>{i.name}</span><b className="tabular-nums">{i.count}</b></li>)}</ul> : <p className="text-sm text-slate-400">Nada no período.</p>}</CardContent></Card>;
  return <div className="space-y-5">
    {d.needsReasons && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-900">Precisa de motivos de perda no CRM: os negócios perdidos estão sem motivo (ou ainda não há perdas registradas com status "perdido").</CardContent></Card>}
    <div className="grid gap-5 lg:grid-cols-2">{listCard("Motivos de perda", d.reasons, "com.lossReasons")}{listCard("Etapa onde perdeu", d.stages, "com.lossStages")}</div>
    {d.list.length > 0 && <Card className="min-w-0 border-slate-200 shadow-sm"><CardContent className="overflow-x-auto pt-5"><table className="w-full min-w-[560px] text-sm">
      <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Lead</th><th className="pb-2 text-left">Etapa</th><th className="pb-2 text-left">Motivo</th><th className="pb-2 text-left">Responsável</th></tr></thead>
      <tbody className="divide-y divide-slate-100">{d.list.map((l) => <tr key={l.id}><td className="py-2">{l.lead || "—"}</td><td className="py-2">{l.stage || "—"}</td><td className="py-2">{l.reason || <span className="text-slate-400">Sem motivo</span>}</td><td className="py-2">{l.owner || "—"}</td></tr>)}</tbody>
    </table></CardContent></Card>}
  </div>;
}
