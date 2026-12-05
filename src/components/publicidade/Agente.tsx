import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPut, apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Ajuda } from "@/components/sdr/Ajuda";
import { Secao, quando, type AgenteCfg, type BlocoDef } from "./shared";

/* Agente: configuração por frente, no molde da IA do SDR. Campos editáveis, "?" em cada um, padrão do sistema e histórico. */

const SUBS: [string, string][] = [["geral", "Geral"], ["regua", "Régua"], ["reestruturacao", "Reestruturação"], ["otimizacao-semanal", "Otimização semanal"], ["acompanhamento-diario", "Acompanhamento diário"], ["relatorio-semanal", "Relatório semanal"], ["pendencias", "Pendências"], ["fontes", "Fontes e histórico"]];
const inp = "w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm leading-relaxed outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function ListaEditavel({ itens, onChange, placeholder, numerada }: { itens: string[]; onChange: (v: string[]) => void; placeholder: string; numerada?: boolean }) {
  const [novo, setNovo] = useState("");
  const add = () => { const t = novo.trim(); if (!t) return; onChange([...itens, t]); setNovo(""); };
  return <div className="space-y-1.5">
    {itens.map((x, i) => <div key={i} className="flex items-start gap-2">
      {numerada && <span className="mt-1.5 w-5 shrink-0 text-right text-xs font-bold text-slate-400">{i + 1}.</span>}
      <textarea rows={1} className={cn(inp, "resize-none [field-sizing:content]")} value={x} onChange={(e) => onChange(itens.map((y, j) => (j === i ? e.target.value : y)))} />
      <button type="button" onClick={() => onChange(itens.filter((_, j) => j !== i))} className="mt-1 shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Excluir" aria-label="Excluir item"><Trash2 className="h-4 w-4" /></button>
    </div>)}
    {!itens.length && <p className="text-xs text-slate-400">Nenhum item.</p>}
    <div className="flex gap-2 pl-0"><input className={inp} value={novo} placeholder={placeholder} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <Button size="sm" variant="outline" type="button" disabled={!novo.trim()} onClick={add}><Plus className="mr-1 h-3.5 w-3.5" />Adicionar</Button></div>
  </div>;
}

function Marca({ padrao, voltar }: { padrao: boolean; voltar: () => void }) {
  return padrao ? <span title="Igual ao padrão do sistema: quando o padrão melhorar, atualiza sozinho." className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">padrão do sistema</span>
    : <span className="flex items-center gap-2"><span title="Diferente do padrão: fica congelado com o seu texto." className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">personalizado</span>
      <button type="button" onClick={voltar} className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"><RotateCcw className="h-3 w-3" />voltar ao padrão</button></span>;
}

export function Agente({ cfg }: { cfg: AgenteCfg }) {
  const qc = useQueryClient();
  const [sub, setSub] = useState("geral");
  const [regua, setRegua] = useState(cfg.regua);
  const [listas, setListas] = useState(cfg.listas);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setRegua(cfg.regua); setListas(cfg.listas); }, [cfg]);

  const mud = useMemo(() => {
    const r: Record<string, number | null> = {}, l: Record<string, string[] | null> = {};
    for (const k of Object.keys(regua)) if (regua[k] !== cfg.regua[k]) r[k] = regua[k] === cfg.padrao.regua[k] ? null : regua[k];
    for (const k of Object.keys(listas)) if (!igual(listas[k], cfg.listas[k])) l[k] = igual(listas[k].map((x) => x.trim()).filter(Boolean), cfg.padrao.listas[k]) ? null : listas[k];
    return { r, l, n: Object.keys(r).length + Object.keys(l).length };
  }, [regua, listas, cfg]);

  const salvar = async () => {
    setSalvando(true);
    try {
      const body: any = {};
      if (Object.keys(mud.r).length) body.regua = mud.r;
      if (Object.keys(mud.l).length) body.listas = mud.l;
      await apiPut("/api/agente-mm/agente", body);
      await qc.invalidateQueries({ queryKey: ["publicidade", "agente"] });
      toast.success("Configuração salva.");
    } catch (e) { toast.error((e as Error)?.message || "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  const descartar = () => { setRegua(cfg.regua); setListas(cfg.listas); };

  const blocoLista = (b: BlocoDef, numerada = false) => <Secao key={b.id} titulo={b.titulo} sub={b.sub} ajuda={<><p>{b.ajuda}</p>{!!b.fontes.length && <p className="text-xs text-slate-500">Fonte: {b.fontes.map((f) => cfg.fontes.find((x) => x.id === f)?.titulo || f).join(" · ")}</p>}</>}
    acao={<Marca padrao={igual(listas[b.id], cfg.padrao.listas[b.id])} voltar={() => setListas({ ...listas, [b.id]: [...cfg.padrao.listas[b.id]] })} />}>
    <ListaEditavel itens={listas[b.id] || []} onChange={(v) => setListas({ ...listas, [b.id]: v })} placeholder="Novo item…" numerada={numerada} />
  </Secao>;

  const frente = cfg.frentes.find((f) => f.key === sub);
  return <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
    <nav className="h-fit rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm lg:sticky lg:top-4" aria-label="Configuração do agente">
      {SUBS.map(([k, l], i) => <button key={k} type="button" onClick={() => setSub(k)} className={cn("flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-semibold", sub === k ? "bg-blue-50 text-blue-900" : "text-slate-600 hover:bg-slate-50", (i === 2 || i === 6) && "mt-2")}>{l}</button>)}
    </nav>
    <div className="min-w-0 space-y-4 pb-20">
      {sub === "geral" && <>
        <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-950">O que vale para as 4 frentes: o papel do agente, as regras que ele nunca quebra e o formato de cada decisão. Edite o texto, apague ou acrescente itens; o que você mudar vale por cima do padrão.</div>
        {cfg.gerais.map((b) => blocoLista(b))}
      </>}

      {sub === "regua" && <>
        <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-950">Os números que o agente usa para julgar conta, campanha e anúncio. Vêm preenchidos com o que já está decidido no SOP.</div>
        {cfg.reguaCampos.map((g) => <Secao key={g.grupo} titulo={g.grupo} ajuda={g.ajuda}>
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">{g.campos.map((c) => { const padrao = regua[c.k] === cfg.padrao.regua[c.k]; return <label key={c.k} className="flex flex-col gap-1">
            <span className="flex items-center gap-1 text-xs font-semibold text-slate-600">{c.rotulo}{c.ajuda && <Ajuda titulo={c.rotulo}>{c.ajuda}</Ajuda>}</span>
            <span className="flex items-center gap-2"><input type="number" min={c.min} max={c.max} step={c.passo || 1} value={Number.isFinite(regua[c.k]) ? regua[c.k] : ""} onChange={(e) => setRegua({ ...regua, [c.k]: e.target.value === "" ? NaN : Number(e.target.value) })} className={cn(inp, "w-28 tabular-nums", !padrao && "border-amber-300 bg-amber-50/40")} /><span className="text-xs text-slate-500">{c.un}</span>
              {!padrao && <button type="button" title={`Padrão: ${cfg.padrao.regua[c.k]}`} onClick={() => setRegua({ ...regua, [c.k]: cfg.padrao.regua[c.k] })} className="text-slate-400 hover:text-slate-700" aria-label="Voltar ao padrão"><RotateCcw className="h-3.5 w-3.5" /></button>}</span>
          </label>; })}</div>
        </Secao>)}
      </>}

      {frente && <>
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
          <div className="md:col-span-3"><h2 className="text-lg font-bold text-slate-900">{frente.titulo}</h2><p className="text-sm text-slate-600">{frente.resumo}</p></div>
          <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Quando</p><p className="text-sm text-slate-800">{frente.quando}</p></div>
          <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Quem faz hoje</p><p className="text-sm text-slate-800">{frente.quem}</p></div>
          <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Agente</p><p className="text-sm text-slate-800">Modo leitura: propõe, não executa.</p></div>
        </div>
        {frente.blocos.map((b) => blocoLista(b, /decide|estrutura/.test(b.id)))}
      </>}

      {sub === "pendencias" && <>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">Só o que ainda está em aberto: falta número, as fontes divergem ou nenhuma fonte cobre. Quando decidir um ponto, ajuste o campo certo (régua ou frente) e apague o item daqui.</div>
        <Secao titulo="Decisões em aberto" acao={<Marca padrao={igual(listas.pendencias, cfg.padrao.listas.pendencias)} voltar={() => setListas({ ...listas, pendencias: [...cfg.padrao.listas.pendencias] })} />}>
          <ListaEditavel itens={listas.pendencias || []} onChange={(v) => setListas({ ...listas, pendencias: v })} placeholder="Nova pendência…" />
        </Secao>
      </>}

      {sub === "fontes" && <>
        <Secao titulo="De onde vem o padrão" sub={`Versão do padrão: ${cfg.versaoPadrao}. Os textos padrão são transcrição do CÉREBRO, não regra nova.`}>
          <ul className="-m-4 divide-y divide-slate-100">{cfg.fontes.map((f) => <li key={f.id} className="grid gap-1 px-4 py-2.5 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
            <span className="font-semibold text-slate-900">{f.titulo}</span><span className="text-xs text-slate-500">{f.onde}</span><span className="text-xs text-slate-500">{f.status}</span></li>)}</ul>
        </Secao>
        <Instrucoes />
        <Secao titulo="Histórico de mudanças" sub="Quem mudou o quê, mais recente primeiro.">
          {cfg.historico.length ? <ul className="space-y-1.5 text-sm">{cfg.historico.map((h, i) => <li key={i} className="flex flex-wrap gap-x-2 text-slate-700"><span className="tabular-nums text-slate-500">{quando(h.em)}</span><span className="font-semibold">{h.por}</span><span>{h.rotulos.join(" · ")}</span></li>)}</ul> : <p className="text-sm text-slate-500">Nenhuma mudança ainda: tudo está no padrão.</p>}
        </Secao>
      </>}
    </div>

    {mud.n > 0 && <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-700">{mud.n} alteração(ões) não salva(s)</span>
        <span className="flex gap-2"><Button variant="ghost" onClick={descartar} disabled={salvando}>Descartar</Button><Button onClick={salvar} disabled={salvando}>{salvando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Salvar</Button></span>
      </div>
    </div>}
  </div>;
}

/** O texto exato que o decisor leu em cada versão: régua, listas desta tela e padrões aprovados. Liga decisão a instrução. */
function Instrucoes() {
  const q = useQuery<{ versoes: { versao: string; texto: string; criado_em: string; execucoes: number; ultima: string | null }[] }>({ queryKey: ["publicidade", "instrucoes"], queryFn: () => apiRequest("/api/agente-mm/instrucoes", { noCache: true }) as any, staleTime: 60_000 });
  const vs = q.data?.versoes || [];
  return <Secao titulo="O que o agente leu" sub="Texto exato das instruções do decisor em cada versão. Muda quando você edita esta tela ou aprova um padrão no Aprendizado; cada execução guarda a versão que usou.">
    {q.isLoading ? <p className="text-sm text-slate-500">Lendo…</p> : !vs.length ? <p className="text-sm text-slate-500">Aparece depois da próxima execução do decisor.</p> :
      <ul className="space-y-2">{vs.map((v, i) => <li key={v.versao}><details className="rounded-md border border-slate-200 bg-white">
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"><span className="font-mono text-xs font-semibold text-slate-800">{v.versao}</span>{i === 0 && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">em uso</span>}<span className="text-xs text-slate-500">desde {quando(v.criado_em)} · {v.execucoes} execuções{v.ultima ? ` · última ${quando(v.ultima)}` : ""}</span></summary>
        <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap border-t border-slate-100 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">{v.texto}</pre>
      </details></li>)}</ul>}
  </Secao>;
}
