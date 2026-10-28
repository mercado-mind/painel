import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, RefreshCw, Search } from "lucide-react";
import { apiPost, apiRequest } from "@/lib/api";
import { brasiliaDateTime } from "@/lib/marketingLeadDisplay";
import { Button } from "@/components/ui/button";
import MarketingLeadsTable, { type MarketingLead } from "./MarketingLeadsTable";
import LeadDistributionCharts, { type LeadDistribution } from "./LeadDistributionCharts";
import MarketingAccountFunds from "./MarketingAccountFunds";

type LeadPage = {
  leads: MarketingLead[]; page: number; pageSize: number; total: number; hasMore: boolean;
  complete: boolean; crmComplete: boolean; metaComplete: boolean; warnings: string[]; fetchedAt: string;
  summary: { withUtms: number; ads: number; spend: number | null; currency: string | null; crmCpl: number | null };
  filters: { campaigns: Array<{ id: string; name: string }>; ads: Array<{ id: string; name: string }>; revenues: string[] };
  charts: { revenue: LeadDistribution; marketplace: LeadDistribution; total: number; complete: boolean };
  filteredMetrics: { leads: number; spend: number | null; currency: string | null; crmCpl: number | null };
  needsSync: boolean;
};
const day = (date: Date) => date.toISOString().slice(0, 10);
const number = (value: number) => new Intl.NumberFormat("pt-BR").format(value);

export default function MarketingLeads() {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState("30");
  const [since, setSince] = useState(() => day(new Date(Date.now() - 29 * 86400000)));
  const [until, setUntil] = useState(() => day(new Date()));
  const [appliedRange, setAppliedRange] = useState({ since, until });
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [adId, setAdId] = useState("");
  const [marketplace, setMarketplace] = useState("all");
  const [revenues, setRevenues] = useState<string[]>([]);
  // Retain only non-personal filter options while a new database query loads.
  const [savedOptions, setSavedOptions] = useState<LeadPage["filters"]>({ campaigns: [], ads: [], revenues: [] });
  const range: Record<string, string> = period === "custom" ? appliedRange : { days: period };
  const validRange = period !== "custom" || Boolean(appliedRange.since && appliedRange.until && appliedRange.since <= appliedRange.until && appliedRange.until <= day(new Date()));
  const query = useQuery<LeadPage>({
    queryKey: ["marketing", "lead-list", range, page, appliedSearch, campaignId, adId, marketplace, revenues],
    queryFn: () => apiRequest(`/api/marketing/leads?${new URLSearchParams({ ...range, list: "true", page: String(page), search: appliedSearch, marketplace, revenues: JSON.stringify(revenues), ...(campaignId ? { campaignId } : {}), ...(adId ? { adId } : {}) })}`, { noCache: true }),
    enabled: validRange, staleTime: 60000, gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const sync = useMutation<{ warnings: string[] }, Error>({ mutationFn: () => apiPost("/api/marketing/leads/sync", range),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["marketing", "lead-list"] }) });
  const data = query.data;
  useEffect(() => { if (data?.filters) setSavedOptions(data.filters); }, [data?.filters]);
  const options = data?.filters || savedOptions;
  return <div className="min-w-0 space-y-5 p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-lg font-bold text-slate-900">Marketing · Leads</h1><p className="mt-1 text-sm text-slate-500">Somente leads com UTM. Clique no nome ou na linha para ver todos os detalhes.</p></div>
      <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
        <label className="flex flex-col gap-1 text-sm text-slate-600">Período<select aria-label="Período" className="min-h-11 rounded-md border border-slate-200 bg-white px-3" value={period} onChange={(event) => { setPeriod(event.target.value); setPage(0); setCampaignId(""); setAdId(""); }}>
          <option value="7">Últimos 7 dias</option><option value="15">Últimos 15 dias</option><option value="30">Últimos 30 dias</option><option value="custom">Personalizado</option>
        </select></label>
        {period === "custom" && <>
          <label className="flex flex-col gap-1 text-sm text-slate-600">De<input aria-label="Data inicial" type="date" className="min-h-11 min-w-0 rounded-md border border-slate-200 px-2" value={since} max={until} onChange={(event) => setSince(event.target.value)} /></label>
          <label className="flex flex-col gap-1 text-sm text-slate-600">Até<input aria-label="Data final" type="date" className="min-h-11 min-w-0 rounded-md border border-slate-200 px-2" value={until} min={since} max={day(new Date())} onChange={(event) => setUntil(event.target.value)} /></label>
          <Button className="min-h-11" variant="outline" disabled={!since || !until || since > until} onClick={() => { setAppliedRange({ since, until }); setPage(0); setCampaignId(""); setAdId(""); }}>Aplicar período</Button>
        </>}
        <Button className="min-h-11" variant="outline" disabled={query.isFetching || !validRange || sync.isPending} onClick={() => query.refetch()}>Atualizar leitura</Button>
        <Button className="min-h-11" disabled={sync.isPending || !validRange} onClick={() => sync.mutate()}><RefreshCw aria-hidden="true" className={`mr-2 h-4 w-4 ${sync.isPending ? "animate-spin" : ""}`} />{sync.isPending ? "Sincronizando..." : "Sincronizar APIs"}</Button>
      </div>
    </header>
    {!validRange && <p role="alert" className="text-sm text-red-700">Selecione um período válido.</p>}
    {query.isError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{query.error.message}</p>}
    {sync.isError && <p role="alert" className="text-sm text-amber-800">{sync.error.message}</p>}
    {!!sync.data?.warnings.length && <p role="alert" className="text-sm text-amber-800">{sync.data.warnings.join(" ")}</p>}
    {data && <>
      {!data.complete && <div role="alert" className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" /><div><p className="font-semibold">{data.needsSync ? "Dados ainda não sincronizados para este período" : "Consulta salva com informações parciais"}</p><p className="mt-1">{data.warnings.join(" ")}</p></div></div>}
      <div className="max-w-sm rounded-lg border border-slate-200 bg-white px-5 py-4"><p className="text-sm text-slate-500">Quantidade de leads</p><p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">{number(data.total)}</p><p className="mt-1 text-xs text-slate-400">Na seleção atual · todas as páginas</p></div>
      {!data.needsSync && <p className="text-xs text-slate-500">Leitura do banco de desenvolvimento. Sincronizado em {brasiliaDateTime(data.fetchedAt)} (Brasília).</p>}
    </>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex min-w-0 flex-col gap-1 text-sm text-slate-600">Campanha<select aria-label="Filtrar por campanha" className="min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={campaignId} disabled={query.isFetching} onChange={(event) => { setCampaignId(event.target.value); setAdId(""); setPage(0); }}><option value="">Todas as campanhas</option>{options.campaigns.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="flex min-w-0 flex-col gap-1 text-sm text-slate-600">Anúncio<select aria-label="Filtrar por anúncio" className="min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={adId} disabled={query.isFetching} onChange={(event) => { setAdId(event.target.value); setPage(0); }}><option value="">Todos os anúncios</option>{options.ads.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    </div>
    <div className="grid items-start gap-3 sm:grid-cols-2">
      <label className="flex min-w-0 flex-col gap-1 text-sm text-slate-600">Já vende em marketplace?<select aria-label="Filtrar por venda em marketplace" className="min-h-11 rounded-md border border-slate-200 bg-white px-3" value={marketplace} onChange={(event) => { setMarketplace(event.target.value); setPage(0); }}><option value="all">Todos</option><option value="Sim">Sim, já vende</option><option value="Não">Não vende</option><option value="Não informado">Não informado</option></select></label>
      <fieldset className="min-w-0 rounded-lg border border-slate-200 bg-white p-3"><legend className="px-1 text-sm text-slate-600">Faturamento · selecione uma ou mais faixas</legend>
        <div className="mb-2 flex flex-wrap gap-2"><Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => { setRevenues(options.revenues); setPage(0); }}>Selecionar todas</Button><Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => { setRevenues([]); setPage(0); }}>Limpar seleção</Button></div>
        <div className="max-h-44 space-y-1 overflow-y-auto">{[...new Set([...options.revenues, ...revenues])].map((revenue) => <label key={revenue} className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-2 text-sm text-slate-700 hover:bg-slate-50"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={revenues.includes(revenue)} onChange={(event) => { setRevenues((current) => event.target.checked ? [...current, revenue] : current.filter((item) => item !== revenue)); setPage(0); }} /><span className="break-words">{revenue}</span></label>)}</div>
        <p className="mt-2 text-xs text-slate-400">{revenues.length ? `${revenues.length} faixa(s) selecionada(s)` : "Sem seleção: todas as faixas."}</p>
      </fieldset>
    </div>
    <form className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3" onSubmit={(event) => { event.preventDefault(); setAppliedSearch(search.trim()); setPage(0); }}>
      <Search aria-hidden="true" className="ml-1 h-5 w-5 shrink-0 text-slate-400" /><input aria-label="Buscar leads" className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" placeholder="Buscar por nome, origem, campanha ou resposta..." value={search} onChange={(event) => setSearch(event.target.value)} maxLength={120} />
      <Button type="submit" variant="outline" className="min-h-11">Buscar</Button>
    </form>
    {query.isFetching && <p role="status" className="flex items-center gap-2 py-3 text-sm text-slate-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Carregando leads...</p>}
    {data && <LeadDistributionCharts {...data.charts} />}
    {data && <section aria-label="Lista de leads" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500"><p>{number(data.total)} leads com UTMs{appliedSearch ? " encontrados na busca" : " no período"}</p><p>Mais recentes primeiro</p></div>
      <MarketingLeadsTable key={`${JSON.stringify(range)}:${page}:${appliedSearch}:${campaignId}:${adId}:${marketplace}:${JSON.stringify(revenues)}`} leads={data.leads} />
      <footer className="flex flex-wrap items-center justify-between gap-3 py-2">
        <p className="text-sm text-slate-500">Página {page + 1} · {data.total ? number(page * data.pageSize + 1) : 0}–{number(Math.min((page + 1) * data.pageSize, data.total))} de {number(data.total)}</p>
        <div className="flex gap-2"><Button className="min-h-11" variant="outline" disabled={page === 0 || query.isFetching} onClick={() => setPage((value) => value - 1)}>Anterior</Button><Button className="min-h-11" variant="outline" disabled={!data.hasMore || query.isFetching} onClick={() => setPage((value) => value + 1)}>Próxima</Button></div>
      </footer>
    </section>}
    <MarketingAccountFunds />
  </div>;
}
