import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, CalendarDays, Loader2, RefreshCw, Search, Users } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";

type Lead = {
  id: string; name: string; createdAt: string; source: string | null; tags: string[];
  utms: { utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_term: string | null; utm_content: string | null };
  origin: { campaign: string | null; adset: string | null; ad: string | null };
  commercial: Array<{ label: string; value: string }>;
};
type LeadPage = {
  leads: Lead[]; page: number; pageSize: number; total: number; hasMore: boolean;
  complete: boolean; crmComplete: boolean; metaComplete: boolean; warnings: string[]; fetchedAt: string;
  summary: { withUtms: number; ads: number; spend: number | null; currency: string | null; crmCpl: number | null };
};
const day = (date: Date) => date.toISOString().slice(0, 10);
const number = (value: number) => new Intl.NumberFormat("pt-BR").format(value);
const money = (value: number | null, currency: string | null) => value === null || !currency ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);
const sourceName = (source: string | null) => ({ ig: "Instagram", instagram: "Instagram", fb: "Facebook", facebook: "Facebook", google: "Google" }[source?.toLowerCase() || ""] || source || "Origem não informada");

function LeadItem({ lead }: { lead: Lead }) {
  return <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
    <div className="grid lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
      <div className="min-w-0 border-b border-slate-100 p-5 lg:border-b-0 lg:border-r lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-sm font-medium text-blue-800"><ArrowUpRight aria-hidden="true" className="h-4 w-4" />{sourceName(lead.utms.utm_source || lead.source)}</span>
          <span className="text-xs text-slate-500">{lead.utms.utm_medium || "UTM identificada"}</span>
        </div>
        <h2 className="mt-4 break-words text-lg font-semibold tracking-tight text-slate-900">{lead.name}</h2>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500"><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />{new Date(lead.createdAt).toLocaleString("pt-BR", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" })} UTC</p>
        {!!lead.tags.length && <ul aria-label="Tags comerciais" className="mt-3 flex flex-wrap gap-1.5">{lead.tags.map((tag, index) => <li key={`${tag}-${index}`} className="break-words rounded bg-slate-100 px-2 py-1 text-xs text-slate-600">{tag}</li>)}</ul>}
        <dl className="mt-5 space-y-3 border-t border-slate-100 pt-4">
          {[["Campanha", lead.origin.campaign, lead.utms.utm_campaign], ["Conjunto", lead.origin.adset, lead.utms.utm_term], ["Anúncio", lead.origin.ad, lead.utms.utm_content]].map(([label, name, id]) => id && <div key={label} className="min-w-0">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</dt>
            <dd className="mt-0.5 break-words text-sm text-slate-700">{name || id}{!name && <span className="mt-0.5 block text-xs text-slate-400">UTM registrada · nome não localizado na Meta</span>}</dd>
          </div>)}
        </dl>
      </div>
      <div className="min-w-0 bg-slate-50/40 p-5 lg:p-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">O que o lead preencheu</h3>
        {lead.commercial.length ? <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">{lead.commercial.map((field, index) => <div key={`${field.label}-${index}`} className="min-w-0">
          <dt className="break-words text-sm text-slate-500">{field.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm font-medium leading-relaxed text-slate-900">{field.value}</dd>
        </div>)}</dl> : <p className="mt-4 text-sm text-slate-500">Nenhuma resposta de formulário disponível para este lead.</p>}
      </div>
    </div>
  </article>;
}

export default function MarketingLeads() {
  const [period, setPeriod] = useState("30");
  const [since, setSince] = useState(() => day(new Date(Date.now() - 29 * 86400000)));
  const [until, setUntil] = useState(() => day(new Date()));
  const [appliedRange, setAppliedRange] = useState({ since, until });
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const range: Record<string, string> = period === "custom" ? appliedRange : { days: period };
  const validRange = period !== "custom" || Boolean(appliedRange.since && appliedRange.until && appliedRange.since <= appliedRange.until && appliedRange.until <= day(new Date()));
  const query = useQuery<LeadPage>({
    queryKey: ["marketing", "lead-list", range, page, appliedSearch],
    queryFn: () => apiRequest(`/api/marketing/leads?${new URLSearchParams({ ...range, list: "true", page: String(page), search: appliedSearch })}`, { noCache: true }),
    enabled: validRange, staleTime: 60000, gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const data = query.data;
  return <div className="min-w-0 space-y-5 p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-lg font-bold text-slate-900">Marketing · Leads</h1><p className="mt-1 text-sm text-slate-500">Origem e respostas dos leads com UTMs identificadas.</p></div>
      <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
        <label className="flex flex-col gap-1 text-sm text-slate-600">Período<select aria-label="Período" className="min-h-11 rounded-md border border-slate-200 bg-white px-3" value={period} onChange={(event) => { setPeriod(event.target.value); setPage(0); }}>
          <option value="7">Últimos 7 dias</option><option value="15">Últimos 15 dias</option><option value="30">Últimos 30 dias</option><option value="custom">Personalizado</option>
        </select></label>
        {period === "custom" && <>
          <label className="flex flex-col gap-1 text-sm text-slate-600">De<input aria-label="Data inicial" type="date" className="min-h-11 min-w-0 rounded-md border border-slate-200 px-2" value={since} max={until} onChange={(event) => setSince(event.target.value)} /></label>
          <label className="flex flex-col gap-1 text-sm text-slate-600">Até<input aria-label="Data final" type="date" className="min-h-11 min-w-0 rounded-md border border-slate-200 px-2" value={until} min={since} max={day(new Date())} onChange={(event) => setUntil(event.target.value)} /></label>
          <Button className="min-h-11" variant="outline" disabled={!since || !until || since > until} onClick={() => { setAppliedRange({ since, until }); setPage(0); }}>Aplicar período</Button>
        </>}
        <Button className="min-h-11" variant="outline" disabled={query.isFetching || !validRange} onClick={() => query.refetch()}><RefreshCw aria-hidden="true" className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />Atualizar</Button>
      </div>
    </header>
    {!validRange && <p role="alert" className="text-sm text-red-700">Selecione um período válido.</p>}
    {query.isError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{query.error.message}</p>}
    {data && <>
      {!data.complete && <div role="alert" className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" /><div><p className="font-semibold">{data.crmComplete ? "Leads carregados · dados da Meta indisponíveis ou incompletos" : "Consulta de leads incompleta"}</p><p className="mt-1">{data.warnings.join(" ")} O CPL fica indisponível enquanto a consulta estiver incompleta.</p></div></div>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[["Leads com UTMs", number(data.summary.withUtms)], ["Com anúncio identificado", number(data.summary.ads)], ["Investimento Meta", money(data.summary.spend, data.summary.currency)], ["CPL CRM", money(data.summary.crmCpl, data.summary.currency)]].map(([title, value]) => <div key={title} className="min-w-0 rounded-lg border border-slate-200 bg-white px-4 py-3"><p className="text-sm text-slate-500">{title}</p><p className="mt-1 break-words text-xl font-semibold tabular-nums text-slate-900">{value}</p></div>)}
      </div>
    </>}
    <form className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3" onSubmit={(event) => { event.preventDefault(); setAppliedSearch(search.trim()); setPage(0); }}>
      <Search aria-hidden="true" className="ml-1 h-5 w-5 shrink-0 text-slate-400" /><input aria-label="Buscar leads" className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" placeholder="Buscar por nome, origem, campanha ou resposta..." value={search} onChange={(event) => setSearch(event.target.value)} maxLength={120} />
      <Button type="submit" variant="outline" className="min-h-11">Buscar</Button>
    </form>
    {query.isFetching && <p role="status" className="flex items-center gap-2 py-3 text-sm text-slate-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Carregando leads...</p>}
    {data && <section aria-label="Lista de leads" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500"><p>{number(data.total)} leads com UTMs{appliedSearch ? " encontrados na busca" : " no período"}</p><p>Mais recentes primeiro</p></div>
      {data.leads.map((lead) => <LeadItem key={lead.id} lead={lead} />)}
      {!data.leads.length && <div className="rounded-xl border border-dashed border-slate-300 py-14 text-center"><Users aria-hidden="true" className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 text-sm text-slate-500">Nenhum lead com UTM encontrado para este período ou busca.</p></div>}
      <footer className="flex flex-wrap items-center justify-between gap-3 py-2">
        <p className="text-sm text-slate-500">Página {page + 1} · {data.total ? number(page * data.pageSize + 1) : 0}–{number(Math.min((page + 1) * data.pageSize, data.total))} de {number(data.total)}</p>
        <div className="flex gap-2"><Button className="min-h-11" variant="outline" disabled={page === 0 || query.isFetching} onClick={() => setPage((value) => value - 1)}>Anterior</Button><Button className="min-h-11" variant="outline" disabled={!data.hasMore || query.isFetching} onClick={() => setPage((value) => value + 1)}>Próxima</Button></div>
      </footer>
    </section>}
  </div>;
}