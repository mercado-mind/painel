import { useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, CircleHelp, Loader2, Pencil, X } from "lucide-react";
import { apiPut, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/* Aba Publicidade (admin): base do Agente de Publicidade, organizada nas 4 frentes, com revisão item a item,
   e a leitura da coleta diária do Mercado Ads. Só leitura; a única gravação é a marcação de revisão. */

type Confianca = "seguro" | "provavel" | "suposicao";
type Item = { id: string; texto: string; fontes?: string[]; confianca?: Confianca; definir?: boolean };
type Bloco = { id: string; titulo: string; ajuda?: string; itens: Item[] };
type Frente = { key: string; titulo: string; resumo: string; quando: string; quemFazHoje: string; estado: string; blocos: Bloco[] };
type Fonte = { id: string; titulo: string; onde: string; tipo: string; status: string; frentes: string[]; resumo: string };
type Revisao = { status: "ok" | "corrigir" | "duvida"; nota: string; por: string; em: string };
type Base = { versao: string; frentes: Frente[]; baseComum: Bloco[]; comparativo: Bloco[]; ciclo: Item[]; fontes: Fonte[]; revisoes: Record<string, Revisao> };

type Totais = { cost: number; revenue: number; units: number; clicks: number; impressions: number };
type Janela = { status: string; doDia: boolean; date_from: string; date_to: string; collected_at: string; error: string | null; avisos: string[]; duration_ms: number | null; campanhas: Totais | null; anuncios: Totais | null; coverage: { cost_pct: number; revenue_pct: number } | null };
type Conta = { owner_id: string; cliente: string; janelas: Record<string, Janela>; ultima: string | null };
type Coleta = { ontem: string; contas: Conta[]; resumo: { contas: number; janelas: number; completasDoDia: number; parciaisDoDia: number; errosDoDia: number; antigas: number; ultimaColeta: string | null } };
type Metricas = { impressions: number; clicks: number; cost: number; cpc: number; units: number; revenue: number; roas: number; acos: number; tacos: number; cvr: number };
type Detalhe = { janela: string; date_from: string; date_to: string; status: string; error: string | null; warnings: string[]; collected_at: string; totals: { ads: Totais; campaigns: Totais } | null; coverage: { cost_pct: number; revenue_pct: number } | null;
  campaigns: { id: string; name: string; status: string; strategy: string | null; roas_target: number | null; budget: number | null; metrics: Metricas }[];
  ads: { item_id: string; mlb_id: string | null; title: string; status: string; campaign_id: string; campaign_name: string; metrics: Metricas }[] };

const VIEWS: [string, string][] = [
  ["visao-geral", "Visão geral"], ["coleta", "Coleta"], ["reestruturacao", "Reestruturação"], ["otimizacao-semanal", "Otimização semanal"],
  ["acompanhamento-diario", "Acompanhamento diário"], ["relatorio-semanal", "Relatório semanal"], ["base", "Base e fontes"],
];
const JANELAS: [string, string][] = [["30d", "30 dias"], ["15d", "15 dias"], ["7d", "7 dias"], ["d1", "Ontem"]];
const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const int = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString("pt-BR"));
const num = (v: number | null | undefined, d = 2) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const dia = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

const CONF: Record<Confianca, [string, string]> = {
  seguro: ["Seguro", "border-emerald-200 bg-emerald-50 text-emerald-700"],
  provavel: ["Provável", "border-amber-200 bg-amber-50 text-amber-700"],
  suposicao: ["Suposição", "border-rose-200 bg-rose-50 text-rose-700"],
};
const REV: Record<Revisao["status"], [string, string]> = {
  ok: ["Conferido", "border-emerald-300 bg-emerald-50 text-emerald-800"],
  corrigir: ["Corrigir", "border-rose-300 bg-rose-50 text-rose-800"],
  duvida: ["Dúvida", "border-amber-300 bg-amber-50 text-amber-800"],
};

function Pill({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", className)}>{children}</span>;
}
function Loading() { return <div className="flex min-h-[220px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-blue-600" /></div>; }
function Erro({ error }: { error: unknown }) { return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{(error as Error)?.message || "Erro ao carregar."}</CardContent></Card>; }
function Kpi({ title, value, sub, tone }: { title: string; value: string; sub?: string; tone?: string }) {
  return <Card className="min-w-0 border-slate-200 shadow-sm"><CardContent className="p-4">
    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
    <p className={cn("mt-1 text-xl font-bold leading-tight text-slate-900", tone)}>{value}</p>
    {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
  </CardContent></Card>;
}

const todosItens = (b: Base): Item[] => [...b.ciclo, ...[...b.baseComum, ...b.comparativo].flatMap((x) => x.itens), ...b.frentes.flatMap((f) => f.blocos.flatMap((x) => x.itens))];
function contagem(itens: Item[], rev: Record<string, Revisao>) {
  return { total: itens.length, ok: itens.filter((i) => rev[i.id]?.status === "ok").length, pend: itens.filter((i) => rev[i.id] && rev[i.id].status !== "ok").length, definir: itens.filter((i) => i.definir).length };
}

/** Fonte citada num item: sigla que abre o nome, onde fica e o status dela. */
function FonteChip({ id, fontes }: { id: string; fontes: Fonte[] }) {
  const f = fontes.find((x) => x.id === id);
  if (!f) return null;
  return <Popover>
    <PopoverTrigger asChild><button type="button" className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700">{f.id}</button></PopoverTrigger>
    <PopoverContent className="w-80 space-y-1.5 p-3 text-[13px] leading-snug text-slate-700">
      <p className="font-bold text-slate-900">{f.titulo}</p>
      <p>{f.resumo}</p>
      <p className="text-xs text-slate-500"><b>Tipo:</b> {f.tipo}</p>
      <p className="text-xs text-slate-500"><b>Status:</b> {f.status}</p>
      <p className="break-words text-xs text-slate-500"><b>Onde:</b> {f.onde}</p>
    </PopoverContent>
  </Popover>;
}

/** Marcação de revisão de um item: Conferido, Corrigir (com nota) ou Dúvida (com nota). */
function Revisar({ id, rev, onSaved }: { id: string; rev?: Revisao; onSaved: (r: Record<string, Revisao>) => void }) {
  const [modo, setModo] = useState<null | "corrigir" | "duvida">(null);
  const [nota, setNota] = useState(rev?.nota || "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const salvar = async (status: Revisao["status"] | null, texto = "") => {
    setSalvando(true); setErro("");
    try { const r = await apiPut("/api/publicidade/revisao", { id, status, nota: texto }); onSaved(r.revisoes); setModo(null); }
    catch (e) { setErro((e as Error)?.message || "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  const btn = "inline-flex h-6 w-6 items-center justify-center rounded border text-slate-400 transition hover:text-slate-700 disabled:opacity-50";
  return <div className="flex flex-col items-end gap-1">
    <div className="flex items-center gap-1">
      {rev && <Pill className={REV[rev.status][1]} title={`${rev.por} · ${quando(rev.em)}`}>{REV[rev.status][0]}</Pill>}
      <button type="button" disabled={salvando} aria-label="Marcar como conferido" title="Conferido: está certo" onClick={() => salvar(rev?.status === "ok" ? null : "ok")} className={cn(btn, rev?.status === "ok" ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200")}><Check className="h-3.5 w-3.5" /></button>
      <button type="button" disabled={salvando} aria-label="Pedir correção" title="Corrigir: está errado ou incompleto" onClick={() => { setNota(rev?.status === "corrigir" ? rev.nota : ""); setModo(modo === "corrigir" ? null : "corrigir"); }} className={cn(btn, rev?.status === "corrigir" ? "border-rose-400 bg-rose-50 text-rose-700" : "border-slate-200")}><Pencil className="h-3.5 w-3.5" /></button>
      <button type="button" disabled={salvando} aria-label="Registrar dúvida" title="Dúvida: preciso confirmar" onClick={() => { setNota(rev?.status === "duvida" ? rev.nota : ""); setModo(modo === "duvida" ? null : "duvida"); }} className={cn(btn, rev?.status === "duvida" ? "border-amber-400 bg-amber-50 text-amber-700" : "border-slate-200")}><CircleHelp className="h-3.5 w-3.5" /></button>
      {rev && <button type="button" disabled={salvando} aria-label="Limpar marcação" title="Limpar marcação" onClick={() => salvar(null)} className={cn(btn, "border-slate-200")}><X className="h-3.5 w-3.5" /></button>}
    </div>
    {modo && <div className="w-72 space-y-1.5">
      <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={1000} placeholder={modo === "corrigir" ? "O que está errado e como deveria ser?" : "Qual é a dúvida?"} className="text-sm" />
      <div className="flex justify-end gap-1.5"><Button size="sm" variant="ghost" onClick={() => setModo(null)}>Cancelar</Button><Button size="sm" disabled={salvando || !nota.trim()} onClick={() => salvar(modo, nota)}>Salvar</Button></div>
    </div>}
    {erro && <p className="text-xs text-rose-600">{erro}</p>}
  </div>;
}

function ItemLinha({ item, base, onSaved }: { item: Item; base: Base; onSaved: (r: Record<string, Revisao>) => void }) {
  const rev = base.revisoes[item.id];
  return <li className="grid grid-cols-1 gap-2 border-b border-slate-100 px-4 py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_auto]">
    <div className="min-w-0 space-y-1.5">
      <p className="text-sm leading-relaxed text-slate-800">{item.texto}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {item.confianca && <Pill className={CONF[item.confianca][1]}>{CONF[item.confianca][0]}</Pill>}
        {item.definir && <Pill className="border-violet-200 bg-violet-50 text-violet-700" title="Depende de uma decisão sua ou do Kaue">A definir</Pill>}
        {(item.fontes || []).map((f) => <FonteChip key={f} id={f} fontes={base.fontes} />)}
        {!item.fontes?.length && <span className="text-[11px] text-slate-400">sem fonte: recomendação do sistema</span>}
      </div>
      {rev?.nota && <p className={cn("rounded border px-2 py-1 text-xs", REV[rev.status][1])}><b>{REV[rev.status][0]}:</b> {rev.nota}</p>}
    </div>
    <Revisar id={item.id} rev={rev} onSaved={onSaved} />
  </li>;
}

function BlocoCard({ bloco, base, onSaved }: { bloco: Bloco; base: Base; onSaved: (r: Record<string, Revisao>) => void }) {
  const c = contagem(bloco.itens, base.revisoes);
  return <Card className="border-slate-200 shadow-sm">
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
      <div className="min-w-0"><CardTitle className="text-base text-slate-900">{bloco.titulo}</CardTitle>{bloco.ajuda && <p className="mt-0.5 text-xs text-slate-500">{bloco.ajuda}</p>}</div>
      <span className="text-xs text-slate-500">{c.ok} de {c.total} conferidos{c.pend ? ` · ${c.pend} com nota` : ""}</span>
    </CardHeader>
    <CardContent className="p-0"><ul>{bloco.itens.map((it) => <ItemLinha key={it.id} item={it} base={base} onSaved={onSaved} />)}</ul></CardContent>
  </Card>;
}

function Legenda() {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
    <span className="flex items-center gap-1.5"><Pill className={CONF.seguro[1]}>Seguro</Pill> está escrito numa fonte</span>
    <span className="flex items-center gap-1.5"><Pill className={CONF.provavel[1]}>Provável</Pill> dedução forte ou fonte ainda não validada</span>
    <span className="flex items-center gap-1.5"><Pill className={CONF.suposicao[1]}>Suposição</Pill> preenchendo lacuna</span>
    <span className="flex items-center gap-1.5"><Pill className="border-violet-200 bg-violet-50 text-violet-700">A definir</Pill> depende de decisão</span>
    <span>Siglas cinza = fonte (clique para ver onde fica).</span>
  </div>;
}

/* ───────── Visão geral ───────── */
function VisaoGeral({ base, onSaved }: { base: Base; onSaved: (r: Record<string, Revisao>) => void }) {
  const coleta = useQuery<Coleta>({ queryKey: ["publicidade", "coleta"], queryFn: () => apiRequest("/api/publicidade/coleta", { noCache: true }) as Promise<Coleta>, retry: false, refetchOnWindowFocus: false });
  const geral = contagem(todosItens(base), base.revisoes);
  const r = coleta.data?.resumo;
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi title="Itens da base" value={String(geral.total)} sub={`versão ${base.versao} · ${base.fontes.length} fontes`} />
      <Kpi title="Conferidos por você" value={`${geral.ok} de ${geral.total}`} sub={geral.pend ? `${geral.pend} com correção ou dúvida` : "nenhuma correção pedida"} />
      <Kpi title="A definir" value={String(geral.definir)} sub="pontos que dependem de decisão" tone="text-violet-700" />
      <Kpi title="Coleta do dia" value={r ? `${r.completasDoDia} janelas completas` : coleta.isLoading ? "…" : "—"} sub={r ? `${r.contas} conta(s) · ${r.errosDoDia} erro(s) · última ${quando(r.ultimaColeta)}` : "sem leitura"} />
    </div>

    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="border-b border-slate-100 px-4 py-3"><CardTitle className="text-base">Ciclo do decisor</CardTitle><p className="mt-0.5 text-xs text-slate-500">O caminho de um dado até virar padrão. Coleta já roda; o resto está desenhado e será construído por etapas.</p></CardHeader>
      <CardContent className="p-0"><ol>{base.ciclo.map((it, idx) => <li key={it.id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] border-b border-slate-100 last:border-0">
        <div className="flex items-start justify-center pt-3.5"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">{idx + 1}</span></div>
        <ul className="min-w-0"><ItemLinha item={it} base={base} onSaved={onSaved} /></ul>
      </li>)}</ol></CardContent>
    </Card>

    <div>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">As 4 frentes</h2>
      <div className="grid gap-3 md:grid-cols-2">{base.frentes.map((f) => { const c = contagem(f.blocos.flatMap((b) => b.itens), base.revisoes); return (
        <Link key={f.key} to={`/publicidade/${f.key}`} className="block"><Card className="h-full border-slate-200 shadow-sm transition hover:border-blue-300 hover:shadow"><CardContent className="space-y-2 p-4">
          <p className="text-base font-bold text-slate-900">{f.titulo}</p>
          <p className="text-sm text-slate-600">{f.resumo}</p>
          <p className="text-xs text-slate-500"><b>Quando:</b> {f.quando}</p>
          <p className="text-xs text-slate-500"><b>Estado da fonte:</b> {f.estado}</p>
          <div className="flex flex-wrap gap-1.5 pt-1"><Pill className="border-slate-200 bg-slate-50 text-slate-600">{c.total} itens</Pill><Pill className="border-emerald-200 bg-emerald-50 text-emerald-700">{c.ok} conferidos</Pill><Pill className="border-violet-200 bg-violet-50 text-violet-700">{c.definir} a definir</Pill></div>
        </CardContent></Card></Link>); })}</div>
    </div>

    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Comparativo gestor × agente</h2>
      {base.comparativo.map((b) => <BlocoCard key={b.id} bloco={b} base={base} onSaved={onSaved} />)}
    </div>
  </div>;
}

/* ───────── Frente ───────── */
function FrenteView({ frente, base, onSaved }: { frente: Frente; base: Base; onSaved: (r: Record<string, Revisao>) => void }) {
  const fontes = base.fontes.filter((f) => f.frentes.includes(frente.key));
  return <div className="space-y-4">
    <Card className="border-slate-200 shadow-sm"><CardContent className="grid gap-3 p-4 md:grid-cols-3">
      <div className="md:col-span-3"><p className="text-sm text-slate-700">{frente.resumo}</p></div>
      <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Quando acontece</p><p className="mt-0.5 text-sm text-slate-800">{frente.quando}</p></div>
      <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Quem faz hoje</p><p className="mt-0.5 text-sm text-slate-800">{frente.quemFazHoje}</p></div>
      <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Estado da fonte</p><p className="mt-0.5 text-sm text-slate-800">{frente.estado}</p></div>
    </CardContent></Card>
    <Legenda />
    {frente.blocos.map((b) => <BlocoCard key={b.id} bloco={b} base={base} onSaved={onSaved} />)}
    <FontesCard titulo="Fontes desta frente" fontes={fontes} base={base} onSaved={onSaved} />
  </div>;
}

function FontesCard({ titulo, fontes, base, onSaved }: { titulo: string; fontes: Fonte[]; base: Base; onSaved: (r: Record<string, Revisao>) => void }) {
  return <Card className="border-slate-200 shadow-sm">
    <CardHeader className="border-b border-slate-100 px-4 py-3"><CardTitle className="text-base">{titulo}</CardTitle><p className="mt-0.5 text-xs text-slate-500">De onde saiu cada item. Marque se a fonte é a versão que vale.</p></CardHeader>
    <CardContent className="p-0"><ul>{fontes.map((f) => { const id = `fonte:${f.id}`, rev = base.revisoes[id]; return (
      <li key={f.id} className="grid grid-cols-1 gap-2 border-b border-slate-100 px-4 py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-slate-900"><span className="mr-1.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600">{f.id}</span>{f.titulo}</p>
          <p className="text-sm text-slate-700">{f.resumo}</p>
          <p className="text-xs text-slate-500"><b>{f.tipo}</b> · {f.status}</p>
          <p className="break-words text-xs text-slate-500">{f.onde}</p>
          {rev?.nota && <p className={cn("rounded border px-2 py-1 text-xs", REV[rev.status][1])}><b>{REV[rev.status][0]}:</b> {rev.nota}</p>}
        </div>
        <Revisar id={id} rev={rev} onSaved={onSaved} />
      </li>); })}</ul></CardContent>
  </Card>;
}

/* ───────── Coleta ───────── */
const ST: Record<string, [string, string]> = {
  completo: ["Completo", "border-emerald-200 bg-emerald-50 text-emerald-700"],
  parcial: ["Parcial", "border-amber-200 bg-amber-50 text-amber-700"],
  erro: ["Erro", "border-rose-200 bg-rose-50 text-rose-700"],
};
const stAd = (s: string) => ({ active: "Ativo", paused: "Pausado", hold: "Em espera", idle: "Inativo", delete: "Removido", deleted: "Removido" } as Record<string, string>)[String(s || "").toLowerCase()] || s || "—";
function JanelaChip({ j }: { j?: Janela }) {
  if (!j) return <Pill className="border-slate-200 bg-slate-50 text-slate-400">sem coleta</Pill>;
  if (!j.doDia) return <Pill className="border-slate-300 bg-slate-100 text-slate-500" title={`Coletado em ${quando(j.collected_at)}; a janela termina em ${dia(j.date_to)}`}>antigo</Pill>;
  return <Pill className={ST[j.status]?.[1] || ST.erro[1]} title={j.error || undefined}>{ST[j.status]?.[0] || j.status}</Pill>;
}

function ColetaView() {
  const [aberta, setAberta] = useState<Conta | null>(null);
  const q = useQuery<Coleta>({ queryKey: ["publicidade", "coleta"], queryFn: () => apiRequest("/api/publicidade/coleta", { noCache: true }) as Promise<Coleta>, retry: false, refetchOnWindowFocus: false });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <Erro error={q.error} />;
  const { resumo, contas, ontem } = q.data;
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi title="Contas na caixa" value={String(resumo.contas)} sub={`janelas fechadas em ${dia(ontem)}`} />
      <Kpi title="Janelas completas do dia" value={String(resumo.completasDoDia)} sub={`${resumo.parciaisDoDia} parcial(is)`} tone="text-emerald-700" />
      <Kpi title="Erros do dia" value={String(resumo.errosDoDia)} sub={`${resumo.antigas} janela(s) de dia anterior`} tone={resumo.errosDoDia ? "text-rose-700" : undefined} />
      <Kpi title="Última coleta" value={quando(resumo.ultimaColeta)} sub="roda todo dia às 10h40" />
    </div>
    <Card className="border-slate-200 bg-slate-50"><CardContent className="space-y-1 p-3 text-xs text-slate-600">
      <p>O painel lê o Mercado Ads de cada conta uma vez por dia e guarda aqui <b>só a coleta mais recente</b> (a de hoje apaga a de ontem). Janelas terminam em ontem, porque o dia de hoje ainda está andando.</p>
      <p><b>Cobertura</b> = quanto do total das campanhas os anúncios listados explicam. Abaixo de 100% indica anúncios removidos ou movidos de campanha no período. O total por campanha é o que fecha com a conta.</p>
    </CardContent></Card>
    {!contas.length ? <Card className="border-slate-200"><CardContent className="p-6 text-center text-sm text-slate-500">Nenhuma coleta neste banco ainda.</CardContent></Card> :
    <Card className="border-slate-200 shadow-sm"><CardContent className="overflow-x-auto p-0">
      <table className="w-full min-w-[720px] text-sm">
        <thead><tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <th className="px-4 py-2 font-medium">Conta</th>{JANELAS.map(([k, l]) => <th key={k} className="px-3 py-2 font-medium">{l}</th>)}
          <th className="px-3 py-2 text-right font-medium">Investimento 30d</th><th className="px-3 py-2 text-right font-medium">Receita Ads 30d</th><th className="px-3 py-2 text-right font-medium">ROAS 30d</th><th className="px-3 py-2 text-right font-medium">Cobertura</th><th className="px-3 py-2" />
        </tr></thead>
        <tbody>{contas.map((c) => { const j = c.janelas["30d"], t = j?.campanhas; return (
          <tr key={c.owner_id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
            <td className="px-4 py-2.5"><p className="font-medium text-slate-900">{c.cliente}</p><p className="text-xs text-slate-500">coletado {quando(c.ultima)}</p></td>
            {JANELAS.map(([k]) => <td key={k} className="px-3 py-2.5"><JanelaChip j={c.janelas[k]} /></td>)}
            <td className="px-3 py-2.5 text-right tabular-nums">{brl(t?.cost)}</td>
            <td className="px-3 py-2.5 text-right tabular-nums">{brl(t?.revenue)}</td>
            <td className="px-3 py-2.5 text-right tabular-nums">{t && t.cost > 0 ? `${num(t.revenue / t.cost)}x` : "—"}</td>
            <td className="px-3 py-2.5 text-right tabular-nums">{j?.coverage ? `${num(j.coverage.cost_pct, 0)}%` : "—"}</td>
            <td className="px-3 py-2.5 text-right"><Button size="sm" variant="outline" onClick={() => setAberta(c)}>Ver anúncios</Button></td>
          </tr>); })}</tbody>
      </table>
    </CardContent></Card>}
    <ContaSheet conta={aberta} onClose={() => setAberta(null)} />
  </div>;
}

function ContaSheet({ conta, onClose }: { conta: Conta | null; onClose: () => void }) {
  const [janela, setJanela] = useState("7d");
  const q = useQuery<Detalhe>({
    queryKey: ["publicidade", "coleta", conta?.owner_id, janela], enabled: !!conta, retry: false, refetchOnWindowFocus: false,
    queryFn: () => apiRequest(`/api/publicidade/coleta/${conta!.owner_id}?janela=${janela}`, { noCache: true }) as Promise<Detalhe>,
  });
  const d = q.data;
  return <Sheet open={!!conta} onOpenChange={(o) => { if (!o) onClose(); }}>
    <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-5xl">
      <SheetHeader><SheetTitle>{conta?.cliente}</SheetTitle><SheetDescription>Campanhas e anúncios como vieram do Mercado Ads na última coleta.</SheetDescription></SheetHeader>
      <div className="mt-4 flex flex-wrap gap-1.5">{JANELAS.map(([k, l]) => <Button key={k} size="sm" variant={janela === k ? "default" : "outline"} onClick={() => setJanela(k)}>{l}</Button>)}</div>
      <div className="mt-4 space-y-4">
        {q.isLoading && <Loading />}
        {q.error && <Erro error={q.error} />}
        {d && <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Pill className={ST[d.status]?.[1] || ST.erro[1]}>{ST[d.status]?.[0] || d.status}</Pill>
            <span>{dia(d.date_from)} a {dia(d.date_to)} · coletado {quando(d.collected_at)}</span>
            {d.coverage && <span>· cobertura {num(d.coverage.cost_pct, 0)}% do investimento e {num(d.coverage.revenue_pct, 0)}% da receita</span>}
          </div>
          {d.error && <Card className="border-rose-200 bg-rose-50"><CardContent className="p-3 text-sm text-rose-800">{d.error}</CardContent></Card>}
          {!!d.warnings?.length && <Card className="border-amber-200 bg-amber-50"><CardContent className="space-y-1 p-3 text-xs text-amber-900">{d.warnings.map((w, i) => <p key={i} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>)}</CardContent></Card>}
          {d.totals && <div className="grid gap-3 sm:grid-cols-4">
            <Kpi title="Investimento" value={brl(d.totals.campaigns.cost)} sub={`anúncios listados: ${brl(d.totals.ads.cost)}`} />
            <Kpi title="Receita de Ads" value={brl(d.totals.campaigns.revenue)} sub={`anúncios listados: ${brl(d.totals.ads.revenue)}`} />
            <Kpi title="ROAS" value={d.totals.campaigns.cost > 0 ? `${num(d.totals.campaigns.revenue / d.totals.campaigns.cost)}x` : "—"} sub={`${int(d.totals.campaigns.units)} vendas`} />
            <Kpi title="Cliques" value={int(d.totals.campaigns.clicks)} sub={d.totals.campaigns.clicks > 0 ? `CPC médio ${brl(d.totals.campaigns.cost / d.totals.campaigns.clicks)}` : undefined} />
          </div>}
          {!!d.campaigns.length && <Tabela titulo={`Campanhas (${d.campaigns.length})`} cab={["Campanha", "Status", "ROAS obj.", "Orçamento/dia", "Investimento", "Receita", "ROAS", "ACOS", "Cliques", "Vendas"]}
            linhas={d.campaigns.map((c) => [c.name, stAd(c.status), c.roas_target != null ? num(c.roas_target, 0) : "—", brl(c.budget), brl(c.metrics.cost), brl(c.metrics.revenue), c.metrics.cost > 0 ? `${num(c.metrics.roas)}x` : "—", c.metrics.revenue > 0 ? `${num(c.metrics.acos, 1)}%` : "—", int(c.metrics.clicks), int(c.metrics.units)])} />}
          {!!d.ads.length && <Tabela titulo={`Anúncios (${d.ads.length}), por investimento`} cab={["Anúncio", "Campanha", "Status", "Investimento", "Cliques", "CPC", "Vendas", "Conversão", "Receita", "ROAS", "ACOS"]}
            linhas={d.ads.map((a) => [<span key="t"><span className="block max-w-[260px] truncate" title={a.title}>{a.title || "—"}</span><span className="text-xs text-slate-500">{a.mlb_id || a.item_id}</span></span>, a.campaign_name || a.campaign_id, stAd(a.status), brl(a.metrics.cost), int(a.metrics.clicks), a.metrics.clicks > 0 ? brl(a.metrics.cpc) : "—", int(a.metrics.units), a.metrics.clicks > 0 ? `${num(a.metrics.cvr, 1)}%` : "—", brl(a.metrics.revenue), a.metrics.cost > 0 ? `${num(a.metrics.roas)}x` : "—", a.metrics.revenue > 0 ? `${num(a.metrics.acos, 1)}%` : "—"])} />}
          {!d.error && !d.ads.length && !d.campaigns.length && <p className="text-sm text-slate-500">Sem campanhas nem anúncios nesta janela.</p>}
        </>}
      </div>
    </SheetContent>
  </Sheet>;
}

function Tabela({ titulo, cab, linhas }: { titulo: string; cab: string[]; linhas: React.ReactNode[][] }) {
  return <Card className="border-slate-200 shadow-sm">
    <CardHeader className="border-b border-slate-100 px-4 py-2.5"><CardTitle className="text-sm">{titulo}</CardTitle></CardHeader>
    <CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[760px] text-sm">
      <thead><tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">{cab.map((c, i) => <th key={c} className={cn("px-3 py-2 font-medium", i > 2 && "text-right")}>{c}</th>)}</tr></thead>
      <tbody>{linhas.map((l, i) => <tr key={i} className="border-b border-slate-100 last:border-0">{l.map((v, k) => <td key={k} className={cn("px-3 py-2", k > 2 && "whitespace-nowrap text-right tabular-nums")}>{v}</td>)}</tr>)}</tbody>
    </table></CardContent>
  </Card>;
}

/* ───────── Página ───────── */
export default function Publicidade() {
  const { view = "visao-geral" } = useParams();
  const qc = useQueryClient();
  const q = useQuery<Base>({ queryKey: ["publicidade", "base"], queryFn: () => apiRequest("/api/publicidade/base", { noCache: true }) as Promise<Base>, retry: false, refetchOnWindowFocus: false, staleTime: 60_000 });
  const onSaved = (revisoes: Record<string, Revisao>) => qc.setQueryData<Base>(["publicidade", "base"], (prev) => (prev ? { ...prev, revisoes } : prev));
  const frente = useMemo(() => q.data?.frentes.find((f) => f.key === view), [q.data, view]);
  if (!VIEWS.some(([k]) => k === view)) return <Navigate to="/publicidade/visao-geral" replace />;
  const titulo = VIEWS.find(([k]) => k === view)![1];
  return <div className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6">
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Publicidade · Agente de Mercado Ads</p>
      <h1 className="text-2xl font-bold text-slate-900">{titulo}</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">Tudo o que o agente vai usar para decidir, organizado por frente, com a fonte de cada item. Confira, peça correção ou registre dúvida em cada linha. O agente trabalha em modo leitura: não altera campanha e não fala com cliente.</p>
    </div>
    <nav className="flex flex-wrap gap-1.5" aria-label="Seções de Publicidade">{VIEWS.map(([k, l]) => <Link key={k} to={`/publicidade/${k}`} className={cn("rounded-lg border px-3 py-1.5 text-sm font-medium transition", view === k ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300")}>{l}</Link>)}</nav>
    {view === "coleta" ? <ColetaView /> : q.isLoading ? <Loading /> : q.error || !q.data ? <Erro error={q.error} /> :
      view === "visao-geral" ? <VisaoGeral base={q.data} onSaved={onSaved} /> :
      view === "base" ? <div className="space-y-4"><Legenda />{q.data.baseComum.map((b) => <BlocoCard key={b.id} bloco={b} base={q.data!} onSaved={onSaved} />)}<FontesCard titulo={`Todas as fontes (${q.data.fontes.length})`} fontes={q.data.fontes} base={q.data} onSaved={onSaved} /></div> :
      frente ? <FrenteView frente={frente} base={q.data} onSaved={onSaved} /> : null}
  </div>;
}
