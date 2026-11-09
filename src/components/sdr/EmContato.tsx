import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MessageCircle, ThumbsUp, Hourglass, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Row, SdrData } from "@/pages/ComercialSdr";
import { Ajuda } from "./Ajuda";
import { BadgeLigacao, ConversaInline, Num } from "./AgendaTab";
import { useFicha } from "./LeadFicha";
import { montarFluxo, type Item } from "./fluxo";
import { useEspera, tempoUtil, quandoTxt, minUteis, type Esp } from "./espera";

type Cartao = { id: string; name: string; sub: string; texto: string | null; quando: number; quem: "lead" | "nos"; cortesia: boolean; visto: boolean };

/** Um lead: nome, o que foi dito por último e o que fazer. A conversa abre aqui mesmo, sem sair da lista. */
function Linha({ c, tempo, parado, aberto, onToggle, onVisto, onFicha }: { c: Cartao; tempo: string; parado?: boolean; aberto: boolean; onToggle: () => void; onVisto?: () => void; onFicha: () => void }) {
  const lead = c.quem === "lead";
  return <div className="border-b border-slate-100 px-4 py-3 last:border-b-0">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5"><b className="text-sm text-slate-900">{c.name}</b><BadgeLigacao leadId={c.id} />
          {parado && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800" title="Passou de um dia de expediente sem resposta dele">parado</span>}
          {c.sub && <span className="text-xs text-slate-500">{c.sub}</span>}</p>
        {c.texto && <p className={cn("mt-1 rounded-md border px-2.5 py-1 text-xs", lead ? (c.cortesia ? "border-slate-200 bg-slate-50 text-slate-700" : "border-blue-200 bg-blue-50 text-blue-900") : "border-slate-200 bg-white text-slate-600")}>
          <b>{lead ? `Ele respondeu ${quandoTxt(c.quando)}` : `Você falou ${quandoTxt(c.quando)}`}{tempo !== "agora" ? ` · há ${tempo} de expediente` : ""}:</b> “{c.texto.length > 140 ? `${c.texto.slice(0, 140)}…` : c.texto}”</p>}
        {!c.texto && <p className="mt-1 text-xs text-slate-500">{lead ? `Respondeu ${quandoTxt(c.quando)}.` : `Última mensagem sua ${quandoTxt(c.quando)}.`}</p>}
        {c.visto && <p className="mt-1 text-[11px] font-semibold text-emerald-700">✓ Você já viu a resposta dele</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" className="h-8" onClick={onToggle}>{aberto ? "Fechar conversa" : lead && !c.visto ? "Ver e responder" : "Ver conversa"}</Button>
        {onVisto && <Button size="sm" variant="outline" className="h-8" onClick={onVisto} title="Tira da lista de espera sem responder. Volta sozinho se ele escrever de novo.">Já vi</Button>}
        <Button size="sm" variant="ghost" className="h-8 text-slate-600" onClick={onFicha}>Ficha</Button>
      </div>
    </div>
    {aberto && <ConversaInline leadId={c.id} />}
  </div>;
}

const Grupo = ({ titulo, sub, ajuda, tone, right, children }: { titulo: string; sub: string; ajuda: React.ReactNode; tone?: string; right?: React.ReactNode; children: React.ReactNode }) =>
  <section className={cn("overflow-hidden rounded-xl border bg-white shadow-sm", tone || "border-slate-200")}>
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
      <div><h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">{titulo}<Ajuda titulo={titulo.split(" · ")[0]}>{ajuda}</Ajuda></h2><p className="text-xs text-slate-500">{sub}</p></div>{right}
    </header>{children}
  </section>;

/** Em contato: tudo o que está em conversa hoje, separado pelo que o Henrique precisa fazer. */
export function EmContatoPainel({ rows, d, tentei }: { rows: Row[]; d: SdrData; tentei: number }) {
  const esp = useEspera(d, rows);
  const qc = useQueryClient();
  const abrirFicha = useFicha();
  const [aberto, setAberto] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"agora" | "ok" | "lead" | null>(null);
  const [mostrarOk, setMostrarOk] = useState(false);
  const cfg = d.config, now = Date.now();
  const fluxo = montarFluxo(rows, d);
  const porId = new Map<string, Item>(fluxo.todos.map((i) => [i.id, i]));
  const sub = (id: string) => { const i = porId.get(id); return i ? [i.group, i.fat].filter(Boolean).join(" · ") : ""; };
  const toggle = (id: string) => setAberto((a) => (a === id ? null : id));

  async function jaVi(ids: string[]) {
    try {
      await apiPost("/api/comercial/sdr/visto", { leadIds: ids });
      qc.invalidateQueries({ queryKey: ["sdr-agenda"] });
      toast.success(ids.length > 1 ? `${ids.length} leads marcados como vistos.` : "Marcado como visto.", { description: "Volta sozinho se ele escrever de novo.", duration: 8000,
        action: { label: "Desfazer", onClick: async () => { try { await apiPost("/api/comercial/sdr/visto", { leadIds: ids, desfazer: true }); qc.invalidateQueries({ queryKey: ["sdr-agenda"] }); } catch { toast.error("Não foi possível desfazer."); } } } });
    } catch (e) { toast.error((e as Error).message || "Não foi possível marcar."); }
  }
  const dos = (e: Esp): Cartao => ({ id: e.id, name: e.name, sub: sub(e.id), texto: e.text, quando: e.at, quem: "lead", cortesia: e.cortesia && !e.importante, visto: false });
  const agora = esp.importantes.map(dos), oks = esp.cortesias.map(dos);

  // Quem está em conversa mas não espera resposta nossa: nós falamos por último (ou o lead escreveu e já marcamos "visto").
  const emEspera = new Set(esp.lista.map((e) => e.id));
  const vistos = esp.agenda?.vistos || {};
  const esperandoLead: Cartao[] = fluxo.respondeu.filter((i) => !emEspera.has(i.id)).map((i) => {
    const lead = i.ctx?.lastFrom === "lead" || !!i.chegou?.lastIn && (!i.chegou.lastOut || i.chegou.lastIn.at > i.chegou.lastOut.at);
    const quando = Date.parse((lead ? i.chegou?.lastIn?.at : i.chegou?.lastOut?.at) || i.ctx?.lastAt || "") || 0;
    return { id: i.id, name: i.name, sub: sub(i.id), texto: (lead ? i.chegou?.lastIn?.text : i.chegou?.lastOut?.text) ?? null, quando, quem: (lead ? "lead" : "nos") as "lead" | "nos", cortesia: false, visto: lead && !!vistos[i.id] };
  }).filter((c) => c.quando).sort((a, b) => a.quando - b.quando); // mais parado primeiro: é quem precisa de empurrão

  const jornada = (() => { const [a, b] = cfg.ini.split(":").map(Number), [c, e] = cfg.fim.split(":").map(Number); return Math.max(60, (c * 60 + (e || 0)) - (a * 60 + (b || 0))); })();
  const parado = (c: Cartao) => c.quem === "nos" && minUteis(c.quando, now, cfg.ini, cfg.fim, cfg.dias) >= jornada;
  const T = (c: Cartao) => tempoUtil(cfg, c.quando, now);
  const verAgora = !filtro || filtro === "agora", verOk = !filtro || filtro === "ok", verLead = !filtro || filtro === "lead";
  const nada = !agora.length && !oks.length && !esperandoLead.length;

  return <div className="space-y-4">
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
      <b className="text-slate-900">Aqui ficam os leads que já estão conversando.</b> O que está em vermelho precisa de você agora; o resto você acompanha ao longo do dia.
      <Ajuda titulo="Em contato">
        <p>Quem responde sai da fila de ligações e vem para cá. Enquanto ele conversa, <b>não</b> entra na cadência D1–D7.</p>
        <p>O tempo é contado só no <b>expediente</b> ({cfg.ini} às {cfg.fim}, dias úteis): sábado e domingo não viram atraso.</p>
        <p><b>Já vi</b> tira o lead da espera sem responder. Se ele escrever de novo, volta sozinho.</p>
        <p><b>Ficha</b> abre o perfil completo do lead (o que ele preencheu, telefone, etapa no CRM).</p>
      </Ajuda>
    </div>

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Num n={agora.length} t="Responda agora" ativo={filtro === "agora"} onClick={() => setFiltro(filtro === "agora" ? null : "agora")} icon={MessageCircle} tone={agora.length ? "border-red-300 bg-red-50 text-red-900" : "border-slate-200 bg-white text-slate-700"} help="O lead escreveu por último e nenhuma pessoa respondeu ainda. Clique para ver só esses." />
      <Num n={oks.length} t="Só um “ok”" ativo={filtro === "ok"} onClick={() => setFiltro(filtro === "ok" ? null : "ok")} icon={ThumbsUp} tone="border-slate-200 bg-white text-slate-700" help="Respostas curtas (“ok”, “obrigado”) a algo que não era uma pergunta. Vale uma olhada rápida; use “Já vi” para limpar." />
      <Num n={esperandoLead.length} t="Esperando o lead" ativo={filtro === "lead"} onClick={() => setFiltro(filtro === "lead" ? null : "lead")} icon={Hourglass} tone="border-blue-200 bg-blue-50 text-blue-900" help="Você falou por último e ele ainda não respondeu. Quem passou de um dia de expediente fica marcado como “parado”." />
      <Num n={tentei} t="Tentei falar" ativo={false} onClick={() => document.getElementById("tentei-falar")?.scrollIntoView({ behavior: "smooth", block: "start" })} icon={Hourglass} tone="border-slate-200 bg-white text-slate-700" help="Ligou e mandou mensagem hoje, mas ele ainda não respondeu. Fica na seção abaixo até o fim do dia." />
    </div>
    {filtro && <p className="text-sm text-slate-600">Mostrando só um grupo. <button type="button" className="font-semibold text-blue-700 underline" onClick={() => setFiltro(null)}>Mostrar tudo</button></p>}

    {nada && <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Ninguém em conversa agora. Quando um lead responder, ele aparece aqui.</div>}

    {verAgora && agora.length > 0 && <Grupo titulo={`Responda agora · ${agora.length}`} tone="border-red-200" sub="Escreveram por último e ninguém respondeu. Os mais recentes primeiro."
      ajuda={<><p>Esses leads mandaram mensagem e ainda não tiveram resposta de uma pessoa (a mensagem automática do sistema não conta).</p><p>Clique em <b>Ver e responder</b> para abrir a conversa aqui mesmo.</p></>}>
      {agora.map((c) => <Linha key={c.id} c={c} tempo={T(c)} aberto={aberto === c.id} onToggle={() => toggle(c.id)} onVisto={() => jaVi([c.id])} onFicha={() => abrirFicha({ id: c.id, name: c.name })} />)}
    </Grupo>}

    {verOk && oks.length > 0 && <Grupo titulo={`Só um “ok” · ${oks.length}`} sub="Respostas curtas. Confira se não era resposta a algo que você perguntou."
      ajuda={<><p>“Ok”, “obrigado”, “👍” e os botões de horário. Se a sua última mensagem foi uma pergunta (“posso te ligar?”), o “ok” vai para <b>Responda agora</b>, nunca fica escondido aqui.</p></>}
      right={<div className="flex gap-1.5"><Button size="sm" variant="ghost" className="h-8 text-slate-600" onClick={() => setMostrarOk((m) => !m)}>{mostrarOk ? "Esconder" : "Mostrar"}<ChevronDown className={cn("ml-1 h-3.5 w-3.5 transition", mostrarOk && "rotate-180")} /></Button><Button size="sm" variant="outline" className="h-8" onClick={() => jaVi(oks.map((c) => c.id))} title="Marca só os leads desta caixa (só “ok”). Dá para desfazer.">Já vi os {oks.length} “ok”</Button></div>}>
      {(mostrarOk || filtro === "ok") ? oks.map((c) => <Linha key={c.id} c={c} tempo={T(c)} aberto={aberto === c.id} onToggle={() => toggle(c.id)} onVisto={() => jaVi([c.id])} onFicha={() => abrirFicha({ id: c.id, name: c.name })} />)
        : <p className="px-4 py-2.5 text-xs text-slate-500">{oks.map((c) => `${c.name} “${c.texto}”`).slice(0, 4).join(" · ")}{oks.length > 4 ? ` · +${oks.length - 4}` : ""}</p>}
    </Grupo>}

    {verLead && esperandoLead.length > 0 && <Grupo titulo={`Esperando o lead · ${esperandoLead.length}`} sub="Você falou por último. Os mais parados primeiro: são os que merecem um empurrão hoje."
      ajuda={<><p>Conversas em andamento em que a bola está com o lead. O tempo conta só no expediente.</p><p><b>Parado</b> = mais de um dia de expediente sem ele responder. Vale uma nova tentativa (ligação ou conteúdo) ou deixar a cadência seguir.</p></>}>
      {esperandoLead.map((c) => <Linha key={c.id} c={c} tempo={T(c)} parado={parado(c)} aberto={aberto === c.id} onToggle={() => toggle(c.id)} onVisto={undefined} onFicha={() => abrirFicha({ id: c.id, name: c.name })} />)}
    </Grupo>}
  </div>;
}
