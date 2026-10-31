import { useMemo, useState } from "react";
import { NavLink, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiRequest } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type State = "revisao" | "standby" | "aprovado" | "programado" | "postado" | "fechado";
type CardMkt = { id: string; name: string; title: string; status: string; state: State; due: number | null; day: string | null; hour: string | null; formato: "reel" | "story" | "carrossel" | "estatico"; url: string; thumb: string | null; corrigido: boolean };
type Ig = { feed: number; reels: number; stories: number; limite: { usado: number; total: number } | null; erro: string | null };
type Alerta = { nivel: "critico" | "atencao"; texto: string; detalhe: string; cardId?: string; url?: string };
type Hoje = { dia: string; metas: { feed: number; reels: number; stories: number }; cards: CardMkt[]; instagram: Ig; alertas: Alerta[] };

const TABS = [["hoje", "Hoje"], ["aprovar", "Aprovar"], ["calendario", "Calendário"], ["alertas", "Alertas"]] as const;
const STATE: Record<State, [string, string]> = {
  revisao: ["Aguarda você", "bg-amber-100 text-amber-800"], standby: ["Stand-by", "bg-slate-100 text-slate-600"],
  aprovado: ["Aprovado", "bg-blue-100 text-blue-800"], programado: ["Agendado", "bg-blue-100 text-blue-800"],
  postado: ["Publicado", "bg-emerald-100 text-emerald-800"], fechado: ["Fechado", "bg-slate-100 text-slate-600"],
};
const FORMATO = { reel: "Reel", story: "Story", carrossel: "Carrossel", estatico: "Estático" };
const WEEKDAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function Pill({ state }: { state: State }) {
  const [label, cls] = STATE[state];
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

function useAprovar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/api/central-marketing/aprovar/${id}`, { method: "POST" }),
    onSuccess: () => { toast.success("Aprovado no ClickUp"); qc.invalidateQueries({ queryKey: ["central-marketing"] }); },
    onError: (e: Error) => toast.error(e.message || "Não foi possível aprovar"),
  });
}

function AprovarBtn({ id }: { id: string }) {
  const m = useAprovar();
  return <Button size="sm" disabled={m.isPending} onClick={() => m.mutate(id)}>{m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aprovar"}</Button>;
}

function Row({ c }: { c: CardMkt }) {
  return <div className="grid grid-cols-[56px_1fr_auto] items-center gap-3 border-t border-slate-100 py-3 first:border-t-0">
    <span className="font-semibold text-slate-500">{c.hour || "—"}</span>
    <div className="min-w-0">
      <a href={c.url} target="_blank" rel="noreferrer" className="font-medium text-slate-900 hover:text-blue-700">{c.title}</a>
      <p className="text-xs text-slate-500">{FORMATO[c.formato]}{c.corrigido ? " · corrigido" : ""}</p>
    </div>
    <div className="flex items-center gap-2"><Pill state={c.state} />{c.state === "revisao" && <AprovarBtn id={c.id} />}</div>
  </div>;
}

function Meta({ label, feito, meta }: { label: string; feito: number; meta: number }) {
  const pct = Math.min(100, Math.round((feito / meta) * 100));
  return <div className="flex flex-col gap-1.5"><span className="text-xs opacity-80">{label}</span><b className="text-xl">{feito}/{meta}</b>
    <div className="h-2 overflow-hidden rounded-full bg-white/25"><i className="block h-full rounded-full bg-amber-300" style={{ width: `${pct}%` }} /></div></div>;
}

function Loading() { return <div className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>; }
function Erro({ e }: { e: unknown }) { return <p className="rounded-md bg-red-50 p-4 text-sm text-red-700">{(e as Error)?.message || "Não foi possível carregar."}</p>; }

function useHoje() {
  return useQuery<Hoje>({ queryKey: ["central-marketing", "hoje"], queryFn: () => apiRequest("/api/central-marketing/hoje", { noCache: true }) as Promise<Hoje>, refetchInterval: 60_000, retry: false });
}

function HojeView() {
  const q = useHoje();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const { cards, instagram: ig, metas, alertas } = q.data;
  const faltaFeed = Math.max(0, metas.feed - ig.feed), faltaReels = Math.max(0, metas.reels - ig.reels), faltaStories = Math.max(0, metas.stories - ig.stories);
  const resumo = faltaFeed + faltaReels + faltaStories === 0 ? "Metas do dia batidas." : `Faltam ${[faltaFeed && `${faltaFeed} feed`, faltaReels && `${faltaReels} reel${faltaReels > 1 ? "s" : ""}`, faltaStories && `${faltaStories} stories`].filter(Boolean).join(", ")} para fechar o dia.`;
  return <div className="flex flex-col gap-4">
    <div className="grid gap-5 rounded-xl bg-blue-700 p-5 text-white md:grid-cols-[1.4fr_repeat(3,1fr)] md:items-center">
      <p className="text-2xl font-extrabold leading-tight">{resumo}</p>
      <Meta label="Feed" feito={ig.feed} meta={metas.feed} /><Meta label="Reels" feito={ig.reels} meta={metas.reels} /><Meta label="Stories" feito={ig.stories} meta={metas.stories} />
    </div>
    {ig.erro && <p className="text-sm text-amber-700">Instagram: {ig.erro}</p>}
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Fila de hoje</CardTitle></CardHeader><CardContent>
        {cards.length ? cards.map((c) => <Row key={c.id} c={c} />) : <p className="text-sm text-slate-500">Nenhum card com data para hoje na lista Gestor fontana.</p>}
      </CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Alertas</CardTitle></CardHeader><CardContent className="flex flex-col gap-2">
        {alertas.length ? alertas.slice(0, 5).map((a, i) => <AlertaItem key={i} a={a} />) : <p className="text-sm text-slate-500">Nada pedindo ação agora.</p>}
        {ig.limite && <p className="pt-2 text-xs text-slate-500">Limite da Meta: {ig.limite.usado} de {ig.limite.total} publicações em 24h.</p>}
      </CardContent></Card>
    </div>
  </div>;
}

function AlertaItem({ a }: { a: Alerta }) {
  return <div className="grid grid-cols-[5px_1fr_auto] items-center gap-3 rounded-lg bg-slate-50 p-3">
    <i className={`self-stretch rounded ${a.nivel === "critico" ? "bg-red-600" : "bg-amber-500"}`} />
    <div><b className="block text-sm">{a.texto}</b><small className="text-slate-500">{a.detalhe}</small></div>
    {a.cardId && a.texto.includes("aguarda") ? <AprovarBtn id={a.cardId} /> : a.url ? <a href={a.url} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-blue-700"><ExternalLink className="h-4 w-4" /></a> : null}
  </div>;
}

function AprovarView() {
  const q = useQuery<{ cards: CardMkt[] }>({ queryKey: ["central-marketing", "aprovar"], queryFn: () => apiRequest("/api/central-marketing/aprovar", { noCache: true }) as Promise<{ cards: CardMkt[] }>, retry: false });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  if (!q.data.cards.length) return <p className="text-slate-500">Nada aguardando sua aprovação nos próximos 14 dias.</p>;
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{q.data.cards.map((c) => <Card key={c.id} className="overflow-hidden">
    {c.thumb ? <img src={c.thumb} alt="" className="aspect-[4/5] w-full object-cover" loading="lazy" /> : <div className="flex aspect-[4/5] items-end bg-blue-700 p-4 text-lg font-extrabold text-white">{c.title}</div>}
    <CardContent className="flex flex-col gap-2 p-4">
      <p className="text-xs text-slate-500">{c.day?.split("-").reverse().slice(0, 2).join("/")} · {c.hour || "sem horário"} · {FORMATO[c.formato]}</p>
      <b>{c.title}</b>
      <div className="flex gap-2 pt-1"><AprovarBtn id={c.id} /><Button size="sm" variant="outline" asChild><a href={c.url} target="_blank" rel="noreferrer">Corrigir no ClickUp</a></Button></div>
    </CardContent></Card>)}</div>;
}

function CalendarioView() {
  const [offset, setOffset] = useState(0);
  const de = useMemo(() => { const d = new Date(Date.now() - 3 * 3600_000); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + offset * 7); return d.toISOString().slice(0, 10); }, [offset]);
  const q = useQuery<{ cards: CardMkt[] }>({ queryKey: ["central-marketing", "semana", de], queryFn: () => apiRequest(`/api/central-marketing/semana?de=${de}&dias=7`, { noCache: true }) as Promise<{ cards: CardMkt[] }>, retry: false });
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(de) + i * 86400000).toISOString().slice(0, 10));
  return <div className="flex flex-col gap-3">
    <div className="flex items-center gap-2"><Button size="sm" variant="outline" onClick={() => setOffset(offset - 1)}>Semana anterior</Button><Button size="sm" variant="outline" onClick={() => setOffset(0)}>Esta semana</Button><Button size="sm" variant="outline" onClick={() => setOffset(offset + 1)}>Próxima semana</Button></div>
    {q.isLoading ? <Loading /> : q.isError ? <Erro e={q.error} /> :
      <div className="overflow-x-auto"><div className="grid min-w-[980px] grid-cols-7 gap-2">{days.map((d) => {
        const list = (q.data?.cards || []).filter((c) => c.day === d);
        return <div key={d} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-2">
          <b className="text-sm">{WEEKDAY[new Date(d + "T12:00:00Z").getUTCDay()]} {d.slice(8)}/{d.slice(5, 7)}</b>
          {list.map((c) => <a key={c.id} href={c.url} target="_blank" rel="noreferrer" className={`rounded-md border-l-[3px] bg-slate-50 p-2 text-xs hover:bg-slate-100 ${c.state === "postado" ? "border-emerald-500" : c.state === "revisao" ? "border-amber-500" : c.state === "standby" ? "border-slate-300" : "border-blue-600"}`}>
            <b className="block">{c.hour} {FORMATO[c.formato]}</b><span className="text-slate-600">{c.title}</span></a>)}
          {!list.length && <span className="text-xs text-slate-400">Sem cards</span>}
        </div>;
      })}</div></div>}
  </div>;
}

function AlertasView() {
  const q = useHoje();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  return <Card><CardContent className="flex flex-col gap-2 p-4">{q.data.alertas.length ? q.data.alertas.map((a, i) => <AlertaItem key={i} a={a} />) : <p className="text-slate-500">Nada pedindo ação agora.</p>}</CardContent></Card>;
}

export default function CentralMarketing() {
  const { view = "hoje" } = useParams();
  const sub = { hoje: "O que falta para fechar o dia", aprovar: "Cards em revisão nos próximos 14 dias", calendario: "Cards da lista Gestor fontana por dia", alertas: "O que precisa de ação agora" } as Record<string, string>;
  return <div className="flex flex-col gap-4 p-4 md:p-6">
    <div><h1 className="text-2xl font-bold text-slate-900">Central de Marketing · @kaue.fontana</h1><p className="text-sm text-slate-500">{sub[view] || ""}</p></div>
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200">{TABS.map(([v, l]) =>
      <NavLink key={v} to={`/marketing/central/${v}`} className={({ isActive }) => `whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${isActive ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-900"}`}>{l}</NavLink>)}</nav>
    {view === "aprovar" ? <AprovarView /> : view === "calendario" ? <CalendarioView /> : view === "alertas" ? <AlertasView /> : <HojeView />}
  </div>;
}
