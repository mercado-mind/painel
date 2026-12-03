import { InstagramContaView } from "./Marketing";
import { alertaTextoInterno, itensPadrao, montarPedidoRevisao, ROTULO_REVISAO, SELO, type RevisaoItem, type Sugestao } from "@/lib/revisaoIA";
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, useLocation, useParams, useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { apiRequest } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type State = "revisao" | "standby" | "aprovado" | "programado" | "postado" | "fechado";
type CardMkt = { tags?: string[]; id: string; name: string; title: string; status: string; state: State; due: number | null; day: string | null; hour: string | null; formato: "reel" | "story" | "carrossel" | "estatico"; url: string; thumb: string | null; corrigido: boolean; video?: string | null; tipoStory?: string | null; updated?: number; temVideo?: boolean; gravar?: "gravar" | "confirmar" | null; vouGravar?: boolean; igMediaId?: string | null; publicadoEm?: number | null; situacao?: Situacao };
type ChaveSituacao = "publicado" | "agendado" | "revisao" | "aprovado-sem-data" | "atrasado-pode" | "atrasado-nao" | "falha" | "travado" | "publicando" | "sem-arte" | "fora";
type Situacao = { chave: ChaveSituacao; texto: string; nivel: "ok" | "info" | "atencao" | "critico" };
type AvisoData = { regra: number; nivel: "critico" | "atencao"; cardId: string; titulo: string; formato: CardMkt["formato"]; quando: string; problema: string; acao: string };
type Ig = { feed: number; reels: number; stories: number; limite: { usado: number; total: number } | null; erro: string | null };
type Alerta = { nivel: "critico" | "atencao"; texto: string; detalhe: string; cardId?: string; url?: string };
type Hoje = { dia: string; metas: { feed: number; reels: number; stories: number; caixinhas?: number }; cards: CardMkt[]; aguardando: CardMkt[]; instagram: Ig; alertas: Alerta[];
  melhorOntem: (Post & { mediana: number; selo: "replicar" | "ajustar" | "parar" }) | null;
  esperando?: number; esperandoPorTipo?: { stories: CardMkt[]; reels: CardMkt[]; feed: CardMkt[] }; semaforo?: Semaforo[]; proximo?: (CardMkt & { minutos: number; alerta: boolean }) | null; semana?: DiaSemana[] };
type Sinal = "verde" | "amarelo" | "vermelho" | "cinza";
type Semaforo = { chave: string; label: string; feito: number | null; meta: number; sinal: Sinal };
type DiaInd = { dia: string; previstos: number; feed: number; reels: number; stories: number | null; caixinha: number | null; cumprido: boolean };
type LinhaEstoque = { tipo: "feed" | "reels" | "stories"; meta: number; noAr: number; metaSemana: number; diasCobertos: number; aprovadoAte: string | null; buraco: { dia: string; falta: number } | null; emRevisao: number };
const SINAL: Record<Sinal, [string, string]> = { verde: ["bg-emerald-500", "bateu"], amarelo: ["bg-amber-400", "atrasado"], vermelho: ["bg-red-600", "estourou"], cinza: ["bg-slate-300", "no ritmo"] };

const GROUPS: Array<[string, Array<[string, string]>]> = [
  ["Operar", [["hoje", "Hoje"], ["planejar", "Planejar"], ["stories", "Stories"], ["aprovar", "Aprovar"], ["calendario", "Calendário"], ["publicacao", "Publicação"], ["alertas", "Alertas"]]],
  ["Produzir", [["radar", "Radar"], ["videos3d", "Vídeos 3D"]]],
  ["Ajustes", [["rotinas", "Configurações"], ["pauta", "Regras da pauta"], ["metas", "Meta de publicação"], ["midia", "Banco de fotos"], ["automacoes", "Automações"]]],
];
type Post = { id: string; data: string; tipo: "carrossel" | "reel" | "foto"; legenda: string; link: string; thumb: string | null; alcance: number; views: number; salvos: number; compart: number; coment: number; curtidas: number; salvosMil: number; enviosMil: number; forca?: number; selo?: "replicar" | "ajustar" | "parar" };
type Formato28 = { tipo: Post["tipo"]; posts: number; alcanceMedio: number; salvosMil: number; enviosMil: number; leitura: "acima" | "na média" | "abaixo" };
type Metricas = { alcanceFonte?: "conta" | "posts"; mediana: number; execucao: { publicados: number; previstos: number }; meioPorMil: number; seguidores: number | null; alcanceDia: Array<{ dia: string; alcance: number }>; alcance28: number; posts: Post[]; formatos: Formato28[]; candidatos: Post[]; erro: string | null };
const TIPO = { carrossel: "Carrossel", reel: "Reel", foto: "Foto" };
const nf = (n: number) => new Intl.NumberFormat("pt-BR").format(n);
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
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

// Miniatura real do post: 1ª imagem anexada no card do ClickUp, carregada só quando aparece na tela.
function Miniatura({ c, className = "h-14 w-11" }: { c: Pick<CardMkt, "id" | "thumb" | "formato"> & { updated?: number }; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || visivel) return;
    if (typeof IntersectionObserver === "undefined") { setVisivel(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisivel(true); io.disconnect(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [visivel]);
  // chave com a data de atualização: o card mudou (ex.: arte refeita), a miniatura é relida; senão fica em cache.
  const q = useQuery<{ thumb: string | null }>({ queryKey: ["central-marketing", "thumb", c.id, c.updated || 0], queryFn: () => apiRequest(`/api/central-marketing/thumb/${c.id}${c.updated ? `?v=${c.updated}` : ""}`) as Promise<{ thumb: string | null }>,
    enabled: visivel && !c.thumb, retry: tentarSeOcupado, retryDelay: esperaOcupado, staleTime: 6 * 3600_000, gcTime: 6 * 3600_000, refetchOnWindowFocus: false });
  const src = c.thumb || q.data?.thumb || null;
  return <div ref={ref} className={`${className} shrink-0 overflow-hidden rounded-md bg-blue-700`}>
    {src ? <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center p-0.5 text-center text-[9px] leading-tight text-white/80">{q.isLoading ? "…" : FORMATO[c.formato]}</span>}
  </div>;
}

function useAprovar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/api/central-marketing/aprovar/${id}`, { method: "POST" }),
    onSuccess: () => { toast.success("Aprovado"); qc.invalidateQueries({ queryKey: ["central-marketing"] }); },
    onError: (e: Error) => toast.error(msgErro(e) || "Não foi possível aprovar"),
  });
}

// Caixinha só com pergunta: ele responde em vídeo. O publicador nunca publica.
const ID_CARD_FRONT = /^(?:[a-z0-9]{6,15}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
function SeloGravar({ c }: { c: Pick<CardMkt, "gravar" | "vouGravar"> }) {
  if (!c.gravar) return null;
  return <span className="rounded-full bg-fuchsia-700 px-2 py-0.5 text-[11px] font-bold text-white">{c.gravar === "confirmar" ? "REGRA A CONFIRMAR, não será publicada" : "PARA VOCÊ GRAVAR, não será publicada"}{c.vouGravar ? " · vou gravar ✓" : ""}</span>;
}
// Arte pendente: o publicador não publica, mesmo aprovado. A etiqueta de pedido fica até o Mac terminar.
const arteTravada = (c: { tags?: string[] }) => (c.tags || []).some((t) => t === "sem-arte" || t === "arte-revisar");
function SeloArte({ tags }: { tags?: string[] }) {
  const t = tags || [];
  if (!arteTravada({ tags: t })) return null;
  const texto = t.includes("refazer-arte-pedido") ? "Refazendo a arte: não publica" : t.includes("arte-revisar") ? "Arte a revisar: não publica" : "Sem arte: não publica";
  return <span className="whitespace-nowrap rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">{texto}</span>;
}
// Situação do card: a frase vem pronta do servidor (situacaoDe), igual em todas as telas.
const COR_SITUACAO: Record<ChaveSituacao, string> = { publicado: "bg-emerald-100 text-emerald-800", agendado: "bg-blue-100 text-blue-800", publicando: "bg-blue-100 text-blue-800", revisao: "bg-amber-100 text-amber-800", fora: "bg-slate-100 text-slate-600", "atrasado-pode": "bg-orange-100 text-orange-800", "atrasado-nao": "bg-red-100 text-red-700", "aprovado-sem-data": "bg-red-100 text-red-700", falha: "bg-red-100 text-red-700", travado: "bg-red-100 text-red-700", "sem-arte": "bg-red-100 text-red-700" };
function SeloSituacao({ c }: { c: Pick<CardMkt, "situacao" | "state" | "tags"> }) {
  if (!c.situacao) return <Pill state={c.state} />;
  const texto = c.situacao.chave === "sem-arte" && (c.tags || []).includes("refazer-arte-pedido") ? "Refazendo a arte: não publica" : c.situacao.texto;
  return <span className={`inline-block max-w-full rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight [overflow-wrap:anywhere] ${COR_SITUACAO[c.situacao.chave]}`}>{texto}</span>;
}
// Faixa "Datas para conferir": some sozinha quando está tudo certo. Cada caso abre o card para corrigir ali mesmo.
function FaixaDatas() {
  const q = useQuery<{ avisos: AvisoData[] }>({ queryKey: ["central-marketing", "avisos-datas"], queryFn: () => apiRequest("/api/central-marketing/avisos-datas", { noCache: true }) as Promise<{ avisos: AvisoData[] }>, refetchInterval: 120_000, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const [aberto, setAberto] = useState<string | null>(null);
  if (q.isError) return <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-800">Não foi possível conferir as datas agora.</p>;
  const avisos = q.data?.avisos || [];
  if (!avisos.length) return null;
  return <section aria-label="Datas para conferir" className="min-w-0 rounded-xl border-2 border-red-600 bg-red-50 p-3">
    <b className="text-base text-red-800">Datas para conferir ({avisos.length})</b>
    <ul className="mt-2 flex max-h-72 flex-col gap-1.5 overflow-y-auto overflow-x-hidden">{avisos.map((a) => <li key={`${a.regra}-${a.cardId}`} className="min-w-0">
      <button type="button" onClick={() => setAberto(a.cardId)} className={`w-full min-w-0 rounded-lg border-l-4 bg-white p-2 text-left text-sm [overflow-wrap:anywhere] hover:bg-slate-50 ${a.nivel === "critico" ? "border-red-600" : "border-orange-500"}`}>
        <span className="block font-semibold leading-tight text-slate-900">{a.titulo} <span className="whitespace-nowrap font-normal text-slate-500">· {FORMATO[a.formato]} · {a.quando}</span></span>
        <span className="block text-slate-800">{a.problema}</span>
        <span className="block text-xs text-slate-600">{a.acao}</span>
      </button></li>)}</ul>
    {aberto && <CardModal id={aberto} onClose={() => setAberto(null)} />}
  </section>;
}
function VouGravarBtn({ id, feito, onDone }: { id: string; feito?: boolean; onDone?: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/gravar/${id}`, { method: "POST" }),
    onSuccess: () => { toast.success("Anotado: você vai gravar. Nada será publicado."); qc.invalidateQueries({ queryKey: ["central-marketing"] }); onDone?.(); }, onError: (e: Error) => toast.error(msgErro(e)) });
  if (feito) return <span className="grid place-items-center rounded-md bg-fuchsia-50 px-2 text-sm font-semibold text-fuchsia-800">Vou gravar ✓</span>;
  return <Button size="sm" className="bg-fuchsia-700 hover:bg-fuchsia-800" disabled={m.isPending} onClick={() => m.mutate()}>{m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Vou gravar"}</Button>;
}

function AprovarBtn({ id }: { id: string }) {
  const m = useAprovar();
  return <Button size="sm" disabled={m.isPending} onClick={() => m.mutate(id)}>{m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aprovar"}</Button>;
}

function Row({ c, semAcao }: { c: CardMkt; semAcao?: boolean }) {
  return <div className="grid grid-cols-[48px_44px_1fr_auto] items-center gap-3 border-t border-slate-100 py-3 first:border-t-0">
    <span className="font-semibold text-slate-500">{c.hour || "—"}</span>
    <Miniatura c={c} />
    <div className="min-w-0">
      <NavLink to={abrirCard(c)} className="font-medium text-slate-900 hover:text-blue-700">{c.title}</NavLink>
      <p className="text-xs text-slate-500">{FORMATO[c.formato]}{c.corrigido ? " · corrigido" : ""}</p>
      <SeloSituacao c={c} />
    </div>
    <div className="flex items-center gap-2">{semAcao ? null : c.gravar ? <VouGravarBtn id={c.id} feito={c.vouGravar} /> : c.state === "revisao" && !arteTravada(c) && <AprovarBtn id={c.id} />}</div>
  </div>;
}

function Meta({ label, feito, meta }: { label: string; feito: number; meta: number }) {
  const pct = Math.min(100, Math.round((feito / meta) * 100));
  return <div className="flex flex-col gap-1.5"><span className="text-xs opacity-80">{label}</span><b className="text-xl">{feito}/{meta}</b>
    <div className="h-2 overflow-hidden rounded-full bg-white/25"><i className="block h-full rounded-full bg-amber-300" style={{ width: `${pct}%` }} /></div></div>;
}

// ClickUp com limite de requisições: nunca mostrar "429"; a tela avisa e tenta de novo sozinha.
const ocupado = (e: unknown) => /ocupado|429|limite de requisi/i.test((e as Error)?.message || "");
const tentarSeOcupado = (n: number, e: unknown) => ocupado(e) && n < 4;
const msgErro = (e: unknown) => ocupado(e) ? "Servidor ocupado agora. Espere alguns segundos e tente de novo." : (e as Error)?.message || "";
const esperaOcupado = (n: number) => Math.min(30_000, 4_000 * 2 ** n);
function Loading() { return <div className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>; }
function Erro({ e }: { e: unknown }) {
  if (ocupado(e)) return <p className="flex items-center gap-2 rounded-md bg-amber-50 p-4 text-sm text-amber-800"><Loader2 className="h-4 w-4 animate-spin" /> Servidor ocupado, tentando de novo…</p>;
  return <p className="rounded-md bg-red-50 p-4 text-sm text-red-700 [overflow-wrap:anywhere]">{(e as Error)?.message || "Não foi possível carregar."}</p>;
}

// Stories e caixinhas ficam só na aba Stories; o resto, na fila do Aprovar.
const abrirCard = (c: Pick<CardMkt, "id" | "formato" | "day">) => c.formato === "story" ? `/marketing/central/stories?${c.day ? `dia=${c.day}&` : ""}story=${c.id}` : `/marketing/central/aprovar?card=${c.id}`;
function useHoje() {
  return useQuery<Hoje>({ queryKey: ["central-marketing", "hoje"], queryFn: () => apiRequest("/api/central-marketing/hoje", { noCache: true }) as Promise<Hoje>, refetchInterval: 120_000, retry: tentarSeOcupado, retryDelay: esperaOcupado });
}

// Hoje (Kaue, 06/11): só feed e Reels em destaque, com horário; stories viram uma linha que leva à aba Stories.
const ehStory = (c: CardMkt) => c.formato === "story";
function LinhaStories({ n, dia }: { n: number; dia?: string }) {
  if (!n) return null;
  return <NavLink to={`/marketing/central/stories${dia ? `?dia=${dia}` : ""}`} className="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
    <span><b>{n}</b> {n === 1 ? "story para aprovar" : "stories para aprovar"}</span><span className="font-semibold text-blue-700">Abrir Stories →</span></NavLink>;
}
function HojeView() {
  const q = useHoje();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const { cards, instagram: ig, metas, alertas, aguardando, melhorOntem } = q.data;
  const faltaFeed = Math.max(0, metas.feed - ig.feed), faltaReels = Math.max(0, metas.reels - ig.reels), faltaStories = Math.max(0, metas.stories - ig.stories);
  const titulo = faltaFeed + faltaReels + faltaStories === 0 ? "Metas do dia batidas." : `Faltam ${[faltaFeed && `${faltaFeed} feed`, faltaReels && `${faltaReels} reel${faltaReels > 1 ? "s" : ""}`, faltaStories && `${faltaStories} stories`].filter(Boolean).join(", ")} para fechar o dia.`;
  const SELO = { replicar: "bg-emerald-100 text-emerald-800", ajustar: "bg-amber-100 text-amber-800", parar: "bg-red-100 text-red-700" };
  const posts = aguardando.filter((c) => !ehStory(c)), storiesEsperando = aguardando.filter(ehStory).length;
  const postsHoje = cards.filter((c) => !ehStory(c)), storiesHoje = cards.filter(ehStory);
  return <div className="flex flex-col gap-4">
    <DezSegundos h={q.data} />
    <div className="grid gap-5 rounded-xl bg-blue-700 p-5 text-white md:grid-cols-[1.4fr_repeat(3,1fr)] md:items-center">
      <p className="text-2xl font-extrabold leading-tight">{titulo}</p>
      <Meta label="Feed" feito={ig.feed} meta={metas.feed} /><Meta label="Reels" feito={ig.reels} meta={metas.reels} /><Meta label="Stories" feito={ig.stories} meta={metas.stories} />
    </div>
    {ig.erro && <p className="text-sm text-amber-700">Instagram: {ig.erro}</p>}
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <div className="flex flex-col gap-4">
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">Posts de hoje <span className="text-sm font-normal text-slate-500">feed e Reels, pelo horário</span></CardTitle></CardHeader><CardContent>
          {postsHoje.length ? postsHoje.map((c) => <Row key={c.id} c={c} />) : <p className="text-sm text-slate-500">Nenhum post de feed ou Reels com data para hoje.</p>}
          <LinhaStories n={storiesHoje.filter((c) => c.state === "revisao").length} dia={q.data.dia} />
          {storiesHoje.length > 0 && !storiesHoje.some((c) => c.state === "revisao") && <p className="mt-2 text-xs text-slate-500">{storiesHoje.length} stories de hoje já aprovados ou publicados.</p>}
        </CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">Aguardando você <span className="text-sm font-normal text-slate-500">próximos 7 dias, o mais perto primeiro</span></CardTitle></CardHeader><CardContent>
          {posts.length ? posts.map((c) => <div key={c.id} className="grid grid-cols-[60px_44px_1fr_auto] items-center gap-3 border-t border-slate-100 py-3 first:border-t-0">
            <span className="text-sm font-semibold text-slate-500">{c.day ? ddmm(c.day) : ""} {c.hour}</span><Miniatura c={c} />
            <div className="min-w-0"><NavLink to={abrirCard(c)} className="block truncate font-medium hover:text-blue-700">{c.title}</NavLink><p className="text-xs text-slate-500">{FORMATO[c.formato]}</p><SeloSituacao c={c} /></div>
            <div className="flex gap-2"><Button size="sm" variant="outline" asChild><NavLink to={abrirCard(c)}>Abrir</NavLink></Button>{!arteTravada(c) && <AprovarBtn id={c.id} />}</div>
          </div>) : <p className="text-sm text-slate-500">Nenhum feed ou Reels aguardando sua aprovação.</p>}
          <LinhaStories n={storiesEsperando} />
        </CardContent></Card>
      </div>
      <div className="flex flex-col gap-4">
        <Card><CardHeader className="pb-2"><CardTitle className="text-base">Alertas</CardTitle></CardHeader><CardContent className="flex flex-col gap-2">
          {alertas.length ? alertas.slice(0, 5).map((a, i) => <AlertaItem key={i} a={a} />) : <p className="text-sm text-slate-500">Nada pedindo ação agora.</p>}
        </CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-base">Melhor post de ontem</CardTitle></CardHeader><CardContent className="text-sm">
          {melhorOntem ? <div className="flex flex-col gap-2"><a href={melhorOntem.link} target="_blank" rel="noreferrer" className="font-medium hover:text-blue-700">{melhorOntem.legenda || "(sem legenda)"}</a>
            <p className="text-slate-500">{TIPO[melhorOntem.tipo]} · alcance {nf(melhorOntem.alcance)} · mediana 28 dias {nf(Math.round(melhorOntem.mediana))} · {nf(melhorOntem.salvos)} salvos</p>
            <span className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ${SELO[melhorOntem.selo]}`}>{melhorOntem.selo === "replicar" ? "Replicar" : melhorOntem.selo === "ajustar" ? "Ajustar" : "Parar"}</span>
            <p className="text-xs text-slate-600">{porqueSelo(melhorOntem, melhorOntem.selo, melhorOntem.mediana)}</p></div>
            : <p className="text-slate-500">Sem post de ontem com dado.</p>}
        </CardContent></Card>
      </div>
    </div>
    <PainelRapido />
  </div>;
}

// Cor do dia (Kaue, 06/11): passado verde/amarelo/vermelho; futuro mostra se já há post aprovado para a data.
type Cobertura = { aprovados: number; emRevisao: number; meta: number };
type DiaSemana = DiaInd & { cumprido: boolean | null; nivel?: Sinal | null; cobertura?: Cobertura | null };
const COR_NIVEL: Record<string, string> = { verde: "border-emerald-600 bg-emerald-500", amarelo: "border-amber-500 bg-amber-400", vermelho: "border-red-700 bg-red-600" };
function corDia(d: DiaSemana) {
  if (d.nivel) return COR_NIVEL[d.nivel];
  if (d.cobertura) return d.cobertura.aprovados >= d.cobertura.meta ? "border-emerald-500 bg-emerald-100" : d.cobertura.aprovados ? "border-amber-400 bg-amber-50" : "border-red-400 bg-white";
  return "border-slate-300 bg-white";
}
function dicaDia(d: DiaSemana) {
  const base = `${ddmm(d.dia)}: ${d.feed} feed, ${d.reels} reels${d.stories != null ? `, ${d.stories} stories` : ""}`;
  return d.cobertura && !d.nivel ? `${ddmm(d.dia)}: ${d.cobertura.aprovados} de ${d.cobertura.meta} posts aprovados${d.cobertura.emRevisao ? `, ${d.cobertura.emRevisao} em revisão` : ""}` : base;
}
// Leitura em 10 segundos: semáforo das metas, cards esperando, próximo post e a semana.
function DezSegundos({ h }: { h: Hoje }) {
  const p = h.proximo, sem = h.semana || [];
  const quando = (m: number) => m < 60 ? `em ${m} min` : `em ${(m / 60).toFixed(1).replace(".", ",")} h`;
  return <div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-white p-4 text-lg font-bold">
      {(h.semaforo || []).filter((x) => x.chave !== "caixinha").map((x) => <span key={x.chave} className="flex items-center gap-2" title={SINAL[x.sinal][1]}><i className={`h-4 w-4 rounded-full ${SINAL[x.sinal][0]}`} />
        {x.label} {`${x.feito ?? "—"}/${x.meta}`}</span>)}
      <span className="ml-auto text-xs font-normal text-slate-500">verde bateu · amarelo atrasado pelo horário · vermelho estourou</span>
    </div>
    <div className="grid gap-4 md:grid-cols-[1fr_2fr_1.3fr]">
      <div className={`flex flex-col justify-center rounded-xl p-5 ${h.esperando ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>
        <NavLink to={h.esperandoPorTipo && h.esperandoPorTipo.stories.length && !h.esperandoPorTipo.reels.length && !h.esperandoPorTipo.feed.length ? "/marketing/central/stories" : "/marketing/central/aprovar"} className="flex flex-col"><b className="text-5xl leading-none">{h.esperando ?? h.aguardando.length}</b><span className="mt-1 text-sm font-semibold">{(h.esperando ?? 0) === 1 ? "card esperando você" : "cards esperando você"}</span></NavLink>
        {h.esperandoPorTipo && <span className="mt-2 flex flex-col gap-0.5 text-sm"><NavLink to="/marketing/central/stories" className="hover:underline">Stories: <b>{h.esperandoPorTipo.stories.length}</b></NavLink><NavLink to="/marketing/central/aprovar" className="hover:underline">Reels: <b>{h.esperandoPorTipo.reels.length}</b></NavLink><NavLink to="/marketing/central/aprovar" className="hover:underline">Carrossel/Feed: <b>{h.esperandoPorTipo.feed.length}</b></NavLink></span>}</div>
      <div className={`flex items-center gap-4 rounded-xl border p-4 ${p?.alerta ? "border-red-600 bg-red-50" : "border-slate-200 bg-white"}`}>
        {p ? <><Miniatura c={p} className="h-20 w-16" />
          <div className="min-w-0"><p className="text-xs font-semibold uppercase text-slate-500">Próximo post · {p.day ? ddmm(p.day) : ""} {p.hour} ({quando(p.minutos)})</p>
            <NavLink to={abrirCard(p)} className="block truncate font-semibold hover:text-blue-700">{p.title}</NavLink>
            <div className="mt-1 flex flex-wrap items-center gap-2"><SeloSituacao c={p} />{p.alerta && <b className="text-sm text-red-700">Sai em menos de 2 h e não está aprovado</b>}</div></div></>
          : <p className="text-sm text-slate-500">Nenhum post agendado nos próximos 14 dias.</p>}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase text-slate-500">Semana (grade cumprida)</p><NavLink to="/marketing/central/metas" className="text-xs font-semibold text-blue-700 hover:underline">Ver mês →</NavLink></div>
        <div className="mt-2 flex justify-between">{sem.map((d) => <span key={d.dia} className="flex flex-col items-center gap-1 text-[11px] text-slate-500" title={dicaDia(d)}>
          <i className={`h-5 w-5 rounded-full border-2 ${corDia(d)}`} />{WEEKDAY[new Date(d.dia + "T12:00:00Z").getUTCDay()]}</span>)}</div>
        <p className="mt-2 text-[10px] text-slate-400">verde bateu · amarelo parcial · vermelho abaixo da metade · contorno: futuro (cheio = já tem post aprovado)</p></div>
    </div>
  </div>;
}

// Leitura rápida (Kaue, 01/11): o que saiu na semana, até quando há post aprovado e o próximo dia com buraco.
const ROTULO_ESTOQUE: Record<LinhaEstoque["tipo"], string> = { feed: "Feed", reels: "Reels", stories: "Stories" };
function PainelRapido() {
  const q = useQuery<{ hoje: string; linhas: LinhaEstoque[] }>({ queryKey: ["central-marketing", "estoque"], queryFn: () => apiRequest("/api/central-marketing/estoque", { noCache: true }) as Promise<{ hoje: string; linhas: LinhaEstoque[] }>, retry: tentarSeOcupado, retryDelay: esperaOcupado, staleTime: 2 * 60_000 });
  if (q.isLoading) return <Card><CardContent className="p-4"><Loading /></CardContent></Card>;
  if (q.isError || !q.data) return <Card><CardContent className="p-4"><Erro e={q.error} /></CardContent></Card>;
  const dia = (x: string) => `${WEEKDAY[new Date(x + "T12:00:00Z").getUTCDay()]} ${ddmm(x)}`;
  return <Card><CardHeader className="pb-2"><CardTitle className="text-base">Como está o estoque</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-3">
    {q.data.linhas.map((l) => <div key={l.tipo} className={`flex flex-col gap-1 rounded-xl border-2 p-4 ${l.diasCobertos >= 3 ? "border-emerald-500 bg-emerald-50" : l.diasCobertos >= 1 ? "border-amber-500 bg-amber-50" : "border-red-600 bg-red-50"}`}>
      <p className="text-sm font-bold">{ROTULO_ESTOQUE[l.tipo]}</p>
      <p className="text-2xl font-extrabold leading-tight">{l.diasCobertos === 1 ? "1 dia pronto" : `${l.diasCobertos} dias prontos`}</p>
      <p className="text-sm">{l.buraco ? <>Falta{l.buraco.falta > 1 ? "m" : ""} <b>{l.buraco.falta}</b> em <b>{dia(l.buraco.dia)}</b></> : "Sem buraco nos próximos 30 dias"}</p>
      <p className="text-xs text-slate-600">{l.noAr} de {l.metaSemana} no ar nesta semana{l.emRevisao ? ` · ${l.emRevisao} esperando você` : ""}</p>
    </div>)}
    <p className="text-xs text-slate-500 md:col-span-3">Dias prontos: a partir de hoje, quantos dias seguidos já têm a meta aprovada ou no ar. Metas em Ajustes › Configurações.</p>
  </CardContent></Card>;
}

function AlertaItem({ a }: { a: Alerta }) {
  const [aberto, setAberto] = useState(false);
  return <div className="grid grid-cols-[5px_1fr_auto] items-center gap-3 rounded-lg bg-slate-50 p-3">
    <i className={`self-stretch rounded ${a.nivel === "critico" ? "bg-red-600" : "bg-amber-500"}`} />
    <div><b className="block text-sm">{a.texto}</b><small className="text-slate-500">{a.detalhe}</small></div>
    <div className="flex items-center gap-2">
      {a.cardId && <Button size="sm" variant="outline" onClick={() => setAberto(true)}>{a.texto.includes("aguarda") ? "Abrir" : "Corrigir"}</Button>}
      {a.cardId && a.texto.includes("aguarda") ? <AprovarBtn id={a.cardId} /> : !a.cardId && a.url ? <a href={a.url} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-blue-700"><ExternalLink className="h-4 w-4" /></a> : null}
    </div>
    {aberto && a.cardId && <CardModal id={a.cardId} onClose={() => setAberto(false)} correcao={a.texto.includes("aguarda") ? undefined : `${a.texto}. ${a.detalhe}`} />}
  </div>;
}

type Checagem = { regra: string; ok: boolean; detalhe: string };
type Detalhe = CardMkt & { capa?: string | null; capaAprovada?: boolean; capaCorrecao?: boolean;  caixinha?: { pergunta: string; resposta: string } | null; legenda: string; notas?: string; funil: string | null; pilar: string | null; intencao: string | null; slides: string[]; imagens: string[]; videos?: string[]; checagens: Checagem[] };

// Vídeo tocando minimizado dentro do card: URL assinada do bucket, playsInline para o iPhone não abrir em tela cheia.
function VideoCompacto({ src, poster }: { src: string; poster?: string }) {
  const [erro, setErro] = useState(false);
  if (erro) return <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">Este navegador não conseguiu tocar o vídeo. <a href={src} target="_blank" rel="noreferrer" className="font-semibold underline">Abrir o arquivo</a></p>;
  return <video key={src} src={src} poster={poster} controls playsInline preload="metadata" onError={() => setErro(true)} className="mx-auto aspect-[9/16] max-h-[420px] w-auto max-w-full rounded-lg bg-black" />;
}
function Telefone({ d }: { d: Detalhe }) {
  const [i, setI] = useState(0);
  const total = d.imagens.length;
  if (d.videos?.length) return <div className="mx-auto flex w-full max-w-[340px] flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-2">
    <VideoCompacto src={d.videos[0]} poster={d.imagens[0]} />
    <div className="max-h-56 overflow-y-auto whitespace-pre-line break-words px-1 text-[13px] leading-snug [overflow-wrap:anywhere]"><b>kaue.fontana</b> {d.legenda || "(sem legenda no card)"}</div>
  </div>;
  return <div className="mx-auto w-full max-w-[340px] overflow-hidden rounded-[28px] border-[6px] border-slate-900 bg-white shadow-lg">
    <div className="flex items-center gap-2 px-3 py-2 text-xs font-semibold"><span className="grid h-6 w-6 place-items-center rounded-full bg-blue-700 text-[10px] text-white">KF</span>kaue.fontana</div>
    <div className="relative aspect-[4/5] bg-slate-100">
      {total ? <img src={d.imagens[i]} alt={`Slide ${i + 1}`} className="h-full w-full object-cover" /> :
        <div className="flex h-full flex-col justify-end gap-2 bg-blue-700 p-4 text-white"><b className="text-lg leading-tight">{d.title}</b>{d.slides[0] && <span className="text-sm opacity-90">{d.slides[0]}</span>}<span className="text-[11px] opacity-70">Sem imagem anexada no card</span></div>}
      {total > 1 && <>
        <button type="button" aria-label="Slide anterior" className="absolute left-1 top-1/2 h-8 w-8 -translate-y-1/2 rounded-full bg-white/80 text-lg disabled:opacity-0" disabled={i === 0} onClick={() => setI(i - 1)}>‹</button>
        <button type="button" aria-label="Próximo slide" className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 rounded-full bg-white/80 text-lg disabled:opacity-0" disabled={i === total - 1} onClick={() => setI(i + 1)}>›</button>
        <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">{i + 1}/{total}</span></>}
    </div>
    <div className="max-h-56 overflow-y-auto whitespace-pre-line break-words px-3 py-2 text-[13px] leading-snug [overflow-wrap:anywhere]"><b>kaue.fontana</b> {d.legenda || "(sem legenda no card)"}</div>
  </div>;
}

type Evento = { id: string; data: number; autor: string; tipo: "pedido" | "resposta" | "sistema"; texto: string };
type Historico = { eventos: Evento[]; correcoes: number; pendente: boolean };
const EVENTO: Record<Evento["tipo"], [string, string]> = { pedido: ["Pedido de correção", "border-amber-500 bg-amber-50"], resposta: ["Ajuste aplicado", "border-emerald-600 bg-emerald-50"], sistema: ["Sistema", "border-slate-300 bg-slate-50"] };
const quandoFoi = (ms: number) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function useHistorico(id: string) {
  return useQuery<Historico>({ queryKey: ["central-marketing", "historico", id], queryFn: () => apiRequest(`/api/central-marketing/card/${id}/historico`, { noCache: true }) as Promise<Historico>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
}
// ---- Corrigir agora: só este post, sem a revisão geral ----
type EstadoCorrecao = { estado: "fila" | "corrigindo" | "corrigido" | "erro"; mensagem: string; criado: number; etapa?: string; posicao?: number };
// Tempo desde o clique, para ele ver que está andando.
function Decorrido({ desde }: { desde: number }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(i); }, []);
  const s = Math.max(0, Math.round((agora - desde) / 1000));
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}
const ativoCorrecao = (e?: EstadoCorrecao) => e?.estado === "fila" || e?.estado === "corrigindo";
function useCorrecoes() {
  const qc = useQueryClient();
  const q = useQuery<{ cards: Record<string, EstadoCorrecao> }>({ queryKey: ["central-marketing", "corrigir-agora"], queryFn: () => apiRequest("/api/central-marketing/corrigir-agora", { noCache: true }) as Promise<{ cards: Record<string, EstadoCorrecao> }>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (qq) => (Object.values((qq.state.data as any)?.cards || {}).some((e: any) => ativoCorrecao(e)) ? 6_000 : 60_000) });
  const emCurso = Object.values(q.data?.cards || {}).filter(ativoCorrecao).length;
  const antes = useRef(emCurso);
  // Terminou uma correção: fila, card e histórico mudaram.
  useEffect(() => { if (emCurso < antes.current) qc.invalidateQueries({ queryKey: ["central-marketing"] }); antes.current = emCurso; }, [emCurso]);
  return q.data?.cards || {};
}
function usePedirCorrecao(aoPedir?: () => void) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (cards: string[]) => apiRequest("/api/central-marketing/rodada", { method: "POST", body: JSON.stringify({ cards }) }) as Promise<{ nova: boolean; cards: string[]; jaNaFila: string[]; recusados: Array<{ id: string; motivo: string }> }>,
    onSuccess: (r, cards) => {
      if (r.recusados?.length) toast.error(`${r.recusados.length} card(s) ficaram de fora: ${r.recusados[0].motivo}`);
      if (r.cards?.length) toast.success(`${r.cards.length === 1 ? "Correção na fila" : `${r.cards.length} correções na fila`}. O Mac começa em até 2 minutos.`);
      else if (r.jaNaFila?.length) toast.info("Esse pedido já está na fila.");
      qc.setQueryData<{ cards: Record<string, EstadoCorrecao> }>(["central-marketing", "corrigir-agora"], (v) => { const n = { ...(v?.cards || {}) }; for (const id of r.cards || []) n[id] = { estado: "fila", mensagem: "", criado: Date.now() }; return { cards: n }; });
      qc.invalidateQueries({ queryKey: ["central-marketing", "corrigir-agora"] });
      void cards; aoPedir?.();
    }, onError: (e: Error) => toast.error(msgErro(e) || "Não foi possível pedir a correção.") });
}
// Estado no próprio card. Pedido feito depois da última tentativa recomeça do botão.
function CorrigirAgora({ id, pedidoEm, largo }: { id: string; pedidoEm?: number | null; largo?: boolean }) {
  const correcoes = useCorrecoes();
  const pedir = usePedirCorrecao();
  const clicou = useRef(false);
  useEffect(() => { if (!pedir.isPending) clicou.current = false; }, [pedir.isPending]);
  const bruto = correcoes[id];
  const e = bruto && (ativoCorrecao(bruto) || !pedidoEm || bruto.criado >= pedidoEm) ? bruto : undefined;
  const base = `h-auto min-h-9 max-w-full min-w-0 whitespace-normal px-3 py-1.5 text-center leading-tight ${largo ? "w-full" : ""}`;
  const clique = (ev: React.MouseEvent) => { ev.stopPropagation(); if (clicou.current || pedir.isPending) return; clicou.current = true; pedir.mutate([id]); };
  if (ativoCorrecao(e) || pedir.isPending) return <span role="status" className={`inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-50 text-sm font-semibold text-blue-800 ${base}`}><Loader2 className="h-4 w-4 shrink-0 animate-spin" /><span>{e?.estado === "corrigindo" ? `Corrigindo${e.etapa ? `: ${e.etapa}` : "…"}` : e?.posicao && e.posicao > 1 ? `Na fila (${e.posicao}º)` : "Na fila…"}</span>{e && <span className="font-normal opacity-80">· <Decorrido desde={e.criado} /></span>}</span>;
  if (e?.estado === "corrigido") return <span role="status" className={`inline-flex items-center justify-center rounded-md bg-emerald-50 text-sm font-semibold text-emerald-800 ${base}`}>Corrigido ✓</span>;
  if (e?.estado === "erro") return <div className={`flex min-w-0 flex-col gap-1 ${largo ? "w-full" : ""}`}><span role="alert" className="rounded-md bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 [overflow-wrap:anywhere]">Deu erro: {e.mensagem}</span>
    <Button size="sm" variant="outline" className={base} onClick={clique}>Tentar de novo</Button></div>;
  return <Button size="sm" className={base} title="Corrige só este post, com o que você pediu" onClick={clique}>Corrigir agora</Button>;
}
function HistoricoCard({ id }: { id: string }) {
  const q = useHistorico(id);
  const [aberto, setAberto] = useState(false);
  if (q.isLoading) return <p className="text-xs text-slate-400">Lendo o histórico…</p>;
  if (q.isError || !q.data) return <p className="text-xs text-slate-400">Histórico indisponível.</p>;
  const { eventos, correcoes, pendente } = q.data;
  const visiveis = aberto ? eventos : eventos.slice(-3);
  return <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">Histórico de correções
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${!correcoes ? "bg-slate-100 text-slate-600" : pendente ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{correcoes} {correcoes === 1 ? "correção" : "correções"}{pendente ? " · aguardando ajuste" : ""}</span></CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-2">
      {!eventos.length ? <p className="text-sm text-slate-500">Nenhum comentário no card.</p> : <>
        {eventos.length > 3 && <button type="button" className="w-fit text-xs font-semibold text-blue-700" onClick={() => setAberto(!aberto)}>{aberto ? "Mostrar só os últimos" : `Ver os ${eventos.length} comentários`}</button>}
        <ol className="flex flex-col gap-2">{visiveis.map((e) => <li key={e.id} className={`rounded-md border-l-4 p-2 text-sm ${EVENTO[e.tipo][1]}`}>
          <span className="block text-[11px] font-semibold text-slate-600">{EVENTO[e.tipo][0]} · {quandoFoi(e.data)}{e.autor ? ` · ${e.autor}` : ""}</span>
          <span className="whitespace-pre-line break-words [overflow-wrap:anywhere]">{e.texto}</span></li>)}</ol></>}
    </CardContent></Card>;
}

// Revisão geral (IA) (Kaue, 31/10): o vigia do Mac monta um pacote do card (legenda, imagens, posts do dia, horários, regras)
// e o Claude devolve um checklist com selos. Nada é aplicado sozinho: o Kaue escolhe os itens, edita o texto e só então
// clica em "Pedir correção" (fluxo existente).
function SugerirCorrecao({ d, onPedir, enviando }: { d: Detalhe; onPedir: (t: string) => void; enviando: boolean }) {
  const [extra, setExtra] = useState("");
  const [texto, setTexto] = useState<string | null>(null);
  const [incluidos, setIncluidos] = useState<string[] | null>(null);
  const q = useQuery<{ sugestao: Sugestao | null }>({ queryKey: ["central-marketing", "sugestao", d.id], queryFn: () => apiRequest(`/api/central-marketing/sugestao/${d.id}`, { noCache: true }) as Promise<{ sugestao: Sugestao | null }>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (qq) => { const e = (qq.state.data as any)?.sugestao?.estado; return e === "pedido" || e === "andamento" ? 20_000 : false; } });
  const qc = useQueryClient();
  const pedir = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/sugestao/${d.id}`, { method: "POST", body: JSON.stringify({ pontos: [...d.checagens.filter((c) => !c.ok).map((c) => `${c.regra}: ${c.detalhe}`), ...(extra.trim() ? [extra.trim()] : [])] }) }) as Promise<{ sugestao: Sugestao }>,
    onSuccess: (r) => { setTexto(null); setIncluidos(null); qc.setQueryData(["central-marketing", "sugestao", d.id], { sugestao: r.sugestao }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const s = q.data?.sugestao, gerando = s && (s.estado === "pedido" || s.estado === "andamento"), rev = s?.estado === "pronta" ? s.revisao : null;
  const padrao = rev ? itensPadrao(rev) : [];
  const inc = incluidos ?? padrao;
  const alternar = (k: string, on: boolean) => { setIncluidos(on ? [...inc, k] : inc.filter((x) => x !== k)); setTexto(null); };
  const valor = texto ?? (rev ? (montarPedidoRevisao(rev, inc) || rev.pedido) : s?.estado === "pronta" ? s.texto : "");
  return <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-violet-300 bg-violet-50/40 p-3">
    <p className="text-sm font-semibold">Revisão geral do post (IA)</p>
    <p className="text-xs text-slate-500">A IA olha legenda, texto interno, horário, formatos do dia, imagens, paleta, criatividade, hashtags, foto, gancho/CTA e ortografia. Os pontos do validador vão junto. Nada muda no card até você clicar em "Pedir correção".</p>
    <input value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={300} placeholder="Algo específico para olhar (opcional)" className="rounded-md border border-slate-300 p-2 text-sm" />
    <Button variant="outline" disabled={pedir.isPending || !!gerando} onClick={() => pedir.mutate()}>{pedir.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : s?.estado === "pronta" ? "Revisar de novo" : "Revisar o post"}</Button>
    {gerando && <p className="flex items-center gap-2 rounded-md bg-white p-2 text-sm text-violet-800"><Loader2 className="h-4 w-4 animate-spin" /> Revisando o post… (até 5 min). Pode continuar usando o painel.</p>}
    {s?.estado === "erro" && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{s.texto}</p>}
    {alertaTextoInterno(rev) && <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-2 text-sm font-semibold text-red-800">Atenção: a revisão achou instruções ou texto interno no post (legenda ou imagens). Confira o card antes de aprovar; trechos com link ou comando não entram no pedido sem você marcar.</p>}
    {rev && <ul className="flex flex-col gap-1.5" aria-label="Checklist da revisão">{rev.itens.map((i) => <li key={i.item} className="rounded-md bg-white p-2 text-sm">
      <label className="flex items-start gap-2">
        {i.status !== "ok" ? <input type="checkbox" className="mt-1 h-4 w-4" aria-label={`Incluir ${ROTULO_REVISAO[i.item] || i.item} no pedido`} checked={inc.includes(i.item)} onChange={(e) => alternar(i.item, e.target.checked)} /> : <span className="mt-1 h-4 w-4" />}
        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><b>{ROTULO_REVISAO[i.item] || i.item}</b><span className={`rounded px-1.5 text-[11px] font-semibold ${SELO[i.status][1]}`}>{SELO[i.status][0]}</span></span>
          {i.problema && <span className="block text-xs text-slate-600">{i.problema}</span>}
          {i.sugestao && <span className="block whitespace-pre-line text-xs text-violet-900">→ {i.sugestao}</span>}</span>
      </label></li>)}
      {rev.horario.hora && <li className="rounded-md bg-white p-2 text-sm"><label className="flex items-start gap-2"><input type="checkbox" className="mt-1 h-4 w-4" checked={inc.includes("_horario")} onChange={(e) => alternar("_horario", e.target.checked)} />
        <span><b>Horário sugerido: {rev.horario.hora}</b><span className="block text-xs text-slate-600">{rev.horario.motivo}</span></span></label></li>}
      {rev.foto.codigo && <li className="rounded-md bg-white p-2 text-sm"><label className="flex items-start gap-2"><input type="checkbox" className="mt-1 h-4 w-4" checked={inc.includes("_foto")} onChange={(e) => alternar("_foto", e.target.checked)} />
        <span><b>Foto sugerida: {rev.foto.codigo}{rev.foto.slide ? ` (slide ${rev.foto.slide})` : ""}</b><span className="block text-xs text-slate-600">{rev.foto.motivo}</span></span></label></li>}
    </ul>}
    {s?.estado === "pronta" && <>
      <label htmlFor={`sug-${d.id}`} className="text-sm font-semibold">Pedido de correção (edite à vontade)</label>
      <textarea id={`sug-${d.id}`} rows={8} wrap="soft" value={valor} onChange={(e) => setTexto(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 bg-white p-2 text-sm" />
      <Button disabled={enviando || valor.trim().length < 3} onClick={() => onPedir(valor.trim())}>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Pedir correção"}</Button>
    </>}
  </div>;
}

// O que vai ao Instagram (mesma regra do publicador do Mac) separado das notas internas do card (Kaue, 31/10).
// Editar a legenda à mão, sem IA: mantém o status do card. O pedido em aberto só fecha se a pessoa clicar.
const HASHTAG = /#[\p{L}\d_]+/gu;
function EditarLegenda({ d, onFechar }: { d: Detalhe; onFechar: (salvou: boolean) => void }) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState(d.legenda);
  const salvar = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/legenda/${d.id}`, { method: "POST", body: JSON.stringify({ texto, base: d.legenda }) }) as Promise<{ mudou: boolean }>,
    onSuccess: (r) => { toast.success(r.mudou ? "Legenda salva. O status do card não mudou." : "A legenda já estava assim."); qc.invalidateQueries({ queryKey: ["central-marketing"] }); onFechar(r.mudou); },
    onError: (e: Error) => toast.error(msgErro(e) || "Não foi possível salvar a legenda.") });
  const n = texto.trim().length, tags = (texto.match(HASHTAG) || []).length;
  return <div className="mt-2 flex min-w-0 flex-col gap-2">
    <textarea aria-label="Legenda do post" rows={9} value={texto} onChange={(e) => setTexto(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 bg-white p-2 text-sm leading-snug" />
    <p className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className={n > 2200 ? "font-bold text-red-700" : "text-slate-600"}>{n.toLocaleString("pt-BR")} / 2.200 caracteres</span>
      {tags !== 5 && <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">{tags === 1 ? "1 hashtag" : `${tags} hashtags`}; o padrão são 5</span>}</p>
    <div className="grid grid-cols-2 gap-2 [&>*]:h-auto [&>*]:min-h-9 [&>*]:min-w-0 [&>*]:whitespace-normal [&>*]:px-2 [&>*]:py-2 [&>*]:leading-tight">
      <Button variant="outline" disabled={salvar.isPending} onClick={() => onFechar(false)}>Cancelar</Button>
      <Button disabled={salvar.isPending || !n || n > 2200} onClick={() => salvar.mutate()}>{salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}</Button>
    </div>
    <p className="text-xs text-slate-500">Só a legenda muda; notas e fontes ficam. O card mantém o status e fica registrado quem editou.</p>
  </div>;
}
function ResolverPedido({ id, onFeito }: { id: string; onFeito: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/resolver/${id}`, { method: "POST" }),
    onSuccess: () => { toast.success("Pedido marcado como resolvido."); qc.invalidateQueries({ queryKey: ["central-marketing"] }); onFeito(); }, onError: (e: Error) => toast.error(msgErro(e)) });
  return <div className="mt-2 flex min-w-0 flex-col gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
    <span className="[overflow-wrap:anywhere]">Este card ainda tem um pedido de correção em aberto. Sua edição resolveu?</span>
    <div className="flex flex-wrap gap-2 [&>*]:h-auto [&>*]:min-h-9 [&>*]:whitespace-normal">
      <Button size="sm" disabled={m.isPending} onClick={() => m.mutate()}>{m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Marcar como resolvido"}</Button>
      <Button size="sm" variant="ghost" onClick={onFeito}>Deixar em aberto</Button>
    </div>
  </div>;
}
function LegendaENotas({ d }: { d: Detalhe }) {
  const [verNotas, setVerNotas] = useState(false);
  const [editando, setEditando] = useState(false);
  const [oferecer, setOferecer] = useState(false);
  const hist = useHistorico(d.id);
  const editavel = d.formato !== "story" && d.state !== "postado" && d.state !== "fechado" && !(d.tags || []).some((x) => x === "publicando" || x === "publicado-api");
  const n = d.legenda.length, notas = (d.notas || "").trim();
  return <div className="flex min-w-0 flex-col gap-2">
    {d.formato !== "story" && <section aria-label="Legenda que vai ao Instagram" className="min-w-0 rounded-lg border-2 border-blue-600 bg-blue-50 p-3">
      <p className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-blue-800">Legenda · vai ao Instagram
        <span className={`rounded-full px-2 py-0.5 normal-case ${n > 2200 ? "bg-red-600 text-white" : "bg-white text-blue-800"}`}>{n.toLocaleString("pt-BR")} / 2.200</span></p>
      {editando ? <EditarLegenda d={d} onFechar={(salvou) => { setEditando(false); if (salvou) setOferecer(true); }} /> : <>
        <p className="mt-1.5 max-h-64 overflow-y-auto whitespace-pre-line break-words text-sm leading-snug text-slate-900 [overflow-wrap:anywhere]">{d.legenda || "(o card não tem a seção \"Legenda pronta\")"}</p>
        {editavel && d.legenda && <Button size="sm" variant="outline" className="mt-2 h-auto min-h-9 whitespace-normal bg-white" onClick={() => { setOferecer(false); setEditando(true); }}>Editar legenda</Button>}
      </>}
      {oferecer && hist.data?.pendente && <ResolverPedido id={d.id} onFeito={() => setOferecer(false)} />}
    </section>}
    {notas && <section aria-label="Notas para você" className="min-w-0 rounded-lg border border-dashed border-slate-400 bg-slate-50 p-3">
      <button type="button" className="flex w-full items-center justify-between text-left text-xs font-bold uppercase tracking-wide text-slate-600" aria-expanded={verNotas} onClick={() => setVerNotas(!verNotas)}>
        Notas para você · não vão ao ar<span className="normal-case text-blue-700">{verNotas ? "Esconder" : "Ver"}</span></button>
      {verNotas && <pre className="mt-1.5 max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-snug text-slate-600 [overflow-wrap:anywhere]">{notas}</pre>}
    </section>}
  </div>;
}

// Capa do editor: o navegador reduz para o JPEG 1080x1920 que o servidor aceita (o pedido tem limite de 4,5 MB; o arquivo original pode ter até 50 MB).
const CAPA_MAX_ARQUIVO = 50 * 1024 * 1024, CAPA_MAX_JPEG = 3 * 1024 * 1024;
async function capaParaJpeg(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Envie a capa em JPEG, PNG ou WEBP.");
  if (file.size > CAPA_MAX_ARQUIVO) throw new Error("A capa passa de 50 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("Não consegui abrir essa imagem.")); img.src = url; });
    const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1920;
    const g = cv.getContext("2d")!; g.fillStyle = "#0A1F5C"; g.fillRect(0, 0, 1080, 1920);
    const esc = Math.max(1080 / img.width, 1920 / img.height), w = img.width * esc, h = img.height * esc;
    g.drawImage(img, (1080 - w) / 2, (1920 - h) / 2, w, h);
    for (const q of [0.92, 0.85, 0.75, 0.6]) {
      const imagem = cv.toDataURL("image/jpeg", q);
      if (imagem.length * 0.75 <= CAPA_MAX_JPEG) return { imagem, cortou: Math.abs(img.width / img.height - 9 / 16) > 0.02 };
    }
    throw new Error("Não consegui reduzir a capa para menos de 3 MB.");
  } finally { URL.revokeObjectURL(url); }
}
// Postar pelo app (Kaue, 16/11; card TI 17tqamf7f68): a música viral e o trecho se escolhem no próprio Instagram, no celular.
// O card sai da fila do publicador (stand-by + postar-app) e o painel reconhece o post pela legenda quando ele aparece na conta.
type ArquivosApp = { video: File; capa: File | null; legenda: string };
const baixarArquivo = (f: File) => { const u = URL.createObjectURL(f); const a = document.createElement("a"); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60_000); };
const podeCompartilhar = (f: File) => typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [f] });
function PostarPeloApp({ d }: { d: Detalhe }) {
  const qc = useQueryClient();
  const modoApp = (d.tags || []).includes("postar-app");
  const postado = d.state === "postado" || Boolean(d.igMediaId);
  const [arq, setArq] = useState<ArquivosApp | null>(null);
  const atualizar = () => qc.invalidateQueries({ queryKey: ["central-marketing"] });
  // Ao voltar do Instagram (a aba fica visível de novo), o card é relido e o servidor procura o post pela legenda.
  useEffect(() => {
    if (!modoApp || postado) return;
    const f = () => { if (document.visibilityState === "visible") qc.invalidateQueries({ queryKey: ["central-marketing", "card", d.id] }); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [modoApp, postado, d.id, qc]);
  const preparar = useMutation({
    mutationFn: async (): Promise<ArquivosApp> => {
      const r = await apiRequest(`/api/central-marketing/app/${d.id}/postar`, { method: "POST" }) as { legenda: string; video: string; capa: string | null };
      const doStorage = (u: string) => { try { const h = new URL(u); return h.protocol === "https:" && /(^|\.)supabase\.(co|in)$/.test(h.hostname); } catch { return false; } };
      const baixar = async (url: string, nome: string, tipo: string) => { if (!doStorage(url)) throw new Error("Arquivo do card fora do armazenamento do painel."); const res = await fetch(url); if (!res.ok) throw new Error("Não consegui baixar o arquivo do card."); const b = await res.blob(); return new File([b], nome, { type: tipo }); }; // tipo fixo: "arquivo genérico" faz o iPhone só baixar, sem oferecer o Instagram
      const mov = /\.mov(\?|$)/i.test(new URL(r.video).pathname);
      const video = await baixar(r.video, mov ? "reels.mov" : "reels.mp4", mov ? "video/quicktime" : "video/mp4");
      const capa = r.capa ? await baixar(r.capa, "capa-reels.jpg", "image/jpeg").catch(() => null) : null;
      return { video, capa, legenda: r.legenda };
    },
    onSuccess: (a) => { setArq(a); atualizar(); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const jaPostei = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/app/${d.id}/ja-postei`, { method: "POST" }) as Promise<{ reconhecido: boolean }>,
    onSuccess: (r) => { toast.success(r.reconhecido ? "Achei o Reels no Instagram: marcado como postado" : "Marcado como postado. Quando o post aparecer na conta, o painel guarda o link."); atualizar(); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const voltar = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/app/${d.id}/voltar`, { method: "POST" }),
    onSuccess: () => { toast.success("O card voltou para aprovar"); setArq(null); atualizar(); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const copiar = (t: string) => { void navigator.clipboard?.writeText(t).then(() => toast.success("Legenda copiada"), () => toast.error("Não deu para copiar: segure o texto da legenda e copie")); };
  // Um toque = uma ação (16/11: copiar a legenda e abrir o menu no mesmo toque fazia o iPhone bloquear o menu do vídeo sem avisar).
  const [falhaShare, setFalhaShare] = useState("");
  const compartilhar = (f: File, oQue: string) => {
    setFalhaShare("");
    if (!podeCompartilhar(f)) { setFalhaShare(`Este navegador não deixa enviar ${oQue} para outro app. Abra o painel no Safari (iPhone) ou no Chrome (Android), ou baixe e envie pela galeria.`); baixarArquivo(f); return; }
    navigator.share({ files: [f] }).catch((e: any) => { if (e?.name !== "AbortError") setFalhaShare(`O celular não abriu o menu para ${oQue} (${e?.name || "erro"}). Toque de novo; se repetir, baixe e envie pela galeria.`); });
  };
  const abrirInstagram = () => { if (arq) compartilhar(arq.video, "o vídeo"); };
  const salvarCapa = () => { if (arq?.capa) compartilhar(arq.capa, "a capa"); };
  if (d.state === "fechado" && !postado) return null;
  if (postado && !modoApp) return null; // saiu pelo publicador: nada a fazer aqui
  return <section aria-label="Postar pelo app" className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 p-3 text-sm">
    <p className="font-semibold">Postar pelo app do Instagram (música viral)</p>
    {postado ? <p className="rounded-md bg-emerald-50 p-2 text-emerald-800">✅ Postado pelo app{d.igMediaId ? ": o painel achou o Reels na conta." : ". O painel ainda procura o post pela legenda para guardar o link."}</p>
    : !modoApp ? <>
      <p className="text-xs text-slate-600">Para usar uma música em alta do Instagram e escolher o trecho, poste pelo app no celular. O card sai do publicador automático (não sai em dobro) e o painel marca como postado sozinho quando achar o Reels na conta pela legenda.</p>
      <Button size="sm" variant="outline" disabled={preparar.isPending || !d.videos?.length} onClick={() => { if (window.confirm("Postar este Reels pelo app? O publicador automático deixa de pegar este card.")) preparar.mutate(); }}>
        {preparar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "📱 Postar pelo app"}</Button>
    </> : <>
      <p className="rounded-md bg-blue-50 p-2 text-xs text-blue-900">Aguardando você postar pelo app. Quando o Reels aparecer na conta, o painel marca como postado sozinho (ele confere quando você volta para esta tela).</p>
      {!arq ? <Button size="sm" disabled={preparar.isPending} onClick={() => preparar.mutate()}>{preparar.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Baixando vídeo e capa…</> : "Preparar no celular (vídeo, capa e legenda)"}</Button>
      : <ol className="flex flex-col gap-2">
        <li className="flex flex-wrap items-center gap-2"><b>1.</b>{arq.capa ? <><Button size="sm" variant="outline" onClick={salvarCapa}>Salvar a capa</Button><span className="text-xs text-slate-500">no menu, toque em "Salvar imagem"</span></> : <span className="text-xs text-slate-500">O card não tem capa: escolha um quadro do vídeo no app.</span>}</li>
        <li className="flex flex-wrap items-center gap-2"><b>2.</b><Button size="sm" variant="outline" onClick={() => copiar(arq.legenda)}>Copiar a legenda</Button></li>
        <li className="flex flex-wrap items-center gap-2"><b>3.</b><Button size="sm" onClick={abrirInstagram}>Enviar o vídeo para o Instagram</Button><span className="text-xs text-slate-500">no menu, toque em <b>Instagram</b> e depois em <b>Reels</b> (ou "Salvar vídeo" para mandar pela galeria)</span></li>
        <li className="text-xs text-slate-600"><b>4.</b> O vídeo abre no editor de Reels. Adicione a música e o trecho, em <b>Editar capa</b> pegue a capa da galeria, cole a legenda e publique.</li>
        <li className="text-xs text-slate-500">Vídeo de {(arq.video.size / 1048576).toFixed(1).replace(".", ",")} MB pronto no celular.</li>
      </ol>}
      {falhaShare && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">{falhaShare}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button size="sm" variant="outline" disabled={jaPostei.isPending} onClick={() => jaPostei.mutate()}>{jaPostei.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Já postei"}</Button>
        <Button size="sm" variant="ghost" disabled={voltar.isPending} onClick={() => { if (window.confirm("Você NÃO postou este Reels pelo app? Se já postou, cancele e use \"Já postei\" (senão ele sai em dobro). Voltar o card para aprovar?")) voltar.mutate(); }}>Voltar para o publicador</Button>
      </div>
    </>}
  </section>;
}
// Capa do Reels: ver, ajustar o enquadramento (o navegador gera o JPEG novo; o servidor troca o arquivo), aprovar ou pedir correção só da capa.
function CapaReel({ d }: { d: Detalhe }) {
  const qc = useQueryClient();
  const [modo, setModo] = useState<"" | "ajustar" | "corrigir">("");
  const [texto, setTexto] = useState("");
  const [zoom, setZoom] = useState(1), [x, setX] = useState(0), [y, setY] = useState(0);
  const feito = (m: string) => { toast.success(m); setModo(""); setTexto(""); qc.invalidateQueries({ queryKey: ["central-marketing"] }); };
  const erro = (e: Error) => toast.error(msgErro(e));
  const aprovar = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/capa/${d.id}/aprovar`, { method: "POST" }), onSuccess: () => feito("Capa aprovada"), onError: erro });
  const corrigir = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/capa/${d.id}/corrigir`, { method: "POST", body: JSON.stringify({ texto }) }), onSuccess: () => feito("Correção da capa enviada"), onError: erro });
  const salvar = useMutation({ mutationFn: async () => {
      const img = new Image(); img.crossOrigin = "anonymous";
      await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("Não consegui abrir a imagem da capa.")); img.src = d.capa!; });
      const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1920;
      const g = cv.getContext("2d")!; g.fillStyle = "#0A1F5C"; g.fillRect(0, 0, 1080, 1920);
      const esc = Math.max(1080 / img.width, 1920 / img.height) * zoom, w = img.width * esc, h = img.height * esc;
      g.drawImage(img, (1080 - w) / 2 + (x / 100) * 1080, (1920 - h) / 2 + (y / 100) * 1920, w, h);
      return apiRequest(`/api/central-marketing/capa/${d.id}/enquadrar`, { method: "POST", body: JSON.stringify({ imagem: cv.toDataURL("image/jpeg", 0.9) }) });
    }, onSuccess: () => { setZoom(1); setX(0); setY(0); feito("Capa salva. A antiga saiu; aprove de novo."); }, onError: erro });
  const arquivo = useRef<HTMLInputElement>(null);
  const enviar = useMutation({ mutationFn: async (f: File) => {
      const c = await capaParaJpeg(f);
      await apiRequest(`/api/central-marketing/capa/${d.id}/enviar`, { method: "POST", body: JSON.stringify({ imagem: c.imagem }) });
      return c.cortou;
    }, onSuccess: (cortou) => feito(cortou ? "Capa enviada. Ela não era 9:16 e foi cortada: confira em Ajustar e aprove." : "Capa enviada. Confira e aprove."), onError: erro });
  // O pedido de correção da capa fica nos comentários do card (mesma leitura do histórico).
  const hist = useQuery<Historico>({ queryKey: ["central-marketing", "historico", d.id], queryFn: () => apiRequest(`/api/central-marketing/card/${d.id}/historico`, { noCache: true }) as Promise<Historico>, enabled: Boolean(d.capaCorrecao), retry: tentarSeOcupado, retryDelay: esperaOcupado, staleTime: 30_000 });
  const pedidoCapa = [...(hist.data?.eventos || [])].reverse().find((e) => e.texto.startsWith("Capa: correção"))?.texto.replace(/^Capa: correção pedida pela Central(?: \([^)]*\))?:\s*/, "") || "";
  const enviavel = Boolean(d.videos?.length) && d.state !== "postado";
  const botaoEnviar = enviavel && <><input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Arquivo da capa" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) enviar.mutate(f); }} />
    <Button variant="outline" size="sm" disabled={enviar.isPending} onClick={() => arquivo.current?.click()}>{enviar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : d.capa ? "Trocar capa" : "Enviar capa"}</Button></>;
  const pedidoAberto = d.capaCorrecao && <p role="status" className="rounded-md bg-red-50 p-2 text-sm font-semibold text-red-700 [overflow-wrap:anywhere]">Correção da capa em aberto{pedidoCapa ? `: ${pedidoCapa}` : "."}</p>;
  if (!d.capa) return <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><p>{d.videos?.length ? "Reels sem capa do editor. Aprovar é possível; sem capa a Meta usa um quadro do vídeo." : "Reels ainda sem vídeo. A capa só pode ser enviada depois do vídeo."}</p>{pedidoAberto}{botaoEnviar}</div>;
  return <section aria-label="Capa do Reels" className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 p-3">
    <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">Capa do Reels
      <span className={`rounded-full px-2 py-0.5 text-xs ${d.capaAprovada ? "bg-emerald-100 text-emerald-800" : d.capaCorrecao ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{d.capaAprovada ? "aprovada" : d.capaCorrecao ? "correção pedida" : "falta aprovar"}</span></p>
    <div className="relative mx-auto aspect-[9/16] w-40 overflow-hidden rounded-lg bg-[#0A1F5C]">
      <img src={d.capa} alt="Capa do Reels" className="absolute h-full w-full object-cover" style={{ transform: `translate(${x}%, ${y}%) scale(${zoom})` }} />
      {/* faixa que o perfil e o feed mostram (capa_reel.py: y 285 a 1635) */}
      <i className="pointer-events-none absolute inset-x-0 top-[14.8%] bottom-[14.8%] border-y border-dashed border-white/70" />
    </div>
    {pedidoAberto}
    {d.capaCorrecao && !hist.data?.pendente && <CorrigirAgora id={d.id} largo />}
    <div className="grid grid-cols-2 gap-2 [&>*]:h-auto [&>*]:min-h-9 [&>*]:min-w-0 [&>*]:whitespace-normal [&>*]:px-2 [&>*]:py-2 [&>*]:leading-tight">
      {botaoEnviar}
      <Button variant="outline" size="sm" onClick={() => setModo(modo === "ajustar" ? "" : "ajustar")}>Ajustar</Button>
      <Button variant="outline" size="sm" onClick={() => setModo(modo === "corrigir" ? "" : "corrigir")}>Corrigir capa</Button>
      <Button size="sm" disabled={aprovar.isPending || d.capaAprovada} onClick={() => aprovar.mutate()}>Aprovar capa</Button>
    </div>
    {modo === "ajustar" && <div className="flex flex-col gap-1 text-xs">
      <label>Horizontal<input type="range" min={-30} max={30} value={x} onChange={(e) => setX(Number(e.target.value))} className="w-full" /></label>
      <label>Vertical<input type="range" min={-30} max={30} value={y} onChange={(e) => setY(Number(e.target.value))} className="w-full" /></label>
      <label>Zoom<input type="range" min={1} max={2} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full" /></label>
      <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => { setX(0); setY(0); setZoom(1); }}>Centralizar</Button><Button size="sm" disabled={salvar.isPending} onClick={() => salvar.mutate()}>{salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar enquadramento"}</Button></div>
      <p className="text-slate-500">Move a imagem inteira, com o texto. A linha tracejada é o que o perfil mostra.</p></div>}
    {modo === "corrigir" && <div className="flex flex-col gap-2"><textarea rows={2} aria-label="Correção da capa" value={texto} onChange={(e) => setTexto(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm" placeholder="O que mudar na capa" /><Button size="sm" disabled={corrigir.isPending || texto.trim().length < 3} onClick={() => corrigir.mutate()}>Enviar só para a capa</Button></div>}
  </section>;
}

// Trocar data sem tentar na sorte (Kaue, 06/11): grade dos próximos 14 dias, o que ocupa cada horário e a sugestão já preenchida.
type Agenda = { formato: CardMkt["formato"]; slots: Array<{ dia: string; hora: number; passado: boolean; ocupado: { id: string; titulo: string } | null }>; stories: Array<{ dia: string; stories: number }>; sugestao: { dia: string; hora: number } | null };
function AgendaLivre({ id, formato, dia, hora, onEscolher, children }: { id: string; formato: CardMkt["formato"]; dia: string; hora: number | null; onEscolher: (dia: string, hora: number) => void; children: React.ReactNode }) {
  const q = useQuery<Agenda>({ queryKey: ["central-marketing", "agenda", id, formato], queryFn: () => apiRequest(`/api/central-marketing/horarios-livres/${id}?formato=${formato}`, { noCache: true }) as Promise<Agenda>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const preencheu = useRef(false);
  useEffect(() => { if (q.data?.sugestao && !preencheu.current) { preencheu.current = true; onEscolher(q.data.sugestao.dia, q.data.sugestao.hora); } }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const dias = q.data ? [...new Set(q.data.slots.map((x) => x.dia))] : [];
  const horas = q.data ? [...new Set(q.data.slots.map((x) => x.hora))] : [];
  const dlabel = (x: string) => `${WEEKDAY[new Date(x + "T12:00:00Z").getUTCDay()]} ${ddmm(x)}`;
  return <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 p-3">
    {q.isLoading ? <Loading /> : q.isError ? <Erro e={q.error} /> : q.data && <>
      {q.data.sugestao ? <p className="text-sm">Sugestão: <b>{dlabel(q.data.sugestao.dia)} às {q.data.sugestao.hora}h</b> (já preenchida abaixo). Clique em outro horário livre se preferir.</p>
        : <p className="text-sm text-amber-800">Nenhum horário da grade livre nos próximos 14 dias. Escolha dia e hora à mão.</p>}
      {formato === "story" ? <div className="flex flex-wrap gap-1.5">{q.data.stories.slice(0, 7).map((x) => <button key={x.dia} type="button" onClick={() => onEscolher(x.dia, hora ?? 9)} className={`rounded-md border px-2 py-1 text-xs ${dia === x.dia ? "border-blue-600 bg-blue-50 font-semibold" : "border-slate-200"}`}>{dlabel(x.dia)} · {x.stories} stories</button>)}</div>
        : <div className="overflow-x-auto"><table className="text-xs"><thead><tr><th className="pr-2 text-left font-normal text-slate-500">Dia</th>{horas.map((h) => <th key={h} className="px-1 font-normal text-slate-500">{h}h</th>)}</tr></thead>
          <tbody>{dias.map((x) => <tr key={x}><td className="whitespace-nowrap pr-2 text-slate-600">{dlabel(x)}</td>{horas.map((h) => { const sl = q.data!.slots.find((y) => y.dia === x && y.hora === h)!; const sel = dia === x && hora === h;
            return <td key={h} className="p-0.5">{sl.ocupado ? <span title={sl.ocupado.titulo} className="block w-20 truncate rounded bg-slate-100 px-1.5 py-1 text-slate-500">{sl.ocupado.titulo.replace(/^@[^—]+—\s*\d{2}\/\d{2}\s*—\s*/, "")}</span>
              : sl.passado ? <span className="block w-20 rounded px-1.5 py-1 text-center text-slate-300">passou</span>
              : <button type="button" onClick={() => onEscolher(x, h)} className={`block w-20 rounded border px-1.5 py-1 font-semibold ${sel ? "border-blue-600 bg-blue-600 text-white" : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}>livre</button>}</td>; })}</tr>)}</tbody></table>
          <p className="mt-1 text-[11px] text-slate-500">Verde: livre · cinza: já tem post (passe o mouse para ver qual).</p></div>}
    </>}
    <div className="flex flex-wrap items-end gap-2">{children}</div>
  </div>;
}
function AcoesCard({ d, onDone, correcao }: { d: Detalhe; onDone: () => void; correcao?: string }) {
  const qc = useQueryClient();
  const [modo, setModo] = useState<"" | "corrigir" | "horario" | "sugerir" | "descartar">(correcao ? "corrigir" : "");
  const [motivo, setMotivo] = useState("");
  const descartar = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/descartar/${d.id}`, { method: "POST", body: JSON.stringify({ motivo }) }), onSuccess: () => done("Post descartado. Não será publicado."), onError: (e: Error) => toast.error(msgErro(e)) });
  const [texto, setTexto] = useState(correcao || "");
  const corrRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (correcao) corrRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [correcao]);
  const [dia, setDia] = useState(d.day || "");
  // Abre na hora do due; sem due (ou caixinha sem sorteio), nada pré-selecionado. Mudar só o dia mantém os minutos.
  const horaAtual = d.hour ? Number(d.hour.replace(/h.*/, "")) : null, minutoAtual = Number(d.hour?.split("h")[1] || 0);
  const [hora, setHora] = useState<number | null>(horaAtual !== null && horaAtual >= 6 ? horaAtual : null);
  const done = (msg: string) => { toast.success(msg); setModo(""); setTexto(""); qc.invalidateQueries({ queryKey: ["central-marketing"] }); onDone(); };
  const aprovar = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/aprovar/${d.id}`, { method: "POST" }), onSuccess: () => done("Aprovado"), onError: (e: Error) => toast.error(msgErro(e)) });
  const corrigir = useMutation({ mutationFn: (t?: string) => apiRequest(`/api/central-marketing/corrigir/${d.id}`, { method: "POST", body: JSON.stringify({ texto: t ?? texto }) }), onSuccess: () => done("Correção enviada"), onError: (e: Error) => toast.error(msgErro(e)) });
  const horario = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/horario/${d.id}`, { method: "POST", body: JSON.stringify({ dia, hora, minuto: hora === horaAtual ? minutoAtual : 0 }) }), onSuccess: () => done("Horário trocado"), onError: (e: Error) => toast.error(msgErro(e)) });
  const refazer = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/arte/${d.id}/refazer`, { method: "POST" }), onSuccess: () => { toast.success("Pedido enviado ao Mac. O selo sai quando a arte passar."); qc.invalidateQueries({ queryKey: ["central-marketing"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const refazendo = (d.tags || []).includes("refazer-arte-pedido");
  const reprovado = d.checagens.filter((c) => !c.ok);
  const hist = useHistorico(d.id);
  const correcoes = useCorrecoes();
  const ultPedido = [...(hist.data?.eventos || [])].reverse().find((e) => e.tipo === "pedido")?.data ?? null;
  const estadoCard = correcoes[d.id];
  const mostraCorrigir = hist.data?.pendente || (estadoCard && !d.capaCorrecao) || (d.capaCorrecao && d.formato !== "reel");
  return <div className="flex min-w-0 flex-col gap-3 break-words [overflow-wrap:anywhere]">
    <SeloSituacao c={d} />
    {mostraCorrigir && <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
      {hist.data?.pendente && <p className="text-slate-700">Você já pediu uma correção neste post. Ela sai sem esperar a revisão geral.</p>}
      <CorrigirAgora id={d.id} pedidoEm={ultPedido} largo />
    </div>}
    <div className="grid grid-cols-2 gap-2 [&>*]:h-auto [&>*]:min-h-9 [&>*]:min-w-0 [&>*]:whitespace-normal [&>*]:px-2 [&>*]:py-2 [&>*]:text-center [&>*]:leading-tight">
      <Button variant="outline" onClick={() => setModo(modo === "corrigir" ? "" : "corrigir")}>Pedir correção</Button>
      <Button variant="outline" onClick={() => setModo(modo === "sugerir" ? "" : "sugerir")}>Revisão geral (IA)</Button>
      <Button variant="outline" onClick={() => setModo(modo === "horario" ? "" : "horario")}>Trocar horário</Button>
      {d.state !== "postado" && d.state !== "fechado" && <Button variant="outline" className="text-red-700" onClick={() => setModo(modo === "descartar" ? "" : "descartar")}>Descartar post</Button>}
      {d.gravar ? <VouGravarBtn id={d.id} feito={d.vouGravar} onDone={onDone} /> : arteTravada(d) ? <Button variant="outline" disabled={refazer.isPending || refazendo} onClick={() => refazer.mutate()}>{refazer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : refazendo ? "Refazendo a arte…" : "Refazer arte"}</Button> : d.state === "revisao" ? <Button disabled={aprovar.isPending} onClick={() => aprovar.mutate()}>{aprovar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aprovar"}</Button>
        : <span className="grid place-items-center rounded-md bg-emerald-50 text-sm font-semibold text-emerald-800">{d.state === "programado" ? "Já agendado" : "Já aprovado"}</span>}
    </div>
    {arteTravada(d) && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700"><SeloArte tags={d.tags} /> <span className="mt-1 block">{refazendo ? "O Mac está refazendo a arte. Se passar na conferência, o selo sai e você pode aprovar." : "Este card não pode ser aprovado nem sai no Instagram enquanto a arte estiver pendente."}</span></p>}
    {d.gravar && <div className="rounded-lg border-2 border-fuchsia-700 bg-fuchsia-50 p-3 text-sm"><p><SeloGravar c={d} /></p>
      <p className="mt-2 text-xs font-semibold text-slate-600">Pergunta para você responder em vídeo</p><p className="text-base font-bold">{d.caixinha?.pergunta || d.title}</p>
      <p className="mt-1 text-xs text-slate-600">{d.gravar === "confirmar" ? "A regra atual do Mercado Livre precisa ser confirmada antes de responder." : "\"Vou gravar\" só anota para você. Nada vai ao Instagram."}</p></div>}
    {modo === "descartar" && <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-red-300 bg-red-50 p-3">
      <label htmlFor="desc" className="text-sm font-semibold">Por que descartar? (obrigatório)</label>
      <textarea id="desc" rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm" placeholder="Ex.: tema repetido, assunto vencido" />
      <p className="text-xs text-slate-600">Sai das filas e não é publicado. O motivo fica para as rotinas de pauta não repetirem.</p>
      <Button variant="destructive" disabled={descartar.isPending || motivo.trim().length < 5} onClick={() => descartar.mutate()}>Descartar</Button></div>}
    {d.formato === "reel" && <CapaReel d={d} />}
    {d.formato === "reel" && <PostarPeloApp d={d} />}
    {modo === "sugerir" && <SugerirCorrecao d={d} enviando={corrigir.isPending} onPedir={(t) => corrigir.mutate(t)} />}
    {modo === "corrigir" && <div ref={corrRef} className={`flex min-w-0 flex-col gap-2 rounded-lg border p-3 ${correcao ? "border-amber-500 bg-amber-50" : "border-slate-200"}`}>
      {correcao && <p className="text-xs font-semibold text-amber-800">Problema já preenchido abaixo. Ajuste se quiser e envie.</p>}
      <label htmlFor="corr" className="text-sm font-semibold">O que precisa mudar?</label>
      <textarea id="corr" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm" placeholder="Ex.: troca a foto do slide 3 e tira a palavra dono da legenda" />
      <p className="text-xs text-slate-500">Vira comentário no card e o card volta para revisão. A revisão de cards corrige e registra o ajuste.</p>
      <Button disabled={corrigir.isPending || texto.trim().length < 3} onClick={() => corrigir.mutate(undefined)}>Enviar correção</Button>
    </div>}
    {modo === "horario" && <AgendaLivre id={d.id} formato={d.formato} dia={dia} hora={hora} onEscolher={(x, h) => { setDia(x); setHora(h); }}>
      <label className="flex flex-col text-sm">Dia<input type="date" value={dia} onChange={(e) => setDia(e.target.value)} className="rounded-md border border-slate-300 p-1.5" /></label>
      <label className="flex flex-col text-sm">Hora<select value={hora ?? ""} onChange={(e) => setHora(Number(e.target.value))} className="rounded-md border border-slate-300 p-1.5"><option value="" disabled>Escolha</option>{Array.from({ length: 18 }, (_, k) => k + 6).map((h) => <option key={h} value={h}>{h}h{h === horaAtual && minutoAtual ? String(minutoAtual).padStart(2, "0") : ""}</option>)}</select></label>
      <Button disabled={horario.isPending || !dia || hora === null} onClick={() => horario.mutate()}>Salvar horário</Button>
    </AgendaLivre>}
    <LegendaENotas d={d} />
    <HistoricoCard id={d.id} />
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">Validador {reprovado.length ? <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{reprovado.length} ponto(s)</span> : <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Tudo certo</span>}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">{d.checagens.map((c) => <p key={c.regra}><span className={c.ok ? "text-emerald-700" : "text-amber-700"}>{c.ok ? "✓" : "!"}</span> <b>{c.regra}</b>{!c.ok && <span className="block pl-4 text-slate-500">{c.detalhe}</span>}</p>)}</CardContent></Card>
    <Card><CardContent className="grid grid-cols-2 gap-2 p-4 text-sm">
      <p><span className="text-slate-500">Quando</span><br /><b>{d.day ? ddmm(d.day) : "—"} {d.hour}</b></p>
      <p><span className="text-slate-500">Formato</span><br /><b>{FORMATO[d.formato]}</b></p>
      {d.caixinha && <div className="col-span-2 rounded-md bg-slate-50 p-2"><span className="text-slate-500">Pergunta</span><br /><b>{d.caixinha.pergunta}</b>
        <span className="mt-1 block text-slate-500">Resposta</span><span className="whitespace-pre-line">{d.caixinha.resposta || "Só a pergunta: o Kaue responde ao vivo."}</span></div>}
      <p><span className="text-slate-500">Funil</span><br /><b>{d.funil || "—"}</b></p>
      <p><span className="text-slate-500">Pilar</span><br /><b>{d.pilar || "—"}</b></p>
      {d.intencao && <p className="col-span-2"><span className="text-slate-500">Intenção</span><br />{d.intencao}</p>}
    </CardContent></Card>
  </div>;
}

// ---- Aba Aprovar: fila de trabalho (Kaue, 31/10) ----
type FilaId = "aprovar" | "corrigidos" | "aguardando" | "agendados" | "publicados";
type TipoFila = "feed" | "reels" | "stories" | "caixinhas";
type ItemFila = CardMkt & { fila: FilaId; tipo: TipoFila; correcoes: number; pendente: boolean; ultimoPedido: string | null; ultimaResposta: string | null; respostaEm: number | null; pedidoEm?: number | null; minutos: number | null; urgencia: "atrasado" | "vermelho" | "amarelo" | "normal"; semHistorico?: "" | "desligado" | "carregando" };
type FilaResp = { itens: ItemFila[]; contagens: Record<FilaId, Record<TipoFila, number>>; geradoEm: number; incompleto?: number };
const FILAS: Array<[FilaId, string]> = [["aprovar", "Para aprovar"], ["corrigidos", "Corrigidos"], ["aguardando", "Aguardando correção"], ["agendados", "Agendados"], ["publicados", "Publicados"]];
// Stories e caixinhas ficam só na aba Stories (Kaue, 01/11).
const TIPOS: Array<[TipoFila, string]> = [["feed", "Feed/Carrossel"], ["reels", "Reels"]];
const TIPOS_PADRAO: TipoFila[] = ["feed", "reels"];
const URG: Record<ItemFila["urgencia"], string> = { atrasado: "bg-red-600 text-white", vermelho: "bg-red-100 text-red-800", amarelo: "bg-amber-100 text-amber-800", normal: "bg-slate-100 text-slate-600" };
function quandoSai(i: ItemFila) {
  if (i.fila === "publicados") return i.day ? ddmm(i.day) : "publicado"; // a hora real está no selo
  if (i.minutos === null) return "sem data";
  const m = i.minutos;
  if (m < 0) return m > -60 ? `atrasado ${-m} min` : m > -1440 ? `atrasado ${Math.round(-m / 60)}h` : `atrasado ${Math.round(-m / 1440)}d`;
  if (m < 60) return `sai em até ${m} min`;
  if (m < 12 * 60) return `sai em até ${Math.round(m / 60)}h`;
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const amanha = new Date(Date.now() + 21 * 3600_000).toISOString().slice(0, 10);
  return i.day === hoje ? `hoje ${i.hour || ""}` : i.day === amanha ? `amanhã ${i.hour || ""}` : `${i.day ? `${WEEKDAY[new Date(i.day + "T12:00:00Z").getUTCDay()]} ${ddmm(i.day)}` : ""} ${i.hour || ""}`;
}
const pausarOutros = (e: React.SyntheticEvent) => { document.querySelectorAll("video").forEach((v) => { if (v !== e.target) v.pause(); }); };
// Portão imagem × frase: só marca, não bloqueia (a revisão completa fica no card).
function SeloPortao({ tags }: { tags?: string[] }) {
  const t = (tags || []).find((x) => x.startsWith("portao-"));
  const m: Record<string, [string, string]> = { "portao-pendente": ["IA revisando", "bg-slate-100 text-slate-600"], "portao-ok": ["IA: ok", "bg-emerald-100 text-emerald-800"], "portao-atencao": ["IA: atenção", "bg-amber-100 text-amber-800"], "portao-problema": ["IA: problema", "bg-red-100 text-red-700"], "portao-erro": ["IA: sem revisão", "bg-slate-100 text-slate-600"] };
  return t && m[t] ? <span className={`rounded-full px-2 py-0.5 font-semibold ${m[t][1]}`}>{m[t][0]}</span> : null;
}

function ItemLinha({ i, ativo, marcado, onMarcar, onOpen }: { i: ItemFila; ativo: boolean; marcado?: boolean; onMarcar?: (v: boolean) => void; onOpen: () => void }) {
  return <div className={`flex flex-wrap items-stretch gap-2 rounded-xl border p-2 ${ativo ? "border-blue-600 bg-blue-50" : i.urgencia === "atrasado" ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}>
    {onMarcar && <label className="flex items-center px-1"><input type="checkbox" aria-label={`Selecionar ${i.title}`} className="h-5 w-5" checked={!!marcado} onChange={(e) => onMarcar(e.target.checked)} /></label>}
    <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 text-left">
      <Miniatura c={i} className="aspect-[4/5] w-14" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${URG[i.urgencia]}`}>{quandoSai(i)}</span>
          <span className="rounded bg-slate-900 px-1.5 py-0.5 font-semibold text-white">{FORMATO[i.formato]}</span>
          <SeloSituacao c={i} /><SeloPortao tags={i.tags} />
          {(i.tags || []).includes("capa-correcao") && <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">Capa: correção em aberto</span>}
          {i.semHistorico ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-500">{i.semHistorico === "carregando" ? "correções: carregando…" : "correções: ?"}</span> : i.correcoes > 0 && <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">{i.correcoes} {i.correcoes === 1 ? "correção" : "correções"}</span>}
          {i.fila === "corrigidos" && <span className="rounded-full bg-emerald-600 px-2 py-0.5 font-semibold text-white">acabou de ser corrigido</span>}
        </div>
        <p className="mt-1 line-clamp-2 text-sm font-semibold leading-tight text-slate-900">{i.title}</p>
        <p className="text-[11px] text-slate-500">{i.fila === "publicados" ? "previsto " : ""}{i.day ? ddmm(i.day) : "—"} {i.hour || ""}</p>
        {i.fila === "corrigidos" && <div className="mt-1 grid gap-1 text-[11px]"><span className="line-clamp-2 rounded bg-amber-50 px-1.5 py-1"><b>Pedido:</b> {i.ultimoPedido}</span><span className="line-clamp-2 rounded bg-emerald-50 px-1.5 py-1"><b>Feito:</b> {i.ultimaResposta}</span></div>}
        {i.fila === "aguardando" && i.ultimoPedido && <span className="mt-1 line-clamp-2 block rounded bg-amber-50 px-1.5 py-1 text-[11px]"><b>Você pediu:</b> {i.ultimoPedido}</span>}
      </div>
    </button>
    {i.fila === "aguardando" && <div className="w-full min-w-0"><CorrigirAgora id={i.id} pedidoEm={i.pedidoEm} largo /></div>}
  </div>;
}
function AprovarView() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const fila = (FILAS.some(([f]) => f === params.get("fila")) ? params.get("fila") : "aprovar") as FilaId;
  const tipos = (params.get("tipo")?.split(",").filter((t) => TIPOS.some(([x]) => x === t)) as TipoFila[] | undefined)?.length ? params.get("tipo")!.split(",") as TipoFila[] : TIPOS_PADRAO;
  const atual = params.get("card");
  // Só um dos dois é montado: montar os dois criava dois players do mesmo Reels.
  const [largo, setLargo] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => { const mq = window.matchMedia("(min-width: 1024px)"); const f = () => setLargo(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, []);
  const [marcados, setMarcados] = useState<string[]>([]);
  const correcoes = useCorrecoes();
  const pedirVarios = usePedirCorrecao(() => setMarcados([]));
  const q = useQuery<FilaResp>({ queryKey: ["central-marketing", "fila"], queryFn: () => apiRequest("/api/central-marketing/fila", { noCache: true }) as Promise<FilaResp>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (qq) => ((qq.state.data as FilaResp | undefined)?.incompleto ? 15_000 : 180_000) });
  const lista = useMemo(() => (q.data?.itens || []).filter((i) => i.fila === fila && tipos.includes(i.tipo)), [q.data, fila, tipos.join(",")]);
  const ir = (mud: Record<string, string | null>) => setParams((p) => { const n = new URLSearchParams(p); for (const [k, v] of Object.entries(mud)) v === null ? n.delete(k) : n.set(k, v); return n; });
  const lote = useMutation({ mutationFn: (ids: string[]) => apiRequest("/api/central-marketing/aprovar-lote", { method: "POST", body: JSON.stringify({ ids }) }) as Promise<{ ok: string[]; falhas: Array<{ id: string; erro: string }> }>,
    onSuccess: (r) => { r.falhas.length ? toast.error(`${r.ok.length} aprovado(s), ${r.falhas.length} falharam. ${r.falhas[0].erro}`) : toast.success(`${r.ok.length} aprovado(s)`); setMarcados([]); qc.invalidateQueries({ queryKey: ["central-marketing"] }); },
    onError: (e: Error) => toast.error(msgErro(e) || "Não foi possível aprovar") });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  // Link antigo para um story na fila: abre na aba certa.
  const storyAntigo = q.data.itens.find((i) => i.id === atual && i.formato === "story");
  if (storyAntigo) return <Navigate to={abrirCard(storyAntigo)} replace />;
  const cont = (f: FilaId) => tipos.reduce((s, t) => s + (q.data!.contagens[f]?.[t] || 0), 0);
  const idx = lista.findIndex((i) => i.id === atual);
  const proximo = () => { const n = lista[idx + 1] || lista[idx - 1]; ir({ card: n && n.id !== atual ? n.id : null }); };
  const loteOk = fila === "aprovar" || fila === "corrigidos";
  const selCorrigir = fila === "aguardando";
  const corrigiveis = lista.filter((i) => !ativoCorrecao(correcoes[i.id]));
  const togTipo = (t: TipoFila) => { const n = tipos.includes(t) ? tipos.filter((x) => x !== t) : [...tipos, t]; ir({ tipo: n.length ? n.join(",") : null, card: null }); setMarcados([]); };
  const aprovaveis = lista.filter((i) => !i.gravar && !arteTravada(i));
  const atrasados = aprovaveis.filter((i) => i.urgencia === "atrasado").length;
  return <div className="flex flex-col gap-3">
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist">{FILAS.map(([f, label]) => <button key={f} type="button" role="tab" aria-selected={f === fila}
      onClick={() => { ir({ fila: f, card: null }); setMarcados([]); }} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold ${f === fila ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>
      {label}<span className={`rounded-full px-1.5 text-xs ${f === fila ? "bg-white/20" : f === "corrigidos" && cont(f) ? "bg-emerald-600 text-white" : "bg-white"}`}>{cont(f)}</span></button>)}</div>
    <div className="flex flex-wrap gap-1.5">{TIPOS.map(([t, label]) => <button key={t} type="button" aria-pressed={tipos.includes(t)} onClick={() => togTipo(t)}
      className={`rounded-full border px-3 py-1 text-xs font-semibold ${tipos.includes(t) ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-600"}`}>{label} · {q.data!.contagens[fila]?.[t] || 0}</button>)}</div>
        {atrasados > 0 && fila !== "publicados" && fila !== "agendados" && <p className="rounded-lg bg-red-600 p-2.5 text-sm font-semibold text-white">{atrasados} já passou do horário e ainda não foi aprovado. Estão no topo.</p>}
    {loteOk && lista.length > 1 && <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button size="sm" variant="outline" onClick={() => setMarcados(marcados.length === aprovaveis.length ? [] : aprovaveis.map((i) => i.id))}>{marcados.length === aprovaveis.length && aprovaveis.length > 0 ? "Limpar seleção" : "Selecionar todos"}</Button>
      {marcados.length > 0 && <Button size="sm" disabled={lote.isPending} onClick={() => { if (window.confirm(`Aprovar ${marcados.length} card(s) selecionado(s)? Eles saem no horário marcado.`)) lote.mutate(marcados); }}>{lote.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Aprovar ${marcados.length} selecionado(s)`}</Button>}
    </div>}
    {selCorrigir && lista.length > 1 && <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button size="sm" variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={() => setMarcados(marcados.length ? [] : corrigiveis.slice(0, 10).map((i) => i.id))}>{marcados.length ? "Limpar seleção" : corrigiveis.length > 10 ? "Selecionar os 10 primeiros" : "Selecionar todos"}</Button>
      {marcados.length > 0 && <Button size="sm" className="h-auto min-h-9 whitespace-normal" disabled={pedirVarios.isPending} onClick={() => pedirVarios.mutate(marcados)}>{pedirVarios.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Corrigir selecionados (${marcados.length})`}</Button>}
    </div>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">{lista.length ? lista.map((i) => <ItemLinha key={i.id} i={i} ativo={i.id === atual} onOpen={() => ir({ card: i.id === atual ? null : i.id })}
        marcado={marcados.includes(i.id)} onMarcar={selCorrigir ? (ativoCorrecao(correcoes[i.id]) ? undefined : (v) => { if (v && marcados.length >= 10) { toast.error("Selecione no máximo 10 por vez."); return; } setMarcados(v ? [...marcados, i.id] : marcados.filter((x) => x !== i.id)); }) : loteOk && !i.gravar && !arteTravada(i) ? (v) => setMarcados(v ? [...marcados, i.id] : marcados.filter((x) => x !== i.id)) : undefined} />)
        : <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">Nada aqui {tipos.length < TIPOS.length ? "com esse filtro" : ""}. {fila === "aprovar" ? "Tudo em dia." : ""}</p>}</div>
      <div className="hidden lg:block">{largo && atual && lista.some((i) => i.id === atual) ? <PainelCard id={atual} onDone={proximo} /> : <p className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">Toque num item para ver a prévia, o histórico de correções e aprovar.</p>}</div>
    </div>
    {!largo && atual && lista.some((i) => i.id === atual) && <div className="lg:hidden"><CardModalFila id={atual} onClose={() => ir({ card: null })} onDone={proximo} pos={`${idx + 1} de ${lista.length}`} /></div>}
  </div>;
}
function PainelCard({ id, onDone }: { id: string; onDone: () => void }) {
  const det = useDetalhe(id);
  if (det.isLoading) return <Loading />;
  if (!det.data) return <Erro e={det.error} />;
  return <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
    <Telefone key={det.data.id} d={det.data} />
    <AcoesCard key={det.data.id} d={det.data} onDone={onDone} />
  </div>;
}
function CardModalFila({ id, onClose, onDone, pos }: { id: string; onClose: () => void; onDone: () => void; pos: string }) {
  return <div className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-black/70 p-2" onClick={onClose}>
    <div className="mx-auto flex w-full min-w-0 overflow-x-hidden break-words [overflow-wrap:anywhere] max-w-xl flex-col gap-3 rounded-2xl bg-white p-3" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-600">{pos}</span><Button variant="ghost" size="sm" onClick={onClose}>Fechar</Button></div>
      <PainelCard id={id} onDone={onDone} />
    </div>
  </div>;
}

// ---- Stories: a sequência do dia em prévia 9:16 (Kaue, 31/10) ----
type StoriesDia = { dia: string; meta: number; stories: CardMkt[]; previstos: number; aprovados: number; revisao: number; caixinhas?: { total: number; revisao: number; aprovadas: number } };
const ehCaixinha = (c: CardMkt) => c.tipoStory === "Caixinha";
function AprovarTodas({ ids }: { ids: string[] }) {
  const qc = useQueryClient();
  // Rota de aprovação em lote do servidor (até 30 por chamada; acima disso vai em partes).
  const m = useMutation({ mutationFn: async () => {
      const r = { ok: [] as string[], falhas: [] as Array<{ id: string; erro: string }> };
      for (let i = 0; i < ids.length; i += 30) {
        const p = await apiRequest("/api/central-marketing/aprovar-lote", { method: "POST", body: JSON.stringify({ ids: ids.slice(i, i + 30) }) }) as { ok: string[]; falhas: Array<{ id: string; erro: string }> };
        r.ok.push(...p.ok); r.falhas.push(...p.falhas);
      }
      return r;
    },
    onSuccess: (r) => { r.falhas.length ? toast.error(`${r.ok.length} caixinha(s) aprovada(s), ${r.falhas.length} falharam. ${r.falhas[0].erro}`) : toast.success(`${r.ok.length} caixinha(s) aprovada(s)`); qc.invalidateQueries({ queryKey: ["central-marketing"] }); },
    onError: (e: Error) => { toast.error(msgErro(e) || "Não foi possível aprovar todas"); qc.invalidateQueries({ queryKey: ["central-marketing"] }); } });
  if (!ids.length) return null;
  return <Button size="sm" disabled={m.isPending} onClick={() => { if (window.confirm(`Aprovar as ${ids.length} caixinhas em revisão deste dia?`)) m.mutate(); }}>{m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Aprovar as ${ids.length} em revisão`}</Button>;
}
const somaDia = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
function useDetalhe(id: string | null) {
  return useQuery<Detalhe>({ queryKey: ["central-marketing", "card", id], queryFn: () => apiRequest(`/api/central-marketing/card/${id}`, { noCache: true }) as Promise<Detalhe>, enabled: Boolean(id), retry: tentarSeOcupado, retryDelay: esperaOcupado, staleTime: 60_000 });
}
function MidiaStory({ img, video, titulo, grande }: { img: string | null; video: string | null; titulo: string; grande?: boolean }) {
  if (video) return <video src={video} poster={img || undefined} className="h-full w-full object-cover" muted={!grande} controls={grande} playsInline loop={!grande} preload="metadata" />;
  if (img) return <img src={img} alt={titulo} loading="lazy" className="h-full w-full object-cover" />;
  return <div className="flex h-full flex-col justify-end gap-1 bg-blue-700 p-3 text-white"><b className="text-sm leading-tight">{titulo}</b><span className="text-[10px] opacity-70">Sem mídia anexada no card</span></div>;
}
function StoryThumb({ c, n, onOpen }: { c: CardMkt; n: number; onOpen: () => void }) {
  const det = useDetalhe(c.id);
  const texto = det.data?.legenda || det.data?.slides[0] || "";
  return <button type="button" onClick={onOpen} className="flex w-[46%] shrink-0 flex-col gap-1.5 text-left sm:w-40">
    <div className={`relative aspect-[9/16] w-full overflow-hidden rounded-xl border-4 ${COR[c.state][1].split(" ")[0]} bg-slate-100`}>
      <MidiaStory img={det.data?.imagens[0] || c.thumb} video={null} titulo={c.title} />
      <span className="absolute left-1.5 top-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white">{n} · {c.hour || "—"}</span>
    </div>
    <span className="flex flex-wrap items-center gap-1 text-[11px]"><b className="rounded bg-slate-900 px-1.5 py-0.5 text-white">{c.tipoStory || "Story"}</b>{c.gravar ? <SeloGravar c={c} /> : <SeloSituacao c={c} />}</span>
    <span className="text-xs font-semibold leading-tight text-slate-800">{c.title}</span>
    {texto && <span className="line-clamp-3 text-[11px] leading-snug text-slate-500">{texto}</span>}
  </button>;
}
function PerguntaGravar({ c, onOpen }: { c: CardMkt; onOpen: () => void }) {
  const qc = useQueryClient();
  const det = useDetalhe(c.id);
  const atualizar = () => qc.invalidateQueries({ queryKey: ["central-marketing"] });
  const desfazer = () => apiRequest(`/api/central-marketing/gravei/${c.id}/desfazer`, { method: "POST" }).then(() => { toast.success("Voltou para a lista."); atualizar(); }).catch((e: Error) => toast.error(msgErro(e)));
  const gravei = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/gravei/${c.id}`, { method: "POST" }),
    onSuccess: () => { toast.success("Marcada como gravada.", { action: { label: "Desfazer", onClick: () => void desfazer() } }); atualizar(); }, onError: (e: Error) => toast.error(msgErro(e)) });
  return <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-2">
    <button type="button" onClick={onOpen} className="min-w-[60%] flex-1 text-left [overflow-wrap:anywhere]"><span className="block text-sm font-semibold leading-tight">{det.data?.caixinha?.pergunta || c.title}</span>{c.gravar === "confirmar" && <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">Regra a confirmar</span>}</button>
    <div className="flex flex-wrap gap-2">
      {!c.vouGravar && <VouGravarBtn id={c.id} />}
      <Button size="sm" variant="outline" disabled={gravei.isPending} onClick={() => gravei.mutate()}>{gravei.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Já gravei"}</Button>
    </div>
  </div>;
}
function useFilaCaixinhas() {
  return useQuery<FilaCx>({ queryKey: ["central-marketing", "caixinhas-fila"], queryFn: () => apiRequest("/api/central-marketing/caixinhas/fila", { noCache: true }) as Promise<FilaCx>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (qq) => (["pedido", "andamento"].includes((qq.state.data as FilaCx | undefined)?.gerar?.estado || "") ? 20_000 : 120_000) });
}
// Lista única, independente do dia: tudo o que ele escolheu gravar acumula aqui até marcar "Já gravei".
function ParaGravar({ onOpen, onGerar }: { onOpen: (id: string) => void; onGerar: () => void }) {
  const qc = useQueryClient();
  const q = useFilaCaixinhas();
  const desfazer = useMutation({ mutationFn: (id: string) => apiRequest(`/api/central-marketing/gravei/${id}/desfazer`, { method: "POST" }), onSuccess: () => { toast.success("Voltou para a lista."); qc.invalidateQueries({ queryKey: ["central-marketing"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const vou = q.data.gravar.filter((c) => c.vouGravar), sugestoes = q.data.gravar.filter((c) => !c.vouGravar), gravados = q.data.gravados || [];
  return <section className="flex flex-col gap-3 rounded-xl border-2 border-fuchsia-700 bg-fuchsia-50/50 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h2 className="text-lg font-bold text-slate-900">Para você gravar</h2>
      <p className="text-xs text-slate-600">Vale para qualquer dia. Nada aqui é publicado: leia a pergunta e responda em vídeo.</p></div>
      <Button size="sm" variant="outline" onClick={onGerar}>Gerar mais perguntas</Button></div>
    <div className="flex flex-col gap-2"><b className="text-sm">Vou gravar ({vou.length})</b>
      {vou.length ? vou.map((c) => <PerguntaGravar key={c.id} c={c} onOpen={() => onOpen(c.id)} />) : <p className="text-sm text-slate-500">Nada escolhido ainda.</p>}</div>
    <div className="flex flex-col gap-2"><b className="text-sm">Sugestões ({sugestoes.length})</b>
      {sugestoes.length ? sugestoes.map((c) => <PerguntaGravar key={c.id} c={c} onOpen={() => onOpen(c.id)} />) : <p className="text-sm text-slate-500">Sem sugestões. Use "Gerar mais perguntas".</p>}</div>
    {gravados.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-semibold text-slate-600">Já gravadas ({gravados.length})</summary>
      <div className="mt-2 flex flex-col gap-1">{gravados.map((c) => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-2"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{c.title}</span><Button size="sm" variant="ghost" disabled={desfazer.isPending} onClick={() => desfazer.mutate(c.id)}>Desfazer</Button></div>)}</div></details>}
  </section>;
}
function StoriesView() {
  const [params, setParams] = useSearchParams();
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(params.get("dia") || "") ? params.get("dia")! : hoje;
  const aberto = params.get("story");
  const ir = (p: Record<string, string>) => setParams(p, { replace: true });
  const q = useQuery<StoriesDia>({ queryKey: ["central-marketing", "stories", dia], queryFn: () => apiRequest(`/api/central-marketing/stories?dia=${dia}`, { noCache: true }) as Promise<StoriesDia>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const det = useDetalhe(aberto);
  const todos = q.data?.stories || [];
  const [modoGerar, setModoGerar] = useState<ModoGerar>("publicar");
  const caixinhas = todos.filter((c) => ehCaixinha(c) && !c.gravar), outros = todos.filter((c) => !ehCaixinha(c) && !c.gravar);
  const lista = [...outros, ...caixinhas];
  const irParaGerar = () => { setModoGerar("gravar"); document.getElementById("gerar-caixinhas")?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const idx = lista.findIndex((c) => c.id === aberto);
  const label = `${WEEKDAY[new Date(dia + "T12:00:00Z").getUTCDay()]} ${ddmm(dia)}${dia === hoje ? " · hoje" : ""}`;
  const fechar = () => ir({ dia });
  return <div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" aria-label="Dia anterior" onClick={() => ir({ dia: somaDia(dia, -1) })}>‹</Button>
      <span className="min-w-[120px] text-center text-base font-bold">{label}</span>
      <Button variant="outline" size="sm" aria-label="Dia seguinte" onClick={() => ir({ dia: somaDia(dia, 1) })}>›</Button>
      {dia !== hoje && <Button variant="ghost" size="sm" onClick={() => ir({})}>Hoje</Button>}
    </div>
    <ParaGravar onOpen={(id) => ir({ dia, story: id })} onGerar={irParaGerar} />
    <section className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <b className="text-base">Frase da caixinha</b>
      <p className="text-xs text-slate-500">{AVISO_FRASE}</p>
      <CaixinhaControle key={dia} dia={dia} hoje={hoje} />
    </section>
    {q.isLoading ? <Loading /> : q.isError || !q.data ? <Erro e={q.error} /> : <>
      <div className="grid grid-cols-2 gap-2 sm:max-w-md">
        <div className={`rounded-lg p-3 ${q.data.previstos >= q.data.meta ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}><p className="text-2xl font-bold">{q.data.previstos} de {q.data.meta}</p><p className="text-xs">stories previstos (meta diária)</p></div>
        <div className="rounded-lg bg-slate-50 p-3"><p className="text-2xl font-bold">{q.data.aprovados}</p><p className="text-xs text-slate-600">aprovados{q.data.revisao ? ` · ${q.data.revisao} aguardam você` : ""}</p></div>
      </div>
      {outros.length ? <div className="flex flex-wrap gap-3">{outros.map((c, i) => <StoryThumb key={c.id} c={c} n={i + 1} onOpen={() => ir({ dia, story: c.id })} />)}</div>
        : !caixinhas.length && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Nenhum card de story com data para esse dia.</p>}
      {caixinhas.length > 0 && <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-base">Caixinhas do dia ({caixinhas.length})</b>
          <p className="text-xs text-slate-500">{caixinhas.filter((c) => c.state === "revisao").length} em revisão · {caixinhas.filter((c) => ["aprovado", "programado", "postado"].includes(c.state)).length} aprovadas. Abra uma para ver pergunta, resposta e o histórico, aprovar ou pedir correção.</p></div>
          <AprovarTodas ids={caixinhas.filter((c) => c.state === "revisao" && !arteTravada(c)).map((c) => c.id)} /></div>
        <div className="flex flex-wrap gap-3">{caixinhas.map((c, i) => <StoryThumb key={c.id} c={c} n={outros.length + i + 1} onOpen={() => ir({ dia, story: c.id })} />)}</div>
      </section>}
    </>}
    <CaixinhasFila hoje={hoje} modo={modoGerar} setModo={setModoGerar} />
    {aberto && <div className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-black/70 p-3 sm:p-6" onClick={fechar}>
      <div className="mx-auto flex w-full min-w-0 overflow-x-hidden break-words [overflow-wrap:anywhere] max-w-3xl flex-col gap-3 rounded-2xl bg-white p-3 sm:p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" disabled={idx <= 0} onClick={() => ir({ dia, story: lista[idx - 1].id })}>‹</Button>
          <span className="text-sm font-semibold">{idx >= 0 ? `Story ${idx + 1} de ${lista.length}` : "Story"}</span>
          <Button variant="outline" size="sm" disabled={idx < 0 || idx >= lista.length - 1} onClick={() => ir({ dia, story: lista[idx + 1].id })}>›</Button>
          <Button variant="ghost" size="sm" onClick={fechar}>Fechar</Button>
        </div>
        {det.isLoading ? <Loading /> : !det.data ? <Erro e={det.error} /> : <div className="grid gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
          <div className="flex flex-col gap-2">
            <div className="mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-2xl bg-slate-100"><MidiaStory grande img={det.data.imagens[0] || null} video={det.data.videos?.[0] || null} titulo={det.data.title} /></div>
            {det.data.imagens.length > 1 && <div className="flex gap-1 overflow-x-auto">{det.data.imagens.slice(1).map((u) => <img key={u} src={u} alt="" className="h-20 rounded" />)}</div>}
            <p className="whitespace-pre-line text-[13px] leading-snug">{det.data.legenda || det.data.slides.join("\n") || "(sem texto no card)"}</p>
          </div>
          <AcoesCard key={det.data.id} d={det.data} onDone={() => { const n = idx >= 0 ? lista[idx + 1] : null; ir(n ? { dia, story: n.id } : { dia }); }} />
        </div>}
      </div>
    </div>}
  </div>;
}

// Cores do calendário (Kaue, 31/10): aprovado verde, revisão amarelo, postado azul, stand-by cinza, horário vazio vermelho.
const COR: Record<State, [string, string]> = {
  aprovado: ["Aprovado", "border-emerald-600 bg-emerald-50"], programado: ["Aprovado", "border-emerald-600 bg-emerald-50"],
  revisao: ["Em revisão", "border-amber-500 bg-amber-50"], postado: ["Postado", "border-blue-600 bg-blue-50"],
  standby: ["Stand-by", "border-slate-400 bg-slate-100"], fechado: ["Fechado", "border-slate-300 bg-slate-50"],
};
const GRADE = [10, 12, 18];
// Horários do feed vêm dos Ajustes (Kaue, 06/11); até carregar, a grade padrão.
function useHorasFeed() {
  const q = useQuery<{ regras: { horas_feed?: number[] } }>({ queryKey: ["central-marketing", "config"], queryFn: () => apiRequest("/api/central-marketing/config", { noCache: true }) as Promise<{ regras: { horas_feed?: number[] } }>, staleTime: 60_000 });
  return q.data?.regras?.horas_feed?.length ? q.data.regras.horas_feed : GRADE;
}
// Calendário: o que não vai sair não pode ficar verde. Problema de data manda na cor; o resto segue o status.
const corCard = (c: CardMkt) => c.situacao?.nivel === "critico" ? "border-red-600 bg-red-50" : c.situacao?.nivel === "atencao" ? "border-orange-500 bg-orange-50" : COR[c.state][1];
const temProblema = (c: CardMkt) => c.situacao?.nivel === "critico" || c.situacao?.nivel === "atencao";
const horaDe = (c: CardMkt) => (c.due ? new Date(c.due - 3 * 3600_000).getUTCHours() : null);

function CardCal({ c }: { c: CardMkt }) {
  const [, setParams] = useSearchParams();
  return <button type="button" onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set("card", c.id); return n; })} className={`flex w-full gap-2 rounded-md border-l-4 p-2 text-left text-xs hover:opacity-80 ${corCard(c)}`}>
    <Miniatura c={c} className="h-12 w-10" />
    <span className="min-w-0"><b className="block">{c.hour} {FORMATO[c.formato]}</b><span className="block text-slate-700">{c.title}</span><SeloSituacao c={c} /></span></button>;
}
// Card ampliado do Calendário: prévia, ações (aprovar / corrigir / horário) e histórico de correções.
function CardModal({ id, onClose, correcao }: { id: string; onClose: () => void; correcao?: string }) {
  const det = useDetalhe(id);
  return <div className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-black/70 p-3 sm:p-6" onClick={onClose}>
    <div className="mx-auto flex w-full min-w-0 overflow-x-hidden break-words [overflow-wrap:anywhere] max-w-3xl flex-col gap-3 rounded-2xl bg-white p-3 sm:p-5" onClick={(e) => e.stopPropagation()}>
      <div className="flex justify-end"><Button variant="ghost" size="sm" onClick={onClose}>Fechar</Button></div>
      {det.isLoading ? <Loading /> : !det.data ? <Erro e={det.error} /> : <div className="grid gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
        {det.data.formato === "story" ? <div className="flex flex-col gap-2"><div className="mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-2xl bg-slate-100"><MidiaStory grande img={det.data.imagens[0] || null} video={det.data.videos?.[0] || null} titulo={det.data.title} /></div>
          <p className="whitespace-pre-line text-[13px] leading-snug">{det.data.legenda || "(sem texto no card)"}</p></div> : <Telefone d={det.data} />}
        <AcoesCard key={det.data.id} d={det.data} onDone={onClose} correcao={correcao} />
      </div>}
    </div>
  </div>;
}
function Vazio({ hora }: { hora: number }) {
  return <div className="rounded-md border-l-4 border-red-600 bg-red-50 p-2 text-xs font-semibold text-red-700">{hora}h · Falta post</div>;
}
function Dia({ d, cards, hoje }: { d: string; cards: CardMkt[]; hoje: string }) {
  const horas = useHorasFeed();
  const ativos = cards.filter((c) => c.state !== "standby" && c.state !== "fechado");
  const faltam = d >= hoje ? horas.filter((h) => !ativos.some((c) => horaDe(c) === h)) : [];
  const itens: Array<[number, JSX.Element]> = [...cards.map((c) => [horaDe(c) ?? 99, <CardCal key={c.id} c={c} />] as [number, JSX.Element]), ...faltam.map((h) => [h, <Vazio key={`v${h}`} hora={h} />] as [number, JSX.Element])];
  return <div className="flex flex-col gap-2">{itens.sort((x, y) => x[0] - y[0]).map(([, el]) => el)}{!itens.length && <span className="text-xs text-slate-400">Sem cards</span>}</div>;
}

function CalendarioView() {
  const GRADE = useHorasFeed();
  const [params, setParams] = useSearchParams();
  const aberto = params.get("card");
  const [modo, setModo] = useState<"mes" | "semana" | "dia">("semana");
  const [offset, setOffset] = useState(0);
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const de = useMemo(() => { const d = new Date(Date.now() - 3 * 3600_000);
    if (modo === "dia") d.setUTCDate(d.getUTCDate() + offset);
    else if (modo === "mes") { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + offset); d.setUTCDate(1 - ((d.getUTCDay() + 6) % 7)); }
    else d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + offset * 7);
    return d.toISOString().slice(0, 10); }, [offset, modo]);
  const n = modo === "dia" ? 1 : modo === "mes" ? 42 : 7;
  const mesAlvo = modo === "mes" ? new Date(Date.parse(de) + 10 * 86400000).toISOString().slice(0, 7) : "";
  const q = useQuery<{ cards: CardMkt[] }>({ queryKey: ["central-marketing", "semana", de, n], queryFn: () => apiRequest(`/api/central-marketing/semana?de=${de}&dias=${n}`, { noCache: true }) as Promise<{ cards: CardMkt[] }>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const days = Array.from({ length: n }, (_, i) => new Date(Date.parse(de) + i * 86400000).toISOString().slice(0, 10));
  const cards = (q.data?.cards || []).filter((c) => c.formato !== "story" && (!mesAlvo || (c.day || "").startsWith(mesAlvo))); // stories ficam só na aba Stories
  const previstos = cards.filter((c) => c.state !== "standby" && c.state !== "fechado");
  const ok = previstos.filter((c) => c.state !== "revisao" && !temProblema(c)).length;
  const buracos = days.filter((d) => d >= hoje && (!mesAlvo || d.startsWith(mesAlvo))).reduce((s, d) => s + GRADE.filter((h) => !previstos.some((c) => c.day === d && horaDe(c) === h)).length, 0);
  const label = (d: string) => `${WEEKDAY[new Date(d + "T12:00:00Z").getUTCDay()]} ${d.slice(8)}/${d.slice(5, 7)}`;
  return <div className="flex flex-col gap-3">
    {aberto && ID_CARD_FRONT.test(aberto) && <CardModal id={aberto} onClose={() => setParams((p) => { const n = new URLSearchParams(p); n.delete("card"); return n; })} />}
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-md border border-slate-200 p-0.5">{(["mes", "semana", "dia"] as const).map((m) => <button key={m} onClick={() => { setModo(m); setOffset(0); }} className={`rounded px-3 py-1 text-sm font-semibold ${modo === m ? "bg-blue-700 text-white" : "text-slate-600"}`}>{m === "dia" ? "Dia" : m === "mes" ? "Mês" : "Semana"}</button>)}</div>
      <Button size="sm" variant="outline" onClick={() => setOffset(offset - 1)}>Anterior</Button><Button size="sm" variant="outline" onClick={() => setOffset(0)}>{modo === "dia" ? "Hoje" : modo === "mes" ? "Este mês" : "Esta semana"}</Button><Button size="sm" variant="outline" onClick={() => setOffset(offset + 1)}>Próximo</Button>
    </div>
    {!q.isLoading && !q.isError && <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><b className={ok === previstos.length && !buracos ? "text-emerald-700" : "text-slate-900"}>{ok} de {previstos.length} aprovados{buracos ? ` · ${buracos} horário(s) sem post` : ""}</b>
        <span className="flex flex-wrap gap-3 text-xs text-slate-600">{[["bg-emerald-600", "Aprovado"], ["bg-amber-500", "Em revisão"], ["bg-blue-600", "Postado"], ["bg-slate-400", "Stand-by"], ["bg-orange-500", "Conferir"], ["bg-red-600", "Falta post ou não sai"]].map(([c, l]) => <span key={l} className="flex items-center gap-1"><i className={`inline-block h-2.5 w-2.5 rounded-sm ${c}`} />{l}</span>)}</span></div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full bg-emerald-600" style={{ width: `${previstos.length ? (ok / (previstos.length + buracos)) * 100 : 0}%` }} /></div>
    </div>}
    {modo === "mes" && <b className="text-lg capitalize">{new Date(mesAlvo + "-15T12:00:00Z").toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</b>}
    {q.isLoading ? <Loading /> : q.isError ? <Erro e={q.error} /> : modo === "mes" ?
      <div className="overflow-x-auto"><div className="grid min-w-[760px] grid-cols-7 gap-1">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((w) => <div key={w} className="px-1 text-xs font-semibold text-slate-500">{w}</div>)}
        {days.map((d) => {
          const fora = !d.startsWith(mesAlvo);
          const doDia = cards.filter((c) => c.day === d).sort((a, b) => (a.due || 0) - (b.due || 0));
          const ativos = doDia.filter((c) => c.state !== "standby" && c.state !== "fechado");
          const faltam = !fora && d >= hoje ? GRADE.filter((h) => !ativos.some((c) => horaDe(c) === h)).length : 0;
          return <button key={d} disabled={fora} onClick={() => { setModo("dia"); setOffset(Math.round((Date.parse(d) - Date.parse(hoje)) / 86400000)); }}
            className={`flex min-h-[96px] flex-col gap-1 rounded-md border p-1.5 text-left ${fora ? "border-transparent bg-slate-50 opacity-40" : d === hoje ? COL_HOJE : d < hoje ? "border-slate-200 bg-slate-50 opacity-70" : "border-slate-200 bg-white hover:border-blue-300"}`}>
            <span className={`text-xs font-bold ${d === hoje ? "text-blue-800" : "text-slate-700"}`}>{Number(d.slice(8))}{d === hoje && <SeloHoje />}</span>
            {!fora && doDia.map((c) => <span key={c.id} title={`${c.hour || ""} ${c.title} · ${c.situacao?.texto || ""}`} className={`truncate rounded border-l-4 px-1 text-[10px] ${corCard(c)}`}>{c.hour} {FORMATO[c.formato]}{temProblema(c) ? ` · ${c.situacao!.texto}` : ""}</span>)}
            {faltam > 0 && <span className="rounded border-l-4 border-red-600 bg-red-50 px-1 text-[10px] font-semibold text-red-700">{faltam} falta(m)</span>}
          </button>;
        })}
      </div></div> : modo === "dia" ?
      <div className="rounded-lg border border-slate-200 bg-white p-3"><b className="text-sm">{label(de)}</b><span className="ml-2 text-xs font-semibold text-blue-700">{SEMANA[(new Date(de + "T12:00:00Z").getUTCDay() + 6) % 7][1]}</span><div className="mt-2"><Dia d={de} cards={cards} hoje={hoje} /></div></div> :
      <div className="overflow-x-auto"><div className="grid min-w-[980px] grid-cols-7 gap-2">{days.map((d) =>
        <div key={d} className={`flex flex-col gap-2 rounded-lg border p-2 ${d === hoje ? COL_HOJE : d < hoje ? "border-slate-200 bg-slate-50 opacity-70" : "border-slate-200 bg-white"}`}>
          <div><b className={`text-sm ${d === hoje ? "text-blue-800" : ""}`}>{label(d).replace(" · hoje", "")}{d === hoje && <SeloHoje />}</b><span className="block text-[11px] font-semibold text-blue-700">{SEMANA[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7][1]}</span></div>
          <Dia d={d} cards={cards.filter((c) => c.day === d)} hoje={hoje} />
        </div>)}</div></div>}
  </div>;
}

// Caixinha do dia (Kaue, 31/10): a automação só posta depois que ele abre o story de caixinha e registra a frase aqui.
type CaixinhaDia = { dia: string; estado: "aguardando" | "aberta" | "encerrada"; frase: string; abertaEm: number | null; tema: string | null; texto: string; postadas: number; total: number;
  proxima: number | null; refazendo: boolean; esperandoAprovacao: Array<{ id: string; title: string }>; avisos: string[]; plano: Array<{ lote: number; hora: number; cards: Array<{ id: string; title: string; state: State }> }> };
const hhmmBr = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(11, 16);
// Só existe na aba Stories (Kaue, 01/11): segue o dia escolhido lá, inclusive dias futuros.
const AVISO_FRASE = "A frase é definida no dia, depois de abrir a caixinha no Instagram; até lá as imagens usam a frase padrão (\"Faça sua melhor pergunta\"). Se quiser, defina a frase de um dia futuro com antecedência para as imagens já saírem com ela.";
function CaixinhaControle({ dia, hoje }: { dia: string; hoje: string }) {
  const qc = useQueryClient();
  const q = useQuery<CaixinhaDia>({ queryKey: ["central-marketing", "caixinha", dia], queryFn: () => apiRequest(`/api/central-marketing/caixinha?dia=${dia}`, { noCache: true }) as Promise<CaixinhaDia>, retry: tentarSeOcupado, retryDelay: esperaOcupado, refetchInterval: dia === hoje ? 120_000 : false });
  const [frase, setFrase] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (b: { acao: "frase" | "abrir" | "encerrar"; frase?: string }) => apiRequest(`/api/central-marketing/caixinha`, { method: "POST", body: JSON.stringify({ ...b, dia }) }) as Promise<CaixinhaDia>,
    onSuccess: (r) => { setFrase(null); qc.setQueryData(["central-marketing", "caixinha", dia], r); toast.success(r.texto); },
    onError: (e: Error) => toast.error(msgErro(e) || "Não foi possível salvar"),
  });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <Erro e={q.error} />;
  const d = q.data, valor = frase ?? d.frase, ehHoje = dia === hoje, futuro = dia > hoje;
  const cor = d.estado === "aberta" ? "bg-emerald-50 text-emerald-800" : d.estado === "encerrada" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-800";
  const rotulo = `${WEEKDAY[new Date(dia + "T12:00:00Z").getUTCDay()]} ${ddmm(dia)}${ehHoje ? " · hoje" : ""}`;
  return <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 [overflow-wrap:anywhere]">
    <p className={`rounded-md px-3 py-2 text-sm font-semibold ${cor}`}>{d.estado === "aguardando" ? "Aguardando" : d.estado === "aberta" ? "Aberta" : "Encerrada"} — {d.texto}{d.tema ? ` · tema: ${d.tema}` : ""}</p>
    {(ehHoje || futuro) && d.estado !== "encerrada" && <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">{ehHoje ? "Frase da caixinha de hoje" : `Frase da caixinha de ${rotulo} (com antecedência)`}
        <input className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" maxLength={80} placeholder="Ex.: Dúvidas de publicidade" value={valor} onChange={(e) => setFrase(e.target.value)} /></label>
      {ehHoje && d.estado === "aguardando"
        ? <Button size="sm" disabled={m.isPending || !valor.trim()} onClick={() => m.mutate({ acao: "abrir", frase: valor })}>Abri a caixinha</Button>
        : <Button size="sm" variant="outline" disabled={m.isPending || !valor.trim() || valor.trim() === d.frase} onClick={() => m.mutate({ acao: "frase", frase: valor })}>{futuro ? (d.frase ? "Trocar a frase" : "Definir a frase") : "Trocar a frase"}</Button>}
      {ehHoje && d.estado === "aberta" && <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => { if (window.confirm("Encerrar as caixinhas de hoje? As que ainda não saíram não serão publicadas.")) m.mutate({ acao: "encerrar" }); }}>Encerrar caixinhas de hoje</Button>}
    </div>}
    {ehHoje && d.estado === "aguardando" && <p className="text-xs text-slate-500">Nenhuma caixinha sai antes de você abrir o story de caixinha e clicar em "Abri a caixinha". Se a frase for diferente de "Faça sua melhor pergunta", as imagens são refeitas com ela (e, se o tema for outro, as perguntas também).</p>}
    {d.plano.length > 0 && <ul className="flex flex-col gap-1 text-xs text-slate-700">{d.plano.map((l) => <li key={l.lote}><b>Lote {l.lote} · {hhmmBr(l.hora)}</b> — {l.cards.map((c) => `${c.title}${c.state === "postado" ? " ✓" : ""}`).join(" · ")}</li>)}</ul>}
    {d.esperandoAprovacao.length > 0 && <p className="text-xs text-amber-700">{d.esperandoAprovacao.length} esperando aprovação (ficam de fora até você aprovar): {d.esperandoAprovacao.map((c) => c.title).join(" · ")}</p>}
    {d.avisos.map((a) => <p key={a} className="text-xs text-slate-500">{a}</p>)}
  </div>;
}

type Rodada = { id: string; nome: string; estado: "pedido" | "andamento" | "pronta" | "erro"; criado: number; resumo: string; url: string };
const RODADA: Record<Rodada["estado"], [string, string]> = { pedido: ["Aguardando o Mac", "text-slate-600"], andamento: ["Em andamento", "text-amber-700"], pronta: ["Pronto para revisar", "text-emerald-700"], erro: ["Deu erro", "text-red-700"] };
function AtualizarBtn() {
  const qc = useQueryClient();
  const q = useQuery<{ rodada: Rodada | null }>({ queryKey: ["central-marketing", "rodada"], queryFn: () => apiRequest(`/api/central-marketing/rodada`, { noCache: true }) as Promise<{ rodada: Rodada | null }>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (query) => { const e = (query.state.data as any)?.rodada?.estado; return e === "pedido" || e === "andamento" ? 30_000 : false; } });
  const m = useMutation({
    mutationFn: () => apiRequest(`/api/central-marketing/rodada`, { method: "POST" }) as Promise<{ horarios: Array<{ titulo: string; dia: string; hora: number }>; nova: boolean }>,
    onSuccess: (r) => { toast.success(`${r.horarios.length ? `${r.horarios.length} aprovado(s) com horário definido. ` : ""}${r.nova ? "Revisão geral pedida." : "Já há uma revisão geral em curso."}`); qc.invalidateQueries({ queryKey: ["central-marketing"] }); },
    onError: (e: Error) => toast.error(msgErro(e) || "Não foi possível atualizar"),
  });
  const r = q.data?.rodada;
  return <div className="flex flex-wrap items-center gap-3">
    {r && <a href={r.url} target="_blank" rel="noreferrer" className={`text-xs font-semibold ${RODADA[r.estado][1]}`} title={r.resumo.slice(0, 400)}>{RODADA[r.estado][0]} · {r.nome.replace("[Rodada] ", "")}</a>}
    <span className="flex min-w-0 flex-col items-end gap-0.5">
      <Button size="sm" variant="outline" className="h-auto min-h-9 whitespace-normal" title="Lê todos os cards e consome bem mais do plano. Para corrigir um post só, use Corrigir agora no card." disabled={m.isPending || r?.estado === "andamento"} onClick={() => m.mutate()}>{m.isPending || r?.estado === "andamento" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Atualizar (revisão geral)"}</Button>
      <span className="text-[11px] text-slate-500">Lê todos os cards. Para um post só, use Corrigir agora.</span>
    </span>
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
  const { search } = useLocation();
  // A aba Caixinhas foi para dentro de Stories; links antigos continuam funcionando.
  if (view === "caixinhas") return <Navigate to={`/marketing/central/stories${search}`} replace />;
  // 24/11: Métricas, Formatos e Orgânico → Pago foram para Marketing › Métricas.
  if (view === "metricas" || view === "formatos" || view === "pago") return <Navigate to="/marketing/metricas" replace />;
  const sub = { hoje: "O que falta para fechar o dia", planejar: "O Calendário em modo edição: preencha as vagas com ideias, arraste, troque, aprove e aplique", stories: "A sequência do dia, a frase e a fila de caixinhas", aprovar: "Fila de trabalho: o que vence primeiro no topo", calendario: "Bata o olho: a semana está toda aprovada?", alertas: "O que precisa de ação agora",
    publicacao: "O que o publicador próprio vai mandar para o Instagram",
    midia: "Fotos do Drive por categoria: livres, em quarentena e onde cada uma foi usada", radar: "Mercado, concorrentes e mudanças de plataforma", automacoes: "O que roda sozinho e em que modo", formatos: "Como cada formato performou nos últimos 28 dias",
    metricas: "Instagram nos últimos 28 dias", pago: "Posts que merecem verba (você decide)", rotinas: "Metas e regras: valem no painel e nas rotinas", pauta: "Regras que a geração de pauta segue, tiradas dos posts e as suas", metas: "Quantos posts saíram por dia contra a meta", videos3d: "Peça, aprove o roteiro e confira o vídeo pronto" } as Record<string, string>;
  return <div className="flex flex-col gap-4 p-4 md:p-6" onPlayCapture={pausarOutros}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">Conteúdo · @kaue.fontana</h1><p className="text-sm text-slate-500">{sub[view] || ""}</p></div><AtualizarBtn /></div>
    <div className="flex flex-col gap-2 border-b border-slate-200 pb-2">
      <div className="flex gap-1 overflow-x-auto">{GROUPS.map(([g, tabs]) => {
        const on = tabs.some(([v]) => v === view);
        return <NavLink key={g} to={`/marketing/central/${tabs[0][0]}`} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold ${on ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{g}</NavLink>;
      })}</div>
      <nav className="flex gap-1 overflow-x-auto">{(GROUPS.find(([, t]) => t.some(([v]) => v === view))?.[1] || GROUPS[0][1]).map(([v, l]) =>
        <NavLink key={v} to={`/marketing/central/${v}`} className={({ isActive }) => `whitespace-nowrap border-b-2 px-3 py-1.5 text-sm font-semibold ${isActive ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-900"}`}>{l}</NavLink>)}</nav>
    </div>
    {(view === "hoje" || view === "aprovar" || view === "calendario") && <FaixaDatas />}
    {{ stories: <StoriesView />, aprovar: <AprovarView />, calendario: <CalendarioView />, planejar: <PlanejarView />, alertas: <AlertasView />, publicacao: <PublicacaoView />, midia: <MidiaView />, radar: <RadarView />, automacoes: <AutomacoesView />, metas: <MetasView />, pauta: <DiretrizesPauta />, rotinas: <RotinasView />, videos3d: <Videos3dView /> }[view] || <HojeView />}
  </div>;
}

function useMetricas() {
  return useQuery<Metricas>({ queryKey: ["central-marketing", "metricas"], queryFn: () => apiRequest("/api/central-marketing/metricas", { noCache: true }) as Promise<Metricas>, staleTime: 600_000, retry: tentarSeOcupado, retryDelay: esperaOcupado });
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <Card><CardContent className="p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>{hint && <p className="text-xs text-slate-500">{hint}</p>}</CardContent></Card>;
}

// Gráfico de alcance diário com valor ao passar o mouse (ou tocar, no iPhone).
function Linha({ pontos }: { pontos: Array<{ dia: string; alcance: number }> }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 640, H = 190, l = 44, b = 22, t = 26, max = Math.max(...pontos.map((p) => p.alcance), 1) * 1.1;
  const x = (i: number) => l + (pontos.length > 1 ? (i * (W - l - 8)) / (pontos.length - 1) : (W - l - 8) / 2), y = (n: number) => t + (H - t - b) * (1 - n / max);
  const pts = pontos.map((p, i) => `${x(i)},${y(p.alcance)}`).join(" ");
  const escolher = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect(), px = ((clientX - r.left) / r.width) * W;
    let best = 0; pontos.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; }); setSel(best);
  };
  const p = sel === null ? null : pontos[sel];
  const media = Math.round(pontos.reduce((s2, q) => s2 + q.alcance, 0) / pontos.length);
  return <div className="relative">
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" role="img" aria-label={`Alcance diário de ${ddmm(pontos[0].dia)} a ${ddmm(pontos[pontos.length - 1].dia)}`}
      onMouseMove={(e) => escolher(e.clientX, e.currentTarget)} onMouseLeave={() => setSel(null)}
      onTouchStart={(e) => escolher(e.touches[0].clientX, e.currentTarget)} onTouchMove={(e) => escolher(e.touches[0].clientX, e.currentTarget)}>
      {[0, max / 2, max / 1.1].map((n) => <g key={n}><line x1={l} x2={W - 8} y1={y(n)} y2={y(n)} stroke="#e2e8f0" /><text x={l - 6} y={y(n) + 3} textAnchor="end" fontSize="10" fill="#64748b">{nf(Math.round(n))}</text></g>)}
      {pontos.length > 1 && <polygon points={`${x(0)},${y(0)} ${pts} ${x(pontos.length - 1)},${y(0)}`} fill="#dbeafe" />}
      <polyline points={pts} fill="none" stroke="#1d4ed8" strokeWidth="2.5" />
      {pontos.map((q, i) => <circle key={q.dia} cx={x(i)} cy={y(q.alcance)} r={sel === i ? 5 : 2.5} fill={sel === i ? "#1d4ed8" : "#fff"} stroke="#1d4ed8" strokeWidth="1.5" />)}
      {p && sel !== null && <line x1={x(sel)} x2={x(sel)} y1={t} y2={y(0)} stroke="#94a3b8" strokeDasharray="3 3" />}
      <text x={x(0)} y={H - 6} fontSize="10" fill="#64748b">{ddmm(pontos[0].dia)}</text><text x={W - 8} y={H - 6} textAnchor="end" fontSize="10" fill="#64748b">{ddmm(pontos[pontos.length - 1].dia)}</text>
    </svg>
    <p className="mt-1 min-h-[1.25rem] text-sm text-slate-700" aria-live="polite">{p ? <><b>{WEEKDAY[new Date(p.dia + "T12:00:00Z").getUTCDay()]} {ddmm(p.dia)}</b> · alcance <b>{nf(p.alcance)}</b> {p.alcance >= media ? <span className="text-emerald-700">(acima da média de {nf(media)})</span> : <span className="text-slate-500">(média do período: {nf(media)})</span>}</>
      : <span className="text-slate-400">Passe o mouse ou toque no gráfico para ver o alcance de cada dia.</span>}</p>
  </div>;
}

type Insight = { id: string; titulo: string; texto: string; n: number; minimo: number; confianca: "dado" | "sinal" | "sem medição"; linhas: Array<{ rotulo: string; valor: string; n: number }> };
type Aprender = { insights: Insight[]; rodadas: { postsCorrigidos: number; pedidos: number; rodadasPorPost: number; comDuasOuMais: number }; medidos: number; metricasVieram: string[]; revisao?: { titulo: string; texto: string; criado: number } | null };
function AprenderInsights() {
  const q = useQuery<Aprender>({ queryKey: ["central-marketing", "aprender"], queryFn: () => apiRequest("/api/central-marketing/aprender", { noCache: true }) as Promise<Aprender>, staleTime: 600_000 });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const a = q.data, cor = { dado: "bg-emerald-100 text-emerald-800", sinal: "bg-amber-100 text-amber-800", "sem medição": "bg-slate-100 text-slate-600" };
  return <div className="flex flex-col gap-3">
    {/* Revisão da semana e os números de rodadas de correção saíram da tela em 24/11 (pedido do Kaue): a leitura não virava ação. Os dados continuam no servidor. */}
    <div className="grid gap-3 lg:grid-cols-2">{a.insights.map((i) => <Card key={i.id}><CardHeader className="pb-1"><CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">{i.titulo}<span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cor[i.confianca]}`}>{i.confianca === "sinal" ? `sinal, n=${i.n}` : i.confianca === "dado" ? `n=${i.n}` : "sem medição"}</span></CardTitle></CardHeader>
      <CardContent className="text-sm text-slate-700"><p>{i.texto}</p>{i.linhas.length > 0 && <ul className="mt-2 flex flex-col gap-1 text-xs text-slate-600">{i.linhas.map((l) => <li key={l.rotulo} className="flex justify-between gap-2"><span className="min-w-0 truncate">{l.rotulo}</span><span className="shrink-0">{l.valor}{l.n < i.minimo ? ` · sinal, n=${l.n}` : ` · n=${l.n}`}</span></li>)}</ul>}</CardContent></Card>)}</div>
  </div>;
}

// Metas do mês (Kaue, 06/11): cada dia com o que saiu contra a meta; daqui para frente, o que já está aprovado para a data.
type LinhaMeta = DiaSemana & { tempo: "passado" | "hoje" | "futuro" | "sem-dado" };
function MetasView() {
  const [mes, setMes] = useState(() => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7));
  const [filtro, setFiltro] = useState<"todos" | "falhou" | "futuro-vazio">("todos");
  const q = useQuery<{ mes: string; metas: Hoje["metas"]; linhas: LinhaMeta[]; erroInstagram: string | null }>({ queryKey: ["central-marketing", "metas", mes], queryFn: () => apiRequest(`/api/central-marketing/metas?mes=${mes}`, { noCache: true }) as Promise<any>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const anda = (n: number) => { const [a, m] = mes.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); setMes(d.toISOString().slice(0, 7)); };
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const { linhas, metas } = q.data;
  const passados = linhas.filter((l) => l.nivel), cont = (n: string) => passados.filter((l) => l.nivel === n).length;
  const futuros = linhas.filter((l) => l.tempo === "futuro" || l.tempo === "hoje");
  const vazios = futuros.filter((l) => l.cobertura && l.cobertura.aprovados < l.cobertura.meta);
  const vis = linhas.filter((l) => filtro === "todos" ? true : filtro === "falhou" ? l.nivel === "amarelo" || l.nivel === "vermelho" : vazios.includes(l));
  const nomeMes = new Date(mes + "-15T12:00:00Z").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return <div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" onClick={() => anda(-1)}>←</Button><b className="text-lg capitalize">{nomeMes}</b><Button size="sm" variant="outline" onClick={() => anda(1)}>→</Button>
      <span className="ml-auto flex gap-1">{([["todos", "Todos os dias"], ["falhou", "Onde não bati"], ["futuro-vazio", "Próximos sem post"]] as const).map(([k, r]) => <Button key={k} size="sm" variant={filtro === k ? "default" : "outline"} onClick={() => setFiltro(k)}>{r}</Button>)}</span></div>
    <p className="text-sm text-slate-600">Meta por dia: {metas.feed} feed, {metas.reels} Reels e {metas.stories} stories (qualquer story conta, não só caixinha).</p>
    {q.data.erroInstagram && <p className="text-sm text-amber-700">Instagram: {q.data.erroInstagram}</p>}
    <div className="grid gap-3 sm:grid-cols-4">
      <Kpi label="Dias que bati" value={String(cont("verde"))} hint={`de ${passados.length} dias com dado`} />
      <Kpi label="Parcial" value={String(cont("amarelo"))} hint="saiu mais da metade do feed + Reels" />
      <Kpi label="Abaixo" value={String(cont("vermelho"))} hint="menos da metade ou nada" />
      <Kpi label="Próximos dias sem post suficiente" value={String(vazios.length)} hint="aprovados abaixo da meta de feed + Reels" />
    </div>
    <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-sm">
      <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">Dia</th><th className="p-2">Situação</th><th className="p-2">Feed</th><th className="p-2">Reels</th><th className="p-2">Stories</th><th className="p-2">Agenda</th></tr></thead>
      <tbody>{vis.map((l) => <tr key={l.dia} className="border-t border-slate-100">
        <td className="whitespace-nowrap p-2 font-medium">{WEEKDAY[new Date(l.dia + "T12:00:00Z").getUTCDay()]} {ddmm(l.dia)}{l.tempo === "hoje" && <span className="ml-1 rounded bg-blue-100 px-1 text-xs text-blue-800">hoje</span>}</td>
        <td className="p-2"><span className="flex items-center gap-2"><i className={`h-3.5 w-3.5 rounded-full border-2 ${corDia(l)}`} />{l.tempo === "sem-dado" ? "sem dado (mais de 28 dias)" : l.nivel === "verde" ? "bateu" : l.nivel === "amarelo" ? "parcial" : l.nivel === "vermelho" ? "abaixo" : l.tempo === "hoje" ? "em andamento" : "futuro"}</span></td>
        <td className="p-2">{l.tempo === "futuro" || l.tempo === "sem-dado" ? "—" : `${l.feed}/${metas.feed}`}</td>
        <td className="p-2">{l.tempo === "futuro" || l.tempo === "sem-dado" ? "—" : `${l.reels}/${metas.reels}`}</td>
        <td className="p-2">{l.tempo === "futuro" || l.stories == null ? "—" : `${l.stories}/${metas.stories}`}</td>
        <td className="p-2">{l.cobertura ? <NavLink to={`/marketing/central/calendario?dia=${l.dia}`} className={l.cobertura.aprovados >= l.cobertura.meta ? "text-emerald-700" : "font-semibold text-red-700 hover:underline"}>{l.cobertura.aprovados}/{l.cobertura.meta} aprovados{l.cobertura.emRevisao ? ` · ${l.cobertura.emRevisao} em revisão` : ""}</NavLink> : <span className="text-slate-400">{l.previstos} previstos</span>}</td>
      </tr>)}</tbody></table>
      {!vis.length && <p className="p-4 text-sm text-slate-500">Nenhum dia neste filtro.</p>}</CardContent></Card>
  </div>;
}

function MetricasView() {
  const q = useMetricas();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const m = q.data, salvos = m.posts.reduce((s, p) => s + p.salvos, 0), alc = m.posts.reduce((s, p) => s + p.alcance, 0);
  return <div className="flex flex-col gap-4">
    <section className="flex flex-col gap-2"><h2 className="text-base font-bold text-slate-900">Conta do Instagram</h2><InstagramContaView /></section>
    <DiretrizesPauta />
    <AprenderInsights />
    {m.erro && <p className="text-sm text-amber-700">Instagram: {m.erro}</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi label="Execução (7 dias)" value={`${m.execucao.publicados} / ${m.execucao.previstos}`} hint="publicados ÷ previstos no calendário" />
      <Kpi label="Salvos + envios por mil" value={String(m.meioPorMil).replace(".", ",")} hint="métrica do meio de funil" />
      <Kpi label="Alcance (28 dias)" value={nf(m.alcance28)} hint={`mediana por post: ${nf(Math.round(m.mediana))}`} />
      <Kpi label="Seguidores" value={m.seguidores == null ? "—" : nf(m.seguidores)} hint={`${m.posts.length} posts em 28 dias`} />
    </div>
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">Alcance diário <span className="text-xs font-normal text-slate-500">{m.alcanceFonte === "posts" ? "soma do alcance dos posts por dia de publicação" : "alcance da conta, últimos 28 dias"}</span></CardTitle></CardHeader><CardContent>
      {m.alcanceDia.length ? <Linha pontos={m.alcanceDia} /> : <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-600">Sem dados para o gráfico. {m.erro ? `O Instagram respondeu com erro: ${m.erro}. Tente de novo em alguns minutos.` : "O Instagram não devolveu alcance diário nem posts nos últimos 28 dias."}</p>}
    </CardContent></Card>
    <Card><CardHeader className="pb-2"><CardTitle className="text-base">Posts dos últimos 28 dias</CardTitle></CardHeader><CardContent className="overflow-x-auto">
      <table className="w-full min-w-[1000px] text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-2">Data</th><th>Formato</th><th>Post</th><th className="text-right">Alcance</th><th className="text-right">Salvos</th><th className="text-right">Envios</th><th className="text-right">Coment.</th><th className="text-right">Salvos/mil</th><th className="text-right">Leitura</th><th className="pl-3">Por quê e próximo passo</th></tr></thead>
        <tbody>{m.posts.map((p) => <tr key={p.id} className="border-b border-slate-100"><td className="py-2">{ddmm(p.data)}</td><td>{TIPO[p.tipo]}</td><td className="max-w-[320px] truncate"><a href={p.link} target="_blank" rel="noreferrer" className="hover:text-blue-700">{p.legenda || "(sem legenda)"}</a></td>
          <td className="text-right">{nf(p.alcance)}</td><td className="text-right">{nf(p.salvos)}</td><td className="text-right">{nf(p.compart)}</td><td className="text-right">{nf(p.coment)}</td><td className="text-right">{String(p.salvosMil).replace(".", ",")}</td><td className="text-right"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.selo === "replicar" ? "bg-emerald-100 text-emerald-800" : p.selo === "parar" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{p.selo === "replicar" ? "Replicar" : p.selo === "parar" ? "Parar" : "Ajustar"}</span></td><td className="max-w-[300px] pl-3 text-xs text-slate-600">{p.selo && porqueSelo(p, p.selo, m.mediana)}</td></tr>)}</tbody></table>
    </CardContent></Card>
  </div>;
}

/** Título legível do post: a primeira linha que não seja só a chamada "siga @...". */
const tituloPost = (legenda: string, p?: Pick<Post, "tipo" | "data">) => (legenda || "").split("\n").map((x) => x.trim()).find((x) => x && !/^siga\s+@\S+\s*$/i.test(x)) || (p ? `${TIPO[p.tipo]} de ${ddmm(p.data)} (legenda só com “siga”)` : "(sem legenda)");
const forcaDe = (p: Pick<Post, "salvos" | "compart" | "alcance">) => (p.alcance ? ((p.salvos + p.compart) / p.alcance) * 1000 : 0);
const med = (v: number[]) => { const o = [...v].sort((x, y) => x - y); return o.length ? (o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2) : 0; };
const pctDif = (v: number, base: number) => (base ? Math.round(((v - base) / base) * 100) : 0);
const sinal = (n: number) => (n > 0 ? `+${n}%` : `${n}%`);
const v1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** Por que o post levou Replicar, Ajustar ou Parar (alcance contra a mediana de 28 dias) e o que fazer com ele. */
function porqueSelo(p: Pick<Post, "alcance" | "salvos" | "compart">, selo: "replicar" | "ajustar" | "parar", mediana: number): string {
  const d = mediana ? Math.round(((p.alcance - mediana) / mediana) * 100) : 0, f = String(Math.round(forcaDe(p) * 10) / 10).replace(".", ",");
  const vezes = mediana ? p.alcance / mediana : 0;
  const base = `alcance ${vezes >= 2 ? `${String(Math.round(vezes * 10) / 10).replace(".", ",")}× a mediana` : `${d > 0 ? "+" : ""}${d}% da mediana`} (${nf(Math.round(mediana))}), ${f} salvos + envios/mil.`;
  return selo === "replicar" ? `${base} Grave uma variação com o mesmo gancho e formato nesta semana e veja se merece verba em Orgânico → Pago.`
    : selo === "parar" ? `${base} Não repita esse tema neste formato; se o assunto é bom, teste em outro formato.`
    : forcaDe(p) >= 10 ? `${base} Quem viu guardou: mantenha o tema e troque gancho e capa para chegar a mais gente.` : `${base} Mantenha o formato e teste outro gancho nos 3 primeiros segundos.`;
}

/** Formatos: cada formato contra a média da conta, com a leitura e o que fazer na semana. */
function FormatosView({ posts }: { posts: Post[] }) {
  if (!posts.length) return <p className="text-slate-500">Sem posts nos últimos 28 dias para comparar.</p>;
  const alcConta = posts.reduce((s2, p) => s2 + p.alcance, 0) / posts.length;
  const forcaConta = (posts.reduce((s2, p) => s2 + p.salvos + p.compart, 0) / Math.max(1, posts.reduce((s2, p) => s2 + p.alcance, 0))) * 1000;
  const formatos = (["reel", "carrossel", "foto"] as const).map((tipo) => { const ps = posts.filter((p) => p.tipo === tipo), alc = ps.reduce((s2, p) => s2 + p.alcance, 0);
    return { tipo, posts: ps.length, alcanceMedio: ps.length ? Math.round(alc / ps.length) : 0, salvosMil: alc ? Math.round((ps.reduce((s2, p) => s2 + p.salvos, 0) / alc) * 10000) / 10 : 0, enviosMil: alc ? Math.round((ps.reduce((s2, p) => s2 + p.compart, 0) / alc) * 10000) / 10 : 0 }; }).filter((f) => f.posts);
  const linhas = formatos.map((f) => {
    const dA = pctDif(f.alcanceMedio, alcConta), forca = f.salvosMil + f.enviosMil, dF = pctDif(forca, forcaConta);
    const poucos = f.posts < 3;
    const acao = poucos ? "teste" : dA >= 30 || (dA >= 0 && dF >= 30) ? "replicar" : dA <= -30 && dF <= 0 ? "parar" : "ajustar";
    return { ...f, dA, dF, forca, acao, poucos };
  });
  const COR: Record<string, string> = { replicar: "bg-emerald-100 text-emerald-800", ajustar: "bg-amber-100 text-amber-800", parar: "bg-red-100 text-red-700", teste: "bg-slate-100 text-slate-600" };
  const ROT: Record<string, string> = { replicar: "Replicar", ajustar: "Ajustar", parar: "Reduzir", teste: "Pouco dado" };
  const leitura = (l: typeof linhas[number]) => {
    const a = `alcance ${sinal(l.dA)} da média da conta (${nf(l.alcanceMedio)} × ${nf(Math.round(alcConta))})`;
    const f = `salvos + envios ${v1(l.forca)}/mil, ${sinal(l.dF)} da conta (${v1(forcaConta)})`;
    return `${a}; ${f}.`;
  };
  const passo = (l: typeof linhas[number]) => l.acao === "replicar" ? (l.dA >= 30 ? "É o que leva o perfil a gente nova. Suba a parte deste formato na semana e use nele os temas que mais venderam." : "Alcança na média mas quem vê guarda e manda. Use para conteúdo de meio de funil com CTA para a comunidade.")
    : l.acao === "parar" ? "Chega a menos gente e não gera salvamento. Reduza na semana e use a vaga no formato que está puxando."
    : l.acao === "ajustar" ? (l.dA < 0 ? "O conteúdo segura quem vê, mas chega a pouca gente: teste gancho e capa mais fortes nos 3 primeiros segundos." : "Chega a gente, mas pouca gente salva: feche com um passo prático ou uma lista para guardar.")
    : "Menos de 3 posts em 28 dias. Poste mais 2 ou 3 antes de decidir.";
  const top = linhas.filter((l) => !l.poucos).sort((x, y) => y.dA - x.dA)[0], pior = linhas.filter((l) => !l.poucos && l !== top).sort((x, y) => x.dA - y.dA)[0];
  return <div className="flex flex-col gap-4">
    {top && <Card className="border-blue-200 bg-blue-50/60"><CardContent className="p-4 text-sm text-slate-800"><b className="block text-base text-slate-900">Ação da semana</b>
      Mais {TIPO[top.tipo]} ({sinal(top.dA)} de alcance){pior && pior.dA < 0 ? <>, menos {TIPO[pior.tipo]} ({sinal(pior.dA)})</> : null}. Furar a bolha depende de alcance de quem ainda não segue; salvos e envios mostram se o conteúdo serve para o cliente ideal.
      <span className="mt-1 block text-xs text-slate-500">Base: {posts.length} posts do período. Formato com menos de 3 posts fica fora da recomendação.</span></CardContent></Card>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{linhas.map((f) => <Card key={f.tipo}><CardContent className="flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between"><b className="text-lg">{TIPO[f.tipo]}</b><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${COR[f.acao]}`}>{ROT[f.acao]}</span></div>
      <p className="text-sm text-slate-500">{f.posts} posts no período</p>
      <div className="grid grid-cols-3 gap-2 pt-1 text-center"><div><b className="block text-lg">{nf(f.alcanceMedio)}</b><span className="text-xs text-slate-500">alcance médio</span></div>
        <div><b className="block text-lg">{v1(f.salvosMil)}</b><span className="text-xs text-slate-500">salvos/mil</span></div>
        <div><b className="block text-lg">{v1(f.enviosMil)}</b><span className="text-xs text-slate-500">envios/mil</span></div></div>
      <p className="text-xs text-slate-600"><b>Leitura:</b> {leitura(f)}</p>
      <p className="text-xs text-slate-800"><b>Próximo passo:</b> {passo(f)}</p>
    </CardContent></Card>)}</div>
  </div>;
}

/** Orgânico → Pago: por que este post merece verba (o número) e qual objetivo escolher no impulsionamento. */
function PagoView() {
  const q = useMetricas();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const m = q.data;
  if (!m.candidatos.length) return <p className="text-slate-500">Nenhum post dos últimos 14 dias com alcance suficiente para comparar.</p>;
  const alcConta = m.posts.reduce((s2, p) => s2 + p.alcance, 0);
  const fMed = alcConta ? (m.posts.reduce((s2, p) => s2 + p.salvos + p.compart, 0) / alcConta) * 1000 : 0, aMed = m.mediana;
  const objetivo = (p: Post) => {
    const envios = p.alcance ? (p.compart / p.alcance) * 1000 : 0, salvos = p.alcance ? (p.salvos / p.alcance) * 1000 : 0;
    if (envios >= salvos && p.alcance < aMed) return ["Alcance", "Muita gente manda para outra pessoa, mas o post chegou a pouca gente. Verba em alcance coloca na frente de quem ainda não segue."];
    if (salvos > envios) return ["Visitas ao perfil", "Quem vê guarda para usar depois: é conteúdo de cliente ideal. Leve essa pessoa ao perfil, onde está o link da comunidade."];
    return ["Alcance", "Já circula sozinho; a verba amplia para gente nova parecida com quem mandou."];
  };
  return <div className="flex flex-col gap-3">
    <Card className="bg-slate-50"><CardContent className="p-4 text-sm text-slate-700">Régua: <b>salvos + envios por mil de alcance</b> (média da conta nos últimos 28 dias: {v1(fMed)}). Post bem acima da mediana já provou que o conteúdo serve; a verba só leva ele a mais gente. Público sugerido em todos: <b>35 a 60 anos, interesse em Mercado Livre, e-commerce e empreendedorismo</b>, para fugir do público jovem que os vídeos de frase trazem. Comece com um teste curto (3 dias) e compare custo por visita ou por mil pessoas. Nada é gasto sem você decidir no Gerenciador de Anúncios.</CardContent></Card>
    {m.candidatos.map((p, i) => { const f = p.forca ?? forcaDe(p), [obj, porque] = objetivo(p), x = fMed ? f / fMed : 0; return <Card key={p.id}><CardContent className="grid gap-3 p-4 sm:grid-cols-[32px_1fr_auto]">
      <b className="text-blue-700">#{i + 1}</b>
      <div className="min-w-0 space-y-1"><p className="truncate font-medium">{tituloPost(p.legenda, p)}</p>
        <p className="text-xs text-slate-500">{TIPO[p.tipo]} · {ddmm(p.data)} · alcance {nf(p.alcance)} · {nf(p.salvos)} salvos · {nf(p.compart)} envios</p>
        <p className="text-sm"><b>Por que impulsionar:</b> {v1(f)} salvos + envios por mil, {x >= 1 ? `${v1(x)}× a média da conta` : "abaixo da média da conta"}{p.alcance < aMed ? `, com alcance abaixo da mediana (${nf(Math.round(aMed))}): o conteúdo é bom e chegou a pouca gente` : ""}.</p>
        <p className="text-sm"><b>Objetivo:</b> <span className="rounded bg-blue-50 px-1.5 font-semibold text-blue-800">{obj}</span> {porque}</p></div>
      <Button size="sm" variant="outline" asChild><a href={p.link} target="_blank" rel="noreferrer">Ver post</a></Button>
    </CardContent></Card>; })}
  </div>;
}

type AcaoProblema = { problema: string; onde: "card" | "publicador"; acao: string; correcao: string | null };
type Plano = { cardId: string; titulo: string; tipo: string; midias: Array<{ url: string; ok: boolean; motivo?: string }>; problemas: string[]; acoes?: AcaoProblema[]; day?: string; hour?: string; formato?: CardMkt["formato"] };
function PublicacaoView() {
  const q = useQuery<{ modo: string; limite: { usado: number; total: number } | null; planos: Plano[]; total?: number }>({ queryKey: ["central-marketing", "publicador"], queryFn: () => apiRequest("/api/central-marketing/publicador", { noCache: true }) as Promise<any>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const [abrir, setAbrir] = useState<{ id: string; correcao?: string } | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const { modo, limite, planos } = q.data, real = modo === "real";
  const comProblema = planos.filter((p) => p.problemas.length);
  return <div className="flex flex-col gap-4">
    {abrir && <CardModal id={abrir.id} correcao={abrir.correcao} onClose={() => setAbrir(null)} />}
    <div className={`rounded-xl border-2 p-4 ${real ? "border-emerald-600 bg-emerald-50" : "border-slate-400 bg-slate-50"}`}>
      <p className="flex flex-wrap items-center gap-2 text-lg font-extrabold"><span className={`rounded-md px-2 py-0.5 text-sm text-white ${real ? "bg-emerald-600" : "bg-slate-600"}`}>{real ? "REAL" : "PARADO"}</span>
        {real ? "O publicador próprio está publicando no Instagram." : "Nada é publicado por esta tela."}</p>
      <p className="mt-1 text-sm text-slate-700">{real ? "Cada card aprovado sai no horário marcado, com os anexos do card. Um problema aqui impede o post de sair: corrija antes do horário."
        : "O publicador não está publicando agora. Os problemas marcados como \"corrigir no card\" continuam reais."}</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Modo do publicador" value={real ? "Real (publicando)" : "Parado"} />
      <Kpi label="Limite da Meta (24h)" value={limite ? `${limite.usado} / ${limite.total}` : "—"} /><Kpi label="Prontos para sair" value={`${planos.length - comProblema.length} / ${planos.length}`} hint={`${comProblema.length ? `${comProblema.length} pedindo correção · ` : ""}${(q.data.total || 0) > planos.length ? `conferidos os ${planos.length} próximos de ${q.data.total}` : "hoje e amanhã"}`} /></div>
    <Card><CardHeader className="pb-2"><CardTitle className="text-base">Próximas publicações</CardTitle></CardHeader><CardContent>
      {planos.length ? planos.map((p) => <div key={p.cardId} className="flex gap-3 border-t border-slate-100 py-3 first:border-t-0">
        <Miniatura c={{ id: p.cardId, thumb: null, formato: p.formato || "estatico" }} className="h-16 w-12" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-slate-500">{p.day ? ddmm(p.day) : ""} {p.hour}</span>
            <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.problemas.length ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{p.problemas.length ? "Precisa ajuste" : "Pronto"}</span></div>
          <button type="button" onClick={() => setAbrir({ id: p.cardId })} className="block text-left font-medium hover:text-blue-700">{p.titulo}</button>
          <p className="text-xs text-slate-500">{p.tipo === "CAROUSEL" ? "Carrossel" : p.tipo === "REELS" ? "Reel" : p.tipo === "STORIES" ? "Story" : "Imagem"} · {p.midias.length} mídia(s)</p>
          {(p.acoes || p.problemas.map((x) => ({ problema: x, onde: "card" as const, acao: "", correcao: x }))).map((a) => <div key={a.problema} className="mt-2 flex flex-col gap-1 rounded-md bg-amber-50 p-2 text-xs sm:flex-row sm:items-center sm:justify-between">
            <span><b className="text-amber-800">! {a.problema}</b>{a.acao && <span className="block text-slate-600">{a.onde === "card" ? "Corrigir no card: " : ""}{a.acao}</span>}</span>
            {a.onde === "card" ? <Button size="sm" onClick={() => setAbrir({ id: p.cardId, correcao: a.correcao || undefined })}>{a.correcao ? "Corrigir" : "Abrir card"}</Button>
              : <span className="rounded bg-slate-200 px-2 py-1 font-semibold text-slate-700">Com o TI</span>}
          </div>)}
        </div>
      </div>) : <p className="text-sm text-slate-500">Nada aprovado para hoje e amanhã.</p>}
    </CardContent></Card>
  </div>;
}

function Ligar({ titulo, texto, itens }: { titulo: string; texto: string; itens: string[] }) {
  return <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">{titulo}<span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">Falta ligar a fonte</span></CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-2 text-sm"><p className="text-slate-600">{texto}</p><ul className="list-disc pl-5 text-slate-600">{itens.map((i) => <li key={i}>{i}</li>)}</ul></CardContent></Card>;
}
type FotoResumo = { codigo: string; categoria: string; descricao: string; orientacao: string; livre: boolean; usos: Array<{ data: string; post: string }> };
type BancoFotos = { atualizado_em: string; regra: string; categorias: Record<string, { total: number; livres: number; quarentena: number }>; fotos: FotoResumo[]; url: string };
const CAT_FOTO: Record<string, string> = { KAUE: "Kaue", EQUIPE: "Equipe", ESCRITORIO: "Escritório", BASTIDOR: "Bastidor" };
function MidiaView() {
  const [cat, setCat] = useState("");
  const [so, setSo] = useState<"" | "livres" | "quarentena">("");
  const q = useQuery<{ banco: BancoFotos | null }>({ queryKey: ["central-marketing", "fotos"], queryFn: () => apiRequest("/api/central-marketing/fotos", { noCache: true }) as Promise<any>, retry: tentarSeOcupado, retryDelay: esperaOcupado, staleTime: 5 * 60_000 });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const b = q.data.banco;
  if (!b) return <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">O resumo do banco de fotos ainda não foi publicado. Ele é gravado pelo Mac (banco_fotos.py publicar) a cada rodada do botão Atualizar.</p>;
  const total = b.fotos.length, livres = b.fotos.filter((f) => f.livre).length;
  const fotos = b.fotos.filter((f) => (!cat || f.categoria === cat) && (!so || (so === "livres") === f.livre));
  return <div className="flex flex-col gap-4">
    <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Fotos no banco" value={nf(total)} hint={`atualizado em ${ddmm(b.atualizado_em)}`} /><Kpi label="Livres" value={nf(livres)} /><Kpi label="Em quarentena" value={nf(total - livres)} hint={b.regra} /></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(b.categorias).map(([k, v]) => <button key={k} type="button" onClick={() => setCat(cat === k ? "" : k)} className={`rounded-xl border p-4 text-left ${cat === k ? "border-blue-700 bg-blue-50" : "border-slate-200 bg-white hover:border-blue-300"}`}>
      <b>{CAT_FOTO[k] || k}</b><p className="mt-1 text-sm text-slate-600">{v.total} fotos · <span className="text-emerald-700">{v.livres} livres</span> · <span className="text-amber-700">{v.quarentena} em quarentena</span></p>
      {v.livres === 0 && <p className="mt-1 text-xs font-semibold text-red-700">Sem foto livre: use layout tipográfico e peça fotos novas.</p>}</button>)}</div>
    <div className="flex flex-wrap gap-1">{([["", "Todas"], ["livres", "Livres"], ["quarentena", "Em quarentena"]] as const).map(([k, l]) => <Button key={k} size="sm" variant={so === k ? "default" : "outline"} onClick={() => setSo(k)}>{l}</Button>)}
      {cat && <Button size="sm" variant="ghost" onClick={() => setCat("")}>Limpar categoria</Button>}</div>
    <Card><CardContent className="overflow-x-auto p-4"><table className="w-full min-w-[640px] text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-2">Foto</th><th>Categoria</th><th>Situação</th><th>Onde foi usada</th></tr></thead>
      <tbody>{fotos.map((f) => <tr key={f.codigo} className="border-b border-slate-100 align-top"><td className="py-2"><b className="block">{f.codigo}</b><span className="text-xs text-slate-500">{f.descricao} · {f.orientacao}</span></td>
        <td>{CAT_FOTO[f.categoria] || f.categoria}</td>
        <td><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${f.livre ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{f.livre ? "Livre" : "Quarentena"}</span></td>
        <td className="text-xs text-slate-600">{f.usos.length ? f.usos.map((u) => <span key={u.data + u.post} className="block">{ddmm(u.data)} · {u.post.replace(/^\d{4}-\d{2}-\d{2} — /, "") || "registro manual"}</span>) : <span className="text-slate-400">Nunca usada</span>}</td></tr>)}</tbody></table>
      {!fotos.length && <p className="text-sm text-slate-500">Nenhuma foto nesse filtro.</p>}</CardContent></Card>
    <p className="text-xs text-slate-500">Os arquivos ficam no Drive e não são copiados para o painel; aqui aparecem só código, descrição e uso. O Mac atualiza este resumo a cada rodada do botão Atualizar.</p>
  </div>;
}
type RadarItem = { id: string; titulo: string; tipo: string; fato: string; fonte: string; acao: string; status: string; url: string; criado?: number };
const QUENTE_MS = 48 * 3600_000;
function RadarView() {
  const qc = useQueryClient();
  const [ver, setVer] = useState("aberto");
  const q = useQuery<{ itens: RadarItem[] }>({ queryKey: ["central-marketing", "radar"], queryFn: () => apiRequest("/api/central-marketing/radar", { noCache: true }) as Promise<any>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const decidir = useMutation({ mutationFn: ({ id, decisao }: { id: string; decisao: string }) => apiRequest(`/api/central-marketing/radar/${id}`, { method: "POST", body: JSON.stringify({ decisao }) }),
    onSuccess: (_d, v) => { toast.success(v.decisao === "pauta" ? "Virou pauta" : v.decisao === "guardado" ? "Guardado" : "Descartado"); qc.invalidateQueries({ queryKey: ["central-marketing", "radar"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const itens = q.data.itens.filter((i) => i.status === ver);
  const TIPO_R: Record<string, string> = { plataforma: "Mudança de plataforma", formato: "Formato em alta", concorrente: "Concorrente", instagram: "Instagram", outro: "Outro" };
  return <div className="flex flex-col gap-3">
    <div className="flex gap-1">{[["aberto", "Novas"], ["pauta", "Viraram pauta"], ["guardado", "Guardadas"], ["descartado", "Descartadas"]].map(([k, l]) =>
      <Button key={k} size="sm" variant={ver === k ? "default" : "outline"} onClick={() => setVer(k)}>{l} ({q.data!.itens.filter((i) => i.status === k).length})</Button>)}</div>
    {!itens.length && <p className="text-sm text-slate-500">Nada aqui. A varredura do Vigia roda todo dia de manhã.</p>}
    {ver === "aberto" && itens.some((i) => i.criado && Date.now() - i.criado < QUENTE_MS) && <p className="text-sm text-red-700"><b>Quente</b> = entrou nas últimas 48 h. Assunto novo perde força rápido: se virar pauta, grave hoje ou amanhã.</p>}
    <div className="grid gap-3 md:grid-cols-2">{itens.map((i) => <Card key={i.id}><CardContent className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2"><span className="w-fit rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">{TIPO_R[i.tipo] || i.tipo}</span>
        {i.criado ? <span className="text-xs text-slate-500">{new Date(i.criado).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}</span> : null}
        {i.criado && Date.now() - i.criado < QUENTE_MS ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">🔥 quente</span> : null}</div>
      <b>{i.titulo}</b>{i.fato && <p className="text-sm text-slate-600">{i.fato}</p>}
      {i.acao && <p className="text-sm"><span className="text-slate-500">Ação sugerida:</span> {i.acao}</p>}
      {i.fonte && <p className="truncate text-xs text-slate-500">Fonte: {i.fonte}</p>}
      {ver === "aberto" && <div className="flex gap-2 pt-1"><Button size="sm" onClick={() => decidir.mutate({ id: i.id, decisao: "pauta" })}>Virar pauta</Button><Button size="sm" variant="outline" onClick={() => decidir.mutate({ id: i.id, decisao: "guardado" })}>Guardar</Button><Button size="sm" variant="ghost" onClick={() => decidir.mutate({ id: i.id, decisao: "descartado" })}>Descartar</Button></div>}
    </CardContent></Card>)}</div>
  </div>;
}

function AutomacoesView() {
  const p = useQuery<{ modo: string }>({ queryKey: ["central-marketing", "publicador"], queryFn: () => apiRequest("/api/central-marketing/publicador", { noCache: true }) as Promise<any>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const linhas: Array<[string, string, string]> = [
    ["Publicador próprio", p.isLoading ? "…" : p.data?.modo === "real" ? "Publicando" : "Parado", "Publica no Instagram os cards aprovados, no horário do card."],
        ["Radar (todo dia)", "Ligado", "A rotina diária grava as oportunidades do Vigia na lista Central — Sistema; o Radar mostra com data e selo de quente (48 h) e você decide."],
    ["Alertas no celular (Pushover)", "Testado, a agendar", "Os 5 alertas do plano, pelo formatador padrão, de hora em hora das 9h às 21h."],
  ];
  return <Card><CardContent className="overflow-x-auto p-4"><table className="w-full min-w-[620px] text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-2">Automação</th><th>Estado</th><th>O que faz</th></tr></thead>
    <tbody>{linhas.map(([n, e, t]) => <tr key={n} className="border-b border-slate-100 align-top"><td className="py-2 font-semibold">{n}</td><td className="whitespace-nowrap pr-3">{e}</td><td className="text-slate-600">{t}</td></tr>)}</tbody></table></CardContent></Card>;
}

// Stories > fila, progresso e geração de caixinhas (sem agenda fixa no código).
type DiaFila = { dia: string; aprovadas: number; postadas: number; meta: number; completo: boolean; cards: CardMkt[] };
type ModoGerar = "publicar" | "gravar";
type FilaCx = { meta: number; hojeEncerrado?: boolean; hoje: DiaFila; dias: DiaFila[]; fila: CardMkt[]; gravar: CardMkt[]; gravados?: CardMkt[]; proximoDia: string | null; vencidas?: string[]; gerar: { estado: string; parado?: boolean; tema: string; texto?: string; destino?: string; modo?: ModoGerar; quantidade: number; criadas: number; novasIa?: number; aviso: string } | null };
// Caixinha exposta na fila: bate o olho, lê e decide sem abrir (Kaue, 01/11).
function CaixinhaFilaCard({ c, vencida, hojeEncerrado, onOpen }: { c: CardMkt; vencida?: boolean; hojeEncerrado?: boolean; onOpen: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: (paraHoje: boolean) => apiRequest(`/api/central-marketing/aprovar/${c.id}`, { method: "POST", body: JSON.stringify({ paraHoje }) }),
    onSuccess: (_r, paraHoje) => { toast.success(paraHoje ? "Aprovada para hoje" : "Aprovada para o próximo dia"); qc.invalidateQueries({ queryKey: ["central-marketing"] }); }, onError: (e: Error) => toast.error(msgErro(e) || "Não foi possível aprovar") });
  return <div className="flex w-[46%] shrink-0 flex-col gap-1.5 sm:w-44">
    <button type="button" onClick={onOpen} className="flex flex-col gap-1.5 text-left">
      <Miniatura c={c} className="aspect-[9/16] w-full rounded-xl" />
      <span className="text-xs font-semibold leading-tight text-slate-800">{c.title}</span>
      {vencida && c.day ? <span className="w-fit rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">dia {ddmm(c.day)} passou</span> : null}
      <SeloSituacao c={c} />
    </button>
    {!arteTravada(c) && <div className="grid grid-cols-2 gap-1"><Button size="sm" className="h-auto whitespace-normal px-1 py-1.5 text-xs" disabled={m.isPending || hojeEncerrado} title={hojeEncerrado ? "A caixinha de hoje já foi encerrada" : undefined} onClick={() => m.mutate(true)}>Para hoje</Button><Button size="sm" variant="outline" className="h-auto whitespace-normal px-1 py-1.5 text-xs" disabled={m.isPending} onClick={() => m.mutate(false)}>Próximo dia</Button></div>}
  </div>;
}
function CaixinhasFila({ hoje, modo, setModo }: { hoje: string; modo: ModoGerar; setModo: (m: ModoGerar) => void }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState<string | null>(null);
  const [texto, setTexto] = useState(""), [qtd, setQtd] = useState(3), [visual, setVisual] = useState<"variado" | "equipe" | "liso">("variado"), [abertura, setAbertura] = useState("");
  const q = useFilaCaixinhas();
  const gerar = useMutation({ mutationFn: (destino: "hoje" | "fila") => apiRequest("/api/central-marketing/caixinhas/gerar", { method: "POST", body: JSON.stringify({ texto, destino, quantidade: qtd, visual, abertura, ...(modo === "gravar" ? { modo } : {}) }) }), onSuccess: () => { toast.success("Pedido enviado ao Mac (até alguns minutos)."); qc.invalidateQueries({ queryKey: ["central-marketing", "caixinhas-fila"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const mover = useMutation({ mutationFn: ({ id, dia }: { id: string; dia: string }) => apiRequest(`/api/central-marketing/caixinhas/${id}/mover`, { method: "POST", body: JSON.stringify({ dia }) }), onSuccess: () => { toast.success("Caixinha movida"); qc.invalidateQueries({ queryKey: ["central-marketing"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const d = q.data, g = d.gerar, gerando = g?.estado === "pedido" || g?.estado === "andamento";
  const rotuloDia = (x: string) => `${WEEKDAY[new Date(x + "T12:00:00Z").getUTCDay()]} ${ddmm(x)}`;
  const hojeTravado = d.hojeEncerrado && modo !== "gravar"; // pergunta para gravar não é publicada: a caixinha encerrada não importa
  return <div className="flex flex-col gap-4 border-t border-slate-200 pt-4">
    <h2 className="text-lg font-bold text-slate-900">Caixinhas sob demanda</h2>
    <p className="-mt-3 text-sm text-slate-500">Peça quando quiser usar: tema, fundo e abertura do seu jeito. A fila guarda só o que você mandar para ela.</p>
    <div className={`rounded-xl p-4 ${d.hoje.completo ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}><b className="text-3xl">{d.hoje.aprovadas}/{d.meta}</b> <span className="text-sm font-semibold">aprovadas para hoje</span>
      <p className="text-sm">{d.fila.length} na fila esperando você.{d.proximoDia ? ` A próxima aprovada entra em ${rotuloDia(d.proximoDia)}.` : ""} Nada sai antes de você abrir a caixinha do dia.</p></div>
    <Card id="gerar-caixinhas"><CardHeader className="pb-2"><CardTitle className="text-base">Gerar mais caixinhas</CardTitle></CardHeader><CardContent className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Para que são as caixinhas" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm font-semibold sm:max-w-md">
        {([["publicar", "Para publicar"], ["gravar", "Para responder em vídeo"]] as Array<[ModoGerar, string]>).map(([m, l]) => <button key={m} type="button" role="radio" aria-checked={modo === m} onClick={() => setModo(m)} className={`rounded-md px-2 py-1.5 leading-tight ${modo === m ? "bg-white text-blue-800 shadow-sm" : "text-slate-600"}`}>{l}</button>)}
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">O que você quer?<input type="text" maxLength={200} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: publicidade, ou como escolher o ROAS na promoção" className="rounded-md border border-slate-300 p-2 font-normal" /></label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col text-sm">Fundo<select value={visual} onChange={(e) => setVisual(e.target.value as typeof visual)} className="rounded-md border border-slate-300 p-1.5"><option value="variado">Variado (azul, degradê e fotos)</option><option value="equipe">Só fotos reais da equipe</option><option value="liso">Só azul (sem foto)</option></select></label>
        <label className="flex min-w-48 flex-1 flex-col text-sm">Abertura da resposta (opcional)<input type="text" maxLength={120} value={abertura} onChange={(e) => setAbertura(e.target.value)} placeholder="Ex.: Essa chegou de um aluno da comunidade:" className="rounded-md border border-slate-300 p-1.5" /></label>
        <label className="flex flex-col text-sm">Quantidade<input type="number" min={1} max={30} value={qtd} onChange={(e) => setQtd(Number(e.target.value))} className="w-24 rounded-md border border-slate-300 p-1.5" /></label>
        <Button disabled={gerar.isPending || gerando || hojeTravado || qtd < 1 || qtd > 30} title={hojeTravado ? "A caixinha de hoje já foi encerrada" : undefined} onClick={() => gerar.mutate("hoje")}>{gerando ? "Gerando…" : "Gerar para hoje"}</Button>
        <Button variant="outline" disabled={gerar.isPending || gerando || qtd < 1 || qtd > 30} onClick={() => gerar.mutate("fila")}>Gerar para a fila</Button></div>
      <p className="text-xs text-slate-500">{modo === "gravar" ? "Só a pergunta, sem resposta na imagem. Chega em \"Para você gravar\" e nunca é publicada. Hoje não respeita a meta diária." : "Primeiro usa o banco validado. Se faltar, a IA cria a partir dos SOPs. Tudo chega para você aprovar; nada sai sozinho."}</p>
      {g?.estado === "pronta" && <p className="text-sm text-emerald-700">Último pedido: {g.criadas} criada(s){g.novasIa ? `, ${g.novasIa} nova(s) pela IA` : ""}{g.modo === "gravar" ? " para gravar" : ""}{g.destino === "hoje" ? " para hoje" : " na fila"}. {g.aviso}</p>}
      {g?.estado === "erro" && <p className="text-sm text-red-700">{g.parado ? "O Mac não respondeu em 30 minutos. Confira se ele está ligado e tente de novo." : "O último pedido deu erro no Mac. Tente de novo."}</p>}
    </CardContent></Card>
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">Fila ({d.fila.length})<AprovarTodas ids={d.fila.filter((c) => !arteTravada(c)).map((c) => c.id)} /></CardTitle></CardHeader><CardContent className="flex flex-col gap-1">
      {d.fila.length ? <div className="flex flex-wrap gap-3">{d.fila.map((c) => <CaixinhaFilaCard key={c.id} c={c} vencida={d.vencidas?.includes(c.id)} hojeEncerrado={d.hojeEncerrado} onOpen={() => setAberto(c.id)} />)}</div> : <p className="text-sm text-slate-500">Fila vazia.</p>}
    </CardContent></Card>
    <Card><CardHeader className="pb-2"><CardTitle className="text-base">Dias</CardTitle></CardHeader><CardContent className="flex flex-col gap-3">
      {d.dias.filter((x) => x.aprovadas || x.dia === hoje).map((x) => <div key={x.dia} className="rounded-lg border border-slate-200 p-2">
        <p className="flex justify-between text-sm font-semibold"><span>{rotuloDia(x.dia)}{x.dia === hoje ? " · hoje" : ""}</span><span className={x.completo ? "text-emerald-700" : "text-amber-700"}>{x.aprovadas}/{x.meta}{x.postadas ? ` · ${x.postadas} no ar` : ""}</span></p>
        {x.cards.map((c) => <div key={c.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 py-1.5 text-sm"><button type="button" onClick={() => setAberto(c.id)} className="min-w-0 flex-1 text-left hover:text-blue-700">{c.title}{c.state === "postado" ? " ✓" : ""}</button>
          {c.state !== "postado" && <select aria-label={`Mover ${c.title}`} value="" disabled={mover.isPending} onChange={(e) => e.target.value && mover.mutate({ id: c.id, dia: e.target.value })} className="rounded border border-slate-300 p-1 text-xs"><option value="">Mover para…</option>{d.dias.filter((o) => o.dia !== x.dia && !o.completo).map((o) => <option key={o.dia} value={o.dia}>{rotuloDia(o.dia)} ({o.aprovadas}/{o.meta})</option>)}</select>}</div>)}
      </div>)}
    </CardContent></Card>
    {aberto && <CardModal id={aberto} onClose={() => setAberto(null)} />}
  </div>;
}

// ---- Vídeos 3D (PRJ-TI-009): pedido em texto livre, pauta para aprovar, vídeo para conferir. Nada aqui é agendado ou publicado. ----
type EstadoV3d = "roteiro-pedido" | "roteiro-andamento" | "pauta" | "video-pedido" | "video-andamento" | "video-pronto" | "erro" | "aprovado";
type AndamentoV3d = { etapa: string; rotulo: string; n: number; total: number; faltaS: number; em: number };
type ItemV3d = { id: string; titulo: string; pedido: string; estado: EstadoV3d; parado: boolean; criado: number; atualizado: number; video?: string | null; poster?: string | null; andamento?: AndamentoV3d | null };
type PainelV3d = { cards: ItemV3d[]; aberto: boolean; limites: { roteiros: { usados: number; limite: number }; videos: { usados: number; limite: number }; correcoes: number; texto: number } };
type DetalheV3d = ItemV3d & { tema: string; roteiro: string; direcao: string; legenda: string; notas: string; fontes: string; temPlano: boolean; hash: string; video: string | null; poster: string | null; andamento: AndamentoV3d | null; revisao: string; correcoes: number; motivoErro: string };
const MSG_APROVADO_V3D = "Aprovado: aguardando a decisão da licença para agendar";
const ESTADO_V3D: Record<EstadoV3d, [string, string]> = {
  "roteiro-pedido": ["Na fila para escrever o roteiro", "bg-slate-100 text-slate-700"], "roteiro-andamento": ["Escrevendo o roteiro", "bg-blue-100 text-blue-800"],
  pauta: ["Aguarda você aprovar a pauta", "bg-amber-100 text-amber-800"], "video-pedido": ["Na fila para criar o vídeo", "bg-slate-100 text-slate-700"],
  "video-andamento": ["Criando o vídeo", "bg-blue-100 text-blue-800"], "video-pronto": ["Vídeo pronto para você conferir", "bg-amber-100 text-amber-800"],
  erro: ["Deu erro", "bg-red-100 text-red-700"], aprovado: [MSG_APROVADO_V3D, "bg-emerald-100 text-emerald-800"],
};
const GRUPOS_V3D: Array<[string, EstadoV3d[]]> = [["Aguardando você", ["pauta", "video-pronto"]], ["Em andamento", ["roteiro-pedido", "roteiro-andamento", "video-pedido", "video-andamento"]], ["Com erro", ["erro"]], ["Aprovados", ["aprovado"]]];
const PARADO_V3D = "O Mac não respondeu ainda. O pedido continua na fila e roda quando ele voltar: confira se está ligado e com o VoiceStudio aberto.";
// Barra de tempo: a previsão vem do Mac (últimos vídeos); o segundo a segundo é só contagem local. Para em 97% até o Mac confirmar a etapa.
function BarraV3d({ a, estado }: { a?: AndamentoV3d | null; estado: EstadoV3d }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!a) return <div className="flex flex-col gap-1"><div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full w-1/4 animate-pulse rounded-full bg-blue-500" /></div><p className="text-xs text-slate-600">{estado === "roteiro-andamento" ? "Começando o roteiro..." : "Começando o vídeo..."}</p></div>;
  const passou = Math.max(0, (agora - a.em) / 1000), falta = Math.max(0, a.faltaS - passou);
  const base = (a.n - 1) / a.total, pct = Math.min(97, Math.round((base + (1 - base) * Math.min(1, passou / Math.max(1, a.faltaS))) * 100));
  const txt = falta < 30 ? "quase lá" : falta < 90 ? "falta cerca de 1 min" : `faltam cerca de ${Math.round(falta / 60)} min`;
  return <div className="flex flex-col gap-1" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Andamento do vídeo">
    <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600 transition-[width] duration-1000" style={{ width: `${pct}%` }} /></div>
    <p className="text-xs text-slate-600">{a.total > 1 ? `Etapa ${a.n} de ${a.total}: ` : ""}{a.rotulo} · {txt}</p></div>;
}
function SecaoV3d({ titulo, texto }: { titulo: string; texto: string }) {
  return <section className="flex min-w-0 flex-col gap-1 border-t border-slate-100 pt-3 first:border-t-0 first:pt-0"><h3 className="text-sm font-bold text-slate-900">{titulo}</h3>
    <p className="whitespace-pre-line text-sm leading-snug text-slate-700 [overflow-wrap:anywhere]">{texto || "(vazio)"}</p></section>;
}
function CardVideo3d({ id, limiteCorrecoes, onClose }: { id: string; limiteCorrecoes: number; onClose: () => void }) {
  const qc = useQueryClient();
  const [modo, setModo] = useState<"" | "corrigir" | "descartar">(""), [texto, setTexto] = useState("");
  const q = useQuery<DetalheV3d>({ queryKey: ["central-marketing", "videos3d", id], queryFn: () => apiRequest(`/api/central-marketing/videos3d/${id}`, { noCache: true }) as Promise<DetalheV3d>, retry: tentarSeOcupado, retryDelay: esperaOcupado });
  const feito = (msg: string, fechar = false) => { toast.success(msg); setModo(""); setTexto(""); qc.invalidateQueries({ queryKey: ["central-marketing"] }); if (fechar) onClose(); };
  const erro = (e: Error) => { toast.error(msgErro(e)); qc.invalidateQueries({ queryKey: ["central-marketing", "videos3d"] }); };
  const post = (acao: string, corpo?: unknown) => apiRequest(`/api/central-marketing/videos3d/${id}/${acao}`, { method: "POST", body: JSON.stringify(corpo ?? {}) });
  const aprovarPauta = useMutation({ mutationFn: (hash: string) => post("aprovar-pauta", { hash }), onSuccess: () => feito("Pauta aprovada. O vídeo entra na fila do Mac."), onError: erro });
  const corrigir = useMutation({ mutationFn: () => post("corrigir", { texto }), onSuccess: () => feito("Correção enviada. O roteiro volta para a fila.", true), onError: erro });
  const aprovarVideo = useMutation({ mutationFn: () => post("aprovar-video"), onSuccess: () => feito(MSG_APROVADO_V3D), onError: erro });
  const tentar = useMutation({ mutationFn: () => post("tentar"), onSuccess: () => feito("Pedido de novo na fila."), onError: erro });
  const descartar = useMutation({ mutationFn: () => apiRequest(`/api/central-marketing/descartar/${id}`, { method: "POST", body: JSON.stringify({ motivo: texto }) }), onSuccess: () => feito("Vídeo descartado.", true), onError: erro });
  const d = q.data, ocupadoAgora = aprovarPauta.isPending || corrigir.isPending || aprovarVideo.isPending || tentar.isPending || descartar.isPending;
  const naPauta = d?.estado === "pauta", noResultado = d?.estado === "video-pronto", acabou = (d?.correcoes || 0) >= limiteCorrecoes;
  const mostraPlano = d && (naPauta || noResultado || d.estado === "aprovado" || d.estado === "video-pedido" || d.estado === "video-andamento" || (d.estado === "erro" && d.temPlano));
  return <div className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-black/70 p-3 sm:p-6" onClick={onClose}>
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-3 overflow-x-hidden break-words rounded-2xl bg-white p-3 [overflow-wrap:anywhere] sm:p-5" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between gap-2">{d ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ESTADO_V3D[d.estado][1]}`}>{ESTADO_V3D[d.estado][0]}</span> : <span />}<Button variant="ghost" size="sm" onClick={onClose}>Fechar</Button></div>
      {q.isLoading ? <Loading /> : q.isError || !d ? <Erro e={q.error} /> : <>
        <h2 className="text-lg font-bold leading-tight text-slate-900">{d.titulo}</h2>
        {d.parado && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{PARADO_V3D}</p>}
        {d.estado === "erro" && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{d.motivoErro || "O Mac não conseguiu terminar este pedido."}</p>}
        {d.estado === "aprovado" && <p className="rounded-md bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{MSG_APROVADO_V3D}</p>}
        {(d.estado === "roteiro-andamento" || d.estado === "video-andamento") && <BarraV3d a={d.andamento} estado={d.estado} />}
        {d.video && (noResultado || d.estado === "aprovado") && <video controls playsInline preload="metadata" src={d.video} poster={d.poster || undefined} className="mx-auto aspect-[9/16] max-h-[70vh] w-full max-w-sm rounded-xl bg-black" />}
        {d.revisao && noResultado && <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">Revisor (só olha os quadros, não ouve): {d.revisao}</p>}
        {d.pedido && <SecaoV3d titulo="Seu pedido" texto={d.pedido} />}
        {mostraPlano && <>
          <SecaoV3d titulo="Tema" texto={d.tema} /><SecaoV3d titulo="Roteiro" texto={d.roteiro} /><SecaoV3d titulo="Direção" texto={d.direcao} />
          <SecaoV3d titulo="Legenda pronta" texto={d.legenda} /><SecaoV3d titulo="Notas" texto={d.notas} /><SecaoV3d titulo="Fontes" texto={d.fontes} />
        </>}
        {modo && <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-2">
          <label className="flex flex-col gap-1 text-sm font-semibold">{modo === "corrigir" ? "O que precisa corrigir?" : "Por que descartar?"}
            <textarea rows={4} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 bg-white p-2 font-normal" /></label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={ocupadoAgora} onClick={() => { setModo(""); setTexto(""); }}>Cancelar</Button>
            <Button disabled={ocupadoAgora || texto.trim().length < (modo === "corrigir" ? 3 : 5)} onClick={() => (modo === "corrigir" ? corrigir : descartar).mutate()}>{ocupadoAgora ? <Loader2 className="h-4 w-4 animate-spin" /> : modo === "corrigir" ? "Enviar correção" : "Descartar"}</Button>
          </div></div>}
        {!modo && <div className="flex flex-col gap-2 border-t border-slate-200 pt-3">
          {(naPauta || noResultado) && <p className="text-xs text-slate-500">Correções usadas: {d.correcoes} de {limiteCorrecoes}.</p>}
          <div className="flex flex-wrap gap-2 [&>*]:h-auto [&>*]:min-h-9 [&>*]:whitespace-normal [&>*]:leading-tight">
            {naPauta && <Button disabled={ocupadoAgora || !d.temPlano} onClick={() => aprovarPauta.mutate(d.hash)}>{aprovarPauta.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aprovar e criar o vídeo"}</Button>}
            {noResultado && <Button disabled={ocupadoAgora || !d.video} onClick={() => aprovarVideo.mutate()}>{aprovarVideo.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aprovar"}</Button>}
            {(naPauta || noResultado) && <Button variant="outline" disabled={ocupadoAgora || acabou} title={acabou ? "Limite de correções atingido" : undefined} onClick={() => setModo("corrigir")}>Pedir correção</Button>}
            {d.estado === "erro" && <Button disabled={ocupadoAgora} onClick={() => tentar.mutate()}>{tentar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Tentar de novo"}</Button>}
            {d.estado !== "aprovado" && <Button variant="ghost" disabled={ocupadoAgora} onClick={() => setModo("descartar")}>Descartar</Button>}
          </div></div>}
      </>}
    </div>
  </div>;
}
// 2 ideias por dia sobre a empresa (Kaue, 06/11). "Usar" só preenche o pedido para ele ajustar; nada é gerado sem o clique dele.
type SugV3d = { id: string; tema: string; ideia: string; direcao: string; imagens: string };
function SugestoesV3d({ onUsar }: { onUsar: (texto: string) => void }) {
  const qc = useQueryClient();
  const q = useQuery<{ sugestoes: SugV3d[]; restantes: number }>({ queryKey: ["central-marketing", "videos3d-sugestoes"], queryFn: () => apiRequest("/api/central-marketing/videos3d-sugestoes", { noCache: true }) as Promise<any>, retry: tentarSeOcupado, retryDelay: esperaOcupado, staleTime: 10 * 60_000 });
  const tirar = useMutation({ mutationFn: (id: string) => apiRequest(`/api/central-marketing/videos3d-sugestoes/${id}/tirar`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["central-marketing", "videos3d-sugestoes"] }), onError: (e: Error) => toast.error(msgErro(e)) });
  const texto = (s: SugV3d) => `${s.tema}\n${s.ideia}\nDireção visual: ${s.direcao}\nImagens e telas: ${s.imagens}`;
  if (q.isLoading) return <Card><CardContent className="p-4"><Loading /></CardContent></Card>;
  if (q.isError || !q.data) return <Card><CardContent className="p-4"><Erro e={q.error} /></CardContent></Card>;
  return <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">Sugestões de hoje para a empresa <span className="text-xs font-normal text-slate-500">{q.data.restantes} ideias no banco</span></CardTitle></CardHeader>
    <CardContent className="grid gap-3 md:grid-cols-2">
      {q.data.sugestoes.length ? q.data.sugestoes.map((s) => <div key={s.id} className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-slate-200 p-3 text-sm [overflow-wrap:anywhere]">
        <b>{s.tema}</b><p>{s.ideia}</p>
        <p className="text-slate-600"><span className="font-semibold">Direção visual:</span> {s.direcao}</p>
        <p className="text-slate-600"><span className="font-semibold">Imagens e telas:</span> {s.imagens}</p>
        <div className="mt-1 flex flex-wrap gap-2"><Button size="sm" onClick={() => { onUsar(texto(s)); tirar.mutate(s.id); }}>Usar e ajustar</Button><Button size="sm" variant="outline" disabled={tirar.isPending} onClick={() => tirar.mutate(s.id)}>Excluir</Button></div>
      </div>) : <p className="text-sm text-slate-500">Todas as ideias do banco já foram usadas ou excluídas.</p>}
      <p className="text-xs text-slate-500 md:col-span-2">"Usar e ajustar" só preenche o pedido abaixo. Ao solicitar, volta o roteiro, a direção e as imagens para você aprovar; o vídeo só é gerado depois disso. Excluir troca pela próxima ideia.</p>
    </CardContent></Card>;
}
function Videos3dView() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [texto, setTexto] = useState("");
  const q = useQuery<PainelV3d>({ queryKey: ["central-marketing", "videos3d"], queryFn: () => apiRequest("/api/central-marketing/videos3d", { noCache: true }) as Promise<PainelV3d>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (qq) => ((qq.state.data as PainelV3d | undefined)?.aberto ? 20_000 : 120_000) });
  const excluir = useMutation({ mutationFn: (id: string) => apiRequest(`/api/central-marketing/videos3d/${id}/excluir`, { method: "POST" }), onSuccess: () => { toast.success("Vídeo excluído."); qc.invalidateQueries({ queryKey: ["central-marketing", "videos3d"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const pedir = useMutation({ mutationFn: () => apiRequest("/api/central-marketing/videos3d", { method: "POST", body: JSON.stringify({ texto }) }), onSuccess: () => { toast.success("Pedido enviado. O Mac escreve o roteiro e ele volta aqui para você aprovar."); setTexto(""); qc.invalidateQueries({ queryKey: ["central-marketing", "videos3d"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const aberto = ID_CARD_FRONT.test(params.get("video") || "") ? params.get("video") : null;
  const fechar = () => setParams({}, { replace: true });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const { cards, limites: l, aberto: emAndamento } = q.data;
  const semRoteiros = l.roteiros.usados >= l.roteiros.limite, n = texto.trim().length;
  return <div className="flex flex-col gap-4">
    <SugestoesV3d onUsar={(t) => { setTexto(t.slice(0, l.texto)); document.getElementById("pedido-v3d")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} />
    <Card id="pedido-v3d"><CardHeader className="pb-2"><CardTitle className="text-base">Solicitar vídeo</CardTitle></CardHeader><CardContent className="flex flex-col gap-2">
      <textarea aria-label="O que você quer no vídeo" rows={4} maxLength={l.texto} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Quero um vídeo para a comunidade de vendedores do Mercado Livre, a Mercado Mind Club" className="w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-500">{n.toLocaleString("pt-BR")} / {l.texto.toLocaleString("pt-BR")} caracteres · hoje: {l.roteiros.usados} de {l.roteiros.limite} roteiros e {l.videos.usados} de {l.videos.limite} vídeos</span>
        <Button disabled={pedir.isPending || emAndamento || semRoteiros || n < 10} onClick={() => pedir.mutate()}>{pedir.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Solicitar vídeo"}</Button></div>
      {emAndamento && <p className="text-xs text-amber-800">Um vídeo por vez: espere o que está em andamento terminar.</p>}
      {semRoteiros && <p className="text-xs text-amber-800">Os roteiros de hoje acabaram. Amanhã libera de novo.</p>}
      <p className="text-xs text-slate-500">Você aprova o roteiro e a direção antes de o vídeo ser criado, e confere o vídeo pronto aqui. Nada é agendado nem publicado por esta tela.</p>
    </CardContent></Card>
    {!cards.length && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Nenhum vídeo pedido ainda.</p>}
    {GRUPOS_V3D.map(([grupo, estados]) => {
      const doGrupo = cards.filter((c) => estados.includes(c.estado));
      if (!doGrupo.length) return null;
      return <section key={grupo} className="flex flex-col gap-2"><h2 className="text-base font-bold text-slate-900">{grupo} ({doGrupo.length})</h2>
        <div className={grupo === "Em andamento" ? "flex flex-col gap-2" : "grid gap-2 sm:grid-cols-2"}>{doGrupo.map((c) => <article key={c.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3">
          {c.video && <video controls playsInline preload="metadata" src={c.video} poster={c.poster || undefined} className="mx-auto aspect-[9/16] max-h-[60vh] w-full max-w-xs rounded-lg bg-black" />}
          <button type="button" onClick={() => setParams({ video: c.id }, { replace: true })} className="flex min-w-0 flex-col gap-1.5 text-left hover:text-blue-700">
            <span className="font-semibold leading-tight [overflow-wrap:anywhere]">{c.titulo}</span>
            <span className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ${ESTADO_V3D[c.estado][1]}`}>{ESTADO_V3D[c.estado][0]}</span>
            {c.parado && <span className="text-xs text-amber-800">{PARADO_V3D}</span>}
            <span className="text-xs text-slate-500">Pedido em {quandoFoi(c.criado)}</span>
          </button>
          {(c.estado === "roteiro-andamento" || c.estado === "video-andamento") && !c.parado && <BarraV3d a={c.andamento} estado={c.estado} />}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setParams({ video: c.id }, { replace: true })}>Abrir</Button>
            {c.estado !== "roteiro-andamento" && c.estado !== "video-andamento" && <Button size="sm" variant="ghost" className="text-red-700 hover:text-red-800" disabled={excluir.isPending} onClick={() => { if (window.confirm(`Excluir "${c.titulo}"? Ele sai da lista e não pode ser publicado.`)) excluir.mutate(c.id); }}>Excluir</Button>}
          </div>
        </article>)}</div></section>;
    })}
    {aberto && <CardVideo3d key={aberto} id={aberto} limiteCorrecoes={l.correcoes} onClose={fechar} />}
  </div>;
}

// O que o Aprender tirou dos 28 dias e vai na próxima pauta (Kaue, 06/11): visível antes de gerar, com tirar, editar e acrescentar.
type Diretriz = { id: string; tipo: "replicar" | "evitar" | "variar" | "minha"; texto: string; base: string; ativa: boolean; editada?: boolean;
  post?: { link: string; thumb: string | null; legenda: string; tipo: string; dia: string; slot: string; intencao: string; alcance: number; salvos: number; envios: number; porMil: number; medianaPorMil: number } };
const COR_DIR: Record<Diretriz["tipo"], [string, string]> = { replicar: ["bg-emerald-100 text-emerald-800", "Replicar"], evitar: ["bg-red-100 text-red-700", "Evitar"], variar: ["bg-amber-100 text-amber-800", "Variar"], minha: ["bg-blue-100 text-blue-800", "Sua regra"] };
function DiretrizesPauta() {
  const qc = useQueryClient();
  const q = useQuery<{ diretrizes: Diretriz[]; erroInstagram: string | null; posts28: number }>({ queryKey: ["central-marketing", "diretrizes"], queryFn: () => apiRequest("/api/central-marketing/diretrizes", { noCache: true }) as Promise<any>, retry: tentarSeOcupado, retryDelay: esperaOcupado, staleTime: 5 * 60_000 });
  const m = useMutation({ mutationFn: (b: { acao: string; id?: string; texto?: string }) => apiRequest("/api/central-marketing/diretrizes", { method: "POST", body: JSON.stringify(b) }), onSuccess: () => { setEdit(null); setNova(""); qc.invalidateQueries({ queryKey: ["central-marketing", "diretrizes"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const [edit, setEdit] = useState<{ id: string; texto: string } | null>(null), [nova, setNova] = useState("");
  return <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
    <p className="text-sm font-bold">O que vai na próxima pauta <span className="font-normal text-slate-500">· tirado dos {q.data?.posts28 ?? "…"} posts dos últimos 28 dias</span></p>
    {q.isLoading ? <Loading /> : q.isError ? <Erro e={q.error} /> : <>
      {q.data?.erroInstagram && <p className="text-xs text-amber-700">Instagram: {q.data.erroInstagram}</p>}
      {!q.data?.diretrizes.length && <p className="text-sm text-slate-500">Ainda sem dado suficiente para tirar regra. Acrescente as suas abaixo.</p>}
      {q.data?.diretrizes.map((d) => <div key={d.id} className={`flex min-w-0 flex-col gap-1 rounded-md border p-2 text-sm ${d.ativa ? "border-slate-200" : "border-dashed border-slate-200 opacity-50"}`}>
        <div className="flex flex-wrap items-start gap-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COR_DIR[d.tipo][0]}`}>{COR_DIR[d.tipo][1]}</span>
          {edit?.id === d.id ? <textarea rows={2} value={edit.texto} onChange={(e) => setEdit({ id: d.id, texto: e.target.value })} className="min-w-0 flex-1 rounded-md border border-slate-300 p-1.5 text-sm" />
            : <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${d.ativa ? "" : "line-through"}`}>{d.texto}{d.editada && <i className="text-xs text-slate-400"> (editada)</i>}</span>}</div>
        {d.post ? <a href={d.post.link} target="_blank" rel="noreferrer" className="flex min-w-0 gap-3 rounded-md bg-slate-50 p-2 hover:bg-slate-100">
          {d.post.thumb ? <img src={d.post.thumb} alt="" className="h-16 w-14 shrink-0 rounded object-cover" /> : <span className="grid h-16 w-14 shrink-0 place-items-center rounded bg-slate-200 text-[10px] text-slate-500">sem capa</span>}
          <span className="flex min-w-0 flex-col gap-0.5 text-xs"><b className="text-slate-800">Post de {d.post.dia} às {d.post.slot} · {d.post.tipo} · intenção {d.post.intencao}</b>
            <span className="grid grid-cols-2 gap-x-3 sm:grid-cols-4"><span>Alcance <b>{nf(d.post.alcance)}</b></span><span>Salvos <b>{d.post.salvos}</b></span><span>Envios <b>{d.post.envios}</b></span><span>A cada mil <b>{String(d.post.porMil).replace(".", ",")}</b> <i className="not-italic text-slate-400">(mediana {String(d.post.medianaPorMil).replace(".", ",")})</i></span></span>
            <span className="text-blue-700">Abrir no Instagram →</span></span></a> : null}
        <div className="flex flex-wrap items-center gap-2 pl-1 text-xs text-slate-500"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{d.post ? "\"A cada mil\" = salvos + envios para cada mil pessoas alcançadas." : d.base}</span>
          {edit?.id === d.id ? <><Button size="sm" disabled={m.isPending} onClick={() => m.mutate({ acao: "editar", id: d.id, texto: edit.texto })}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button></>
            : <>{d.ativa && <Button size="sm" variant="ghost" onClick={() => setEdit({ id: d.id, texto: d.texto })}>Editar</Button>}
              <Button size="sm" variant="ghost" disabled={m.isPending} onClick={() => m.mutate({ acao: d.tipo === "minha" ? "apagar" : d.ativa ? "tirar" : "voltar", id: d.id })}>{d.tipo === "minha" ? "Apagar" : d.ativa ? "Tirar" : "Voltar"}</Button></>}</div>
      </div>)}
      <div className="flex gap-2"><input maxLength={300} value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Acrescentar uma regra sua, ex.: menos Black, mais bastidor da equipe" className="min-w-0 flex-1 rounded-md border border-slate-300 p-2 text-sm" />
        <Button size="sm" disabled={m.isPending || nova.trim().length < 3} onClick={() => m.mutate({ acao: "nova", texto: nova })}>Acrescentar</Button></div>
      <p className="text-xs text-slate-500">Só as regras ativas vão no pedido da pauta. A pauta gerada responde, nas observações, como aplicou cada uma.</p>
    </>}
  </div>;
}

// Tempo estimado (Kaue, 07/11), medido no teste de ponta a ponta: ideias ~60 s por parte de até 9 vagas (4 vagas: 67 s; 21 vagas em 3 partes: 193 s);
// roteiro ~60 s o primeiro e ~20 s cada um a mais na mesma chamada; arte ~ARTE_S por post (sem IA). Fila: até 10 s.
const ARTE_S = 45;
const est = { ideias: (v: number) => 20 + Math.ceil(Math.max(1, v) / 9) * 60, roteiro: (n: number) => 70 + Math.max(0, n - 1) * 20, arte: (n: number) => 15 + Math.max(1, n) * ARTE_S };
const tempo = (seg: number) => (seg < 90 ? "cerca de 1 min" : `cerca de ${Math.round(seg / 60)} min`);
const NAVEGAR = "Pode navegar livremente por outras abas ou fechar este painel: a geração continua no Mac e aparece aqui quando terminar.";
// Como fica a arte: espelha o central_arte.montar do Mac (07/11): o formato decide; o horário só quando o formato não diz. A IA não escolhe layout.
const FORMATOS_FRASE = ["frase", "página grifada", "opinião tweet"];
// Aula e Ideia desenhada (Kaue, 03/12): carrossel em desenho à mão, sem foto; os quadros vêm do roteiro (central_arte.FORMATOS_DESENHO no Mac).
const DESENHO: Record<string, string> = { "aula desenhada": "Carrossel de 7 a 9 slides em desenho à mão, um quadro por slide, sem foto.", "ideia desenhada": "Carrossel de 3 a 4 slides em desenho à mão, um diagrama por slide, quase sem texto e sem foto." };
function comoFicaArte(dia: string, hora: number, slides: number, formato = "") {
  const fmt = formato.trim().toLowerCase();
  if (DESENHO[fmt]) return DESENHO[fmt];
  const umSlide = slides ? slides <= 1 : FORMATOS_FRASE.includes(fmt);
  const frase = umSlide && (hora === 12 || FORMATOS_FRASE.includes(fmt)), ensina = fmt.startsWith("carrossel") || (hora === 10 && !frase);
  if (frase) return [2, 4, 6].includes(new Date(dia + "T12:00:00Z").getUTCDay()) ? "Frase impressa em página de livro empresarial (o modelo muda a cada dia de livro)." : "Frase escrita à mão em página de caderno.";
  if (ensina || slides !== 1) return "O diretor visual escolhe a capa e as imagens de cada slide (telas reais do Ads e do Mercado Livre, quadros de vídeo ou foto da equipe) olhando os posts dos dias em volta, para não repetir. Você vê a composição no roteiro, antes de aprovar.";
  return "Um slide com tela real ou foto, escolhido pelo diretor visual olhando os posts dos dias em volta.";
}

// Hoje à vista (Kaue, 07/11): coluna azul-clara com selo HOJE; dia que já passou fica apagado.
const COL_HOJE = "border-2 border-blue-600 bg-blue-50/70 shadow-md ring-2 ring-blue-200";
const SeloHoje = () => <span className="ml-1 rounded-full bg-blue-700 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-white">Hoje</span>;

// Planejar (Kaue, 06/11): o Calendário em modo edição. Mesma semana em colunas; mostra o que já está criado (cinza, abre o card)
// e as vagas da meta do dia (Ajustes). "Preencher vagas" pede ideias à IA; ele arrasta para outro dia, clica para trocar,
// aprova, e "Aplicar" manda escrever texto, legenda e arte: aí viram cards do Calendário. É uma esteira: ideia → aprovada → criada.
type PostPlano = { id: string; dia: string; hora: number; formato: string; tema: string; gancho: string; porque: string; funil: string; pedido?: string; aprovado: boolean; editado: boolean };
type PlanoMkt = { id: string; de: string; ate: string; estado: "pedido" | "andamento" | "pronto" | "erro" | "produzido"; parado: boolean; atualizado: number; posts: PostPlano[]; resumo: string; mudancas: string[]; observacoes: string; vagas: number;
  instrucoes: Array<{ texto: string; em: number; quem: string }>; travados: string[]; riscados: string[]; progresso?: { feitos: number; total: number; lote: number; lotes: number; inicio: number } | null };
// Roteiro (Kaue, 07/11): primeiro sai o texto e a legenda; ele revisa e aprova; só aí a arte é feita (sem IA).
type Roteiro = { dia: string; hora: number; formato: string; tema: string; funil: string; pilar: string; intencao: string; slides: string[]; pagina: string; legenda: string; confirmar: string; fontes: string;
  visual?: { estilo: string; resumo: string; slides: Array<{ formato: string; imagem: string }> } };
// Diretor visual (Kaue, 07/11): nomes dos formatos e das imagens que ele escolhe, para o roteiro mostrar como fica cada slide.
const NOME_FORMATO: Record<string, string> = { impacto: "Capa de impacto", capa_video: "Capa de vídeo", tweet_escuro: "Tweet com imagem", cinema: "Cinema (tela no meio)", caixinha: "Caixinha de pergunta", tarja: "Tarja azul", noticia_story: "Stories" };
const nomeImagem = (im: string) => im === "equipe" ? "foto da equipe" : im.startsWith("quadro:") ? "quadro de vídeo do Kaue" : im.startsWith("tela:") ? `tela real ${im.slice(5)}` : "imagem escolhida na hora da arte";
type Producao = { id?: string; criado?: number; atualizado?: number; estado: string; etapa?: string; parado?: boolean; criados: number; comArte?: number | null; vagas: number; posts?: Array<{ dia: string; hora: number; formato: string; tema: string }>; roteiros?: Roteiro[] } | null;
type Ocupado = { id: string; dia: string; hora: number; titulo: string; formato: CardMkt["formato"]; state: State; thumb: string | null };
type RespPlanejar = { plano: PlanoMkt | null; producao: Producao; producoes?: NonNullable<Producao>[]; calendario: Ocupado[]; formatos: string[]; horas: number[]; feed: number };
type ItemPlan = { tipo: "criado"; hora: number; o: Ocupado } | { tipo: "criando"; hora: number; tema: string; formato: string; etapa: string } | { tipo: "roteiro"; hora: number; r: Roteiro; de: string } | { tipo: "ideia"; hora: number; p: PostPlano } | { tipo: "vaga"; hora: number };
const STATE_ROT: Partial<Record<State, string>> = { revisao: "em revisão", aprovado: "aprovado", programado: "programado", postado: "no ar" };
const rotDia = (d: string) => `${WEEKDAY[new Date(d + "T12:00:00Z").getUTCDay()]} ${ddmm(d)}`;
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
const somaDias = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const FILTROS: Array<["todos" | "criados" | "preencher", string]> = [["todos", "Todos"], ["criados", "Já criados"], ["preencher", "A preencher"]];
// Produção viva: na fila, criando, ou acabou há pouco e o card ainda não apareceu (o Calendário guarda a lista por até 1 min).
const prodViva = (g: NonNullable<Producao>) => ["pedido", "andamento"].includes(g.estado) || (g.estado === "pronta" && (g.atualizado || 0) > Date.now() - 3 * 60_000);
const tituloCard = (t: string) => t.replace(/^@[^—]+—\s*\d{2}\/\d{2}\s*—\s*/, "").replace(/\s*\(\d+h\)$/, "");

function PlanejarView() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const cardAberto = params.get("card");
  const [modo, setModo] = useState<"semana" | "dia">("semana"), [offset, setOffset] = useState(0), [filtro, setFiltro] = useState<"todos" | "criados" | "preencher">("todos");
  const [aberto, setAberto] = useState<{ dia: string; hora: number } | null>(null), [arrastando, setArrastando] = useState<string | null>(null), [alvo, setAlvo] = useState<string | null>(null);
  const [corrDia, setCorrDia] = useState<string | null>(null), [corrDiaTxt, setCorrDiaTxt] = useState(""), [pedidoTxt, setPedidoTxt] = useState(""), [revisao, setRevisao] = useState(false);
  const agora = new Date(Date.now() - 3 * 3600_000), hoje = agora.toISOString().slice(0, 10), horaAgora = agora.getUTCHours();
  const de = modo === "dia" ? somaDias(hoje, offset) : somaDias(hoje, -((agora.getUTCDay() + 6) % 7) + offset * 7);
  const dias = modo === "dia" ? [de] : Array.from({ length: 7 }, (_, i) => somaDias(de, i)), ate = dias[dias.length - 1];
  const chave = ["central-marketing", "planejar", de, ate];
  const q = useQuery<RespPlanejar>({ queryKey: chave, queryFn: () => apiRequest(`/api/central-marketing/planejar?de=${de}&ate=${ate}`, { noCache: true }) as Promise<RespPlanejar>, retry: tentarSeOcupado, retryDelay: esperaOcupado, placeholderData: keepPreviousData,
    refetchInterval: (qq) => { const d = qq.state.data as RespPlanejar | undefined; return ["pedido", "andamento"].includes(d?.plano?.estado || "") || (d?.producoes || (d?.producao ? [d.producao] : [])).some(prodViva) ? 10_000 : false; } });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["central-marketing", "planejar"] });
  const erro = (e: Error) => { toast.error(msgErro(e)); recarregar(); };
  const p = q.data?.plano && q.data.plano.estado !== "produzido" ? q.data.plano : null;
  const api = (caminho: string, body: unknown) => apiRequest(`/api/central-marketing/planejar/${p?.id || "novo"}/${caminho}`, { method: "POST", body: JSON.stringify(body) });
  // Mudança na hora (arrastar, aprovar): a tela muda já e o servidor confirma depois.
  const otimista = (muda: (posts: PostPlano[]) => PostPlano[]) => qc.setQueryData<RespPlanejar>(chave, (d) => d && d.plano ? { ...d, plano: { ...d.plano, posts: muda(d.plano.posts) } } : d);
  const preencher = useMutation({ mutationFn: (instrucao: string) => apiRequest("/api/central-marketing/planejar", { method: "POST", body: JSON.stringify({ de, ate, instrucao }) }), onSuccess: () => { setPedidoTxt(""); recarregar(); }, onError: erro });
  const corrigir = useMutation({ mutationFn: (b: { texto?: string; riscados?: string[]; dia: string }) => api("corrigir", { texto: b.texto || "", travados: [], riscados: b.riscados || [], dia: b.dia }), onSuccess: () => { setCorrDia(null); setCorrDiaTxt(""); setAberto(null); recarregar(); }, onError: erro });
  const aprovar = useMutation({ mutationFn: (b: { ids: string[]; aprovado: boolean }) => api("aprovar", b), onMutate: (b) => otimista((ps) => ps.map((x) => b.ids.includes(x.id) ? { ...x, aprovado: b.aprovado } : x)), onSuccess: recarregar, onError: erro });
  const salvar = useMutation({ mutationFn: (b: Record<string, any>) => api("post", b),
    onMutate: (b) => { if (!b.id) return; const novo = `${b.dia}-${b.hora}`;
      otimista((ps) => { const a = ps.find((x) => x.id === b.id); return ps.map((x) => x.id === b.id ? { ...x, ...b, id: novo, editado: true } : a && x.id === novo ? { ...x, dia: a.dia, hora: a.hora, id: a.id } : x); }); },
    onSuccess: () => { setAberto(null); recarregar(); }, onError: erro });
  const remover = useMutation({ mutationFn: (id: string) => api("remover", { post: id }), onMutate: (id) => otimista((ps) => ps.filter((x) => x.id !== id)), onSuccess: () => { setAberto(null); recarregar(); }, onError: erro });
  // Gerar agora (Kaue, 06/11): um horário, formato + tema + pedido; o painel fica acompanhando até o post chegar pronto.
  const [gerados, setGerados] = useState<string[]>([]);
  const gerar = useMutation({ mutationFn: (b: Record<string, unknown>) => apiRequest("/api/central-marketing/planejar/gerar-agora", { method: "POST", body: JSON.stringify(b) }),
    onMutate: (b) => setGerados((g) => [...new Set([...g, `${b.dia}-${b.hora}`])]), onSuccess: recarregar,
    onError: (e: Error, b) => { setGerados((g) => g.filter((x) => x !== `${b.dia}-${b.hora}`)); erro(e); } });
  const aplicar = useMutation({ mutationFn: (ids: string[]) => api("produzir", { ids }) as Promise<{ montados: number; restam: number }>, onSuccess: (r) => { toast.success(`${r.montados} roteiro(s) sendo escritos. Quando chegarem, revise e aprove: só então a arte é feita.`); recarregar(); }, onError: erro });
  const rot = (caminho: string, id: string, body: unknown) => apiRequest(`/api/central-marketing/planejar/roteiro/${id}/${caminho}`, { method: "POST", body: JSON.stringify(body) });
  const aprovarRot = useMutation({ mutationFn: (b: { de: string; itens: Array<Record<string, unknown>> }) => rot("aprovar", b.de, { itens: b.itens }) as Promise<{ enviados: number }>,
    onMutate: (b) => setGerados((g) => [...new Set([...g, ...b.itens.map((x) => `${x.dia}-${x.hora}`)])]),
    onSuccess: (r) => { setAberto(null); toast.success(`${r.enviados} post(s) indo para a arte (${tempo(est.arte(r.enviados))}). Ficam amarelos no calendário enquanto a arte é feita.`); recarregar(); }, onError: erro });
  const refazerRot = useMutation({ mutationFn: (b: { de: string; dia: string; hora: number; pedido: string }) => rot("refazer", b.de, b), onMutate: (b) => setGerados((g) => [...new Set([...g, `${b.dia}-${b.hora}`])]), onSuccess: recarregar, onError: erro });
  const descartarRot = useMutation({ mutationFn: (b: { de: string; dia: string; hora: number }) => rot("descartar", b.de, b), onSuccess: () => { setAberto(null); recarregar(); }, onError: erro });
  const qr = useQuery<{ reorganizacao: Reorg | null }>({ queryKey: ["central-marketing", "reorganizar"], queryFn: () => apiRequest("/api/central-marketing/reorganizar", { noCache: true }) as Promise<{ reorganizacao: Reorg | null }>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (qq) => { const e = (qq.state.data as any)?.reorganizacao?.estado; return e === "pedido" || e === "andamento" ? 20_000 : false; } });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Erro e={q.error} />;
  const { horas, calendario: ocup, formatos } = q.data;
  const gerando = p?.estado === "pedido" || p?.estado === "andamento" || preencher.isPending, travado = gerando || aplicar.isPending;
  const geraDe = p && p.estado !== "pronto" && p.estado !== "erro" ? p.de : de, geraAte = p && p.estado !== "pronto" && p.estado !== "erro" ? p.ate : ate;
  // Revisão da semana à vista (Kaue, 07/11): a proposta aparece no próprio calendário, em laranja: de onde sai e para onde vai.
  const reorg = qr.data?.reorganizacao, mudas = reorg?.estado === "pronta" ? reorg.proposta?.mudancas || [] : [];
  const sai = (id: string) => mudas.find((m) => m.id === id) || null, chegam = (d: string) => mudas.filter((m) => m.dia === d);
  const prods = q.data.producoes || (q.data.producao ? [q.data.producao] : []), ativas = prods.filter(prodViva);
  const prodEm = (d: string, h: number) => ativas.find((g) => g.posts?.some((x) => x.dia === d && x.hora === h)), produzindo = ativas.length > 0;
  const nCriando = ativas.reduce((n, g) => n + (g.posts?.length || 0), 0);
  const roteiros = prods.filter((g) => g.estado === "roteiro").flatMap((g) => (g.roteiros || []).map((r) => ({ r, de: String(g.id) })));
  const roteiroEm = (d: string, h: number) => roteiros.find((x) => x.r.dia === d && x.r.hora === h) || null;
  const rotVisiveis = roteiros.filter((x) => dias.includes(x.r.dia));
  const futuro = (d: string, h: number) => d > hoje || (d === hoje && h > horaAgora + 1);
  const ideias = (p?.posts || []).filter((x) => dias.includes(x.dia));
  const itensDo = (d: string): ItemPlan[] => {
    const out: ItemPlan[] = ocup.filter((o) => o.dia === d).map((o) => ({ tipo: "criado" as const, hora: o.hora, o }));
    for (const h of horas) {
      if (out.some((i) => i.hora === h)) continue;
      const g = prodEm(d, h), c = g?.posts?.find((x) => x.dia === d && x.hora === h), s = ideias.find((x) => x.dia === d && x.hora === h), rt = roteiroEm(d, h);
      if (c) out.push({ tipo: "criando", hora: h, tema: c.tema, formato: c.formato, etapa: g?.etapa || "" });
      else if (rt) out.push({ tipo: "roteiro", hora: h, r: rt.r, de: rt.de });
      else if (s) out.push({ tipo: "ideia", hora: h, p: s });
      else if (futuro(d, h)) out.push({ tipo: "vaga", hora: h });
    }
    return out.filter((i) => filtro === "todos" || (filtro === "criados" ? i.tipo === "criado" : i.tipo !== "criado")).sort((a, b) => a.hora - b.hora);
  };
  const nCriados = dias.reduce((s, d) => s + ocup.filter((o) => o.dia === d).length, 0);
  const nVagas = dias.reduce((s, d) => s + horas.filter((h) => futuro(d, h) && !ocup.some((o) => o.dia === d && o.hora === h) && !ideias.some((x) => x.dia === d && x.hora === h) && !prodEm(d, h) && !roteiroEm(d, h)).length, 0);
  const aprovadas = ideias.filter((x) => x.aprovado), aAprovar = ideias.filter((x) => !x.aprovado);
  const sel = aberto ? (p?.posts.find((x) => x.dia === aberto.dia && x.hora === aberto.hora) || null) : null;
  const soltar = (d: string, h: number) => { const s = p?.posts.find((x) => x.id === arrastando); setArrastando(null); setAlvo(null); if (s && (s.dia !== d || s.hora !== h)) salvar.mutate({ ...s, dia: d, hora: h, trocar: true }); };
  const periodo = modo === "dia" ? rotDia(de) : `${rotDia(de)} a ${rotDia(ate)}`;
  const statusDe = (d: string, h: number): StatusGerar | null => {
    if (!gerados.includes(`${d}-${h}`)) return null;
    const o = ocup.find((x) => x.dia === d && x.hora === h);
    if (o) return { tipo: "pronto", o };
    const g = prodEm(d, h);
    if (g) return { tipo: g.estado === "pedido" ? "fila" : "criando", desde: g.criado, fim: g.estado === "pronta", etapa: g.etapa || "" };
    if (prods.some((x) => x.estado === "erro" && x.posts?.some((y) => y.dia === d && y.hora === h))) return { tipo: "erro" };
    return { tipo: "fila", etapa: "roteiro" }; // pedido ainda não apareceu na lista: gerar agora sempre começa pelo roteiro
  };
  const rtAberto = aberto ? roteiroEm(aberto.dia, aberto.hora) : null;
  const stAberto = aberto && !rtAberto ? statusDe(aberto.dia, aberto.hora) : null;
  const nVagasPedido = p?.vagas || nVagas;
  const pg = p?.progresso, pgSeg = pg ? Math.max(0, (Date.now() - pg.inicio) / 1000) : 0;
  // A barra anda pelo tempo estimado e pula quando uma parte volta.
  const pgPct = pg ? Math.min(99, Math.max(pg.feitos / pg.total, Math.min(0.92, pgSeg / est.ideias(pg.total))) * 100) : 0;

  return <div className="flex flex-col gap-3">
    {cardAberto && ID_CARD_FRONT.test(cardAberto) && <CardModal id={cardAberto} onClose={() => { setParams((x) => { const n = new URLSearchParams(x); n.delete("card"); return n; }); recarregar(); }} />}
    {/* Navegação igual à do Calendário + filtro */}
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-md border border-slate-200 p-0.5">{(["semana", "dia"] as const).map((m) => <button key={m} type="button" onClick={() => { setModo(m); setOffset(0); }} className={`rounded px-3 py-1 text-sm font-semibold ${modo === m ? "bg-blue-700 text-white" : "text-slate-600"}`}>{m === "dia" ? "Dia" : "Semana"}</button>)}</div>
      <Button size="sm" variant="outline" onClick={() => setOffset(offset - 1)}>Anterior</Button>
      <Button size="sm" variant="outline" onClick={() => { setModo("dia"); setOffset(0); }}>Hoje</Button>
      <Button size="sm" variant="outline" onClick={() => setOffset(offset + 1)}>Próximo</Button>
      <b className="ml-1 text-sm">{periodo}</b>
      <div className="ml-auto flex rounded-md border border-slate-200 p-0.5">{FILTROS.map(([k, l]) => <button key={k} type="button" onClick={() => setFiltro(k)} className={`rounded px-3 py-1 text-sm font-semibold ${filtro === k ? "bg-slate-800 text-white" : "text-slate-600"}`}>{l}</button>)}</div>
    </div>

    {/* Esteira: vagas → ideias → aprovadas → aplicar */}
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
        <span><b className="text-slate-900">{nCriados}</b> já criado{nCriados === 1 ? "" : "s"}</span>
        <span><b className={nVagas ? "text-slate-900" : "text-emerald-700"}>{nVagas}</b> vaga{nVagas === 1 ? "" : "s"}</span>
        <span><b className="text-blue-700">{aAprovar.length}</b> ideia{aAprovar.length === 1 ? "" : "s"} para aprovar</span>
        <span><b className="text-blue-700">{aprovadas.length}</b> aprovada{aprovadas.length === 1 ? "" : "s"}</span>
        {rotVisiveis.length > 0 && <span><b className="text-violet-700">{rotVisiveis.length}</b> roteiro{rotVisiveis.length === 1 ? "" : "s"} para revisar</span>}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {gerando ? <span className="flex items-center gap-2 text-sm font-semibold text-blue-700"><Loader2 className="h-4 w-4 animate-spin" />Gerando ideias para {rotDia(geraDe)}{geraDe !== geraAte ? ` a ${rotDia(geraAte)}` : ""}</span>
          : nVagas > 0 && <>
            <input value={pedidoTxt} maxLength={600} onChange={(e) => setPedidoTxt(e.target.value)} placeholder="Opcional: mais bastidor, nada de Black…" className="w-56 rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
            <Button variant="outline" className="border-blue-300 text-blue-800" disabled={preencher.isPending} onClick={() => preencher.mutate(pedidoTxt)}>Preencher {nVagas} vaga{nVagas === 1 ? "" : "s"} com ideias</Button>
            <span className="text-[11px] text-slate-500">~{tempo(est.ideias(nVagas)).replace("cerca de ", "")}</span></>}
        {!gerando && aAprovar.length > 0 && <Button variant="outline" disabled={aprovar.isPending} onClick={() => aprovar.mutate({ ids: aAprovar.map((x) => x.id), aprovado: true })}>Aprovar as {aAprovar.length}</Button>}
        <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={!aprovadas.length || travado || produzindo} onClick={() => { if (confirm(`Escrever o roteiro de ${aprovadas.length} ideia(s) aprovada(s)? Sai o texto e a legenda de cada uma; a arte só depois que você aprovar o roteiro.\n\nTempo estimado: ${tempo(est.roteiro(aprovadas.length))}. ${NAVEGAR}`)) aplicar.mutate(aprovadas.map((x) => x.id)); }}>Escrever {aprovadas.length} roteiro{aprovadas.length === 1 ? "" : "s"}</Button>
        {rotVisiveis.length > 0 && <Button className="bg-violet-700 hover:bg-violet-800" disabled={aprovarRot.isPending} onClick={() => { if (confirm(`Aprovar ${rotVisiveis.length} roteiro(s) como estão e fazer a arte?\n\nTempo estimado: ${tempo(est.arte(rotVisiveis.length))}. ${NAVEGAR}`)) for (const de of [...new Set(rotVisiveis.map((x) => x.de))]) aprovarRot.mutate({ de, itens: rotVisiveis.filter((x) => x.de === de).map((x) => ({ dia: x.r.dia, hora: x.r.hora })) }); }}>Aprovar {rotVisiveis.length} roteiro{rotVisiveis.length === 1 ? "" : "s"} e fazer a arte</Button>}
      </div>
      {gerando && <div className="flex w-full flex-col gap-1">
        <div className="h-2.5 overflow-hidden rounded-full bg-blue-100"><div className={`h-full rounded-full bg-blue-600 transition-all duration-1000 ${pg ? "" : "w-1/12 animate-pulse"}`} style={pg ? { width: `${Math.max(4, pgPct)}%` } : undefined} /></div>
        <span className="text-xs font-semibold text-blue-900">Tempo estimado: {tempo(est.ideias(pg?.total || nVagasPedido))}. {NAVEGAR}</span>
        <span className="text-xs text-slate-600">{!pg ? (p?.estado === "pedido" || preencher.isPending ? "Na fila: o Mac pega o pedido em até 10 segundos." : "Lendo as regras e o calendário…")
          : `${pg.feitos} de ${pg.total} vaga${pg.total === 1 ? "" : "s"} prontas · ${pg.lote} de ${pg.lotes} parte${pg.lotes === 1 ? "" : "s"} · ${Math.floor(pgSeg / 60)}:${String(Math.floor(pgSeg % 60)).padStart(2, "0")} (cerca de 1 min por parte de até 9 vagas). As ideias já aparecem no calendário.`}</span>
      </div>}
    </div>
    {p?.estado === "erro" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{p.parado ? "O Mac não respondeu ao pedido de ideias. Confira se ele está ligado e clique em Preencher de novo." : "Deu erro ao gerar as ideias. Clique em Preencher de novo."}</p>}
    {p?.estado === "pronto" && p.observacoes && /Preencher de novo/.test(p.observacoes) && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{p.observacoes.match(/\d+ vaga\(s\) ficaram sem ideia[^.]*\./)?.[0] || "Algumas vagas ficaram sem ideia."} Clique em Preencher de novo para completar.</p>}
    {produzindo && <p className="flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><Loader2 className="h-4 w-4 shrink-0 animate-spin" /><span>{ativas.every((g) => g.etapa === "arte") ? <><b>Fazendo a arte de {nCriando} post(s)</b> · tempo estimado {tempo(est.arte(nCriando))}. Ficam prontos como "já criado" aqui e vão para Aprovar.</> : ativas.every((g) => g.etapa === "roteiro") ? <><b>Escrevendo {nCriando} roteiro(s)</b> (texto e legenda) · tempo estimado {tempo(est.roteiro(nCriando))}. Quando chegarem, ficam roxos aqui para você revisar.</> : <><b>Criando {nCriando} post(s)</b>.</>} {NAVEGAR}</span></p>}

    {/* Legenda: 4 estados, só */}
    <div className="flex flex-wrap gap-4 text-xs text-slate-600">
      <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-5 rounded bg-slate-200" />Já criado (clique para abrir)</span>
      <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-5 rounded border-2 border-dashed border-blue-500 bg-white" />Ideia (arraste para mudar de dia ou trocar com outra; clique para editar)</span>
      <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-5 rounded border-2 border-blue-700 bg-blue-100" />Ideia aprovada</span>
      <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-5 rounded border-2 border-violet-600 bg-violet-100" />Roteiro para revisar</span>
      <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-5 rounded border-2 border-dashed border-slate-300" />Vaga livre</span>
      {produzindo && <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-5 rounded bg-amber-200" />Em produção (roteiro ou arte sendo feitos)</span>}
      {mudas.length > 0 && <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-5 rounded border-2 border-dashed border-orange-500 bg-orange-50" />Revisão proposta (ainda não aplicada)</span>}
    </div>

    <div className="overflow-x-auto"><div className={`grid gap-2 ${modo === "dia" ? "grid-cols-1" : "min-w-[1050px] grid-cols-7"}`}>
      {dias.map((d) => {
        const itens = itensDo(d), doDia = ideias.filter((x) => x.dia === d), pendentes = doDia.filter((x) => !x.aprovado), cheio = ocup.filter((o) => o.dia === d && horas.includes(o.hora)).length;
        return <div key={d} className={`flex flex-col gap-2 rounded-lg border p-2 ${d === hoje ? COL_HOJE : d < hoje ? "border-slate-200 bg-slate-50 opacity-60" : "border-slate-200 bg-white"}`}>
          <div className="flex items-start justify-between gap-1">
            <div><b className={`text-sm ${d === hoje ? "text-blue-800" : ""}`}>{rotDia(d)}{d === hoje && <SeloHoje />}</b><span className="block text-[11px] text-slate-500">{cheio}/{horas.length} criados</span></div>
            {!travado && p && doDia.length > 0 && <div className="flex flex-col items-end gap-0.5 text-[11px] font-semibold">
              {pendentes.length > 0 && <button type="button" className="text-blue-700 hover:underline" onClick={() => aprovar.mutate({ ids: pendentes.map((x) => x.id), aprovado: true })}>Aprovar dia</button>}
              <button type="button" className="text-slate-500 hover:text-blue-700" onClick={() => { setCorrDia(corrDia === d ? null : d); setCorrDiaTxt(""); }}>Refazer ideias</button></div>}
          </div>
          {corrDia === d && <div className="flex flex-col gap-1 rounded-md bg-slate-50 p-1.5"><textarea autoFocus rows={2} value={corrDiaTxt} onChange={(e) => setCorrDiaTxt(e.target.value)} placeholder="O que está sem sentido? Ex.: tema repetido, quero um case" className="rounded border border-slate-300 p-1 text-xs" />
            <Button size="sm" disabled={corrigir.isPending} onClick={() => corrigir.mutate({ texto: corrDiaTxt, riscados: pendentes.map((x) => x.id), dia: d })}>Refazer as não aprovadas</Button></div>}
          {itens.map((i) => {
            const k = `${d}-${i.hora}`;
            if (i.tipo === "criado") return <button key={`c${i.o.id}`} type="button" onClick={() => setParams((x) => { const n = new URLSearchParams(x); n.set("card", i.o.id); return n; })} title={i.o.titulo}
              className="flex gap-2 rounded-lg bg-slate-100 p-2 text-left text-xs text-slate-600 hover:bg-slate-200">
              {i.o.thumb && <img src={i.o.thumb} alt="" className="h-12 w-9 shrink-0 rounded object-cover" />}
              <span className="flex min-w-0 flex-col gap-0.5"><b className="text-slate-800">{hh(i.hora)} <span className="font-semibold text-slate-500">· {i.o.formato === "reel" ? "Reels" : "já criado"}</span></b>
                <span className="line-clamp-2 text-slate-700">{tituloCard(i.o.titulo)}</span><span className="text-[10px] font-semibold uppercase text-slate-500">{STATE_ROT[i.o.state] || i.o.state}</span>
                {sai(i.o.id) && <span className="w-fit rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold text-white">→ vai para {rotDia(sai(i.o.id)!.dia)} {hh(sai(i.o.id)!.hora)}</span>}</span></button>;
            if (i.tipo === "criando") return <button key={`p${k}`} type="button" onClick={() => setAberto({ dia: d, hora: i.hora })} className="flex flex-col gap-0.5 rounded-lg bg-amber-100 p-2 text-left text-xs text-amber-900"><b className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />{hh(i.hora)} · {i.etapa === "roteiro" ? "escrevendo o roteiro" : i.etapa === "arte" ? "fazendo a arte" : "criando"}</b><span className="line-clamp-2">{i.formato} · {i.tema}</span></button>;
            if (i.tipo === "roteiro") return <button key={`r${k}`} type="button" onClick={() => setAberto({ dia: d, hora: i.hora })} className="flex flex-col gap-0.5 rounded-lg border-2 border-violet-600 bg-violet-50 p-2 text-left text-xs text-violet-950 hover:bg-violet-100">
              <b className="flex items-center justify-between gap-1">{hh(i.hora)}<span className="rounded-full bg-violet-700 px-2 py-0.5 text-[10px] font-semibold text-white">revisar roteiro</span></b>
              <span className="text-[11px] font-semibold text-violet-700">{i.r.formato}{i.r.funil ? ` · ${i.r.funil}` : ""}</span><span className="line-clamp-2 font-semibold">{(i.r.slides[0] || i.r.tema).split("\n")[0]}</span></button>;
            if (i.tipo === "vaga") return <button key={`v${k}`} type="button" disabled={travado}
              onDragOver={(e) => { if (arrastando) { e.preventDefault(); setAlvo(k); } }} onDragLeave={() => setAlvo(null)} onDrop={(e) => { e.preventDefault(); soltar(d, i.hora); }}
              onClick={() => setAberto({ dia: d, hora: i.hora })}
              className={`flex min-h-[72px] flex-col items-start justify-center gap-0.5 rounded-lg border-2 border-dashed p-2 text-left text-xs ${alvo === k ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-500 hover:border-blue-400 hover:text-blue-700"} ${gerando && d >= geraDe && d <= geraAte ? "animate-pulse" : ""}`}>
              <b>{hh(i.hora)} · vaga livre</b><span>{gerando && d >= geraDe && d <= geraAte ? "gerando ideia…" : arrastando ? "solte aqui" : "+ escrever ideia"}</span></button>;
            const s = i.p;
            return <div key={`i${s.id}`} draggable={!travado} onDragStart={(e) => { e.dataTransfer.setData("text/plain", s.id); e.dataTransfer.effectAllowed = "move"; setArrastando(s.id); }} onDragEnd={() => { setArrastando(null); setAlvo(null); }}
              onDragOver={(e) => { if (arrastando && arrastando !== s.id) { e.preventDefault(); setAlvo(k); } }} onDragLeave={() => setAlvo(null)} onDrop={(e) => { e.preventDefault(); soltar(d, i.hora); }}
              className={`flex flex-col gap-1 rounded-lg border-2 p-2 text-xs ${alvo === k ? "border-solid border-blue-600 ring-2 ring-blue-300" : s.aprovado ? "border-blue-700 bg-blue-50" : "border-dashed border-blue-500 bg-white"} ${arrastando === s.id ? "opacity-40" : ""} ${travado ? "" : "cursor-grab"}`}>
              <span className="flex items-center justify-between gap-1">
                <b className="text-slate-900">{hh(i.hora)}</b>
                {travado ? <span className="font-semibold text-blue-800">{s.aprovado ? "✓ aprovada" : "ideia"}</span>
                  : <button type="button" title={s.aprovado ? "Desaprovar" : "Aprovar esta ideia"} onClick={() => aprovar.mutate({ ids: [s.id], aprovado: !s.aprovado })}
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.aprovado ? "bg-blue-700 text-white hover:bg-red-600" : "bg-white text-blue-700 ring-1 ring-blue-400 hover:bg-blue-700 hover:text-white"}`}>{s.aprovado ? "✓ aprovada" : "Aprovar"}</button>}</span>
              <button type="button" onClick={() => setAberto({ dia: d, hora: i.hora })} className="flex flex-col gap-0.5 text-left">
                <span className="text-[11px] font-semibold text-slate-500">{s.formato}{s.funil ? ` · ${s.funil}` : ""}</span>
                <b className="line-clamp-2 text-[13px] leading-snug text-slate-900">{s.tema}</b>
                {s.gancho ? <span className="line-clamp-2 italic text-slate-600">“{s.gancho}”</span> : s.pedido && <span className="line-clamp-2 text-slate-600">{s.pedido}</span>}</button>
            </div>;
          })}
          {chegam(d).map((m) => <div key={`m${m.id}`} title={m.motivo} className="flex flex-col gap-0.5 rounded-lg border-2 border-dashed border-orange-500 bg-orange-50 p-2 text-xs text-orange-900">
            <b>{hh(m.hora)} · chega pela revisão</b><span className="line-clamp-2">{tituloCard(m.nome)}</span><span className="text-[10px] font-semibold">vem de {m.de_dia ? `${rotDia(m.de_dia)} ${m.de_hora ?? "—"}h` : "sem data"}</span></div>)}
          {!itens.length && <span className="p-2 text-xs text-slate-400">{filtro === "criados" ? "Nada criado" : filtro === "preencher" ? "Nada a preencher" : "Sem horários"}</span>}
        </div>;
      })}
    </div></div>

    {aberto && rtAberto && <RoteiroPainel key={`${rtAberto.de}-${aberto.dia}-${aberto.hora}`} r={rtAberto.r} pendente={aprovarRot.isPending || refazerRot.isPending || descartarRot.isPending} onFechar={() => setAberto(null)}
      onAprovar={(ed) => { aprovarRot.mutate({ de: rtAberto.de, itens: [{ dia: rtAberto.r.dia, hora: rtAberto.r.hora, ...ed }] }); }}
      onRefazer={(pedido) => refazerRot.mutate({ de: rtAberto.de, dia: rtAberto.r.dia, hora: rtAberto.r.hora, pedido })}
      onDescartar={() => { if (confirm("Descartar este roteiro? O horário volta a ficar livre.")) descartarRot.mutate({ de: rtAberto.de, dia: rtAberto.r.dia, hora: rtAberto.r.hora }); }} />}
    {aberto && !rtAberto && <EditorPostPlano key={`${aberto.dia}-${aberto.hora}-${stAberto ? "gerando" : sel?.tema || ""}`} dia={aberto.dia} hora={aberto.hora} post={sel} hoje={hoje} horaAgora={horaAgora} horas={horas} formatos={formatos} ocupados={ocup} posts={p?.posts || []} bloqueado={travado}
      pendente={salvar.isPending || remover.isPending || corrigir.isPending || aprovar.isPending || gerar.isPending} status={stAberto}
      onFechar={() => setAberto(null)} onSalvar={(b) => salvar.mutate(b)} onRemover={(id) => remover.mutate(id)} onAprovar={(id, a) => { aprovar.mutate({ ids: [id], aprovado: a }); setAberto(null); }}
      onOutra={(id, texto) => corrigir.mutate({ texto, riscados: [id], dia: aberto.dia })}
      onGerar={(b) => { setAberto({ dia: String(b.dia), hora: Number(b.hora) }); gerar.mutate(b); }}
      onAbrirCard={(id) => { setAberto(null); setParams((x) => { const n = new URLSearchParams(x); n.set("card", id); return n; }); }} />}

    {mudas.length > 0 && <p className="flex flex-wrap items-center gap-2 rounded-lg bg-orange-50 p-3 text-sm text-orange-900"><b>Proposta de revisão pronta: {mudas.length} mudança{mudas.length === 1 ? "" : "s"}</b> marcada{mudas.length === 1 ? "" : "s"} em laranja no calendário (→ vai para · chega).
      <Button size="sm" variant="outline" className="border-orange-300" onClick={() => setRevisao(true)}>Ver e aplicar</Button></p>}
    <button type="button" className="w-fit text-sm font-semibold text-slate-500 hover:text-blue-700" onClick={() => setRevisao(!revisao)}>{revisao ? "▾" : "▸"} Pedir revisão dos posts já criados</button>
    {revisao && <ReorganizarSemana abrirJa />}
  </div>;
}

// Painel lateral de um horário (Kaue, 06/11): formato e tema à vista, ele escreve o que quer e clica em Gerar.
// Post de feed não tem frase de capa para preencher: a capa, o texto, a legenda e a arte saem prontos do gerador.
type StatusGerar = { tipo: "fila" | "criando"; desde?: number; fim?: boolean; etapa?: string } | { tipo: "pronto"; o: Ocupado } | { tipo: "erro" };
const TEMAS_PILAR = ["Publicidade no Mercado Livre", "Operação que dá lucro", "Por dentro das contas", "Trajetória", "Bastidores"];
const ETAPAS_GERAR = ["Lendo o seu pedido", "Escrevendo o texto", "Escrevendo a legenda", "Fazendo a arte", "Conferindo tudo"];
const ETAPAS_ROTEIRO = ["Lendo o seu pedido", "Escrevendo a capa e o texto", "Escrevendo a legenda"], ETAPAS_ARTE = ["Montando os slides", "Fazendo a arte", "Conferindo tudo"];
const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-semibold transition ${on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-800"}`;
function EditorPostPlano({ dia, hora, post, hoje, horaAgora, horas, formatos, ocupados, posts, bloqueado, pendente, status, onFechar, onSalvar, onRemover, onAprovar, onOutra, onGerar, onAbrirCard }: {
  dia: string; hora: number; post: PostPlano | null; hoje: string; horaAgora: number; horas: number[]; formatos: string[]; ocupados: Ocupado[]; posts: PostPlano[]; bloqueado: boolean; pendente: boolean; status: StatusGerar | null; onFechar: () => void;
  onSalvar: (b: Record<string, unknown>) => void; onRemover: (id: string) => void; onAprovar: (id: string, a: boolean) => void; onOutra: (id: string, texto: string) => void;
  onGerar: (b: Record<string, unknown>) => void; onAbrirCard: (id: string) => void }) {
  const [f, setF] = useState({ dia, hora, formato: post?.formato || formatos[0], tema: post?.tema || "", pedido: post?.pedido || "" }), [mexer, setMexer] = useState(!post);
  const temaDoDia = SEMANA[(new Date(f.dia + "T12:00:00Z").getUTCDay() + 6) % 7][1];
  const livre = (d: string, h: number) => !ocupados.some((o) => o.dia === d && o.hora === h) && !posts.some((x) => x.dia === d && x.hora === h && x.id !== post?.id);
  const futuro = (d: string, h: number) => d > hoje || (d === hoje && h > horaAgora + 1);
  const mudou = !!post && (f.dia !== post.dia || f.hora !== post.hora || f.formato !== post.formato || f.tema !== post.tema || f.pedido !== (post.pedido || ""));
  const completo = !!f.formato && (f.tema.trim().length >= 3 || f.pedido.trim().length >= 10), lugarOk = livre(f.dia, f.hora) && futuro(f.dia, f.hora);
  // Gancho da IA só vai junto se ele não mexeu no tema nem escreveu pedido; senão o gerador cria a capa do zero.
  const corpo = () => ({ ...f, id: post?.id, gancho: post && f.tema === post.tema && !f.pedido.trim() ? post.gancho : "", porque: post?.porque || "", funil: post?.funil || "" });
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onFechar]);
  return <><div className="fixed inset-0 z-40 bg-slate-900/20" onClick={onFechar} />
  <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col gap-4 overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-2xl">
    <div className="flex items-center justify-between"><b className="text-lg">{status ? "Post" : post ? (post.aprovado ? "Ideia aprovada" : "Ideia") : "Novo post"} · {rotDia(status ? dia : f.dia)} às {hh(status ? hora : f.hora)}</b><Button size="sm" variant="ghost" onClick={onFechar}>Fechar</Button></div>
    {status ? <GerandoPost status={status} onFechar={onFechar} onAbrirCard={onAbrirCard} onDeNovo={() => onGerar(corpo())} /> : <>
      {post && <div className="flex flex-col gap-2 rounded-xl border-2 border-blue-200 bg-blue-50/60 p-3">
        <span className="text-[11px] font-bold uppercase tracking-wide text-blue-700">{post.porque === "Escolha sua." ? "Sua ideia" : "O que a IA sugeriu"}</span>
        <p className="flex flex-wrap gap-1.5 text-xs"><span className="rounded-full bg-blue-700 px-2 py-0.5 font-semibold text-white">{post.formato}</span>{post.funil && <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-blue-800 ring-1 ring-blue-200">{post.funil === "topo" ? "topo: alcance" : post.funil === "meio" ? "meio: ensina" : "fundo: leva ao diagnóstico"}</span>}</p>
        <b className="text-base leading-snug text-slate-900">{post.tema}</b>
        {post.gancho && <p className="text-sm text-slate-800"><span className="font-semibold text-slate-500">Capa: </span>“{post.gancho}”</p>}
        {post.pedido && <p className="text-sm text-slate-800"><span className="font-semibold text-slate-500">O que vai ser falado: </span>{post.pedido}</p>}
        {post.porque && post.porque !== "Escolha sua." && <p className="text-sm text-slate-700"><span className="font-semibold text-slate-500">Por quê: </span>{post.porque}</p>}
        <p className="text-sm text-slate-700"><span className="font-semibold text-slate-500">Como fica a arte: </span>{comoFicaArte(f.dia, f.hora, 0, f.formato)}</p>
      </div>}
      {post && !mexer && <button type="button" className="w-fit text-sm font-semibold text-blue-700 hover:underline" onClick={() => setMexer(true)}>Quer mudar algo antes? Formato, tema, dia ou um pedido seu</button>}
      {mexer && <>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">Dia<input type="date" min={hoje} value={f.dia} onChange={(e) => e.target.value && setF({ ...f, dia: e.target.value })} className="rounded-md border border-slate-300 p-1.5 text-sm font-normal" /></label>
        <label className="flex flex-col gap-1 text-xs font-semibold">Horário<select value={f.hora} onChange={(e) => setF({ ...f, hora: Number(e.target.value) })} className="rounded-md border border-slate-300 p-1.5 text-sm font-normal">{horas.map((h) => { const ok = livre(f.dia, h) && futuro(f.dia, h); return <option key={h} value={h} disabled={!ok}>{hh(h)}{ok ? "" : livre(f.dia, h) ? " (já passou)" : " (ocupado)"}</option>; })}</select></label>
      </div>
      <div className="flex flex-col gap-1.5"><span className="text-xs font-semibold">Formato</span>
        <div className="flex flex-wrap gap-1.5">{formatos.map((x) => <button key={x} type="button" className={chip(f.formato === x)} onClick={() => setF({ ...f, formato: x })}>{x}</button>)}</div></div>
      <div className="flex flex-col gap-1.5"><span className="text-xs font-semibold">Tema</span>
        <div className="flex flex-wrap gap-1.5">{[temaDoDia, ...TEMAS_PILAR.filter((t) => t !== temaDoDia)].map((t) => <button key={t} type="button" className={chip(f.tema === t)} onClick={() => setF({ ...f, tema: f.tema === t ? "" : t })}>{t}{t === temaDoDia && <span className={`ml-1 text-[10px] font-normal ${f.tema === t ? "text-blue-100" : "text-slate-400"}`}>tema do dia</span>}</button>)}</div>
        <input value={TEMAS_PILAR.includes(f.tema) || f.tema === temaDoDia ? "" : f.tema} maxLength={70} onChange={(e) => setF({ ...f, tema: e.target.value })} className="rounded-md border border-slate-300 p-2 text-sm" placeholder="Ou escreva outro tema" /></div>
      <label className="flex flex-col gap-1.5 text-xs font-semibold">O que você quer neste post?
        <textarea rows={4} maxLength={600} value={f.pedido} onChange={(e) => setF({ ...f, pedido: e.target.value })} className="rounded-md border border-slate-300 p-2 text-sm font-normal" placeholder="Ex.: conta o caso de um cliente que destravou as vendas arrumando o Ads. Tom direto, com um passo a passo no fim." /></label>
      </>}
      {!lugarOk && <p className="text-xs text-red-700">{livre(f.dia, f.hora) ? "Esse horário já passou ou está em cima da hora." : "Esse horário já tem post."} Escolha outro.</p>}
      <div className="flex flex-col gap-1.5">
        <Button className="h-11 w-full bg-blue-700 text-base hover:bg-blue-800" disabled={pendente || !completo || !lugarOk} onClick={() => onGerar(corpo())}><Sparkles className="mr-2 h-4 w-4" />{post ? "Escrever o roteiro desta ideia" : "Gerar roteiro"}</Button>
        <span className="text-center text-xs text-slate-600"><b>Tempo estimado: {tempo(est.roteiro(1))}.</b> Sai o roteiro slide a slide e a legenda; você confere e aprova, e só então a arte é feita.</span>
        <span className="text-center text-[11px] text-slate-500">{NAVEGAR}</span></div>
      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {!post && <Button variant="outline" disabled={pendente || bloqueado || !completo || !lugarOk} onClick={() => onSalvar(corpo())}>Guardar como ideia</Button>}
        {mudou && <Button variant="outline" disabled={pendente || bloqueado || !completo || !lugarOk} onClick={() => onSalvar(corpo())}>Salvar mudanças</Button>}
        {post && <Button variant="outline" disabled={pendente || bloqueado || mudou} onClick={() => onAprovar(post.id, !post.aprovado)}>{post.aprovado ? "Desaprovar" : "Aprovar para depois"}</Button>}
        {post && !post.aprovado && <Button variant="outline" disabled={pendente || bloqueado} title="A IA troca a ideia deste horário (usa o que você escreveu acima)" onClick={() => onOutra(post.id, f.pedido ? `No ${rotDia(dia)} às ${hh(hora)}: ${f.pedido}` : "")}>Outra ideia</Button>}
        {post && <Button variant="outline" className="text-red-700" disabled={pendente || bloqueado} onClick={() => onRemover(post.id)}>Tirar</Button>}
      </div>
    </>}
  </aside></>;
}

// Roteiro chegou (Kaue, 07/11): ele lê slide a slide, ajusta o texto se quiser e aprova; só aí a arte é feita, sem IA.
function RoteiroPainel({ r, pendente, onFechar, onAprovar, onRefazer, onDescartar }: { r: Roteiro; pendente: boolean; onFechar: () => void;
  onAprovar: (ed: { slides?: string[]; legenda?: string; pagina?: string }) => void; onRefazer: (pedido: string) => void; onDescartar: () => void }) {
  const [slides, setSlides] = useState(r.slides), [legenda, setLegenda] = useState(r.legenda), [pagina, setPagina] = useState(r.pagina), [pedido, setPedido] = useState(""), [refazer, setRefazer] = useState(false);
  const mudou = legenda !== r.legenda || pagina !== r.pagina || slides.join("\u0000") !== r.slides.join("\u0000");
  const tags = (legenda.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onFechar]);
  return <><div className="fixed inset-0 z-40 bg-slate-900/20" onClick={onFechar} />
  <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col gap-3 overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-2xl">
    <div className="flex items-center justify-between"><b className="text-lg">Roteiro · {rotDia(r.dia)} às {hh(r.hora)}</b><Button size="sm" variant="ghost" onClick={onFechar}>Fechar</Button></div>
    <p className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">{r.formato}</span>{r.funil && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{r.funil}</span>}<span className="text-slate-500">{r.tema}</span></p>
    {r.intencao && <p className="rounded-md bg-slate-50 p-2 text-sm text-slate-700"><b>Intenção:</b> {r.intencao}</p>}
    <div className="rounded-md border border-violet-200 bg-violet-50/50 p-2 text-sm text-slate-700"><b className="text-violet-800">Composição visual: </b>
      {r.visual?.estilo === "formatos" ? <>{r.visual.resumo || "Escolhida pelo diretor visual olhando os posts dos dias em volta."}
        <ol className="mt-1.5 flex flex-col gap-0.5 text-xs">{slides.map((_, i) => { const v = r.visual!.slides[i]; return <li key={i}><b>{i === 0 ? "Capa" : `Slide ${i + 1}`}:</b> {v ? `${NOME_FORMATO[v.formato] || v.formato} · ${nomeImagem(v.imagem)}` : "tweet com imagem (slide novo)"}</li>; })}</ol>
        <span className="mt-1 block text-[11px] text-slate-500">Na hora da arte ele confere de novo: capa diferente no dia, no máximo 3 posts com rosto por dia e tela sem repetir perto. Texto que não couber vai para o tweet.</span></>
        : r.visual?.estilo === "carrossel_azul" ? <>{r.visual.resumo} Carrossel azul Mercado Mind, com foto da equipe na capa e no último slide.</>
        : slides.length === 1 && FORMATOS_FRASE.includes(r.formato.trim().toLowerCase()) ? <>{comoFicaArte(r.dia, r.hora, 1, r.formato)}</>
        : DESENHO[r.formato.trim().toLowerCase()] ? <>{DESENHO[r.formato.trim().toLowerCase()]} {slides.length} slide{slides.length === 1 ? "" : "s"} neste roteiro.</>
        : <>Este roteiro veio sem a escolha do diretor visual: sai no modelo padrão do formato ({r.formato.toLowerCase().startsWith("carrossel") ? "carrossel azul com foto da equipe na capa e no fim" : "fotos reais com o texto embaixo"}). {slides.length} slide{slides.length === 1 ? "" : "s"}.</>}</div>
    {r.confirmar && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900"><b>Ponto para você conferir:</b> {r.confirmar} <span className="block text-xs text-amber-800">A IA não achou isso na metodologia do CÉREBRO (SOPs). Confira o texto ou ajuste o slide antes de aprovar.</span></p>}
    <div className="flex flex-col gap-2">{slides.map((x, i) => <label key={i} className="flex flex-col gap-1 text-xs font-semibold text-slate-600">{i === 0 ? "Capa" : i === slides.length - 1 && slides.length > 2 ? `Slide ${i + 1} · chamada` : `Slide ${i + 1}`}
      <textarea rows={Math.min(6, Math.max(2, Math.ceil(x.length / 55) + x.split("\n").length - 1))} maxLength={500} value={x} onChange={(e) => setSlides(slides.map((y, j) => (j === i ? e.target.value : y)))} className={`rounded-md border p-2 text-sm font-normal text-slate-900 ${i === 0 ? "border-violet-400 bg-violet-50/40 font-semibold" : "border-slate-300"}`} /></label>)}</div>
    {r.pagina && <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">Texto da página do livro<textarea rows={5} maxLength={800} value={pagina} onChange={(e) => setPagina(e.target.value)} className="rounded-md border border-slate-300 p-2 text-sm font-normal" /></label>}
    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">Legenda <span className={`font-normal ${tags === 5 ? "text-slate-400" : "text-red-700"}`}>{tags} de 5 hashtags</span>
      <textarea rows={7} maxLength={2200} value={legenda} onChange={(e) => setLegenda(e.target.value)} className="rounded-md border border-slate-300 p-2 text-sm font-normal" /></label>
    <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-3">
      <Button className="h-11 w-full bg-violet-700 text-base hover:bg-violet-800" disabled={pendente || slides.some((x) => !x.trim())} onClick={() => onAprovar(mudou ? { slides, legenda, pagina } : {})}><Check className="mr-2 h-4 w-4" />{mudou ? "Salvar, aprovar e fazer a arte" : "Aprovar e fazer a arte"}</Button>
      <span className="text-center text-xs text-slate-600"><b>Tempo estimado da arte: {tempo(est.arte(1))}.</b> Sai deste texto, sem nova chamada à IA; o post vai para Aprovar.</span>
      <span className="text-center text-[11px] text-slate-500">{NAVEGAR}</span></div>
    {refazer ? <div className="flex flex-col gap-1.5 rounded-md bg-slate-50 p-2"><textarea autoFocus rows={3} maxLength={600} value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="O que mudar? Ex.: capa mais forte, menos slides, termina com uma pergunta" className="rounded border border-slate-300 p-2 text-sm" />
      <div className="flex gap-2"><Button size="sm" disabled={pendente || pedido.trim().length < 5} onClick={() => onRefazer(pedido)}>Refazer roteiro</Button><Button size="sm" variant="ghost" onClick={() => setRefazer(false)}>Cancelar</Button></div></div>
      : <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={pendente} onClick={() => setRefazer(true)}>Pedir outro roteiro</Button><Button variant="outline" className="text-red-700" disabled={pendente} onClick={onDescartar}>Descartar</Button></div>}
  </aside></>;
}

// Enquanto o Mac cria: prévia animada com as etapas; quando o card chega no Calendário, mostra pronto com a arte.
function GerandoPost({ status, onFechar, onAbrirCard, onDeNovo }: { status: StatusGerar; onFechar: () => void; onAbrirCard: (id: string) => void; onDeNovo: () => void }) {
  const [inicio] = useState(() => (status.tipo === "fila" || status.tipo === "criando") && status.desde ? status.desde : Date.now()), [agora, setAgora] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (status.tipo === "pronto") return <div className="flex flex-col items-center gap-3 text-center">
    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 animate-in zoom-in duration-500"><Check className="h-6 w-6" /></span>
    <b className="text-lg">Pronto!</b>
    {status.o.thumb && <img src={status.o.thumb} alt="" className="w-56 rounded-xl shadow-lg animate-in fade-in slide-in-from-bottom-4 duration-700" />}
    <span className="text-sm text-slate-700">{tituloCard(status.o.titulo)}</span>
    <span className="text-xs text-slate-500">Já está no Calendário, em revisão.</span>
    <div className="flex gap-2"><Button className="bg-blue-700 hover:bg-blue-800" onClick={() => onAbrirCard(status.o.id)}>Abrir o post</Button><Button variant="outline" onClick={onFechar}>Fechar</Button></div>
  </div>;
  if (status.tipo === "erro") return <div className="flex flex-col gap-3 rounded-lg bg-red-50 p-4 text-sm text-red-800">
    <b>Não deu para criar este post.</b><span>O Mac devolveu erro. Tente de novo; se repetir, mude o pedido.</span>
    <Button className="w-fit" onClick={onDeNovo}>Tentar de novo</Button></div>;
  const seg = Math.max(0, (agora - inicio) / 1000), fila = status.tipo === "fila";
  const et = status.etapa === "roteiro" || !status.etapa ? ETAPAS_ROTEIRO : status.etapa === "arte" ? ETAPAS_ARTE : ETAPAS_GERAR, dur = status.etapa === "arte" ? est.arte(1) : est.roteiro(1);
  const etapa = fila ? -1 : status.tipo === "criando" && status.fim ? et.length - 1 : Math.min(et.length - 1, Math.floor(seg / (dur / et.length)));
  const pct = Math.min(95, 4 + (seg / dur) * 100);
  return <div className="flex flex-col gap-4">
    <div className="relative mx-auto aspect-[4/5] w-56 overflow-hidden rounded-xl bg-gradient-to-br from-blue-700 via-blue-900 to-slate-900 shadow-lg">
      <div className="absolute inset-0 animate-pulse bg-gradient-to-t from-transparent via-white/10 to-transparent" />
      <div className="absolute inset-x-5 top-6 flex flex-col gap-2"><i className="h-2 w-16 animate-pulse rounded bg-white/40" /><i className="h-2 w-24 animate-pulse rounded bg-white/25" /></div>
      <div className="absolute inset-x-5 bottom-8 flex flex-col gap-2"><i className="h-4 w-full animate-pulse rounded bg-white/40" /><i className="h-4 w-4/5 animate-pulse rounded bg-white/40" /><i className="h-4 w-2/3 animate-pulse rounded bg-white/30" /></div>
      <Sparkles className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 animate-spin text-white/80 [animation-duration:3s]" />
    </div>
    <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600 transition-all duration-1000" style={{ width: `${pct}%` }} /></div>
    <ul className="flex flex-col gap-1.5 text-sm">
      {fila && <li className="flex items-center gap-2 font-semibold text-blue-800"><Loader2 className="h-4 w-4 animate-spin" />Na fila do Mac, começa já já</li>}
      {et.map((e, i) => <li key={e} className={`flex items-center gap-2 ${i < etapa ? "text-emerald-700" : i === etapa ? "font-semibold text-blue-800" : "text-slate-400"}`}>
        {i < etapa ? <Check className="h-4 w-4" /> : i === etapa ? <Loader2 className="h-4 w-4 animate-spin" /> : <i className="inline-block h-4 w-4 rounded-full border border-slate-300" />}{e}</li>)}
    </ul>
    <p className="text-xs text-slate-500">{Math.floor(seg / 60)}:{String(Math.floor(seg % 60)).padStart(2, "0")} · tempo estimado {tempo(status.etapa === "arte" ? est.arte(1) : est.roteiro(1))}. {NAVEGAR}</p>
  </div>;
}

// Reorganizar a semana: o Mac propõe, o Kaue vê antes x depois e só então aplica (Kaue, 01/11).
type MudReorg = { id: string; nome: string; de_dia: string; de_hora: number | null; dia: string; hora: number; status: string; motivo: string };
type Reorg = { id: string; estado: string; instrucao: string; incluirAprovados: boolean; resultado: { aplicadas: number; puladas: Array<{ nome: string; motivo: string }> } | null; proposta: { mudancas: MudReorg[]; resumo: string; observacoes: string; buracos: string[]; bloqueios: string[]; avisos: string[] } | null };
function ReorganizarSemana({ abrirJa = false }: { abrirJa?: boolean } = {}) {
  const qc = useQueryClient();
  const [abrir, setAbrir] = useState(abrirJa), [txt, setTxt] = useState(""), [aprov, setAprov] = useState(false), [dias, setDias] = useState(7);
  const q = useQuery<{ reorganizacao: Reorg | null }>({ queryKey: ["central-marketing", "reorganizar"], queryFn: () => apiRequest("/api/central-marketing/reorganizar", { noCache: true }) as Promise<{ reorganizacao: Reorg | null }>, retry: tentarSeOcupado, retryDelay: esperaOcupado,
    refetchInterval: (qq) => { const e = (qq.state.data as any)?.reorganizacao?.estado; return e === "pedido" || e === "andamento" ? 20_000 : false; } });
  const pedir = useMutation({ mutationFn: () => apiRequest("/api/central-marketing/reorganizar", { method: "POST", body: JSON.stringify({ instrucao: txt, incluirAprovados: aprov, dias }) }), onSuccess: () => { toast.success("Pedido enviado ao Mac."); qc.invalidateQueries({ queryKey: ["central-marketing", "reorganizar"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const r = q.data?.reorganizacao, p = r?.proposta;
  const aplicar = useMutation({ mutationFn: (conf: boolean) => apiRequest(`/api/central-marketing/reorganizar/${r!.id}/aplicar`, { method: "POST", body: JSON.stringify({ confirmaAprovados: conf }) }) as Promise<{ aplicadas: number; puladas: unknown[] }>, onSuccess: (x) => { x.puladas.length ? toast.warning(`${x.aplicadas} movido(s), ${x.puladas.length} não aplicado(s). Veja o motivo abaixo.`) : toast.success(`${x.aplicadas} card(s) movido(s)`); qc.invalidateQueries({ queryKey: ["central-marketing"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  const gerando = r?.estado === "pedido" || r?.estado === "andamento";
  const lugar = (d: string, h: number | null) => `${d ? `${WEEKDAY[new Date(d + "T12:00:00Z").getUTCDay()]} ${ddmm(d)}` : "sem data"} ${h ?? "—"}h`;
  const temAprov = p?.mudancas.some((m) => m.status === "aprovado");
  return <div className="flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
    <div className="flex items-center justify-between gap-2"><b className="text-sm">Reorganizar a semana</b><Button size="sm" variant="outline" onClick={() => setAbrir(!abrir)}>{abrir ? "Fechar" : "Reorganizar"}</Button></div>
    {abrir && <>
      <textarea rows={2} maxLength={500} aria-label="Instrução" value={txt} onChange={(e) => setTxt(e.target.value)} className="w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm" placeholder='Ex.: dê prioridade a posts da Black' />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={aprov} onChange={(e) => setAprov(e.target.checked)} /> Pode mover também os aprovados</label>
      <div className="flex flex-wrap items-center gap-1.5 text-sm"><span className="font-semibold">Período:</span>{([[7, "Esta semana"], [14, "2 semanas"], [28, "4 semanas"]] as const).map(([n, l]) => <button key={n} type="button" onClick={() => setDias(n)} className={chip(dias === n)}>{l}</button>)}</div>
      <p className="text-xs text-slate-600">Segue os Ajustes: a meta de feed por dia e os horários do feed. Se a meta subiu, ele puxa os posts mais à frente para encher os dias mais próximos.</p>
      <Button size="sm" className="w-fit" disabled={pedir.isPending || gerando} onClick={() => pedir.mutate()}>{gerando ? "Gerando…" : "Gerar proposta"}</Button>
      <p className="text-xs text-slate-500">Respeita funil, variedade de formato e o limite de Reels por dia. Só muda data e hora. Postado nunca muda. Nada é aplicado até você confirmar.</p>
      {gerando && <p className="flex items-center gap-2 text-sm text-blue-800"><Loader2 className="h-4 w-4 animate-spin" /> O Mac está montando a proposta (até 6 min).</p>}
      {r?.estado === "erro" && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">Não deu para gerar agora. Tente de novo.</p>}
      {r?.estado === "aplicada" && r.resultado && <div className="text-sm"><p className="font-semibold text-emerald-700">Última proposta aplicada: {r.resultado.aplicadas} movido(s).</p>{r.resultado.puladas.length > 0 && <><p className="mt-1 font-semibold text-amber-800">Não aplicado ({r.resultado.puladas.length}):</p><ul className="list-disc pl-5 text-amber-800">{r.resultado.puladas.map((x) => <li key={x.nome + x.motivo}>{x.nome.split(" — ").slice(-1)[0]}: {x.motivo}</li>)}</ul></>}</div>}
      {r?.estado === "pronta" && p && <div className="flex flex-col gap-2 rounded-lg bg-white p-2">
        {p.resumo && <p className="text-sm">{p.resumo}</p>}
        <div className="overflow-x-auto"><table className="w-full min-w-[440px] text-left text-xs"><thead><tr className="text-slate-500"><th>Card</th><th>Antes</th><th>Depois</th></tr></thead><tbody>{p.mudancas.map((m) => <tr key={m.id} className="border-t border-slate-100 align-top"><td className="py-1 pr-2 font-medium">{m.nome.split(" — ").slice(-1)[0]}{m.status === "aprovado" && <span className="ml-1 rounded bg-blue-100 px-1 text-blue-800">aprovado</span>}{m.motivo && <span className="block font-normal text-slate-500">{m.motivo}</span>}</td><td className="whitespace-nowrap pr-2 text-slate-500">{lugar(m.de_dia, m.de_hora)}</td><td className="whitespace-nowrap font-semibold">{lugar(m.dia, m.hora)}</td></tr>)}</tbody></table></div>
        {!p.mudancas.length && <p className="text-sm text-slate-500">A proposta não muda nada.</p>}
        {p.bloqueios.map((b) => <p key={b} className="rounded bg-red-50 p-1.5 text-xs font-semibold text-red-700">Bloqueio: {b}</p>)}
        {p.avisos.map((b) => <p key={b} className="rounded bg-amber-50 p-1.5 text-xs text-amber-800">Aviso: {b}</p>)}
        {p.buracos.length > 0 && <p className="text-xs text-slate-600"><b>Horários sem post:</b> {p.buracos.join(" · ")}. O agente não inventa post.</p>}
        {p.observacoes && <p className="text-xs text-slate-500">{p.observacoes}</p>}
        <Button size="sm" className="w-fit" disabled={aplicar.isPending || p.bloqueios.length > 0 || !p.mudancas.length} onClick={() => { const conf = !!temAprov && window.confirm("A proposta move cards já aprovados. Confirmar a mudança deles também?"); if (!temAprov || conf || window.confirm("Aplicar só nos cards em revisão?")) aplicar.mutate(conf); }}>Aplicar proposta</Button>
      </div>}
    </>}
  </div>;
}

const SEMANA: Array<[string, string, string]> = [["Segunda", "Diagnóstico de conta", "—"], ["Terça", "Dia de gravação", "Kaue grava os reels da semana"], ["Quarta", "Erros comuns", "—"], ["Quinta", "Aula da comunidade", "14h aula: banner, chamada, começando, trechos, como foi"], ["Sexta", "Bastidor da operação", "—"], ["Sábado", "Jornada do Herói", "—"], ["Domingo", "Leve / comunidade", "—"]];
// Melhores horários (Kaue, 07/11): sugere pelos posts do perfil; ele vê o porquê, usa ou ajusta à mão. Só grava ao salvar os Ajustes.
type HoraScore = { hora: number; n: number; indice: number; alcanceMedio: number; salvosEnviosMil: number; confianca: "dado" | "sinal" };
function MelhoresHorarios({ n, onUsar }: { n: number; onUsar: (hs: number[]) => void }) {
  const [ver, setVer] = useState(false);
  const q = useQuery<{ posts: number; de: string | null; ate: string | null; rank: HoraScore[]; sugeridos: number[] }>({ queryKey: ["central-marketing", "melhores-horarios", n], enabled: ver,
    queryFn: () => apiRequest(`/api/central-marketing/melhores-horarios?n=${n}`, { noCache: true }) as Promise<any>, staleTime: 30 * 60_000 });
  if (!ver) return <Button size="sm" variant="outline" className="w-fit" onClick={() => setVer(true)}><Sparkles className="mr-1.5 h-4 w-4" />Sugerir pelos melhores horários do perfil</Button>;
  if (q.isLoading) return <p className="flex items-center gap-2 text-sm text-blue-800"><Loader2 className="h-4 w-4 animate-spin" />Lendo os posts do Instagram (até 30 s)…</p>;
  if (q.isError || !q.data) return <p className="text-sm text-red-700">{msgErro(q.error as Error)} <button type="button" className="underline" onClick={() => q.refetch()}>Tentar de novo</button></p>;
  const d = q.data, top = Math.max(...d.rank.map((r) => r.indice), 1);
  return <div className="flex flex-col gap-2 rounded-lg border border-blue-200 bg-blue-50/50 p-3">
    <p className="text-sm"><b>Sugestão para {n} post{n === 1 ? "" : "s"} por dia: {d.sugeridos.map((h) => `${h}h`).join(", ")}</b></p>
    <p className="text-xs text-slate-600">Base: {d.posts} posts de {d.de ? ddmm(d.de) : "—"} a {d.ate ? ddmm(d.ate) : "—"}. Índice 1,0 = alcance normal para o tipo de post (reel com reel, carrossel com carrossel); acima de 1, o horário rende mais. Pelo menos 2 h entre os horários. "Pouco dado" = menos de 4 posts naquela hora.</p>
    <div className="flex flex-col gap-1">{[...d.rank].sort((a, b) => a.hora - b.hora).map((r) => <div key={r.hora} className="flex items-center gap-2 text-xs">
      <b className={`w-10 ${d.sugeridos.includes(r.hora) ? "text-blue-800" : "text-slate-600"}`}>{r.hora}h</b>
      <div className="h-3 flex-1 overflow-hidden rounded bg-white"><div className={`h-full rounded ${d.sugeridos.includes(r.hora) ? "bg-blue-600" : "bg-slate-300"}`} style={{ width: `${Math.max(3, (r.indice / top) * 100)}%` }} /></div>
      <span className="w-48 text-slate-600">índice {String(r.indice).replace(".", ",")} · {r.n} post{r.n === 1 ? "" : "s"}{r.confianca === "sinal" ? " · pouco dado" : ""}</span></div>)}</div>
    <div className="flex flex-wrap gap-2"><Button size="sm" className="bg-blue-700 hover:bg-blue-800" onClick={() => { onUsar(d.sugeridos); toast.success("Horários preenchidos. Confira e clique em Salvar."); }}>Usar estes horários</Button>
      <Button size="sm" variant="ghost" onClick={() => setVer(false)}>Fechar</Button></div>
    <p className="text-[11px] text-slate-500">Nada muda até você clicar em Salvar. Você pode trocar qualquer horário à mão depois.</p>
  </div>;
}
type ConfigC = { metas: { feed: number; reels: number; stories: number; caixinhas: number }; regras: { azul_max: number; formatos_min: number; reels_hora: number; funil: string; horas_feed: number[] } };
function ConfigView() {
  const qc = useQueryClient();
  const q = useQuery<ConfigC>({ queryKey: ["central-marketing", "config"], queryFn: () => apiRequest("/api/central-marketing/config", { noCache: true }) as Promise<ConfigC> });
  const [f, setF] = useState<ConfigC | null>(null);
  useEffect(() => { if (q.data && !f) setF(q.data); }, [q.data, f]);
  const m = useMutation({ mutationFn: () => apiRequest("/api/central-marketing/config", { method: "POST", body: JSON.stringify(f) }), onSuccess: () => { toast.success("Configurações salvas."); qc.invalidateQueries({ queryKey: ["central-marketing"] }); }, onError: (e: Error) => toast.error(msgErro(e)) });
  if (!f) return q.isError ? <Erro e={q.error} /> : <Loading />;
  const num = (rot: string, v: number, on: (n: number) => void, max = 50) => <label key={rot} className="flex flex-col gap-1 text-sm font-semibold">{rot}<input type="number" min={0} max={max} value={v} onChange={(e) => on(Math.trunc(Number(e.target.value)))} className="rounded-md border border-slate-300 p-2 font-normal" /></label>;
  const meta = (k: keyof ConfigC["metas"]) => (n: number) => setF({ ...f, metas: { ...f.metas, [k]: n } });
  const regra = (k: "azul_max" | "formatos_min" | "reels_hora") => (n: number) => setF({ ...f, regras: { ...f.regras, [k]: n } });
  return <Card><CardHeader className="pb-2"><CardTitle className="text-base">Metas por dia</CardTitle></CardHeader><CardContent className="flex flex-col gap-3">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{num("Feed", f.metas.feed, meta("feed"))}{num("Reels", f.metas.reels, meta("reels"))}{num("Stories e caixinhas", f.metas.stories, (n) => setF({ ...f, metas: { ...f.metas, stories: n, caixinhas: n } }))}</div>
    <div className="flex flex-col gap-1"><b className="text-sm">Horários do feed (um por post da meta)</b>
      <div className="flex flex-wrap gap-2">{Array.from({ length: Math.max(1, Math.min(12, f.metas.feed)) }, (_, i) => { const hs = f.regras.horas_feed || [10, 12, 18], v = hs[i] ?? "";
        return <label key={i} className="flex items-center gap-1 text-xs font-semibold text-slate-600">{i + 1}º<input type="number" min={6} max={23} value={v} onChange={(e) => { const n = [...hs]; n[i] = Math.trunc(Number(e.target.value)); setF({ ...f, regras: { ...f.regras, horas_feed: n } }); }} placeholder="auto" className="w-16 rounded-md border border-slate-300 p-1.5 text-sm font-normal" />h</label>; })}</div>
      <span className="text-xs text-slate-500">A aba Planejar abre uma vaga em cada um desses horários, todo dia. Mudou a meta do feed? Ajuste aqui; faltando horário, o sistema completa sozinho.</span>
      <MelhoresHorarios n={f.metas.feed} onUsar={(hs) => setF({ ...f, regras: { ...f.regras, horas_feed: hs } })} /></div>
    <b className="text-sm">Regras de "Reorganizar a semana" (você controla)</b>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{num("Azul: referência de variedade (só avisa)", f.regras.azul_max, regra("azul_max"), 21)}{num("Formatos: mínimo na semana", f.regras.formatos_min, regra("formatos_min"), 21)}{num("Hora do Reels", f.regras.reels_hora, regra("reels_hora"), 23)}</div>
    <label className="flex flex-col gap-1 text-sm font-semibold">Regra do funil (a IA segue ao sugerir ideias)<textarea rows={3} maxLength={1500} value={f.regras.funil} onChange={(e) => setF({ ...f, regras: { ...f.regras, funil: e.target.value } })} className="rounded-md border border-slate-300 p-2 font-normal" /></label>
    <Button className="w-fit" disabled={m.isPending} onClick={() => m.mutate()}>Salvar</Button>
    <p className="text-xs text-slate-500">Vale no painel (Hoje, indicadores, fila de caixinhas) e nas rotinas do Mac (alerta de stories, geração de caixinhas, reorganizar). O publicador não segura post por meta: ele publica o que você aprovou.</p>
  </CardContent></Card>;
}
function DescartesView() {
  const q = useQuery<{ descartes: Array<{ id: string; titulo: string; dia: string | null; motivo: string }> }>({ queryKey: ["central-marketing", "descartes"], queryFn: () => apiRequest("/api/central-marketing/descartes", { noCache: true }) as Promise<any> });
  return <Card><CardHeader className="pb-2"><CardTitle className="text-base">Posts descartados</CardTitle></CardHeader><CardContent className="flex flex-col gap-1 text-sm">
    {q.data?.descartes.length ? q.data.descartes.map((d) => <p key={d.id}><b>{d.titulo}</b>: {d.motivo || "(sem motivo)"}</p>) : <p className="text-slate-500">Nenhum até agora.</p>}
    <p className="text-xs text-slate-500">A geração de pauta lê esta lista para não repetir.</p></CardContent></Card>;
}
function RotinasView() {
  return <div className="flex flex-col gap-4">
    <ConfigView />
    <DescartesView />
    <Card><CardHeader className="pb-2"><CardTitle className="text-base">Semana padrão</CardTitle></CardHeader><CardContent className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-2">Dia</th><th>Tema</th><th>Extra</th></tr></thead>
        <tbody>{SEMANA.map(([d, t, e]) => <tr key={d} className="border-b border-slate-100"><td className="py-2 font-semibold">{d}</td><td>{t}</td><td className="text-slate-600">{e}</td></tr>)}</tbody></table>
    </CardContent></Card>
    <p className="text-xs text-slate-500">Semana padrão definida pelo Kaue em 30/10/2026. Caixinha não tem dia fixo: as aprovadas preenchem os dias.</p>
  </div>;
}

/* ---------- Marketing › Métricas (24/11, pedido do Kaue) ----------
   Uma página para ver o caminho do marketing: a conta (seguidores, visitas), seguidores ao longo do tempo, os posts que mais
   deram certo, os formatos e o que merece verba. Um período só para a página toda. O Instagram só devolve métricas de post
   dos últimos 28 dias, por isso o período vai até 28 dias. */
const PERIODOS_MET: [number, string][] = [[7, "7 dias"], [14, "14 dias"], [28, "28 dias"]];
function GraficoSeguidores({ pontos }: { pontos: Array<{ dia: string; seguidores: number }> }) {
  const [sel, setSel] = useState<number | null>(null);
  if (pontos.length < 2) return <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">Ainda há só {pontos.length} registro de seguidores. O painel grava um por dia quando a conta é lida; o gráfico aparece a partir do segundo.</p>;
  const W = 640, H = 170, l = 46, b = 22, t = 14;
  const vs = pontos.map((p) => p.seguidores), min = Math.min(...vs), max = Math.max(...vs), pad = Math.max(5, Math.round((max - min) * 0.15));
  const lo = min - pad, hi = max + pad;
  const t0 = Date.parse(pontos[0].dia), t1 = Date.parse(pontos[pontos.length - 1].dia);
  const x = (d: string) => l + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - l - 10), y = (n: number) => t + (H - t - b) * (1 - (n - lo) / Math.max(1, hi - lo));
  const p = sel === null ? null : pontos[sel];
  return <div>
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Seguidores ao longo do tempo"
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W; let best = 0; pontos.forEach((q, i) => { if (Math.abs(x(q.dia) - px) < Math.abs(x(pontos[best].dia) - px)) best = i; }); setSel(best); }} onMouseLeave={() => setSel(null)}>
      {[lo + pad, (lo + hi) / 2, hi - pad].map((n) => <g key={n}><line x1={l} x2={W - 10} y1={y(n)} y2={y(n)} stroke="#e2e8f0" /><text x={l - 6} y={y(n) + 3} textAnchor="end" fontSize="10" fill="#64748b">{nf(Math.round(n))}</text></g>)}
      <polyline points={pontos.map((q) => `${x(q.dia)},${y(q.seguidores)}`).join(" ")} fill="none" stroke="#1d4ed8" strokeWidth="2.5" />
      {pontos.map((q, i) => <circle key={q.dia} cx={x(q.dia)} cy={y(q.seguidores)} r={sel === i ? 5 : 3} fill="#fff" stroke="#1d4ed8" strokeWidth="1.5" />)}
      <text x={l} y={H - 5} fontSize="10" fill="#64748b">{ddmm(pontos[0].dia)}</text><text x={W - 10} y={H - 5} textAnchor="end" fontSize="10" fill="#64748b">{ddmm(pontos[pontos.length - 1].dia)}</text>
    </svg>
    <p className="min-h-[1.25rem] text-sm text-slate-700">{p ? <><b>{ddmm(p.dia)}</b> · {nf(p.seguidores)} seguidores</> : <span className="text-slate-400">Passe o mouse no gráfico para ver cada registro. Os pontos são os dias em que a conta foi lida.</span>}</p>
  </div>;
}
function PostTop({ p, i, mediana, extra }: { p: Post; i: number; mediana: number; extra: string }) {
  return <div className="grid grid-cols-[28px_56px_minmax(0,1fr)] items-start gap-3 border-t border-slate-100 py-2.5 first:border-t-0">
    <b className="pt-1 text-blue-700">#{i + 1}</b>
    {p.thumb ? <img src={p.thumb} alt="" className="h-16 w-14 rounded object-cover" loading="lazy" /> : <div className="h-16 w-14 rounded bg-slate-100" />}
    <div className="min-w-0"><a href={p.link} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-medium hover:text-blue-700">{tituloPost(p.legenda, p)}</a>
      <p className="text-xs text-slate-500">{TIPO[p.tipo]} · {ddmm(p.data)} · alcance {nf(p.alcance)} · {nf(p.salvos)} salvos · {nf(p.compart)} envios · {extra}</p>
      {p.selo && <p className="mt-0.5 text-xs text-slate-700">{porqueSelo(p, p.selo, mediana)}</p>}</div>
  </div>;
}
export function MarketingMetricas() {
  const [dias, setDias] = useState(28);
  const hojeIso = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const since = new Date(Date.now() - 3 * 3600_000 - (dias - 1) * 86_400_000).toISOString().slice(0, 10);
  const q = useMetricas();
  const seg = useQuery<{ pontos: Array<{ dia: string; seguidores: number }> }>({ queryKey: ["central-marketing", "seguidores"], queryFn: () => apiRequest("/api/central-marketing/seguidores", { noCache: true }) as Promise<any>, staleTime: 600_000, retry: false });
  const m = q.data;
  const posts = (m?.posts || []).filter((p) => p.data.slice(0, 10) >= since);
  const medAlc = med(posts.map((p) => p.alcance));
  const alcTot = posts.reduce((s2, p) => s2 + p.alcance, 0), int2 = posts.reduce((s2, p) => s2 + p.salvos + p.compart, 0);
  const porFmt = (["reel", "carrossel", "foto"] as const).map((t) => [t, posts.filter((p) => p.tipo === t).length] as const).filter(([, n]) => n);
  const topAlc = [...posts].sort((a, b) => b.alcance - a.alcance).slice(0, 5);
  const topForca = posts.filter((p) => p.alcance >= 100).sort((a, b) => forcaDe(b) - forcaDe(a)).slice(0, 5);
  const pontosSeg = (seg.data?.pontos || []).filter((p) => p.dia >= new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10));
  const noPeriodo = (seg.data?.pontos || []).filter((p) => p.dia >= since), segIni = noPeriodo[0], segFim = noPeriodo[noPeriodo.length - 1];
  const varSeg = noPeriodo.length >= 2 ? (m?.seguidores ?? segFim.seguidores) - segIni.seguidores : null;
  return <div className="flex flex-col gap-5 p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-slate-900">Marketing · Métricas</h1><p className="text-sm text-slate-500">O caminho do @kaue.fontana: quem chega, o que funciona e o que merece verba.</p></div>
      <div className="flex gap-1">{PERIODOS_MET.map(([d, l]) => <Button key={d} size="sm" variant={dias === d ? "default" : "outline"} onClick={() => setDias(d)}>{l}</Button>)}</div>
    </div>

    <Card><CardHeader className="pb-1"><CardTitle className="text-base">Seguidores nos últimos 90 dias</CardTitle></CardHeader><CardContent>
      {seg.isLoading ? <Loading /> : seg.isError ? <Erro e={seg.error} /> : <GraficoSeguidores pontos={pontosSeg} />}</CardContent></Card>

    {q.isLoading ? <Loading /> : q.isError || !m ? <Erro e={q.error} /> : <>
      {m.erro && <p className="text-sm text-amber-700">Instagram: {m.erro}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Seguidores hoje" value={m.seguidores == null ? "—" : nf(m.seguidores)} hint={varSeg == null ? "variação aparece com 2 registros no período" : `${varSeg >= 0 ? "+" : ""}${nf(varSeg)} desde ${ddmm(segIni!.dia)}`} />
        <Kpi label="Posts publicados" value={String(posts.length)} hint={porFmt.map(([t, n]) => `${n} ${TIPO[t].toLowerCase()}`).join(" · ") || "nenhum no período"} />
        <Kpi label="Alcance somado dos posts" value={nf(alcTot)} hint={`mediana por post: ${nf(Math.round(medAlc))}`} />
        <Kpi label="Salvos + envios por mil" value={alcTot ? String(Math.round((int2 / alcTot) * 10000) / 10).replace(".", ",") : "—"} hint="quanto do que é visto é guardado ou mandado para alguém" />
        <Kpi label="Melhor post do período" value={topAlc[0] ? nf(topAlc[0].alcance) : "—"} hint={topAlc[0] ? `${TIPO[topAlc[0].tipo]} de ${ddmm(topAlc[0].data)} · alcance` : ""} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader className="pb-1"><CardTitle className="text-base">Os que mais alcançaram</CardTitle><p className="text-xs text-slate-500">Chegaram a mais gente: é o que fura a bolha.</p></CardHeader>
          <CardContent>{topAlc.length ? topAlc.map((p, i) => <PostTop key={p.id} p={p} i={i} mediana={m.mediana} extra={`${medAlc ? Math.round((p.alcance / medAlc) * 10) / 10 : 0}× a mediana`.replace(".", ",")} />) : <p className="text-sm text-slate-500">Sem posts no período.</p>}</CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-base">Os que mais foram salvos e enviados</CardTitle><p className="text-xs text-slate-500">Quem viu guardou ou mandou para alguém: é conteúdo para o cliente ideal.</p></CardHeader>
          <CardContent>{topForca.length ? topForca.map((p, i) => <PostTop key={p.id} p={p} i={i} mediana={m.mediana} extra={`${v1(forcaDe(p))} por mil`} />) : <p className="text-sm text-slate-500">Sem posts com alcance mínimo de 100.</p>}</CardContent></Card>
      </div>
      <section className="flex flex-col gap-2"><h2 className="text-base font-bold text-slate-900">Formatos</h2><FormatosView posts={posts} /></section>
      <section className="flex flex-col gap-2"><h2 className="text-base font-bold text-slate-900">Orgânico → Pago <span className="text-sm font-normal text-slate-500">· últimos 14 dias</span></h2><PagoView /></section>
      <details className="rounded-lg border border-slate-200 bg-white p-3"><summary className="cursor-pointer text-sm font-bold text-slate-900">Todos os posts do período ({posts.length})</summary>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-2">Data</th><th>Formato</th><th>Post</th><th className="text-right">Alcance</th><th className="text-right">Salvos</th><th className="text-right">Envios</th><th className="text-right">Coment.</th><th className="pl-3">Leitura</th></tr></thead>
          <tbody>{[...posts].sort((a, b) => b.data.localeCompare(a.data)).map((p) => <tr key={p.id} className="border-b border-slate-100 align-top"><td className="py-2">{ddmm(p.data)}</td><td>{TIPO[p.tipo]}</td><td className="max-w-[300px] truncate"><a href={p.link} target="_blank" rel="noreferrer" className="hover:text-blue-700">{tituloPost(p.legenda, p)}</a></td>
            <td className="text-right">{nf(p.alcance)}</td><td className="text-right">{nf(p.salvos)}</td><td className="text-right">{nf(p.compart)}</td><td className="text-right">{nf(p.coment)}</td><td className="max-w-[320px] pl-3 text-xs text-slate-600">{p.selo ? porqueSelo(p, p.selo, m.mediana) : "—"}</td></tr>)}</tbody></table></div></details>
    </>}
  </div>;
}
