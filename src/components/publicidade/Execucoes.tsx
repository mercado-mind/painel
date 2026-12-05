import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Bot, CheckCircle2, CircleDashed, Code2, X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Erro, Kpi, Loading, Pill, Secao, TOM, Vazio, int, num, quando } from "./shared";

/*
 * Central de agentes da Publicidade: a cadeia, o estado de cada um (rodando agora, ok, com erro), custo e volume
 * da semana, a linha do tempo dos eventos (como um agente chama o outro) e o log de cada execução.
 * Lê agent_runs e agent_events (barramento do Padrão de Agentes). Atualiza sozinha a cada 15 s.
 */

type Agente = { slug: string; nome: string; tipo: string; papel: string; estado: string; ultima: string | null; resumo: string; semana: { execucoes: number; erros: number; usd: number; rodando: number } | null };
type Evento = { id: string; tipo: string; agent_slug: string | null; status: string; payload: any; created_at: string; processado_em: string | null };
type Exec = { id: string; agent_slug: string; operacao: string; status: string; passou: boolean | null; erros: string[]; modelo: string | null; iniciado_em: string; duracao_ms: number | null; cliente: string | null; dia: string | null; origem: string | null; postura: string | null; aprovadas: number; rejeitadas: number; usd: number | null; tokens: number | null };
type Resp = { agentes: Agente[]; execucoes: Exec[]; eventos: Evento[]; ligado: boolean; chave: boolean; modelo: string };

const ESTADO: Record<string, [string, string]> = { rodando: ["Rodando agora", TOM.info], ok: ["Ok", TOM.ok], com_erro: ["Com erro", TOM.bad], aguardando: ["Aguardando a próxima rodada", TOM.info], desligado: ["Desligado", TOM.mute], sem_execucao: ["Sem execução", TOM.mute] };
const STATUS: Record<string, [string, string]> = { concluido: ["Concluída", TOM.ok], rejeitado: ["Parte barrada", TOM.warn], erro: ["Erro", TOM.bad], em_execucao: ["Rodando", TOM.info] };

const ROTULO_EVENTO: Record<string, string> = {
  "publicidade.decisao.registrada": "Decisor registrou decisões", "publicidade.alerta.diario": "Monitor alertou", "publicidade.d7.medido": "Medidor D+7 mediu",
  "publicidade.padrao.proposto": "Aprendiz propôs padrões", "publicidade.padrao.aprovado": "Você aprovou um padrão", "publicidade.padrao.rejeitado": "Você rejeitou um padrão",
  "publicidade.ficha.atualizada": "Estratégico atualizou a ficha", "publicidade.relatorio.rascunho": "Relatório em rascunho", "publicidade.relatorio.aprovado": "Você aprovou um relatório",
};

export function Execucoes() {
  const [sel, setSel] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const q = useQuery<Resp>({ queryKey: ["publicidade", "execucoes"], queryFn: () => apiRequest("/api/agente-mm/execucoes", { noCache: true }) as Promise<Resp>, retry: false, refetchInterval: 15_000 });
  if (q.isLoading) return <Loading texto="Lendo os agentes…" />;
  if (q.error || !q.data) return <Erro error={q.error} />;
  const { agentes, execucoes } = q.data;
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const deHoje = execucoes.filter(e => String(e.iniciado_em).slice(0, 10) === hoje || e.dia === hoje);
  const rodando = execucoes.filter(e => e.status === "em_execucao");
  const nomeDe = new Map(agentes.map(a => [a.slug, a.nome]));
  const lista = filtro ? execucoes.filter(e => e.agent_slug === filtro) : execucoes;
  const custo7 = agentes.reduce((s, a) => s + (a.semana?.usd || 0), 0);
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi titulo="Rodando agora" valor={String(rodando.length)} tom={rodando.length ? "text-blue-700" : undefined} sub={rodando.length ? rodando.map(e => `${nomeDe.get(e.agent_slug) || e.agent_slug}${e.cliente ? ` · ${e.cliente}` : ""}`).slice(0, 3).join(" | ") : `${deHoje.length} execuções hoje · ${deHoje.filter(e => e.status === "erro").length} com erro`} />
      <Kpi titulo="Decisões aprovadas hoje" valor={String(deHoje.reduce((s, e) => s + e.aprovadas, 0))} sub={`${deHoje.reduce((s, e) => s + e.rejeitadas, 0)} barradas pelo validador`} ajuda="O validador confere cada decisão em código: número citado tem que existir, pausar e desligar visibilidade seguem as regras, ROAS dentro da faixa e nada é executado." />
      <Kpi titulo="Custo da IA hoje" valor={`US$ ${num(deHoje.reduce((s, e) => s + (e.usd || 0), 0), 2)}`} sub={`US$ ${num(custo7, 2)} nos últimos 7 dias · ${q.data.modelo}`} />
      <Kpi titulo="Rodada diária do agente" valor={q.data.ligado ? "Ligada" : "Desligada"} tom={q.data.ligado ? "text-emerald-700" : "text-slate-500"} sub={q.data.chave ? "chave da IA configurada" : "falta a chave da IA no servidor"} />
    </div>

    <Secao titulo="A cadeia de agentes da Publicidade" sub="Quem faz o quê, em ordem. Código mede, agente julga, código confere, você aprova." ajuda="Cada caixa é um componente cadastrado no Padrão de Agentes (Google Doc ECOSSISTEMA IA e repositório ecossistema-de-ia---mercado-mind). Os agentes de IA (estratégico, decisor, relatório, Aprendiz) usam a chave da Publicidade; o resto é código, para medir e conferir o que a IA produz.">
      <ol className="grid gap-2 md:grid-cols-3 xl:grid-cols-5">{agentes.map((a, i) => {
        const est = ESTADO[a.estado] || [a.estado, TOM.mute];
        return <li key={a.slug} className="relative rounded-lg border border-slate-200 bg-white p-3">
          <div className="flex items-center gap-2">{a.tipo.startsWith("agente") ? <Bot className="h-4 w-4 text-blue-700" /> : <Code2 className="h-4 w-4 text-slate-500" />}<span className="text-xs font-bold text-slate-900">{i + 1}. {a.nome}</span></div>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-400">{a.tipo}</p>
          <p className="mt-1 text-xs leading-snug text-slate-600">{a.papel}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1"><Pill className={est[1]}>{a.estado === "ok" ? <CheckCircle2 className="h-3 w-3" /> : a.estado === "com_erro" ? <AlertTriangle className="h-3 w-3" /> : <CircleDashed className="h-3 w-3" />}{est[0]}</Pill></div>
          <p className="mt-1 text-[11px] text-slate-500">{a.ultima ? `última: ${quando(a.ultima)}` : ""}{a.resumo ? ` · ${a.resumo}` : ""}</p>
          {a.semana && <p className="mt-0.5 text-[11px] text-slate-400">7 dias: {a.semana.execucoes} execuções{a.semana.erros ? ` · ${a.semana.erros} com erro` : ""}{a.semana.usd ? ` · US$ ${num(a.semana.usd, 2)}` : ""}</p>}
          {i < agentes.length - 1 && <ArrowRight className="absolute -right-2.5 top-4 hidden h-4 w-4 text-slate-300 xl:block" />}
        </li>;
      })}</ol>
    </Secao>

    <Secao titulo="Linha do tempo" sub="Como um agente chama o outro: cada agente publica um evento quando termina e quem assina reage (ex.: decisão semanal registrada → relatório da conta).">
      {!q.data.eventos?.length ? <p className="text-sm text-slate-500">Nenhum evento ainda.</p> :
        <ol className="max-h-80 space-y-1 overflow-y-auto text-sm">{q.data.eventos.map(ev => <li key={ev.id} className="flex flex-wrap items-center gap-x-2 border-b border-slate-50 py-1">
          <span className="w-28 shrink-0 text-xs text-slate-500">{quando(ev.created_at)}</span>
          <span className="font-semibold text-slate-800">{ROTULO_EVENTO[ev.tipo] || ev.tipo}</span>
          {ev.payload?.cliente || ev.payload?.owner_id ? <span className="text-xs text-slate-500">{ev.payload?.cliente || ""}</span> : null}
          {ev.payload?.decisoes != null && <span className="text-xs text-slate-500">{ev.payload.decisoes} decisões{ev.payload.frente === "acompanhamento_diario" ? " (alerta)" : ev.payload.frente === "reestruturacao" ? " (reestruturação)" : ""}</span>}
          {ev.payload?.graves != null && <span className="text-xs text-slate-500">{ev.payload.graves} alertas graves</span>}
          {ev.payload?._despacho?.status_relatorio && <span className="text-xs text-blue-700">→ relatório: {ev.payload._despacho.status_relatorio}</span>}
          <Pill className={ev.status === "processado" ? TOM.ok : ev.status === "erro" ? TOM.bad : TOM.warn}>{ev.status}</Pill>
        </li>)}</ol>}
    </Secao>

    <Secao titulo="Execuções" sub="Cada execução de cada agente: quando, quanto tempo, quanto custou, o que passou no validador. Clique para abrir o log.">
      <div className="mb-2"><select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm" aria-label="Filtrar por agente">
        <option value="">Todos os agentes</option>{agentes.map(a => <option key={a.slug} value={a.slug}>{a.nome}</option>)}
      </select></div>
      {!lista.length ? <Vazio titulo="Nenhuma execução ainda." icone={<Bot className="h-5 w-5" />}>Rode o agente numa conta pela aba Decisões ou ligue a rodada diária.</Vazio> :
        <div className="-mx-4 overflow-x-auto"><table className="w-full min-w-[820px] text-sm">
          <thead><tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-2">Quando</th><th className="px-3 py-2">Agente</th><th className="px-3 py-2">Conta</th><th className="px-3 py-2">Estado</th><th className="px-3 py-2">Postura</th><th className="px-3 py-2 text-right">Aprovadas</th><th className="px-3 py-2 text-right">Barradas</th><th className="px-3 py-2 text-right">Duração</th><th className="px-3 py-2 text-right">Tokens</th><th className="px-3 py-2 text-right">Custo</th><th className="px-3 py-2">Origem</th>
          </tr></thead>
          <tbody>{lista.slice(0, 150).map(e => { const s = STATUS[e.status] || [e.status, TOM.mute]; return <tr key={e.id} onClick={() => setSel(e.id)} className="cursor-pointer border-b border-slate-50 hover:bg-slate-50">
            <td className="whitespace-nowrap px-4 py-2 text-slate-700">{quando(e.iniciado_em)}</td>
            <td className="px-3 py-2 text-xs text-slate-600">{nomeDe.get(e.agent_slug) || e.agent_slug}{e.operacao && !["invoke", "otimizacao_semanal"].includes(e.operacao) ? ` · ${e.operacao.replace(/_/g, " ")}` : ""}</td>
            <td className="px-3 py-2 font-semibold text-slate-900">{e.cliente || "—"}</td>
            <td className="px-3 py-2"><Pill className={s[1]}>{s[0]}</Pill></td>
            <td className="px-3 py-2 text-xs text-slate-600">{e.postura || "—"}</td>
            <td className="px-3 py-2 text-right tabular-nums">{e.aprovadas}</td>
            <td className={cn("px-3 py-2 text-right tabular-nums", e.rejeitadas ? "text-amber-700" : "text-slate-400")}>{e.rejeitadas}</td>
            <td className="px-3 py-2 text-right tabular-nums text-slate-600">{e.duracao_ms != null ? `${num(e.duracao_ms / 1000, 0)} s` : "—"}</td>
            <td className="px-3 py-2 text-right tabular-nums text-slate-600">{int(e.tokens)}</td>
            <td className="px-3 py-2 text-right tabular-nums text-slate-600">{e.usd != null ? `US$ ${num(e.usd, 2)}` : "—"}</td>
            <td className="px-3 py-2 text-xs text-slate-500">{e.origem || "—"}</td>
          </tr>; })}</tbody>
        </table></div>}
    </Secao>
    {sel && <LogExecucao id={sel} fechar={() => setSel(null)} />}
  </div>;
}

function LogExecucao({ id, fechar }: { id: string; fechar: () => void }) {
  const q = useQuery<any>({ queryKey: ["publicidade", "execucao", id], queryFn: () => apiRequest(`/api/agente-mm/execucoes/${id}`, { noCache: true }) });
  const r = q.data;
  return <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" onClick={fechar}>
    <aside className="h-full w-full max-w-3xl overflow-y-auto bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-3"><div><h3 className="text-base font-bold text-slate-900">Log da execução</h3><p className="text-xs text-slate-500">{id}</p></div>
        <button type="button" onClick={fechar} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Fechar"><X className="h-5 w-5" /></button></div>
      {q.isLoading ? <Loading /> : !r ? <Erro error={q.error} /> : <div className="mt-4 space-y-4 text-sm">
        <p className="text-slate-700"><b>{r.entrada?.cliente}</b> · {quando(r.iniciado_em)} · {r.modelo} · {r.status} · {r.duracao_ms != null ? `${num(r.duracao_ms / 1000, 0)} s` : ""} · {r.usage?.usd != null ? `US$ ${num(r.usage.usd, 3)}` : ""}</p>
        {r.erros?.length > 0 && <div className="rounded border border-rose-200 bg-rose-50 p-3 text-rose-800">{r.erros.join(" · ")}</div>}
        <Bloco titulo={`Barradas pelo validador (${r.validacao?.rejeitadas?.length || 0})`}>
          {(r.validacao?.rejeitadas || []).length ? <ul className="space-y-1">{r.validacao.rejeitadas.map((x: any, i: number) => <li key={i}><b>{x.decisao?.alvo_id}</b> ({x.decisao?.acao}): {x.motivos.join("; ")}</li>)}</ul> : <p className="text-slate-500">Nenhuma.</p>}
        </Bloco>
        {r.saida?.ficha && <Bloco titulo="Ficha do cliente"><pre className="whitespace-pre-wrap text-xs">{JSON.stringify(r.saida.ficha, null, 1)}</pre></Bloco>}
        {r.saida?.mensagem && <Bloco titulo="Relatório"><p className="whitespace-pre-line">{r.saida.mensagem}</p></Bloco>}
        {r.saida?.por_conta && <Bloco titulo={`Alertas do monitor (${r.saida.alertas || 0})`}><pre className="max-h-80 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(r.saida.por_conta, null, 1)}</pre></Bloco>}
        <Bloco titulo={`Decisões aprovadas (${r.saida?.decisoes?.length || 0})`}><pre className="max-h-80 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(r.saida?.decisoes || [], null, 1)}</pre></Bloco>
        <Bloco titulo="Contexto estratégico"><pre className="whitespace-pre-wrap text-xs">{JSON.stringify(r.entrada?.estrategia || null, null, 1)}</pre></Bloco>
        <Bloco titulo="Anotação do gestor (ClickUp)"><p className="whitespace-pre-line">{r.entrada?.nota_gestor?.texto || "Em branco ou não encontrada."}</p></Bloco>
        <Bloco titulo={`Fatos enviados ao agente (${Object.keys(r.entrada?.fatos?.alvos || {}).length} alvos)`}><pre className="max-h-96 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(r.entrada?.fatos || null, null, 1)}</pre></Bloco>
      </div>}
    </aside>
  </div>;
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <details className="rounded-lg border border-slate-200 p-3" open><summary className="cursor-pointer text-xs font-bold uppercase tracking-wide text-slate-500">{titulo}</summary><div className="mt-2">{children}</div></details>;
}
