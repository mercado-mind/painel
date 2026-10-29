import { useEffect, useState } from "react";
import { useWarningToasts } from "@/hooks/useWarningToasts";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Search } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { FilterButton, PeriodPicker, REVENUE_BUCKETS, RefreshButton, UpdatedAgo, rangeParams, today, type FilterValue, type RangeState } from "./MarketingToolbar";
import { Button } from "@/components/ui/button";
import MarketingLeadsTable, { type MarketingLead } from "./MarketingLeadsTable";
import LeadDistributionCharts, { type LeadDistribution } from "./LeadDistributionCharts";

type LeadPage = {
  leads: MarketingLead[]; page: number; pageSize: number; total: number; hasMore: boolean;
  complete: boolean; crmComplete: boolean; metaComplete: boolean; warnings: string[]; fetchedAt: string;
  summary: { withUtms: number; ads: number; spend: number | null; currency: string | null; crmCpl: number | null };
  filters: { campaigns: Array<{ id: string; name: string }>; ads: Array<{ id: string; name: string }>; revenues: string[] };
  charts: { revenue: LeadDistribution; marketplace: LeadDistribution; total: number; complete: boolean };
  filteredMetrics: { leads: number; spend: number | null; currency: string | null; crmCpl: number | null };
  updatedAt?: string | null; refreshAvailableIn?: number;
};
const day = (date: Date) => date.toISOString().slice(0, 10);
const number = (value: number) => new Intl.NumberFormat("pt-BR").format(value);

export default function MarketingLeads() {
  const [rangeState, setRangeState] = useState<RangeState>(() => ({ preset: "30", since: day(new Date(Date.now() - 29 * 86400000)), until: today() }));
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [filters, setFilters] = useState<FilterValue>({});
  const ids = (key: string) => (filters[key] || []).flatMap((v) => v.split(",")).filter(Boolean);
  const campaignId = ids("campaign").join(","), adId = ids("ad").join(",");
  const marketplace = (filters.marketplace || []).join(",") || "all";
  const revenues = filters.revenue || [];
  // Retain only non-personal filter options while a new database query loads.
  const [savedOptions, setSavedOptions] = useState<LeadPage["filters"]>({ campaigns: [], ads: [], revenues: [] });
  const range = rangeParams(rangeState);
  const validRange = rangeState.preset !== "custom" || Boolean(rangeState.since && rangeState.until && rangeState.since <= rangeState.until);
  const query = useQuery<LeadPage>({
    queryKey: ["marketing", "lead-list", range, page, appliedSearch, campaignId, adId, marketplace, revenues],
    queryFn: () => apiRequest(`/api/marketing/leads?${new URLSearchParams({ ...range, list: "true", page: String(page), search: appliedSearch, marketplace, revenues: JSON.stringify(revenues), ...(campaignId ? { campaignId } : {}), ...(adId ? { adId } : {}) })}`, { noCache: true }),
    enabled: validRange, staleTime: 60000, refetchInterval: 60_000, placeholderData: (prev) => prev, gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const data = query.data;
  useWarningToasts(data && !data.complete ? data.warnings : []);
  useWarningToasts(query.isError && data ? [(query.error as Error)?.message || "Não foi possível atualizar agora; mostrando o que já está salvo."] : []);
  useEffect(() => { if (data?.filters) setSavedOptions(data.filters); }, [data?.filters]);
  const options = data?.filters || savedOptions;
  return <div className="min-w-0 space-y-5 p-4 md:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-lg font-bold text-slate-900">Marketing · Leads</h1><p className="mt-1 text-sm text-slate-500">Somente leads com UTM. Clique no nome para ver os detalhes.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <UpdatedAgo at={data?.updatedAt} />
        <RefreshButton tab="leads" range={rangeState} availableIn={data?.refreshAvailableIn} />
      </div>
    </header>
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
      <FilterButton value={filters} onChange={(v) => { setFilters(v); setPage(0); }} fields={[
        { key: "campaign", label: "Campanha", options: options.campaigns },
        { key: "ad", label: "Anúncio", options: options.ads },
        { key: "revenue", label: "Faturamento", options: REVENUE_BUCKETS.map((r) => ({ id: r, name: r })) },
        { key: "marketplace", label: "Vende em marketplace", options: [["Sim", "Sim"], ["Não", "Não"], ["Não informado", "Não informado"]].map(([id, name]) => ({ id, name })) },
      ]} />
      <div className="ml-auto"><PeriodPicker value={rangeState} onChange={(r) => { setRangeState(r); setPage(0); }} /></div>
    </div>
    {!validRange && <p role="alert" className="text-sm text-red-700">Selecione um período válido.</p>}
    {query.isError && !data && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{query.error.message}</p>}
    {data && <>
      <div className="max-w-sm rounded-lg border border-slate-200 bg-white px-5 py-4"><div className="flex items-center justify-between gap-1"><p className="text-sm text-slate-500">Quantidade de leads</p><HelpButton title="Quantidade de leads" help={HELP["mkt.leadsCount"]} /></div><p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">{number(data.total)}</p><p className="mt-1 text-xs text-slate-400">Na seleção atual · todas as páginas</p></div>
    </>}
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
  </div>;
}
