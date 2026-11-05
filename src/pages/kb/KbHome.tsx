import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Search, X } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost } from "@/lib/api";
import { KB_PREFIX, KbCategory, KbError, KbLoading, KbShell, dateBr } from "./kbShared";

interface Card {
  id: string; slug: string; title: string; summary: string; category: string; categoryId: string | null; steps: number; minutes: number | null;
  publishedAt: string | null; trailPosition: number | null; progress: { done: number; total: number; complete: boolean };
}
interface Home { canEdit: boolean; name: string; categories: KbCategory[]; processes: Card[]; trail: Card[] }

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const RECENT_MS = 14 * 86_400_000;
const greeting = () => { const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" })); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };

export default function KbHome() {
  const q = useQuery<Home>({ queryKey: ["kb", "home"], queryFn: () => apiGet("/api/kb/home") as Promise<Home> });
  const [term, setTerm] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [filter, setFilter] = useState<"todos" | "andamento" | "atualizados">("todos");
  const [asking, setAsking] = useState(false);
  const [request, setRequest] = useState("");

  const list = useMemo(() => {
    const t = norm(term.trim());
    return (q.data?.processes || [])
      .filter((p) => !cat || p.categoryId === cat)
      .filter((p) => !t || norm(`${p.title} ${p.summary} ${p.category}`).includes(t))
      .filter((p) => filter === "todos" || (filter === "andamento" ? p.progress.done > 0 && !p.progress.complete : !!p.publishedAt && Date.now() - Date.parse(p.publishedAt) < RECENT_MS));
  }, [q.data, term, cat, filter]);

  const sendRequest = async () => {
    try {
      await apiPost("/api/kb/questions", { kind: "pedido", text: request });
      toast.success("Pedido enviado para quem cuida dos processos.");
      setAsking(false); setRequest("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar."); }
  };

  const search = (
    <label className="relative block">
      <span className="sr-only">Buscar processo</span>
      <Search className="pointer-events-none absolute left-3.5 top-3 h-[18px] w-[18px] text-[#4A5873]" />
      <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Buscar processo… ex.: subir anúncio, Full, precificar"
        className="h-11 w-full rounded-lg border-[1.5px] border-[#DCE4F3] bg-[#F3F6FB] pl-10 pr-3 text-[15px] outline-none focus:border-[#0840A5] focus:bg-white" />
    </label>
  );

  return (
    <KbShell search={search}>
      {q.isLoading ? <KbLoading /> : !q.data ? <KbError error={q.error} /> : (
        <div className="mx-auto flex max-w-[1440px] flex-wrap gap-7 px-4 py-7 sm:px-8">
          <nav aria-label="Categorias" className="w-full flex-[1_1_230px] lg:max-w-[260px]">
            <p className="mb-2.5 ml-2.5 text-xs font-bold tracking-[0.14em] text-[#4A5873]">CATEGORIAS</p>
            <div className="flex gap-1 overflow-x-auto lg:flex-col">
              <CatButton active={!cat} label="Todas" count={q.data.processes.length} onClick={() => setCat(null)} />
              {q.data.categories.map((c) => <CatButton key={c.id} active={cat === c.id} label={c.name} count={c.count || 0} onClick={() => setCat(c.id)} />)}
            </div>
            <div className="mt-5 hidden rounded-xl border border-[#DCE4F3] bg-white p-4 lg:block">
              <p className="text-sm font-bold">Não achou o processo?</p>
              <p className="mb-3 mt-1.5 text-[13px] leading-relaxed text-[#4A5873]">Peça para quem cuida dos processos criar ou atualizar.</p>
              <button type="button" onClick={() => setAsking(true)} className="inline-flex min-h-[40px] items-center rounded-lg border-[1.5px] border-[#0840A5] px-3.5 text-sm font-bold text-[#0840A5] hover:bg-[#E6EEFF]">Pedir um processo</button>
            </div>
          </nav>

          <main className="min-w-0 flex-[999_1_640px]">
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-[34px] sm:leading-tight">{greeting()}, {q.data.name.split(" ")[0]}. O que você vai fazer hoje?</h1>
            <p className="mt-2 text-base text-[#4A5873]">Todo o passo a passo do operacional da Mercado Mind, do jeito que a gente faz.</p>

            {q.data.trail.length > 0 && (
              <section className="mt-6 rounded-2xl bg-[#0840A5] p-6 text-white sm:p-7">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-extrabold">Chegou agora? Comece por esta trilha</h2>
                  <span className="text-sm font-semibold text-[#DCE6FF]">{q.data.trail.filter((t) => t.progress.complete).length} de {q.data.trail.length} concluídos</span>
                </div>
                <div className="mb-5 mt-3.5 h-2 rounded-full bg-white/20">
                  <div className="h-2 rounded-full bg-[#A9C1FF]" style={{ width: `${(q.data.trail.filter((t) => t.progress.complete).length / q.data.trail.length) * 100}%` }} />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                  {q.data.trail.map((t, i) => {
                    const firstOpen = q.data!.trail.findIndex((x) => !x.progress.complete);
                    const state = t.progress.complete ? "Concluído" : i === firstOpen ? "Próximo" : t.progress.done ? `${t.progress.done} de ${t.progress.total} passos` : "A fazer";
                    return (
                      <Link key={t.id} to={`${KB_PREFIX}/p/${t.slug}`} className={`block rounded-xl border-[1.5px] border-white/20 p-3.5 text-white hover:bg-white/20 ${i === firstOpen ? "bg-white/20" : "bg-white/[0.08]"}`}>
                        <div className="flex items-center gap-1 text-xs font-bold text-[#A9C1FF]">{t.progress.complete && <Check className="h-3.5 w-3.5" />}{state}</div>
                        <div className="mt-1.5 text-[15px] font-bold leading-snug">{t.title}</div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="mb-3.5 mt-8 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-extrabold">{cat ? q.data.categories.find((c) => c.id === cat)?.name : "Todos os processos"}{term && ` · busca: “${term}”`}</h2>
              <div className="flex flex-wrap gap-2">
                {([["todos", "Todos"], ["andamento", "Em andamento"], ["atualizados", "Atualizados"]] as const).map(([k, label]) => (
                  <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                    className={`min-h-[40px] rounded-full border-[1.5px] px-3.5 text-sm ${filter === k ? "border-[#0840A5] bg-[#0840A5] font-bold text-white" : "border-[#DCE4F3] bg-white font-semibold"}`}>{label}</button>
                ))}
              </div>
            </div>

            {list.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#B9C6DE] bg-white p-10 text-center text-[#4A5873]">
                {q.data.processes.length === 0 ? "Ainda não há processos publicados." : "Nenhum processo com esse filtro."}
                <div className="mt-3"><button type="button" onClick={() => setAsking(true)} className="font-bold text-[#0840A5] hover:underline">Pedir um processo</button></div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((p) => (
                  <Link key={p.id} to={`${KB_PREFIX}/p/${p.slug}`} className="flex flex-col gap-2.5 rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-[18px] text-[#081836] transition hover:border-[#0840A5]">
                    <div className="flex flex-wrap gap-2">
                      <span className="rounded-full bg-[#E6EEFF] px-2.5 py-1 text-xs font-bold text-[#0840A5]">{p.category}</span>
                      {p.progress.complete ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">Concluído</span>
                        : p.progress.done > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">{p.progress.done} de {p.progress.total}</span>}
                    </div>
                    <span className="text-[17px] font-bold leading-snug">{p.title}</span>
                    {p.summary && <span className="text-[13px] leading-relaxed text-[#4A5873]">{p.summary}</span>}
                    <span className="mt-auto flex flex-wrap gap-3 border-t border-[#EEF2F9] pt-2.5 text-xs font-semibold text-[#4A5873]">
                      <span>{p.steps} passos</span>{p.minutes && <span>~{p.minutes} min</span>}<span>Atualizado {dateBr(p.publishedAt)}</span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
            <div className="mt-6 lg:hidden"><button type="button" onClick={() => setAsking(true)} className="font-bold text-[#0840A5] hover:underline">Não achou? Pedir um processo</button></div>
          </main>
        </div>
      )}

      {asking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#081226]/50 p-4" role="dialog" aria-modal="true" aria-labelledby="kb-ask-title">
          <div className="w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 id="kb-ask-title" className="text-lg font-extrabold">Pedir um processo</h2>
              <button type="button" aria-label="Fechar" onClick={() => setAsking(false)} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <label htmlFor="kb-request" className="mt-3 block text-sm text-[#4A5873]">O que você precisava fazer e não achou?</label>
            <textarea id="kb-request" rows={4} value={request} onChange={(e) => setRequest(e.target.value)} className="mt-2 w-full rounded-lg border-[1.5px] border-[#DCE4F3] p-3 text-[15px] outline-none focus:border-[#0840A5]" placeholder="Ex.: como responder uma reclamação de cliente no ML" />
            <button type="button" disabled={!request.trim()} onClick={sendRequest} className="mt-4 min-h-[44px] w-full rounded-lg bg-[#0840A5] font-bold text-white disabled:opacity-50">Enviar pedido</button>
          </div>
        </div>
      )}
    </KbShell>
  );
}

function CatButton({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`flex min-h-[44px] shrink-0 items-center justify-between gap-3 rounded-lg px-3 text-left text-[15px] font-semibold ${active ? "bg-[#E6EEFF] text-[#0840A5]" : "text-[#081836] hover:bg-white"}`}>
      <span className="whitespace-nowrap">{label}</span>
      <span className="rounded-full border border-[#DCE4F3] bg-white px-2 py-0.5 text-xs font-bold text-[#4A5873]">{count}</span>
    </button>
  );
}
