import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, Lightbulb, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost } from "@/lib/api";
import { AUDIENCE_LABEL, KB_PREFIX, KbAudience, KbContentView, KbError, KbLoading, KbShell, RichText, dateBr, initials } from "./kbShared";

interface ProcessView {
  id: string; slug: string; preview: boolean; canEdit: boolean; kind: "time" | "cliente"; audience: KbAudience; category: string; version: number; publishedAt: string | null; publishedBy: string | null;
  content: KbContentView; related: Array<{ slug: string; title: string }>;
  answered: Array<{ id: string; step_id: string | null; text: string; answer: string; answered_by_name: string | null; answered_at: string }>;
}

export default function KbProcess() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const preview = params.get("preview") === "1";
  const q = useQuery<ProcessView>({ queryKey: ["kb", "process", slug, preview], queryFn: () => apiGet(`/api/kb/processes/${encodeURIComponent(slug)}${preview ? "?preview=1" : ""}`) as Promise<ProcessView> });
  const [asking, setAsking] = useState<{ stepId: string | null; kind: "duvida" | "correcao" } | null>(null);
  const [askText, setAskText] = useState("");

  if (q.isLoading) return <KbShell><KbLoading /></KbShell>;
  if (!q.data) return <KbShell><KbError error={q.error} /></KbShell>;
  const d = q.data, c = d.content;
  const sendQuestion = async () => {
    if (!asking) return;
    try {
      await apiPost("/api/kb/questions", { processId: d.id, stepId: asking.stepId, kind: asking.kind, text: askText });
      toast.success(asking.kind === "correcao" ? "Sugestão enviada. Obrigado!" : "Dúvida enviada para o responsável.");
      setAsking(null); setAskText("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar."); }
  };

  const askBox = (stepId: string | null) => asking && asking.stepId === stepId && (
    <div className="mt-3 rounded-xl border-[1.5px] border-[#0840A5] bg-[#F7F9FF] p-3">
      <label htmlFor={`ask-${stepId || "geral"}`} className="text-sm font-bold">{asking.kind === "correcao" ? "O que precisa mudar neste processo?" : "Qual é a sua dúvida neste passo?"}</label>
      <textarea id={`ask-${stepId || "geral"}`} rows={3} value={askText} onChange={(e) => setAskText(e.target.value)} className="mt-2 w-full rounded-lg border-[1.5px] border-[#DCE4F3] bg-white p-2.5 text-[15px] outline-none focus:border-[#0840A5]" />
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={!askText.trim()} onClick={sendQuestion} className="min-h-[40px] rounded-lg bg-[#0840A5] px-4 text-sm font-bold text-white disabled:opacity-50">Enviar</button>
        <button type="button" onClick={() => { setAsking(null); setAskText(""); }} className="min-h-[40px] rounded-lg px-4 text-sm font-semibold text-[#4A5873]">Cancelar</button>
      </div>
    </div>
  );

  return (
    <KbShell>
      {d.preview && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-4 py-2.5 text-sm font-semibold text-amber-900">
          Pré-visualização do rascunho: é assim que o time vai ver depois de publicar.
          <Link to={`${KB_PREFIX}/gerenciar/${d.id}`} className="underline">Voltar para o editor</Link>
        </div>
      )}
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-8">
        <p className="text-sm text-[#4A5873]"><Link to={KB_PREFIX} className="text-[#0840A5] hover:underline">Início</Link> › {d.category} › {c.title}</p>
        <div className="mt-4 flex flex-wrap gap-7">
          <aside aria-label="Passos" className="w-full flex-[1_1_250px] lg:max-w-[280px]">
            <nav className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-[18px] lg:sticky lg:top-4">
              <p className="text-xs font-bold tracking-[0.14em] text-[#4A5873]">NESTE PROCESSO</p>
              <ol className="mt-3 flex flex-col gap-1">
                {c.steps.map((s, i) => (
                  <li key={s.id}>
                    <a href={`#passo-${s.id}`} className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-2 text-sm font-medium hover:bg-[#F3F6FB]">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#B9C6DE] bg-white text-xs font-bold text-[#0840A5]">{i + 1}</span>
                      <span className="leading-snug">{s.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          <main className="min-w-0 flex-[999_1_620px]">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-[#E6EEFF] px-2.5 py-1 text-xs font-bold text-[#0840A5]">{d.category}</span>
              {d.kind === "time" && <span className="rounded-full bg-[#081226] px-2.5 py-1 text-xs font-bold text-white">Quem vê: {AUDIENCE_LABEL[d.audience]}</span>}
            </div>
            <h1 className="mt-2.5 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{c.title}</h1>
            {c.summary && <p className="mt-2.5 max-w-3xl text-[17px] leading-relaxed text-[#4A5873]">{c.summary}</p>}
            <div className="mt-3.5 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-[#4A5873]">
              <span>{c.steps.length} passos</span>
              {c.minutes && <span>~{c.minutes} min</span>}
              {c.executor && <span>Quem faz: {c.executor}</span>}
              {!d.preview && <span>Atualizado em {dateBr(d.publishedAt)}{d.publishedBy ? ` por ${d.publishedBy}` : ""} · versão {d.version}</span>}
            </div>

            {(c.prerequisites.length > 0 || c.warning) && (
              <section className="mt-6 rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 sm:p-6">
                {c.prerequisites.length > 0 && <>
                  <h2 className="text-lg font-extrabold">Antes de começar</h2>
                  <ul className="mt-3 flex flex-col gap-2 text-[15px] leading-relaxed text-[#24324D]">
                    {c.prerequisites.map((p, i) => <li key={i} className="flex gap-2.5"><span className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0840A5]" />{p}</li>)}
                  </ul>
                </>}
                {c.warning && (
                  <div className="mt-4 flex gap-2.5 rounded-xl border-[1.5px] border-[#F5C9A0] bg-[#FFF3E6] p-4 text-[15px] leading-relaxed text-[#6B3A0A]">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /><RichText text={c.warning} />
                  </div>
                )}
              </section>
            )}

            {c.steps.map((s, i) => {
              const answered = d.answered.filter((a) => a.step_id === s.id);
              return (
                <article key={s.id} id={`passo-${s.id}`} className="mt-4 scroll-mt-4 rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0840A5] text-[17px] font-extrabold text-white">{i + 1}</span>
                    <h2 className="min-w-0 flex-[1_1_260px] text-xl font-extrabold">{s.title}</h2>
                  </div>
                  {s.body && <RichText text={s.body} className="mt-3.5 text-base leading-relaxed text-[#24324D]" />}
                  {s.media.length > 0 && (
                    <div className={`mt-4 grid grid-cols-1 gap-3.5 ${s.media.length > 1 ? "md:grid-cols-2" : ""}`}>
                      {s.media.map((m, mi) => <MediaView key={mi} m={m} />)}
                    </div>
                  )}
                  {s.tip && <div className="mt-3.5 flex gap-2.5 rounded-xl bg-[#E6EEFF] px-4 py-3 text-[15px] leading-relaxed text-[#0B2A66]"><Lightbulb className="mt-0.5 h-5 w-5 shrink-0" /><span><strong>Dica:</strong> {s.tip}</span></div>}
                  {s.mistake && <div className="mt-2.5 flex gap-2.5 rounded-xl bg-[#081226] px-4 py-3 text-[15px] leading-relaxed text-[#DCE6FF]"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#A9C1FF]" /><span><strong className="text-white">Erro comum:</strong> {s.mistake}</span></div>}
                  {answered.map((a) => (
                    <div key={a.id} className="mt-2.5 rounded-xl border border-[#DCE4F3] p-3.5 text-sm leading-relaxed">
                      <p className="font-semibold">Dúvida: {a.text}</p>
                      <p className="mt-1 text-[#24324D]"><strong>{a.answered_by_name || "Resposta"}:</strong> {a.answer}</p>
                    </div>
                  ))}
                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <button type="button" onClick={() => { setAsking({ stepId: s.id, kind: "duvida" }); setAskText(""); }} className="min-h-[44px] rounded-lg border-[1.5px] border-[#DCE4F3] bg-white px-4 text-[15px] font-semibold">Tenho uma dúvida neste passo</button>
                  </div>
                  {askBox(s.id)}
                </article>
              );
            })}
          </main>

          <aside aria-label="Ajuda" className="flex w-full flex-[1_1_240px] flex-col gap-4 lg:max-w-[280px]">
            <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-[18px]">
              <p className="text-[15px] font-extrabold">Responsável pelo processo</p>
              <div className="mt-3 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#081226] text-[13px] font-bold text-white">{initials(d.publishedBy || "MM")}</div>
                <div className="leading-tight"><div className="text-sm font-bold">{d.publishedBy || "Time Mercado Mind"}</div><div className="text-xs text-[#4A5873]">Função: Processos</div></div>
              </div>
              <button type="button" onClick={() => { setAsking({ stepId: null, kind: "correcao" }); setAskText(""); }} className="mt-3.5 flex min-h-[44px] w-full items-center justify-center rounded-lg border-[1.5px] border-[#0840A5] text-sm font-bold text-[#0840A5] hover:bg-[#E6EEFF]">Sugerir uma correção</button>
              {askBox(null)}
            </div>
            {d.related.length > 0 && (
              <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-[18px]">
                <p className="mb-2 text-[15px] font-extrabold">Processos ligados</p>
                {d.related.map((r) => <Link key={r.slug} to={`${KB_PREFIX}/p/${r.slug}`} className="block border-b border-[#EEF2F9] py-2 text-sm font-semibold text-[#0840A5] last:border-0 hover:underline">{r.title}</Link>)}
              </div>
            )}
            {d.canEdit && !d.preview && <Link to={`${KB_PREFIX}/gerenciar/${d.id}`} className="text-center text-sm font-bold text-[#0840A5] hover:underline">Editar este processo</Link>}
          </aside>
        </div>
      </div>
    </KbShell>
  );
}

function MediaView({ m }: { m: KbContentView["steps"][number]["media"][number] }) {
  if (m.kind === "image") {
    return (
      <figure className="m-0">
        {m.src ? <a href={m.src} target="_blank" rel="noreferrer"><img src={m.src} alt={m.caption || "Print do passo"} loading="lazy" className="w-full rounded-xl border border-[#DCE4F3] bg-[#EEF2F9] object-contain" /></a>
          : <div className="flex h-40 items-center justify-center rounded-xl bg-[#EEF2F9] text-sm text-[#4A5873]">Imagem indisponível</div>}
        {m.caption && <figcaption className="mt-1.5 text-[13px] text-[#4A5873]">{m.caption}</figcaption>}
      </figure>
    );
  }
  return (
    <figure className="m-0">
      {m.embed ? (
        <div className="relative w-full overflow-hidden rounded-xl bg-[#081226]" style={{ paddingTop: "56.25%" }}>
          <iframe src={m.embed} title={m.caption || "Vídeo do passo"} className="absolute inset-0 h-full w-full" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
        </div>
      ) : (
        <a href={m.url} target="_blank" rel="noreferrer" className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl bg-[#081226] text-sm font-semibold text-[#DCE6FF] hover:text-white">
          <PlayCircle className="h-10 w-10" /> Abrir o vídeo <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
      {m.caption && <figcaption className="mt-1.5 text-[13px] text-[#4A5873]">{m.caption}</figcaption>}
    </figure>
  );
}
