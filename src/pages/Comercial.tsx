import { useEffect, useState } from "react";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Settings2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiPut, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PeriodPicker, RefreshButton, UpdatedAgo, rangeParams, today, type RangeState } from "@/components/marketing/MarketingToolbar";

type Step = { key: string; label: string; count: number; pct: number | null };
type Funnel = { steps: Step[]; leadToMeeting: number | null; meetingToWon: number | null; leadToWon: number | null; respondedPct: number | null; respondedBase: number };
type Base = { updatedAt?: string | null; refreshAvailableIn?: number; caveats: string[] };

const VIEWS: Record<string, string> = { "visao-geral": "Visão geral", funil: "Funil", parados: "Parados", origem: "Origem", atividade: "Atividade/SDR", perdas: "Perdas" };
const C = { lead: "#2563eb", meeting: "#7c3aed", won: "#16a34a", inbound: "#0891b2", outbound: "#f59e0b" };
const tick = { fontSize: 11, fill: "#64748b" };
const int = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const pctTxt = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("pt-BR")}%`);
const money = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const short = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const dateTime = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const duration = (min: number | null | undefined) => (min == null ? "—" : min < 60 ? `${Math.round(min)} min` : min < 1440 ? `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}` : `${Math.round((min / 1440) * 10) / 10} dias`);

function Kpi({ title, value, sub, tone, help }: { title: string; value: string; sub?: string; tone?: string; help?: string }) {
  return <Card className="min-w-0 border-slate-200 shadow-sm"><CardContent className="p-4">
    <div className="flex items-start justify-between gap-1"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p><HelpButton title={title} help={help ? HELP[help] : undefined} className="-mr-2 -mt-1" /></div>
    <p className={cn("mt-1 whitespace-nowrap font-bold leading-tight text-slate-900 [font-size:clamp(1.05rem,1.5vw,1.4rem)]", tone)}>{value}</p>
    {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
  </CardContent></Card>;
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
    staleTime: 60_000, retry: false, refetchOnWindowFocus: false,
  });
}

/** Comercial (somente admin): números do DataCrazy, sincronizados de hora em hora. */
export default function Comercial() {
  const { view = "visao-geral" } = useParams();
  const [range, setRange] = useState<RangeState>(() => ({ preset: "30", since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), until: today() }));
  const params = rangeParams(range);
  const [meta, setMeta] = useState<Base | null>(null);
  const withPeriod = view !== "parados";
  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Comercial · {VIEWS[view] || "Visão geral"}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {withPeriod && <PeriodPicker value={range} onChange={setRange} />}
          <UpdatedAgo at={meta?.updatedAt} />
          <RefreshButton tab="comercial" endpoint="/api/comercial/refresh" queryKey="comercial" availableIn={meta?.refreshAvailableIn} />
        </div>
      </div>
      {view === "funil" ? <FunnelView params={params} onMeta={setMeta} /> :
        view === "parados" ? <StalledView onMeta={setMeta} /> :
        view === "origem" ? <OriginView params={params} onMeta={setMeta} /> :
        view === "atividade" ? <ActivityView params={params} onMeta={setMeta} /> :
        view === "perdas" ? <LossesView params={params} onMeta={setMeta} /> :
        <OverviewView params={params} onMeta={setMeta} />}
    </div>
  );
}
type ViewProps = { params: Record<string, string>; onMeta: (m: Base) => void };
function useMeta<T extends Base>(q: { data?: T }, onMeta: (m: Base) => void) {
  const d = q.data;
  useEffect(() => { if (d) onMeta({ updatedAt: d.updatedAt, refreshAvailableIn: d.refreshAvailableIn, caveats: d.caveats }); }, [d?.updatedAt, d?.refreshAvailableIn]); // eslint-disable-line react-hooks/exhaustive-deps
}

function OverviewView({ params, onMeta }: ViewProps) {
  const q = useComercial<{ funnel: Funnel; cycleDays: number | null; cycleBase: number; speedToLeadMinutes: number | null; speedBase: number; under5min: number | null; daily: Array<{ day: string; leads: number; meetings: number; won: number }> }>("overview", params);
  useMeta(q, onMeta);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data, f = d.funnel;
  return <div className="space-y-5">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
      <Kpi help="com.leadMeeting" title="Lead → Reunião" value={pctTxt(f.leadToMeeting)} sub={`${int(f.steps[2].count)} de ${int(f.steps[0].count)} leads`} />
      <Kpi help="com.meetingWon" title="Reunião → Fechamento" value={pctTxt(f.meetingToWon)} sub={`Lead → Fechamento: ${pctTxt(f.leadToWon)}`} />
      <Kpi help="com.cycle" title="Ciclo de venda" value={d.cycleDays == null ? "—" : `${d.cycleDays.toLocaleString("pt-BR")} dias`} sub={`Mediana, ${d.cycleBase} venda(s) no período`} />
      <Kpi help="com.responded" title="Respondeu" value={pctTxt(f.respondedPct)} sub={`Speed to lead: ${duration(d.speedToLeadMinutes)} (mediana)`} />
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Funil do período<HelpButton title="Funil do período" help={HELP["com.funnel"]} /></CardTitle><p className="text-xs text-slate-500">Leads que entraram no período e até onde chegaram. % sobre o total de leads.</p></CardHeader>
        <CardContent><FunnelBars steps={f.steps} /></CardContent></Card>
      <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-1"><CardTitle className="flex items-center gap-1 text-sm">Leads, reuniões e vendas por dia de entrada<HelpButton title="Leads, reuniões e vendas por dia de entrada" help={HELP["com.daily"]} /></CardTitle></CardHeader>
        <CardContent className="h-64">{d.daily.length ? <ResponsiveContainer width="100%" height="100%">
          <BarChart data={d.daily.map((x) => ({ ...x, name: short(x.day) }))} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={tick} minTickGap={16} /><YAxis tick={tick} width={28} allowDecimals={false} />
            <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="leads" name="Leads" fill={C.lead} radius={[3, 3, 0, 0]} /><Bar dataKey="meetings" name="Reuniões" fill={C.meeting} radius={[3, 3, 0, 0]} /><Bar dataKey="won" name="Vendas" fill={C.won} radius={[3, 3, 0, 0]} />
          </BarChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-slate-400">Nenhum lead no período.</p>}</CardContent></Card>
    </div>
  </div>;
}

function FunnelView({ params, onMeta }: ViewProps) {
  const q = useComercial<{ total: Funnel; owners: Array<Funnel & { owner: string }>; openByStage: Array<{ stage: string; count: number }> }>("funnel", params);
  useMeta(q, onMeta);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  return <div className="space-y-5">
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Conversão etapa a etapa, por responsável<HelpButton title="Conversão etapa a etapa, por responsável" help={HELP["com.byOwner"]} /></CardTitle></CardHeader>
      <CardContent className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
        <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Responsável</th>{d.total.steps.map((s) => <th key={s.key} className="pb-2 text-right">{s.label}</th>)}<th className="pb-2 text-right">Lead → Reunião</th><th className="pb-2 text-right">Reunião → Fech.</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {[{ owner: "Total", ...d.total }, ...d.owners].map((o) => <tr key={o.owner} className={cn(o.owner === "Total" && "font-semibold")}>
            <td className="py-2">{o.owner}</td>{o.steps.map((s) => <td key={s.key} className="py-2 text-right tabular-nums">{int(s.count)} <span className="text-xs font-normal text-slate-400">{s.key === "lead" ? "" : pctTxt(s.pct)}</span></td>)}
            <td className="py-2 text-right">{pctTxt(o.leadToMeeting)}</td><td className="py-2 text-right">{pctTxt(o.meetingToWon)}</td></tr>)}
        </tbody></table></CardContent></Card>
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Negócios abertos por etapa (hoje)<HelpButton title="Negócios abertos por etapa (hoje)" help={HELP["com.openByStage"]} /></CardTitle></CardHeader>
      <CardContent><ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">{d.openByStage.map((s) => <li key={s.stage} className="flex justify-between border-b border-slate-100 py-1"><span className="truncate text-slate-700">{s.stage}</span><b className="tabular-nums">{int(s.count)}</b></li>)}</ul></CardContent></Card>
  </div>;
}

function StalledView({ onMeta }: { onMeta: (m: Base) => void }) {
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

function OriginView({ params, onMeta }: ViewProps) {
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

function ActivityView({ params, onMeta }: ViewProps) {
  const q = useComercial<{ speedMedian: number | null; under5min: number | null; responded: number; notResponded: number; noConversation: number; messagesPerDay: Array<{ day: string; inbound: number; outbound: number }>;
    leads: Array<{ id: string; name: string | null; createdAt: string; owner: string; responded: boolean; hasConversation: boolean; speedMinutes: number | null; inbound: number; outbound: number }> }>("activity", params);
  useMeta(q, onMeta);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  return <div className="space-y-5">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
      <Kpi help="com.speed" title="Speed to lead" value={duration(d.speedMedian)} sub={`Mediana · ${pctTxt(d.under5min)} em até 5 min`} />
      <Kpi help="com.respondedCount" title="Responderam" value={int(d.responded)} tone="text-emerald-700" />
      <Kpi help="com.notResponded" title="Não responderam" value={int(d.notResponded)} tone="text-amber-700" />
      <Kpi help="com.noConversation" title="Sem conversa ligada" value={int(d.noConversation)} sub="Telefone errado ou sem WhatsApp" />
    </div>
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-1"><CardTitle className="flex items-center gap-1 text-sm">Mensagens por dia (WhatsApp Coex)<HelpButton title="Mensagens por dia (WhatsApp Coex)" help={HELP["com.messages"]} /></CardTitle></CardHeader>
      <CardContent className="h-56">{d.messagesPerDay.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={d.messagesPerDay.map((x) => ({ ...x, name: short(x.day) }))} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={tick} minTickGap={16} /><YAxis tick={tick} width={30} allowDecimals={false} /><Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="outbound" name="Enviadas por nós" fill={C.outbound} radius={[3, 3, 0, 0]} /><Bar dataKey="inbound" name="Recebidas" fill={C.inbound} radius={[3, 3, 0, 0]} />
      </BarChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-slate-400">Sem mensagens no período.</p>}</CardContent></Card>
    <Card className="min-w-0 border-slate-200 shadow-sm"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-sm">Leads do período: respondeu ou não<HelpButton title="Leads do período: respondeu ou não" help={HELP["com.leadList"]} /></CardTitle></CardHeader>
      <CardContent className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm">
        <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 text-left">Lead</th><th className="pb-2 text-left">Entrou</th><th className="pb-2 text-left">Responsável</th><th className="pb-2 text-left">Situação</th><th className="pb-2 text-right">1º contato</th><th className="pb-2 text-right">Msgs (nós / lead)</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{d.leads.map((l) => <tr key={l.id}>
          <td className="py-2 font-medium">{l.name || "—"}</td><td className="py-2 text-slate-500">{dateTime(l.createdAt)}</td><td className="py-2">{l.owner}</td>
          <td className="py-2">{l.responded ? <span className="text-emerald-700">Respondeu</span> : l.hasConversation ? <span className="text-amber-700">Não respondeu</span> : <span className="text-slate-400">Sem conversa ligada</span>}</td>
          <td className="py-2 text-right">{duration(l.speedMinutes)}</td><td className="py-2 text-right tabular-nums">{l.outbound} / {l.inbound}</td></tr>)}</tbody>
      </table></CardContent></Card>
  </div>;
}

function LossesView({ params, onMeta }: ViewProps) {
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
