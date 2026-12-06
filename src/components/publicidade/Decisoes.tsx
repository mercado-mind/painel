import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bot, Check, ChevronDown, Copy, Play, ThumbsDown, ThumbsUp } from "lucide-react";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Erro, Kpi, Loading, Pill, TOM, Vazio, brl, int, num, quando } from "./shared";

/*
 * Decisões do agente (simulação: nada é executado). Para cada decisão:
 *   Hoje (onde está) → Sugestão (o que mudar) → Por quê (os fatores cruzados) → os números do Ads e do item na aba Métricas.
 * O dono avalia (concordo/discordo) e escreve o que está errado ou faltou: isso volta para o agente nas próximas rodadas.
 * A comparação com o gestor fica desligada até ele registrar o que faz.
 */

type M = { custo: number; cliques: number; unidades: number; receita: number; roas: number; acos: number; cpc: number; conversao: number };
type Item = { curva: string | null; curva_anterior: string | null; unidades_30d: number; receita_30d: number; unidades_7d: number; receita_7d: number; unidades_30d_anterior: number; receita_30d_anterior: number; participacao_ads_pct: number | null; tendencia_vendas: string };
type Snapshot = { janelas: Partial<Record<"30d" | "15d" | "7d" | "d1", Partial<M>>>; item: Item | null; campanha_atual: { nome: string; etapa: string | null; roas_objetivo: number | null } | null; etapa: string | null; roas_objetivo: number | null; orcamento_diario: number | null; preco: number | null; estoque: number | null };
type Chamada = { metodo: string; caminho: string; corpo: Record<string, unknown>; efeito: string };
type Plano = { tipo: string; chamadas: Chamada[]; desfazer: Chamada[]; nota: string; gate: string[] };
type Decisao = {
  id: string; frente?: string; plano?: Plano | null; alvo_id: string; alvo: string; alvo_tipo: string; acao: string; rotulo: string; situacao: string | null; sugestao: string | null; porque: string[]; motivo: string;
  regra: string; confianca: string; tendencia: string; alternativa: string; muda_se: string; proximo_passo?: string | null; projecao?: string | null; fatores?: { fonte: string; leitura: string; peso: string }[];
  extra: { roas: number | null; etapa: string | null; orcamento: number | null }; snapshot: Snapshot | null; avaliacao: string; comentario: string | null;
  d7: { previsao: "confirmou" | "nao_confirmou" | "inconclusivo"; leitura: string; dia_medido: string; seguiu_sugestao: boolean } | null;
};
type Estrategia = { postura: string; gasto30: number; metaInvestimento: number | null; pctMeta: number | null; roas30: number | null; roas7: number | null; restricoes: string[]; prioridades: string[]; projecaoMes?: number | null; pctProjecao?: number | null; conversaCliente?: string | null };
type Alerta = { tipo: string; rotulo: string; grave: boolean; alvo_id: string; alvo_nome: string; detalhe: string };
export type Conversa = { direcao: string; pontos: { id: string; data: string; quem: "cliente" | "agencia"; assunto: string; detalhe: string; anuncios: string[] }[]; anuncios_citados: { anuncio: string; o_que: string; id: string }[] };
type Ficha = { resumo: string; objetivo: string; pedidos_do_cliente: { id: string; pedido: string; data: string }[]; nao_mexer: string[]; produtos_foco: string[]; fora_do_ads: string[]; riscos: string[]; perguntas_em_aberto: string[]; conversa?: Conversa };
type Rel = { run_id: string; status: string; em: string; mensagem: string | null; destaques: string[]; depende_do_cliente: string[]; estado: string; erros: string[] };
type Leitura = { concentracao: { itens_para_70pct: number; risco: boolean; campeoes: { anuncio: string; participacao_pct: number; campanha: string }[] } | null; campeoes_misturados: { campanha: string; campeoes: string[]; novos_ou_sem_venda: number; exemplos: string[] }[]; campanhas_7d: { campanha: string; etapa: string; orcamento_diario: number | null; gasto_7d: number; teto_7d: number | null; no_teto: boolean; roas_7d: number | null }[]; remanejamento: { de: string; para: string; valor_dia: number; roas_7d_de: number; roas_7d_para: number; faturamento_mes_perdido: number; faturamento_mes_ganho: number }[]; data_sazonal: { nome: string; data: string; dias: number } | null };
type Conta = { owner_id: string; cliente: string; leitura?: Leitura | null; alertas?: Alerta[]; dia_semanal?: string; ficha?: Ficha | null; relatorio?: Rel | null; frente?: string | null; estrategia: Estrategia | null; decisoes: Decisao[]; run: { iniciado_em: string; usd: number | null; rejeitadas: number; origem: string | null } | null };
type Rodada = { execucoes: number; concluidas: number; rodando: number; falhas: { cliente: string; erro: string; em: string; origem: string }[]; usd: number };
type Pend = { avaliar: number; relatorios: number; alertas_graves: number; padroes: number };
type Resp = { dia: string | null; dias: string[]; ligado: boolean; chave: boolean; modelo: string; modo?: string; contas: Conta[]; rodada?: Rodada; pendencias?: Pend; resumo: null | { contas: number; decisoes: number; mudancas: number; avaliadas: number; concordo: number; alertas?: number } };

const POSTURA: Record<string, [string, string, string]> = {
  crescer: ["Crescer", TOM.ok, "Há espaço de verba na meta do mês e o retorno está bom."],
  dentro_do_plano: ["Dentro do plano", TOM.info, "Gasto e retorno dentro da meta do mês."],
  contencao: ["Contenção", TOM.bad, "Gasto acima do combinado e resultado abaixo da meta: remanejar e conter em degraus, sem aumentar verba."],
  acima_do_ritmo: ["Acima do ritmo", TOM.warn, "Gasto acima do combinado com resultado na meta: não corta; mantém, remaneja e alinha com o cliente."],
  recuperar: ["Recuperar", TOM.warn, "Conta piorando: entender a queda antes de mexer em verba."],
  sem_meta: ["Sem meta do mês", TOM.mute, "Sem meta cadastrada: segue a régua padrão."],
};
const COR_ACAO: Record<string, string> = {
  mover_campanha: "bg-blue-700", subir_roas_objetivo: "bg-blue-700", descer_roas_objetivo: "bg-blue-700", ajustar_orcamento: "bg-emerald-700",
  pausar: "bg-rose-700", desligar_visibilidade: "bg-rose-700", abrir_tarefa_conversao: "bg-amber-600", abrir_tarefa_revisao: "bg-amber-600",
  aviso_reposicao: "bg-violet-700", manter: "bg-slate-500", observacao: "bg-slate-500", dados_insuficientes: "bg-slate-400",
};
const GRUPO = (a: string) => ["manter", "observacao", "dados_insuficientes"].includes(a) ? "sem" : ["abrir_tarefa_conversao", "abrir_tarefa_revisao", "aviso_reposicao"].includes(a) ? "tarefa" : "ads";

export function Decisoes() {
  const [dia, setDia] = useState("");
  const [soPendentes, setSoPendentes] = useState(false);
  const q = useQuery<Resp>({ queryKey: ["publicidade", "decisoes", dia], queryFn: () => apiRequest(`/api/agente-mm/decisoes${dia ? `?dia=${dia}` : ""}`, { noCache: true }) as Promise<Resp>, retry: false, refetchOnWindowFocus: false });
  if (q.isLoading) return <Loading texto="Lendo as decisões…" />;
  if (q.error || !q.data) return <Erro error={q.error} />;
  const d = q.data, r = d.resumo;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-slate-700">Dia</span>
        <select value={d.dia || ""} onChange={(e) => setDia(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm">
          {d.dias.map((x) => <option key={x} value={x}>{x.split("-").reverse().join("/")}</option>)}
        </select>
        <Pill className={TOM.info}>Simulação: nada é executado</Pill>
        <Pill className={d.ligado ? TOM.ok : TOM.mute} title="Roda todo dia depois da coleta das 10h40 quando ligado no servidor. Análise completa de cada conta uma vez por semana (dia fixo); nos outros dias, o monitor alerta e o decisor olha só o alvo do alerta.">{d.ligado ? (d.modo === "diario" ? "Análise completa todo dia" : "Semanal por conta + monitor diário") : "Rodada diária desligada"}</Pill>
        {!d.chave && <Pill className={TOM.bad}>Falta a chave da IA neste ambiente</Pill>}
      </div>
      <RodarAgora />
    </div>
    <SeuDia d={d} soPendentes={soPendentes} setSoPendentes={setSoPendentes} />
    {!d.contas.length ? <Vazio titulo="Ainda não há decisões do agente." icone={<Bot className="h-5 w-5" />}>Rode o agente numa conta pelo botão acima ou ligue a rodada diária.</Vazio> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Contas analisadas" valor={String(r?.contas ?? 0)} sub={d.dia ? d.dia.split("-").reverse().join("/") : ""} />
        <Kpi titulo="Mudanças sugeridas" valor={String(r?.mudancas ?? 0)} sub={`de ${r?.decisoes ?? 0} decisões (o resto é tarefa, manter ou observar)`} />
        <Kpi titulo="Você avaliou" valor={String(r?.avaliadas ?? 0)} sub={r?.avaliadas ? `concorda com ${num(((r.concordo || 0) / r.avaliadas) * 100, 0)}%` : "concordo, discordo ou escreva o que está errado"} ajuda="É o placar do treino. O que você escreve volta para o agente na próxima rodada. Quando você concordar com frequência, ele passa para a execução, módulo a módulo." />
        <Kpi titulo="Alertas do monitor" valor={String(r?.alertas ?? 0)} sub="ontem contra os 7 dias: estouro, CPC disparado, cliques sem venda" ajuda={`Modelo do decisor: ${d.modelo}. Cada decisão passa por um validador em código.`} />
      </div>
      <div className="space-y-4">{ordenar(d.contas).filter(c => !soPendentes || pendentesDa(c) > 0 || (c.alertas || []).some(a => a.grave)).map((c, i) => <ContaBloco key={c.owner_id} c={soPendentes ? { ...c, decisoes: c.decisoes.filter(x => x.avaliacao === "pendente" && !x.comentario) } : c} dia={d.dia!} abertaInicial={i === 0} />)}</div>
    </>}
  </div>;
}

function RodarAgora() {
  const [conta, setConta] = useState(""), [msg, setMsg] = useState<string | null>(null), [frente, setFrente] = useState("otimizacao_semanal");
  const contas = useQuery<{ contas: { owner_id: string; cliente: string }[] }>({ queryKey: ["publicidade", "coleta"], queryFn: () => apiRequest("/api/agente-mm/coleta", { noCache: true }) as any, staleTime: 60_000 });
  const qc = useQueryClient();
  const [desde, setDesde] = useState<string | null>(null);
  const nome = contas.data?.contas.find(c => c.owner_id === conta)?.cliente;
  // Depois de rodar, acompanha a execução daquela conta até terminar (a cada 10 s).
  const acomp = useQuery<{ execucoes: { agent_slug: string; status: string; cliente: string | null; iniciado_em: string; aprovadas: number; rejeitadas: number; erros: string[] }[] }>({
    queryKey: ["publicidade", "acompanhar", desde], enabled: !!desde, refetchInterval: 10_000,
    queryFn: () => apiRequest("/api/agente-mm/execucoes", { noCache: true }) as any,
  });
  const minha = desde ? acomp.data?.execucoes.find(e => e.agent_slug === "pub-decisor" && e.cliente === nome && e.iniciado_em >= desde.slice(0, 19)) : null;
  useEffect(() => {
    if (minha && minha.status !== "em_execucao") { setDesde(null); setMsg(minha.status === "erro" ? `${nome}: falhou — ${minha.erros?.[0] || "erro"}` : `${nome}: ${minha.aprovadas} decisões prontas${minha.rejeitadas ? ` (${minha.rejeitadas} barradas pelo validador)` : ""}.`); qc.invalidateQueries({ queryKey: ["publicidade", "decisoes"] }); }
  }, [minha?.status]);
  const rodar = useMutation({
    mutationFn: () => apiPost("/api/agente-mm/decisoes/rodar", { owner_id: conta, frente }),
    onSuccess: (r: any) => { setMsg(r?.mensagem || "Rodando."); setDesde(new Date().toISOString()); },
    onError: (e: any) => setMsg(e?.message || "Não foi possível rodar."),
  });
  return <div className="flex flex-wrap items-center gap-2">
    <select value={conta} onChange={(e) => setConta(e.target.value)} className="h-9 min-w-[200px] rounded-md border border-slate-300 bg-white px-2 text-sm" aria-label="Conta para rodar o agente">
      <option value="">Escolha uma conta…</option>
      {(contas.data?.contas || []).map((c) => <option key={c.owner_id} value={c.owner_id}>{c.cliente}</option>)}
    </select>
    <select value={frente} onChange={(e) => setFrente(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" aria-label="Tipo de análise">
      <option value="otimizacao_semanal">Análise semanal</option>
      <option value="reestruturacao">Proposta de reestruturação</option>
    </select>
    <button type="button" disabled={!conta || rodar.isPending} onClick={() => { setMsg(null); rodar.mutate(); }} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-sm font-semibold text-white disabled:opacity-50"><Play className="h-4 w-4" />Rodar agente agora</button>
    {msg && <span className="text-xs text-slate-600">{desde ? (minha ? "rodando… " : "iniciando… ") : ""}{msg}</span>}
  </div>;
}

const pendentesDa = (c: Conta) => c.decisoes.filter(x => x.avaliacao === "pendente" && !x.comentario).length;
/** Contas com decisão para avaliar e alerta grave primeiro; depois as já avaliadas. */
const ordenar = (cs: Conta[]) => [...cs].sort((a, b) => (pendentesDa(b) > 0 ? 1 : 0) - (pendentesDa(a) > 0 ? 1 : 0) || ((b.alertas || []).some(x => x.grave) ? 1 : 0) - ((a.alertas || []).some(x => x.grave) ? 1 : 0) || a.cliente.localeCompare(b.cliente, "pt-BR"));

/** O dia do dono: como foi a rodada e o que espera por ele. */
function SeuDia({ d, soPendentes, setSoPendentes }: { d: Resp; soPendentes: boolean; setSoPendentes: (v: boolean) => void }) {
  const r = d.rodada, p = d.pendencias;
  if (!r && !p) return null;
  const item = (n: number, t: string, tom: string) => <span className={cn("rounded-md border px-2.5 py-1 text-sm", n ? tom : TOM.mute)}><b>{n}</b> {t}</span>;
  return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-bold text-slate-900">Seu dia · {d.dia?.split("-").reverse().join("/")}</p>
        {r && <p className="mt-0.5 text-xs text-slate-500">{r.rodando ? `Agente rodando agora (${r.rodando}) · ` : ""}{r.concluidas} contas analisadas{r.falhas.length ? ` · ${r.falhas.length} falharam` : ""} · custo da IA US$ {num(r.usd, 2)}</p>}
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={soPendentes} onChange={(e) => setSoPendentes(e.target.checked)} />Mostrar só o que falta avaliar</label>
    </div>
    {p && <div className="mt-3 flex flex-wrap gap-2">
      {item(p.avaliar, "decisões para avaliar", TOM.warn)}
      {item(p.relatorios, "relatórios para aprovar", TOM.info)}
      {item(p.alertas_graves, "alertas graves do monitor", TOM.bad)}
      <a href="?aba=aprendizado">{item(p.padroes, "padrões para aprovar (Aprendizado)", TOM.warn)}</a>
    </div>}
    {!!r?.falhas.length && <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
      <p className="font-semibold">Execuções que falharam</p>
      <ul className="mt-1 space-y-0.5">{r.falhas.slice(0, 6).map((f, i) => <li key={i}>{f.cliente || "conta"} · {quando(f.em)}: {f.erro}</li>)}</ul>
      <p className="mt-1 text-xs">O log completo está na aba Agentes.</p>
    </div>}
  </div>;
}

function ContaBloco({ c, dia, abertaInicial }: { c: Conta; dia: string; abertaInicial: boolean }) {
  const [aberta, setAberta] = useState(abertaInicial);
  const e = c.estrategia, post = e ? POSTURA[e.postura] || [e.postura, TOM.mute, ""] : null;
  const ads = c.decisoes.filter(x => GRUPO(x.acao) === "ads"), tarefas = c.decisoes.filter(x => GRUPO(x.acao) === "tarefa"), sem = c.decisoes.filter(x => GRUPO(x.acao) === "sem");
  return <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
    <button type="button" onClick={() => setAberta(!aberta)} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900">{c.cliente}{post && <Pill className={post[1]} title={post[2]}>{post[0]}</Pill>}</p>
        <p className="mt-0.5 text-xs text-slate-500">{c.decisoes.length ? <b className={pendentesDa(c) ? "text-amber-700" : "text-emerald-700"}>{c.decisoes.length - pendentesDa(c)}/{c.decisoes.length} avaliadas · </b> : null}{ads.length} mudanças no Ads · {tarefas.length} tarefas ou avisos · {sem.length} manter/observar{c.alertas?.length ? ` · ${c.alertas.length} alertas do monitor` : ""}{c.run ? ` · rodou ${quando(c.run.iniciado_em)}` : ""}{c.dia_semanal ? ` · análise completa toda ${c.dia_semanal}` : ""}</p>
      </div>
      <ChevronDown className={cn("h-5 w-5 text-slate-400 transition", aberta && "rotate-180")} />
    </button>
    {aberta && <div className="space-y-5 border-t border-slate-100 p-4">
      {e && <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Leitura da conta (estratégico)</p>
        <div className="mt-2 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <p className="text-slate-800">Gasto em 30 dias <b>{brl(e.gasto30)}</b>{e.metaInvestimento ? <> de uma meta de <b>{brl(e.metaInvestimento)}</b> no mês</> : " (sem meta cadastrada)"}</p>
            {e.metaInvestimento != null && <div className="mt-2 h-2.5 rounded bg-slate-200"><div className={cn("h-2.5 rounded", (e.pctMeta || 0) > 100 ? "bg-rose-500" : "bg-emerald-600")} style={{ width: `${Math.min(e.pctMeta || 0, 150) / 1.5}%` }} /></div>}
            <p className="mt-2 text-slate-700">ROAS da conta: <b>{num(e.roas30, 2)}x</b> em 30 dias → <b>{num(e.roas7, 2)}x</b> em 7 dias</p>
            {e.projecaoMes != null && <p className="mt-1 text-slate-700">Projeção do mês: <b>{brl(e.projecaoMes)}</b>{e.pctProjecao != null ? <> ({num(e.pctProjecao, 0)}% da meta)</> : null}</p>}
          </div>
          <ul className="list-disc space-y-1 pl-4 text-slate-700">{[...e.restricoes, ...e.prioridades].map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        {c.leitura && <LeituraConta l={c.leitura} />}
        {e.conversaCliente && <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"><b>Alinhar com o cliente:</b> {e.conversaCliente}</p>}
        {c.ficha && <FichaCliente f={c.ficha} />}
      </div>}
      {c.frente === "reestruturacao" && <p className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900"><b>Proposta de reestruturação.</b> Plano de reorganização do funil pelos padrões P-R. Nada é executado: depende da autorização do cliente.</p>}
      {!!c.alertas?.length && <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-sm">
        <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Monitor diário · ontem contra os 7 dias</p>
        <ul className="mt-2 space-y-1.5">{c.alertas.map((a, i) => <li key={i} className="flex flex-wrap gap-x-2 text-slate-800"><Pill className={a.grave ? TOM.bad : TOM.warn}>{a.rotulo}</Pill><b>{a.alvo_nome}</b><span className="text-slate-600">{a.detalhe}</span></li>)}</ul>
        {c.alertas.some(a => a.grave) && !c.decisoes.some(x => x.frente === "acompanhamento_diario") && !c.decisoes.length && <p className="mt-2 text-xs text-amber-800">Alerta grave sem decisão ainda: o decisor olha esses alvos na rodada do dia.</p>}
      </div>}
      <Grupo titulo="Mudanças no Ads" sub="O que o agente mudaria nas campanhas, se estivesse executando." itens={ads} c={c} dia={dia} />
      <Grupo titulo="Tarefas e avisos" sub="Problema fora do Ads (oferta, preço, estoque): vira tarefa, não mudança de campanha." itens={tarefas} c={c} dia={dia} />
      <Grupo titulo="Manter ou observar" sub="Olhou, tinha sinal, e decidiu não mexer." itens={sem} c={c} dia={dia} emLote />
      {c.relatorio && <RelatorioCard r={c.relatorio} />}
    </div>}
  </section>;
}

function Grupo({ titulo, sub, itens, c, dia, emLote }: { titulo: string; sub: string; itens: Decisao[]; c: Conta; dia: string; emLote?: boolean }) {
  const qc = useQueryClient();
  const pend = itens.filter(x => x.avaliacao === "pendente" && !x.comentario);
  // "Manter/observar" costuma ser a maioria: concordar com todos de uma vez, e discordar só do que estiver errado.
  const lote = useMutation({
    mutationFn: async () => { for (const d of pend) await apiPut("/api/agente-mm/decisoes/veredito", { owner_id: c.owner_id, dia, alvo_id: d.alvo_id, decisao_id: d.id, acao_agente: d.acao, veredito: "agente_certo", comentario: "" }); },
    onSettled: () => qc.invalidateQueries({ queryKey: ["publicidade", "decisoes"] }),
  });
  if (!itens.length) return null;
  return <div><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold text-slate-900">{titulo} <span className="font-normal text-slate-500">· {sub}</span></p>
      {emLote && pend.length > 1 && <button type="button" disabled={lote.isPending} onClick={() => lote.mutate()} className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"><ThumbsUp className="h-3.5 w-3.5" />{lote.isPending ? "Salvando…" : `Concordo com os ${pend.length} pendentes`}</button>}</div>
    <div className="mt-2 space-y-3">{itens.map((d) => <CartaoDecisao key={`${d.id}-${d.avaliacao}`} d={d} c={c} dia={dia} />)}</div></div>;
}

function CartaoDecisao({ d, c, dia }: { d: Decisao; c: Conta; dia: string }) {
  const [aval, setAval] = useState(d.avaliacao);
  const [coment, setComent] = useState(d.comentario || "");
  const [salvo, setSalvo] = useState(d.comentario || "");
  const [verNum, setVerNum] = useState(false);
  const salvar = useMutation({
    mutationFn: (x: { veredito: string; comentario: string }) => apiPut("/api/agente-mm/decisoes/veredito", { owner_id: c.owner_id, dia, alvo_id: d.alvo_id, decisao_id: d.id, acao_agente: d.acao, ...x }),
    onSuccess: (_r, x) => setSalvo(x.comentario),
  });
  const marcar = (v: string) => { const n = aval === v ? "pendente" : v; setAval(n); salvar.mutate({ veredito: n, comentario: coment }); };
  const s = d.snapshot, it = s?.item;
  const hoje = d.situacao || [s?.campanha_atual ? `Na campanha ${s.campanha_atual.nome}${s.campanha_atual.roas_objetivo != null ? ` (ROAS obj. ${num(s.campanha_atual.roas_objetivo, 1)})` : ""}` : s?.roas_objetivo != null ? `ROAS objetivo ${num(s.roas_objetivo, 1)}${s.orcamento_diario != null ? `, orçamento ${brl(s.orcamento_diario)}/dia` : ""}` : "", it?.curva ? `item curva ${it.curva}${it.curva_anterior && it.curva_anterior !== it.curva ? ` (antes ${it.curva_anterior})` : ""}` : ""].filter(Boolean).join("; ");
  const sugestao = d.sugestao || [d.rotulo, d.extra.etapa ? `para ${d.extra.etapa}` : "", d.extra.roas != null ? `com ROAS obj. ${num(d.extra.roas, 1)}` : "", d.extra.orcamento != null ? `orçamento ${brl(d.extra.orcamento)}/dia` : ""].filter(Boolean).join(" ");
  const porque = d.porque.length ? d.porque : [d.motivo].filter(Boolean);
  return <article className="rounded-lg border border-slate-200">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
      <div className="min-w-0"><p className="font-semibold text-slate-900">{d.alvo}</p><p className="text-[11px] text-slate-400">{d.alvo_tipo === "campanha" ? "Campanha" : "Anúncio"} · {d.alvo_id.replace("CAMP-", "")}</p></div>
      <div className="flex items-center gap-1.5">{d.frente === "acompanhamento_diario" && <Pill className={TOM.warn} title="Decisão do acompanhamento diário: o monitor alertou este alvo. Fora do ciclo semanal, só alerta, tarefa ou contenção em estouro.">alerta do dia</Pill>}<span className={cn("rounded-full px-2.5 py-1 text-xs font-bold text-white", COR_ACAO[d.acao] || "bg-slate-500")}>{d.rotulo}</span></div>
    </header>
    <div className="grid gap-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center">
      <div className="rounded-md bg-slate-50 p-3"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Hoje</p><p className="mt-0.5 text-sm text-slate-800">{hoje || "—"}</p></div>
      <ArrowRight className="mx-auto hidden h-5 w-5 text-slate-400 md:block" />
      <div className="rounded-md bg-blue-50 p-3"><p className="text-[11px] font-bold uppercase tracking-wide text-blue-700">Sugestão</p><p className="mt-0.5 text-sm font-semibold text-slate-900">{sugestao}</p></div>
    </div>
    <div className="px-4 pb-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Por quê</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-800">{porque.map((p) => <li key={p}>{p}</li>)}</ul>
      {!!d.fatores?.length && <Fatores fs={d.fatores} />}
      {d.projecao && <p className="mt-2 rounded-md bg-violet-50 px-2.5 py-1.5 text-xs text-violet-900"><span className="font-semibold">Projeção:</span> {d.projecao}</p>}
      {d.proximo_passo && <p className="mt-2 rounded-md bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900"><span className="font-semibold">Próximo passo:</span> {d.proximo_passo}</p>}
      <p className="mt-2 text-xs text-slate-500">{[d.alternativa ? `Não fez: ${d.alternativa}` : "", d.muda_se ? `Muda se: ${d.muda_se}` : "", `Confiança: ${d.confianca}`, `Regra ${d.regra}`].filter(Boolean).join(" · ")}</p>
      {d.d7 && <div className={cn("mt-2 rounded-md border px-3 py-2 text-sm", d.d7.previsao === "confirmou" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : d.d7.previsao === "nao_confirmou" ? "border-rose-200 bg-rose-50 text-rose-900" : "border-slate-200 bg-slate-50 text-slate-700")}>
        <b>7 dias depois ({d.d7.dia_medido.split("-").reverse().join("/")}): {d.d7.previsao === "confirmou" ? "o agente acertou" : d.d7.previsao === "nao_confirmou" ? "o agente errou" : "sem como medir"}.</b> {d.d7.leitura}
      </div>}
    </div>
    {d.plano && d.plano.tipo !== "nenhum" && <details className="border-t border-slate-100 px-4 py-2 text-xs">
      <summary className="cursor-pointer font-semibold text-slate-600">{d.plano.tipo === "ads" ? `Como seria executado: ${d.plano.chamadas.map(c => c.efeito).join("; ")}` : d.plano.tipo === "tarefa" ? "Na execução: vira tarefa no ClickUp" : `Não dá para executar pela API: ${d.plano.nota}`}</summary>
      {d.plano.chamadas.map((ch, i) => <p key={i} className="mt-0.5 font-mono text-[11px] text-slate-700">{ch.metodo} {ch.caminho} <span className="text-slate-500">{JSON.stringify(ch.corpo)}</span> <span className="font-sans text-slate-600">· {ch.efeito}</span></p>)}
      {d.plano.desfazer.length > 0 && <p className="mt-0.5 text-slate-500">Desfazer: {d.plano.desfazer.map(x => x.efeito).join("; ")}</p>}
      {d.plano.nota && <p className="mt-0.5 text-slate-600">{d.plano.nota}</p>}
      {d.plano.tipo === "ads" && <p className="mt-0.5 text-slate-400">Libera quando: {d.plano.gate.join(" · ")}</p>}
    </details>}
    {s && <div className="border-t border-slate-100 px-4 py-2">
      <button type="button" onClick={() => setVerNum(!verNum)} className="text-xs font-semibold text-blue-700">{verNum ? "esconder números" : "ver os números (Ads por janela e o item na aba Métricas)"}</button>
      {verNum && <Numeros s={s} />}
    </div>}
    <footer className="space-y-2 border-t border-slate-100 bg-slate-50/50 px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-500">Sua avaliação:</span>
        <button type="button" aria-pressed={aval === "agente_certo"} onClick={() => marcar("agente_certo")} className={cn("inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-semibold", aval === "agente_certo" ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-emerald-700")}><ThumbsUp className="h-3.5 w-3.5" />Concordo</button>
        <button type="button" aria-pressed={aval === "nenhum"} onClick={() => marcar("nenhum")} className={cn("inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-semibold", aval === "nenhum" ? "border-rose-700 bg-rose-700 text-white" : "border-slate-200 bg-white text-rose-700")}><ThumbsDown className="h-3.5 w-3.5" />Discordo</button>
        {salvar.isError && <span className="text-rose-600">não salvou</span>}
      </div>
      <textarea value={coment} onChange={(e) => setComent(e.target.value)} rows={2} placeholder="O que está errado ou faltou nesta decisão? Ex.: esse item é sazonal; o cliente pediu para não mexer; faltou olhar o estoque. O agente lê isso nas próximas rodadas."
        className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-800" />
      {coment !== salvo && <button type="button" onClick={() => salvar.mutate({ veredito: aval === "pendente" && coment.trim() ? "nenhum" : aval, comentario: coment })} className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white">Salvar comentário</button>}
      {coment && coment === salvo && <span className="text-emerald-700">comentário salvo · o agente vai ler na próxima rodada</span>}
    </footer>
  </article>;
}

function FichaCliente({ f }: { f: Ficha }) {
  const linha = (t: string, xs: string[]) => xs.length ? <p><b className="text-slate-700">{t}:</b> {xs.join(" · ")}</p> : null;
  return <div className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-700">
    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Ficha do cliente (estratégico)</p>
    {f.resumo && <p className="mt-1 text-slate-800">{f.resumo}</p>}
    <div className="mt-1 space-y-0.5">
      {f.objetivo && <p><b className="text-slate-700">Objetivo:</b> {f.objetivo}</p>}
      {f.pedidos_do_cliente.length > 0 && <p><b className="text-slate-700">Pedidos do cliente:</b> {f.pedidos_do_cliente.map(p => `${p.pedido} (${p.data})`).join(" · ")}</p>}
      {linha("Não mexer", f.nao_mexer)}{linha("Produtos foco", f.produtos_foco)}{linha("Fora do Ads", f.fora_do_ads)}{linha("Riscos", f.riscos)}{linha("Perguntas em aberto", f.perguntas_em_aberto)}
    </div>
    {f.conversa && <ConversaGrupo c={f.conversa} />}
  </div>;
}

const FONTE: Record<string, string> = { ads: "Ads", item: "Item (Métricas)", cliente: "Cliente", painel: "Sinais do painel", meta: "Meta e postura", historico: "Histórico" };
const PESO: Record<string, [string, string]> = { a_favor: ["a favor", "border-emerald-200 bg-emerald-50 text-emerald-800"], contra: ["contra", "border-rose-200 bg-rose-50 text-rose-800"], neutro: ["neutro", "border-slate-200 bg-slate-50 text-slate-600"] };

/** Fatores que a decisão pesou, por fonte: mostra que o agente foi até a última camada. */
function Fatores({ fs }: { fs: { fonte: string; leitura: string; peso: string }[] }) {
  const fontes = [...new Set(fs.map(f => f.fonte))];
  return <div className="mt-3 rounded-md border border-slate-200">
    <p className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Fatores considerados · {fontes.length} fontes</p>
    <table className="w-full text-xs"><tbody>{fs.map((f, i) => { const p = PESO[f.peso] || PESO.neutro; return <tr key={i} className="border-t border-slate-100 first:border-t-0 align-top">
      <td className="w-32 whitespace-nowrap px-3 py-1.5 font-semibold text-slate-600">{FONTE[f.fonte] || f.fonte}</td>
      <td className="px-2 py-1.5 text-slate-800">{f.leitura}</td>
      <td className="w-20 px-3 py-1.5 text-right"><span className={cn("inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold", p[1])}>{p[0]}</span></td>
    </tr>; })}</tbody></table>
  </div>;
}

/** Conversa do grupo organizada: direção, pontos principais (quem, quando, assunto, anúncios) e anúncios citados. */
export function ConversaGrupo({ c }: { c: Conversa }) {
  return <div className="mt-3 rounded-md border border-slate-200 bg-white">
    <p className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Conversa no grupo do cliente</p>
    {c.direcao && <p className="px-3 pt-2 text-sm text-slate-800"><b>Direção:</b> {c.direcao}</p>}
    {!!c.pontos.length && <table className="mt-1 w-full text-xs"><thead><tr className="text-left text-slate-500"><th className="px-3 py-1 font-semibold">Data</th><th className="px-2 py-1 font-semibold">Quem</th><th className="px-2 py-1 font-semibold">Assunto</th><th className="px-2 py-1 font-semibold">O que foi dito</th><th className="px-3 py-1 font-semibold">Anúncios</th></tr></thead>
      <tbody>{c.pontos.map(p => <tr key={p.id} className="border-t border-slate-100 align-top">
        <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-slate-600">{p.data}</td>
        <td className="px-2 py-1.5"><span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", p.quem === "cliente" ? TOM.info : TOM.mute)}>{p.quem === "cliente" ? "cliente" : "agência"}</span></td>
        <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-slate-700">{p.assunto}</td>
        <td className="px-2 py-1.5 text-slate-800">{p.detalhe}</td>
        <td className="px-3 py-1.5 text-slate-600">{p.anuncios.join(" · ") || "—"}</td>
      </tr>)}</tbody></table>}
    {!!c.anuncios_citados.length && <div className="border-t border-slate-100 px-3 py-2 text-xs"><p className="font-semibold text-slate-600">Anúncios citados no grupo</p>
      <ul className="mt-1 space-y-0.5">{c.anuncios_citados.map((a, i) => <li key={i}><b className="text-slate-800">{a.anuncio}</b> <span className="text-slate-600">— {a.o_que}</span> <span className="font-mono text-[10px] text-slate-400">{a.id}</span></li>)}</ul></div>}
  </div>;
}

function RelatorioCard({ r }: { r: Rel }) {
  const [texto, setTexto] = useState(r.mensagem || ""), [estado, setEstado] = useState(r.estado), [copiado, setCopiado] = useState(false);
  const salvar = useMutation({ mutationFn: (e: string) => apiPut(`/api/agente-mm/relatorios/${r.run_id}`, { estado: e, mensagem: texto }), onSuccess: (_x, e) => setEstado(e) });
  if (!r.mensagem) return <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">Relatório da semana: {r.status === "em_execucao" ? "sendo escrito…" : `não saiu (${r.erros.join("; ") || r.status})`}</p>;
  return <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Relatório da semana para o cliente · {estado === "aprovado" ? "aprovado" : "rascunho"}</p>
      <div className="flex gap-2">
        <a href={`/publicidade/relatorio/${r.run_id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">Ver apresentação</a>
        <button type="button" onClick={() => { navigator.clipboard?.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }).catch(() => undefined); }} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"><Copy className="h-3.5 w-3.5" />{copiado ? "copiado" : "copiar"}</button>
        {estado !== "aprovado" ? <button type="button" disabled={salvar.isPending} onClick={() => salvar.mutate("aprovado")} className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"><Check className="h-3.5 w-3.5" />Aprovar texto</button>
          : <button type="button" disabled={salvar.isPending} onClick={() => salvar.mutate("rascunho")} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600">Voltar a rascunho</button>}
      </div>
    </div>
    <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={Math.min(14, texto.split("\n").length + 1)} className="mt-2 w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-800" aria-label="Texto do relatório" />
    {texto !== (r.mensagem || "") && <button type="button" onClick={() => salvar.mutate(estado)} className="mt-1 rounded-md bg-slate-900 px-3 py-1 text-xs font-semibold text-white">Salvar edição</button>}
    <p className="mt-1 text-xs text-slate-500">Fase 1: nada é enviado ao cliente. Aprovado, fica pronto para o envio pelo WhatsApp quando a fase 2 for liberada.{salvar.isError ? " · não salvou" : ""}</p>
  </div>;
}

function Numeros({ s }: { s: Snapshot }) {
  const J: ["30d" | "15d" | "7d" | "d1", string][] = [["30d", "30 dias"], ["15d", "15 dias"], ["7d", "7 dias"], ["d1", "Ontem"]];
  const L: [keyof M, string, (v: number) => string][] = [["custo", "Investimento", (v) => brl(v)], ["cliques", "Cliques", (v) => int(v)], ["unidades", "Vendas (Ads)", (v) => int(v)], ["receita", "Receita (Ads)", (v) => brl(v)], ["roas", "ROAS", (v) => `${num(v, 2)}x`], ["acos", "ACOS", (v) => `${num(v, 1)}%`], ["cpc", "CPC", (v) => brl(v)], ["conversao", "Conversão (Ads)", (v) => `${num(v, 1)}%`]];
  const it = s.item;
  return <div className="mt-2 grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
    <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-xs">
      <thead><tr className="text-left text-slate-500"><th className="py-1 pr-2 font-semibold">Ads</th>{J.map(([k, t]) => <th key={k} className="px-2 py-1 text-right font-semibold">{t}</th>)}</tr></thead>
      <tbody>{L.map(([k, t, f]) => <tr key={k} className="border-t border-slate-100"><td className="py-1 pr-2 text-slate-600">{t}</td>{J.map(([j]) => { const v = s.janelas[j]?.[k]; return <td key={j} className="px-2 py-1 text-right tabular-nums text-slate-800">{v == null ? "—" : f(v)}</td>; })}</tr>)}</tbody>
    </table></div>
    <div className="rounded-md border border-slate-200 p-2 text-xs">
      <p className="font-semibold text-slate-700">Item na aba Métricas (todas as vendas)</p>
      {it ? <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-700">
        <dt>Curva ABC</dt><dd className="text-right font-semibold">{it.curva || "—"}{it.curva_anterior && it.curva_anterior !== it.curva ? ` (antes ${it.curva_anterior})` : ""}</dd>
        <dt>Vendas 30 dias</dt><dd className="text-right">{int(it.unidades_30d)} · {brl(it.receita_30d)}</dd>
        <dt>Vendas 7 dias</dt><dd className="text-right">{int(it.unidades_7d)} · {brl(it.receita_7d)}</dd>
        <dt>30 dias anteriores</dt><dd className="text-right">{int(it.unidades_30d_anterior)} · {brl(it.receita_30d_anterior)}</dd>
        <dt>Vem do Ads</dt><dd className="text-right">{it.participacao_ads_pct != null ? `${num(it.participacao_ads_pct, 0)}%` : "—"}</dd>
        <dt>Tendência</dt><dd className="text-right">{it.tendencia_vendas}</dd>
        {s.preco != null && <><dt>Preço</dt><dd className="text-right">{brl(s.preco)}</dd></>}
        {s.estoque != null && <><dt>Estoque</dt><dd className="text-right">{int(s.estoque)}</dd></>}
      </dl> : <p className="mt-1 text-slate-500">{s.roas_objetivo != null ? `Campanha · ROAS objetivo ${num(s.roas_objetivo, 1)}${s.orcamento_diario != null ? ` · orçamento ${brl(s.orcamento_diario)}/dia` : ""}` : "Item não encontrado nas vendas do painel."}</p>}
    </div>
  </div>;
}

/** Contas prontas da leitura da conta (LIVE-0511): o que o agente recebeu além dos números de cada anúncio. */
function LeituraConta({ l }: { l: Leitura }) {
  const c = l.concentracao;
  return <div className="mt-3 grid gap-3 lg:grid-cols-2">
    {l.data_sazonal && <div className={cn("rounded-md border px-3 py-2 text-sm lg:col-span-2", l.data_sazonal.dias <= 7 ? "border-rose-200 bg-rose-50 text-rose-900" : "border-amber-200 bg-amber-50 text-amber-900")}><b>{l.data_sazonal.nome} em {l.data_sazonal.dias} dias</b> ({l.data_sazonal.data.split("-").reverse().join("/")}): posicionar os anúncios da data antes, ROAS subindo em degraus, verba e estoque garantidos; nada de pausar o que vende na semana da data.</div>}
    {c && <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Concentração do faturamento</p>
      <p className={cn("mt-1", c.risco ? "text-rose-800" : "text-slate-800")}><b>{c.itens_para_70pct} {c.itens_para_70pct === 1 ? "item faz" : "itens fazem"} 70%</b> do faturamento{c.risco ? ": conta concentrada, vale diluir em mais anúncios." : "."}</p>
      <ul className="mt-1 space-y-0.5 text-xs text-slate-600">{c.campeoes.slice(0, 5).map((x, i) => <li key={i}>{num(x.participacao_pct, 1)}% · {x.anuncio} <span className="text-slate-400">({x.campanha})</span></li>)}</ul>
      {l.campeoes_misturados.map((m, i) => <p key={i} className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Campanha <b>{m.campanha}</b> mistura campeões com {m.novos_ou_sem_venda} anúncio(s) novo(s) ou sem venda (ex.: {m.exemplos.join("; ")}).</p>)}
    </div>}
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Verba nos últimos 7 dias</p>
      <table className="mt-1 w-full text-xs"><tbody>{l.campanhas_7d.map((x, i) => <tr key={i} className="border-t border-slate-100 first:border-t-0"><td className="py-1 pr-2 text-slate-700">{x.campanha}</td><td className="py-1 text-right tabular-nums text-slate-600">{brl(x.gasto_7d)}{x.teto_7d ? ` de ${brl(x.teto_7d)}` : ""}</td><td className="py-1 pl-2 text-right tabular-nums text-slate-800">{x.roas_7d == null ? "—" : `${num(x.roas_7d, 1)}x`}</td><td className="py-1 pl-2 text-right">{x.no_teto && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">no teto</span>}</td></tr>)}</tbody></table>
      {l.remanejamento.map((r, i) => <p key={i} className="mt-2 rounded bg-violet-50 px-2 py-1 text-xs text-violet-900">Remanejar <b>{brl(r.valor_dia)}/dia</b> de {r.de} (ROAS 7d {num(r.roas_7d_de, 1)}x) para {r.para} ({num(r.roas_7d_para, 1)}x, no teto): perde ~{brl(r.faturamento_mes_perdido)} e ganha ~{brl(r.faturamento_mes_ganho)} por mês.</p>)}
    </div>
  </div>;
}
