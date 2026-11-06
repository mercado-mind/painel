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
export type Msg = { at: string; from: "lead" | "nos"; text: string };

const Ctx = createContext<(lead: { id: string; name: string }) => void>(() => undefined);
/** Abre a ficha de um lead de qualquer lista da tela. */
export const useFicha = () => useContext(Ctx);
export const FichaProvider = Ctx.Provider;

const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
const ddmmhh = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

export function LeadFicha({ lead, onClose }: { lead: { id: string; name: string } | null; onClose: () => void }) {
  const [tab, setTab] = useState<"ligacao" | "conversa" | "crm" | "form">("ligacao");
  const qc = useQueryClient();
  const id = lead?.id;
  const [tries, setTries] = useState(0);
  const q = useQuery<FichaData>({
    queryKey: ["sdr-ficha", id], enabled: !!id, retry: false, refetchOnWindowFocus: false,
    queryFn: () => apiRequest(`/api/comercial/sdr/lead/${id}`, { noCache: true }) as Promise<FichaData>,
    refetchInterval: (query) => (query.state.data && !query.state.data.fresh && tries < 12 ? 3000 : 20_000),
  });
  const asked = useRef<string | null>(null);
  async function atualizar(manual = false) {
    if (!id) return;
    try { await apiPost(`/api/comercial/sdr/lead/${id}/ficha`); setTries(0); asked.current = id; if (manual) toast.success("Buscando no DataCrazy…"); qc.invalidateQueries({ queryKey: ["sdr-ficha", id] }); }
    catch (e) { if (manual) toast.error((e as Error).message || "Não foi possível atualizar."); }
  }
  useEffect(() => { setTab("ligacao"); setTries(0); asked.current = null; }, [id]);
  useEffect(() => { if (id && q.data && !q.data.fresh && asked.current !== id) atualizar(); }, [id, q.data?.fresh]);
  useEffect(() => { if (q.data && !q.data.fresh) setTries((n) => n + 1); }, [q.dataUpdatedAt]);

  const d = q.data, f = d?.ficha;
  const phone = f?.phone || null;
  const TABS: [typeof tab, string][] = [["ligacao", "Ligação"], ["conversa", "Conversa"], ["crm", `Notas do CRM${f?.notes.length ? ` (${f.notes.length})` : ""}`], ["form", "Formulário"]];
  return <Sheet open={!!lead} onOpenChange={(o) => !o && onClose()}>
    <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-2xl">
      <SheetHeader className="border-b border-slate-200 p-4 pr-12 text-left">
        <SheetTitle className="text-lg">{f?.name || lead?.name}</SheetTitle>
        <SheetDescription asChild>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {phone ? <>
                <span className="rounded-md bg-slate-900 px-2.5 py-1 text-sm font-bold tabular-nums text-white">{phone}</span>
                <Button size="sm" variant="outline" className="h-8" onClick={() => navigator.clipboard.writeText(phone.replace(/\s/g, "")).then(() => toast.success("Telefone copiado."), () => toast.error("Não consegui copiar."))}><Copy className="mr-1 h-3.5 w-3.5" />Copiar</Button>
                <a href={`tel:${phone.replace(/\s/g, "")}`} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-sm font-medium hover:bg-slate-50"><Phone className="h-3.5 w-3.5" />Ligar</a>
                <a href={waLink(phone)} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-sm font-medium hover:bg-slate-50"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>
              </> : <span className="inline-flex items-center gap-1.5 text-sm text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Buscando o telefone no DataCrazy…</span>}
              <Button size="sm" variant="ghost" className="ml-auto h-8" onClick={() => atualizar(true)} title="Ler de novo no DataCrazy"><RefreshCw className="mr-1 h-3.5 w-3.5" />Atualizar</Button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {f?.businesses.map((b) => <span key={b.id} className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">{b.pipeline ? `${b.pipeline} · ` : ""}{b.stage}</span>)}
              {f?.tags.map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t}</span>)}
              {d?.lead?.revenue && <span className="text-slate-500">Faturamento: {d.lead.revenue}</span>}
              {f && <span className="text-slate-400">· lido do DataCrazy às {hhmm(f.at)}</span>}
            </div>
          </div>
        </SheetDescription>
      </SheetHeader>
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3" role="tablist">
        {TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
          className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-bold", tab === k ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>{t}</button>)}
      </nav>
      <div className="flex-1 p-4">
        {q.isLoading ? <Loader2 className="mx-auto mt-8 h-6 w-6 animate-spin text-blue-600" />
          : q.error ? <p className="text-sm text-red-700">{(q.error as Error).message || "Não foi possível abrir a ficha."}</p>
          : d && id && <>
            {tab === "ligacao" && <Ligacao leadId={id} d={d} />}
            {tab === "conversa" && <Conversa leadId={id} />}
            {tab === "crm" && <NotasCrm f={f} />}
            {tab === "form" && <Formulario f={f} />}
          </>}
      </div>
    </SheetContent>
  </Sheet>;
}

/* ---------- Ligação: anotações + qualificação (10 perguntas) ---------- */
function Ligacao({ leadId, d }: { leadId: string; d: FichaData }) {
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
    <Acoes leadId={leadId} d={d} />
    <section>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Anotações da ligação</h3>
      <textarea value={nota} onChange={(e) => setNota(e.target.value)} maxLength={2000} placeholder="Anote aqui enquanto fala com o lead (ex.: pediu retorno quinta às 15h; sócio decide junto)."
        className="min-h-[88px] w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-sm" />
      <div className="mt-1.5 flex items-center gap-2"><Button size="sm" className="h-8" disabled={busyNota || !nota.trim()} onClick={anotar}>{busyNota && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Salvar anotação</Button>
        <span className="text-xs text-slate-500">Fica aqui na ficha e vai como nota para o card no DataCrazy.</span></div>
      {d.notas.length > 0 && <ul className="mt-3 space-y-2">{d.notas.map((n) => <li key={n.id} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]">
        <p className="whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-[11px] text-slate-400">{n.by?.split("@")[0] || "—"} · {ddmmhh(n.at)}</p></li>)}</ul>}
    </section>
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
function Conversa({ leadId }: { leadId: string }) {
  const [entry, setEntry] = useState<{ at: string; items: Msg[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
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
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [entry?.items.length]);
  return <div>
    <p className="mb-2 text-xs text-slate-500">{entry ? `Mensagens lidas do DataCrazy às ${hhmm(entry.at)}. Esta conversa atualiza sozinha.` : "Buscando as mensagens no DataCrazy…"}{loading && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" />}</p>
    <div className="flex flex-col gap-2">{entry?.items.length ? [...entry.items].sort((a, b) => a.at.localeCompare(b.at)).map((m, i) =>
      <div key={i} className={cn("max-w-[85%] rounded-lg px-3 py-2 text-sm", m.from === "nos" ? "self-end bg-emerald-50 text-slate-800" : "self-start border border-slate-200 bg-white")}>
        <p className="whitespace-pre-wrap">{m.text}</p><p className="mt-0.5 text-right text-[10px] text-slate-400">{m.from === "nos" ? "Henrique" : "Lead"} · {ddmmhh(m.at)}</p></div>)
      : !loading && <p className="text-sm text-slate-500">Sem mensagens.</p>}</div>
    <div ref={endRef} />
    <Composer leadId={leadId} items={entry?.items || []} />
  </div>;
}

/* ---------- Notas do CRM e formulário ---------- */
function NotasCrm({ f }: { f: Ficha | null | undefined }) {
  if (!f) return <p className="text-sm text-slate-500">Lendo o DataCrazy…</p>;
  return f.notes.length ? <ul className="space-y-2">{f.notes.map((n, i) => <li key={i} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]">
    <p className="whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-[11px] text-slate-400">{n.by || "DataCrazy"}{n.at ? ` · ${ddmmhh(n.at)}` : ""}</p></li>)}</ul>
    : <p className="text-sm text-slate-500">Este lead não tem notas no DataCrazy.</p>;
}
function Formulario({ f }: { f: Ficha | null | undefined }) {
  if (!f) return <p className="text-sm text-slate-500">Lendo o DataCrazy…</p>;
  return f.form.length ? <dl className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
    {f.form.map((x) => <div key={x.label} className="contents"><dt className="text-slate-500">{x.label}</dt><dd className="font-medium text-slate-800">{x.value}</dd></div>)}</dl>
    : <p className="text-sm text-slate-500">Sem respostas de formulário neste lead.</p>;
}
