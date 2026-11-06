import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Archive, FileText, ImagePlus, Loader2, Plus, Trash2, Video, X } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, apiPostMultipart, apiPut } from "@/lib/api";
import { AUDIENCE_LABEL, KB_PREFIX, KbAudience, KbCategory, KbContentView, KbError, KbLoading, KbShell, KbStepView, dateBr } from "./kbShared";
import { STATUS_LABEL } from "./KbManage";

interface EditView {
  id: string; slug: string; version: number; archived: boolean; status: "rascunho" | "publicado" | "alterado"; draft: KbContentView; updatedAt: string; updatedBy: string | null;
  versions: Array<{ version: number; note: string | null; published_by_name: string | null; published_at: string }>;
  questions: Array<{ id: string; step_id: string | null; kind: string; text: string; user_name: string | null; created_at: string; answer: string | null; answered_at: string | null }>;
}

const newStep = (): KbStepView => ({ id: Math.random().toString(16).slice(2, 14), title: "", body: "", tip: "", mistake: "", media: [] });
const inputCls = "w-full rounded-lg border-[1.5px] border-[#DCE4F3] bg-white px-3 text-[15px] outline-none focus:border-[#0840A5]";

/** /base-de-conhecimento/gerenciar/:id: rascunho → pré-visualizar → publicar. */
export default function KbEditor() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery<EditView>({ queryKey: ["kb", "edit", id], queryFn: () => apiGet(`/api/kb/manage/processes/${id}`) as Promise<EditView> });
  const cats = useQuery<{ categories: KbCategory[] }>({ queryKey: ["kb", "manage"], queryFn: () => apiGet("/api/kb/manage") as Promise<{ categories: KbCategory[] }> });
  const [draft, setDraft] = useState<KbContentView | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [markdown, setMarkdown] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => { if (q.data && !draft) { setDraft(q.data.draft); setSavedAt(q.data.updatedAt); } }, [q.data, draft]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (q.isLoading || (q.data && !draft)) return <KbShell editor><KbLoading /></KbShell>;
  if (!q.data || !draft) return <KbShell editor><KbError error={q.error} /></KbShell>;
  const d = q.data;

  const set = (patch: Partial<KbContentView>) => { setDraft({ ...draft, ...patch }); setDirty(true); };
  const setStep = (i: number, patch: Partial<KbStepView>) => set({ steps: draft.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const moveStep = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.steps.length) return;
    const steps = [...draft.steps];
    [steps[i], steps[j]] = [steps[j], steps[i]];
    set({ steps });
  };

  const save = async (silent = false) => {
    setBusy("save");
    try {
      const r = await apiPut(`/api/kb/manage/processes/${id}`, draft) as { updatedAt: string };
      setDirty(false); setSavedAt(r.updatedAt);
      qc.invalidateQueries({ queryKey: ["kb", "manage"] });
      if (!silent) toast.success("Rascunho salvo.");
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); return false; }
    finally { setBusy(null); }
  };
  const publish = async () => {
    if (!(await save(true))) return;
    setBusy("publish");
    try {
      const r = await apiPost(`/api/kb/manage/processes/${id}/publish`, {}) as { version: number };
      toast.success(`Publicado (versão ${r.version}). O time já vê esta versão.`);
      qc.invalidateQueries({ queryKey: ["kb"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível publicar."); }
    finally { setBusy(null); }
  };
  const preview = async () => { if (await save(true)) navigate(`${KB_PREFIX}/p/${d.slug}?preview=1`); };
  const archive = async () => {
    setBusy("archive");
    try {
      await apiPost(`/api/kb/manage/processes/${id}/archive`, { archived: !d.archived });
      toast.success(d.archived ? "Processo de volta na base." : "Processo arquivado: o time não vê mais.");
      qc.invalidateQueries({ queryKey: ["kb"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível arquivar."); }
    finally { setBusy(null); }
  };
  const restore = async (version: number) => {
    try {
      await apiPost(`/api/kb/manage/processes/${id}/restore`, { version });
      const fresh = await q.refetch();
      if (fresh.data) { setDraft(fresh.data.draft); setSavedAt(fresh.data.updatedAt); }
      setDirty(false);
      toast.success(`Versão ${version} voltou para o rascunho. Revise e publique.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível restaurar."); }
  };
  const runImport = async () => {
    try {
      const r = await apiPost("/api/kb/manage/import", { markdown }) as { content: KbContentView };
      if (!r.content.steps.length) { toast.error("Não achei passos no texto. Use títulos “### Passo 1: …” ou “## …”."); return; }
      set({ ...r.content, categoryId: draft.categoryId || r.content.categoryId, executor: draft.executor || r.content.executor });
      setImporting(false); setMarkdown("");
      toast.success(`${r.content.steps.length} passos importados. Revise, coloque os prints e publique.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível importar."); }
  };
  const upload = async (i: number, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    setBusy(`img-${i}`);
    try {
      const r = await apiPostMultipart("/api/kb/manage/images", fd) as { path: string; src: string | null };
      setStep(i, { media: [...draft.steps[i].media, { kind: "image", path: r.path, src: r.src, caption: "" }] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar a imagem."); }
    finally { setBusy(null); }
  };

  const status = dirty ? "Alterações não salvas" : `${STATUS_LABEL[d.status].label}${savedAt ? ` · salvo ${new Date(savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}` : ""}`;
  return (
    <KbShell editor>
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-8">
        <p className="text-sm text-[#4A5873]"><Link to={`${KB_PREFIX}/gerenciar`} className="text-[#0840A5] hover:underline">Gerenciar processos</Link> › {draft.title || "Novo processo"}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight">{d.version ? "Editar processo" : "Novo processo"}</h1>
          <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${dirty ? "border-amber-200 bg-amber-50 text-amber-800" : STATUS_LABEL[d.status].cls}`}>{status}</span>
          <div className="ml-auto flex flex-wrap gap-2.5">
            <button type="button" onClick={preview} disabled={!!busy} className="min-h-[44px] rounded-lg border-[1.5px] border-[#DCE4F3] bg-white px-4 text-[15px] font-bold">Ver como quem lê</button>
            <button type="button" onClick={() => save()} disabled={!!busy} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border-[1.5px] border-[#0840A5] bg-white px-4 text-[15px] font-bold text-[#0840A5]">{busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}Salvar rascunho</button>
            <button type="button" onClick={publish} disabled={!!busy} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0840A5] px-5 text-[15px] font-bold text-white hover:bg-[#062F7A]">{busy === "publish" && <Loader2 className="h-4 w-4 animate-spin" />}Publicar</button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-6">
          <main className="flex min-w-0 flex-[999_1_680px] flex-col gap-4">
            <section className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 sm:p-6">
              <h2 className="mb-4 text-[17px] font-extrabold">1. Sobre o processo</h2>
              <fieldset className="mb-4">
                <legend className="mb-1.5 text-sm font-bold">Quem pode ver</legend>
                <div className="flex flex-wrap gap-2">
                  {(["operacional", "clientes", "todos"] as KbAudience[]).map((a) => (
                    <label key={a} className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-[1.5px] px-3.5 text-[15px] font-semibold ${draft.audience === a ? "border-[#0840A5] bg-[#E6EEFF] text-[#0840A5]" : "border-[#DCE4F3] bg-white"}`}>
                      <input type="radio" name="audience" value={a} checked={draft.audience === a} onChange={() => set({ audience: a })} className="h-4 w-4 accent-[#0840A5]" />
                      {AUDIENCE_LABEL[a]}
                    </label>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-[#4A5873]">{draft.audience === "operacional" ? "Só o time Mercado Mind vê." : draft.audience === "clientes" ? "Clientes ativos veem (o time também)." : "O time e os clientes ativos veem."}</p>
              </fieldset>
              {draft.audience !== "operacional" && (
                <label className="mb-4 block text-sm font-bold">Mostrar no onboarding do cliente
                  <select value={draft.onboardingStep || ""} onChange={(e) => set({ onboardingStep: (e.target.value || null) as KbContentView["onboardingStep"] })} className={`${inputCls} mt-1.5 h-11`}>
                    <option value="">Não mostrar</option>
                    <option value="ml">Etapa: conectar o Mercado Livre</option>
                    <option value="colaborador">Etapa: acesso de colaborador</option>
                    <option value="custo">Etapa: planilha de custo</option>
                    <option value="extra">Nova etapa (este processo vira uma etapa)</option>
                  </select>
                  <span className="mt-1 block text-xs font-normal text-[#4A5873]">
                    {draft.onboardingStep === "extra"
                      ? "O título deste processo vira uma etapa nova no link do cliente, depois das etapas fixas. O cliente lê o passo a passo e toca em \"Já fiz esta etapa\"."
                      : "O passo a passo aparece para o cliente no link do formulário, depois do cadastro. Vale a versão publicada mais recente."}
                  </span>
                </label>
              )}
              {draft.audience !== "operacional" && draft.onboardingStep === "extra" && (
                <label className="mb-4 block text-sm font-bold">Ordem da etapa
                  <input type="number" min={1} max={50} value={draft.onboardingOrder ?? ""} onChange={(e) => set({ onboardingOrder: e.target.value === "" ? null : Number(e.target.value) })} placeholder="1 = logo depois da planilha de custo" className={`${inputCls} mt-1.5 h-11`} />
                </label>
              )}
              <label htmlFor="ed-title" className="mb-1.5 block text-sm font-bold">Título</label>
              <input id="ed-title" value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} placeholder="Ex.: Criação e publicação de anúncios" className={`${inputCls} h-12 text-[17px] font-bold`} />
              <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-3">
                <label className="text-sm font-bold">Categoria
                  <select value={draft.categoryId || ""} onChange={(e) => set({ categoryId: e.target.value || null })} className={`${inputCls} mt-1.5 h-11`}>
                    <option value="">Escolha…</option>
                    {(cats.data?.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="text-sm font-bold">Quem executa
                  <input value={draft.executor} onChange={(e) => set({ executor: e.target.value })} maxLength={60} placeholder="Ex.: Operador de contas" className={`${inputCls} mt-1.5 h-11`} />
                </label>
                <label className="text-sm font-bold">Tempo estimado (min)
                  <input type="number" min={1} max={600} value={draft.minutes ?? ""} onChange={(e) => set({ minutes: e.target.value ? Number(e.target.value) : null })} className={`${inputCls} mt-1.5 h-11`} />
                </label>
              </div>
              <label htmlFor="ed-summary" className="mb-1.5 mt-3.5 block text-sm font-bold">Para que serve (aparece no card)</label>
              <textarea id="ed-summary" rows={2} maxLength={300} value={draft.summary} onChange={(e) => set({ summary: e.target.value })} className={`${inputCls} py-3 leading-relaxed`} />
              <div className="mt-3 flex flex-wrap items-center gap-3 text-[15px] font-semibold">
                <label className="flex items-center gap-2.5">
                  <input type="checkbox" checked={draft.trailPosition !== null} onChange={(e) => set({ trailPosition: e.target.checked ? 1 : null })} className="h-5 w-5 accent-[#0840A5]" />
                  Incluir na trilha “Comece por aqui”
                </label>
                {draft.trailPosition !== null && (
                  <label className="flex items-center gap-2 text-sm">posição
                    <input type="number" min={1} max={20} value={draft.trailPosition} onChange={(e) => set({ trailPosition: Math.max(1, Number(e.target.value) || 1) })} className={`${inputCls} h-10 w-20`} />
                  </label>
                )}
              </div>
            </section>

            <section className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 sm:p-6">
              <h2 className="text-[17px] font-extrabold">2. Antes de começar</h2>
              <p className="mb-3.5 mt-1 text-sm text-[#4A5873]">O que precisa estar pronto. Aparece como lista no topo do processo.</p>
              {draft.prerequisites.map((p, i) => (
                <div key={i} className="mb-2 flex items-center gap-2">
                  <input aria-label={`Item ${i + 1}`} value={p} onChange={(e) => set({ prerequisites: draft.prerequisites.map((x, j) => (j === i ? e.target.value : x)) })} className={`${inputCls} h-11`} />
                  <button type="button" aria-label="Remover item" onClick={() => set({ prerequisites: draft.prerequisites.filter((_, j) => j !== i) })} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#4A5873] hover:bg-red-50 hover:text-red-700"><X className="h-4 w-4" /></button>
                </div>
              ))}
              <button type="button" onClick={() => set({ prerequisites: [...draft.prerequisites, ""] })} className="min-h-[40px] rounded-lg px-2 text-sm font-bold text-[#0840A5]">+ Adicionar item</button>
              <label htmlFor="ed-warning" className="mb-1.5 mt-2.5 block text-sm font-bold">Aviso importante (opcional)</label>
              <textarea id="ed-warning" rows={2} maxLength={500} value={draft.warning} onChange={(e) => set({ warning: e.target.value })} placeholder="Ex.: Faltou alguma coisa? Não adivinhe. Mude a tarefa para SOLICITAÇÕES." className={`${inputCls} border-[#F5C9A0] bg-[#FFF8F0] py-3`} />
            </section>

            <section className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 sm:p-6">
              <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[17px] font-extrabold">3. Passo a passo</h2>
                <span className="text-sm text-[#4A5873]">{draft.steps.length} {draft.steps.length === 1 ? "passo" : "passos"} · use as setas para mudar a ordem</span>
              </div>
              {draft.steps.length === 0 && (
                <div className="mb-3 rounded-xl border border-dashed border-[#9AB2E8] bg-[#F7F9FF] p-5 text-center text-sm text-[#4A5873]">
                  Nenhum passo ainda. Adicione um a um ou <button type="button" onClick={() => setImporting(true)} className="font-bold text-[#0840A5] underline">cole o SOP do Cérebro</button> e os passos vêm prontos.
                </div>
              )}
              {draft.steps.map((s, i) => (
                <StepEditor key={s.id} step={s} index={i} total={draft.steps.length} busy={busy === `img-${i}`}
                  onChange={(patch) => setStep(i, patch)} onMove={(dir) => moveStep(i, dir)}
                  onRemove={() => { if (window.confirm(`Excluir o passo ${i + 1}?`)) set({ steps: draft.steps.filter((_, j) => j !== i) }); }}
                  onUpload={(file) => upload(i, file)} />
              ))}
              <button type="button" onClick={() => set({ steps: [...draft.steps, newStep()] })} className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-[#9AB2E8] bg-[#F7F9FF] text-[15px] font-bold text-[#0840A5]">
                <Plus className="h-4 w-4" /> Adicionar passo
              </button>
            </section>
          </main>

          <aside aria-label="Publicação" className="flex w-full flex-[1_1_280px] flex-col gap-4 lg:max-w-[320px]">
            <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-[18px]">
              <p className="mb-2.5 text-[15px] font-extrabold">Publicação</p>
              <p className="text-sm leading-relaxed text-[#24324D]">
                Situação: <strong>{STATUS_LABEL[d.status].label}</strong><br />
                Versão publicada: {d.version ? `${d.version} (${dateBr(d.versions[0]?.published_at)})` : "nenhuma"}<br />
                Quem vê: {AUDIENCE_LABEL[draft.audience || "operacional"]}
              </p>
              <p className="mt-2.5 text-xs leading-relaxed text-[#4A5873]">O time só vê o que foi publicado. Salvar o rascunho não muda nada para eles.</p>
              <button type="button" onClick={archive} disabled={!!busy} className="mt-3.5 inline-flex min-h-[40px] items-center gap-1.5 text-sm font-bold text-[#4A5873] hover:text-red-700">
                <Archive className="h-4 w-4" /> {d.archived ? "Voltar para a base" : "Arquivar processo"}
              </button>
            </div>
            <div className="rounded-2xl bg-[#081226] p-[18px] text-white">
              <p className="text-[15px] font-extrabold">Importar do Cérebro</p>
              <p className="mb-3 mt-2 text-[13px] leading-relaxed text-[#B8C4DE]">Cole o texto de um SOP: título, objetivo, pré-requisitos e passos vêm preenchidos. Depois é só revisar e colocar os prints.</p>
              <button type="button" onClick={() => setImporting(true)} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#A9C1FF] px-4 text-sm font-bold text-[#081226]"><FileText className="h-4 w-4" /> Colar um SOP</button>
            </div>
            <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-[18px]">
              <p className="mb-2 text-[15px] font-extrabold">Histórico</p>
              {d.versions.length === 0 ? <p className="text-sm text-[#4A5873]">Ainda não publicado.</p> : d.versions.map((v) => (
                <div key={v.version} className="flex items-start justify-between gap-2 border-b border-[#EEF2F9] py-2 text-[13px] leading-snug last:border-0">
                  <span><strong>v{v.version}</strong> · {v.published_by_name || "—"}, {dateBr(v.published_at)}{v.note && <><br /><span className="text-[#4A5873]">{v.note}</span></>}</span>
                  <button type="button" onClick={() => restore(v.version)} className="shrink-0 text-xs font-bold text-[#0840A5] hover:underline">Restaurar</button>
                </div>
              ))}
            </div>
            <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-[18px]">
              <p className="mb-2 text-[15px] font-extrabold">Dúvidas neste processo</p>
              {d.questions.length === 0 ? <p className="text-sm text-[#4A5873]">Nenhuma ainda.</p> : d.questions.slice(0, 6).map((it) => {
                const stepNo = it.step_id ? draft.steps.findIndex((s) => s.id === it.step_id) + 1 : 0;
                return (
                  <p key={it.id} className="border-b border-[#EEF2F9] py-2 text-[13px] leading-snug last:border-0">
                    <strong>{it.user_name || "Alguém"}</strong>{stepNo > 0 ? `, passo ${stepNo}` : ""}: “{it.text}”
                    <span className={`ml-1 text-xs font-bold ${it.answered_at ? "text-emerald-700" : "text-amber-700"}`}>{it.answered_at ? "respondida" : "em aberto"}</span>
                  </p>
                );
              })}
              <Link to={`${KB_PREFIX}/gerenciar?aba=duvidas`} className="mt-2 inline-block text-sm font-bold text-[#0840A5] hover:underline">Responder dúvidas</Link>
            </div>
          </aside>
        </div>
      </div>

      {importing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#081226]/50 p-4" role="dialog" aria-modal="true" aria-labelledby="kb-import-title">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 id="kb-import-title" className="text-lg font-extrabold">Colar um SOP do Cérebro</h2>
              <button type="button" aria-label="Fechar" onClick={() => setImporting(false)} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-1 text-sm text-[#4A5873]">Abra o SOP no Obsidian, copie tudo e cole aqui. {draft.steps.length > 0 && <strong>Os passos atuais deste rascunho serão substituídos.</strong>}</p>
            <textarea aria-label="Texto do SOP" rows={14} value={markdown} onChange={(e) => setMarkdown(e.target.value)} className="mt-3 w-full rounded-lg border-[1.5px] border-[#DCE4F3] p-3 font-mono text-[13px] outline-none focus:border-[#0840A5]" placeholder={"# SOP — Criação e Publicação de Anúncios\n\n> **Objetivo:** …\n\n## 1. Pré-Requisitos\n1. …\n\n### Passo 1: …"} />
            <button type="button" disabled={!markdown.trim()} onClick={runImport} className="mt-3 min-h-[44px] w-full rounded-lg bg-[#0840A5] font-bold text-white disabled:opacity-50">Importar</button>
          </div>
        </div>
      )}
    </KbShell>
  );
}

function StepEditor({ step, index, total, busy, onChange, onMove, onRemove, onUpload }: {
  step: KbStepView; index: number; total: number; busy: boolean;
  onChange: (patch: Partial<KbStepView>) => void; onMove: (dir: -1 | 1) => void; onRemove: () => void; onUpload: (file: File) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [video, setVideo] = useState("");
  const addVideo = () => {
    if (!/^https:\/\//.test(video.trim())) { toast.error("Cole o link do vídeo começando com https://"); return; }
    onChange({ media: [...step.media, { kind: "video", url: video.trim(), caption: "" }] });
    setVideo("");
  };
  return (
    <div className="mt-3 rounded-xl border-[1.5px] border-[#DCE4F3] p-4 focus-within:border-[#0840A5]">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0840A5] font-extrabold text-white">{index + 1}</span>
        <input aria-label={`Título do passo ${index + 1}`} value={step.title} onChange={(e) => onChange({ title: e.target.value })} maxLength={120} placeholder="Título do passo" className={`${inputCls} h-11 font-bold`} />
        <div className="flex shrink-0">
          <button type="button" aria-label="Subir passo" disabled={index === 0} onClick={() => onMove(-1)} className="flex h-11 w-10 items-center justify-center rounded-lg text-[#4A5873] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
          <button type="button" aria-label="Descer passo" disabled={index === total - 1} onClick={() => onMove(1)} className="flex h-11 w-10 items-center justify-center rounded-lg text-[#4A5873] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
          <button type="button" aria-label="Excluir passo" onClick={onRemove} className="flex h-11 w-10 items-center justify-center rounded-lg text-[#4A5873] hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
        </div>
      </div>
      <textarea aria-label={`Instruções do passo ${index + 1}`} rows={5} value={step.body} onChange={(e) => onChange({ body: e.target.value })} maxLength={5000}
        placeholder={"Escreva o passo a passo. Dá para usar:\n1. listas numeradas\n- tópicos\n**negrito**"} className={`${inputCls} mt-3 py-3 leading-relaxed`} />
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {step.media.map((m, mi) => (
          <div key={mi} className="relative">
            {m.kind === "image"
              ? (m.src ? <img src={m.src} alt={m.caption || "Print"} className="h-28 w-full rounded-lg border border-[#DCE4F3] object-cover" /> : <div className="flex h-28 items-center justify-center rounded-lg bg-[#EEF2F9] text-xs">Imagem</div>)
              : <div className="flex h-28 flex-col items-center justify-center gap-1 rounded-lg bg-[#081226] px-2 text-center text-xs text-[#DCE6FF]"><Video className="h-6 w-6" /><span className="line-clamp-2 break-all">{m.url}</span></div>}
            <input aria-label="Legenda" value={m.caption || ""} onChange={(e) => onChange({ media: step.media.map((x, j) => (j === mi ? { ...x, caption: e.target.value } : x)) })} maxLength={140} placeholder="Legenda" className={`${inputCls} mt-1.5 h-9 text-[13px]`} />
            <button type="button" aria-label="Remover mídia" onClick={() => onChange({ media: step.media.filter((_, j) => j !== mi) })} className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#081836] shadow"><X className="h-4 w-4" /></button>
          </div>
        ))}
        {step.media.length < 6 && (
          <div className="col-span-2 flex flex-col gap-2 rounded-lg border-[1.5px] border-dashed border-[#9AB2E8] bg-[#F7F9FF] p-3 md:col-span-2">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} />
            <button type="button" onClick={() => file.current?.click()} disabled={busy} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-white text-sm font-bold text-[#0840A5]">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Enviar print
            </button>
            <div className="flex gap-1.5">
              <input aria-label="Link do vídeo" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="Link do Loom, YouTube ou Drive" className={`${inputCls} h-10 min-w-0 text-[13px]`} />
              <button type="button" onClick={addVideo} disabled={!video.trim()} className="min-h-[40px] shrink-0 rounded-lg bg-white px-3 text-sm font-bold text-[#0840A5] disabled:opacity-40">Adicionar</button>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="text-[13px] font-bold text-[#0B2A66]">Dica (opcional)
          <input value={step.tip} onChange={(e) => onChange({ tip: e.target.value })} maxLength={300} className={`${inputCls} mt-1.5 h-10 border-[#C9D7F5] bg-[#F2F6FF] text-sm`} />
        </label>
        <label className="text-[13px] font-bold text-[#6B3A0A]">Erro comum (opcional)
          <input value={step.mistake} onChange={(e) => onChange({ mistake: e.target.value })} maxLength={300} className={`${inputCls} mt-1.5 h-10 border-[#F5C9A0] bg-[#FFF8F0] text-sm`} />
        </label>
      </div>
    </div>
  );
}
