import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpDown, Search } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Delta, Erro, JANELAS, Kpi, Loading, Pill, STATUS_JANELA, Secao, TOM, Vazio, acos, brl, conv, cpc, dia, int, num, quando, roas, type Coleta, type JanelaKey, type Metricas, type Regua, type Totais } from "./shared";
import { MudancasDaConta, type Mudanca } from "./Mudancas";
import { SinaisDaConta, type Classificacao } from "./Sinais";

/* Contas: a análise de uma conta nas janelas 30 / 15 / 7 dias / ontem, e a comparação 30d × 7d por anúncio. */

type JanelaDet = { status: string; error: string | null; warnings: string[]; date_from: string; date_to: string; collected_at: string; totals: { ads: Totais; campaigns: Totais } | null; coverage: { cost_pct: number; revenue_pct: number } | null };
type Linha = { j: Partial<Record<JanelaKey, Metricas>> };
type Campanha = Linha & { id: string; name: string; status: string; strategy: string | null; roas_target: number | null; budget: number | null };
type Anuncio = Linha & { item_id: string; mlb_id: string | null; title: string; status: string; campaign_id: string; campaign_name: string };
type Detalhe = { owner_id: string; cliente: string; janelas: Partial<Record<JanelaKey, JanelaDet>>; campanhas: Campanha[]; anuncios: Anuncio[]; mudancas?: Mudanca[]; classificacao?: Classificacao };

const STATUS_AD: Record<string, [string, string]> = { active: ["Ativo", TOM.ok], paused: ["Pausado", TOM.mute], hold: ["Em espera", TOM.warn], idle: ["Inativo", TOM.mute], delete: ["Removido", TOM.bad], deleted: ["Removido", TOM.bad] };
const stAd = (s: string) => STATUS_AD[String(s || "").toLowerCase()] || [s || "—", TOM.mute];

/** Sinais da régua num anúncio (não são decisão: só marcam o que está fora da régua na janela vista). */
function sinais(m: Metricas | undefined, r: Regua | undefined): [string, string][] {
  if (!m || !r || m.cost <= 0) return [];
  const out: [string, string][] = [];
  const amostra = r.conversaoMin > 0 ? Math.ceil(100 / r.conversaoMin) : 25;
  if (m.clicks >= amostra && m.units === 0) out.push(["Cliques sem venda", TOM.bad]);
  else if (m.clicks >= amostra && (m.units / m.clicks) * 100 < r.conversaoMin) out.push([`Conversão < ${num(r.conversaoMin, 0)}%`, TOM.warn]);
  if (m.revenue > 0 && (m.cost / m.revenue) * 100 > r.acosMax) out.push([`ACOS > ${num(r.acosMax, 0)}%`, TOM.warn]);
  return out;
}

export function Contas({ coleta, conta, setConta, regua }: { coleta: Coleta; conta: string | null; setConta: (id: string) => void; regua?: Regua }) {
  const [busca, setBusca] = useState("");
  const lista = coleta.contas.filter((c) => c.cliente.toLowerCase().includes(busca.trim().toLowerCase()));
  const sel = conta || coleta.contas[0]?.owner_id || null;
  if (!coleta.contas.length) return <Vazio titulo="Nenhuma conta coletada neste banco ainda.">Na homologação o banco é o de teste: a coleta real roda em produção, todo dia às 10h40.</Vazio>;
  return <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
    <aside className="rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
      <div className="border-b border-slate-100 p-3"><div className="flex items-center gap-2 rounded-md border border-slate-200 px-2"><Search className="h-4 w-4 text-slate-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar conta" className="w-full bg-transparent py-1.5 text-sm outline-none" /></div></div>
      <ul className="p-1.5">{lista.map((c) => { const t = c.janelas["7d"]?.campanhas, erro = Object.values(c.janelas).some((j) => j?.doDia && j.status === "erro");
        return <li key={c.owner_id}><button type="button" onClick={() => setConta(c.owner_id)} className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm", sel === c.owner_id ? "bg-blue-50 text-blue-900" : "hover:bg-slate-50")}>
          <span className="min-w-0"><span className="block truncate font-semibold">{c.cliente}</span><span className="text-xs text-slate-500">ROAS 7d {roas(t) != null ? `${num(roas(t))}x` : "—"}</span></span>
          {erro && <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" aria-label="Janela com erro hoje" />}
        </button></li>; })}</ul>
    </aside>
    {sel ? <ContaDetalhe key={sel} ownerId={sel} regua={regua} /> : null}
  </div>;
}

function ContaDetalhe({ ownerId, regua }: { ownerId: string; regua?: Regua }) {
  const [escolhida, setJanela] = useState<JanelaKey | null>(null);
  const [modo, setModo] = useState<"janela" | "comparar" | "sinais">("janela");
  const q = useQuery<Detalhe>({ queryKey: ["publicidade", "conta", ownerId], queryFn: () => apiRequest(`/api/agente-mm/coleta/${ownerId}`, { noCache: true }) as Promise<Detalhe>, retry: false, refetchOnWindowFocus: false });
  if (q.isLoading) return <Loading texto="Abrindo a conta…" />;
  if (q.error || !q.data) return <Erro error={q.error} />;
  const d = q.data;
  // Abre na 7 dias; se ela falhou, na primeira janela que veio completa.
  const janela: JanelaKey = escolhida || (["7d", "30d", "15d", "d1"] as JanelaKey[]).find((k) => d.janelas[k] && d.janelas[k]!.status !== "erro") || "7d";
  const j = d.janelas[janela], t = j?.totals?.campaigns, t30 = d.janelas["30d"]?.totals?.campaigns;
  const diasJ = JANELAS.find((x) => x[0] === janela)![2];
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-xl font-bold text-slate-900">{d.cliente}</h2>
        <p className="text-xs text-slate-500">Coletado {quando(j?.collected_at || d.janelas["30d"]?.collected_at)} · dados do Mercado Ads, janelas fechadas em ontem</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="tablist" aria-label="Modo">
          {([["janela", "Por janela"], ["comparar", "30d × 7d × ontem"], ["sinais", `Sinais${d.classificacao ? ` (${d.classificacao.anuncios.length + d.classificacao.campanhas.length + d.classificacao.conta.length})` : ""}`]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={modo === k} onClick={() => setModo(k)} className={cn("rounded-md px-3 py-1.5 text-sm font-semibold", modo === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50")}>{l}</button>)}
        </div>
        {modo === "janela" && <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="tablist" aria-label="Janela">
          {JANELAS.map(([k, l]) => { const s = d.janelas[k]?.status; return <button key={k} type="button" role="tab" aria-selected={janela === k} onClick={() => setJanela(k)} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold", janela === k ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-50")}>
            {l}{s && s !== "completo" && <span className={cn("h-1.5 w-1.5 rounded-full", s === "erro" ? "bg-rose-500" : "bg-amber-400")} />}</button>; })}
        </div>}
      </div>
    </div>

    {modo === "janela" ? <>
      {j && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <Pill className={STATUS_JANELA[j.status]?.[1] || TOM.mute}>{STATUS_JANELA[j.status]?.[0] || j.status}</Pill>
        <span>{dia(j.date_from)} a {dia(j.date_to)}</span>
        {j.coverage && <span title="Quanto do total das campanhas os anúncios listados explicam. Abaixo de 100% = anúncios removidos ou movidos de campanha no período.">· anúncios explicam {num(j.coverage.cost_pct, 0)}% do investimento</span>}
      </div>}
      {!j ? <Vazio titulo="Sem coleta desta janela." /> : j.status === "erro" ? <Secao titulo="O Mercado Livre não respondeu nesta janela"><p className="text-sm text-rose-700">{j.error}</p><p className="mt-1 text-xs text-slate-500">O agente não decide sem esse dado. A próxima coleta tenta de novo.</p></Secao> : <>
        {!!j.warnings?.length && <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{j.warnings.map((w, i) => <p key={i} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>)}</div>}
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Kpi titulo="Investimento" valor={brl(t?.cost)} sub={`${brl(t ? t.cost / diasJ : null)} por dia`} delta={janela !== "30d" && t30 ? <Delta atual={t ? t.cost / diasJ : null} base={t30.cost / 30} melhor="baixo" /> : undefined} />
          <Kpi titulo="Receita de Ads" valor={brl(t?.revenue)} sub={`${int(t?.units)} vendas`} delta={janela !== "30d" && t30 ? <Delta atual={t ? t.revenue / diasJ : null} base={t30.revenue / 30} /> : undefined} />
          <Kpi titulo="ROAS" valor={roas(t) != null ? `${num(roas(t))}x` : "—"} tom={regua && roas(t) != null ? (roas(t)! > regua.roasConta ? "text-emerald-700" : "text-rose-700") : undefined} sub={`meta: acima de ${num(regua?.roasConta, 0)}x`} delta={janela !== "30d" ? <Delta atual={roas(t)} base={roas(t30)} /> : undefined} />
          <Kpi titulo="ACOS" valor={acos(t) != null ? `${num(acos(t), 1)}%` : "—"} tom={regua && acos(t) != null ? (acos(t)! <= regua.acosMax ? "text-emerald-700" : "text-rose-700") : undefined} sub={`meta: até ${num(regua?.acosMax, 0)}%`} delta={janela !== "30d" ? <Delta atual={acos(t)} base={acos(t30)} melhor="baixo" /> : undefined} />
          <Kpi titulo="CPC médio" valor={brl(cpc(t))} sub={`${int(t?.clicks)} cliques`} delta={janela !== "30d" ? <Delta atual={cpc(t)} base={cpc(t30)} melhor="baixo" /> : undefined} />
          <Kpi titulo="Conversão" valor={conv(t) != null ? `${num(conv(t), 1)}%` : "—"} tom={regua && conv(t) != null ? (conv(t)! >= regua.conversaoMin ? "text-emerald-700" : "text-rose-700") : undefined} sub={`meta: ${num(regua?.conversaoMin, 0)}% ou mais`} delta={janela !== "30d" ? <Delta atual={conv(t)} base={conv(t30)} /> : undefined} />
        </div>
        {janela !== "30d" && <p className="-mt-1 text-[11px] text-slate-500">Setas: comparação com os últimos 30 dias (investimento e receita pela média por dia).</p>}
        <TabelaCampanhas campanhas={d.campanhas} janela={janela} regua={regua} />
        <TabelaAnuncios anuncios={d.anuncios} janela={janela} regua={regua} />
      </>}
    </> : modo === "sinais" ? <SinaisDaConta c={d.classificacao} /> : <Comparar d={d} />}
    <MudancasDaConta mudancas={d.mudancas} />
  </div>;
}

function useOrdem<T>(linhas: T[], inicial: string, valor: (x: T, k: string) => number) {
  const [ord, setOrd] = useState<[string, 1 | -1]>([inicial, -1]);
  const lista = useMemo(() => [...linhas].sort((a, b) => (valor(a, ord[0]) - valor(b, ord[0])) * ord[1]), [linhas, ord]); // eslint-disable-line react-hooks/exhaustive-deps
  const Th = ({ k, children, className }: { k: string; children: React.ReactNode; className?: string }) => <th className={cn("px-3 py-2 text-right", className)}><button type="button" onClick={() => setOrd(([kk, dd]) => [k, kk === k ? (dd === 1 ? -1 : 1) : -1])} className={cn("inline-flex items-center gap-1 uppercase", ord[0] === k && "text-slate-900")}>{children}<ArrowUpDown className="h-3 w-3" /></button></th>;
  return { lista, Th };
}
const met = (m: Metricas | undefined, k: string) => (!m ? -1 : k === "cost" ? m.cost : k === "revenue" ? m.revenue : k === "roas" ? (m.cost > 0 ? m.revenue / m.cost : -1) : k === "acos" ? (m.revenue > 0 ? (m.cost / m.revenue) * 100 : m.cost > 0 ? 9999 : -1) : k === "clicks" ? m.clicks : k === "cpc" ? (m.clicks > 0 ? m.cost / m.clicks : -1) : k === "units" ? m.units : k === "cvr" ? (m.clicks > 0 ? m.units / m.clicks : -1) : 0);

function TabelaCampanhas({ campanhas, janela, regua }: { campanhas: Campanha[]; janela: JanelaKey; regua?: Regua }) {
  const linhas = campanhas.filter((c) => c.j[janela]);
  const { lista, Th } = useOrdem(linhas, "cost", (c, k) => met(c.j[janela], k));
  return <Secao titulo={`Campanhas (${linhas.length})`} sub="ROAS objetivo e orçamento são os de agora; as métricas são da janela escolhida.">
    <div className="-m-4 overflow-x-auto"><table className="w-full min-w-[860px] text-sm">
      <thead><tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <th className="px-4 py-2">Campanha</th><th className="px-3 py-2 text-right">ROAS obj.</th><th className="px-3 py-2 text-right">Orçamento/dia</th>
        <Th k="cost">Investimento</Th><Th k="revenue">Receita</Th><Th k="roas">ROAS</Th><Th k="acos">ACOS</Th><Th k="clicks">Cliques</Th><Th k="units">Vendas</Th>
      </tr></thead>
      <tbody>{lista.map((c) => { const m = c.j[janela]!; const r = m.cost > 0 ? m.revenue / m.cost : null; return <tr key={c.id} className="border-b border-slate-50 last:border-0">
        <td className="px-4 py-2"><span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-900">{c.name}</span><Pill className={stAd(c.status)[1]}>{stAd(c.status)[0]}</Pill></span></td>
        <td className="px-3 py-2 text-right tabular-nums">{c.roas_target != null ? `${num(c.roas_target, 0)}x` : "—"}</td>
        <td className="px-3 py-2 text-right tabular-nums">{brl(c.budget)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{brl(m.cost)}</td><td className="px-3 py-2 text-right tabular-nums">{brl(m.revenue)}</td>
        <td className={cn("px-3 py-2 text-right font-semibold tabular-nums", regua && r != null && (r > regua.roasConta ? "text-emerald-700" : "text-rose-700"))}>{r != null ? `${num(r)}x` : "—"}</td>
        <td className="px-3 py-2 text-right tabular-nums">{m.revenue > 0 ? `${num((m.cost / m.revenue) * 100, 1)}%` : "—"}</td>
        <td className="px-3 py-2 text-right tabular-nums">{int(m.clicks)}</td><td className="px-3 py-2 text-right tabular-nums">{int(m.units)}</td>
      </tr>; })}</tbody>
    </table></div>
  </Secao>;
}

function TabelaAnuncios({ anuncios, janela, regua }: { anuncios: Anuncio[]; janela: JanelaKey; regua?: Regua }) {
  const [so, setSo] = useState(false);
  const base = anuncios.filter((a) => a.j[janela] && a.j[janela]!.cost > 0);
  const linhas = so ? base.filter((a) => sinais(a.j[janela], regua).length) : base;
  const { lista, Th } = useOrdem(linhas, "cost", (a, k) => met(a.j[janela], k));
  return <Secao titulo={`Anúncios (${linhas.length})`} sub="Só anúncios que gastaram na janela. Os sinais marcam o que está fora da régua; não são decisão."
    ajuda="Cliques sem venda e conversão só aparecem com o mínimo de cliques para esperar 1 venda pela régua (100 ÷ conversão mínima). O limite de CPC por preço entra quando o preço do anúncio vier na coleta."
    acao={<label className="flex items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" checked={so} onChange={(e) => setSo(e.target.checked)} className="h-3.5 w-3.5" />Só com sinal</label>}>
    <div className="-m-4 overflow-x-auto"><table className="w-full min-w-[1040px] text-sm">
      <thead><tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <th className="px-4 py-2">Anúncio</th><th className="px-3 py-2">Campanha</th>
        <Th k="cost">Invest.</Th><Th k="clicks">Cliques</Th><Th k="cpc">CPC</Th><Th k="units">Vendas</Th><Th k="cvr">Conv.</Th><Th k="revenue">Receita</Th><Th k="roas">ROAS</Th><Th k="acos">ACOS</Th>
        <th className="px-3 py-2">Sinais</th>
      </tr></thead>
      <tbody>{lista.map((a) => { const m = a.j[janela]!; const r = m.cost > 0 ? m.revenue / m.cost : null; return <tr key={a.mlb_id || a.item_id} className="border-b border-slate-50 align-top last:border-0">
        <td className="max-w-[280px] px-4 py-2"><span className="block truncate font-medium text-slate-900" title={a.title}>{a.title || "—"}</span><span className="flex items-center gap-1.5 text-xs text-slate-500">{a.mlb_id || a.item_id}<Pill className={stAd(a.status)[1]}>{stAd(a.status)[0]}</Pill></span></td>
        <td className="max-w-[160px] truncate px-3 py-2 text-xs text-slate-600" title={a.campaign_name}>{a.campaign_name || "—"}</td>
        <td className="px-3 py-2 text-right tabular-nums">{brl(m.cost)}</td><td className="px-3 py-2 text-right tabular-nums">{int(m.clicks)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{m.clicks > 0 ? brl(m.cost / m.clicks) : "—"}</td><td className="px-3 py-2 text-right tabular-nums">{int(m.units)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{m.clicks > 0 ? `${num((m.units / m.clicks) * 100, 1)}%` : "—"}</td><td className="px-3 py-2 text-right tabular-nums">{brl(m.revenue)}</td>
        <td className={cn("px-3 py-2 text-right font-semibold tabular-nums", regua && r != null && (r > regua.roasConta ? "text-emerald-700" : "text-rose-700"))}>{r != null ? `${num(r)}x` : "—"}</td>
        <td className="px-3 py-2 text-right tabular-nums">{m.revenue > 0 ? `${num((m.cost / m.revenue) * 100, 1)}%` : "—"}</td>
        <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{sinais(m, regua).map(([s, c]) => <Pill key={s} className={c}>{s}</Pill>)}</div></td>
      </tr>; })}</tbody>
    </table></div>
  </Secao>;
}

/** 30d × 7d × ontem por anúncio: macro (30d), micro (7d) e alerta (ontem) na mesma linha. */
function Comparar({ d }: { d: Detalhe }) {
  const linhas = d.anuncios.filter((a) => (a.j["30d"]?.cost || 0) + (a.j["7d"]?.cost || 0) > 0);
  const { lista, Th } = useOrdem(linhas, "cost30", (a, k) => (k === "cost30" ? a.j["30d"]?.cost ?? -1 : k === "cost7" ? a.j["7d"]?.cost ?? -1 : k === "costd1" ? a.j.d1?.cost ?? -1 : 0));
  const r = (m?: Metricas) => (m && m.cost > 0 ? m.revenue / m.cost : null), c = (m?: Metricas) => (m && m.clicks > 0 ? m.cost / m.clicks : null), v = (m?: Metricas) => (m && m.clicks > 0 ? (m.units / m.clicks) * 100 : null);
  const par = (a: number | null, b: number | null, fmt: (x: number) => string, melhor: "alto" | "baixo") => <span className="inline-flex flex-col items-end leading-tight"><span className="font-semibold">{b != null ? fmt(b) : "—"}</span><span className="text-[11px] text-slate-500">30d {a != null ? fmt(a) : "—"} <Delta atual={b} base={a} melhor={melhor} /></span></span>;
  const tot = (k: JanelaKey) => d.janelas[k]?.totals?.campaigns;
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">{(["30d", "7d", "d1"] as JanelaKey[]).map((k) => { const t = tot(k), s = d.janelas[k]; return <Kpi key={k} titulo={k === "30d" ? "30 dias (macro)" : k === "7d" ? "7 dias (micro)" : "Ontem (alerta)"} valor={roas(t) != null ? `ROAS ${num(roas(t))}x` : s?.status === "erro" ? "Erro" : "—"} tom={s?.status === "erro" ? "text-rose-700" : undefined} sub={s?.status === "erro" ? s.error : `${brl(t?.cost)} investidos · ${brl(t?.revenue)} de receita`} />; })}</div>
    <p className="text-xs text-slate-500">Regra de leitura: se 30 dias e 7 dias divergem, decide o 7 dias. Ontem só serve de alerta.</p>
    <Secao titulo={`Anúncios (${linhas.length})`} sub="Valor grande = 7 dias; embaixo, o de 30 dias e a variação.">
      <div className="-m-4 overflow-x-auto"><table className="w-full min-w-[980px] text-sm">
        <thead><tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <th className="px-4 py-2">Anúncio</th><Th k="cost30">Invest. 30d</Th><Th k="cost7">Invest. 7d</Th><Th k="costd1">Ontem</Th>
          <th className="px-3 py-2 text-right">ROAS</th><th className="px-3 py-2 text-right">CPC</th><th className="px-3 py-2 text-right">Conversão</th>
        </tr></thead>
        <tbody>{lista.map((a) => { const m30 = a.j["30d"], m7 = a.j["7d"], m1 = a.j.d1; return <tr key={a.mlb_id || a.item_id} className="border-b border-slate-50 last:border-0">
          <td className="max-w-[300px] px-4 py-2"><span className="block truncate font-medium text-slate-900" title={a.title}>{a.title || "—"}</span><span className="flex items-center gap-1.5 text-xs text-slate-500">{a.mlb_id || a.item_id} · {a.campaign_name || "—"}<Pill className={stAd(a.status)[1]}>{stAd(a.status)[0]}</Pill></span></td>
          <td className="px-3 py-2 text-right tabular-nums">{brl(m30?.cost)}</td><td className="px-3 py-2 text-right tabular-nums">{brl(m7?.cost)}</td><td className="px-3 py-2 text-right tabular-nums">{brl(m1?.cost)}</td>
          <td className="px-3 py-2 text-right tabular-nums">{par(r(m30), r(m7), (x) => `${num(x)}x`, "alto")}</td>
          <td className="px-3 py-2 text-right tabular-nums">{par(c(m30), c(m7), (x) => brl(x), "baixo")}</td>
          <td className="px-3 py-2 text-right tabular-nums">{par(v(m30), v(m7), (x) => `${num(x, 1)}%`, "alto")}</td>
        </tr>; })}</tbody>
      </table></div>
    </Secao>
  </div>;
}
