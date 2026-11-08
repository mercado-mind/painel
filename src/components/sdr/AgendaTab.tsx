import { Fragment, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MessageCircle, PhoneCall, PhoneOff, Clock, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { apiPatch, apiPost, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useFicha, useConversa, Bolha } from "./LeadFicha";
import { Composer } from "./LeadAcoes";
import { Ajuda } from "./Ajuda";
import { horariosDisponiveis, horaCurta, diaCurto } from "./fluxo";

type Item = { id: number; lead_id: string; lead_name: string | null; at: string; status: string; source: string; note: string | null; remind30_at: string | null; remind5_at: string | null; calling_at: string | null; remind_error: string | null;
  lead?: { name: string; createdAt: string; phone: string | null; revenue: string | null; perfil?: { label: string; value: string }[] } | null; duplicado?: boolean; approx?: boolean; conversa?: { direction: string | null; lastInboundAt: string | null; lastOutboundAt: string | null; lastText: string | null; lastOutText?: string | null; janelaAberta?: boolean } | null; history?: { at: string; by: string; action: string; from?: string | null; to?: string | null; note?: string | null }[] };
const ACAO: Record<string, string> = { confirmada: "Horário confirmado", criada: "Marcada", remarcada: "Remarcada", "substituída": "Substituída por outra", feita: "Feita", nao_atendeu: "Não atendeu", cancelada: "Cancelada", agendada: "Reaberta" };
const ddmm = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
const day = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
const count = (ms: number) => { const a = Math.abs(ms) / 1000, h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = Math.floor(a % 60); return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; };
const toLocalInput = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 16);

/** Há quanto tempo o lead está esperando resposta (só quando ele falou por último). */
const esperaMs = (i: Item, now: number, vistos?: Record<string, string>) => i.conversa?.direction === "lead" && i.conversa.lastInboundAt && !(vistos?.[i.lead_id] && Date.parse(vistos[i.lead_id]) >= Date.parse(i.conversa.lastInboundAt)) ? now - Date.parse(i.conversa.lastInboundAt) : null;
const faz = (ms: number) => { const m = Math.max(0, Math.floor(ms / 60_000)); return m < 1 ? "agora" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };

/** Conversa do WhatsApp dentro da própria linha da agenda: o Henrique vê o que o lead escreveu e responde sem sair daqui. */
export function ConversaInline({ leadId }: { leadId: string }) {
  const { entry, loading } = useConversa(leadId);
  const ref = useRef<HTMLDivElement>(null);
  const msgs = entry ? [...entry.items].sort((a, b) => a.at.localeCompare(b.at)) : [];
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest" }); }, [msgs.length]);
  return <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
    <p className="mb-2 text-[11px] text-slate-500">Conversa do WhatsApp · atualiza sozinha{loading && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" />}</p>
    <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">{msgs.length ? msgs.map((m, k) => <Bolha key={k} m={m} />) : !loading && <p className="text-sm text-slate-500">Ainda não há mensagens com este lead.</p>}<div ref={ref} /></div>
    <Composer leadId={leadId} items={entry?.items || []} />
  </div>;
}

// Fora do componente principal: se fossem criados dentro dele, o relógio de 1 s os recriaria e fecharia a conversa aberta.
const Box = ({ title, sub, tone, ajuda, children }: { title: string; sub?: string; tone?: string; ajuda?: React.ReactNode; children: React.ReactNode }) =>
  <section className={cn("overflow-hidden rounded-xl border bg-white shadow-sm", tone || "border-slate-200")}><header className="border-b border-slate-100 px-4 py-2.5"><h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">{title}{ajuda && <Ajuda titulo={title.split(" · ")[0]}>{ajuda}</Ajuda>}</h2>{sub && <p className="text-xs text-slate-500">{sub}</p>}</header>{children}</section>;
export const Num = ({ n, t, tone, icon: Icon, help, ativo, onClick }: { n: number; t: string; tone: string; icon: typeof Clock; help: string; ativo?: boolean; onClick?: () => void }) =>
  <div role="button" tabIndex={0} aria-pressed={!!ativo} onClick={onClick} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClick?.()} className={cn("flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 shadow-sm transition hover:shadow-md", tone, ativo && "ring-2 ring-blue-500")}><Icon className="h-5 w-5 shrink-0 opacity-70" /><div className="min-w-0"><p className="text-2xl font-extrabold leading-none tabular-nums">{n}</p><p className="mt-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide opacity-80">{t}<Ajuda titulo={t}>{help}</Ajuda></p></div></div>;

/** Ligação aberta de cada lead (mesma consulta da aba Agenda, então não pesa): usada para marcar "ligação marcada" em qualquer lista. */
export function useLigacoes() {
  const q = useQuery<{ items: Item[] }>({ queryKey: ["sdr-agenda"], queryFn: () => apiRequest("/api/comercial/sdr/agenda", { noCache: true }) as Promise<{ items: Item[] }>, refetchInterval: 30_000, retry: false, refetchOnWindowFocus: false });
  const map = new Map<string, Item>();
  for (const i of q.data?.items || []) if (i.status === "agendada" && (!map.has(i.lead_id) || i.at < map.get(i.lead_id)!.at)) map.set(i.lead_id, i);
  return map;
}
/** Etiqueta "Ligação marcada hoje 15:00": mostra que o lead já agendou, em qualquer lista. */
export function BadgeLigacao({ leadId, className }: { leadId: string; className?: string }) {
  const i = useLigacoes().get(leadId);
  if (!i) return null;
  const hoje = day(Date.now()) === day(Date.parse(i.at)), late = Date.parse(i.at) < Date.now() - 10 * 60_000;
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", late ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800", className)} title={i.source === "lead_botao" ? "O próprio lead escolheu este horário" : "Marcada pelo Henrique"}><PhoneCall className="h-3 w-3" />Ligação {late ? "atrasada" : "marcada"} {hoje ? "hoje" : dia(i.at)} {hhmm(i.at)}</span>;
}

/** Agenda de ligações do Henrique: o que ligar agora, hoje e nos próximos dias, com os lembretes. */
export function AgendaTab() {
  const qc = useQueryClient();
  const abrirFicha = useFicha();
  const q = useQuery<{ items: Item[] }>({ queryKey: ["sdr-agenda"], queryFn: () => apiRequest("/api/comercial/sdr/agenda", { noCache: true }) as Promise<{ items: Item[] }>, refetchInterval: 30_000, retry: false, refetchOnWindowFocus: false });
  const rev = useQuery<{ items: { leadId: string; name: string; revenue: string | null }[] }>({ queryKey: ["sdr-revisao"], queryFn: () => apiRequest("/api/comercial/sdr/revisao", { noCache: true }) as Promise<any>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: false });
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const [busy, setBusy] = useState<number | null>(null);
  const [remarcar, setRemarcar] = useState<{ id: number; v: string } | null>(null);
  const now = Date.now(), hoje = day(now);
  const items = q.data?.items || [];
  const vistos = (q.data as { vistos?: Record<string, string> } | undefined)?.vistos;
  const [filtro, setFiltro] = useState<null | "atrasadas" | "30" | "hoje" | "esperando" | "feitas">(null);
  const visiveis = items.filter((i) => i.status !== "remarcada"); // as trocadas ficam só no histórico da nova ligação
  const abertas = visiveis.filter((i) => i.status === "agendada");
  const atrasadas = abertas.filter((i) => Date.parse(i.at) < now - 10 * 60_000);
  const deHoje = abertas.filter((i) => day(Date.parse(i.at)) === hoje && !atrasadas.includes(i));
  const proximas = abertas.filter((i) => day(Date.parse(i.at)) > hoje);
  const feitas = visiveis.filter((i) => day(Date.parse(i.at)) === hoje && i.status !== "agendada");
  const proxima = [...atrasadas, ...deHoje][0];

  /** Executa a ação, mostra o resultado na hora (troca a linha pelo que o servidor devolveu) e confirma lendo a agenda de novo. Devolve se deu certo. */
  async function act(i: Item, fn: () => Promise<unknown>, ok: string): Promise<boolean> {
    setBusy(i.id);
    try {
      const out = await fn() as { item?: Item } | undefined;
      if (out?.item) qc.setQueryData<{ items: Item[] }>(["sdr-agenda"], (old) => old ? { ...old, items: old.items.map((x) => x.id === i.id ? { ...x, ...out.item } : x) } : old);
      toast.success(ok); qc.invalidateQueries({ queryKey: ["sdr-agenda"] }); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); return true;
    } catch (e) { toast.error((e as Error).message || "Não foi possível concluir. Nada foi alterado."); return false; } finally { setBusy(null); }
  }
  const [historico, setHistorico] = useState<number | null>(null);
  const [aberto, setAberto] = useState<number | null>(null); // linha com a conversa aberta
  const slots = horariosDisponiveis(now);
  const row = (i: Item) => {
    const ms = Date.parse(i.at) - now, late = ms < -10 * 60_000, soon = ms >= 0 && ms < 10 * 60_000, esp = esperaMs(i, now, vistos);
    return <article className={cn("space-y-3 border-b border-slate-100 px-4 py-4 text-[13px] last:border-0", late && "bg-red-50/60", soon && "bg-amber-50/60")}>
      <div className="flex items-start gap-3 sm:gap-4">
        <div className={cn("w-[84px] shrink-0 rounded-xl border py-2 text-center", late ? "border-red-200 bg-red-50" : soon ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50")}>
          <b className="block text-xl tabular-nums leading-none">{hhmm(i.at)}</b>
          <span className="mt-1 block text-[11px] font-medium text-slate-500">{day(Date.parse(i.at)) === hoje ? (ms >= 0 ? `em ${count(ms)}` : `há ${count(ms)}`) : dia(i.at)}</span>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button type="button" className="text-left text-base font-extrabold text-slate-900 hover:text-blue-700 hover:underline" title="Ver a conversa do WhatsApp deste lead" onClick={() => setAberto(aberto === i.id ? null : i.id)}>{i.lead_name || "Lead"}</button>
            {esp !== null && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700" title="O lead escreveu por último e ainda não foi respondido">respondeu há {faz(esp)} · esperando você</span>}
            {i.source === "lead_botao" ? <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">o lead escolheu</span> : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">marcada pelo Henrique</span>}
            {i.approx && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800" title="O lead escolheu só o período (ex.: à tarde). O horário mostrado é uma estimativa e NENHUM aviso automático sai até você confirmar a hora.">horário aproximado · confirme</span>}
            {i.duplicado && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800" title="A mesma pessoa tem outro cadastro com ligação aberta. Ao marcar uma, a outra é trocada.">cadastro duplicado</span>}
          </div>
          {i.lead && <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {i.lead.phone && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold tabular-nums text-slate-700">{i.lead.phone}</span>}
            {i.lead.revenue && <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800">{i.lead.revenue}</span>}
            {(i.lead.perfil || []).map((f) => <span key={f.label} className="rounded-md bg-slate-50 px-1.5 py-0.5 text-slate-600" title={f.label}><span className="text-slate-400">{f.label}:</span> {f.value}</span>)}
            <span className="text-slate-400">cadastro {ddmm(i.lead.createdAt)}</span>
          </div>}
          {i.conversa?.lastText && <p className={cn("rounded-lg border px-2.5 py-1.5 text-xs", esp !== null ? "border-red-200 bg-red-50 text-red-900" : "border-slate-200 bg-slate-50 text-slate-600")}><span className="font-semibold">Última mensagem do lead:</span> “{i.conversa.lastText}”</p>}
          {i.approx && i.status === "agendada" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 px-2.5 py-1.5 text-xs text-violet-900"><span>O lead escolheu só o período. Confirmar fixa esta hora: aí o painel manda “te ligo em 30 min”, “em 5 min” e “já tô ligando”, e o alarme toca para você.</span><Button size="sm" className="h-7 bg-violet-600 px-2.5 hover:bg-violet-700" disabled={busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { confirmar: true }), `Confirmado para ${hhmm(i.at)}. Os avisos saem sozinhos.`)}>Confirmar {hhmm(i.at)}</Button><span>ou use <b>Remarcar</b> para outra hora.</span></div>}
          <p className="text-xs text-slate-500">{i.note || ""} {i.remind_error ? <span className="font-semibold text-red-700" title={i.remind_error}>✗ avisos automáticos NÃO saíram: {/24 h|janela/i.test(i.remind_error) ? "janela de 24 h do WhatsApp fechada (o lead não escreveu nas últimas 24 h). Ligue na hora combinada." : i.remind_error}</span> : <><span className={cn("ml-1", i.remind30_at ? "text-emerald-700" : "text-slate-400")}>{i.remind30_at ? "✓" : "○"} aviso 30 min</span> <span className={cn(i.remind5_at ? "text-emerald-700" : "text-slate-400")}>{i.remind5_at ? "✓" : "○"} aviso 5 min</span> <span className={cn(i.calling_at ? "text-emerald-700" : "text-slate-400")}>{i.calling_at ? "✓" : "○"} "tô ligando"</span></>}{!i.remind_error && i.conversa && i.conversa.janelaAberta === false && i.status === "agendada" && !i.approx && <span className="ml-1 text-amber-700" title="O WhatsApp só entrega texto livre até 24 h depois da última mensagem do lead.">⚠ janela de 24 h fechada: os avisos automáticos podem não sair</span>}</p>
        </div>
        <div className="hidden shrink-0 sm:block"><Button size="sm" className="h-10 rounded-xl bg-emerald-600 px-5 font-bold shadow-sm hover:bg-emerald-700" title="Abre a ficha com telefone, perfil e conversa" onClick={() => abrirFicha({ id: i.lead_id, name: i.lead_name || "Lead" })}><PhoneCall className="mr-1.5 h-4 w-4" />Ligar</Button></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:pl-[100px]">
        <span className="sm:hidden"><Button size="sm" className="h-10 rounded-xl bg-emerald-600 px-5 font-bold shadow-sm hover:bg-emerald-700" title="Abre a ficha com telefone, perfil e conversa" onClick={() => abrirFicha({ id: i.lead_id, name: i.lead_name || "Lead" })}><PhoneCall className="mr-1.5 h-4 w-4" />Ligar</Button></span>
        <Button size="sm" variant="ghost" className="h-9 rounded-xl bg-blue-50 px-3 font-semibold text-blue-800 hover:bg-blue-100" title="Ler e responder a conversa do WhatsApp aqui mesmo" onClick={() => setAberto(aberto === i.id ? null : i.id)}><MessageCircle className="mr-1 h-4 w-4" />{aberto === i.id ? "Fechar conversa" : "Ver conversa"}</Button>
        {esp !== null && <Button size="sm" variant="ghost" className="h-9 rounded-xl px-3 font-semibold text-slate-600 hover:bg-slate-100" title="Li a mensagem e não precisa de resposta. Volta sozinho se ele escrever de novo." onClick={() => jaVi(i)}>Já vi</Button>}
                
          <Button size="sm" variant="ghost" className="h-9 rounded-xl bg-emerald-50 px-3 font-semibold text-emerald-800 hover:bg-emerald-100" title="Conversei com o lead: tira da lista" disabled={busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { status: "feita" }), "Ligação feita.")}><CheckCircle2 className="mr-1 h-4 w-4" />Já liguei</Button>
          <Button size="sm" variant="ghost" className="h-9 rounded-xl bg-amber-50 px-3 font-semibold text-amber-800 hover:bg-amber-100" title="Liguei e ninguém atendeu: registra a tentativa" disabled={busy === i.id} onClick={() => act(i, async () => { await apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { status: "nao_atendeu" }); await apiPost("/api/comercial/sdr/resultado", { leadId: i.lead_id, result: "naoatendeu", reason: null }); }, "Registrado: não atendeu.")}><PhoneOff className="mr-1 h-4 w-4" />Não atendeu</Button>
          <Button size="sm" variant="ghost" className="h-9 rounded-xl bg-slate-100 px-3 font-semibold text-slate-700 hover:bg-slate-200" title="Escolher outro horário" onClick={() => setRemarcar(remarcar?.id === i.id ? null : { id: i.id, v: toLocalInput(Date.parse(i.at)) })}><CalendarClock className="mr-1 h-4 w-4" />Remarcar</Button>
          <Button size="sm" variant="ghost" className="h-9 rounded-xl px-3 text-red-700 hover:bg-red-50" title="O lead desistiu ou a ligação não é mais necessária" disabled={busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { status: "cancelada" }), "Ligação cancelada.")}>Cancelar</Button>
        
        {i.status !== "agendada" && <span className="text-xs font-semibold text-slate-500">{({ feita: "Feita", nao_atendeu: "Não atendeu", cancelada: "Cancelada", remarcada: "Remarcada" } as Record<string, string>)[i.status] || i.status}</span>}
      </div>
      <div className="sm:pl-[100px]">
        {remarcar?.id === i.id && <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          {([["Hoje", slots.hoje], [diaCurto(slots.proximoDia), slots.proximo]] as [string, number[]][]).filter(([, l]) => l.length).map(([t, l]) => <div key={t} className="flex flex-wrap items-center gap-1.5"><span className="w-28 text-[11px] font-semibold capitalize text-slate-500">{t}</span>
            {l.map((x) => <Button key={x} size="sm" variant="outline" className="h-8 px-2.5 tabular-nums" disabled={busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { at: new Date(x).toISOString() }), `Ligação remarcada para ${diaCurto(x)} às ${horaCurta(x)}.`).then((ok) => ok && setRemarcar(null))}>{horaCurta(x)}</Button>)}</div>)}
          <div className="flex flex-wrap items-center gap-2"><span className="w-28 text-[11px] font-semibold text-slate-500">Outro horário</span><input type="datetime-local" aria-label="Novo horário" value={remarcar.v} min={toLocalInput(now)} onChange={(e) => setRemarcar({ id: i.id, v: e.target.value })} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm" />
            <Button size="sm" className="h-8" disabled={!remarcar.v || busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { at: new Date(Date.parse(`${remarcar.v}:00-03:00`)).toISOString() }), "Ligação remarcada.").then((ok) => ok && setRemarcar(null))}>Salvar</Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => setRemarcar(null)}>Fechar</Button></div></div>}
        {aberto === i.id && <ConversaInline leadId={i.lead_id} />}
        {(i.history?.length || 0) > 1 && <button type="button" className="mt-1 text-[11px] font-semibold text-blue-700 hover:underline" onClick={() => setHistorico(historico === i.id ? null : i.id)}>{historico === i.id ? "Esconder histórico" : `Ver histórico (${i.history!.length})`}</button>}
        {historico === i.id && <ul className="mt-1 space-y-0.5 rounded-md bg-slate-50 p-2 text-[11px] text-slate-600">{i.history!.map((h, k) => <li key={k}><b>{ddmm(h.at)}</b> · {ACAO[h.action] || h.action}{h.from && h.to ? ` de ${ddmm(h.from)} para ${ddmm(h.to)}` : h.to ? ` para ${ddmm(h.to)}` : ""} · {h.by}{h.note ? ` · ${h.note}` : ""}</li>)}</ul>}
      </div>
    </article>;
  };

  if (q.isLoading) return <div className="flex min-h-[160px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  const em30 = abertas.filter((i) => { const ms = Date.parse(i.at) - now; return ms >= -10 * 60_000 && ms <= 30 * 60_000; });
  const esperando = abertas.filter((i) => esperaMs(i, now, vistos) !== null);
  const listaFiltro = filtro === "atrasadas" ? atrasadas : filtro === "30" ? em30 : filtro === "hoje" ? deHoje : filtro === "esperando" ? esperando : filtro === "feitas" ? feitas : [];
  async function jaVi(i: Item) { try { await apiPost("/api/comercial/sdr/visto", { leadId: i.lead_id }); toast.success("Marcado como visto. Volta sozinho se ele escrever de novo."); qc.invalidateQueries({ queryKey: ["sdr-agenda"] }); } catch (e) { toast.error((e as Error).message || "Não foi possível marcar."); } }
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
      <Num n={atrasadas.length} t="Atrasadas" ativo={filtro === "atrasadas"} onClick={() => setFiltro(filtro === "atrasadas" ? null : "atrasadas")} icon={Clock} tone={atrasadas.length ? "border-red-300 bg-red-50 text-red-900" : "border-slate-200 bg-white text-slate-700"} help="Ligações que passaram mais de 10 minutos do horário combinado e continuam abertas. Ligue, remarque ou cancele." />
      <Num n={em30.length} t="Nos próx. 30 min" ativo={filtro === "30"} onClick={() => setFiltro(filtro === "30" ? null : "30")} icon={PhoneCall} tone={em30.length ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-700"} help="O que está para acontecer já. Deixe estas por perto e com a ficha aberta." />
      <Num n={deHoje.length} t="Resto de hoje" ativo={filtro === "hoje"} onClick={() => setFiltro(filtro === "hoje" ? null : "hoje")} icon={CalendarClock} tone="border-blue-200 bg-blue-50 text-blue-900" help="Todas as ligações marcadas para hoje que ainda não aconteceram, em ordem de horário." />
      <Num n={esperando.length} t="Esperando resposta" ativo={filtro === "esperando"} onClick={() => setFiltro(filtro === "esperando" ? null : "esperando")} icon={MessageCircle} tone={esperando.length ? "border-red-300 bg-red-50 text-red-900" : "border-slate-200 bg-white text-slate-700"} help="Leads com ligação marcada que escreveram por último e ainda não foram respondidos. Clique no nome para ler e responder." />
      <Num n={feitas.length} t="Resolvidas hoje" ativo={filtro === "feitas"} onClick={() => setFiltro(filtro === "feitas" ? null : "feitas")} icon={CheckCircle2} tone="border-emerald-200 bg-emerald-50 text-emerald-900" help="Ligações de hoje que você já marcou como feitas, sem resposta ou canceladas." />
    </div>
    {proxima ? <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4", Date.parse(proxima.at) < now - 10 * 60_000 ? "border-red-300 bg-red-50" : "border-blue-200 bg-blue-50")}>
      <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Próxima ligação</p><p className="text-lg font-extrabold">{proxima.lead_name || "Lead"} · {hhmm(proxima.at)}</p></div>
      <div className="text-2xl font-extrabold tabular-nums">{Date.parse(proxima.at) >= now ? `em ${count(Date.parse(proxima.at) - now)}` : `atrasada ${count(Date.parse(proxima.at) - now)}`}</div>
      <Button onClick={() => abrirFicha({ id: proxima.lead_id, name: proxima.lead_name || "Lead" })}>Abrir ficha e ligar</Button>
    </div> : <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nenhuma ligação marcada para agora. Os horários que os leads escolhem pelos botões entram aqui sozinhos, e você também marca pela ficha do lead.</div>}
    {filtro && <Box title={`Filtro: ${({ atrasadas: "atrasadas", "30": "nos próximos 30 min", hoje: "resto de hoje", esperando: "esperando resposta", feitas: "resolvidas hoje" })[filtro]} · ${listaFiltro.length}`} sub="Clique de novo no contador para voltar à lista completa." tone="border-blue-300">{listaFiltro.length ? listaFiltro.map((i) => <Fragment key={i.id}>{row(i)}</Fragment>) : <p className="p-4 text-sm text-slate-500">Nenhuma ligação nesse filtro agora.</p>}<div className="border-t border-slate-100 p-2"><Button size="sm" variant="ghost" onClick={() => setFiltro(null)}>Limpar filtro</Button></div></Box>}
    {!filtro && <>
    {atrasadas.length > 0 && <Box title={`Atrasadas · ${atrasadas.length}`} sub="Passaram do horário combinado e ainda estão abertas. Ligue ou remarque." tone="border-red-300">{atrasadas.map((i) => <Fragment key={i.id}>{row(i)}</Fragment>)}</Box>}
    <Box title={`Hoje · ${deHoje.length}`} ajuda={<><p><b>Ligar</b>: abre a ficha com telefone, perfil e conversa.</p><p><b>Já liguei</b>: conversou com o lead, sai da lista.</p><p><b>Não atendeu</b>: registra a tentativa e segue a cadência.</p><p><b>Remarcar</b>: escolha outro horário em um clique. O lead recebe o aviso do novo horário.</p><p><b>Cancelar</b>: o lead desistiu.</p></>} sub={'Em ordem de horário. Lembretes de 30 min, 5 min e "já tô te ligando" saem sozinhos. Clique no nome para ver a conversa.'}>{deHoje.length ? deHoje.map((i) => <Fragment key={i.id}>{row(i)}</Fragment>) : <p className="p-4 text-sm text-slate-500">Sem ligações marcadas para o resto de hoje.</p>}</Box>
    {proximas.length > 0 && <Box title={`Próximos dias · ${proximas.length}`}>{proximas.map((i, k) => <div key={i.id}>{(k === 0 || day(Date.parse(proximas[k - 1].at)) !== day(Date.parse(i.at))) && <p className="border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs font-bold capitalize text-slate-600">{dia(i.at)} · {proximas.filter((x) => day(Date.parse(x.at)) === day(Date.parse(i.at))).length} ligação(ões)</p>}{row(i)}</div>)}</Box>}
    {feitas.length > 0 && <Box title={`Já resolvidas hoje · ${feitas.length}`}>{feitas.map((i) => <Fragment key={i.id}>{row(i)}</Fragment>)}</Box>}
    </>}
    <Box title={`Voltar para a cadência? · ${rev.data?.items.length || 0}`} sub="Leads que ficaram de molho 15 dias depois do D7. Abra a ficha e decida: entrar de novo na cadência D1–D7, manter de molho ou não contatar mais.">
      {rev.data?.items.length ? rev.data.items.map((l) => <div key={l.leadId} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-[13px] last:border-0"><span><b>{l.name}</b> <span className="text-slate-500">{l.revenue || ""}</span></span><Button size="sm" variant="outline" className="h-8" onClick={() => abrirFicha({ id: l.leadId, name: l.name })}>Decidir na ficha</Button></div>)
        : <p className="p-4 text-sm text-slate-500">Ninguém esperando decisão agora.</p>}
    </Box>
  </div>;
}
