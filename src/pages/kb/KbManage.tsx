import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Eye, EyeOff, ListChecks, Loader2, Plus, Trash2, Workflow } from "lucide-react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { AUDIENCE_LABEL, KB_PREFIX, KbAudience, KbCategory, KbError, KbLoading, KbShell, OnboardingStepView, dateBr } from "./kbShared";

interface Row { id: string; slug: string; title: string; category: string; audience: KbAudience; steps: number; version: number; archived: boolean; status: "rascunho" | "publicado" | "alterado"; publishedAt: string | null; updatedAt: string; updatedBy: string | null }
interface Question { id: string; process_id: string | null; processTitle: string | null; step_id: string | null; kind: "duvida" | "correcao" | "pedido"; text: string; user_name: string | null; from_client: boolean; created_at: string }
interface Manage { categories: KbCategory[]; processes: Row[]; questions: Question[] }

export const STATUS_LABEL: Record<Row["status"], { label: string; cls: string }> = {
  rascunho: { label: "Rascunho", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  publicado: { label: "Publicado", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  alterado: { label: "Publicado · alterações não publicadas", cls: "bg-blue-50 text-[#0840A5] border-blue-200" },
};
const KIND: Record<Question["kind"], string> = { duvida: "Dúvida", correcao: "Sugestão de correção", pedido: "Pedido de processo" };

/** /base-de-conhecimento/gerenciar: processos, etapas do onboarding, dúvidas e pedidos, categorias. */
export default function KbManage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("aba") as "processos" | "etapas" | "duvidas" | "categorias") || "processos";
  const q = useQuery<Manage>({ queryKey: ["kb", "manage"], queryFn: () => apiGet("/api/kb/manage") as Promise<Manage> });
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [choosing, setChoosing] = useState(false);

  const create = async () => {
    setChoosing(false);
    setCreating(true);
    try {
      const r = await apiPost("/api/kb/manage/processes", { title: "Novo processo" }) as { id: string };
      navigate(`${KB_PREFIX}/gerenciar/${r.id}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível criar."); setCreating(false); }
  };

  const tabs = [["processos", "Processos"], ["etapas", "Etapas"], ["duvidas", `Dúvidas e pedidos${q.data?.questions.length ? ` (${q.data.questions.length})` : ""}`], ["categorias", "Categorias"]] as const;
  return (
    <KbShell editor>
      <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight">Gerenciar processos</h1>
          <button type="button" onClick={() => setChoosing(true)} disabled={creating} className="ml-auto inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0840A5] px-5 font-bold text-white hover:bg-[#062F7A] disabled:opacity-70">
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Novo processo
          </button>
        </div>
        <nav aria-label="Seções" className="mt-5 flex flex-wrap gap-1 border-b border-[#DCE4F3]">
          {tabs.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setParams({ aba: k })} aria-current={tab === k ? "page" : undefined}
              className={`-mb-px min-h-[44px] border-b-2 px-4 text-[15px] font-bold ${tab === k ? "border-[#0840A5] text-[#0840A5]" : "border-transparent text-[#4A5873] hover:text-[#081836]"}`}>{label}</button>
          ))}
        </nav>
        {q.isLoading ? <KbLoading /> : !q.data ? <KbError error={q.error} /> : (
          <div className="mt-5">
            {tab === "processos" && <ProcessList rows={q.data.processes} onCreate={() => setChoosing(true)} />}
            {tab === "etapas" && <Steps />}
            {tab === "duvidas" && <Questions items={q.data.questions} />}
            {tab === "categorias" && <Categories items={q.data.categories} />}
          </div>
        )}
      </div>
      {choosing && (
        <div role="dialog" aria-modal="true" aria-labelledby="novo-tipo" className="fixed inset-0 z-50 flex items-center justify-center bg-[#081226]/50 p-4" onClick={() => setChoosing(false)}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-[#081836]" onClick={(e) => e.stopPropagation()}>
            <h2 id="novo-tipo" className="text-xl font-extrabold">O que você quer criar?</h2>
            <div className="mt-4 grid gap-3">
              <button type="button" onClick={create} className="flex items-start gap-3 rounded-xl border-[1.5px] border-[#DCE4F3] p-4 text-left hover:border-[#0840A5]">
                <ListChecks className="mt-0.5 h-5 w-5 shrink-0 text-[#0840A5]" />
                <span><span className="block font-extrabold">Processo de categoria</span><span className="mt-0.5 block text-sm text-[#4A5873]">Passo a passo completo, com prints e vídeos, que aparece na base para o time ou para clientes.</span></span>
              </button>
              <button type="button" onClick={() => navigate(`${KB_PREFIX}/gerenciar/etapas/nova`)} className="flex items-start gap-3 rounded-xl border-[1.5px] border-[#DCE4F3] p-4 text-left hover:border-[#0840A5]">
                <Workflow className="mt-0.5 h-5 w-5 shrink-0 text-[#0840A5]" />
                <span><span className="block font-extrabold">Etapa do onboarding</span><span className="mt-0.5 block text-sm text-[#4A5873]">Aparece para o cliente no link do cadastro, depois do formulário: título, descrição, passo a passo e vídeo.</span></span>
              </button>
            </div>
            <button type="button" onClick={() => setChoosing(false)} className="mt-4 min-h-[44px] w-full rounded-lg text-sm font-bold text-[#4A5873]">Cancelar</button>
          </div>
        </div>
      )}
    </KbShell>
  );
}

const STEP_KIND_LABEL: Record<OnboardingStepView["kind"], string> = {
  ml: "Fixa · botão Conectar Mercado Livre",
  colaborador: "Fixa · botão Já enviei o convite",
  custo: "Fixa · envio da planilha",
  extra: "Cliente marca Já fiz",
};

/** Aba Etapas: a ordem aqui é a ordem do link do cliente. */
function Steps() {
  const qc = useQueryClient();
  const q = useQuery<OnboardingStepView[]>({ queryKey: ["kb", "etapas"], queryFn: () => apiGet("/api/kb/manage/etapas") as Promise<OnboardingStepView[]> });
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); await qc.invalidateQueries({ queryKey: ["kb", "etapas"] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(false); setConfirmDelete(null); }
  };
  const move = (index: number, dir: -1 | 1) => {
    const list = [...(q.data || [])];
    const [item] = list.splice(index, 1);
    list.splice(index + dir, 0, item);
    void run(() => apiPut("/api/kb/manage/etapas/ordem", { ids: list.map((s) => s.id) }), "Ordem salva");
  };
  if (q.isLoading) return <KbLoading />;
  if (!q.data) return <KbError error={q.error} />;
  const list = q.data.filter((s) => !s.deleted);
  // Numeração do link do cliente: só as ativas contam ("Seus dados" é a 1).
  let n = 1;
  const numbers = list.map((s) => (s.active === false ? null : ++n));
  return (
    <div className="max-w-3xl">
      <p className="mb-3 text-sm text-[#4A5873]">O cliente vê as etapas ativas no link do cadastro, nesta ordem, depois de "Seus dados". Etapa inativa fica guardada aqui e some do link e da contagem até ser ativada de novo.</p>
      <ol className="flex flex-col gap-2">
        {list.map((s, i) => (
          <li key={s.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${s.active === false ? "border-dashed border-[#C9D3E6] bg-[#F6F8FC]" : "border-[#DCE4F3] bg-white"}`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${s.active === false ? "bg-[#E5E9F0] text-[#7A869C]" : "bg-[#E6EEFF] text-[#0840A5]"}`}>{numbers[i] ?? "–"}</span>
            <div className="min-w-0 flex-1">
              <Link to={`${KB_PREFIX}/gerenciar/etapas/${s.id}`} className={`font-bold hover:text-[#0840A5] hover:underline ${s.active === false ? "text-[#7A869C]" : "text-[#081836]"}`}>{s.title}</Link>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#4A5873]">
                {s.active === false && <span className="rounded-full bg-[#E5E9F0] px-2 py-0.5 font-bold text-[#4A5873]">Inativa</span>}
                {STEP_KIND_LABEL[s.kind]} · {s.steps.length} passo(s){s.videoEmbed ? " · vídeo" : ""}{s.updatedBy ? ` · ${s.updatedBy}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label={`Subir ${s.title}`} disabled={busy || i === 0} onClick={() => move(i, -1)} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#4A5873] hover:bg-[#EEF2F9] disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" aria-label={`Descer ${s.title}`} disabled={busy || i === list.length - 1} onClick={() => move(i, 1)} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#4A5873] hover:bg-[#EEF2F9] disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
              <Link to={`${KB_PREFIX}/gerenciar/etapas/${s.id}`} className="inline-flex min-h-[40px] items-center rounded-lg px-3 text-sm font-bold text-[#0840A5] hover:bg-[#E6EEFF]">Editar</Link>
              {(
                <button type="button" disabled={busy} onClick={() => run(() => apiPut(`/api/kb/manage/etapas/${s.id}/ativa`, { active: s.active === false }), s.active === false ? "Etapa ativada" : "Etapa inativada")}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-bold text-[#4A5873] hover:bg-[#EEF2F9]">
                  {s.active === false ? <><Eye className="h-4 w-4" /> Ativar</> : <><EyeOff className="h-4 w-4" /> Inativar</>}
                </button>
              )}
              {confirmDelete === s.id ? (
                <button type="button" disabled={busy} onClick={() => run(() => apiDelete(`/api/kb/manage/etapas/${s.id}`), "Etapa excluída")} className="min-h-[40px] rounded-lg bg-red-600 px-3 text-sm font-bold text-white">{s.kind === "extra" ? "Confirmar exclusão" : "Excluir etapa fixa?"}</button>
              ) : (
                <button type="button" aria-label={`Excluir ${s.title}`} disabled={busy} onClick={() => setConfirmDelete(s.id)} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#4A5873] hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
              )}
            </div>
          </li>
        ))}
      </ol>
      <Link to={`${KB_PREFIX}/gerenciar/etapas/nova`} className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0840A5] px-5 font-bold text-white hover:bg-[#062F7A]"><Plus className="h-4 w-4" /> Nova etapa</Link>
    </div>
  );
}

function ProcessList({ rows, onCreate }: { rows: Row[]; onCreate: () => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const list = rows.filter((r) => showArchived || !r.archived);
  if (!rows.length) {
    return (
      <div className="rounded-2xl border border-dashed border-[#B9C6DE] bg-white p-10 text-center">
        <p className="text-lg font-bold">Nenhum processo ainda.</p>
        <p className="mt-1 text-[#4A5873]">Crie o primeiro. Dá para colar um SOP do Cérebro e os passos vêm prontos.</p>
        <button type="button" onClick={onCreate} className="mt-4 min-h-[44px] rounded-lg bg-[#0840A5] px-5 font-bold text-white">Novo processo</button>
      </div>
    );
  }
  return (
    <>
      <label className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#4A5873]"><input type="checkbox" checked={showArchived} onChange={() => setShowArchived(!showArchived)} className="h-4 w-4 accent-[#0840A5]" />Mostrar arquivados</label>
      <div className="overflow-x-auto rounded-2xl border border-[#DCE4F3] bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-[#DCE4F3] text-xs uppercase tracking-wider text-[#4A5873]">
            <tr><th className="px-4 py-3">Processo</th><th className="px-4 py-3">Categoria</th><th className="px-4 py-3">Quem vê</th><th className="px-4 py-3">Situação</th><th className="px-4 py-3">Passos</th><th className="px-4 py-3">Última alteração</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F9]">
            {list.map((r) => (
              <tr key={r.id} className={r.archived ? "opacity-60" : ""}>
                <td className="px-4 py-3"><Link to={`${KB_PREFIX}/gerenciar/${r.id}`} className="font-bold text-[#081836] hover:text-[#0840A5] hover:underline">{r.title}</Link>{r.archived && <span className="ml-2 text-xs text-[#4A5873]">(arquivado)</span>}</td>
                <td className="px-4 py-3">{r.category}</td>
                <td className="px-4 py-3 whitespace-nowrap">{AUDIENCE_LABEL[r.audience || "operacional"]}</td>
                <td className="px-4 py-3"><span className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold ${STATUS_LABEL[r.status].cls}`}>{STATUS_LABEL[r.status].label}</span>{r.version > 0 && <span className="ml-2 text-xs text-[#4A5873]">v{r.version}</span>}</td>
                <td className="px-4 py-3">{r.steps}</td>
                <td className="px-4 py-3 text-[#4A5873]">{dateBr(r.updatedAt)}{r.updatedBy ? ` · ${r.updatedBy}` : ""}</td>
                <td className="px-4 py-3 text-right"><Link to={`${KB_PREFIX}/gerenciar/${r.id}`} className="font-bold text-[#0840A5] hover:underline">Editar</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Questions({ items }: { items: Question[] }) {
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answer = async (id: string) => {
    try {
      await apiPost(`/api/kb/manage/questions/${id}/answer`, { answer: answers[id] });
      toast.success("Resposta salva. Ela aparece no passo para todo o time.");
      qc.invalidateQueries({ queryKey: ["kb"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  if (!items.length) return <p className="rounded-2xl border border-[#DCE4F3] bg-white p-8 text-center text-[#4A5873]">Nenhuma dúvida ou pedido em aberto.</p>;
  return (
    <div className="flex flex-col gap-3">
      {items.map((it) => (
        <div key={it.id} className="rounded-2xl border border-[#DCE4F3] bg-white p-5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-[#E6EEFF] px-2.5 py-1 text-[#0840A5]">{KIND[it.kind]}</span>
            {it.from_client && <span className="rounded-full bg-[#081226] px-2.5 py-1 text-white">Cliente</span>}
            <span className="text-[#4A5873]">{it.user_name || "Alguém"} · {dateBr(it.created_at)}</span>
            {it.process_id && <Link to={`${KB_PREFIX}/gerenciar/${it.process_id}`} className="text-[#0840A5] hover:underline">{it.processTitle || "Abrir processo"}</Link>}
          </div>
          <p className="mt-2.5 text-[15px] leading-relaxed">{it.text}</p>
          {it.kind === "pedido" ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <input aria-label="Resposta" value={answers[it.id] || ""} onChange={(e) => setAnswers({ ...answers, [it.id]: e.target.value })} placeholder="Ex.: criado, está em Anúncios" className="h-10 min-w-0 flex-1 rounded-lg border-[1.5px] border-[#DCE4F3] px-3 text-sm outline-none focus:border-[#0840A5]" />
              <button type="button" disabled={!answers[it.id]?.trim()} onClick={() => answer(it.id)} className="min-h-[40px] rounded-lg bg-[#0840A5] px-4 text-sm font-bold text-white disabled:opacity-50">Marcar como resolvido</button>
            </div>
          ) : (
            <div className="mt-3">
              <textarea aria-label="Resposta" rows={2} value={answers[it.id] || ""} onChange={(e) => setAnswers({ ...answers, [it.id]: e.target.value })} placeholder={it.kind === "duvida" ? (it.from_client ? "Responda: a resposta aparece no passo para quem vê o processo" : "Responda: a resposta aparece no passo para o time") : "O que foi feito com a sugestão"} className="w-full rounded-lg border-[1.5px] border-[#DCE4F3] p-2.5 text-sm outline-none focus:border-[#0840A5]" />
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={!answers[it.id]?.trim()} onClick={() => answer(it.id)} className="min-h-[40px] rounded-lg bg-[#0840A5] px-4 text-sm font-bold text-white disabled:opacity-50">Responder</button>
                {it.process_id && <Link to={`${KB_PREFIX}/gerenciar/${it.process_id}`} className="inline-flex min-h-[40px] items-center rounded-lg border-[1.5px] border-[#DCE4F3] px-4 text-sm font-bold">Atualizar o passo</Link>}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Categories({ items }: { items: KbCategory[] }) {
  const qc = useQueryClient();
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(items.map((c) => [c.id, c.name])));
  const [fresh, setFresh] = useState("");
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); qc.invalidateQueries({ queryKey: ["kb"] }); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  return (
    <div className="max-w-xl rounded-2xl border border-[#DCE4F3] bg-white p-5">
      <p className="mb-3 text-sm text-[#4A5873]">A ordem aqui é a ordem do menu da base.</p>
      <ul className="flex flex-col gap-2">
        {items.map((c, i) => (
          <li key={c.id} className="flex items-center gap-2">
            <span className="w-6 text-right text-sm font-bold text-[#4A5873]">{i + 1}</span>
            <input aria-label={`Nome da categoria ${c.name}`} value={names[c.id] ?? c.name} onChange={(e) => setNames({ ...names, [c.id]: e.target.value })} className="h-10 min-w-0 flex-1 rounded-lg border-[1.5px] border-[#DCE4F3] px-3 text-sm outline-none focus:border-[#0840A5]" />
            <button type="button" disabled={(names[c.id] ?? c.name) === c.name} onClick={() => run(() => apiPut(`/api/kb/manage/categories/${c.id}`, { name: names[c.id], position: c.position }), "Categoria salva")} className="min-h-[40px] rounded-lg border-[1.5px] border-[#DCE4F3] px-3 text-sm font-bold disabled:opacity-40">Salvar</button>
            <button type="button" aria-label={`Excluir ${c.name}`} onClick={() => run(() => apiDelete(`/api/kb/manage/categories/${c.id}`), "Categoria excluída")} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#4A5873] hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2 border-t border-[#EEF2F9] pt-4">
        <input aria-label="Nova categoria" value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder="Nova categoria" className="h-10 min-w-0 flex-1 rounded-lg border-[1.5px] border-[#DCE4F3] px-3 text-sm outline-none focus:border-[#0840A5]" />
        <button type="button" disabled={!fresh.trim()} onClick={() => run(async () => { await apiPost("/api/kb/manage/categories", { name: fresh, position: items.length }); setFresh(""); }, "Categoria criada")} className="min-h-[40px] rounded-lg bg-[#0840A5] px-4 text-sm font-bold text-white disabled:opacity-50">Adicionar</button>
      </div>
    </div>
  );
}
