import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { KB_PREFIX, KbError, KbLoading, KbShell, OnboardingGuideView, OnboardingStepView } from "./kbShared";

const inputCls = "w-full rounded-lg border-[1.5px] border-[#DCE4F3] bg-white px-3 text-[15px] outline-none focus:border-[#0840A5]";

/** Mesma regra do servidor (kbRules.videoEmbedUrl), só para a prévia. */
function embed(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  const ok = (id?: string | null) => (id && /^[\w-]{6,64}$/.test(id) ? id : null);
  if (host === "youtu.be") { const id = ok(u.pathname.slice(1)); return id ? `https://www.youtube.com/embed/${id}` : null; }
  if (host === "youtube.com" || host === "m.youtube.com") { const id = ok(u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1]); return id ? `https://www.youtube.com/embed/${id}` : null; }
  if (host === "loom.com") { const id = ok(u.pathname.match(/^\/(?:share|embed)\/([\w-]+)/)?.[1]); return id ? `https://www.loom.com/embed/${id}` : null; }
  if (host === "vimeo.com") { const id = u.pathname.match(/^\/(\d{5,12})/)?.[1]; return id ? `https://player.vimeo.com/video/${id}` : null; }
  if (host === "drive.google.com") { const id = ok(u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1]); return id ? `https://drive.google.com/file/d/${id}/preview` : null; }
  return null;
}

/** /base-de-conhecimento/gerenciar/etapas/:id (ou "nova"): etapa do onboarding do cliente. */
export default function KbEtapaEditor() {
  const { id = "nova" } = useParams();
  const isNew = id === "nova";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const list = useQuery<OnboardingStepView[]>({ queryKey: ["kb", "etapas"], queryFn: () => apiGet("/api/kb/manage/etapas") as Promise<OnboardingStepView[]> });
  const current = isNew ? undefined : list.data?.find((s) => s.id === id);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState<string[]>([""]);
  const [videoUrl, setVideoUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!current) return;
    setTitle(current.title);
    setDescription(current.description);
    setSteps(current.steps.length ? current.steps : [""]);
    setVideoUrl(current.videoUrl || "");
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const videoEmbed = videoUrl.trim() ? embed(videoUrl) : null;
  const filled = steps.map((s) => s.trim()).filter(Boolean);

  const save = async () => {
    setSaving(true);
    try {
      const body = { title, description, steps: filled, videoUrl: videoUrl.trim() };
      if (isNew) await apiPost("/api/kb/manage/etapas", body);
      else await apiPut(`/api/kb/manage/etapas/${id}`, body);
      await qc.invalidateQueries({ queryKey: ["kb", "etapas"] });
      toast.success("Etapa salva. Já aparece para os clientes no link do cadastro.");
      navigate(`${KB_PREFIX}/gerenciar?aba=etapas`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    setSaving(true);
    try {
      await apiDelete(`/api/kb/manage/etapas/${id}`);
      await qc.invalidateQueries({ queryKey: ["kb", "etapas"] });
      toast.success("Etapa excluída");
      navigate(`${KB_PREFIX}/gerenciar?aba=etapas`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível excluir."); setSaving(false); }
  };
  const setStep = (i: number, v: string) => setSteps(steps.map((s, k) => (k === i ? v : s)));
  const moveStep = (i: number, dir: -1 | 1) => { const n = [...steps]; const [x] = n.splice(i, 1); n.splice(i + dir, 0, x); setSteps(n); };

  return (
    <KbShell editor>
      <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-8">
        <Link to={`${KB_PREFIX}/gerenciar?aba=etapas`} className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[#0840A5]"><ArrowLeft className="h-4 w-4" /> Etapas</Link>
        {list.isLoading ? <KbLoading /> : list.error ? <KbError error={list.error} /> : !isNew && !current ? <KbError error={new Error("Etapa não encontrada.")} /> : (
          <div className="mt-2 flex flex-wrap gap-8">
            <div className="min-w-0 flex-[1_1_420px]">
              <h1 className="text-2xl font-extrabold tracking-tight">{isNew ? "Nova etapa do onboarding" : "Editar etapa"}</h1>
              {current && current.kind !== "extra" && <p className="mt-1 text-sm text-[#4A5873]">Etapa fixa: o botão do cliente continua o mesmo; aqui você muda o texto, o passo a passo e o vídeo.</p>}
              {(isNew || current?.kind === "extra") && <p className="mt-1 text-sm text-[#4A5873]">O cliente lê, assiste e toca em "Já fiz esta etapa".</p>}

              <label className="mt-5 block text-sm font-bold">Título
                <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Ex.: Ativar o Mercado Envios Flex" className={`${inputCls} mt-1.5 h-11`} />
              </label>
              <label className="mt-4 block text-sm font-bold">Descrição
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} placeholder="Uma frase dizendo para que serve esta etapa." className={`${inputCls} mt-1.5 py-2.5`} />
              </label>

              <fieldset className="mt-4">
                <legend className="text-sm font-bold">Passo a passo</legend>
                <ol className="mt-1.5 flex flex-col gap-2">
                  {steps.map((s, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="w-6 pt-3 text-right text-sm font-extrabold text-[#0840A5]">{i + 1}.</span>
                      <textarea aria-label={`Passo ${i + 1}`} value={s} onChange={(e) => setStep(i, e.target.value)} rows={2} maxLength={500} placeholder="O que o cliente faz neste passo" className={`${inputCls} min-w-0 flex-1 py-2`} />
                      <div className="flex flex-col">
                        <button type="button" aria-label={`Subir passo ${i + 1}`} disabled={i === 0} onClick={() => moveStep(i, -1)} className="flex h-8 w-8 items-center justify-center rounded text-[#4A5873] hover:bg-[#EEF2F9] disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                        <button type="button" aria-label={`Descer passo ${i + 1}`} disabled={i === steps.length - 1} onClick={() => moveStep(i, 1)} className="flex h-8 w-8 items-center justify-center rounded text-[#4A5873] hover:bg-[#EEF2F9] disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                      </div>
                      <button type="button" aria-label={`Remover passo ${i + 1}`} disabled={steps.length === 1} onClick={() => setSteps(steps.filter((_, k) => k !== i))} className="mt-1 flex h-9 w-9 items-center justify-center rounded text-[#4A5873] hover:bg-red-50 hover:text-red-700 disabled:opacity-30"><X className="h-4 w-4" /></button>
                    </li>
                  ))}
                </ol>
                <button type="button" onClick={() => setSteps([...steps, ""])} disabled={steps.length >= 30} className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border-[1.5px] border-[#DCE4F3] px-3 text-sm font-bold"><Plus className="h-4 w-4" /> Adicionar passo</button>
              </fieldset>

              <label className="mt-4 block text-sm font-bold">Link do vídeo <span className="font-normal text-[#4A5873]">(opcional)</span>
                <input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=… ou Loom, Vimeo, Google Drive" className={`${inputCls} mt-1.5 h-11`} />
                {videoUrl.trim() && !videoEmbed && <span className="mt-1 block text-xs font-normal text-red-700">Use um link do YouTube, Loom, Vimeo ou Google Drive.</span>}
              </label>

              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#EEF2F9] pt-5">
                <button type="button" onClick={save} disabled={saving || !title.trim() || !filled.length || (!!videoUrl.trim() && !videoEmbed)} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0840A5] px-5 font-bold text-white hover:bg-[#062F7A] disabled:opacity-50">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />} Salvar etapa
                </button>
                {current?.kind === "extra" && (confirmDelete ? (
                  <button type="button" onClick={remove} disabled={saving} className="min-h-[44px] rounded-lg bg-red-600 px-4 font-bold text-white">Confirmar exclusão</button>
                ) : (
                  <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-4 font-bold text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" /> Excluir etapa</button>
                ))}
              </div>
            </div>

            <aside aria-label="Prévia" className="w-full flex-[1_1_340px] lg:max-w-[420px]">
              <p className="mb-2 text-xs font-bold tracking-[0.14em] text-[#4A5873]">COMO O CLIENTE VÊ</p>
              <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5">
                <p className="text-sm font-bold text-[#0840A5]">Etapa</p>
                <h2 className="mt-1 text-xl font-extrabold">{title || "Título da etapa"}</h2>
                {description && <p className="mt-2 text-[15px] leading-relaxed text-[#4A5873]">{description}</p>}
                <OnboardingGuideView step={{ title: title || "Etapa", steps: filled, videoEmbed }} />
              </div>
            </aside>
          </div>
        )}
      </div>
    </KbShell>
  );
}
