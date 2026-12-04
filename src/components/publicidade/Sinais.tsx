import { useState } from "react";
import { ScanSearch } from "lucide-react";
import { cn } from "@/lib/utils";
import { Pill, Secao, TOM, Vazio, brl } from "./shared";

/* Classificação por código: só fatos medidos contra a régua. Não é decisão: o agente decide com o contexto todo. */

type Tom = "bad" | "warn" | "info" | "ok";
type Sinal = { id: string; rotulo: string; detalhe: string; tom: Tom };
export type Classificacao = {
  conta: Sinal[];
  campanhas: { id: string; nome: string; etapa: string; sinais: Sinal[] }[];
  anuncios: { chave: string; titulo: string; campanha: string; etapa: string | null; preco: number | null; estoque: number | null; inicio: boolean; sinais: Sinal[] }[];
  cobertura: { anunciosComGasto: number; comPreco: number };
};

const COR: Record<Tom, string> = { bad: TOM.bad, warn: TOM.warn, info: TOM.info, ok: TOM.ok };
const ETAPA: Record<string, string> = { visibilidade: "Visibilidade", crescimento: "Crescimento", rentabilidade: "Rentabilidade", incubadora: "Incubadora", catalogo: "Catálogo", outra: "Outra" };
const GRUPOS: [string, string][] = [["todos", "Todos"], ["S2", "Cliques sem venda"], ["S1", "CPC"], ["S3", "Conversão"], ["S4", "ACOS"], ["S5", "Piorando"], ["S6", "Subir de etapa"], ["S7", "Fora de campanha"], ["S8", "Sem estoque"]];

function Chips({ sinais }: { sinais: Sinal[] }) {
  return <div className="flex flex-col gap-1">{sinais.map((s, i) => <div key={i} className="flex flex-wrap items-center gap-1.5 text-xs">
    <Pill className={COR[s.tom]}>{s.id} · {s.rotulo}</Pill><span className="text-slate-600">{s.detalhe}</span></div>)}</div>;
}

export function SinaisDaConta({ c }: { c: Classificacao | undefined }) {
  const [g, setG] = useState("todos");
  if (!c) return <Vazio titulo="Classificação indisponível." />;
  const conta = { anuncios: c.anuncios.length, campanhas: c.campanhas.length };
  const lista = c.anuncios.filter((a) => g === "todos" || a.sinais.some((s) => s.id === g));
  const contagem = (id: string) => (id === "todos" ? c.anuncios.length : c.anuncios.filter((a) => a.sinais.some((s) => s.id === id)).length);
  const pct = c.cobertura.anunciosComGasto ? Math.round((c.cobertura.comPreco / c.cobertura.anunciosComGasto) * 100) : 0;
  return <div className="space-y-4">
    <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs text-blue-900">
      O código só mede os números contra a régua (aba Agente). Não decide: cada sinal é um ponto para o agente olhar com o contexto todo (as 4 janelas, a etapa, o histórico de mudanças e as instruções do cliente). Anúncio sem sinal é rotina.
    </div>
    {pct < 80 && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
      Preço conhecido em {c.cobertura.comPreco} de {c.cobertura.anunciosComGasto} anúncios com gasto ({pct}%). Sem o preço, o sinal de CPC (S1) não é calculado. A coleta vai passar a trazer o MLB de cada anúncio.
    </div>}

    {!!c.conta.length && <Secao titulo="Conta"><Chips sinais={c.conta} /></Secao>}

    {!!c.campanhas.length && <Secao titulo={`Campanhas com sinal (${conta.campanhas})`}>
      <ul className="-mx-4 divide-y divide-slate-100">{c.campanhas.map((cp) => <li key={cp.id} className="grid gap-2 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:items-start">
        <div><p className="font-semibold text-slate-900">{cp.nome}</p><p className="text-xs text-slate-500">{ETAPA[cp.etapa] || cp.etapa}</p></div><Chips sinais={cp.sinais} /></li>)}</ul>
    </Secao>}

    <Secao titulo={`Anúncios com sinal (${conta.anuncios})`} sub="Calculado sobre 7 dias, comparando com 30 dias.">
      {!c.anuncios.length ? <Vazio titulo="Nenhum anúncio fora da régua." icone={<ScanSearch className="h-5 w-5" />} /> : <>
        <div className="mb-3 flex flex-wrap gap-1.5">{GRUPOS.filter(([id]) => contagem(id) > 0).map(([id, t]) => <button key={id} type="button" onClick={() => setG(id)}
          className={cn("rounded-md border px-2.5 py-1 text-xs font-semibold", g === id ? "border-slate-300 bg-slate-100 text-slate-900" : "border-slate-200 text-slate-500 hover:text-slate-700")}>{t} <span className="text-slate-400">{contagem(id)}</span></button>)}</div>
        <ul className="-mx-4 divide-y divide-slate-100">{lista.map((a) => <li key={a.chave} className="grid gap-2 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:items-start">
          <div className="min-w-0"><p className="truncate font-semibold text-slate-900" title={a.titulo}>{a.titulo || a.chave}</p>
            <p className="truncate text-xs text-slate-500">{a.campanha || "sem campanha"}{a.etapa ? ` · ${ETAPA[a.etapa] || a.etapa}` : ""}{a.preco ? ` · ${brl(a.preco)}` : ""}{a.estoque != null ? ` · estoque ${a.estoque}` : ""}{a.inicio ? " · no início" : ""}</p></div>
          <Chips sinais={a.sinais} /></li>)}</ul>
      </>}
    </Secao>
  </div>;
}
