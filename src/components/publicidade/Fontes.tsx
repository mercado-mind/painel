import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, MessageCircle, Target } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Erro, Kpi, Loading, Pill, TOM, quando } from "./shared";
import { ConversaGrupo, type Conversa } from "./Decisoes";

/*
 * Fontes do cliente: o que o agente tem de cada conta antes de decidir.
 * Serve para conferir que ele lê o grupo certo, as tarefas certas e que a ficha reflete o que aconteceu no período.
 */

type Msg = { em: string; autor: string; texto: string; do_gestor?: boolean } | null;
type Ritmo = { gasto_mes: number; dias_passados: number; dias_estimados: number; dias_restantes: number; ritmo_dia_7d: number; projecao_mes: number; meta_investimento: number | null; pct_projecao: number | null } | null;
type Conta = {
  owner_id: string; cliente: string;
  whatsapp: { grupo: boolean; jid: string | null; mensagens_30d: number; do_cliente_30d: number; ultima: Msg; ultima_do_cliente: Msg };
  clickup: { pasta: boolean; listas: number; tarefas_30d: number; analise_semanal: { nome: string; em: string; status: string } | null };
  ficha: { em: string; mensagens: number; tarefas: number; analise_semanal: boolean; incremental: boolean; desde: string | null; resumo: string | null; pedidos: number; nao_mexer: number; perguntas: string[]; conversa?: Conversa | null } | null;
  ritmo: Ritmo; postura: string | null; ultima_analise: string | null;
};

const brl = (v: number | null | undefined) => v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const POSTURA: Record<string, string> = { acima_do_ritmo: "Acima do ritmo", contencao: "Contenção", recuperar: "Recuperar", crescer: "Crescer", dentro_do_plano: "Dentro do plano", sem_meta: "Sem meta" };

export function Fontes() {
  const q = useQuery<{ contas: Conta[] }>({ queryKey: ["publicidade", "fontes"], queryFn: () => apiRequest("/api/agente-mm/fontes", { noCache: true }) as Promise<{ contas: Conta[] }>, retry: false, refetchOnWindowFocus: false });
  const [filtro, setFiltro] = useState<"todas" | "faltando">("todas");
  if (q.isLoading) return <Loading texto="Lendo as fontes de cada conta…" />;
  if (q.error || !q.data) return <Erro error={q.error} />;
  const cs = q.data.contas;
  const semGrupo = cs.filter(c => !c.whatsapp.grupo).length, semMsg = cs.filter(c => c.whatsapp.grupo && !c.whatsapp.mensagens_30d).length;
  const semPasta = cs.filter(c => !c.clickup.pasta).length, estouro = cs.filter(c => (c.ritmo?.pct_projecao ?? 0) > 105).length;
  const falta = (c: Conta) => !c.whatsapp.grupo || !c.whatsapp.mensagens_30d || !c.clickup.pasta || !c.clickup.analise_semanal || !c.ficha;
  const lista = filtro === "faltando" ? cs.filter(falta) : cs;
  return <div className="space-y-5">
    <p className="max-w-3xl text-sm text-slate-600">O que o agente tem de cada conta antes de decidir: o grupo do cliente no WhatsApp (mensagens guardadas a cada leitura), as tarefas do ClickUp, a análise semanal do gestor, a ficha que o estratégico escreveu e o ritmo do mês contra a meta de investimento.</p>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi titulo="Contas" valor={String(cs.length)} sub={`${cs.filter(c => c.ficha).length} com ficha do cliente`} />
      <Kpi titulo="Sem grupo de WhatsApp" valor={String(semGrupo)} tom={semGrupo ? "text-amber-700" : undefined} sub={semMsg ? `${semMsg} com grupo mas sem mensagem guardada em 30 dias` : "todas com mensagens guardadas"} />
      <Kpi titulo="Sem pasta no ClickUp" valor={String(semPasta)} tom={semPasta ? "text-amber-700" : undefined} sub="sem pasta, o agente não lê tarefas nem a análise semanal" />
      <Kpi titulo="Projeção acima da meta" valor={String(estouro)} tom={estouro ? "text-rose-700" : undefined} sub="gasto do mês + ritmo de 7 dias × dias que faltam" />
    </div>
    <div className="flex gap-1.5">
      {(["todas", "faltando"] as const).map(k => <button key={k} type="button" onClick={() => setFiltro(k)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", filtro === k ? "border-blue-700 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>{k === "todas" ? `Todas (${cs.length})` : `Com fonte faltando (${cs.filter(falta).length})`}</button>)}
    </div>
    <div className="space-y-3">{lista.map(c => <CartaoConta key={c.owner_id} c={c} />)}</div>
  </div>;
}

function CartaoConta({ c }: { c: Conta }) {
  const r = c.ritmo, pp = r?.pct_projecao;
  return <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
      <p className="text-sm font-bold text-slate-900">{c.cliente}</p>
      <div className="flex flex-wrap gap-1.5">
        {c.postura && <Pill className={c.postura === "contencao" ? TOM.bad : c.postura === "recuperar" ? TOM.warn : TOM.info}>{POSTURA[c.postura] || c.postura}</Pill>}
        {c.ultima_analise && <Pill className={TOM.mute}>última análise {quando(c.ultima_analise)}</Pill>}
      </div>
    </header>
    <div className="grid gap-4 p-4 lg:grid-cols-3">
      <Bloco icone={<MessageCircle className="h-4 w-4" />} titulo="WhatsApp do cliente" ok={c.whatsapp.grupo && c.whatsapp.mensagens_30d > 0}>
        {!c.whatsapp.grupo ? <p className="text-amber-800">Conta sem grupo ligado: o agente não lê o que o cliente pede.</p> : <>
          <p>{c.whatsapp.mensagens_30d} mensagens em 30 dias · {c.whatsapp.do_cliente_30d} do cliente</p>
          {c.whatsapp.ultima_do_cliente ? <p className="mt-1 text-slate-500">Último do cliente ({quando(c.whatsapp.ultima_do_cliente.em)}, {c.whatsapp.ultima_do_cliente.autor}): “{c.whatsapp.ultima_do_cliente.texto}”</p>
            : <p className="mt-1 text-slate-500">Nenhuma mensagem do cliente em 30 dias.</p>}
          <p className="mt-1 font-mono text-[10px] text-slate-400">grupo …{c.whatsapp.jid}</p>
        </>}
      </Bloco>
      <Bloco icone={<ClipboardList className="h-4 w-4" />} titulo="ClickUp" ok={c.clickup.pasta && !!c.clickup.analise_semanal}>
        {!c.clickup.pasta ? <p className="text-amber-800">Conta sem pasta ligada: sem tarefas e sem análise semanal.</p> : <>
          <p>{c.clickup.tarefas_30d} tarefas mexidas em 30 dias ({c.clickup.listas} listas)</p>
          {c.clickup.analise_semanal ? <p className="mt-1 text-slate-500">{c.clickup.analise_semanal.nome} · {c.clickup.analise_semanal.status}</p> : <p className="mt-1 text-amber-800">Nenhuma “Análise semanal da conta” encontrada.</p>}
        </>}
      </Bloco>
      <Bloco icone={<Target className="h-4 w-4" />} titulo="Meta do mês" ok={pp == null || pp <= 105}>
        {!r ? <p className="text-slate-500">Aparece depois da próxima análise.</p> : r.meta_investimento == null ? <p className="text-slate-500">Sem meta de investimento cadastrada. Gasto do mês até ontem: {brl(r.gasto_mes)}.</p> : <>
          <p><span className={cn("font-bold", (pp ?? 0) > 105 ? "text-rose-700" : (pp ?? 0) < 80 ? "text-amber-700" : "text-emerald-700")}>{pp}% da meta</span> projetado · meta {brl(r.meta_investimento)}</p>
          <p className="mt-1 text-slate-500">Gasto até ontem {brl(r.gasto_mes)} ({r.dias_passados} dias{r.dias_estimados ? `, ${r.dias_estimados} estimados` : ""}) + {brl(r.ritmo_dia_7d)}/dia × {r.dias_restantes} dias = {brl(r.projecao_mes)}</p>
        </>}
      </Bloco>
    </div>
    <div className="border-t border-slate-100 px-4 py-3 text-xs">
      {!c.ficha ? <p className="text-slate-500">Ainda sem ficha do cliente.</p> : <>
        <p className="font-semibold text-slate-700">Ficha do cliente · {quando(c.ficha.em)} · leu {c.ficha.mensagens} mensagens, {c.ficha.tarefas} tarefas{c.ficha.analise_semanal ? " e a análise semanal" : ""}{c.ficha.incremental && c.ficha.desde ? ` (só as novidades desde ${quando(c.ficha.desde)})` : ""}</p>
        {c.ficha.resumo && <p className="mt-1 text-slate-600">{c.ficha.resumo}</p>}
        {c.ficha.conversa && <ConversaGrupo c={c.ficha.conversa} />}
        <p className="mt-1 text-slate-500">{c.ficha.pedidos} pedidos do cliente · {c.ficha.nao_mexer} “não mexer”{c.ficha.perguntas.length ? ` · em aberto: ${c.ficha.perguntas.join(" · ")}` : ""}</p>
      </>}
    </div>
  </section>;
}

function Bloco({ icone, titulo, ok, children }: { icone: React.ReactNode; titulo: string; ok: boolean; children: React.ReactNode }) {
  return <div className="min-w-0 text-xs text-slate-700">
    <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{icone}{titulo}<span className={cn("ml-auto h-2 w-2 rounded-full", ok ? "bg-emerald-500" : "bg-amber-500")} /></p>
    {children}
  </div>;
}
