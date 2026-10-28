import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Loader2, RefreshCw, Users, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Metric = {
  id: string; name: string; accountId: string; currency: string; status: string;
  spend: number; results: number; resultType: string | null; crmLeads: number; crmCpl: number | null;
  campaignId?: string; adsetId?: string;
};
type Report = {
  since: string; until: string; complete: boolean; crmComplete: boolean; metaComplete: boolean;
  warnings: string[]; fetchedAt: string; scanned: number; totalReported: number | null;
  summary: { totalLeads: number; withUtms: number; campaigns: number; adsets: number; ads: number; spend: number | null; currency: string | null; crmCpl: number | null };
  campaigns: Metric[]; adsets: Metric[]; ads: Metric[];
};
type Lead = {
  id: string; name: string; createdAt: string; source: string | null; tags: string[];
  commercial: Array<{ label: string; value: string }>;
};
type LeadPage = { leads: Lead[]; page: number; total: number; hasMore: boolean; complete: boolean; warnings: string[]; fetchedAt: string };
const money = (value: number | null, currency = "BRL") => value === null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);
const int = (value: number) => new Intl.NumberFormat("pt-BR").format(value);
const day = (value: Date) => value.toISOString().slice(0, 10);
const statusName = (status: string) => ({ ACTIVE: "Ativo", PAUSED: "Pausado", ARCHIVED: "Arquivado", DELETED: "Excluído", HISTORICAL: "Histórico" }[status] || status);
const resultName = (type: string | null) => type?.includes("lead") ? "Leads Meta" : type?.includes("messaging") ? "Conversas Meta" : type === "link_click" ? "Cliques Meta" : type === "purchase" ? "Compras Meta" : "Resultados Meta";

function Stat({ title, value, hint }: { title: string; value: string; hint: string }) {
  return <Card className="border-slate-200 shadow-sm"><CardContent className="p-4">
    <p className="text-sm text-slate-600">{title}</p><p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</p>
    <p className="mt-1 text-sm text-slate-500">{hint}</p>
  </CardContent></Card>;
}

function LeadDetails({ ad, range, onClose }: { ad: Metric; range: Record<string, string>; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const query = useQuery<LeadPage>({
    queryKey: ["marketing", "lead-details", ad.id, range, page],
    queryFn: () => apiRequest(`/api/marketing/leads?${new URLSearchParams({ ...range, adId: ad.id, page: String(page) })}`, { noCache: true }),
    gcTime: 0, staleTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader><DialogTitle>Leads do anúncio</DialogTitle><DialogDescription className="break-words">{ad.name} · UTM de conteúdo igual ao ID {ad.id}.</DialogDescription></DialogHeader>
      {query.isPending && <p role="status" className="flex items-center gap-2 py-6"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Carregando leads...</p>}
      {query.isError && <div role="alert" className="space-y-3 rounded-lg bg-amber-50 p-4 text-amber-900"><p>{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}>Tentar novamente</Button></div>}
      {query.data && <>
        {!query.data.complete && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Lista parcial. {query.data.warnings.join(" ")}</p>}
        <p className="text-sm text-slate-600">{int(query.data.total)} leads encontrados{query.data.complete ? "" : " até agora"}. Dados de entrada exibidos em UTC.</p>
        {!query.data.leads.length && <p className="py-6 text-center text-slate-500">Nenhum lead encontrado para este anúncio no período.</p>}
        <div className="space-y-3">{query.data.leads.map((lead) => <article key={lead.id} className="rounded-lg border border-slate-200 p-4">
          <h3 className="break-words font-semibold text-slate-900">{lead.name}</h3>
          <p className="mt-1 text-sm text-slate-600">{new Date(lead.createdAt).toLocaleString("pt-BR", { timeZone: "UTC" })} · {lead.source || "Origem não informada"}</p>
          {!!lead.tags.length && <ul aria-label="Tags comerciais" className="mt-3 flex flex-wrap gap-2">{lead.tags.map((tag, index) => <li key={`${tag}-${index}`} className="rounded bg-blue-50 px-2 py-1 text-sm text-blue-800">{tag}</li>)}</ul>}
          {!!lead.commercial.length && <dl className="mt-4 grid gap-3 sm:grid-cols-2">{lead.commercial.map((field, index) => <div key={`${field.label}-${index}`} className="min-w-0"><dt className="text-sm text-slate-500">{field.label}</dt><dd className="break-words text-sm font-medium text-slate-900">{field.value}</dd></div>)}</dl>}
        </article>)}</div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-slate-500">Página {page + 1}</p><div className="flex gap-2">
            <Button className="min-h-11" variant="outline" disabled={page === 0 || query.isFetching} onClick={() => setPage((value) => value - 1)}>Anterior</Button>
            <Button className="min-h-11" variant="outline" disabled={!query.data.hasMore || query.isFetching} onClick={() => setPage((value) => value + 1)}>Próxima</Button>
          </div>
        </div>
      </>}
    </DialogContent>
  </Dialog>;
}

export default function MarketingLeads() {
  const [period, setPeriod] = useState("30");
  const [since, setSince] = useState(() => day(new Date(Date.now() - 29 * 86400000)));
  const [until, setUntil] = useState(() => day(new Date()));
  const [activeOnly, setActiveOnly] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedAd, setSelectedAd] = useState<Metric | null>(null);
  const range = period === "custom" ? { since, until } : { days: period };
  const validRange = period !== "custom" || Boolean(since && until && since <= until && until <= day(new Date()));
  const query = useQuery<Report>({
    queryKey: ["marketing", "leads", range],
    queryFn: () => apiRequest(`/api/marketing/leads?${new URLSearchParams(range)}`, { noCache: true }),
    enabled: validRange, staleTime: 60000, gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const data = query.data;
  const filter = (rows: Metric[]) => activeOnly ? rows.filter((row) => row.status === "ACTIVE") : rows;
  const campaigns = filter(data?.campaigns || []);
  const toggle = (id: string) => setExpanded((state) => ({ ...state, [id]: !state[id] }));
  const row = (item: Metric, depth: number, children: number) => <tr className="border-b border-slate-100 hover:bg-slate-50">
    <th scope="row" className="max-w-sm py-2 pr-4 text-left font-normal" style={{ paddingLeft: `${depth + 0.75}rem` }}>
      <div className="flex items-center gap-1">
        {children > 0 ? <button type="button" className="flex min-h-11 min-w-11 items-center justify-center rounded hover:bg-slate-100" onClick={() => toggle(item.id)} aria-label={`${expanded[item.id] ? "Recolher" : "Expandir"} ${item.name}`} aria-expanded={Boolean(expanded[item.id])}>
          {expanded[item.id] ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button> : <span className="w-11 shrink-0" />}
        <div className="min-w-0"><span className="block break-words font-medium text-slate-900">{item.name}</span>
          <span className="text-xs text-slate-500">{["Campanha", "Conjunto", "Anúncio"][depth]} · {statusName(item.status)}</span>
        </div>
      </div>
    </th>
    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{money(item.spend, item.currency)}</td>
    <td className="px-3 py-3 text-right tabular-nums">{int(item.results)}<span className="block whitespace-nowrap text-xs text-slate-500">{resultName(item.resultType)}</span></td>
    <td className="bg-blue-50/40 px-3 py-3 text-right font-semibold tabular-nums text-blue-900">{int(item.crmLeads)}</td>
    <td className="whitespace-nowrap bg-blue-50/40 px-3 py-3 text-right tabular-nums text-blue-900">{money(item.crmCpl, item.currency)}</td>
    <td className="px-3 py-2 text-right">{depth === 2 && <Button className="min-h-11 whitespace-nowrap" variant="outline" disabled={item.crmLeads === 0} onClick={() => setSelectedAd(item)} aria-label={`Ver leads de ${item.name}`}><Users aria-hidden="true" className="mr-2 h-4 w-4" />Ver leads</Button>}</td>
  </tr>;
  return <div className="min-w-0 space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-lg font-bold text-slate-900">Marketing · Leads</h1><p className="mt-1 max-w-2xl text-sm text-slate-600">Do investimento ao contato: leads recebidos no Datacrazy, atribuídos pelos IDs das UTMs.</p></div>
      <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
        <label className="flex flex-col gap-1 text-sm text-slate-600">Período<select aria-label="Período" className="min-h-11 rounded-md border border-slate-200 bg-white px-3" value={period} onChange={(event) => { setPeriod(event.target.value); setSelectedAd(null); }}>
          <option value="7">Últimos 7 dias</option><option value="15">Últimos 15 dias</option><option value="30">Últimos 30 dias</option><option value="custom">Personalizado</option>
        </select></label>
        {period === "custom" && <>
          <label className="flex flex-col gap-1 text-sm text-slate-600">De<input type="date" className="min-h-11 min-w-0 rounded-md border border-slate-200 bg-white px-2" value={since} max={until} onChange={(event) => { setSince(event.target.value); setSelectedAd(null); }} /></label>
          <label className="flex flex-col gap-1 text-sm text-slate-600">Até<input type="date" className="min-h-11 min-w-0 rounded-md border border-slate-200 bg-white px-2" value={until} min={since} max={day(new Date())} onChange={(event) => { setUntil(event.target.value); setSelectedAd(null); }} /></label>
        </>}
        <Button className="min-h-11" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching || !validRange}><RefreshCw aria-hidden="true" className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />Atualizar</Button>
      </div>
    </div>
    {!validRange && <p role="alert" className="text-sm text-red-700">Selecione um intervalo de datas válido.</p>}
    {query.isPending && validRange && <div role="status" className="flex min-h-60 items-center justify-center gap-3 text-slate-600"><Loader2 aria-hidden="true" className="h-6 w-6 animate-spin text-blue-600" />Consultando Meta Ads e CRM...</div>}
    {query.isError && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{query.error.message}</div>}
    {data && <>
      {!data.complete && <div role="alert" className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" /><div><p className="font-semibold">Consulta incompleta · CPL indisponível</p><p className="mt-1">Os números abaixo são parciais. {data.warnings.join(" ")}</p></div></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Stat title="Leads com UTMs" value={int(data.summary.withUtms)} hint={`${int(data.summary.totalLeads)} leads no CRM no período`} />
        <Stat title="Atribuídos a campanhas" value={int(data.summary.campaigns)} hint="UTM de campanha com ID exato na Meta" />
        <Stat title="Atribuídos a conjuntos" value={int(data.summary.adsets)} hint="UTM de termo com ID exato na Meta" />
        <Stat title="Atribuídos a anúncios" value={int(data.summary.ads)} hint="UTM de conteúdo com ID exato na Meta" />
        <Stat title="Investimento Meta Ads" value={data.summary.currency ? money(data.summary.spend, data.summary.currency) : "—"} hint={data.summary.currency ? "Todas as campanhas no período" : "Moeda única não confirmada"} />
        <Stat title="CPL CRM" value={money(data.summary.crmCpl, data.summary.currency || "BRL")} hint="Investimento total ÷ leads atribuídos a campanhas" />
      </div>
      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div><CardTitle className="text-base">Atribuição de leads por campanha</CardTitle><p className="mt-1 text-sm text-slate-500">Expanda campanhas e conjuntos para consultar os anúncios e seus leads.</p></div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="h-5 w-5 accent-blue-600" checked={activeOnly} onChange={(event) => setActiveOnly(event.target.checked)} />Somente ativos</label>
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="overflow-x-auto"><table className="w-full min-w-[52rem] text-sm">
            <thead><tr className="border-b bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600"><th scope="col" className="p-3">Campanha / conjunto / anúncio</th><th scope="col" className="p-3 text-right">Investimento Meta</th><th scope="col" className="p-3 text-right">Resultados Meta</th><th scope="col" className="bg-blue-50 p-3 text-right text-blue-900">Leads CRM</th><th scope="col" className="bg-blue-50 p-3 text-right text-blue-900">CPL CRM</th><th scope="col" className="p-3 text-right">Contatos</th></tr></thead>
            <tbody>{campaigns.map((campaign) => {
              const sets = filter(data.adsets.filter((set) => set.campaignId === campaign.id));
              return <Fragment key={campaign.id}>{row(campaign, 0, sets.length)}{expanded[campaign.id] && sets.map((set) => {
                const ads = filter(data.ads.filter((ad) => ad.adsetId === set.id));
                return <Fragment key={set.id}>{row(set, 1, ads.length)}{expanded[set.id] && ads.map((ad) => <Fragment key={ad.id}>{row(ad, 2, 0)}</Fragment>)}</Fragment>;
              })}</Fragment>;
            })}</tbody>
          </table></div>
          {!campaigns.length && <p className="py-8 text-center text-slate-500">{activeOnly ? "Nenhuma campanha ativa. Desative o filtro para consultar as demais." : "Nenhuma campanha disponível no período."}</p>}
          <div className="mt-4 space-y-1 border-t border-slate-100 pt-4 text-sm text-slate-500">
            <p>Leads sem correspondência permanecem sem atribuição. Os indicadores gerais incluem campanhas e anúncios pausados; o filtro de ativos altera apenas a tabela.</p>
            <p>CPL por linha = investimento daquele nível ÷ leads atribuídos ao mesmo nível. Sem leads ou com consulta incompleta: —.</p>
            <p>Período de criação dos leads em UTC. Atualizado em {new Date(data.fetchedAt).toLocaleString("pt-BR")}. Cache de até 1 minuto.</p>
          </div>
        </CardContent>
      </Card>
    </>}
    {selectedAd && <LeadDetails key={`${selectedAd.id}:${JSON.stringify(range)}`} ad={selectedAd} range={range} onClose={() => setSelectedAd(null)} />}
  </div>;
}
