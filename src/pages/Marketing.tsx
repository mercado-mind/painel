import { useRef, useState, Fragment } from "react";
import { useWarningToasts } from "@/hooks/useWarningToasts";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { PeriodPicker, RefreshButton, UpdatedAgo, rangeParams, today, type RangeState } from "@/components/marketing/MarketingToolbar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import MarketingSummary from "@/components/marketing/MarketingSummary";
import MarketingAccountFunds from "@/components/marketing/MarketingAccountFunds";

type Metric = { id: string; name: string; accountId: string; account: string; currency: string; status: string; spend: number; results: number; resultType: string | null; costPerResult: number | null; impressions: number; clicks: number; budget?: number | null; campaignId?: string; adsetId?: string };
type IgAccount = { profileId: string; username: string; followers: number | null; profileViews: number | null; profileViewsMetric?: string; followsSource?: string | null; views: number | null; reach: number | null; gained: number | null; lost: number | null; net: number | null; unavailable: Record<string, string> };
type Post = { id: string; caption: string; type: string; format?: string; date: string; permalink: string; likes: number; comments: number };
type Overview = { updatedAt?: string | null; refreshAvailableIn?: number; accounts: Metric[]; campaigns: Metric[]; adsets: Metric[]; ads: Metric[]; instagram: Array<{ id: string; username: string; posts: Post[] }>; instagramAccount?: IgAccount[]; errors: string[]; diagnostics: { adAccountsFound: number; instagramProfilesFound: number; instagramUsernames: string[]; instagramHint: string | null } };
const money = (v: number, cur = "BRL") => new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v);
const int = (v: number) => new Intl.NumberFormat("pt-BR").format(v);
const dateString = (date: Date) => date.toISOString().slice(0, 10);
const kind = (type: string | null) => type?.includes("lead") ? "Leads" : type?.includes("messaging") ? "Conversas" : type === "link_click" ? "Cliques no link" : type === "purchase" ? "Compras" : "Resultados";
const FORMATS: Array<[string, string]> = [["story", "Stories"], ["reels", "Reels"], ["foto", "Foto estática"], ["carrossel", "Carrossel"]];
const FORMAT_NAME: Record<string, string> = Object.fromEntries(FORMATS);
const NA = "não disponível pela API";
const LABELS: Record<string, string> = { overview: "Visão geral", ads: "Meta Ads", instagram: "Instagram" };
function Kpi({ title, value, hint, help }: { title: string; value: string; hint?: string; help?: string }) {
  return <Card className="border-slate-200 shadow-sm"><CardContent className="p-4"><div className="flex items-start justify-between gap-1"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p><HelpButton title={title} help={help ? HELP[help] : undefined} className="-mr-2 -mt-1" /></div><p className="mt-1 text-xl font-bold text-slate-900">{value}</p>{hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}</CardContent></Card>;
}
/** Marketing (orgânico): só a Visão geral aqui; Meta Ads e Leads foram para Comercial › Tráfego pago (24/11). */
export default function Marketing() {
  return <MarketingSummary />;
}

/** Campanhas da Meta (antiga aba Marketing › Meta Ads), usada em Comercial › Tráfego pago › Campanhas. */
export function MetaAdsView() {
  return <MarketingOverview forceView="ads" embedded />;
}
/** Números da conta do Instagram (ganhos, perdas, views, toques), usados em Central › Métricas. */
export function InstagramContaView({ range }: { range?: RangeState } = {}) {
  return <MarketingOverview forceView="instagram" embedded range={range} />;
}

function MarketingOverview({ forceView, embedded, range }: { forceView?: "ads" | "instagram"; embedded?: boolean; range?: RangeState }) {
  const params = useParams();
  const view = forceView || params.view || "ads";
  const [rangeLocal, setRangeState] = useState<RangeState>(() => ({ preset: "30", since: dateString(new Date(Date.now() - 29 * 86400000)), until: today() }));
  const rangeState = range || rangeLocal; // quando a página manda o período, o seletor daqui some
  const [activeOnly, setActiveOnly] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const validRange = rangeState.preset !== "custom" || (Boolean(rangeState.since && rangeState.until) && rangeState.since <= rangeState.until);
  const query = useQuery<Overview>({
    queryKey: ["marketing", "overview", view, rangeParams(rangeState)],
    queryFn: () => apiRequest(`/api/marketing/overview?${new URLSearchParams({ ...rangeParams(rangeState), view })}`, { noCache: true }) as Promise<Overview>,
    enabled: validRange,
    staleTime: 300_000, refetchInterval: 60_000, placeholderData: (prev) => prev,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // Mantém os números na tela enquanto busca dados novos (nada some durante a atualização).
  const lastIg = useRef<IgAccount[]>([]);
  const raw = query.data;
  if (raw?.instagramAccount?.length) lastIg.current = raw.instagramAccount;
  const data = raw && !raw.instagramAccount?.length && lastIg.current.length ? { ...raw, instagramAccount: lastIg.current } : raw;
  useWarningToasts(raw?.errors);
  useWarningToasts(query.isError && raw ? [(query.error as Error)?.message || "Não foi possível atualizar agora; mostrando o que já está salvo."] : []);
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
  return <div className={embedded ? "space-y-5" : "space-y-5 p-4 md:p-6"}>
    <div className="flex flex-wrap items-center justify-between gap-3">{embedded ? <span /> : <h1 className="text-lg font-bold text-slate-900">Marketing · {LABELS[view] || "Visão geral"}</h1>}
      <div className="flex flex-wrap items-center gap-2">
        {!range && <PeriodPicker value={rangeState} onChange={setRangeState} />}
        <UpdatedAgo at={query.data?.updatedAt} />
        <RefreshButton tab={view} range={rangeState} availableIn={query.data?.refreshAvailableIn} />
      </div>
    </div>
    {view === "ads" && <MarketingAccountFunds />}
    {query.isLoading && <div className="flex min-h-[250px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
    {query.isError && !data && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error).message}</CardContent></Card>}
    {!validRange && <p className="text-sm text-red-600">Selecione um intervalo de datas válido.</p>}
    {data && <div className="space-y-5">
      {view === "ads" && <>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          <Kpi help="mkt.spend" title="Investimento no período" value={mixedCurrency ? "Moedas diferentes" : money(totalSpend, currencyCode)} hint="Todas as contas acessíveis" />
          <Kpi help="mkt.metaLeads" title="Leads no período" value={int(totalResults)} hint="Ações de lead reportadas pela Meta" />
          <Kpi help="mkt.cpl" title="Custo por lead" value={totalResults && !mixedCurrency ? money(totalSpend / totalResults, currencyCode) : "—"} hint="Investimento total ÷ leads" />
          <Kpi help="mkt.campaigns" title="Campanhas ativas" value={int((data.campaigns || []).filter((x) => x.status === "ACTIVE").length)} />
          <Kpi help="mkt.campaigns" title="Anúncios ativos" value={int((data.ads || []).filter((x) => x.status === "ACTIVE").length)} />
        </div>
        <Card className="border-slate-200 shadow-sm"><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div><CardTitle className="flex items-center gap-1 text-base">Campanhas e desempenho<HelpButton title="Campanhas e desempenho" help={HELP["mkt.campaigns"]} /></CardTitle><p className="mt-1 text-xs text-slate-500">Clique na campanha para abrir conjuntos e depois anúncios. Valores do período selecionado.</p></div>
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
      {view === "instagram" && <div className="space-y-3">
        {!embedded && <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
          {FORMATS.map(([k, name]) => <Kpi key={k} help="mkt.ig.format" title={name} value={int(posts.filter((p) => (p.format || "foto") === k).length)} hint={k === "story" ? "Gravados enquanto estão no ar (24h)" : "Publicados no período"} />)}
        </div>}
        {(data.instagramAccount || []).map((acc) => <div key={acc.profileId} className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
          <Kpi help="mkt.ig.account" title="Seguidores hoje" value={acc.followers === null ? "—" : int(acc.followers)} hint={acc.followers === null ? acc.unavailable.followers || NA : `@${acc.username}`} />
          <Kpi help="mkt.ig.account" title="Ganhamos" value={acc.gained === null ? "—" : `+${int(acc.gained)}`} hint={acc.gained === null ? acc.unavailable.follows || NA : "Novos seguidores no período"} />
          <Kpi help="mkt.ig.account" title="Perdemos" value={acc.lost === null ? "—" : `−${int(acc.lost)}`} hint={acc.lost === null ? acc.unavailable.follows || NA : "Deixaram de seguir no período"} />
          <Kpi help="mkt.followers" title="Saldo de seguidores" value={acc.net === null ? "—" : `${acc.net >= 0 ? "+" : "−"}${int(Math.abs(acc.net))}`} hint={acc.net === null ? acc.unavailable.follows || NA : acc.followsSource === "historico" ? "Pelo histórico diário do painel" : "Ganhos − perdas"} />
          <Kpi help="mkt.ig.account" title={acc.profileViewsMetric === "profile_links_taps" ? "Toques nos links do perfil" : "Visualizações do perfil"} value={acc.profileViews === null ? "—" : int(acc.profileViews)} hint={acc.profileViews === null ? acc.unavailable.profileViews || NA : acc.profileViewsMetric === "profile_links_taps" ? "A Meta não entrega mais visitas ao perfil; mostramos toques nos links" : "Visitas ao perfil no período"} />
          <Kpi help="mkt.ig.account" title="Visualizações totais" value={acc.views === null ? "—" : int(acc.views)} hint={acc.views === null ? acc.unavailable.views || NA : "Views de todo o conteúdo"} />
        </div>)}
      </div>}
      {view === "instagram" && !embedded && <Card className="border-slate-200 shadow-sm"><CardHeader><CardTitle className="flex items-center gap-1 text-base">Instagram · {posts.length} publicações<HelpButton title="Publicações do Instagram" help={HELP["mkt.posts"]} /></CardTitle><p className="text-xs text-slate-500">Perfis encontrados: {data.diagnostics.instagramUsernames.join(", ") || "nenhum"}.</p></CardHeader><CardContent className="overflow-x-auto">
        {data.diagnostics.instagramHint && <p className="mb-3 text-sm text-amber-700">{data.diagnostics.instagramHint}</p>}
        <table className="w-full text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="py-2 pr-4">Publicação</th><th className="pr-4">Formato</th><th className="pr-4">Data</th><th className="text-right">Curtidas / comentários</th></tr></thead><tbody>
          {posts.map((post) => <tr className="border-b border-slate-100" key={post.id}><td className="max-w-[320px] truncate py-3 pr-4"><a className="text-blue-700 hover:underline" target="_blank" rel="noopener noreferrer" href={post.permalink}>@{post.username}: {post.caption || "Ver publicação"}</a></td><td className="pr-4">{FORMAT_NAME[post.format || ""] || post.type}</td><td className="pr-4">{new Date(post.date).toLocaleDateString("pt-BR")}</td><td className="text-right">{post.likes} / {post.comments}</td></tr>)}
        </tbody></table>{posts.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Nenhuma publicação encontrada no período.</p>}
      </CardContent></Card>}
    </div>}
  </div>;
}
