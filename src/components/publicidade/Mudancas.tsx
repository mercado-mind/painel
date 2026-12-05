import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Camera, History } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Erro, Loading, Pill, Secao, TOM, Vazio, dia, quando } from "./shared";

/* Foto diária: o que mudou nas campanhas e anúncios entre um dia e o anterior. */

export type Mudanca = {
  owner_id?: string; cliente?: string; dia: string; dia_anterior: string; origem: "gestor" | "sistema"; tipo: string; rotulo: string;
  entidade: "campanha" | "anuncio"; entidade_id: string; nome: string; campanha: string; antes: string; depois: string;
};
type RespostaMudancas = {
  dia: string | null; diaAnterior: string | null; ultimaFoto: string | null; contasComFoto: number; contasComparadas: number;
  contasComMudanca: number; gestor: number; sistema: number; dias: string[]; itens: Mudanca[];
};

const ORIGEM: Record<string, [string, string, string]> = {
  gestor: ["Equipe", TOM.info, "Mudança feita por uma pessoa na conta (gestor de tráfego ou cliente): campanha, ROAS objetivo, orçamento, anúncio movido ou pausado. O agente não mexe em nada: está em simulação."],
  sistema: ["Mercado Livre", TOM.mute, "Mudança automática do próprio Mercado Livre: anúncio sem estoque, em espera, pausado ou excluído pela plataforma. Ninguém da equipe fez."],
};
const FILTROS: [string, string][] = [["todas", "Todas"], ["gestor", "Feitas pela equipe"], ["sistema", "Automáticas do Mercado Livre"]];

function Filtros({ valor, set, contagem }: { valor: string; set: (v: string) => void; contagem: Record<string, number> }) {
  return <div className="flex flex-wrap gap-1.5">{FILTROS.map(([k, t]) => <button key={k} type="button" onClick={() => set(k)}
    className={cn("rounded-md border px-2.5 py-1 text-xs font-semibold", valor === k ? "border-slate-300 bg-slate-100 text-slate-900" : "border-slate-200 text-slate-500 hover:text-slate-700")}>
    {t} <span className="tabular-nums text-slate-400">{contagem[k] ?? 0}</span></button>)}</div>;
}

function Linha({ m, comConta }: { m: Mudanca; comConta: boolean }) {
  const [rotulo, tom, ajuda] = ORIGEM[m.origem] || ORIGEM.gestor;
  return <li className="grid gap-2 px-4 py-2.5 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.6fr)_7.5rem] md:items-center">
    <div className="min-w-0">{comConta ? <p className="truncate font-semibold text-slate-900">{m.cliente}</p> : <p className="text-xs font-semibold text-slate-500">{dia(m.dia)}</p>}
      <p className="text-xs text-slate-500">{m.rotulo}</p></div>
    <div className="min-w-0"><p className="truncate text-slate-800" title={m.nome}>{m.nome}</p>
      {m.entidade === "anuncio" && <p className="truncate text-xs text-slate-500">{m.entidade_id}</p>}</div>
    <div className="flex min-w-0 items-center gap-2 text-xs"><span className="truncate text-slate-500" title={m.antes}>{m.antes}</span><ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" /><span className="truncate font-semibold text-slate-900" title={m.depois}>{m.depois}</span></div>
    <div className="md:text-right"><Pill className={tom} title={ajuda}>{rotulo}</Pill></div>
  </li>;
}

/** Seção da Visão geral: mudanças do último dia em todas as contas. */
export function MudancasDoDia({ abrirConta }: { abrirConta: (id: string) => void }) {
  const [diaSel, setDiaSel] = useState<string>("");
  const [filtro, setFiltro] = useState("todas");
  const q = useQuery<RespostaMudancas>({
    queryKey: ["publicidade", "mudancas", diaSel],
    queryFn: () => apiRequest(`/api/agente-mm/mudancas${diaSel ? `?dia=${diaSel}` : ""}`, { noCache: true }) as Promise<RespostaMudancas>,
    retry: false, refetchOnWindowFocus: false, staleTime: 60_000,
  });
  const r = q.data;
  const itens = useMemo(() => (r?.itens || []).filter((m) => filtro === "todas" || m.origem === filtro), [r, filtro]);
  const porConta = useMemo(() => {
    const g = new Map<string, Mudanca[]>();
    for (const m of itens) g.set(String(m.owner_id), [...(g.get(String(m.owner_id)) || []), m]);
    return [...g.entries()];
  }, [itens]);

  const sub = `${r?.dia && r.diaAnterior ? `Foto de ${dia(r.dia)} comparada com a de ${dia(r.diaAnterior)}` : "Comparação da foto de hoje com a de ontem"}. O que mudou nas contas de verdade, feito pela equipe ou pelo Mercado Livre. O agente não executa nada (simulação).`;
  return <Secao titulo="Mudanças do dia" sub={sub}
    ajuda="Todo dia, depois da coleta, o painel guarda como cada conta está configurada (campanhas, ROAS objetivo, orçamento, em que campanha cada anúncio está e o status). A lista mostra só o que mudou de um dia para o outro. Mostra o que mudou, não quem mudou: a mensagem do gestor no ClickUp completa essa parte.">
    {q.isLoading ? <Loading /> : q.error || !r ? <Erro error={q.error} /> :
      !r.contasComFoto ? <Vazio titulo="A primeira foto sai na próxima coleta (10h40)." icone={<Camera className="h-5 w-5" />}>A lista de mudanças começa no dia seguinte, quando já existe uma foto para comparar.</Vazio> :
      !r.contasComparadas && !r.itens.length ? <Vazio titulo={`Primeira foto guardada (${quando(r.ultimaFoto)}).`} icone={<Camera className="h-5 w-5" />}>{r.contasComFoto} contas fotografadas. A comparação começa amanhã, depois da coleta das 10h40.</Vazio> :
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <Mini titulo="Contas com mudança" valor={`${r.contasComMudanca} de ${r.contasComparadas || r.contasComFoto}`} />
          <Mini titulo="Feitas pela equipe" valor={String(r.gestor)} sub="gestor de tráfego ou cliente" />
          <Mini titulo="Automáticas do Mercado Livre" valor={String(r.sistema)} sub="sem estoque, em espera, pausado pela plataforma" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Filtros valor={filtro} set={setFiltro} contagem={{ todas: r.itens.length, gestor: r.gestor, sistema: r.sistema }} />
          {r.dias.length > 1 && <select value={diaSel || r.dia || ""} onChange={(e) => setDiaSel(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700">
            {r.dias.map((d) => <option key={d} value={d}>{dia(d)}</option>)}</select>}
        </div>
        {!itens.length ? <p className="py-6 text-center text-sm text-slate-500">Nenhuma mudança {filtro === "todas" ? "" : "deste tipo "}nesse dia.</p> :
          <div className="space-y-3">{porConta.map(([owner, lista]) => <div key={owner} className="overflow-hidden rounded-lg border border-slate-200">
            <button type="button" onClick={() => abrirConta(owner)} className="flex w-full items-center justify-between bg-slate-50 px-4 py-2 text-left text-sm font-bold text-slate-900 hover:bg-blue-50/60">
              {lista[0].cliente}<span className="text-xs font-semibold text-slate-500">{lista.length} {lista.length === 1 ? "mudança" : "mudanças"} · abrir conta</span></button>
            <ul className="divide-y divide-slate-100">{lista.map((m, i) => <Linha key={`${m.entidade_id}-${m.tipo}-${i}`} m={{ ...m, cliente: "" }} comConta={false} />)}</ul>
          </div>)}</div>}
      </div>}
  </Secao>;
}

function Mini({ titulo, valor, sub }: { titulo: string; valor: string; sub?: string }) {
  return <div className="rounded-lg bg-slate-50 px-3 py-2.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{titulo}</p>
    <p className="text-lg font-bold tabular-nums text-slate-900">{valor}</p>{sub && <p className="text-[11px] text-slate-500">{sub}</p>}</div>;
}

/** Linha do tempo de uma conta (aba Contas). */
export function MudancasDaConta({ mudancas }: { mudancas: Mudanca[] | undefined }) {
  const [filtro, setFiltro] = useState("todas");
  const lista = (mudancas || []).filter((m) => filtro === "todas" || m.origem === filtro);
  const cont = { todas: mudancas?.length || 0, gestor: (mudancas || []).filter((m) => m.origem === "gestor").length, sistema: (mudancas || []).filter((m) => m.origem === "sistema").length };
  return <Secao titulo="Mudanças na conta" sub="O que mudou de um dia para o outro, do mais recente para o mais antigo."
    ajuda="Vem da foto diária. Equipe = alguém mexeu na conta (gestor de tráfego ou cliente). Mercado Livre = a plataforma mudou sozinha (sem estoque, em espera, excluído). O agente não mexe em nada.">
    {!mudancas?.length ? <Vazio titulo="Nenhuma mudança registrada ainda." icone={<History className="h-5 w-5" />}>A foto diária começou agora: as mudanças aparecem a partir do dia seguinte à primeira foto.</Vazio> :
      <div className="space-y-3"><Filtros valor={filtro} set={setFiltro} contagem={cont} />
        <ul className="-mx-4 divide-y divide-slate-100">{lista.map((m, i) => <Linha key={`${m.dia}-${m.entidade_id}-${m.tipo}-${i}`} m={m} comConta={false} />)}</ul></div>}
  </Secao>;
}
