import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FichaData, Msg } from "./LeadFicha";
import { diaCurto, horaCurta, horariosDisponiveis } from "./fluxo";

/** Ações do Henrique dentro da ficha: resultado da ligação, agendar, mover etapa, cadência e responder o lead. */
const LOSS = ["Lixo / não é lead", "Sem caixa", "Fora do perfil", "Sumiu", "Decisor ausente", "Escolheu concorrente"];
const MOVE = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "Reunião agendada", "Perdido"];
const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
const ddmmhh = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
const KIND: Record<string, string> = { mensagem: "Mensagem", nota: "Nota", aprovacao: "Etapa", tags: "Tags" };
const ST: Record<string, [string, string]> = { pedido: ["na fila", "bg-sky-50 text-sky-700"], gravado: ["feito", "bg-emerald-100 text-emerald-800"], simulado: ["simulado (gravação desligada)", "bg-amber-50 text-amber-800"], erro: ["erro", "bg-red-100 text-red-700"], parcial: ["em parte", "bg-amber-100 text-amber-800"], desfeito: ["desfeito", "bg-slate-100 text-slate-600"] };

/** Horário de Brasília (America/Sao_Paulo é UTC-3 fixo) → valor de <input type="datetime-local"> e ISO. */
const toLocalInput = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 16);
const fromLocalInput = (v: string) => Date.parse(`${v}:00-03:00`);
function atBr(daysAhead: number, h: number, m: number) {
  const base = new Date(Date.now() - 3 * 3600_000); base.setUTCDate(base.getUTCDate() + daysAhead);
  return Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), h, m) + 3 * 3600_000;
}
function proximoUtil(h: number, m: number) {
  let d = 1; for (;;) { const t = atBr(d, h, m), dow = new Date(t - 3 * 3600_000).getUTCDay(); if (dow >= 1 && dow <= 5) return t; d++; }
}

export function Acoes({ leadId, d }: { leadId: string; d: FichaData }) {
  const qc = useQueryClient();
  const name = d.ficha?.name || d.lead?.name || "";
  const refresh = () => { qc.invalidateQueries({ queryKey: ["sdr-ficha", leadId] }); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); qc.invalidateQueries({ queryKey: ["sdr-agenda"] }); };
  const [busy, setBusy] = useState<string | null>(null);
  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.success(ok); refresh(); } catch (e) { toast.error((e as Error).message || "Não foi possível concluir."); } finally { setBusy(null); }
  }
  // Resultado da ligação
  const [perda, setPerda] = useState(false);
  const [motivo, setMotivo] = useState(LOSS[0]);
  const resultado = (result: string, reason?: string) => run(`r-${result}`, () => apiPost("/api/comercial/sdr/resultado", { leadId, result, reason: reason ?? null }), "Resultado registrado e anotado no DataCrazy.");
  // Agendar ligação
  const [quando, setQuando] = useState("");
  const aberta = d.agenda.find((a) => a.status === "agendada");
  const agendar = (t: number) => run("agenda", () => apiPost("/api/comercial/sdr/agenda", { leadId, name, at: new Date(t).toISOString() }), `Ligação marcada para ${ddmmhh(new Date(t).toISOString())}. Os lembretes saem sozinhos.`);
  const hs = useMemo(() => horariosDisponiveis(), [leadId, d.agenda.length]);
  // Mover etapa
  const atual = d.ficha?.businesses.find((b) => b.status === "in_process") || d.ficha?.businesses[0];
  const [para, setPara] = useState("D1");
  const [motivoMover, setMotivoMover] = useState(LOSS[0]);
  const mover = () => run("mover", () => apiPost(`/api/comercial/sdr/lead/${leadId}/mover`, { to: para, reason: para === "Perdido" ? motivoMover : undefined }), "Pedido de mudança de etapa enviado.");
  // Cadência
  const tags = d.ficha?.tags || [];
  const tag = (add: string[], remove: string[], ok: string) => run(`t-${add.join()}`, () => apiPost(`/api/comercial/sdr/lead/${leadId}/tags`, { add, remove }), ok);
  useEffect(() => { setQuando(""); setPerda(false); }, [leadId]);

  return <div className="space-y-4 rounded-lg border border-blue-100 bg-blue-50/40 p-3">
    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Resultado da ligação</h3>
      <div className="flex flex-wrap gap-1.5">
        {[["naoatendeu", "Não atendeu"], ["atendeu", "Atendeu"], ["reuniao", "Agendou reunião"]].map(([k, t]) =>
          <Button key={k} size="sm" variant="outline" className="h-8 bg-white" disabled={!!busy} onClick={() => { setPerda(false); resultado(k); }}>{busy === `r-${k}` && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t}</Button>)}
        <Button size="sm" variant="outline" className={cn("h-8 bg-white", perda && "border-blue-700")} onClick={() => setPerda((p) => !p)}>Perdido</Button>
      </div>
      {perda && <div className="mt-2 flex flex-wrap items-end gap-2"><select aria-label="Motivo da perda" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select>
        <Button size="sm" className="h-8" disabled={!!busy} onClick={() => { setPerda(false); resultado("perdido", motivo); }}>Confirmar perda</Button></div>}
    </section>

    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Agendar ligação · um clique</h3>
      {aberta && <p className="mb-1.5 rounded-md bg-white px-2.5 py-1.5 text-[13px]">Ligação marcada para <b>{ddmmhh(aberta.at)}</b>{aberta.source === "lead_botao" ? " (o lead escolheu pelo botão)" : ""}.
        {" "}Lembretes: <Lembrete ok={!!aberta.remind30_at}>30 min</Lembrete> <Lembrete ok={!!aberta.remind5_at}>5 min</Lembrete> <Lembrete ok={!!aberta.calling_at}>"já tô ligando"</Lembrete>
        {aberta.remind_error && <span className="ml-1 text-red-700">· {aberta.remind_error}</span>}</p>}
      <div className="space-y-2">
        {hs.hoje.length > 0 && <div><p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Hoje</p><div className="flex flex-wrap gap-1.5">{hs.hoje.map((t) => <Button key={t} size="sm" variant="outline" className="h-9 min-w-[64px] bg-white font-bold" disabled={!!busy} onClick={() => agendar(t)}>{horaCurta(t)}</Button>)}</div></div>}
        <div><p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Próximo dia útil · {diaCurto(hs.proximoDia)}</p><div className="flex flex-wrap gap-1.5">{hs.proximo.map((t) => <Button key={t} size="sm" variant="outline" className="h-9 min-w-[64px] bg-white font-bold" disabled={!!busy} onClick={() => agendar(t)}>{horaCurta(t)}</Button>)}</div></div>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Sai um lembrete 30 min e outro 5 min antes, e "já tô te ligando" na hora (texto no WhatsApp, enquanto a janela de 24 h estiver aberta).</p>
    </section>

    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Etapa no funil{atual ? ` · hoje em ${atual.stage}` : ""}</h3>
      <div className="flex flex-wrap gap-1.5">{MOVE.map((m) => m === atual?.stage
        ? <span key={m} className="inline-flex h-8 items-center rounded-md bg-blue-700 px-3 text-sm font-bold text-white">{m}</span>
        : <Button key={m} size="sm" variant="outline" className={cn("h-8 bg-white", m === "Perdido" && "border-red-200 text-red-700", para === m && "border-blue-700")} disabled={!!busy} onClick={() => { if (m === "Perdido") setPara("Perdido"); else { setPara(m); run("mover", () => apiPost(`/api/comercial/sdr/lead/${leadId}/mover`, { to: m }), `Movido para ${m}.`); } }}>{m}</Button>)}</div>
      {para === "Perdido" && <div className="mt-2 flex flex-wrap items-center gap-2"><select aria-label="Motivo da perda" value={motivoMover} onChange={(e) => setMotivoMover(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select>
        <Button size="sm" className="h-8" disabled={!!busy} onClick={mover}>Confirmar perda</Button><Button size="sm" variant="ghost" className="h-8" onClick={() => setPara("D1")}>Cancelar</Button></div>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {!tags.includes("Cadência D1-D7 ativa") && <Button size="sm" variant="outline" className="h-8 bg-white" disabled={!!busy} onClick={() => tag(["Cadência D1-D7 ativa"], ["Revisar retorno à cadência", "De molho 15d"], "Lead entrou na cadência D1–D7.")}>Entrar na cadência D1–D7</Button>}
        {tags.includes("Revisar retorno à cadência") && <Button size="sm" variant="outline" className="h-8 bg-white" disabled={!!busy} onClick={() => tag(["De molho 15d"], ["Revisar retorno à cadência"], "Lead segue de molho.")}>Manter de molho</Button>}
        {!tags.includes("Não contatar") && <Button size="sm" variant="outline" className="h-8 border-red-200 bg-white text-red-700" disabled={!!busy} onClick={() => tag(["Não contatar"], ["Cadência D1-D7 ativa", "Revisar retorno à cadência"], "Lead marcado como não contatar.")}>Não contatar mais</Button>}
      </div>
    </section>

    {d.writes.length > 0 && <section>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">O que o painel fez neste lead</h3>
      <ul className="space-y-1 text-xs">{d.writes.slice(0, 6).map((w) => <li key={w.id} className="flex flex-wrap items-center gap-1.5">
        <span className="tabular-nums text-slate-400">{hhmm(w.at)}</span><b>{KIND[w.kind] || w.kind}</b>
        <span className={cn("rounded-full px-2 py-0.5 font-semibold", ST[w.status]?.[1])}>{ST[w.status]?.[0] || w.status}</span>
        {w.error && <span className="text-red-700">{w.error}</span>}</li>)}</ul>
    </section>}
  </div>;
}

const Lembrete = ({ ok, children }: { ok: boolean; children: React.ReactNode }) =>
  <span className={cn("mr-1 inline-block rounded-full px-1.5 py-0.5 text-[11px] font-semibold", ok ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500")}>{ok ? "✓ " : ""}{children}</span>;

/** Responder o lead pelo WhatsApp (texto livre só com a janela de 24 h aberta). */
export function Composer({ leadId, items }: { leadId: string; items: Msg[] }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(""), [leadId]);
  const lastIn = [...items].reverse().find((m) => m.from === "lead");
  const aberta = !!lastIn && Date.now() - Date.parse(lastIn.at) < 24 * 3600_000 - 60_000;
  const resta = lastIn ? Math.max(0, 24 * 3600_000 - (Date.now() - Date.parse(lastIn.at))) : 0;
  async function enviar() {
    if (!text.trim()) return;
    setBusy(true);
    try { await apiPost(`/api/comercial/sdr/lead/${leadId}/mensagem`, { text: text.trim() }); setText(""); toast.success("Enviando… a mensagem aparece na conversa em instantes."); qc.invalidateQueries({ queryKey: ["sdr-ficha", leadId] }); }
    catch (e) { toast.error((e as Error).message || "Não foi possível enviar."); } finally { setBusy(false); }
  }
  return <div className="sticky bottom-0 mt-4 border-t border-slate-200 bg-white pt-3">
    {items.length > 0 && !aberta && <p className="mb-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">A janela de 24 h do WhatsApp está fechada (o lead não respondeu nas últimas 24 h). Texto livre não é entregue: a cadência chama o lead com template. Quando ele responder, a janela abre de novo.</p>}
    {aberta && <p className="mb-1 text-[11px] text-slate-500">Janela aberta por mais {Math.floor(resta / 3600_000)}h{String(Math.floor((resta % 3600_000) / 60_000)).padStart(2, "0")}.</p>}
    <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={!aberta && items.length > 0} placeholder="Escreva a resposta ao lead…"
      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) enviar(); } }}
      className="min-h-[72px] w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-sm disabled:bg-slate-50" />
    <div className="mt-1.5 flex items-center gap-2"><Button size="sm" className="h-8" disabled={busy || !text.trim() || (!aberta && items.length > 0)} onClick={enviar}>{busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1 h-3.5 w-3.5" />}Enviar no WhatsApp</Button>
      <span className="text-[11px] text-slate-400">Enter envia · Shift+Enter quebra a linha</span></div>
  </div>;
}

