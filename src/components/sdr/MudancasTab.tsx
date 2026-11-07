import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Row, SdrData } from "@/pages/ComercialSdr";
import { useFicha } from "./LeadFicha";
import { montarFluxo } from "./fluxo";

type Linha = { label: string; ontem: number; hoje: number; nota?: string };

function Delta({ l }: { l: Linha }) {
  const dif = l.hoje - l.ontem;
  return <div className="rounded-xl border border-slate-200 bg-white p-4">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{l.label}</p>
    <div className="mt-2 flex items-end gap-3">
      <div><p className="text-xs text-slate-400">ontem</p><p className="text-2xl font-bold tabular-nums text-slate-400">{l.ontem}</p></div>
      <span className="pb-2 text-slate-300" aria-hidden>→</span>
      <div><p className="text-xs text-slate-500">hoje</p><p className="text-4xl font-extrabold tabular-nums text-slate-900">{l.hoje}</p></div>
      <span className={cn("mb-2 rounded-full px-2 py-0.5 text-xs font-bold", dif > 0 ? "bg-emerald-100 text-emerald-800" : dif < 0 ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-500")}>{dif > 0 ? `▲ ${dif}` : dif < 0 ? `▼ ${-dif}` : "igual"}</span>
    </div>
    {l.nota && <p className="mt-1 text-[11px] text-slate-400">{l.nota}</p>}
  </div>;
}

function Grupo({ titulo, cor, lista, vazio }: { titulo: string; cor: string; lista: { id: string; name: string; sub?: string }[]; vazio: string }) {
  const [aberto, setAberto] = useState(false);
  const abrirFicha = useFicha();
  return <div className={cn("rounded-xl border-2 bg-white p-4", cor)}>
    <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
      <span className="text-sm font-bold text-slate-800">{titulo}</span><span className="text-3xl font-extrabold tabular-nums text-slate-900">{lista.length}</span></button>
    {aberto && (lista.length ? <ul className="mt-2 max-h-72 space-y-1 overflow-auto text-sm">{lista.map((x) => <li key={x.id}>
      <button type="button" className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left hover:bg-slate-50" onClick={() => abrirFicha({ id: x.id, name: x.name })}><b className="truncate">{x.name}</b><span className="shrink-0 text-xs text-slate-500">{x.sub}</span></button></li>)}</ul>
      : <p className="mt-2 text-sm text-slate-500">{vazio}</p>)}
    {!aberto && <p className="mt-1 text-xs text-slate-400">toque para ver quem</p>}
  </div>;
}

/** Ontem x hoje, bem visual: números lado a lado e quem avançou, respondeu, ficou parado ou saiu. */
export function MudancasTab({ rows, d }: { rows: Row[]; d: SdrData }) {
  const act = d.metrics.activity || [];
  const hoje = act[act.length - 1], ontem = act[act.length - 2];
  const sc = d.metrics.score;
  const fluxo = montarFluxo(rows, d);
  const linhas: Linha[] = [
    { label: "Leads novos", ontem: ontem?.newLeads || 0, hoje: hoje?.newLeads || 0 },
    { label: "Leads chamados", ontem: ontem?.leadsMessaged || 0, hoje: hoje?.leadsMessaged || 0 },
    { label: "Responderam", ontem: ontem?.leadsReplied || 0, hoje: hoje?.leadsReplied || 0 },
    { label: "Ligações feitas", ontem: sc.yesterday?.calls || 0, hoje: sc.calls || 0 },
    { label: "Atenderam", ontem: sc.yesterday?.answered || 0, hoje: sc.answered || 0 },
    { label: "Reuniões marcadas", ontem: sc.yesterday?.meetings || 0, hoje: sc.meetings || 0 },
  ];
  const avancaram = rows.filter((r) => r.moved && r.de !== r.para && !["reuniao", "perdido", "venda"].includes(r.st));
  const reunioes = rows.filter((r) => r.st === "reuniao" || r.st === "venda");
  const perdidos = rows.filter((r) => r.st === "perdido");
  const idsAvanco = new Set([...avancaram, ...reunioes, ...perdidos].map((r) => r.id));
  const responderam = fluxo.respondeu;
  const parados = rows.filter((r) => !idsAvanco.has(r.id) && !responderam.some((x) => x.id === r.id));
  const sub = (r: Row) => `${r.de} → ${r.para}`;
  return <div className="space-y-4">
    <div><h2 className="text-lg font-extrabold text-slate-900">O que mudou de ontem para hoje</h2>
      <p className="text-sm text-slate-500">O dia de hoje ainda está andando: os números sobem conforme o Henrique trabalha.</p></div>
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(210px,1fr))]">{linhas.map((l) => <Delta key={l.label} l={l} />)}</div>
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(230px,1fr))]">
      <Grupo titulo="Avançaram de etapa" cor="border-emerald-300" lista={avancaram.map((r) => ({ id: r.id, name: r.n, sub: sub(r) }))} vazio="Ninguém mudou de etapa hoje ainda." />
      <Grupo titulo="Responderam" cor="border-blue-300" lista={responderam.map((i) => ({ id: i.id, name: i.name, sub: i.stage }))} vazio="Ninguém respondeu ainda." />
      <Grupo titulo="Reunião ou venda" cor="border-violet-300" lista={reunioes.map((r) => ({ id: r.id, name: r.n, sub: r.st === "venda" ? "venda" : "reunião" }))} vazio="Nenhuma reunião ainda." />
      <Grupo titulo="Se mantiveram (parados)" cor="border-slate-300" lista={parados.map((r) => ({ id: r.id, name: r.n, sub: r.para }))} vazio="Todo mundo mexeu." />
      <Grupo titulo="Perdidos" cor="border-red-300" lista={perdidos.map((r) => ({ id: r.id, name: r.n, sub: r.reason || "" }))} vazio="Nenhum perdido hoje." />
    </div>
  </div>;
}
