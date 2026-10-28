import { useState, Fragment } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, RefreshCw, Loader2 } from "lucide-react";
import { apiPost, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import MarketingLeads from "@/components/marketing/MarketingLeads";
import MarketingAccountFunds from "@/components/marketing/MarketingAccountFunds";

type Metric = { id: string; name: string; accountId: string; account: string; currency: string; status: string; spend: number; results: number; resultType: string | null; costPerResult: number | null; impressions: number; clicks: number; budget?: number | null; campaignId?: string; adsetId?: string };
type Post = { id: string; caption: string; type: string; date: string; permalink: string; likes: number; comments: number };
type Overview = { needsSync?: boolean; fetchedAt?: string; accounts: Metric[]; campaigns: Metric[]; adsets: Metric[]; ads: Metric[]; instagram: Array<{ id: string; username: string; posts: Post[] }>; errors: string[]; diagnostics: { adAccountsFound: number; instagramProfilesFound: number; instagramUsernames: string[]; instagramHint: string | null } };
const money = (v: number, cur = "BRL") => new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v);
const int = (v: number) => new Intl.NumberFormat("pt-BR").format(v);
const dateString = (date: Date) => date.toISOString().slice(0, 10);
const kind = (type: string | null) => type?.includes("lead") ? "Leads" : type?.includes("messaging") ? "Conversas" : type === "link_click" ? "Cliques no link" : type === "purchase" ? "Compras" : "Resultados";
const LABELS: Record<string, string> = { overview: "Visão geral", ads: "Meta Ads", instagram: "Instagram" };
function Kpi({ title, value, hint }: { title: string; value: string; hint?: string }) {
  return <Card className="border-slate-200 shadow-sm"><CardContent className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p><p className="mt-1 text-xl font-bold text-slate-900">{value}</p>{hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}</CardContent></Card>;
}
export default function Marketing() {
  const { view = "overview" } = useParams();
  return view === "leads" ? <MarketingLeads /> : <MarketingOverview />;
}

function MarketingOverview() {
  const queryClient = useQueryClient();
  const { view = "overview" } = useParams();
  const [period, setPeriod] = useState("30");
  const [since, setSince] = useState(dateString(new Date(Date.now() - 29 * 86400000)));
  const [until, setUntil] = useState(dateString(new Date()));
  const [appliedRange, setAppliedRange] = useState({ since, until });
  const [activeOnly, setActiveOnly] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const custom = period === "custom";
  const validRange = !custom || (Boolean(appliedRange.since && appliedRange.until) && appliedRange.since <= appliedRange.until);
  const query = useQuery<Overview>({
    queryKey: ["marketing", "overview", view, period, custom ? appliedRange.since : "", custom ? appliedRange.until : ""],
    queryFn: () => apiRequest(`/api/marketing/overview?${new URLSearchParams({ ...(custom ? appliedRange : { days: period }), view })}`, { noCache: true }) as Promise<Overview>,
    enabled: validRange,
    staleTime: 300_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const sync = useMutation({ mutationFn: () => apiPost("/api/marketing/overview/sync", { ...(custom ? appliedRange : { days: period }), view }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["marketing", "overview"] }) });
  const data = query.data;
  const filtered = (items: Metric[]) => activeOnly ? items.filter((item) => item.status === "ACTIVE") : items;
  const campaigns = filtered(data?.campaigns || []);
  const adsets = filtered(data?.adsets || []);
  const ads = filtered(data?.ads || []);
  const posts = (data?.instagram || []).flatMap((ig) => ig.posts.map((post) => ({ ...post, username: ig.username }))).sort((a, b) => b.date.localeCompare(a.date));
  const currencyCodes = [...new Set((data?.accounts || []).map((item) => item.currency))];
  const currencyCode = currencyCodes[0] || "BRL";
  const mixedCurrency = currencyCodes.length > 1;
  // Totais do período vêm do nível da conta; o filtro de ativos limita apenas a listagem.
  const totalSpend = (data?.accounts || []).reduce((sum, item) => sum + item.spend, 0);
  const leadRows = (data?.accounts || []).filter((item) => item.resultType?.includes("lead"));
  const totalResults = leadRows.reduce((sum, item) => sum + item.results, 0);
  const toggle = (id: string) => setExpanded((state) => ({ ...state, [id]: !state[id] }));
  const cells = (item: Metric, depth: number, childCount = 0) => <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50">
    <td className="py-3 pr-4" style={{ paddingLeft: depth * 20 + 12 }}>
      <button type="button" className="flex items-center gap-2 text-left font-medium text-blue-700 hover:text-blue-900" onClick={() => childCount && toggle(item.id)} aria-expanded={childCount ? Boolean(expanded[item.id]) : undefined}>
        {childCount ? expanded[item.id] ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" /> : <span className="w-4" />}
        <span>{item.name}</span>
      </button>
      <span className="ml-6 text-xs text-slate-500">{depth === 0 ? item.account : depth === 1 ? "Conjunto de anúncios" : "Anúncio"} · {item.status === "ACTIVE" ? "Ativo" : item.status}</span>
    </td>
    <td className="px-3 py-3 text-right whitespace-nowrap">{money(item.spend, item.currency)}</td>
    <td className="px-3 py-3 text-right">{int(item.results)}<span className="block text-xs text-slate-500">{kind(item.resultType)}</span></td>
    <td className="px-3 py-3 text-right whitespace-nowrap">{item.costPerResult === null ? "—" : money(item.costPerResult, item.currency)}</td>
    <td className="px-3 py-3 text-right whitespace-nowrap">{item.budget == null ? "—" : money(item.budget, item.currency) + "/dia"}</td>
  </tr>;
  return <div className="space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-lg font-bold text-slate-900">Marketing · {LABELS[view] || "Visão geral"}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <select className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm" aria-label="Período" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="30">Últimos 30 dias</option><option value="15">Últimos 15 dias</option><option value="7">Últimos 7 dias</option><option value="custom">Personalizado</option>
        </select>
        {custom && <><input type="date" aria-label="Data inicial" className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" value={since} max={until} onChange={(e) => setSince(e.target.value)} />
          <input type="date" aria-label="Data final" className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" value={until} min={since} max={dateString(new Date())} onChange={(e) => setUntil(e.target.value)} /><Button variant="outline" size="sm" disabled={!since || !until || since > until} onClick={() => setAppliedRange({ since, until })}>Aplicar período</Button></>}
        <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching || !validRange}><RefreshCw className="mr-2 h-4 w-4" />Atualizar</Button>
        <Button size="sm" onClick={() => sync.mutate()} disabled={sync.isPending || !validRange}>{sync.isPending ? "Sincronizando..." : "Sincronizar APIs"}</Button>
      </div>
    </div>
    {query.isLoading && <div className="flex min-h-[250px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
    {query.isError && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error).message}</CardContent></Card>}
    {sync.isError && <p role="alert" className="text-sm text-amber-800">{sync.error.message}</p>}
    {data?.needsSync && <p className="rounded-lg bg-blue-50 p-4 text-sm text-blue-900">Não há uma consulta salva para este período. Use Sincronizar APIs para importar os dados para o banco de desenvolvimento.</p>}
    {custom && !validRange && <p className="text-sm text-red-600">Selecione um intervalo de datas válido.</p>}
    {data && <div className="space-y-5">
      {data.errors.length > 0 && <Card className="border-amber-200 bg-amber-50"><CardContent className="space-y-1 p-4 text-sm text-amber-800">{data.errors.map((warning, index) => <p key={index}>{warning}</p>)}</CardContent></Card>}
      {(view === "overview" || view === "ads") && <>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          <Kpi title="Investimento no período" value={mixedCurrency ? "Moedas diferentes" : money(totalSpend, currencyCode)} hint="Todas as contas acessíveis" />
          <Kpi title="Leads no período" value={int(totalResults)} hint="Ações de lead reportadas pela Meta" />
          <Kpi title="Custo por lead" value={totalResults && !mixedCurrency ? money(totalSpend / totalResults, currencyCode) : "—"} hint="Investimento total ÷ leads" />
          <Kpi title="Campanhas ativas" value={int((data.campaigns || []).filter((x) => x.status === "ACTIVE").length)} />
          <Kpi title="Anúncios ativos" value={int((data.ads || []).filter((x) => x.status === "ACTIVE").length)} />
          <Kpi title="Posts publicados" value={int(posts.length)} hint="Instagram no período" />
        </div>
        <Card className="border-slate-200 shadow-sm"><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div><CardTitle className="text-base">Campanhas e desempenho</CardTitle><p className="mt-1 text-xs text-slate-500">Clique na campanha para abrir conjuntos e depois anúncios. Valores do período selecionado.</p></div>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} /> Somente ativos</label>
        </CardHeader><CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm"><thead><tr className="border-b bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-3 pl-3">Campanha / conjunto / anúncio</th><th className="px-3 text-right">Investimento</th><th className="px-3 text-right">Resultados</th><th className="px-3 text-right">Custo por resultado</th><th className="px-3 text-right">Orçamento diário</th></tr></thead><tbody>
            {campaigns.map((campaign) => {
              const sets = adsets.filter((s) => s.campaignId === campaign.id);
              return <Fragment key={campaign.id}>{cells(campaign, 0, sets.length)}{expanded[campaign.id] && sets.map((set) => {
                const nestedAds = ads.filter((ad) => ad.adsetId === set.id);
                return <Fragment key={set.id}>{cells(set, 1, nestedAds.length)}{expanded[set.id] && nestedAds.map((ad) => cells(ad, 2))}</Fragment>;
              })}</Fragment>;
            })}
          </tbody></table>{campaigns.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Nenhuma campanha corresponde ao filtro. Desative "Somente ativos" para consultar as demais.</p>}
        </CardContent></Card>
      </>}
      {(view === "overview" || view === "instagram") && <Card className="border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Instagram · {posts.length} publicações</CardTitle><p className="text-xs text-slate-500">Perfis encontrados: {data.diagnostics.instagramUsernames.join(", ") || "nenhum"}.</p></CardHeader><CardContent className="overflow-x-auto">
        {data.diagnostics.instagramHint && <p className="mb-3 text-sm text-amber-700">{data.diagnostics.instagramHint}</p>}
        <table className="w-full text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="py-2 pr-4">Publicação</th><th className="pr-4">Formato</th><th className="pr-4">Data</th><th className="text-right">Curtidas / comentários</th></tr></thead><tbody>
          {posts.map((post) => <tr className="border-b border-slate-100" key={post.id}><td className="max-w-[320px] truncate py-3 pr-4"><a className="text-blue-700 hover:underline" target="_blank" rel="noopener noreferrer" href={post.permalink}>@{post.username}: {post.caption || "Ver publicação"}</a></td><td className="pr-4">{post.type}</td><td className="pr-4">{new Date(post.date).toLocaleDateString("pt-BR")}</td><td className="text-right">{post.likes} / {post.comments}</td></tr>)}
        </tbody></table>{posts.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Nenhuma publicação encontrada no período.</p>}
      </CardContent></Card>}
    </div>}
    {(view === "overview" || view === "ads") && <MarketingAccountFunds />}
  </div>;
}
