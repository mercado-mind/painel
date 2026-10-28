import { useState, Fragment } from "react";
import { NavLink, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, RefreshCw, Loader2, Stethoscope } from "lucide-react";
import { apiGet } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import MarketingLeads from "@/components/marketing/MarketingLeads";

type CrmDiagnostic = { configured: boolean; connected: boolean; sampleSize?: number; totalReported?: number | null; fieldNames?: string[]; attributionPaths?: string[]; message?: string; error?: string; upstreamStatus?: number };
type Metric = { id: string; name: string; accountId: string; account: string; currency: string; status: string; spend: number; results: number; resultType: string | null; costPerResult: number | null; impressions: number; clicks: number; budget?: number | null; campaignId?: string; adsetId?: string };
type Post = { id: string; caption: string; type: string; date: string; permalink: string; likes: number; comments: number };
type Overview = { accounts: Metric[]; campaigns: Metric[]; adsets: Metric[]; ads: Metric[]; instagram: Array<{ id: string; username: string; posts: Post[] }>; errors: string[]; diagnostics: { adAccountsFound: number; instagramProfilesFound: number; instagramUsernames: string[]; instagramHint: string | null } };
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
  return <div className="min-w-0">
    <nav aria-label="Seções de Marketing" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4 pt-3 md:px-6">
      {[["overview", "Visão geral"], ["ads", "Meta Ads"], ["instagram", "Instagram"], ["leads", "Leads"]].map(([path, label]) =>
        <NavLink key={path} to={`/marketing/${path}`} className={({ isActive }) => `flex min-h-11 shrink-0 items-center border-b-2 px-4 text-sm font-medium ${isActive ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{label}</NavLink>)}
    </nav>
    {view === "leads" ? <MarketingLeads /> : <MarketingOverview />}
  </div>;
}
function MarketingOverview() {
  const { view = "overview" } = useParams();
  const [period, setPeriod] = useState("30");
  const [since, setSince] = useState(dateString(new Date(Date.now() - 29 * 86400000)));
  const [until, setUntil] = useState(dateString(new Date()));
  const [activeOnly, setActiveOnly] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [crmDialogOpen, setCrmDialogOpen] = useState(false);
  const [crmDiagnostics, setCrmDiagnostics] = useState<CrmDiagnostic | null>(null);
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmError, setCrmError] = useState<string | null>(null);
  const diagnoseCrm = async () => {
    setCrmDialogOpen(true);
    setCrmLoading(true);
    setCrmError(null);
    setCrmDiagnostics(null);
    try {
      const result = await apiGet("/api/marketing/crm-diagnostics") as CrmDiagnostic;
      setCrmDiagnostics(result);
    } catch (error) {
      setCrmError(error instanceof Error ? error.message : "Falha ao consultar Datacrazy.");
    } finally { setCrmLoading(false); }
  };
  const custom = period === "custom";
  const validRange = !custom || (Boolean(since && until) && since <= until);
  const query = useQuery<Overview>({
    queryKey: ["marketing", "overview", period, custom ? since : "", custom ? until : ""],
    queryFn: () => apiGet("/api/marketing/overview", custom ? { since, until } : { days: period }) as Promise<Overview>,
    enabled: validRange,
    staleTime: 60_000,
  });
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
    <Dialog open={crmDialogOpen} onOpenChange={setCrmDialogOpen}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>Diagnóstico · Datacrazy</DialogTitle><DialogDescription>Verificação de conexão e campos de atribuição. Nenhum dado pessoal é exibido.</DialogDescription></DialogHeader>
        {crmLoading && <div className="flex items-center gap-2 py-6 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />Consultando CRM...</div>}
        {crmError && <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{crmError}</p>}
        {crmDiagnostics && <div className="space-y-4 text-sm">
          <p className={crmDiagnostics.connected ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{crmDiagnostics.connected ? "Conexão confirmada" : "Conexão não confirmada"}</p>
          {crmDiagnostics.error && <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-800">{crmDiagnostics.error}</p>}
          {crmDiagnostics.connected && <>
            <p className="text-slate-600">Registros examinados: <strong>{crmDiagnostics.sampleSize ?? 0}</strong>{crmDiagnostics.totalReported != null ? ` · Total informado pela API: ${crmDiagnostics.totalReported}` : ""}</p>
            <section><h3 className="font-semibold text-slate-800">Campos de atribuição encontrados</h3><div className="mt-2 flex flex-wrap gap-2">{crmDiagnostics.attributionPaths?.length ? crmDiagnostics.attributionPaths.map((path) => <code key={path} className="rounded bg-slate-100 px-2 py-1 text-xs">{path}</code>) : <p className="text-slate-500">Nenhum campo de atribuição detectado nesta amostra.</p>}</div></section>
            <section><h3 className="font-semibold text-slate-800">Nomes dos campos disponíveis</h3><div className="mt-2 max-h-48 overflow-y-auto rounded-md border border-slate-200 p-3"><p className="break-words text-xs text-slate-600">{crmDiagnostics.fieldNames?.join(" · ") || "Nenhum campo retornado."}</p></div></section>
          </>}
          <Button variant="outline" size="sm" onClick={diagnoseCrm} disabled={crmLoading}><RefreshCw className="mr-2 h-4 w-4" />Testar novamente</Button>
        </div>}
      </DialogContent>
    </Dialog>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-lg font-bold text-slate-900">Marketing · {LABELS[view] || "Visão geral"}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <select className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm" aria-label="Período" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="30">Últimos 30 dias</option><option value="15">Últimos 15 dias</option><option value="7">Últimos 7 dias</option><option value="custom">Personalizado</option>
        </select>
        {custom && <><input type="date" aria-label="Data inicial" className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" value={since} max={until} onChange={(e) => setSince(e.target.value)} />
          <input type="date" aria-label="Data final" className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" value={until} min={since} max={dateString(new Date())} onChange={(e) => setUntil(e.target.value)} /></>}
        <Button variant="outline" size="sm" onClick={diagnoseCrm}><Stethoscope className="mr-2 h-4 w-4" />Diagnosticar CRM</Button>
        <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching || !validRange}><RefreshCw className="mr-2 h-4 w-4" />Atualizar</Button>
      </div>
    </div>
    {query.isLoading && <div className="flex min-h-[250px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
    {query.isError && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error).message}</CardContent></Card>}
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
  </div>;
}
