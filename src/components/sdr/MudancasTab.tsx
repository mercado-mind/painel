import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Row, SdrData } from "@/pages/ComercialSdr";
import { useFicha } from "./LeadFicha";
import { brDay, montarFluxo } from "./fluxo";

type Tipo = "feito" | "reuniao" | "perdido" | "previsto" | "contato" | "resp" | "igual";
type Mud = { id: string; name: string; de: string; para: string; porque: string; tipo: Tipo };

/** Padrão de cores: verde = avançou · roxo = reunião · vermelho = perdido · âmbar = vai avançar no fim do dia · azul = respondeu (atender) · céu = esperando resposta · cinza = parado. */
const TOM: Record<Tipo, { box: string; chip: string; rotulo: string }> = {
  feito: { box: "border-l-emerald-500 bg-emerald-50", chip: "bg-emerald-600 text-white", rotulo: "Avançou" },
  reuniao: { box: "border-l-violet-500 bg-violet-50", chip: "bg-violet-600 text-white", rotulo: "Reunião" },
  perdido: { box: "border-l-red-500 bg-red-50", chip: "bg-red-600 text-white", rotulo: "Perdido" },
  previsto: { box: "border-l-amber-500 bg-amber-50", chip: "bg-amber-500 text-white", rotulo: "Vai avançar" },
  resp: { box: "border-l-blue-600 bg-blue-50", chip: "bg-blue-600 text-white", rotulo: "Respondeu" },
  contato: { box: "border-l-sky-400 bg-sky-50", chip: "bg-sky-500 text-white", rotulo: "Esperando" },
  igual: { box: "border-l-slate-300 bg-white", chip: "bg-slate-200 text-slate-700", rotulo: "Parado" },
};
const TITULO: Record<Tipo, [string, string]> = {
  feito: ["Avançaram hoje", "Trocaram de etapa. O motivo está embaixo do nome."],
  reuniao: ["Reunião marcada", "Ligação atendida e reunião combinada."],
  perdido: ["Perdidos", "Saíram da cadência. O motivo está embaixo."],
  previsto: ["Vão avançar às 19h10", "Foram contatados e não responderam: o painel move para o próximo dia sozinho."],
  resp: ["Responderam", "Não saem do lugar e nunca vão para D1 enquanto conversam. Atenda."],
  contato: ["Esperando resposta", "Você já tentou. Sem resposta até as 19h10, avançam."],
  igual: ["Parados", "Ainda sem contato hoje ou sem mudança."],
};

function montarMudancas(rows: Row[], d: SdrData): Mud[] {
  const hoje = brDay();
  const fluxo = montarFluxo(rows, d);
  const resp = new Set(fluxo.respondeu.map((i) => i.id));
  const cont = new Set(fluxo.aguardando.map((i) => i.id));
  const out: Mud[] = [];
  for (const r of rows) {
    const res = d.results?.[r.id];
    const resHoje = res && brDay(Date.parse(res.at)) === hoje ? res.result : null;
    const base = { id: r.id, name: r.n };
    if (r.st === "reuniao" || r.st === "venda") { out.push({ ...base, tipo: "reuniao", de: r.de, para: r.st === "venda" ? "Venda" : "Reunião agendada", porque: r.st === "venda" ? "A venda foi fechada." : "Atendeu a ligação e a reunião foi marcada." }); continue; }
    if (r.st === "perdido") { out.push({ ...base, tipo: "perdido", de: r.de, para: "Perdido", porque: r.reason ? `Motivo: ${r.reason}.` : "Marcado como perdido." }); continue; }
    if (r.ap?.done) { out.push({ ...base, tipo: "feito", de: r.ap.from, para: r.ap.to || r.para, porque: r.ap.why || r.ap.note || "Mudança aprovada." }); continue; }
    if (r.moved && r.de !== r.para) { out.push({ ...base, tipo: "feito", de: r.de, para: r.para, porque: r.ap?.why || "A etapa mudou hoje no DataCrazy." }); continue; }
    if (resp.has(r.id)) { out.push({ ...base, tipo: "resp", de: r.para, para: r.para, porque: `Respondeu e continua em ${r.para}: conversa em andamento, não avança.` }); continue; }
    if (r.ap?.to && !r.ap.done) { out.push({ ...base, tipo: "previsto", de: r.ap.from, para: r.ap.to, porque: r.ap.why || r.ap.note || "Segue a cadência." }); continue; }
    if (cont.has(r.id) || resHoje === "naoatendeu") { out.push({ ...base, tipo: "contato", de: r.para, para: r.para, porque: resHoje === "naoatendeu" ? "Ligou e não atendeu; a mensagem foi enviada. Fica em contato até o fim do dia." : "Já foi contatado hoje e ainda não respondeu." }); continue; }
    out.push({ ...base, tipo: "igual", de: r.para, para: r.para, porque: r.ap?.missing || "Ainda sem contato hoje." });
  }
  for (const i of fluxo.todos.filter((x) => x.novo && !x.encerrado)) {
    if (resp.has(i.id)) out.push({ id: i.id, name: i.name, tipo: "resp", de: "Novo lead", para: "Novo lead", porque: "Chegou e já respondeu a mensagem. Ligue." });
    else if (i.chegou?.templateAt && !i.chegou.firstContactAt && !cont.has(i.id)) out.push({ id: i.id, name: i.name, tipo: "igual", de: "Novo lead", para: "Novo lead", porque: "Template automático já saiu; falta o 1º contato do Henrique (ligar ou escrever)." });
    else if (cont.has(i.id)) out.push({ id: i.id, name: i.name, tipo: "contato", de: "Novo lead", para: "Novo lead", porque: "Chegou e já foi contatado; aguardando resposta." });
    else out.push({ id: i.id, name: i.name, tipo: "igual", de: "Novo lead", para: "Novo lead", porque: "Chegou agora e ainda não foi contatado." });
  }
  return out;
}

function Linha({ m }: { m: Mud }) {
  const abrirFicha = useFicha();
  const muda = m.de !== m.para, t = TOM[m.tipo];
  return <li><button type="button" onClick={() => abrirFicha({ id: m.id, name: m.name })} className={cn("flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border border-l-[6px] border-slate-200 px-3 py-2 text-left hover:brightness-95", t.box)}>
    <b className="min-w-[8rem] text-sm text-slate-900">{m.name}</b>
    {muda ? <span className="inline-flex items-center gap-1 text-[13px] font-bold text-slate-800">{m.de}<ArrowRight className="h-3.5 w-3.5 text-slate-500" />{m.para}</span> : <span className="text-[13px] font-semibold text-slate-600">{m.para}</span>}
    <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold", t.chip)}>{t.rotulo}</span>
    <span className="basis-full text-[12.5px] text-slate-700">{m.porque}</span>
  </button></li>;
}

/** Lead por lead: de onde saiu, para onde foi e por quê. Compacto: só o que mudou ou está para mudar fica à vista. */
export function MudancasTab({ rows, d }: { rows: Row[]; d: SdrData }) {
  const [verIguais, setVerIguais] = useState(false);
  const lista = montarMudancas(rows, d);
  const ordem: Tipo[] = ["feito", "reuniao", "perdido", "previsto", "resp", "contato", "igual"];
  return <div className="mx-auto max-w-3xl space-y-4">
    <div><h2 className="text-lg font-extrabold text-slate-900">O que mudou, lead por lead</h2>
      <p className="text-sm text-slate-500">Clique num lead para abrir a ficha. “De → para” e o motivo, sempre.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{(Object.keys(TOM) as Tipo[]).map((k) => <span key={k} className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", TOM[k].chip)}>{TOM[k].rotulo}</span>)}</div></div>
    {ordem.map((t) => {
      const g = lista.filter((m) => m.tipo === t);
      if (t === "igual") return <section key={t}>
        <button type="button" className="text-sm font-bold text-slate-600 underline-offset-2 hover:underline" onClick={() => setVerIguais((v) => !v)}>{verIguais ? "Esconder" : "Mostrar"} {g.length} sem mudança</button>
        {verIguais && <ul className="mt-2 space-y-1.5">{g.map((m) => <Linha key={m.id} m={m} />)}</ul>}</section>;
      if (!g.length) return null;
      return <section key={t}>
        <h3 className="text-sm font-extrabold text-slate-800"><span className={cn("mr-2 inline-block h-3 w-3 rounded-sm align-middle", TOM[t].chip)} />{TITULO[t][0]} · {g.length}</h3>
        <p className="mb-1.5 text-xs text-slate-500">{TITULO[t][1]}</p>
        <ul className="space-y-1.5">{g.map((m) => <Linha key={m.id} m={m} />)}</ul>
      </section>;
    })}
    {!lista.length && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nada mudou ainda hoje.</p>}
  </div>;
}
