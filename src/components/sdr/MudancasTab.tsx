import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Row, SdrData } from "@/pages/ComercialSdr";
import { useFicha } from "./LeadFicha";
import { brDay, montarFluxo } from "./fluxo";

type Tipo = "feito" | "previsto" | "contato" | "resp" | "igual";
type Mud = { id: string; name: string; de: string; para: string; porque: string; tipo: Tipo };

const TOM: Record<Tipo, string> = {
  feito: "border-emerald-300 bg-emerald-50", previsto: "border-amber-300 bg-amber-50", contato: "border-sky-200 bg-sky-50", resp: "border-blue-300 bg-blue-50", igual: "border-slate-200 bg-white",
};
const TITULO: Record<Tipo, [string, string]> = {
  feito: ["Já mudaram hoje", "O lead trocou de etapa e eu explico o motivo."],
  previsto: ["Vão mudar no fim do dia", "Se nada acontecer até lá, é isto que vai ser feito."],
  resp: ["Responderam: não saem do lugar", "Quem respondeu nunca vai para D1; é para você atender."],
  contato: ["Em contato, esperando resposta", "Você já tentou; se não responderem até o fim do dia, avançam para o próximo dia."],
  igual: ["Sem mudança", "Nada mudou e nada precisa ser feito além da rotina."],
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
    if (r.st === "reuniao" || r.st === "venda") { out.push({ ...base, tipo: "feito", de: r.de, para: r.st === "venda" ? "Venda" : "Reunião agendada", porque: r.st === "venda" ? "A venda foi fechada." : "A reunião foi marcada (ligação atendida e reunião combinada)." }); continue; }
    if (r.st === "perdido") { out.push({ ...base, tipo: "feito", de: r.de, para: "Perdido", porque: r.reason ? `Motivo: ${r.reason}.` : "Marcado como perdido." }); continue; }
    if (r.ap?.done) { out.push({ ...base, tipo: "feito", de: r.ap.from, para: r.ap.to || r.para, porque: r.ap.why || r.ap.note || "Mudança aprovada." }); continue; }
    if (r.moved && r.de !== r.para) { out.push({ ...base, tipo: "feito", de: r.de, para: r.para, porque: r.ap?.why || "A etapa mudou hoje no DataCrazy." }); continue; }
    if (resp.has(r.id)) { out.push({ ...base, tipo: "resp", de: r.para, para: r.para, porque: `Respondeu${r.c2?.lastAt ? "" : ""} e continua em ${r.para}. Não vai para D1 enquanto estiver conversando.` }); continue; }
    if (r.ap?.to && !r.ap.done) { out.push({ ...base, tipo: cont.has(r.id) ? "previsto" : "previsto", de: r.ap.from, para: r.ap.to, porque: r.ap.why || r.ap.note || "Segue a cadência." }); continue; }
    if (cont.has(r.id) || resHoje === "naoatendeu") { out.push({ ...base, tipo: "contato", de: r.para, para: r.para, porque: resHoje === "naoatendeu" ? "Ligou e não atendeu; a mensagem foi enviada. Fica em contato até o fim do dia." : "Já foi contatado hoje e ainda não respondeu." }); continue; }
    out.push({ ...base, tipo: "igual", de: r.para, para: r.para, porque: r.ap?.missing || "Ainda sem contato hoje." });
  }
  for (const i of fluxo.todos.filter((x) => x.novo && !x.encerrado)) {
    if (resp.has(i.id)) out.push({ id: i.id, name: i.name, tipo: "resp", de: "Novo lead", para: "Novo lead", porque: "Chegou e já respondeu a mensagem. Ligue." });
    else if (cont.has(i.id)) out.push({ id: i.id, name: i.name, tipo: "contato", de: "Novo lead", para: "Novo lead", porque: "Chegou e já foi contatado; aguardando resposta." });
    else out.push({ id: i.id, name: i.name, tipo: "igual", de: "Novo lead", para: "Novo lead", porque: "Chegou agora e ainda não foi contatado." });
  }
  return out;
}

function Linha({ m }: { m: Mud }) {
  const abrirFicha = useFicha();
  const muda = m.de !== m.para;
  return <li><button type="button" onClick={() => abrirFicha({ id: m.id, name: m.name })} className={cn("flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border px-3 py-2 text-left hover:brightness-95", TOM[m.tipo])}>
    <b className="min-w-[8rem] text-sm text-slate-900">{m.name}</b>
    {muda ? <span className="inline-flex items-center gap-1 text-[13px] font-bold text-slate-800">{m.de}<ArrowRight className="h-3.5 w-3.5 text-slate-500" />{m.para}</span> : <span className="text-[13px] font-semibold text-slate-600">{m.para}</span>}
    <span className="basis-full text-[12.5px] text-slate-600">{m.porque}</span>
  </button></li>;
}

/** Lead por lead: de onde saiu, para onde foi e por quê. Compacto: só o que mudou ou está para mudar fica à vista. */
export function MudancasTab({ rows, d }: { rows: Row[]; d: SdrData }) {
  const [verIguais, setVerIguais] = useState(false);
  const lista = montarMudancas(rows, d);
  const ordem: Tipo[] = ["feito", "previsto", "resp", "contato", "igual"];
  return <div className="mx-auto max-w-3xl space-y-4">
    <div><h2 className="text-lg font-extrabold text-slate-900">O que mudou, lead por lead</h2>
      <p className="text-sm text-slate-500">Clique num lead para abrir a ficha. “Do quê → para quê” e o motivo, sempre.</p></div>
    {ordem.map((t) => {
      const g = lista.filter((m) => m.tipo === t);
      if (t === "igual") return <section key={t}>
        <button type="button" className="text-sm font-bold text-slate-600 underline-offset-2 hover:underline" onClick={() => setVerIguais((v) => !v)}>{verIguais ? "Esconder" : "Mostrar"} {g.length} sem mudança</button>
        {verIguais && <ul className="mt-2 space-y-1.5">{g.map((m) => <Linha key={m.id} m={m} />)}</ul>}</section>;
      if (!g.length) return null;
      return <section key={t}>
        <h3 className="text-sm font-extrabold text-slate-800">{TITULO[t][0]} · {g.length}</h3>
        <p className="mb-1.5 text-xs text-slate-500">{TITULO[t][1]}</p>
        <ul className="space-y-1.5">{g.map((m) => <Linha key={m.id} m={m} />)}</ul>
      </section>;
    })}
    {!lista.length && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nada mudou ainda hoje.</p>}
  </div>;
}
