import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, ChevronDown, Clock, Play, User, X } from "lucide-react";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Erro, Kpi, Loading, Pill, Secao, TOM, Vazio, brl, dia as diaCurto, num, quando } from "./shared";

/*
 * Decisões: o que o agente decidiu (simulação, nada executado) e o que o gestor fez, por conta, nos quatro lados.
 * Lado do gestor: mudanças da foto diária do dia seguinte + a anotação dele na análise semanal do ClickUp.
 * Em cada linha o dono marca o veredito (agente certo, gestor certo, nenhum).
 */

type Lado = "os_dois" | "diferente" | "so_agente" | "so_gestor" | "aguardando";
type Veredito = "pendente" | "agente_certo" | "gestor_certo" | "nenhum";
type Ev = { janela: string; metrica: string; valor: number };
type Linha = {
  lado: Lado; alvo_id: string; alvo: string; alvo_tipo: string | null; gestor: string; veredito: Veredito; veredito_por: string | null;
  decisao: null | { id: string; acao: string; rotulo: string; regra: string; confianca: string; evidencia: Ev[]; tendencia: string; motivo: string; alternativa: string; muda_se: string; extra: { roas: number | null; etapa: string | null; orcamento: number | null } };
};
type Estrategia = { postura: string; gasto30: number; metaInvestimento: number | null; pctMeta: number | null; roas30: number | null; roas7: number | null; restricoes: string[]; prioridades: string[] };
type Conta = {
  owner_id: string; cliente: string; run_id: string; foto_seguinte: string | null; linhas: Linha[]; estrategia: Estrategia | null;
  nota_gestor: { texto: string | null; tarefa: string | null; concluida: string | null; fonte?: string } | null;
  run: { status: string; modelo: string | null; usd: number | null; duracao_ms: number | null; iniciado_em: string; origem: string | null; rejeitadas: number } | null;
};
type Resp = { dia: string | null; dias: string[]; ligado: boolean; chave: boolean; modelo: string; contas: Conta[]; placar: null | Record<Lado | "decisoes" | "contas", number> };

const LADOS: Record<Lado, [string, string, string]> = {
  os_dois: ["Os dois fizeram", TOM.ok, "Agente e gestor tomaram a mesma decisão (ou os dois mantiveram)."],
  diferente: ["Decisões diferentes", TOM.warn, "Os dois mexeram no mesmo alvo, de jeitos diferentes."],
  so_agente: ["Só o agente", TOM.info, "O agente faria e o gestor não fez."],
  so_gestor: ["Só o gestor", "border-violet-200 bg-violet-50 text-violet-700", "O gestor fez e o agente não propôs."],
  aguardando: ["Aguardando o gestor", TOM.mute, "A foto do dia seguinte ainda não existe: o lado do gestor aparece depois da coleta das 10h40."],
};
const ORDEM: Lado[] = ["diferente", "so_agente", "so_gestor", "os_dois", "aguardando"];
const POSTURA: Record<string, [string, string]> = {
  crescer: ["Crescer", TOM.ok], dentro_do_plano: ["Dentro do plano", TOM.info], contencao: ["Contenção", TOM.bad], recuperar: ["Recuperar", TOM.warn], sem_meta: ["Sem meta do mês", TOM.mute],
};
const VER: [Veredito, string, string][] = [["agente_certo", "Agente certo", "text-emerald-700"], ["gestor_certo", "Gestor certo", "text-violet-700"], ["nenhum", "Nenhum", "text-rose-700"]];
const METRICA: Record<string, string> = { custo: "investimento", cliques: "cliques", unidades: "vendas", receita: "receita", roas: "ROAS", acos: "ACOS", cpc: "CPC", conversao: "conversão", ticket_medio: "ticket médio" };
const JAN: Record<string, string> = { "30d": "30 dias", "15d": "15 dias", "7d": "7 dias", d1: "ontem" };
const fmtEv = (e: Ev) => {
  const v = e.metrica === "custo" || e.metrica === "receita" || e.metrica === "cpc" || e.metrica === "ticket_medio" ? brl(e.valor) : e.metrica === "acos" || e.metrica === "conversao" ? `${num(e.valor, 1)}%` : e.metrica === "roas" ? `${num(e.valor, 2)}x` : num(e.valor, 0);
  return `${METRICA[e.metrica] || e.metrica} ${JAN[e.janela] || e.janela}: ${v}`;
};

export function Decisoes() {
  const [dia, setDia] = useState<string>("");
  const [aberta, setAberta] = useState<string | null>(null);
  const q = useQuery<Resp>({ queryKey: ["publicidade", "decisoes", dia], queryFn: () => apiRequest(`/api/agente-mm/decisoes${dia ? `?dia=${dia}` : ""}`, { noCache: true }) as Promise<Resp>, retry: false, refetchOnWindowFocus: false });
  if (q.isLoading) return <Loading texto="Lendo as decisões…" />;
  if (q.error || !q.data) return <Erro error={q.error} />;
  const d = q.data, p = d.placar;
  const avaliadas = d.contas.reduce((s, c) => s + c.linhas.filter(l => l.veredito !== "pendente").length, 0);
  const acertos = d.contas.reduce((s, c) => s + c.linhas.filter(l => l.veredito === "agente_certo").length, 0);

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-slate-700">Dia das decisões</span>
        <select value={d.dia || ""} onChange={(e) => setDia(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm">
          {d.dias.map((x) => <option key={x} value={x}>{x.split("-").reverse().join("/")}</option>)}
        </select>
        <Pill className={TOM.info}>Simulação: nada é executado</Pill>
        <Pill className={d.ligado ? TOM.ok : TOM.mute} title="Liga no servidor com ADS_AGENT_DECISOR_ENABLED=true; roda depois da coleta das 10h40.">{d.ligado ? "Agente diário: ligado" : "Agente diário: desligado"}</Pill>
        {!d.chave && <Pill className={TOM.bad}>Falta a chave da IA no servidor</Pill>}
      </div>
      <RodarAgora />
    </div>

    {!d.contas.length ? <Vazio titulo="Ainda não há decisões do agente." icone={<Bot className="h-5 w-5" />}>Rode o agente numa conta pelo botão acima ou ligue a rodada diária. As decisões aparecem aqui ao lado do que o gestor fez.</Vazio> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi titulo="Decisões" valor={String(p?.decisoes ?? 0)} sub={`${p?.contas ?? 0} contas · ${diaCurto(d.dia || "")}`} />
        <Kpi titulo="Os dois fizeram" valor={String(p?.os_dois ?? 0)} tom="text-emerald-700" />
        <Kpi titulo="Diferentes" valor={String(p?.diferente ?? 0)} tom="text-amber-700" />
        <Kpi titulo="Só o agente / só o gestor" valor={`${p?.so_agente ?? 0} / ${p?.so_gestor ?? 0}`} sub={p?.aguardando ? `${p.aguardando} aguardando a foto de amanhã` : undefined} />
        <Kpi titulo="Seus vereditos" valor={`${avaliadas}`} sub={avaliadas ? `agente certo em ${num((acertos / avaliadas) * 100, 0)}%` : "marque em cada linha"} ajuda="É o placar do treino: quando o agente acertar com frequência, ele pode passar para a fase de execução, módulo a módulo." />
      </div>

      <div className="space-y-3">{d.contas.map((c) => <ContaCard key={c.owner_id} c={c} dia={d.dia!} aberta={aberta === c.owner_id} toggle={() => setAberta(aberta === c.owner_id ? null : c.owner_id)} />)}</div>
    </>}
  </div>;
}

function RodarAgora() {
  const [conta, setConta] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const contas = useQuery<{ contas: { owner_id: string; cliente: string }[] }>({ queryKey: ["publicidade", "coleta"], queryFn: () => apiRequest("/api/agente-mm/coleta", { noCache: true }) as any, staleTime: 60_000 });
  const qc = useQueryClient();
  const rodar = useMutation({
    mutationFn: () => apiPost("/api/agente-mm/decisoes/rodar", { owner_id: conta }),
    onSuccess: (r: any) => { setMsg(r?.mensagem || "Rodando."); setTimeout(() => { qc.invalidateQueries({ queryKey: ["publicidade"] }); }, 90_000); },
    onError: (e: any) => setMsg(e?.message || "Não foi possível rodar."),
  });
  return <div className="flex flex-wrap items-center gap-2">
    <select value={conta} onChange={(e) => setConta(e.target.value)} className="h-9 min-w-[200px] rounded-md border border-slate-300 bg-white px-2 text-sm" aria-label="Conta para rodar o agente">
      <option value="">Escolha uma conta…</option>
      {(contas.data?.contas || []).map((c) => <option key={c.owner_id} value={c.owner_id}>{c.cliente}</option>)}
    </select>
    <button type="button" disabled={!conta || rodar.isPending} onClick={() => { setMsg(null); rodar.mutate(); }}
      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-sm font-semibold text-white disabled:opacity-50"><Play className="h-4 w-4" />Rodar agente agora</button>
    {msg && <span className="text-xs text-slate-600">{msg}</span>}
  </div>;
}

function ContaCard({ c, dia, aberta, toggle }: { c: Conta; dia: string; aberta: boolean; toggle: () => void }) {
  const cont = useMemo(() => { const x: Record<string, number> = {}; for (const l of c.linhas) x[l.lado] = (x[l.lado] || 0) + 1; return x; }, [c.linhas]);
  const e = c.estrategia, post = e ? POSTURA[e.postura] || [e.postura, TOM.mute] : null;
  const linhas = [...c.linhas].sort((a, b) => ORDEM.indexOf(a.lado) - ORDEM.indexOf(b.lado));
  return <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
    <button type="button" onClick={toggle} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">{c.cliente}{post && <Pill className={post[1]}>{post[0]}</Pill>}</p>
        <p className="mt-0.5 text-xs text-slate-500">{c.linhas.filter(l => l.decisao).length} decisões · {c.run ? `rodou ${quando(c.run.iniciado_em)}${c.run.usd != null ? ` · US$ ${num(c.run.usd, 2)}` : ""}${c.run.rejeitadas ? ` · ${c.run.rejeitadas} barradas pelo validador` : ""}` : "importada da simulação"}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{(Object.keys(LADOS) as Lado[]).filter(l => cont[l]).map(l => <Pill key={l} className={LADOS[l][1]}>{LADOS[l][0]} {cont[l]}</Pill>)}<ChevronDown className={cn("h-4 w-4 text-slate-400 transition", aberta && "rotate-180")} /></div>
    </button>
    {aberta && <div className="space-y-4 border-t border-slate-100 p-4">
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Estratégico (o porquê do cliente)</p>
          {e ? <>
            <p className="mt-1 text-slate-800">Gasto de 30 dias {brl(e.gasto30)}{e.metaInvestimento ? ` contra meta de ${brl(e.metaInvestimento)} no mês (${num(e.pctMeta, 0)}%)` : " · sem meta do mês cadastrada"} · ROAS {num(e.roas30, 2)}x em 30d e {num(e.roas7, 2)}x em 7d.</p>
            {e.metaInvestimento && <div className="mt-2 h-2 rounded bg-slate-200"><div className={cn("h-2 rounded", (e.pctMeta || 0) > 100 ? "bg-rose-500" : "bg-emerald-600")} style={{ width: `${Math.min(e.pctMeta || 0, 150) / 1.5}%` }} /></div>}
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-600">{[...e.restricoes, ...e.prioridades].map((x) => <li key={x}>{x}</li>)}</ul>
          </> : <p className="mt-1 text-xs text-slate-500">Sem contexto estratégico nesta rodada.</p>}
        </div>
        <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-3 text-sm">
          <p className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-violet-700"><User className="h-3.5 w-3.5" />O que o gestor registrou{c.nota_gestor?.fonte === "whatsapp" ? " · relatório no grupo do cliente" : c.nota_gestor?.texto ? " · ClickUp" : ""}</p>
          {c.nota_gestor?.texto ? <p className="mt-1 whitespace-pre-line text-slate-800">{c.nota_gestor.texto}</p>
            : <p className="mt-1 text-slate-600">{c.nota_gestor?.fonte === "clickup+whatsapp_vazio" ? "Em branco no ClickUp e nenhum relatório dele no grupo de WhatsApp nos últimos 14 dias." : c.nota_gestor?.tarefa ? "\"O que foi feito\" está em branco na análise semanal (grupo de WhatsApp não lido nesta rodada)." : "Nenhuma análise semanal encontrada para esta conta."}</p>}
          <p className="mt-2 text-xs text-slate-500">{c.foto_seguinte && c.foto_seguinte !== "sem mudanças" ? `Mudanças da foto de ${c.foto_seguinte.split("-").reverse().join("/")}` : c.foto_seguinte === "sem mudanças" ? "A foto seguinte não mostra mudanças do gestor." : "Foto do dia seguinte ainda não existe (coleta às 10h40)."}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className="hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_auto] gap-3 bg-slate-50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 lg:grid">
          <span>Anúncio ou campanha</span><span className="flex items-center gap-1"><Bot className="h-3.5 w-3.5" />Agente e por quê</span><span className="flex items-center gap-1"><User className="h-3.5 w-3.5" />Gestor</span><span>Veredito</span>
        </div>
        <ul className="divide-y divide-slate-100">{linhas.map((l) => <LinhaDecisao key={`${l.alvo_id}-${l.decisao?.id || "g"}`} l={l} c={c} dia={dia} />)}</ul>
      </div>
    </div>}
  </section>;
}

function LinhaDecisao({ l, c, dia }: { l: Linha; c: Conta; dia: string }) {
  const [ver, setVer] = useState<Veredito>(l.veredito);
  const [abre, setAbre] = useState(false);
  const salvar = useMutation({
    mutationFn: (v: Veredito) => apiPut("/api/agente-mm/decisoes/veredito", { owner_id: c.owner_id, dia, alvo_id: l.alvo_id, decisao_id: l.decisao?.id, lado: l.lado === "aguardando" ? "so_agente" : l.lado, acao_agente: l.decisao?.acao, acao_gestor: l.gestor, veredito: v }),
  });
  const marcar = (v: Veredito) => { const n = ver === v ? "pendente" : v; setVer(n); salvar.mutate(n); };
  const d = l.decisao, extra = d ? [d.extra.roas != null ? `ROAS objetivo → ${num(d.extra.roas, 1)}` : "", d.extra.etapa ? `para ${d.extra.etapa}` : "", d.extra.orcamento != null ? `orçamento → ${brl(d.extra.orcamento)}/dia` : ""].filter(Boolean).join(", ") : "";
  return <li className="grid gap-2 px-4 py-3 text-sm lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_auto] lg:gap-3">
    <div className="min-w-0"><Pill className={LADOS[l.lado][1]} title={LADOS[l.lado][2]}>{LADOS[l.lado][0]}</Pill><p className="mt-1 font-semibold text-slate-900">{l.alvo}</p><p className="text-[11px] text-slate-400">{l.alvo_tipo || "alvo"} · {l.alvo_id}</p></div>
    <div className="min-w-0">
      {d ? <>
        <p className="font-semibold text-blue-800">{d.rotulo}{extra && <span className="font-normal text-slate-600"> ({extra})</span>}</p>
        {d.motivo && <p className="text-slate-700">{d.motivo}</p>}
        <p className="mt-1 text-xs text-slate-500">{d.evidencia.map(fmtEv).join(" · ")}</p>
        <button type="button" onClick={() => setAbre(!abre)} className="mt-1 text-xs font-semibold text-blue-700">{abre ? "menos" : "regra, confiança e alternativa"}</button>
        {abre && <div className="mt-1 space-y-0.5 rounded bg-slate-50 p-2 text-xs text-slate-600">
          <p><b>Regra:</b> {d.regra} · <b>Confiança:</b> {d.confianca} · <b>Tendência:</b> {d.tendencia}</p>
          <p><b>Descartou:</b> {d.alternativa}</p><p><b>Muda se:</b> {d.muda_se}</p>
        </div>}
      </> : <p className="text-slate-400">— (o agente não propôs nada aqui)</p>}
    </div>
    <p className={cn("min-w-0 text-slate-800", l.lado === "aguardando" && "flex items-center gap-1 text-slate-400")}>{l.lado === "aguardando" && <Clock className="h-3.5 w-3.5" />}{l.gestor}</p>
    <div className="flex flex-wrap items-start gap-1">{VER.map(([v, t, cor]) => <button key={v} type="button" aria-pressed={ver === v} onClick={() => marcar(v)}
      className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold", ver === v ? "border-slate-900 bg-slate-900 text-white" : `border-slate-200 bg-white ${cor}`)}>
      {v === "nenhum" ? <X className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}{t}</button>)}
      {salvar.isError && <span className="text-[11px] text-rose-600">não salvou</span>}
    </div>
  </li>;
}
