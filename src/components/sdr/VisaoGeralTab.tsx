import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity, AlertTriangle, Bot, CalendarClock, CheckCircle2, CircleDashed, Coins, Filter, Loader2, MessageCircle, PhoneCall,
  PhoneOff, RefreshCw, Route, Search, ShoppingBag, Smartphone, UserPlus, Users, XCircle,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useFicha } from "./LeadFicha";
import { CustosDetalhe } from "./CustosDetalhe";
import { AulaDaSemanaToggle } from "./AulasCalendario";

type Trilha = "publicidade" | "comunidade" | "curso";
type Evento = { at: string; tipo: "quiz" | "alerta" | "ia" | "lead" | "ligacao" | "trilha" | "saida" | "voce" | "erro"; nome: string; texto: string; leadId?: string | null };
type Painel = {
  dias: number; comTestes: boolean; geradoEm: string; isAdmin?: boolean; testesOcultos: number;
  status: { ia: { ativa: boolean; escopo: string; horario: { ini: string; fim: string; dias: number[] } }; trilhas: { ativa: boolean; modo: "simulacao" | "real"; realLiberado: boolean }; numero: string; numeroCaiuEm: string | null; grupo: { ok: boolean; telefones: number; at: string } | null };
  kpis: {
    quiz: number; qualificados: number; porTrilha: { trilha: Trilha; nome: string; n: number }[]; alertasEnviados: number; alertasPendentes: number; alertasErro: number;
    falei: number; naoAtendeu: number; ligacoesMarcadas: number; ligacoesPelaIa: number; reunioesMeet?: number; reunioesLigacao?: number; conversasIa: number; respostasIa: number; leadsQueFalaram: number;
    tempoRespostaSeg: number | null; bloqueadas: number; errosIa: number; trilhaAtivos: number; trilhaPausados: number; compras: number;
    custoIaHoje: number; tokensHoje: number; tetoTokensDia: number; custoIaMes: number | null; respostasIaMes: number | null; gastoTemplatesMes: number; enviosTemplatesMes: number; tetoTemplatesMes: number;
  };
  saidas: Record<string, number>;
  funil: { etapa: string; n: number }[];
  resultados: { trilha: Trilha; entraram: number; naTrilha: number; conversando: number; respondeu: number; enviosReais: number; custo: number; saidas: Record<string, number> }[];
  proximas: { id: number; leadId: string; nome: string | null; at: string; porIa: boolean; meet?: boolean; link?: string | null }[];
  checklist: { id: string; titulo: string; ok: boolean | null; detalhe: string }[];
  log: Evento[];
};

const PERIODOS: [number, string][] = [[1, "24 h"], [7, "7 dias"], [30, "30 dias"], [90, "90 dias"]];
const USD = 5.4; // conversão aproximada só para exibir o custo da IA em reais
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const diaSP = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);
const seg = (s: number | null) => (s == null ? "—" : s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);
const NOMES_DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const TIPO: Record<Evento["tipo"], { rotulo: string; icon: typeof Bot; cor: string }> = {
  quiz: { rotulo: "Quiz", icon: UserPlus, cor: "bg-blue-50 text-blue-700 ring-blue-200" },
  alerta: { rotulo: "Alerta", icon: PhoneCall, cor: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  ia: { rotulo: "IA", icon: Bot, cor: "bg-violet-50 text-violet-700 ring-violet-200" },
  lead: { rotulo: "Lead", icon: MessageCircle, cor: "bg-slate-100 text-slate-700 ring-slate-200" },
  ligacao: { rotulo: "Agenda", icon: CalendarClock, cor: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  trilha: { rotulo: "Trilha", icon: Route, cor: "bg-amber-50 text-amber-800 ring-amber-200" },
  saida: { rotulo: "Saída", icon: XCircle, cor: "bg-slate-100 text-slate-600 ring-slate-200" },
  voce: { rotulo: "Você", icon: CheckCircle2, cor: "bg-teal-50 text-teal-700 ring-teal-200" },
  erro: { rotulo: "Erro", icon: AlertTriangle, cor: "bg-red-50 text-red-700 ring-red-200" },
};

/** Visão geral da Operação SDR · IA: tudo o que você precisa para acompanhar e ajustar, num lugar só. */
export function VisaoGeralTab({ irPara }: { irPara: (aba: string) => void }) {
  const [dias, setDias] = useState(7);
  const [testes, setTestes] = useState(false);
  const [verCustos, setVerCustos] = useState(false);
  const q = useQuery<Painel>({
    queryKey: ["sdr-painel", dias, testes],
    queryFn: () => apiRequest(`/api/comercial/sdr/painel?dias=${dias}${testes ? "&testes=1" : ""}`, { noCache: true }) as Promise<Painel>,
    refetchInterval: 60_000, retry: false, refetchOnWindowFocus: true, placeholderData: (prev) => prev,
  });
  const d = q.data;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">{PERIODOS.map(([n, t]) =>
        <button key={n} type="button" onClick={() => setDias(n)} className={cn("rounded-md px-3 py-1.5 text-xs font-bold transition", dias === n ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{t}</button>)}</div>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm">
        <input type="checkbox" className="h-3.5 w-3.5 accent-slate-900" checked={testes} onChange={(e) => setTestes(e.target.checked)} />
        Incluir telefones de teste{d && !testes && d.testesOcultos ? <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">{d.testesOcultos} ocultos</span> : null}
      </label>
      <div className="ml-auto flex items-center gap-2 text-xs text-slate-500">
        {d && <span>Atualizado às {hora(d.geradoEm)} · a cada 1 min</span>}
        <button type="button" onClick={() => q.refetch()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 shadow-sm hover:bg-slate-50" aria-label="Atualizar">
          <RefreshCw className={cn("h-3.5 w-3.5", q.isFetching && "animate-spin")} />Atualizar</button>
      </div>
    </div>

    {q.isLoading && !d ? <div className="flex min-h-[240px] items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin text-blue-600" />Montando a visão geral…</div>
      : q.isError && !d ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{(q.error as Error)?.message || "Não foi possível montar a visão geral."}</div>
      : d && <>
        <Status d={d} irPara={irPara} />
        <AulaDaSemanaToggle ro={!d.isAdmin} compacto />
        <Kpis d={d} abrirCustos={() => { setVerCustos(true); setTimeout(() => document.getElementById("custos-detalhe")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }} />
        {verCustos && <div id="custos-detalhe"><CustosDetalhe fechar={() => setVerCustos(false)} /></div>}
        <div className="grid gap-4 xl:grid-cols-5">
          <div className="xl:col-span-3"><Funil d={d} /></div>
          <div className="xl:col-span-2"><Proximas d={d} /></div>
        </div>
        <div className="grid gap-4 xl:grid-cols-5">
          <div className="xl:col-span-3"><Trilhas d={d} irPara={irPara} /></div>
          <div className="xl:col-span-2"><Checklist d={d} /></div>
        </div>
        <Log eventos={d.log} dias={d.dias} />
      </>}
  </div>;
}

function Card({ title, sub, right, children, className }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-xl border border-slate-200 bg-white shadow-sm", className)}>
    <header className="flex items-start gap-3 border-b border-slate-100 px-5 py-3.5">
      <div className="min-w-0"><h3 className="text-sm font-bold text-slate-900">{title}</h3>{sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}</div>
      {right && <div className="ml-auto shrink-0">{right}</div>}
    </header>
    <div className="p-5">{children}</div>
  </section>;
}

/* ---------- Status do sistema ---------- */
function Status({ d, irPara }: { d: Painel; irPara: (aba: string) => void }) {
  const s = d.status, h = s.ia.horario;
  const itens: { titulo: string; valor: string; detalhe: string; tom: "ok" | "aviso" | "erro" | "neutro"; icon: typeof Bot; aba: string }[] = [
    { titulo: "IA no WhatsApp", icon: Bot, aba: "ia",
      valor: !s.ia.ativa ? "Desligada" : s.ia.escopo === "teste" ? "Só telefones de teste" : "Respondendo todos",
      detalhe: `${h.ini}–${h.fim} · ${h.dias.map((x) => NOMES_DIA[x]).join(", ")}`,
      tom: !s.ia.ativa ? "erro" : s.ia.escopo === "teste" ? "aviso" : "ok" },
    { titulo: "Cadência por trilhas", icon: Route, aba: "trilhas",
      valor: !s.trilhas.ativa ? "Desligada" : s.trilhas.modo === "real" ? "Enviando de verdade" : "Simulação",
      detalhe: s.trilhas.modo === "real" ? "Templates saem pelo DataCrazy" : s.trilhas.realLiberado ? "Envio real liberado" : "Nada é enviado até a estreia",
      tom: !s.trilhas.ativa ? "erro" : s.trilhas.modo === "real" ? "ok" : "aviso" },
    { titulo: "Número do atendimento", icon: Smartphone, aba: "ia",
      valor: s.numero === "conectado" ? "Conectado" : s.numero === "sem_configuracao" ? "Sem configuração" : "Desconectado",
      detalhe: s.numero === "conectado" ? "MM ATENDIMENTO no Evolution" : s.numeroCaiuEm ? `Caiu ${dataHora(s.numeroCaiuEm)} · reconectar na aba IA` : "Reconectar na aba IA",
      tom: s.numero === "conectado" ? "ok" : "erro" },
    { titulo: "Grupo da comunidade", icon: Users, aba: "trilhas",
      valor: !s.grupo ? "Ainda não lido" : s.grupo.ok ? `${s.grupo.telefones} pessoas` : "Sem leitura",
      detalhe: s.grupo?.ok ? "Quem entra sai sozinho da trilha" : "Número dos grupos desconectado",
      tom: !s.grupo ? "neutro" : s.grupo.ok ? "ok" : "aviso" },
  ];
  const TOM = { ok: "bg-emerald-500", aviso: "bg-amber-500", erro: "bg-red-500", neutro: "bg-slate-300" };
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{itens.map((x) =>
    <button key={x.titulo} type="button" onClick={() => irPara(x.aba)} className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-slate-300 hover:shadow">
      <span className="rounded-lg bg-slate-100 p-2 text-slate-600"><x.icon className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{x.titulo}</span>
        <span className="mt-0.5 flex items-center gap-2 text-sm font-bold text-slate-900"><span className={cn("h-2 w-2 shrink-0 rounded-full", TOM[x.tom])} />{x.valor}</span>
        <span className="mt-0.5 block truncate text-xs text-slate-500">{x.detalhe}</span>
      </span>
    </button>)}</div>;
}

/* ---------- KPIs ---------- */
function Kpi({ icon: Icon, rotulo, valor, sub, destaque }: { icon: typeof Bot; rotulo: string; valor: React.ReactNode; sub?: React.ReactNode; destaque?: "azul" | "verde" | "ambar" }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
      <Icon className={cn("h-3.5 w-3.5", destaque === "verde" ? "text-emerald-600" : destaque === "ambar" ? "text-amber-600" : "text-blue-600")} />{rotulo}</div>
    <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{valor}</div>
    {sub && <div className="mt-1 text-xs leading-snug text-slate-500">{sub}</div>}
  </div>;
}
function Barra({ v, max, tom = "bg-blue-600" }: { v: number; max: number; tom?: string }) {
  const p = max > 0 ? Math.min(100, (v / max) * 100) : 0;
  return <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full", p >= 100 ? "bg-red-500" : p >= 80 ? "bg-amber-500" : tom)} style={{ width: `${p}%` }} /></div>;
}
function Kpis({ d, abrirCustos }: { d: Painel; abrirCustos: () => void }) {
  const k = d.kpis, periodo = PERIODOS.find(([n]) => n === d.dias)?.[1] || `${d.dias} dias`;
  const custoIaMes = k.custoIaMes != null ? k.custoIaMes * USD : null;
  return <div className="space-y-3">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Resultados · últimos {periodo}</p>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi icon={UserPlus} rotulo="Leads do quiz" valor={k.quiz}
        sub={<>{k.qualificados} com R$ 30 mil+ ({pct(k.qualificados, k.quiz)}) · {k.porTrilha.map((t) => `${t.nome} ${t.n}`).join(" · ")}</>} />
      <Kpi icon={PhoneCall} rotulo="Alertas no seu WhatsApp" valor={k.alertasEnviados}
        sub={<>{k.alertasPendentes ? <b className="text-amber-700">{k.alertasPendentes} na lista das 08h15</b> : "Nenhum pendente"}{k.alertasErro ? <> · <b className="text-red-700">{k.alertasErro} com erro</b></> : null}</>} />
      <Kpi icon={CalendarClock} rotulo="Reuniões marcadas" valor={k.ligacoesMarcadas} destaque="verde"
        sub={<>{k.reunioesMeet ?? 0} por Google Meet · {k.reunioesLigacao ?? 0} por telefone (lead pediu) · {k.ligacoesPelaIa} pela IA</>} />
      <Kpi icon={CheckCircle2} rotulo="Suas ligações" valor={<>{k.falei}<span className="text-base font-semibold text-slate-400"> / {k.falei + k.naoAtendeu}</span></>} destaque="verde"
        sub={<>falou com o lead · {k.naoAtendeu} não atenderam (pelo código do alerta)</>} />
      <Kpi icon={Bot} rotulo="Conversas da IA" valor={k.conversasIa}
        sub={<>{k.respostasIa} respostas · tempo mediano {seg(k.tempoRespostaSeg)}{k.bloqueadas ? ` · ${k.bloqueadas} ajustadas pelo filtro` : ""}{k.errosIa ? <> · <b className="text-red-700">{k.errosIa} erros</b></> : null}</>} />
      <Kpi icon={Route} rotulo="Na cadência agora" valor={k.trilhaAtivos} destaque="ambar"
        sub={<>{k.trilhaPausados} conversando com a IA (cadência pausada)</>} />
      <Kpi icon={ShoppingBag} rotulo="Compras" valor={k.compras} destaque="verde" sub="comunidade ou curso pelo Hubla, de quem estava nas trilhas" />
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500"><Coins className="h-3.5 w-3.5 text-amber-600" />Custos do mês
          <button type="button" onClick={abrirCustos} className="ml-auto text-[11px] font-bold normal-case tracking-normal text-blue-700 hover:underline">Ver detalhes</button></div>
        <div className="mt-2 flex items-baseline justify-between text-sm"><span className="text-slate-600">Templates</span><b className="tabular-nums text-slate-900">{brl(k.gastoTemplatesMes)} <span className="font-normal text-slate-400">/ {brl(k.tetoTemplatesMes)}</span></b></div>
        <Barra v={k.gastoTemplatesMes} max={k.tetoTemplatesMes} tom="bg-amber-500" />
        <div className="mt-2.5 flex items-baseline justify-between text-sm"><span className="text-slate-600">IA</span><b className="tabular-nums text-slate-900">{custoIaMes != null ? `≈ ${brl(custoIaMes)}` : "—"}</b></div>
        <div className="mt-1 text-xs text-slate-500">Hoje: {k.tokensHoje.toLocaleString("pt-BR")} de {k.tetoTokensDia.toLocaleString("pt-BR")} tokens</div>
        <Barra v={k.tokensHoje} max={k.tetoTokensDia} tom="bg-violet-500" />
      </div>
    </div>
  </div>;
}

/* ---------- Funil ---------- */
function Funil({ d }: { d: Painel }) {
  const topo = d.funil[0]?.n || 0;
  return <Card title="Funil do período" sub="De quem preencheu o quiz no período: quanto andou até a compra.">
    <div className="space-y-3">{d.funil.map((f, i) => {
      const w = topo ? Math.max(2, (f.n / topo) * 100) : 0, ant = i ? d.funil[i - 1].n : null;
      return <div key={f.etapa} className="grid grid-cols-[170px_1fr_90px] items-center gap-3 text-sm">
        <span className="truncate font-medium text-slate-700">{f.etapa}</span>
        <div className="h-7 overflow-hidden rounded-md bg-slate-100"><div className="flex h-full items-center rounded-md bg-gradient-to-r from-blue-600 to-indigo-500 px-2 text-xs font-bold text-white" style={{ width: `${w}%` }}>{f.n || ""}</div></div>
        <span className="text-right text-xs tabular-nums text-slate-500">{i === 0 ? `${f.n} leads` : `${pct(f.n, ant || 0)} da etapa`}</span>
      </div>;
    })}</div>
    {!topo && <p className="mt-3 text-xs text-slate-500">Nenhum lead preencheu o quiz neste período{!d.comTestes ? " (sem contar os telefones de teste)" : ""}.</p>}
  </Card>;
}

/* ---------- Agenda (reuniões e ligações) ---------- */
function Proximas({ d }: { d: Painel }) {
  const abrir = useFicha();
  const hoje = diaSP(new Date().toISOString());
  return <Card title="Agenda" sub="Reuniões por Google Meet e ligações que o lead pediu. Você recebe o aviso no WhatsApp antes." className="h-full">
    {d.proximas.length ? <ul className="-my-1 divide-y divide-slate-100">{d.proximas.slice(0, 8).map((p) =>
      <li key={p.id} className="flex items-center gap-3 py-2.5">
        <span className={cn("w-16 shrink-0 rounded-md px-2 py-1 text-center text-xs font-bold tabular-nums", diaSP(p.at) === hoje ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700")}>{diaSP(p.at) === hoje ? hora(p.at) : new Date(p.at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}</span>
        <button type="button" onClick={() => abrir?.({ id: p.leadId, name: p.nome || "Lead" })} className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-slate-900 hover:text-blue-700">{p.nome || "Lead"}</button>
        <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold", p.meet ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-800")}>{p.meet ? "Meet" : "Ligação"}</span>
        {p.meet && p.link && <a href={p.link} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-bold text-blue-700 hover:underline">Entrar</a>}
        <span className="shrink-0 text-xs text-slate-500">{diaSP(p.at) === hoje ? "hoje" : hora(p.at)}{p.porIa ? " · IA" : ""}</span>
      </li>)}</ul>
      : <div className="flex flex-col items-center justify-center gap-2 py-6 text-center text-sm text-slate-500"><PhoneOff className="h-5 w-5 text-slate-300" />Nada marcado. Quando a IA marcar uma reunião ou o lead pedir ligação, aparece aqui.</div>}
  </Card>;
}

/* ---------- Trilhas ---------- */
function Trilhas({ d, irPara }: { d: Painel; irPara: (aba: string) => void }) {
  const saidas = Object.entries(d.saidas).filter(([, n]) => n);
  return <Card title="Cadência por trilha" sub="Quem entrou no período, onde está e por que saiu."
    right={<button type="button" onClick={() => irPara("trilhas")} className="text-xs font-bold text-blue-700 hover:underline">Ver trilhas</button>}>
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="pb-2 font-semibold">Trilha</th><th className="pb-2 text-right font-semibold">Entraram</th><th className="pb-2 text-right font-semibold">Na cadência</th><th className="pb-2 text-right font-semibold">Conversando</th><th className="pb-2 text-right font-semibold">Responderam</th><th className="pb-2 text-right font-semibold">Custo</th></tr></thead>
      <tbody className="divide-y divide-slate-100">{d.resultados.map((r) => <tr key={r.trilha}>
        <td className="py-2.5 font-semibold capitalize text-slate-900">{r.trilha}</td>
        <td className="py-2.5 text-right tabular-nums">{r.entraram}</td>
        <td className="py-2.5 text-right tabular-nums">{r.naTrilha}</td>
        <td className="py-2.5 text-right tabular-nums">{r.conversando}</td>
        <td className="py-2.5 text-right tabular-nums">{r.respondeu} <span className="text-xs text-slate-400">{pct(r.respondeu, r.entraram)}</span></td>
        <td className="py-2.5 text-right tabular-nums">{brl(r.custo)}</td>
      </tr>)}</tbody>
    </table></div>
    <div className="mt-4 flex flex-wrap gap-1.5">{saidas.length ? saidas.map(([k, n]) => <span key={k} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{k}: <b>{n}</b></span>)
      : <span className="text-xs text-slate-500">Ninguém saiu das trilhas neste período.</span>}</div>
  </Card>;
}

/* ---------- Checklist ---------- */
function Checklist({ d }: { d: Painel }) {
  const feitos = d.checklist.filter((c) => c.ok).length;
  return <Card title="Pronto para rodar?" sub={`${feitos} de ${d.checklist.length} itens prontos para a estreia.`} className="h-full">
    <ul className="space-y-3">{d.checklist.map((c) => <li key={c.id} className="flex gap-2.5">
      {c.ok === true ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : c.ok === false ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />}
      <div className="min-w-0"><p className="text-sm font-semibold text-slate-900">{c.titulo}</p><p className="text-xs leading-snug text-slate-500">{c.detalhe}</p></div>
    </li>)}</ul>
  </Card>;
}

/* ---------- Log ---------- */
function Log({ eventos, dias }: { eventos: Evento[]; dias: number }) {
  const abrir = useFicha();
  const [tipo, setTipo] = useState<Evento["tipo"] | "todos">("todos");
  const [busca, setBusca] = useState("");
  const conta = useMemo(() => eventos.reduce<Record<string, number>>((m, e) => ({ ...m, [e.tipo]: (m[e.tipo] || 0) + 1 }), {}), [eventos]);
  const vis = eventos.filter((e) => (tipo === "todos" || e.tipo === tipo) && (!busca.trim() || `${e.nome} ${e.texto}`.toLowerCase().includes(busca.trim().toLowerCase())));
  let diaAtual = "";
  return <Card title="Log da operação" sub={`Tudo o que aconteceu (até 80 eventos, últimos ${dias === 1 ? "1 dia" : `${dias} dias`}): quiz, alertas, IA, agenda, trilhas e suas respostas.`}
    right={<div className="relative"><Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar lead ou texto" className="w-52 rounded-lg border border-slate-200 py-1.5 pl-7 pr-2 text-xs" /></div>}>
    <div className="mb-4 flex flex-wrap items-center gap-1.5"><Filter className="mr-1 h-3.5 w-3.5 text-slate-400" />
      {(["todos", "quiz", "alerta", "ia", "lead", "ligacao", "trilha", "saida", "voce", "erro"] as const).filter((t) => t === "todos" || conta[t]).map((t) =>
        <button key={t} type="button" onClick={() => setTipo(t)} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset transition", tipo === t ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50")}>
          {t === "todos" ? "Tudo" : TIPO[t].rotulo} <span className="opacity-60">{t === "todos" ? eventos.length : conta[t]}</span></button>)}</div>
    {vis.length ? <ol className="relative space-y-0">{vis.map((e, i) => {
      const t = TIPO[e.tipo], d = diaSP(e.at), novoDia = d !== diaAtual; diaAtual = d;
      return <li key={i}>
        {novoDia && <p className="mb-2 mt-3 text-[11px] font-bold uppercase tracking-wide text-slate-400 first:mt-0">{new Date(e.at).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}</p>}
        <div className="flex gap-3 rounded-lg px-2 py-2 hover:bg-slate-50">
          <span className="w-11 shrink-0 pt-0.5 text-xs tabular-nums text-slate-400">{hora(e.at)}</span>
          <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-bold ring-1 ring-inset", t.cor)}><t.icon className="h-3 w-3" />{t.rotulo}</span>
          <p className="min-w-0 flex-1 text-sm leading-snug text-slate-700">
            {e.nome && (e.leadId ? <button type="button" onClick={() => abrir?.({ id: e.leadId!, name: e.nome })} className="mr-1.5 font-semibold text-slate-900 hover:text-blue-700">{e.nome}</button> : <b className="mr-1.5 text-slate-900">{e.nome}</b>)}
            {e.texto}</p>
        </div>
      </li>;
    })}</ol> : <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500"><Activity className="h-5 w-5 text-slate-300" />Nada registrado com esse filtro.</div>}
  </Card>;
}

