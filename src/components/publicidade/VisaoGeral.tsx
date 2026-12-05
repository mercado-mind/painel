import { useState } from "react";
import { Bot, Camera, CheckCircle2, ChevronDown, CircleDashed, Database, GitCompare, GraduationCap, ListChecks, Scale } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { MudancasDoDia } from "./Mudancas";
import { Delta, Kpi, Pill, STATUS_JANELA, Secao, TOM, Vazio, brl, num, quando, roas, type Coleta, type ContaResumo, JANELAS } from "./shared";

/* Visão geral: se a rotina rodou, quando, quais contas analisou e o estado de cada uma. */

const ETAPAS: { t: string; d: string; estado: "rodando" | "simulacao" | "construir"; icon: React.ElementType }[] = [
  { t: "Coleta e foto", d: "Todo dia às 10h40 (hora em que o Mercado Livre atualiza): janelas 30/15/7 dias e ontem, foto diária e o que mudou.", estado: "rodando", icon: Database },
  { t: "Classificação e monitor", d: "Régua por código (sinais S1 a S12) e monitor diário: estouro, CPC disparado, cliques sem venda.", estado: "rodando", icon: Scale },
  { t: "Estratégico", d: "Uma vez por semana, a ficha do cliente: pedidos no WhatsApp, o que não mexer, produtos foco, metas.", estado: "simulacao", icon: Camera },
  { t: "Decisor e validador", d: "Análise completa 1x por semana por conta (dia da grade do gestor) e, nos outros dias, só o que o monitor alertar. Cada decisão traz o plano de execução.", estado: "simulacao", icon: Bot },
  { t: "Relatório e sua avaliação", d: "Rascunho do relatório para o cliente e o seu concordo/discordo em cada decisão. Nada é enviado nem executado.", estado: "simulacao", icon: GitCompare },
  { t: "Aprendizado", d: "Resultado 7 dias depois e padrões propostos pelo Aprendiz, que só valem com a sua aprovação.", estado: "simulacao", icon: GraduationCap },
];

function proximaRodada() {
  const agora = new Date(), sp = new Date(agora.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const hoje = sp.getHours() * 60 + sp.getMinutes() < 10 * 60 + 40;
  return hoje ? "hoje, 10h40" : "amanhã, 10h40";
}

export function VisaoGeral({ coleta, abrirConta }: { coleta: Coleta; abrirConta: (id: string) => void }) {
  const { resumo, contas, rodadas } = coleta;
  const ultima = rodadas[0];
  const contasComErro = contas.filter((c) => Object.values(c.janelas).some((j) => j?.doDia && j.status === "erro"));
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi titulo="Última rodada" valor={ultima ? quando(ultima.inicio) : resumo.ultimaColeta ? quando(resumo.ultimaColeta) : "—"} sub={`próxima: ${proximaRodada()}`} ajuda="A coleta roda sozinha no servidor (Railway), todo dia às 10h40, depois que o Mercado Ads fecha o dia anterior." />
      <Kpi titulo="Contas analisadas" valor={String(ultima?.contas ?? resumo.contas)} sub={ultima ? `${ultima.completas} janelas completas · ${ultima.erros} com erro` : `${resumo.completasDoDia} janelas completas hoje`} />
      <Kpi titulo="Com problema hoje" valor={String(contasComErro.length)} tom={contasComErro.length ? "text-rose-700" : "text-emerald-700"} sub={contasComErro.length ? "o agente não decide sem o dado do dia" : "nenhuma conta com erro"} />
      <DecisoesKpi />
    </div>

    <Secao titulo="Como o ciclo funciona" sub="O que já roda e o que vem a seguir.">
      <ol className="grid gap-2 md:grid-cols-3 xl:grid-cols-6">{ETAPAS.map((e, i) => <li key={e.t} className={cn("relative rounded-lg border p-3", e.estado === "rodando" ? "border-emerald-200 bg-emerald-50/50" : e.estado === "simulacao" ? "border-blue-200 bg-blue-50/50" : "border-slate-200 bg-slate-50/60")}>
        <div className="flex items-center gap-2"><e.icon className={cn("h-4 w-4", e.estado === "rodando" ? "text-emerald-700" : e.estado === "simulacao" ? "text-blue-700" : "text-slate-400")} /><span className="text-xs font-bold text-slate-900">{i + 1}. {e.t}</span></div>
        <p className="mt-1 text-xs leading-snug text-slate-600">{e.d}</p>
        <p className={cn("mt-2 flex items-center gap-1 text-[11px] font-semibold", e.estado === "rodando" ? "text-emerald-700" : e.estado === "simulacao" ? "text-blue-700" : "text-slate-400")}>{e.estado === "rodando" ? <><CheckCircle2 className="h-3.5 w-3.5" />rodando</> : e.estado === "simulacao" ? <><CheckCircle2 className="h-3.5 w-3.5" />em simulação</> : <><CircleDashed className="h-3.5 w-3.5" />a construir</>}</p>
      </li>)}</ol>
    </Secao>

    <MudancasDoDia abrirConta={abrirConta} />

    <Secao titulo="Contas da última coleta" sub={`Janelas fechadas em ${coleta.ontem.split("-").reverse().join("/")}. Clique numa conta para abrir a análise.`}
      ajuda="Cada bolinha é uma janela (30 dias, 15 dias, 7 dias, ontem). Verde = completa; amarelo = parcial; vermelho = erro do Mercado Livre; cinza = dado de dia anterior.">
      {!contas.length ? <Vazio titulo="Nenhuma coleta neste banco ainda." icone={<Database className="h-5 w-5" />}>Na homologação o banco é o de teste: a coleta real roda em produção.</Vazio> :
        <div className="-mx-4 overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-2">Conta</th><th className="px-3 py-2">Janelas</th><th className="px-3 py-2 text-right">Investimento 7d</th><th className="px-3 py-2 text-right">ROAS 7d</th><th className="px-3 py-2 text-right">ROAS 30d</th><th className="px-3 py-2 text-right">Coletado</th>
          </tr></thead>
          <tbody>{contas.map((c) => <LinhaConta key={c.owner_id} c={c} onClick={() => abrirConta(c.owner_id)} />)}</tbody>
        </table></div>}
    </Secao>

    <Rodadas rodadas={rodadas} contas={contas} />
  </div>;
}

function LinhaConta({ c, onClick }: { c: ContaResumo; onClick: () => void }) {
  const t7 = c.janelas["7d"]?.campanhas, t30 = c.janelas["30d"]?.campanhas;
  return <tr onClick={onClick} className="cursor-pointer border-b border-slate-50 last:border-0 hover:bg-blue-50/40">
    <td className="px-4 py-2.5 font-semibold text-slate-900">{c.cliente}</td>
    <td className="px-3 py-2.5"><div className="flex gap-1">{JANELAS.map(([k, l]) => { const j = c.janelas[k]; const tom = !j ? "bg-slate-200" : !j.doDia ? "bg-slate-300" : j.status === "completo" ? "bg-emerald-500" : j.status === "parcial" ? "bg-amber-400" : "bg-rose-500";
      return <span key={k} title={`${l}: ${!j ? "sem coleta" : !j.doDia ? "dia anterior" : STATUS_JANELA[j.status]?.[0] || j.status}${j?.error ? ` · ${j.error}` : ""}`} className="flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"><span className={cn("h-2 w-2 rounded-full", tom)} />{l.replace(" dias", "d")}</span>; })}</div></td>
    <td className="px-3 py-2.5 text-right tabular-nums">{brl(t7?.cost)}</td>
    <td className="px-3 py-2.5 text-right tabular-nums"><span className="mr-1.5">{roas(t7) != null ? `${num(roas(t7))}x` : "—"}</span><Delta atual={roas(t7)} base={roas(t30)} /></td>
    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{roas(t30) != null ? `${num(roas(t30))}x` : "—"}</td>
    <td className="px-3 py-2.5 text-right text-xs text-slate-500">{quando(c.ultima)}</td>
  </tr>;
}

function Rodadas({ rodadas, contas }: { rodadas: Coleta["rodadas"]; contas: ContaResumo[] }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const nome = new Map(contas.map((c) => [c.owner_id, c.cliente]));
  return <Secao titulo="Histórico de rodadas" sub="Cada vez que a coleta rodou: quando, quanto tempo, quantas contas e o resultado de cada uma."
    ajuda="Fica guardado o resumo das últimas 60 rodadas. Os dados das contas ficam só os da rodada mais recente.">
    {!rodadas.length ? <Vazio titulo="Ainda não há rodada registrada." icone={<ListChecks className="h-5 w-5" />}>O registro das rodadas entra junto com a correção do coletor (aguardando sua aprovação). A partir dela, cada rodada aparece aqui.</Vazio> :
      <ul className="-mx-4 divide-y divide-slate-100">{rodadas.map((r) => { const open = aberta === r.inicio, min = Math.max(1, Math.round((+new Date(r.fim) - +new Date(r.inicio)) / 60000)); return <li key={r.inicio}>
        <button type="button" onClick={() => setAberta(open ? null : r.inicio)} aria-expanded={open} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-slate-50">
          <span className="flex items-center gap-2 font-semibold text-slate-900">{quando(r.inicio)}<span className="text-xs font-normal text-slate-500">{min} min · {r.contas} conta(s)</span></span>
          <span className="flex items-center gap-1.5">
            <Pill className={TOM.ok}>{r.completas} completas</Pill>{r.parciais > 0 && <Pill className={TOM.warn}>{r.parciais} parciais</Pill>}{r.erros > 0 && <Pill className={TOM.bad}>{r.erros} erros</Pill>}{r.interrompida && <Pill className={TOM.bad}>interrompida</Pill>}
            <ChevronDown className={cn("h-4 w-4 text-slate-400 transition", open && "rotate-180")} />
          </span>
        </button>
        {open && <div className="space-y-2 bg-slate-50/60 px-4 py-3">
          {r.motivo && <p className="text-xs font-semibold text-rose-700">{r.motivo}</p>}
          <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">{(r.porConta || []).map((p) => <div key={p.owner_id} className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <span className="truncate font-medium text-slate-800">{p.cliente || nome.get(p.owner_id) || "Conta"}</span><Pill className={STATUS_JANELA[p.status]?.[1] || TOM.mute}>{STATUS_JANELA[p.status]?.[0] || p.status}</Pill></div>)}</div>
        </div>}
      </li>; })}</ul>}
  </Secao>;
}

function DecisoesKpi() {
  const q = useQuery<{ dia: string | null; resumo: { decisoes: number; contas: number; avaliadas: number } | null; pendencias?: { avaliar: number } }>({ queryKey: ["publicidade", "decisoes", ""], queryFn: () => apiRequest("/api/agente-mm/decisoes", { noCache: true }) as any, retry: false, refetchOnWindowFocus: false });
  const p = q.data?.resumo, falta = q.data?.pendencias?.avaliar ?? 0;
  return <Kpi titulo="Decisões do agente" valor={p ? String(p.decisoes) : "—"} sub={p && q.data?.dia ? `${p.contas} contas · ${q.data.dia.split("-").reverse().slice(0, 2).join("/")} · ${falta ? `${falta} para você avaliar` : "todas avaliadas"}` : "nenhuma ainda"} ajuda="Fase 1 (treinamento): o agente decide e registra, mas não executa nada. Avalie cada decisão na aba Decisões." />;
}
