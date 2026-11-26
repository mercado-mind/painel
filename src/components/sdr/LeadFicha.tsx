import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, MessageCircle, Phone, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Acoes, Composer } from "./LeadAcoes";

/** Ficha do lead da Operação SDR: o Henrique trabalha o lead aqui, sem abrir o DataCrazy. */
export type Ficha = {
  leadId: string; at: string; name: string; phone: string | null; source: string | null; tags: string[]; attendant: string | null;
  form: { label: string; value: string }[];
  notes: { at: string | null; by: string | null; text: string }[];
  businesses: { id: string; pipeline: string; stage: string; status: string; movedAt: string | null }[];
};
export type FichaData = {
  ficha: Ficha | null; fresh: boolean; questions: string[];
  writes: { id: string; at: string; by: string; kind: string; status: string; mode: string; error: string | null; note: string | null }[];
  agenda: { id: number; at: string; status: string; source: string; note: string | null; remind30_at: string | null; remind5_at: string | null; calling_at: string | null; remind_error: string | null }[];
  qualificacao: { answers: Record<string, string>; by: string | null; at: string | null };
  notas: { id: number; text: string; by: string | null; at: string }[];
  lead: { id: string; name: string; createdAt: string; campaign: string | null; ad: string | null; revenue: string | null; marketplace: string | null } | null;
};
/** Tira marcações internas ([[AUTO]]...) e espaços das anotações para o Henrique ler só o que importa. */
export const limpaNota = (t: string) => t.replace(/\[\[AUTO[^\]]*\]\]/gi, "").replace(/\n{3,}/g, "\n\n").trim();
export type Msg = { at: string; from: "lead" | "nos"; text: string; auto?: boolean; ia?: boolean; via?: "evolution" };

const Ctx = createContext<(lead: { id: string; name: string }) => void>(() => undefined);
/** Abre a ficha de um lead de qualquer lista da tela. */
export const useFicha = () => useContext(Ctx);
export const FichaProvider = Ctx.Provider;

const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
const ddmmhh = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

/** Tela larga: ficha à esquerda e a conversa sempre à vista à direita. */
function useWide() {
  const q = "(min-width: 1024px)";
  const [w, setW] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setW(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}
type ConvEntry = { at: string; items: Msg[] } | null;
/** Conversa do lead, atualizada sozinha (a cada 4 s no começo, depois a cada 15 s). */
export function useConversa(leadId: string | undefined) {
  const [entry, setEntry] = useState<ConvEntry>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!leadId) return;
    let alive = true, timer: ReturnType<typeof setTimeout>, tick = 0;
    setEntry(null); setLoading(true);
    const load = async () => {
      try {
        const r = await apiRequest(`/api/comercial/sdr/mensagens/${leadId}`, { noCache: true }) as any;
        if (alive && r?.entry) setEntry(r.entry);
        const fresh = r?.entry && Date.now() - Date.parse(r.entry.at) < 60_000;
        if (!fresh) await apiPost("/api/comercial/sdr/mensagens", { leadId }).catch(() => undefined);
      } catch { /* tenta de novo no próximo ciclo */ }
      if (alive) { setLoading(false); timer = setTimeout(load, tick++ < 6 ? 4000 : 15_000); }
    };
    load();
    return () => { alive = false; clearTimeout(timer); };
  }, [leadId]);
  return { entry, loading };
}
const janelaDe = (items: Msg[]) => {
  const lastIn = [...items].reverse().find((m) => m.from === "lead");
  const resta = lastIn ? 24 * 3600_000 - (Date.now() - Date.parse(lastIn.at)) : 0;
  return { lastIn, aberta: !!lastIn && resta > 60_000, resta: Math.max(0, resta) };
};

export function LeadFicha({ lead, onClose }: { lead: { id: string; name: string } | null; onClose: () => void }) {
  const [tab, setTab] = useState<"resumo" | "ligacao" | "conversa" | "crm">("resumo");
  const wide = useWide();
  const qc = useQueryClient();
  const id = lead?.id;
  const [tries, setTries] = useState(0);
  const q = useQuery<FichaData>({
    queryKey: ["sdr-ficha", id], enabled: !!id, retry: false, refetchOnWindowFocus: false,
    queryFn: () => apiRequest(`/api/comercial/sdr/lead/${id}`, { noCache: true }) as Promise<FichaData>,
    refetchInterval: (query) => (query.state.data && !query.state.data.fresh && tries < 12 ? 3000 : false), // sem leitura repetida a cada 20 s (24/11: limite do DataCrazy)
  });
  const conv = useConversa(id);
  const asked = useRef<string | null>(null);
  async function atualizar(manual = false) {
    if (!id) return;
    try { await apiPost(`/api/comercial/sdr/lead/${id}/ficha`); setTries(0); asked.current = id; if (manual) toast.success("Buscando no DataCrazy…"); qc.invalidateQueries({ queryKey: ["sdr-ficha", id] }); }
    catch (e) { if (manual) toast.error((e as Error).message || "Não foi possível atualizar."); }
  }
  useEffect(() => { setTab("resumo"); setTries(0); asked.current = null; }, [id]);
  useEffect(() => { if (wide && tab === "conversa") setTab("resumo"); }, [wide]);
  useEffect(() => { if (id && q.data && !q.data.fresh && asked.current !== id) atualizar(); }, [id, q.data?.fresh]);
  useEffect(() => { if (q.data && !q.data.fresh) setTries((n) => n + 1); }, [q.dataUpdatedAt]);

  const d = q.data, f = d?.ficha;
  const phone = f?.phone || null;
  const nNotas = (f?.notes.length || 0) + (d?.notas.length || 0);
  const TABS: [typeof tab, string][] = [["resumo", "Resumo"], ...(wide ? [] : [["conversa", "Conversa"] as [typeof tab, string]]), ["ligacao", "Ligação e qualificação"], ["crm", `Notas${nNotas ? ` (${nNotas})` : ""}`]];
  return <Sheet open={!!lead} onOpenChange={(o) => !o && onClose()}>
    <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl lg:max-w-[1180px]">
      <SheetHeader className="border-b border-slate-200 bg-white p-4 pr-12 text-left">
        <SheetTitle className="text-lg">{f?.name || lead?.name}</SheetTitle>
        <SheetDescription asChild>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {phone ? <>
                <span className="rounded-md bg-slate-900 px-2.5 py-1 text-sm font-bold tabular-nums text-white">{phone}</span>
                <Button size="sm" variant="outline" className="h-8" onClick={() => navigator.clipboard.writeText(phone.replace(/\s/g, "")).then(() => toast.success("Telefone copiado."), () => toast.error("Não consegui copiar."))}><Copy className="mr-1 h-3.5 w-3.5" />Copiar</Button>
                <a href={waLink(phone)} target="_blank" rel="noreferrer" title="Abre a conversa no WhatsApp; toque no ícone de chamada para ligar pelo WhatsApp" className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"><Phone className="h-3.5 w-3.5" />Ligar pelo WhatsApp</a>
              </> : <span className="inline-flex items-center gap-1.5 text-sm text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Buscando o telefone no DataCrazy…</span>}
              <Button size="sm" variant="ghost" className="ml-auto h-8" onClick={() => atualizar(true)} title="Ler de novo no DataCrazy"><RefreshCw className="mr-1 h-3.5 w-3.5" />Atualizar</Button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {f?.businesses.map((b) => <span key={b.id} className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">{b.pipeline ? `${b.pipeline} · ` : ""}{b.stage}</span>)}
              {f?.tags.map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t}</span>)}
              {f && <span className="text-slate-400">· lido do DataCrazy às {hhmm(f.at)}</span>}
            </div>
          </div>
        </SheetDescription>
      </SheetHeader>
      <div className={cn("min-h-0 flex-1", wide ? "grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]" : "flex flex-col")}>
        <div className={cn("flex min-h-0 flex-col", wide && "border-r border-slate-200")}>
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3" role="tablist">
            {TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-bold", tab === k ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>{t}</button>)}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {q.isLoading ? <Loader2 className="mx-auto mt-8 h-6 w-6 animate-spin text-blue-600" />
              : q.error ? <p className="text-sm text-red-700">{(q.error as Error).message || "Não foi possível abrir a ficha."}</p>
              : d && id && <>
                {tab === "resumo" && <Resumo d={d} conv={conv.entry} wide={wide} goConversa={() => setTab("conversa")} goLigacao={() => setTab("ligacao")} />}
                {tab === "conversa" && !wide && <Conversa leadId={id} conv={conv} />}
                {tab === "ligacao" && <Ligacao leadId={id} d={d} />}
                {tab === "crm" && <Notas f={f} d={d} />}
              </>}
          </div>
        </div>
        {wide && id && <div className="flex min-h-0 flex-col bg-slate-50/60"><div className="min-h-0 flex-1 overflow-y-auto p-4"><Conversa leadId={id} conv={conv} /></div></div>}
      </div>
    </SheetContent>
  </Sheet>;
}

/* ---------- Resumo: tudo o que o lead preencheu, a situação e o próximo passo ---------- */
function Resumo({ d, conv, wide, goConversa, goLigacao }: { d: FichaData; conv: ConvEntry; wide: boolean; goConversa: () => void; goLigacao: () => void }) {
  const f = d.ficha;
  const items = conv?.items || [];
  const j = janelaDe(items);
  const proxima = d.agenda.find((a) => a.status === "agendada");
  const respondidas = Object.values(d.qualificacao.answers || {}).filter((v) => v?.trim()).length;
  const form = f?.form || [];
  const fat = form.find((x) => /fatura/i.test(x.label))?.value || d.lead?.revenue || null;
  const outros = form.filter((x) => !/fatura/i.test(x.label));
  const resta = `${Math.floor(j.resta / 3600_000)}h${String(Math.floor((j.resta % 3600_000) / 60_000)).padStart(2, "0")}`;
  const ultimas = [...items].sort((a, b) => a.at.localeCompare(b.at)).slice(-4);
  return <div className="space-y-5">
    <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
      <Card t="Faturamento" v={fat || "Não informado"} tone={fat && !/n[aã]o fatur|at[eé] 10|sem dado/i.test(fat) ? "ok" : "mute"} />
      <Card t="WhatsApp" v={!conv ? "Lendo…" : !items.length ? "Sem conversa ainda" : j.aberta ? `Janela aberta · ${resta}` : j.lastIn ? "Janela fechada" : "Lead não respondeu"} tone={j.aberta ? "ok" : items.length ? "warn" : "mute"}
        s={j.aberta ? "pode responder aqui, sem custo" : items.length ? "só template (a cadência faz)" : "mande pelo celular"} />
      <Card t="Próxima ligação" v={proxima ? ddmmhh(proxima.at) : "Nenhuma marcada"} tone={proxima ? "ok" : "warn"} s={proxima?.source === "lead_botao" ? "o lead escolheu pelo botão" : undefined}
        action={!proxima ? <button onClick={goLigacao} className="text-xs font-bold text-blue-700">Marcar</button> : undefined} />
      <Card t="Qualificação" v={`${respondidas}/${d.questions.length}`} tone={respondidas ? "ok" : "mute"} s="perguntas da ligação" action={<button onClick={goLigacao} className="text-xs font-bold text-blue-700">{respondidas ? "Editar" : "Preencher"}</button>} />
    </div>

    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">O que ele respondeu no quiz</h3>
      {!f && !form.length ? <p className="text-sm text-slate-500">Lendo o DataCrazy…</p>
        : !form.length ? <p className="text-sm text-slate-500">Este lead não tem respostas de formulário.</p>
        : <div className="grid gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-2">
          {fat && <div className="sm:col-span-2"><p className="text-[11px] text-slate-500">Faturamento mensal</p><p className="text-base font-bold text-slate-900">{fat}</p></div>}
          {outros.map((x) => <div key={x.label}><p className="text-[11px] text-slate-500">{x.label}</p><p className="text-[13px] font-semibold text-slate-800">{x.value}</p></div>)}
        </div>}
      {d.lead && <p className="mt-1.5 text-[11px] text-slate-500">Chegou {ddmmhh(d.lead.createdAt)}{d.lead.campaign ? ` · campanha ${d.lead.campaign}` : ""}{d.lead.ad ? ` · anúncio ${d.lead.ad}` : ""}{f?.source ? ` · origem ${f.source}` : ""}</p>}
    </section>

    {!wide && <section>
      <div className="mb-1.5 flex items-center justify-between"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Últimas mensagens</h3><button onClick={goConversa} className="text-xs font-bold text-blue-700">Abrir conversa e responder</button></div>
      {!ultimas.length ? <p className="text-sm text-slate-500">{conv ? "Ainda não há mensagens com este lead." : "Buscando as mensagens…"}</p>
        : <div className="flex flex-col gap-1.5">{ultimas.map((m, i) => <Bolha key={i} m={m} />)}</div>}
    </section>}

    {(d.notas.length > 0 || (f?.notes.length || 0) > 0) && <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Anotações recentes</h3>
      <ul className="space-y-1.5">{[...d.notas.map((n) => ({ text: limpaNota(n.text), by: n.by?.split("@")[0] || "painel", at: n.at })), ...(f?.notes || []).map((n) => ({ text: limpaNota(n.text), by: n.by || "DataCrazy", at: n.at || "" }))].filter((n) => n.text).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3).map((n, i) =>
        <li key={i} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]"><p className="line-clamp-4 whitespace-pre-wrap">{n.text}</p><p className="mt-0.5 text-[11px] text-slate-400">{n.by}{n.at ? ` · ${ddmmhh(n.at)}` : ""}</p></li>)}</ul>
    </section>}
  </div>;
}
function Card({ t, v, s, tone, action }: { t: string; v: string; s?: string; tone: "ok" | "warn" | "mute"; action?: React.ReactNode }) {
  return <div className={cn("rounded-lg border px-3 py-2", tone === "ok" ? "border-emerald-200 bg-emerald-50/60" : tone === "warn" ? "border-amber-200 bg-amber-50/70" : "border-slate-200 bg-white")}>
    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t}</p>
    <p className="text-sm font-bold leading-tight text-slate-900">{v}</p>
    <div className="flex items-center justify-between gap-2">{s && <p className="text-[11px] text-slate-500">{s}</p>}{action}</div>
  </div>;
}
export function Bolha({ m }: { m: Msg }) {
  return <div className={cn("max-w-[88%] rounded-lg px-3 py-2 text-sm", m.from === "nos" ? "self-end bg-emerald-50 text-slate-800" : "self-start border border-slate-200 bg-white")}>
    <p className="whitespace-pre-wrap break-words">{m.text}</p><p className="mt-0.5 text-right text-[10px] text-slate-400">{m.from === "nos" ? (m.auto ? "Automático (template)" : m.ia ? "IA" : "Time") : "Lead"}{m.via === "evolution" ? " · WhatsApp direto" : ""} · {ddmmhh(m.at)}</p></div>;
}

/* ---------- Ligação: anotações + qualificação (10 perguntas) ---------- */
export function Ligacao({ leadId, d, foco }: { leadId: string; d: FichaData; foco?: boolean }) {
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, string>>(d.qualificacao.answers || {});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(d.qualificacao.at);
  const [nota, setNota] = useState("");
  const [busyNota, setBusyNota] = useState(false);
  useEffect(() => { setAnswers(d.qualificacao.answers || {}); setDirty(false); setSavedAt(d.qualificacao.at); setNota(""); }, [leadId]);
  // Se outra pessoa salvou, mostra (só quando não estou editando).
  useEffect(() => { if (!dirty) { setAnswers(d.qualificacao.answers || {}); setSavedAt(d.qualificacao.at); } }, [d.qualificacao.at]);

  async function salvar(sendToCrm: boolean) {
    setSaving(true);
    try {
      const r: any = await apiPut(`/api/comercial/sdr/lead/${leadId}/qualificacao`, { answers, sendToCrm });
      setDirty(false); setSavedAt(r?.at || new Date().toISOString());
      toast.success(sendToCrm ? (r?.crm === "repetido" ? "Salvo. O resumo já tinha sido enviado agora há pouco." : "Salvo e enviado ao DataCrazy como nota.") : "Qualificação salva.");
      qc.invalidateQueries({ queryKey: ["sdr-ficha", leadId] });
    } catch (e) { toast.error((e as Error).message || "Não foi possível salvar."); } finally { setSaving(false); }
  }
  // Salva sozinho 2 s depois da última tecla (só no painel; o envio ao DataCrazy é pelo botão).
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => { if (!dirty) return; clearTimeout(timer.current); timer.current = setTimeout(() => { salvar(false); }, 2000); return () => clearTimeout(timer.current); }, [answers, dirty]);

  async function anotar() {
    if (!nota.trim()) return;
    setBusyNota(true);
    try {
      await apiPost(`/api/comercial/sdr/lead/${leadId}/nota`, { text: nota.trim() });
      setNota(""); toast.success("Anotação salva e enviada ao DataCrazy.");
      qc.invalidateQueries({ queryKey: ["sdr-ficha", leadId] });
    } catch (e) { toast.error((e as Error).message || "Não foi possível salvar a anotação."); } finally { setBusyNota(false); }
  }
  const respondidas = Object.values(answers).filter((v) => v?.trim()).length;
  return <div className="space-y-6">
    {!foco && <Acoes leadId={leadId} d={d} />}
    {!foco && <section>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Anotações da ligação</h3>
      <textarea value={nota} onChange={(e) => setNota(e.target.value)} maxLength={2000} placeholder="Anote aqui enquanto fala com o lead (ex.: pediu retorno quinta às 15h; sócio decide junto)." onBlur={() => { if (foco && nota.trim()) anotar(); }}
        className="min-h-[88px] w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-sm" />
      <div className="mt-1.5 flex items-center gap-2"><Button size="sm" className="h-8" disabled={busyNota || !nota.trim()} onClick={anotar}>{busyNota && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Salvar anotação</Button>
        <span className="text-xs text-slate-500">Fica aqui na ficha e vai como nota para o card no DataCrazy.</span></div>
      {d.notas.length > 0 && <ul className="mt-3 space-y-2">{d.notas.map((n) => <li key={n.id} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]">
        <p className="whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-[11px] text-slate-400">{n.by?.split("@")[0] || "—"} · {ddmmhh(n.at)}</p></li>)}</ul>}
    </section>}
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Qualificação do lead · {respondidas}/{d.questions.length}</h3>
        <span className="text-xs text-slate-500">{saving ? "Salvando…" : dirty ? "Alterado" : savedAt ? `Salvo às ${hhmm(savedAt)}` : ""}</span>
      </div>
      <div className="space-y-3">{d.questions.map((qText, i) => {
        const k = String(i + 1);
        return <div key={k}>
          <label htmlFor={`qual-${k}`} className="mb-1 block text-[13px] font-semibold text-slate-800">{k}. {qText}</label>
          <textarea id={`qual-${k}`} value={answers[k] || ""} maxLength={1000} onChange={(e) => { setAnswers((a) => ({ ...a, [k]: e.target.value })); setDirty(true); }}
            placeholder="Resposta do lead" className="min-h-[56px] w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-sm" />
        </div>;
      })}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" className="h-8" disabled={saving} onClick={() => salvar(false)}>Salvar</Button>
        <Button size="sm" variant="outline" className="h-8" disabled={saving || !respondidas} onClick={() => salvar(true)}>Salvar e enviar resumo ao DataCrazy</Button>
      </div>
    </section>
  </div>;
}

/* ---------- Conversa (atualiza sozinha) ---------- */
function Conversa({ leadId, conv }: { leadId: string; conv: { entry: ConvEntry; loading: boolean } }) {
  const { entry, loading } = conv;
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [entry?.items.length]);
  const sorted = entry ? [...entry.items].sort((a, b) => a.at.localeCompare(b.at)) : [];
  return <div className="flex min-h-full flex-col">
    <p className="mb-2 text-xs text-slate-500">{entry ? `Conversa do WhatsApp · lida às ${hhmm(entry.at)} · atualiza sozinha.` : "Buscando as mensagens no DataCrazy…"}{loading && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" />}</p>
    <div className="flex flex-1 flex-col gap-2">{sorted.length ? sorted.map((m, i) => <Bolha key={i} m={m} />)
      : !loading && <p className="rounded-md border border-dashed border-slate-300 bg-white p-3 text-sm text-slate-600">Ainda não há mensagens com este lead. Se a automação de 1º contato não saiu, chame pelo celular (botão <b>Abrir no celular</b> no topo) ou use a mensagem pronta da lista "Acabou de chegar".</p>}</div>
    <div ref={endRef} />
    <Composer leadId={leadId} items={entry?.items || []} />
  </div>;
}

/* ---------- Notas (painel + DataCrazy) ---------- */
function Notas({ f, d }: { f: Ficha | null | undefined; d: FichaData }) {
  const all = [...d.notas.map((n) => ({ text: n.text, by: n.by?.split("@")[0] || "painel", at: n.at })), ...(f?.notes || []).map((n) => ({ text: n.text, by: n.by || "DataCrazy", at: n.at || "" }))].sort((a, b) => b.at.localeCompare(a.at));
  if (!f && !all.length) return <p className="text-sm text-slate-500">Lendo o DataCrazy…</p>;
  return all.length ? <ul className="space-y-2">{all.map((n, i) => <li key={i} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]">
    <p className="whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-[11px] text-slate-400">{n.by}{n.at ? ` · ${ddmmhh(n.at)}` : ""}</p></li>)}</ul>
    : <p className="text-sm text-slate-500">Este lead não tem anotações.</p>;
}
