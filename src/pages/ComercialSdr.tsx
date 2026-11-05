import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  EX_CUSTO_ROTINA, EX_FALHAS, EX_FILA, EX_FUNIL, EX_OBJECOES, EX_PLAYBOOK, EX_PROPOSTAS, EX_ROTINAS, EX_SINAIS, EX_TEMPLATES, EX_TOKENS,
  EX_TOQUES, EX_TRAVAS, FUNIL_NOMES, PRECO_TEMPLATE, type ExLead, type ExRotina,
} from "@/lib/sdrExemplo";

/* ---------- tipos da API (/api/comercial/sdr) ---------- */
type Config = Record<string, any> & { ordem: string[]; grupos: Record<string, boolean> };
type FilaItem = { leadId: string; businessId: string; name: string; revenue: string; group: string; ad: string | null; campaign: string | null; stage: string; fromStage: string | null; movedToday: boolean; createdAt: string; tags: string[]; reason: string; url: string };
type Round = { id: string; at: string; by: string; scope: string; label: string; status: "pedido" | "andamento" | "pronta" | "erro"; summary?: string };
type SdrData = {
  config: Config; history: { at: string; by: string; change: string }[]; fila: FilaItem[];
  corrections: Record<string, { text: string; at: string; by: string; status: string }>;
  results: Record<string, { result: string; reason: string | null; at: string }>;
  toggles: Record<string, Record<string, any>>; rounds: Round[]; updatedAt?: string | null; isAdmin?: boolean;
};
type Row = ExLead & { url?: string; real: boolean };

const TABS: [string, string][] = [["fila", "Fila do dia"], ["automacoes", "Automações"], ["custos", "Custos"], ["conversas", "Conversas"], ["aprendizado", "Aprendizado semanal"], ["rodadas", "Rodadas"], ["config", "Configurações"]];
const ST: Record<string, [string, string]> = {
  aligar: ["A ligar", "bg-slate-100 text-slate-600 border border-slate-200"], horario: ["Horário combinado", "bg-blue-50 text-blue-700"], naoatendeu: ["Não atendeu", "bg-amber-50 text-amber-800"],
  atendeu: ["Atendeu", "bg-indigo-50 text-indigo-700"], reuniao: ["Reunião agendada", "bg-emerald-100 text-emerald-800"], venda: ["Venda", "bg-emerald-100 text-emerald-800"], perdido: ["Perdido", "bg-red-50 text-red-700"],
};
const RST: Record<string, [string, string]> = { pedido: ["Aguardando o Mac", "bg-slate-100 text-slate-600"], andamento: ["Em andamento", "bg-amber-50 text-amber-800"], pronta: ["Pronta", "bg-emerald-100 text-emerald-800"], erro: ["Deu erro", "bg-red-50 text-red-700"] };
const SCOPES: [string, string, string][] = [
  ["geral", "Rodada completa", "Aplica correções do Henrique, atualiza cards, refaz a fila e as métricas"],
  ["correcoes", "Só as correções do Henrique", "Lê os campos livres e reescreve o cenário nos cards"],
  ["cards", "Só cards (etapas e tags)", "Avança D(n)→D(n+1), aplica tags, conclui atividades"],
  ["fila", "Só a fila do dia", "Reordena a fila e puxa leads novos que chegaram"],
  ["metricas", "Só métricas e custos", "Recalcula KPIs, sem mexer em card"],
];
const ROUND_STAGES = ["NOVO LEAD", "D1", "D2", "D3", "D5", "D7", "100k+"];
const LOSS = ["Sem caixa", "Fora do perfil", "Sumiu", "Decisor ausente", "Escolheu concorrente"];
const FILTROS: [string, string][] = [["todos", "Todos"], ["aligar", "A ligar"], ["horario", "Com horário"], ["naoatendeu", "Sem resposta"], ["feitos", "Concluídos"], ["correcao", "Com correção"]];
const DONE = ["reuniao", "venda", "perdido"];
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const ddmmhh = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Pill({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", className)}>{children}</span>;
}
const Exemplo = () => <Pill className="border border-amber-200 bg-amber-50 text-amber-800">Exemplo</Pill>;
function Box({ title, sub, right, ex, children, className }: { title: string; sub?: string; right?: React.ReactNode; ex?: boolean; children: React.ReactNode; className?: string }) {
  return <Card className={cn("min-w-0 border-slate-200 shadow-sm", className)}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
      <div className="min-w-0"><div className="flex items-center gap-2"><h2 className="text-sm font-bold text-slate-900">{title}</h2>{ex && <Exemplo />}</div>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>
      {right}
    </div>
    {children}
  </Card>;
}
function Kpi({ title, value, sub, tone, bar }: { title: string; value: string; sub?: string; tone?: string; bar?: number }) {
  return <Card className="min-w-0 border-slate-200 shadow-sm"><CardContent className="flex flex-col gap-1 p-4">
    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
    <p className={cn("font-bold tabular-nums text-slate-900 [font-size:clamp(1.05rem,1.5vw,1.4rem)]", tone)}>{value}</p>
    {bar != null && <div className="h-2 overflow-hidden rounded-full border border-slate-200 bg-slate-100"><div className="h-full rounded-full bg-blue-700" style={{ width: `${Math.min(100, bar)}%` }} /></div>}
    {sub && <p className="text-xs text-slate-500">{sub}</p>}
  </CardContent></Card>;
}
function Switch({ on, onClick, disabled, label }: { on: boolean; onClick: () => void; disabled?: boolean; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}
    className={cn("relative h-[22px] w-[38px] flex-none rounded-full transition disabled:cursor-not-allowed disabled:opacity-50", on ? "bg-emerald-600" : "bg-slate-200")}>
    <span className={cn("absolute top-[3px] h-4 w-4 rounded-full bg-white transition-all", on ? "left-[19px]" : "left-[3px]")} />
  </button>;
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300")}>{children}</button>;
}
function Bars({ rows, color }: { rows: [string, number, string][]; color: string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return <div className="space-y-2">{rows.map((r) => <div key={r[0]} className="grid grid-cols-[minmax(6rem,9rem)_1fr_5.5rem] items-center gap-3 text-sm">
    <span className="truncate text-slate-700">{r[0]}</span>
    <div className="h-7 overflow-hidden rounded-md border border-slate-200 bg-slate-100"><div className="flex h-full items-center rounded-md pl-2 text-xs font-bold text-white" style={{ width: `${Math.max(10, (r[1] / max) * 100)}%`, background: color }}>{r[1]}</div></div>
    <span className="text-right text-xs text-slate-500">{r[2]}</span>
  </div>)}</div>;
}
const th = "whitespace-nowrap border-b border-slate-200 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-400";
const td = "border-b border-slate-100 px-3 py-2.5 align-middle";

/** Comercial › Operação SDR: a fila do dia do Henrique e o controle das automações, lado a lado com o Claude. */
export default function ComercialSdr() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get("aba")) ? params.get("aba")! : "fila";
  const q = useQuery<SdrData>({ queryKey: ["comercial-sdr"], queryFn: () => apiRequest("/api/comercial/sdr", { noCache: true }) as Promise<SdrData>, refetchInterval: 30_000, retry: false, refetchOnWindowFocus: false });
  const d = q.data;
  const [local, setLocal] = useState<Record<string, Partial<Row>>>({});
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const f = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); }; document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f); }, []);

  const rows: Row[] = useMemo(() => {
    if (!d) return [];
    const base: Row[] = d.fila.length ? d.fila.map((f) => {
      const cor = d.corrections[f.leadId], res = d.results[f.leadId];
      return {
        id: f.leadId, real: true, url: f.url, n: f.name, c: `Entrou ${ddmmhh(f.createdAt)}`, g: f.group, fat: f.revenue, ad: f.ad || f.campaign || "—",
        de: f.movedToday ? f.fromStage || "—" : f.stage, para: f.stage, toque: `Etapa ${f.stage}`, st: res?.result || "aligar", hora: "", tags: f.tags.map((t) => `+${t}`),
        q: f.reason, cen: "O cenário escrito pelas rotinas fica na nota do card no DataCrazy.", cor: cor?.text || "", corSt: cor?.status || "",
      };
    }) : EX_FILA.map((e) => ({ ...e, real: false }));
    return base.map((r) => ({ ...r, ...local[r.id] }));
  }, [d, local]);
  const exampleFila = !!d && !d.fila.length;
  const cfg = d?.config;

  const lastRound = d?.rounds.at(-1);
  const running = lastRound && (lastRound.status === "pedido" || lastRound.status === "andamento");
  async function pedir(scope: string, stage?: string) {
    setMenu(false);
    try { await apiPost("/api/comercial/sdr/rodada", { scope, stage }); toast.success("Pedido de rodada criado."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message || "Não foi possível pedir a rodada."); }
  }
  const [etapa, setEtapa] = useState(ROUND_STAGES[1]);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Comercial · Operação SDR</h1>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {lastRound ? <Pill className={RST[lastRound.status][1]}>{running && <Loader2 className="h-3 w-3 animate-spin" />}Rodada {hhmm(lastRound.at)} · {RST[lastRound.status][0]}</Pill> : <span>Nenhuma rodada manual hoje</span>}
          <div className="relative" ref={menuRef}>
            <Button size="sm" onClick={() => setMenu((m) => !m)} disabled={!!running} aria-expanded={menu}>Atualizar <ChevronDown className="ml-1 h-3.5 w-3.5" /></Button>
            {menu && <div className="absolute right-0 top-[calc(100%+6px)] z-20 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              {SCOPES.map(([k, t, s], i) => <div key={k}>{i === 1 && <hr className="my-1 border-slate-100" />}<button type="button" onClick={() => pedir(k)} className="flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-left hover:bg-slate-50"><b className="text-sm text-slate-900">{t}</b><span className="text-xs text-slate-500">{s}</span></button></div>)}
              <hr className="my-1 border-slate-100" />
              <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5"><label htmlFor="sdr-etapa" className="text-xs text-slate-500">Uma etapa:</label>
                <select id="sdr-etapa" value={etapa} onChange={(e) => setEtapa(e.target.value)} className="rounded-md border border-slate-200 px-2 py-1 text-xs">{ROUND_STAGES.map((s) => <option key={s}>{s}</option>)}</select>
                <Button size="sm" variant="outline" className="h-7" onClick={() => pedir("cards", etapa)}>Rodar</Button></div>
            </div>}
          </div>
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ aba: k }, { replace: true })}
          className={cn("whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-bold", tab === k ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>
          {t}{k === "fila" && <span className="ml-1 text-xs font-semibold text-slate-400">{rows.length || ""}</span>}</button>)}
      </nav>

      {q.isLoading ? <div className="flex min-h-[220px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-blue-600" /></div>
        : q.error ? <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{(q.error as Error).message || "Erro ao carregar."}</CardContent></Card>
        : d && cfg && <>
          {tab === "fila" && <FilaTab rows={rows} example={exampleFila} cfg={cfg} setLocal={setLocal} pedir={pedir} />}
          {tab === "automacoes" && <AutomacoesTab toggles={d.toggles} />}
          {tab === "custos" && <CustosTab cfg={cfg} />}
          {tab === "conversas" && <ConversasTab toggles={d.toggles} />}
          {tab === "aprendizado" && <AprendizadoTab toggles={d.toggles} isAdmin={!!d.isAdmin} />}
          {tab === "rodadas" && <RodadasTab rounds={d.rounds} />}
          {tab === "config" && <ConfigTab cfg={cfg} history={d.history} isAdmin={!!d.isAdmin} />}
        </>}
    </div>
  );
}

/* ---------- Fila do dia ---------- */
function FilaTab({ rows, example, cfg, setLocal, pedir }: { rows: Row[]; example: boolean; cfg: Config; setLocal: React.Dispatch<React.SetStateAction<Record<string, Partial<Row>>>>; pedir: (s: string) => Promise<void> }) {
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState("todos");
  const [aberto, setAberto] = useState<string | null>(rows[0]?.id ?? null);
  const lig = rows.filter((r) => ["naoatendeu", "atendeu", "reuniao", "venda", "perdido"].includes(r.st)).length;
  const at = rows.filter((r) => ["atendeu", "reuniao", "venda", "perdido"].includes(r.st)).length;
  const re = rows.filter((r) => ["reuniao", "venda"].includes(r.st)).length;
  const vendas = rows.filter((r) => r.st === "venda").length;
  const pend = rows.filter((r) => r.st === "aligar").length;
  const alerta = rows.some((r) => r.alerta && r.st === "aligar");
  const passa = (r: Row) => filtro === "todos" ? true : filtro === "feitos" ? DONE.includes(r.st) : filtro === "correcao" ? !!r.cor || r.corSt === "pergunta" : r.st === filtro;
  const visiveis = rows.filter(passa);

  async function resultado(r: Row, st: string, reason?: string) {
    if (st === "perdido" && !reason) { setLocal((l) => ({ ...l, [r.id]: { ...l[r.id], st: "perdido" } })); return; }
    setLocal((l) => ({ ...l, [r.id]: { ...l[r.id], st, alerta: false } }));
    if (!r.real) { toast.success(`${r.n}: ${ST[st][0]}`); return; }
    try { await apiPost("/api/comercial/sdr/resultado", { leadId: r.id, result: st, reason }); toast.success(`${r.n}: ${ST[st][0]}`); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function corrigir(r: Row, text: string, agora: boolean) {
    if (!text.trim()) { toast.error("Escreva a correção antes de salvar."); return; }
    setLocal((l) => ({ ...l, [r.id]: { ...l[r.id], cor: text, corSt: "fila" } }));
    if (r.real) { try { await apiPost("/api/comercial/sdr/correcao", { leadId: r.id, text }); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } catch (e) { toast.error((e as Error).message); return; } }
    if (agora) await pedir("correcoes"); else toast.success("Salvo. Entra na próxima rodada.");
  }

  return <div className="space-y-4">
    {example && <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">Nenhum lead na fila neste banco. A lista abaixo é de exemplo; as ações nela não são salvas.</div>}
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
      <Kpi title="Ligações · Henrique" value={`${lig} / ${cfg.lig}`} sub={`meta do dia: ${cfg.lig}`} bar={(lig / Math.max(1, cfg.lig)) * 100} />
      <Kpi title="Atenderam" value={String(at)} sub={lig ? `${Math.round((at / lig) * 100)}% das ligações` : "—"} />
      <Kpi title="Reuniões hoje" value={String(re)} sub={`meta: ${cfg.reun} por dia útil`} tone={re >= cfg.reun ? "text-emerald-700" : "text-amber-700"} />
      <Kpi title="Vendas da lista" value={String(vendas)} sub={`meta do mês: ${cfg.vendas}`} tone={vendas ? "text-emerald-700" : undefined} />
      <Kpi title="A ligar agora" value={String(pend)} sub={alerta ? `lead novo há mais de ${cfg.alerta} min` : "em dia"} tone={pend > 8 ? "text-amber-700" : undefined} />
    </div>

    <Box title="Briefing das 07:36" sub="Montado pelo Claude · o Henrique responde nos campos de cada lead" ex>
      <div className="grid gap-4 p-4 text-sm [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <div><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Ontem</p><ul className="list-disc space-y-1 pl-4"><li>14 de 20 ligados · 6 ficaram sem tentativa</li><li>3 reuniões agendadas (meta 2) · 1 no-show</li><li>2 leads responderam às 18h e ficaram sem retorno</li></ul></div>
        <div><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Hoje</p><ul className="list-disc space-y-1 pl-4"><li>4 leads novos do quiz entram no topo</li><li>3 com horário combinado: 10:00, 14:30, 16:00</li><li>1 lead 100k+: abordagem do Kaue</li></ul></div>
        <div><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Perguntas para o Henrique</p>
          <div className="flex gap-2"><Pill className="bg-amber-50 text-amber-800">#7</Pill><span>Rogério disse "falo com meu sócio". Volta em D3 ou marca reunião com os dois?</span></div>
          <div className="mt-1.5 flex gap-2"><Pill className="bg-amber-50 text-amber-800">#12</Pill><span>O telefone da Lúcia parece errado (+55 55…). Tem outro número?</span></div></div>
      </div>
    </Box>

    <Box title={`Os ${rows.length} de hoje`} ex={example} right={<div className="flex flex-wrap gap-1.5">{FILTROS.map(([k, t]) => <Chip key={k} on={filtro === k} onClick={() => setFiltro(k)}>{t}</Chip>)}</div>}>
      {!visiveis.length && <p className="p-4 text-sm text-slate-500">Nenhum lead neste filtro.</p>}
      {visiveis.map((r) => <LeadRow key={r.id} r={r} pos={rows.indexOf(r) + 1} open={aberto === r.id} toggle={() => setAberto(aberto === r.id ? null : r.id)} alertaMin={cfg.alerta} onResult={resultado} onCorrect={corrigir} />)}
    </Box>
  </div>;
}

function corPill(r: Row) {
  if (r.corSt === "aplicada") return <Pill className="bg-emerald-100 text-emerald-800">Aplicada na última rodada</Pill>;
  if (r.corSt === "fila") return <Pill className="bg-blue-50 text-blue-700">Entra na próxima rodada</Pill>;
  if (r.corSt === "pergunta") return <Pill className="bg-amber-50 text-amber-800">Pergunta do Claude aberta</Pill>;
  return null;
}
function LeadRow({ r, pos, open, toggle, alertaMin, onResult, onCorrect }: { r: Row; pos: number; open: boolean; toggle: () => void; alertaMin: number; onResult: (r: Row, st: string, reason?: string) => void; onCorrect: (r: Row, t: string, agora: boolean) => void }) {
  const [text, setText] = useState(r.cor);
  const [motivo, setMotivo] = useState(LOSS[0]);
  useEffect(() => setText(r.cor), [r.cor]);
  const done = DONE.includes(r.st);
  return <div className="border-b border-slate-100 last:border-0">
    <button type="button" onClick={toggle} aria-expanded={open}
      className={cn("grid w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 grid-cols-[24px_minmax(0,1fr)_auto] md:grid-cols-[28px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)_130px]", r.st === "venda" && "bg-gradient-to-r from-emerald-50 to-transparent")}>
      <span className="font-extrabold tabular-nums text-slate-400">{pos}</span>
      <span className="min-w-0"><b className={cn("block truncate text-sm", done && "text-slate-400 line-through")}>{r.n}</b><span className="block truncate text-xs text-slate-500">{r.c} · {r.fat}</span></span>
      <span className="col-span-2 col-start-2 flex items-center gap-1.5 text-xs font-bold md:col-span-1 md:col-start-auto"><span className="font-semibold text-slate-400">{r.de}</span>→ {r.para}</span>
      <span className="col-span-2 col-start-2 truncate text-xs text-slate-500 md:col-span-1 md:col-start-auto">{r.hora && <b className="text-slate-900">{r.hora} · </b>}{r.toque}</span>
      <span className="hidden md:block">{r.g === "100k+" && <Pill className="mr-1 bg-blue-50 text-blue-800">100k+</Pill>}{r.alerta && r.st === "aligar" ? <Pill className="bg-red-50 text-red-700">+{alertaMin} min sem ligação</Pill> : corPill(r)}</span>
      <span className="col-start-3 row-start-1 justify-self-end md:col-start-auto md:row-start-auto"><Pill className={ST[r.st]?.[1]}>{ST[r.st]?.[0] || r.st}</Pill></span>
    </button>
    {open && <div className="grid gap-4 px-4 pb-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:pl-14">
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">O que o Claude atualizou hoje</h4>
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
          <dt className="font-semibold text-slate-500">Etapa</dt><dd>{r.de === r.para ? <span className="text-slate-500">sem mudança hoje ({r.para})</span> : <><span className="text-red-700 line-through">{r.de}</span> → <b>{r.para}</b></>}</dd>
          <dt className="font-semibold text-slate-500">Tags</dt><dd>{r.tags.length ? r.tags.map((t, i) => <span key={i}>{i > 0 && " · "}{t[0] === "−" ? <span className="text-red-700 line-through">{t.slice(1)}</span> : <span className="font-bold text-emerald-700">{t}</span>}</span>) : <span className="text-slate-500">nenhuma</span>}</dd>
          <dt className="font-semibold text-slate-500">{r.real ? "Prioridade" : "Qualificação SDR"}</dt><dd>{r.q}</dd>
          <dt className="font-semibold text-slate-500">Origem</dt><dd>{r.ad} · {r.g}</dd>
          <dt className="font-semibold text-slate-500">Toque de hoje</dt><dd>{r.toque}</dd>
        </dl>
        {r.sinais?.length ? <><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sinais lidos na conversa</p>
          {r.sinais.map((s, i) => <div key={i} className="rounded-md border border-slate-200 border-l-[3px] border-l-violet-600 bg-white px-2.5 py-2 text-[13px]"><b>{s[0]}</b> → {s[1]}<div className="mt-1 border-l-2 border-slate-200 pl-2 text-xs text-slate-500">"{s[2]}"</div></div>)}</> : null}
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cenário [AUTO]</p>
        <div className="rounded-md border border-slate-200 border-l-[3px] border-l-blue-700 bg-white px-2.5 py-2 text-[13px]">{r.cen}</div>
        <p className="text-xs text-slate-500">O texto do Henrique no card nunca é sobrescrito.</p>
      </div>
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Resultado da ligação</h4>
        <div className="flex flex-wrap gap-1.5">{[["naoatendeu", "Não atendeu"], ["atendeu", "Atendeu"], ["reuniao", "Agendou reunião"], ["perdido", "Perdido"]].map(([k, t]) =>
          <Button key={k} size="sm" variant="outline" className={cn("h-8", r.st === k && "border-blue-700 bg-blue-50 text-blue-800")} onClick={() => onResult(r, k)}>{t}</Button>)}</div>
        {r.st === "perdido" && <div className="flex flex-wrap items-end gap-2"><label className="flex flex-col gap-1 text-xs font-semibold text-slate-600" htmlFor={`motivo-${r.id}`}>Motivo da perda
          <select id={`motivo-${r.id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <Button size="sm" className="h-8" onClick={() => onResult(r, "perdido", motivo)}>Confirmar perda</Button></div>}
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600" htmlFor={`cor-${r.id}`}>Correção ou contexto para o Claude
          <textarea id={`cor-${r.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Ex.: ela já vende na Shopee também; quer falar só depois do dia 10."
            className="min-h-[72px] resize-y rounded-md border border-slate-200 bg-white p-2 text-sm font-normal text-slate-900" /></label>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-8" onClick={() => onCorrect(r, text, false)}>Salvar para a próxima rodada</Button>
          <Button size="sm" variant="outline" className="h-8" onClick={() => onCorrect(r, text, true)}>Aplicar agora</Button>
          {corPill(r)}
        </div>
        {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-blue-700">Abrir no DataCrazy <ExternalLink className="h-3 w-3" /></a>}
      </div>
    </div>}
  </div>;
}

/* ---------- liga/desliga salvo no servidor ---------- */
function useToggle(group: string, toggles: SdrData["toggles"]) {
  const qc = useQueryClient();
  const saved = toggles[group] || {};
  return { get: (id: string, fallback: any) => (id in saved ? saved[id] : fallback), async set(id: string, value: any, msg: string) {
    try { await apiPut("/api/comercial/sdr/toggle", { group, id, value }); toast.success(msg); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); }
  } };
}

/* ---------- Automações ---------- */
function AutomacoesTab({ toggles }: { toggles: SdrData["toggles"] }) {
  const [per, setPer] = useState("7d");
  const [pend, setPend] = useState<string | null>(null);
  const tpl = useToggle("templates", toggles), rot = useToggle("rotinas", toggles);
  const [rascunhos, setRascunhos] = useState<ExRotina[]>([]);
  const [fluxo, setFluxo] = useState(false);
  const v = EX_FUNIL[per];
  return <div className="space-y-4">
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Box title="Funil das automações" ex right={<div className="flex gap-1.5">{[["hoje", "Hoje"], ["7d", "7 dias"], ["mes", "Mês"]].map(([k, t]) => <Chip key={k} on={per === k} onClick={() => setPer(k)}>{t}</Chip>)}</div>}>
        <div className="space-y-2 p-4">{v.map((x, i) => <div key={i} className="grid grid-cols-[minmax(6rem,9.5rem)_1fr_5.5rem] items-center gap-3 text-sm">
          <span className="truncate">{FUNIL_NOMES[i]}</span>
          <div className="h-7 overflow-hidden rounded-md border border-slate-200 bg-slate-100"><div className="flex h-full items-center rounded-md pl-2 text-xs font-bold text-white" style={{ width: `${Math.max(9, (x / v[0]) * 100)}%`, background: i === 5 ? "#16a34a" : i === 4 ? "#7c3aed" : "#0840A5" }}>{x}</div></div>
          <span className="text-right text-xs text-slate-500">{i ? `${Math.round((x / v[i - 1]) * 100)}% da anterior` : "100%"}</span></div>)}
          <p className="pt-1 text-xs text-slate-500">Ligação atendida conta todos os leads da lista, não só quem escolheu horário. Fonte: linha que o Henrique registra ao concluir a ligação.</p></div>
      </Box>
      <Box title="Velocidade" sub="Tempo até o 1º contato" ex>
        <div className="grid gap-4 p-4">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mediana no expediente</p><p className="text-2xl font-extrabold tabular-nums text-emerald-700">1 min 40 s</p><p className="text-xs text-slate-500">Antes do fluxo: 42 min (28/10)</p></div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">% abaixo de 3 min</p><div className="my-1.5 h-2 overflow-hidden rounded-full border border-slate-200 bg-slate-100"><div className="h-full w-[86%] rounded-full bg-blue-700" /></div><p className="text-xs text-slate-500">86% · meta 90%</p></div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fora do expediente</p><p className="font-extrabold">T2 em 1 min · ligação às 8h15</p><p className="text-xs text-slate-500">Antes: 8 a 16 h de espera</p></div>
        </div>
      </Box>
    </div>

    <Box title="Templates na Meta" sub="Conta 1499981701530153 · categoria MARKETING · pausar não apaga o template" ex>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Template</th><th className={th}>Status Meta</th><th className={cn(th, "text-right")}>Envios</th><th className={cn(th, "text-right")}>Resposta</th><th className={cn(th, "text-right")}>Custo</th><th className={th}>Ativo</th></tr></thead>
        <tbody>{EX_TEMPLATES.map(([id, nome, meta, on0, env, resp]) => { const on = tpl.get(id, on0) as boolean; return <tr key={id}>
          <td className={td}><b>{nome}</b><div className="font-mono text-[11px] text-slate-500">{id}</div></td>
          <td className={td}><Pill className={meta === "Aprovado" ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-800"}>{meta}</Pill></td>
          <td className={cn(td, "text-right tabular-nums")}>{env}</td><td className={cn(td, "text-right tabular-nums")}>{resp}</td><td className={cn(td, "text-right tabular-nums")}>{brl(env * PRECO_TEMPLATE)}</td>
          <td className={td}>{pend === id ? <span className="flex flex-wrap items-center gap-1.5 text-xs">{on ? "Pausar? Leads em cadência pulam este toque." : "Ativar? Volta a enviar no próximo gatilho."}
            <Button size="sm" className="h-7" onClick={() => { setPend(null); tpl.set(id, !on, `${nome} ${on ? "pausado" : "ativado"}`); }}>Confirmar</Button><Button size="sm" variant="outline" className="h-7" onClick={() => setPend(null)}>Cancelar</Button></span>
            : <Switch on={on} label={`Ativar ${id}`} disabled={meta !== "Aprovado"} onClick={() => setPend(id)} />}</td></tr>; })}</tbody></table></div>
    </Box>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Box title="Fluxos e rotinas" ex right={<Button size="sm" onClick={() => setFluxo(true)}>+ Novo fluxo</Button>}>
        {[...EX_ROTINAS, ...rascunhos].map((r) => { const on = r.draft ? false : (rot.get(r.id, r.on) as boolean); return <div key={r.id} className="grid grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-0">
          <span className="font-mono text-sm">{r.h}</span>
          <div className="min-w-0"><b className="block text-sm">{r.n}</b><span className="text-xs text-slate-500">{r.d}</span><div className="text-xs text-slate-500"><span className={cn("mr-1 inline-block h-2 w-2 rounded-full", { ok: "bg-green-600", warn: "bg-amber-500", bad: "bg-red-600", off: "bg-slate-400" }[r.st])} />{r.info}</div></div>
          <div className="flex items-center gap-2">{r.draft ? <Pill className="bg-amber-50 text-amber-800">Rascunho · aguarda aprovação</Pill> : <Pill className={on ? "bg-emerald-100 text-emerald-800" : "border border-slate-200 bg-slate-100 text-slate-500"}>{on ? "Ativo" : "Pausado"}</Pill>}
            <Switch on={on} label={`Ativar ${r.n}`} disabled={r.draft} onClick={() => rot.set(r.id, !on, `${r.n} ${on ? "pausado" : "ativado"}`)} /></div>
        </div>; })}
      </Box>
      <Box title="Resposta por toque" sub="Qual mensagem gera conversa" ex>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Toque</th><th className={cn(th, "text-right")}>Envios</th><th className={cn(th, "text-right")}>Resp.</th><th className={cn(th, "text-right")}>R$/resposta</th></tr></thead>
          <tbody>{EX_TOQUES.map((t) => <tr key={t[0]}><td className={td}>{t[0]}</td><td className={cn(td, "text-right tabular-nums")}>{t[1]}</td><td className={cn(td, "text-right tabular-nums")}>{t[2]}</td><td className={cn(td, "text-right tabular-nums")}>{t[3]}</td></tr>)}</tbody></table></div>
      </Box>
    </div>

    <Box title="Sugestões do Squad de CRM" sub="Itens que não estavam no pedido e resolvem o controle">
      <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        {[["Atribuição da venda", "Mostra o caminho de cada venda até o anúncio e o toque que gerou a conversa.", "custo por venda por anúncio"],
          ["Fila do fim do dia", 'Às 16:05 aparece "responder hoje" com quem escreveu depois das 16h. Hoje 43 respostas entre 17h e 19h tinham só 6 retornos.', "% respondidas no mesmo dia"],
          ["Motivo de perda obrigatório", "Para tirar alguém da lista, o Henrique escolhe um motivo curto. Isso alimenta a copy e o tráfego.", "% de perdidos com motivo"],
          ["Saúde das rotinas", "Semáforo de cada rodada: rodou, falhou, quantos cards mudou. Rotina quebrada aparece no mesmo dia.", "rodadas ok ÷ previstas"]].map(([t, d, m]) =>
          <Card key={t} className="border-slate-200 shadow-sm"><CardContent className="flex flex-col gap-1.5 p-3.5 text-sm"><b>{t}</b><span className="text-slate-500">{d}</span><Pill className="self-start bg-blue-50 text-blue-800">Mede: {m}</Pill></CardContent></Card>)}
      </div>
    </Box>
    <NovoFluxo open={fluxo} onClose={() => setFluxo(false)} onSave={(r) => { setRascunhos((x) => [...x, r]); setFluxo(false); toast.success("Rascunho salvo. Aguarda aprovação para ativar."); }} />
  </div>;
}

function Node({ ic, cls, label, children }: { ic: string; cls: string; label: string; children: React.ReactNode }) {
  return <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-2.5"><span className={cn("grid h-6 w-6 flex-none place-items-center rounded-md text-xs font-extrabold", cls)}>{ic}</span><div className="flex flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">{label}{children}</div></div>;
}
const Conn = () => <div className="ml-6 h-3.5 w-0.5 bg-slate-200" />;
function NovoFluxo({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (r: ExRotina) => void }) {
  const [f, setF] = useState({ nome: "Reaquecer quem pediu a aula e sumiu", gat: "Lead entrou na etapa…", et: "D5 · aula", cond: "Grupo A (mais de R$ 10 mil)", esp: "2", msg: "mm_cadencia_d3_v1 · case", dep: 'Criar atividade "Ligar" para o Henrique' });
  const sel = "w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm";
  return <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader><SheetTitle>Novo fluxo</SheetTitle><SheetDescription>Nasce desligado. Só começa a enviar depois de ativado por quem aprova.</SheetDescription></SheetHeader>
      <div className="mt-4 flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600" htmlFor="fluxo-nome">Nome<input id="fluxo-nome" className={sel} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
        <div className="flex flex-col">
          <Node ic="G" cls="bg-blue-50 text-blue-700" label="Gatilho"><select aria-label="Gatilho" className={sel} value={f.gat} onChange={(e) => setF({ ...f, gat: e.target.value })}>{["Lead entrou na etapa…", "Lead tocou num botão", "Lead sem resposta há X dias", "Preencheu o quiz"].map((o) => <option key={o}>{o}</option>)}</select>
            <select aria-label="Etapa" className={sel} value={f.et} onChange={(e) => setF({ ...f, et: e.target.value })}>{["D5 · aula", "D1", "D3", "Remarketing"].map((o) => <option key={o}>{o}</option>)}</select></Node><Conn />
          <Node ic="?" cls="border border-slate-200 bg-slate-50 text-slate-500" label="Condição"><select aria-label="Condição" className={sel} value={f.cond} onChange={(e) => setF({ ...f, cond: e.target.value })}>{["Grupo A (mais de R$ 10 mil)", "100k+", "Todos"].map((o) => <option key={o}>{o}</option>)}</select></Node><Conn />
          <Node ic="⏱" cls="border border-slate-200 bg-slate-50 text-slate-500" label="Esperar (dias)"><input aria-label="Dias de espera" type="number" min={0} className={sel} value={f.esp} onChange={(e) => setF({ ...f, esp: e.target.value })} /></Node><Conn />
          <Node ic="M" cls="bg-blue-50 text-blue-800" label="Mensagem"><select aria-label="Mensagem" className={sel} value={f.msg} onChange={(e) => setF({ ...f, msg: e.target.value })}>{["mm_cadencia_d3_v1 · case", "mm_cadencia_d2_v1 · vídeo", "Novo template (vai para a Meta)"].map((o) => <option key={o}>{o}</option>)}</select><span className="font-normal text-slate-500">Template cobrado: ~{brl(PRECO_TEMPLATE)} por envio</span></Node><Conn />
          <Node ic="✓" cls="bg-emerald-100 text-emerald-800" label="Depois"><select aria-label="Depois" className={sel} value={f.dep} onChange={(e) => setF({ ...f, dep: e.target.value })}>{['Criar atividade "Ligar" para o Henrique', "Mover para a etapa seguinte", "Avisar o Kaue"].map((o) => <option key={o}>{o}</option>)}</select></Node>
        </div>
        <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">O fluxo nasce <b>inativo</b>. Vai para aprovação e só começa a enviar depois que for ativado.</div>
        <Button onClick={() => onSave({ id: `rasc-${Date.now()}`, h: "rascunho", n: f.nome || "Fluxo sem nome", d: `${f.gat} ${f.et} → espera ${f.esp} d → ${f.msg.split(" · ")[0]}`, st: "off", info: "criado agora · inativo", on: false, draft: true })}>Salvar como rascunho</Button>
      </div>
    </SheetContent>
  </Sheet>;
}

/* ---------- Custos ---------- */
function CustosTab({ cfg }: { cfg: Config }) {
  const gasto = EX_TEMPLATES.reduce((s, t) => s + t[4] * PRECO_TEMPLATE, 0);
  const pct = (gasto / Math.max(1, cfg.teto)) * 100;
  return <div className="space-y-4">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
      <Kpi title="Gasto com templates · mês" value={brl(gasto)} sub={`${EX_TEMPLATES.reduce((s, t) => s + t[4], 0)} envios cobrados (exemplo)`} />
      <Kpi title="Teto aprovado" value={brl(cfg.teto)} bar={pct} sub={`${Math.round(pct)}% usado · alerta em ${cfg.tetoal}%`} tone={pct >= cfg.tetoal ? "text-red-600" : undefined} />
      <Kpi title="Rotinas (Claude + servidor)" value="R$ 38,40" sub="32 rodadas no mês (exemplo)" />
      <Kpi title="Custo por reunião" value="R$ 248" sub="set: R$ 336 · inclui Meta Ads" tone="text-emerald-700" />
      <Kpi title="Custo por venda" value="R$ 497" sub="set: R$ 671" tone="text-emerald-700" />
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <Box title="Por template" sub={`Preço por envio a confirmar com a Meta (exemplo ${brl(PRECO_TEMPLATE)})`} ex>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Template</th><th className={cn(th, "text-right")}>Envios</th><th className={cn(th, "text-right")}>Gasto</th><th className={cn(th, "text-right")}>R$/reunião</th></tr></thead>
          <tbody>{EX_TEMPLATES.filter((t) => t[4]).map((t) => <tr key={t[0]}><td className={td}>{t[1]}</td><td className={cn(td, "text-right tabular-nums")}>{t[4]}</td><td className={cn(td, "text-right tabular-nums")}>{brl(t[4] * PRECO_TEMPLATE)}</td>
            <td className={cn(td, "text-right tabular-nums")}>{t[0].includes("d7") ? <Pill className="bg-red-50 text-red-700">sem reunião</Pill> : brl((t[4] * PRECO_TEMPLATE) / Math.max(1, Math.round(t[4] / 12)))}</td></tr>)}</tbody></table></div>
      </Box>
      <Box title="Por rotina" sub="Consumo estimado por rodada" ex>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Rotina</th><th className={cn(th, "text-right")}>Rodadas</th><th className={cn(th, "text-right")}>Por rodada</th><th className={cn(th, "text-right")}>Mês</th></tr></thead>
          <tbody>{EX_CUSTO_ROTINA.map((x) => <tr key={x[0]}>{x.map((c, i) => <td key={i} className={cn(td, i && "text-right tabular-nums")}>{c}</td>)}</tr>)}</tbody></table></div>
      </Box>
    </div>
    <Box title="Onde a conta pesa"><div className="space-y-1.5 p-4 text-sm text-slate-600">
      <p>Mensagem dentro da janela de 24 h (lead respondeu ou tocou num botão) é texto livre e não é cobrada. Os avisos T-30 e T-5 entram aqui e custam zero.</p>
      <p>O que custa é o template fora da janela: 1º contato e os toques D1–D7 de quem não respondeu.</p>
    </div></Box>
  </div>;
}

/* ---------- Conversas ---------- */
function ConversasTab({ toggles }: { toggles: SdrData["toggles"] }) {
  const sin = useToggle("sinais", toggles);
  const tipos = ["Todas", ...EX_TRAVAS.map((t) => t[0])];
  const [f, setF] = useState("Todas");
  return <div className="space-y-4">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
      <Kpi title="Conversas lidas · semana" value="142" sub="conversas do WhatsApp ligadas a lead (exemplo)" />
      <Kpi title="Sinais detectados" value="57" sub="viraram etapa, tag ou campo no CRM" />
      <Kpi title="Reuniões achadas na conversa" value="6" sub="link do Meet enviado sem etapa movida" tone="text-emerald-700" />
      <Kpi title="Conversas que esfriaram" value="23" sub="diagnóstico de onde travou" tone="text-amber-700" />
    </div>
    <Box title="Sinais que o Claude lê e o que grava no CRM" sub="Cada regra pode ser ligada ou desligada">
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Quando a conversa mostra</th><th className={th}>O que vai para o CRM</th><th className={cn(th, "text-right")}>Semana</th><th className={th}>Ligado</th></tr></thead>
        <tbody>{EX_SINAIS.map(([id, quando, oque, n, on0]) => { const on = sin.get(id, on0) as boolean; return <tr key={id}><td className={td}><b>{quando}</b></td><td className={cn(td, "text-slate-500")}>{oque}</td><td className={cn(td, "text-right tabular-nums")}>{n}</td>
          <td className={td}><Switch on={on} label={`Ligar regra ${quando}`} onClick={() => sin.set(id, !on, `Regra ${on ? "desligada" : "ligada"}`)} /></td></tr>; })}</tbody></table></div>
    </Box>
    <div className="grid gap-4 lg:grid-cols-2">
      <Box title="Objeções frequentes" sub="Semana 45" ex><div className="p-4"><Bars rows={EX_OBJECOES} color="#7c3aed" /></div></Box>
      <Box title="Onde as conversas travam" sub="Das que esfriaram" ex><div className="p-4"><Bars rows={EX_TRAVAS} color="#f59e0b" /></div></Box>
    </div>
    <Box title="Conversas que não avançaram" ex right={<div className="flex flex-wrap gap-1.5">{tipos.map((t) => <Chip key={t} on={f === t} onClick={() => setF(t)}>{t}</Chip>)}</div>}>
      {EX_FALHAS.filter((x) => f === "Todas" || x.t === f).map((x) => <div key={x.n} className="grid gap-3.5 border-b border-slate-100 px-4 py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div><b>{x.n}</b> <span className="text-xs text-slate-500">{x.d}</span><div className="mt-0.5"><Pill className="bg-amber-50 text-amber-800">{x.t}</Pill></div><div className="mt-1 border-l-2 border-slate-200 pl-2 text-xs text-slate-500">{x.q}</div></div>
        <div className="space-y-1.5 text-[13px]"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Onde travou</p>{x.why}</div><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">O que fazer diferente</p>{x.fix}</div></div>
      </div>)}
    </Box>
  </div>;
}

/* ---------- Aprendizado semanal ---------- */
function AprendizadoTab({ toggles, isAdmin }: { toggles: SdrData["toggles"]; isAdmin: boolean }) {
  const pr = useToggle("propostas", toggles);
  const props = EX_PROPOSTAS.map((p) => ({ ...p, st: p.st === "aplicada" ? "aplicada" : (pr.get(p.id, "pendente") as string) }));
  const n = props.filter((p) => p.st === "pendente").length;
  const max = Math.max(...EX_TOKENS.map((t) => t[1]));
  return <div className="space-y-4">
    <Box title="Ciclo da semana" sub="Toda sexta às 17:00 o Claude estuda a semana e propõe melhorias. Você aprova; o que for aprovado entra no playbook do SDR">
      <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        {[["Lê tudo", "conversas, resultados das ligações, correções do Henrique", "bg-emerald-100 text-emerald-800"], ["Encontra padrões", "o que gerou reunião, o que esfriou, objeções novas", "bg-emerald-100 text-emerald-800"], ["Propõe", "mudança de copy, toque, regra de sinal ou de fila", "bg-amber-50 text-amber-800"], ["Você aprova", "nada muda sem o seu OK", "bg-slate-100 text-slate-600"], ["Atualiza o playbook", "a próxima rodada já sabe o caminho e gasta menos", "bg-slate-100 text-slate-600"]].map(([t, s, c], i) =>
          <div key={t} className="flex flex-col gap-1"><Pill className={cn("self-start", c)}>{i + 1}</Pill><b className="text-sm">{t}</b><span className="text-xs text-slate-500">{s}</span></div>)}
      </div>
    </Box>
    <Box title="Propostas da semana 45" ex right={<Pill className={n ? "bg-amber-50 text-amber-800" : "bg-emerald-100 text-emerald-800"}>{n ? `${n} aguardando você` : "Tudo revisado"}</Pill>}>
      {props.map((p) => <div key={p.id} className="grid items-start gap-3 border-b border-slate-100 px-4 py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_auto]">
        <div><b className="text-sm">{p.t}</b> <Pill className="border border-slate-200 bg-slate-100 text-slate-500">{p.tipo}</Pill><p className="mt-1 text-[13px] text-slate-500">{p.d}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">{p.ev.map((e) => <Pill key={e} className="bg-blue-50 text-blue-700">{e}</Pill>)}</div></div>
        <div className="flex flex-wrap justify-end gap-1.5">{p.st === "pendente" ? !isAdmin ? <Pill className="bg-amber-50 text-amber-800">Aguardando quem aprova</Pill> : <><Button size="sm" variant="outline" className="h-8" onClick={() => pr.set(p.id, "recusada", "Recusada. O Claude não propõe de novo sem fato novo.")}>Recusar</Button><Button size="sm" className="h-8" onClick={() => pr.set(p.id, "aprovada", "Aprovada. Entra no playbook na próxima rodada.")}>Aprovar</Button></>
          : p.st === "aplicada" ? <Pill className="bg-emerald-100 text-emerald-800">Aplicada no playbook v1.4</Pill> : p.st === "aprovada" ? <Pill className="bg-emerald-100 text-emerald-800">Aprovada · entra na v1.5</Pill> : <Pill className="border border-slate-200 bg-slate-100 text-slate-500">Recusada</Pill>}</div>
      </div>)}
    </Box>
    <div className="grid gap-4 lg:grid-cols-2">
      <Box title="Custo por rodada" sub="Mil tokens por rodada completa · cai à medida que o playbook cresce" ex>
        <div className="p-4"><div className="flex h-36 items-end gap-2.5 border-b border-slate-200 pt-4">{EX_TOKENS.map(([s, v], i) => <div key={s} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-[11px] text-slate-500">
          <b className="text-slate-900">{v}k</b><i className={cn("block w-full max-w-[38px] rounded-t-md", i === EX_TOKENS.length - 1 ? "bg-green-600" : "bg-blue-700/85")} style={{ height: `${(v / max) * 100}%` }} /><span>{s}</span></div>)}</div>
          <p className="mt-2 text-xs text-slate-500">A rodada das 07:36 caiu de 48 mil para 19 mil tokens em 6 semanas. Tempo médio: de 6 min para 2 min 10 s.</p></div>
      </Box>
      <Box title="Playbook do SDR · v1.4" sub="O que o Claude já sabe e não precisa redescobrir" ex>
        <ul className="list-disc space-y-1.5 p-4 pl-8 text-sm">{EX_PLAYBOOK.map(([v, t]) => <li key={t}><b className="tabular-nums">{v}</b> · {t}</li>)}</ul>
      </Box>
    </div>
  </div>;
}

/* ---------- Rodadas ---------- */
function RodadasTab({ rounds }: { rounds: Round[] }) {
  return <div className="space-y-4">
    <Box title="Rodadas de hoje" sub="Automáticas às 07:36, 09:45 e 16:05 · manuais pelo botão Atualizar">
      {rounds.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Hora</th><th className={th}>Quem pediu</th><th className={th}>Escopo</th><th className={th}>Estado</th><th className={th}>O que mudou</th></tr></thead>
        <tbody>{[...rounds].reverse().map((r) => <tr key={r.id}><td className={cn(td, "font-bold tabular-nums")}>{hhmm(r.at)}</td><td className={td}>{r.by}</td><td className={td}>{r.label}</td>
          <td className={td}><Pill className={RST[r.status][1]}>{(r.status === "pedido" || r.status === "andamento") && <Loader2 className="h-3 w-3 animate-spin" />}{RST[r.status][0]}</Pill></td><td className={cn(td, "text-slate-500")}>{r.summary || "—"}</td></tr>)}</tbody></table></div>
        : <p className="p-4 text-sm text-slate-500">Nenhuma rodada pedida hoje. Use o botão Atualizar no topo.</p>}
    </Box>
    <Box title="Como o botão funciona"><div className="space-y-1.5 p-4 text-sm text-slate-600">
      <p>O botão cria um pedido de rodada. O Claude no Mac pega o pedido, roda e devolve "pronta" com o resumo do que mudou.</p>
      <p>A rodada só lê e atualiza cards. Nenhuma rodada manda mensagem para lead.</p>
      <p>Proteção: uma rodada por vez, no mínimo 10 min entre rodadas e o limite diário das Configurações.</p>
    </div></Box>
  </div>;
}

/* ---------- Configurações ---------- */
const FIELDS: { card: string; items: [string, string, "number" | "text" | "select", string[]?][] }[] = [
  { card: "Metas", items: [["fila", "Leads na fila do dia", "number"], ["lig", "Ligações por dia", "number"], ["reun", "Reuniões por dia", "number"], ["vendas", "Vendas no mês", "number"], ["meta", "Meta do mês (R$)", "number"], ["super", "Super meta (R$)", "number"]] },
  { card: "Horários", items: [["ini", "Expediente do Henrique começa", "text"], ["agora", 'Botão "Pode ser agora" a partir de', "text"], ["fim", "Expediente termina", "text"], ["dias", "Dias de trabalho", "select", ["Segunda a sexta", "Segunda a sábado"]], ["aula", "Aula da comunidade (toque D5)", "text"], ["rot", "Rodadas automáticas", "text"]] },
  { card: "Tempos e alertas", items: [["speed", "Meta de 1º contato (min)", "number"], ["alerta", "Avisar o Kaue se lead novo ficar sem ligação (min)", "number"], ["avisos", "Avisos antes da ligação (min)", "text"], ["parado", "Lead parado na etapa (dias)", "number"], ["cad", "Dias da cadência", "text"], ["sumiu", "Sai da lista após o último toque (dias)", "number"]] },
  { card: "Custos e limites", items: [["teto", "Teto de gasto com templates (R$/mês)", "number"], ["tetoal", "Alertar quando passar de (%)", "number"], ["tok", "Limite de tokens por rodada (mil)", "number"], ["manual", "Rodadas manuais por dia", "number"]] },
  { card: "Quem aprova", items: [["apfluxo", "Ativar fluxo ou template novo", "select", ["Kaue", "Pedro", "Kaue e Pedro"]], ["apaprend", "Mudanças do aprendizado semanal", "select", ["Kaue", "Pedro", "Kaue e Pedro"]], ["apsinal", "Sinal de conversa que move etapa", "select", ["Automático, Henrique revisa", "Henrique confirma antes"]]] },
];
function ConfigTab({ cfg, history, isAdmin }: { cfg: Config; history: SdrData["history"]; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Config>(cfg);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(cfg), [cfg]);
  const dirty = JSON.stringify(form) !== JSON.stringify(cfg);
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const move = (i: number, d: number) => setForm((f) => { const o = [...f.ordem]; [o[i], o[i + d]] = [o[i + d], o[i]]; return { ...f, ordem: o }; });
  async function salvar() {
    setSaving(true);
    try { const r = await apiPut("/api/comercial/sdr/config", form) as { changes: string[] }; toast.success(r.changes.length ? "Salvo. Vale a partir da próxima rodada." : "Nada mudou."); await qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  }
  const inp = "w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm font-normal text-slate-900";
  const fieldCard = (c: (typeof FIELDS)[number]) => <Box key={c.card} title={c.card}><div className="flex flex-col gap-2.5 p-4">{c.items.map(([k, label, type, opts]) =>
    <label key={k} htmlFor={`cfg-${k}`} className="flex flex-col gap-1 text-xs font-semibold text-slate-600">{label}
      {type === "select" ? <select id={`cfg-${k}`} disabled={c.card === "Quem aprova" && !isAdmin} title={c.card === "Quem aprova" && !isAdmin ? "Só administrador muda quem aprova" : undefined} className={cn(inp, "disabled:bg-slate-100 disabled:text-slate-500")} value={form[k]} onChange={(e) => set(k, e.target.value)}>{opts!.map((o) => <option key={o}>{o}</option>)}</select>
        : <input id={`cfg-${k}`} className={inp} type={type} value={form[k] ?? ""} onChange={(e) => set(k, type === "number" ? Number(e.target.value) : e.target.value)} />}
    </label>)}</div></Box>;
  return <div className="space-y-4">
    <div className={cn("flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5", dirty ? "border-blue-700 bg-blue-50" : "border-slate-200 bg-white")}>
      <span className="text-xs text-slate-500">Mudanças valem a partir da próxima rodada. Tudo fica no histórico abaixo.</span>
      <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!dirty || saving} onClick={() => setForm(cfg)}>Desfazer</Button><Button size="sm" disabled={!dirty || saving} onClick={salvar}>{saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Salvar configurações</Button></div>
    </div>
    <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
      {FIELDS.slice(0, 3).map(fieldCard)}
      <Box title="Fila e prioridade"><div className="flex flex-col gap-2.5 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ordem da fila</p>
        <ol className="list-decimal space-y-1 pl-5 text-[13px]">{form.ordem.map((o, i) => <li key={o}><div className="flex items-center justify-between gap-2">{o}<span className="flex gap-1">
          <Button size="sm" variant="outline" className="h-7 px-2" aria-label="Subir" disabled={!i} onClick={() => move(i, -1)}>↑</Button>
          <Button size="sm" variant="outline" className="h-7 px-2" aria-label="Descer" disabled={i === form.ordem.length - 1} onClick={() => move(i, 1)}>↓</Button></span></div></li>)}</ol>
        <p className="mt-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Quem entra</p>
        <div className="flex flex-wrap gap-1.5">{Object.keys(form.grupos).map((g) => <Chip key={g} on={form.grupos[g]} onClick={() => set("grupos", { ...form.grupos, [g]: !form.grupos[g] })}>{g}</Chip>)}</div>
      </div></Box>
      {FIELDS.slice(3).map(fieldCard)}
    </div>
    <Box title="Histórico de mudanças">{history.length ? <ul className="list-disc space-y-1.5 p-4 pl-8 text-sm">{history.map((h, i) => <li key={i}><b className="tabular-nums">{ddmmhh(h.at)}</b> · {h.by} · {h.change}</li>)}</ul>
      : <p className="p-4 text-sm text-slate-500">Nenhuma mudança salva ainda. Os valores atuais são os combinados nas notas do projeto (04 e 05/11).</p>}</Box>
  </div>;
}
