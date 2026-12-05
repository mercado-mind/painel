import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, GraduationCap, Play, X } from "lucide-react";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Erro, Kpi, Loading, Pill, TOM, Vazio, quando } from "./shared";
import { ROTULO_ACAO_FRONT } from "./rotulos";

/*
 * Aprendizado do agente, sem comparação com o gestor:
 *  - Placar D+7: sete dias depois, cada decisão é medida de novo (o problema continuou? a oportunidade se manteve? alguém mexeu?).
 *  - Padrões: o Aprendiz lê suas avaliações e o D+7 e propõe regras. Só valem depois que você aprova; aprovadas, o decisor segue.
 */

type PorAcao = Record<string, { confirmou: number; nao_confirmou: number; inconclusivo: number; acerto_pct: number | null }>;
type Placar = { medidas: number; confirmou: number; nao_confirmou: number; inconclusivo: number; acerto_pct: number | null; por_acao: PorAcao };
type Evid = { caso: string; dia: string; conta: string; alvo: string; acao: string; avaliacao: string; comentario: string | null; d7: { previsao: string; leitura: string } | null };
type Padrao = { id: string; titulo: string; gatilho: string; acao: string; status: string; por_que: string; confianca: string; revisa: string | null; decidido_por: string | null; evidencia: Evid[]; criado_em: string };
type Resp = { placar: Placar; avaliacoes: { total: number; concordo: number; discordo: number; comentarios: number }; padroes: Padrao[]; aprendiz: { status: string; em: string; usd: number | null; erro: string | null } | null; chave: boolean };

const STATUS: Record<string, [string, string]> = { proposto: ["Aguardando você", TOM.warn], aprovado: ["Aprovado · em uso", TOM.ok], promovido: ["Promovido", TOM.ok], rejeitado: ["Rejeitado", TOM.mute] };

export function Aprendizado() {
  const q = useQuery<Resp>({ queryKey: ["publicidade", "aprendizado"], queryFn: () => apiRequest("/api/agente-mm/aprendizado", { noCache: true }) as Promise<Resp>, retry: false, refetchOnWindowFocus: false });
  if (q.isLoading) return <Loading texto="Lendo o aprendizado…" />;
  if (q.error || !q.data) return <Erro error={q.error} />;
  const d = q.data, p = d.placar;
  const propostos = d.padroes.filter(x => x.status === "proposto"), emUso = d.padroes.filter(x => x.status === "aprovado" || x.status === "promovido"), rejeitados = d.padroes.filter(x => x.status === "rejeitado");
  const acoes = Object.entries(p.por_acao).sort((a, b) => (b[1].confirmou + b[1].nao_confirmou) - (a[1].confirmou + a[1].nao_confirmou));
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-3xl text-sm text-slate-600">O agente aprende com <b>você</b> (concordo, discordo e o que escreve em cada decisão) e com o <b>resultado 7 dias depois</b>. O Aprendiz transforma isso em padrões; padrão só vira regra do decisor quando você aprova.</p>
      <RodarAprendiz chave={d.chave} ultimo={d.aprendiz} />
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi titulo="Acerto em D+7" valor={p.acerto_pct == null ? "—" : `${p.acerto_pct}%`} sub={p.medidas ? `${p.confirmou} acertos · ${p.nao_confirmou} erros · ${p.inconclusivo} sem como medir` : "começa 7 dias depois da primeira decisão"} ajuda="Em simulação nada é executado: mede-se se o problema que o agente apontou continuou (ou se resolveu sozinho) e se a oportunidade se manteve. Quando alguém mexe no alvo como sugerido, mede-se o efeito." />
      <Kpi titulo="Suas avaliações" valor={String(d.avaliacoes.total)} sub={`${d.avaliacoes.concordo} concordo · ${d.avaliacoes.discordo} discordo · ${d.avaliacoes.comentarios} comentários (60 dias)`} />
      <Kpi titulo="Padrões aguardando você" valor={String(propostos.length)} tom={propostos.length ? "text-amber-700" : undefined} sub="aprove ou rejeite abaixo" />
      <Kpi titulo="Padrões em uso pelo decisor" valor={String(emUso.length)} sub="entram nas instruções a cada rodada" />
    </div>

    {acoes.length > 0 && <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm font-bold text-slate-900">Acerto por tipo de decisão <span className="font-normal text-slate-500">· últimos 60 dias</span></p>
      <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-1.5 pr-4">Decisão</th><th className="py-1.5 pr-4 text-right">Acertos</th><th className="py-1.5 pr-4 text-right">Erros</th><th className="py-1.5 pr-4 text-right">Sem medir</th><th className="py-1.5">Acerto</th></tr></thead>
        <tbody>{acoes.map(([a, x]) => <tr key={a} className="border-t border-slate-100">
          <td className="py-1.5 pr-4 font-medium text-slate-800">{ROTULO_ACAO_FRONT[a] || a}</td><td className="py-1.5 pr-4 text-right">{x.confirmou}</td><td className="py-1.5 pr-4 text-right">{x.nao_confirmou}</td><td className="py-1.5 pr-4 text-right text-slate-500">{x.inconclusivo}</td>
          <td className="py-1.5">{x.acerto_pct == null ? "—" : <div className="flex items-center gap-2"><div className="h-2 w-28 rounded bg-slate-200"><div className={cn("h-2 rounded", x.acerto_pct >= 70 ? "bg-emerald-600" : x.acerto_pct >= 50 ? "bg-amber-500" : "bg-rose-500")} style={{ width: `${x.acerto_pct}%` }} /></div><span className="text-xs font-semibold">{x.acerto_pct}%</span></div>}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}

    <section className="space-y-3">
      <p className="text-sm font-bold text-slate-900">Padrões aguardando você</p>
      {!propostos.length ? <Vazio titulo="Nenhum padrão novo para revisar." icone={<GraduationCap className="h-5 w-5" />}>O Aprendiz roda depois da coleta quando há 5 avaliações novas suas (ou toda segunda). Avalie as decisões na aba Decisões e escreva o que está errado — é daí que saem os padrões.</Vazio>
        : propostos.map(x => <CartaoPadrao key={x.id} p={x} />)}
    </section>
    {emUso.length > 0 && <section className="space-y-3"><p className="text-sm font-bold text-slate-900">Em uso pelo decisor</p>{emUso.map(x => <CartaoPadrao key={x.id} p={x} />)}</section>}
    {rejeitados.length > 0 && <details className="rounded-lg border border-slate-200 bg-white p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-600">Rejeitados ({rejeitados.length})</summary><div className="mt-3 space-y-3">{rejeitados.map(x => <CartaoPadrao key={x.id} p={x} />)}</div></details>}
  </div>;
}

function RodarAprendiz({ chave, ultimo }: { chave: boolean; ultimo: Resp["aprendiz"] }) {
  const [msg, setMsg] = useState<string | null>(null);
  const qc = useQueryClient();
  const rodar = useMutation({
    mutationFn: () => apiPost("/api/agente-mm/aprendizado/rodar", {}),
    onSuccess: (r: any) => { setMsg(r?.mensagem || "Rodando."); setTimeout(() => qc.invalidateQueries({ queryKey: ["publicidade", "aprendizado"] }), 60_000); },
    onError: (e: any) => setMsg(e?.message || "Não foi possível rodar."),
  });
  return <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
    {ultimo && <span>Última execução {quando(ultimo.em)}{ultimo.status === "erro" ? ` · erro: ${ultimo.erro || ""}` : ""}{ultimo.usd != null ? ` · US$ ${ultimo.usd.toFixed(2)}` : ""}</span>}
    <button type="button" disabled={!chave || rodar.isPending} onClick={() => { setMsg(null); rodar.mutate(); }} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-sm font-semibold text-white disabled:opacity-50"><Play className="h-4 w-4" />Rodar o Aprendiz agora</button>
    {msg && <span className="text-slate-600">{msg}</span>}
  </div>;
}

function CartaoPadrao({ p }: { p: Padrao }) {
  const qc = useQueryClient();
  const [nota, setNota] = useState("");
  const decidir = useMutation({
    mutationFn: (status: string) => apiPut(`/api/agente-mm/padroes/${p.id}`, { status, nota }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["publicidade", "aprendizado"] }),
  });
  const st = STATUS[p.status] || [p.status, TOM.mute];
  return <article className="rounded-lg border border-slate-200 bg-white shadow-sm">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
      <p className="font-semibold text-slate-900"><span className="mr-2 font-mono text-xs text-slate-400">{p.id}</span>{p.titulo}</p>
      <div className="flex items-center gap-2">{p.revisa && <Pill className={TOM.info}>revisa {p.revisa}</Pill>}<Pill className={st[1]}>{st[0]}</Pill></div>
    </header>
    <div className="grid gap-3 px-4 py-3 text-sm md:grid-cols-2">
      <div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Quando</p><p className="mt-0.5 text-slate-800">{p.gatilho}</p></div>
      <div><p className="text-[11px] font-bold uppercase tracking-wide text-blue-700">O decisor faz</p><p className="mt-0.5 font-semibold text-slate-900">{p.acao}</p></div>
      <div className="md:col-span-2"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Por quê</p><p className="mt-0.5 text-slate-700">{p.por_que} {p.confianca && <span className="text-xs text-slate-500">· confiança {p.confianca}</span>}</p></div>
    </div>
    <details className="border-t border-slate-100 px-4 py-2 text-sm"><summary className="cursor-pointer text-xs font-semibold text-blue-700">De onde veio ({p.evidencia?.length || 0} casos)</summary>
      <ul className="mt-2 space-y-1.5 text-slate-700">{(p.evidencia || []).map(e => <li key={e.caso} className="rounded bg-slate-50 px-2 py-1.5">
        <b>{e.conta}</b> · {e.alvo} · {e.dia.split("-").reverse().join("/")} · {ROTULO_ACAO_FRONT[e.acao] || e.acao} · você: <b>{e.avaliacao}</b>
        {e.comentario && <span className="block text-slate-600">“{e.comentario}”</span>}
        {e.d7 && <span className="block text-xs text-slate-500">D+7: {e.d7.leitura}</span>}
      </li>)}</ul>
    </details>
    {p.status === "proposto" ? <footer className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-3 text-xs">
      <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ajuste ou observação (opcional)" className="h-8 min-w-[240px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm" />
      <button type="button" disabled={decidir.isPending} onClick={() => decidir.mutate("aprovado")} className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white"><Check className="h-3.5 w-3.5" />Aprovar · vira regra</button>
      <button type="button" disabled={decidir.isPending} onClick={() => decidir.mutate("rejeitado")} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"><X className="h-3.5 w-3.5" />Rejeitar</button>
      {decidir.isError && <span className="text-rose-600">não salvou</span>}
    </footer> : p.status !== "rejeitado" && <footer className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
      <span>{p.decidido_por ? `Aprovado por ${p.decidido_por}` : ""}</span>
      <button type="button" disabled={decidir.isPending} onClick={() => decidir.mutate("rejeitado")} className="font-semibold text-rose-700">Tirar de uso</button>
    </footer>}
  </article>;
}
