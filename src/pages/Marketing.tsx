import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw } from "lucide-react";
import { apiGet } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Account = { id: string; name: string; currency: string; spend: number; leads: number };
type Ad = { id: string; name: string; campaign: string; account: string; status: string };
type Post = { id: string; caption: string; type: string; date: string; permalink: string; likes: number; comments: number };
type Overview = { accounts: Account[]; ads: Ad[]; instagram: Array<{ id: string; username: string; posts: Post[] }>; errors: string[]; complete: boolean };
const currency = (value: number, code = "BRL") => new Intl.NumberFormat("pt-BR", { style: "currency", currency: code }).format(value);
function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <Card className="min-w-0 border-slate-200 shadow-sm"><CardContent className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-xl font-bold text-slate-900">{value}</p>{hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}</CardContent></Card>;
}
const VIEWS: Record<string, string> = { overview: "Visão geral", ads: "Meta Ads", instagram: "Instagram" };

export default function Marketing() {
  const { view = "overview" } = useParams();
  const [days, setDays] = useState(30);
  const query = useQuery<Overview>({
    queryKey: ["marketing", "overview", days],
    queryFn: () => apiGet("/api/marketing/overview", { days }) as Promise<Overview>,
    staleTime: 60_000,
  });
  const data = query.data;
  const accounts = data?.accounts || [];
  const ads = data?.ads || [];
  const posts = (data?.instagram || []).flatMap((ig) => ig.posts.map((p) => ({ ...p, username: ig.username })));
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const sameCurrency = currencies.length <= 1;
  const totalSpend = accounts.reduce((sum, a) => sum + a.spend, 0);
  const totalLeads = accounts.reduce((sum, a) => sum + a.leads, 0);

  return <div className="space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-lg font-bold text-slate-900">Marketing · {VIEWS[view] || "Visão geral"}</h1>
      <div className="flex items-center gap-2">
        <select aria-label="Período" className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 30, 90].map((n) => <option key={n} value={n}>Últimos {n} dias</option>)}
        </select>
        <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}><RefreshCw className="mr-2 h-4 w-4" />Atualizar</Button>
      </div>
    </div>
    {query.isLoading && <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>}
    {query.isError && <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error).message}</CardContent></Card>}
    {data && <div className="space-y-5">
      {data.errors.length > 0 && <Card className="border-amber-200 bg-amber-50"><CardContent className="space-y-1 p-4 text-sm text-amber-800">{data.errors.map((error, index) => <p key={index}>{error}</p>)}</CardContent></Card>}
      {(view === "overview" || view === "ads") && <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        <Kpi label="Investimento" value={sameCurrency ? currency(totalSpend, currencies[0] || "BRL") : "Múltiplas moedas"} hint="Meta Ads no período" />
        <Kpi label="Leads" value={String(totalLeads)} hint="Ações de lead identificadas" />
        <Kpi label="Custo por lead" value={totalLeads > 0 && sameCurrency ? currency(totalSpend / totalLeads, currencies[0] || "BRL") : "—"} hint="Investimento ÷ leads" />
        <Kpi label="Anúncios ativos" value={String(ads.filter((ad) => ad.status === "ACTIVE").length)} hint="Status efetivo ACTIVE" />
        <Kpi label="Posts publicados" value={String(posts.length)} hint="Instagram no período" />
      </div>}
      {(view === "overview" || view === "ads") && <Card className="border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Anúncios e campanhas</CardTitle></CardHeader><CardContent className="overflow-x-auto">
        <table className="w-full text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="py-2 pr-4">Anúncio</th><th className="pr-4">Campanha</th><th className="pr-4">Conta</th><th>Status</th></tr></thead><tbody>
          {ads.map((ad) => <tr className="border-b border-slate-100" key={ad.id}><td className="py-3 pr-4 font-medium">{ad.name}</td><td className="pr-4">{ad.campaign}</td><td className="pr-4">{ad.account}</td><td>{ad.status === "ACTIVE" ? "Ativo" : ad.status}</td></tr>)}
        </tbody></table>{ads.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Nenhum anúncio disponível.</p>}
      </CardContent></Card>}
      {(view === "overview" || view === "instagram") && <Card className="border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Instagram · {posts.length} publicações</CardTitle></CardHeader><CardContent className="overflow-x-auto">
        <table className="w-full text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="py-2 pr-4">Publicação</th><th className="pr-4">Formato</th><th className="pr-4">Data</th><th className="text-right">Curtidas / comentários</th></tr></thead><tbody>
          {posts.map((post) => <tr className="border-b border-slate-100" key={post.id}><td className="max-w-[320px] truncate py-3 pr-4"><a className="text-blue-700 hover:underline" target="_blank" rel="noopener noreferrer" href={post.permalink}>@{post.username}: {post.caption || "Ver publicação"}</a></td><td className="pr-4">{post.type}</td><td className="pr-4">{new Date(post.date).toLocaleDateString("pt-BR")}</td><td className="text-right">{post.likes} / {post.comments}</td></tr>)}
        </tbody></table>{posts.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Nenhuma publicação disponível.</p>}
      </CardContent></Card>}
      {!data.complete && <p className="text-xs text-amber-700">Alguns dados podem estar incompletos; confira os avisos acima.</p>}
    </div>}
  </div>;
}
