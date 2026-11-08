import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiPatch, apiPost, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useFicha } from "./LeadFicha";
import { horariosDisponiveis, horaCurta, diaCurto } from "./fluxo";

type Item = { id: number; lead_id: string; lead_name: string | null; at: string; status: string; source: string; note: string | null; remind30_at: string | null; remind5_at: string | null; calling_at: string | null; remind_error: string | null;
  lead?: { name: string; createdAt: string; phone: string | null; revenue: string | null } | null; duplicado?: boolean; history?: { at: string; by: string; action: string; from?: string | null; to?: string | null; note?: string | null }[] };
const ACAO: Record<string, string> = { criada: "Marcada", remarcada: "Remarcada", "substituída": "Substituída por outra", feita: "Feita", nao_atendeu: "Não atendeu", cancelada: "Cancelada", agendada: "Reaberta" };
const ddmm = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
const day = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
const count = (ms: number) => { const a = Math.abs(ms) / 1000, h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = Math.floor(a % 60); return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; };
const toLocalInput = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 16);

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
  const slots = horariosDisponiveis(now);
  const Row = ({ i }: { i: Item }) => {
    const ms = Date.parse(i.at) - now, late = ms < -10 * 60_000, soon = ms >= 0 && ms < 10 * 60_000;
    return <div className={cn("grid gap-2 border-b border-slate-100 px-4 py-3 text-[13px] last:border-0 md:grid-cols-[96px_minmax(0,1fr)_auto] md:items-center", late && "bg-red-50/70", soon && "bg-amber-50/70")}>
      <div><b className="text-base tabular-nums">{hhmm(i.at)}</b><div className="text-xs text-slate-500">{day(Date.parse(i.at)) === hoje ? (ms >= 0 ? `em ${count(ms)}` : `há ${count(ms)}`) : dia(i.at)}</div></div>
      <div className="min-w-0">
        <p className="truncate font-semibold">{i.lead_name || "Lead"} {i.source === "lead_botao" ? <span className="ml-1 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">o lead escolheu</span> : <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">marcada pelo Henrique</span>}{i.duplicado && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800" title="A mesma pessoa tem outro cadastro com ligação aberta. Ao marcar uma, a outra é trocada.">cadastro duplicado</span>}</p>
        {i.lead && <p className="text-[11px] text-slate-500">{i.lead.phone ? `${i.lead.phone} · ` : ""}{i.lead.revenue ? `${i.lead.revenue} · ` : ""}cadastro de {ddmm(i.lead.createdAt)}</p>}
        <p className="text-xs text-slate-500">{i.note || ""} <span className={cn("ml-1", i.remind30_at ? "text-emerald-700" : "text-slate-400")}>{i.remind30_at ? "✓" : "○"} 30 min</span> <span className={cn(i.remind5_at ? "text-emerald-700" : "text-slate-400")}>{i.remind5_at ? "✓" : "○"} 5 min</span> <span className={cn(i.calling_at ? "text-emerald-700" : "text-slate-400")}>{i.calling_at ? "✓" : "○"} "tô ligando"</span>{i.remind_error && <span className="text-red-700"> · {i.remind_error}</span>}</p>
        {remarcar?.id === i.id && <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          {([["Hoje", slots.hoje], [diaCurto(slots.proximoDia), slots.proximo]] as [string, number[]][]).filter(([, l]) => l.length).map(([t, l]) => <div key={t} className="flex flex-wrap items-center gap-1.5"><span className="w-28 text-[11px] font-semibold capitalize text-slate-500">{t}</span>
            {l.map((x) => <Button key={x} size="sm" variant="outline" className="h-8 px-2.5 tabular-nums" disabled={busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { at: new Date(x).toISOString() }), `Ligação remarcada para ${diaCurto(x)} às ${horaCurta(x)}.`).then((ok) => ok && setRemarcar(null))}>{horaCurta(x)}</Button>)}</div>)}
          <div className="flex flex-wrap items-center gap-2"><span className="w-28 text-[11px] font-semibold text-slate-500">Outro horário</span><input type="datetime-local" aria-label="Novo horário" value={remarcar.v} min={toLocalInput(now)} onChange={(e) => setRemarcar({ id: i.id, v: e.target.value })} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm" />
            <Button size="sm" className="h-8" disabled={!remarcar.v || busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { at: new Date(Date.parse(`${remarcar.v}:00-03:00`)).toISOString() }), "Ligação remarcada.").then((ok) => ok && setRemarcar(null))}>Salvar</Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => setRemarcar(null)}>Fechar</Button></div></div>}
        {(i.history?.length || 0) > 1 && <button type="button" className="mt-1 text-[11px] font-semibold text-blue-700 hover:underline" onClick={() => setHistorico(historico === i.id ? null : i.id)}>{historico === i.id ? "Esconder histórico" : `Ver histórico (${i.history!.length})`}</button>}
        {historico === i.id && <ul className="mt-1 space-y-0.5 rounded-md bg-slate-50 p-2 text-[11px] text-slate-600">{i.history!.map((h, k) => <li key={k}><b>{ddmm(h.at)}</b> · {ACAO[h.action] || h.action}{h.from && h.to ? ` de ${ddmm(h.from)} para ${ddmm(h.to)}` : h.to ? ` para ${ddmm(h.to)}` : ""} · {h.by}{h.note ? ` · ${h.note}` : ""}</li>)}</ul>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" className="h-9 bg-emerald-600 px-4 font-bold hover:bg-emerald-700" onClick={() => abrirFicha({ id: i.lead_id, name: i.lead_name || "Lead" })}>Ligar</Button>
        {i.status === "agendada" && <>
          <Button size="sm" variant="ghost" className="h-8 px-2 font-semibold text-emerald-700" disabled={busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { status: "feita" }), "Ligação feita.")}>Feita</Button>
          <Button size="sm" variant="ghost" className="h-8 px-2 font-semibold text-amber-700" disabled={busy === i.id} onClick={() => act(i, async () => { await apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { status: "nao_atendeu" }); await apiPost("/api/comercial/sdr/resultado", { leadId: i.lead_id, result: "naoatendeu", reason: null }); }, "Registrado: não atendeu.")}>Não atendeu</Button>
          <Button size="sm" variant="ghost" className="h-8 px-2 font-semibold text-slate-600" onClick={() => setRemarcar(remarcar?.id === i.id ? null : { id: i.id, v: toLocalInput(Date.parse(i.at)) })}>Remarcar</Button>
          <Button size="sm" variant="ghost" className="h-8 px-2 text-red-700" disabled={busy === i.id} onClick={() => act(i, () => apiPatch(`/api/comercial/sdr/agenda/${i.id}`, { status: "cancelada" }), "Ligação cancelada.")}>Cancelar</Button>
        </>}
        {i.status !== "agendada" && <span className="text-xs font-semibold text-slate-500">{({ feita: "Feita", nao_atendeu: "Não atendeu", cancelada: "Cancelada", remarcada: "Remarcada" } as Record<string, string>)[i.status] || i.status}</span>}
      </div>
    </div>;
  };
  const Box = ({ title, sub, tone, children }: { title: string; sub?: string; tone?: string; children: React.ReactNode }) =>
    <section className={cn("overflow-hidden rounded-xl border bg-white shadow-sm", tone || "border-slate-200")}><header className="border-b border-slate-100 px-4 py-2.5"><h2 className="text-sm font-bold text-slate-900">{title}</h2>{sub && <p className="text-xs text-slate-500">{sub}</p>}</header>{children}</section>;

  if (q.isLoading) return <div className="flex min-h-[160px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  return <div className="space-y-4">
    {proxima ? <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4", Date.parse(proxima.at) < now - 10 * 60_000 ? "border-red-300 bg-red-50" : "border-blue-200 bg-blue-50")}>
      <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Próxima ligação</p><p className="text-lg font-extrabold">{proxima.lead_name || "Lead"} · {hhmm(proxima.at)}</p></div>
      <div className="text-2xl font-extrabold tabular-nums">{Date.parse(proxima.at) >= now ? `em ${count(Date.parse(proxima.at) - now)}` : `atrasada ${count(Date.parse(proxima.at) - now)}`}</div>
      <Button onClick={() => abrirFicha({ id: proxima.lead_id, name: proxima.lead_name || "Lead" })}>Abrir ficha e ligar</Button>
    </div> : <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nenhuma ligação marcada para agora. Os horários que os leads escolhem pelos botões entram aqui sozinhos, e você também marca pela ficha do lead.</div>}
    {atrasadas.length > 0 && <Box title={`Atrasadas · ${atrasadas.length}`} sub="Passaram do horário combinado e ainda estão abertas. Ligue ou remarque." tone="border-red-300">{atrasadas.map((i) => <Row key={i.id} i={i} />)}</Box>}
    <Box title={`Hoje · ${deHoje.length}`} sub={'Em ordem de horário. Lembretes de 30 min, 5 min e "já tô te ligando" saem sozinhos.'}>{deHoje.length ? deHoje.map((i) => <Row key={i.id} i={i} />) : <p className="p-4 text-sm text-slate-500">Sem ligações marcadas para o resto de hoje.</p>}</Box>
    {proximas.length > 0 && <Box title={`Próximos dias · ${proximas.length}`}>{proximas.map((i) => <Row key={i.id} i={i} />)}</Box>}
    {feitas.length > 0 && <Box title={`Já resolvidas hoje · ${feitas.length}`}>{feitas.map((i) => <Row key={i.id} i={i} />)}</Box>}
    <Box title={`Voltar para a cadência? · ${rev.data?.items.length || 0}`} sub="Leads que ficaram de molho 15 dias depois do D7. Abra a ficha e decida: entrar de novo na cadência D1–D7, manter de molho ou não contatar mais.">
      {rev.data?.items.length ? rev.data.items.map((l) => <div key={l.leadId} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-[13px] last:border-0"><span><b>{l.name}</b> <span className="text-slate-500">{l.revenue || ""}</span></span><Button size="sm" variant="outline" className="h-8" onClick={() => abrirFicha({ id: l.leadId, name: l.name })}>Decidir na ficha</Button></div>)
        : <p className="p-4 text-sm text-slate-500">Ninguém esperando decisão agora.</p>}
    </Box>
  </div>;
}
