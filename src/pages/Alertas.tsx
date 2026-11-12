import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bot, CheckCircle2, ChevronDown, ExternalLink, Loader2, RefreshCw, Search, Settings2 } from "lucide-react";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { isPublicidadePlan, useRobotDailyTasks, type RobotDailyGroup, type RobotDailyTask } from "@/hooks/useRobotDailyTasks";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Alertas (só Publicidade): as tarefas que o robô identificou na última rodada da conta. */
export default function Alertas() {
  const { user, role, roleData, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { data, isLoading, isFetching, refetch, setDone, enabled } = useRobotDailyTasks();
  const [q, setQ] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) navigate("/login");
    else if (isCliente(role) && !isPublicidadePlan(roleData?.plano)) navigate("/overview");
  }, [authLoading, user, role, roleData?.plano, navigate]);

  const groups = useMemo(() => {
    const term = norm(q.trim());
    return (data?.groups || []).map((g) => ({
      ...g,
      tasks: g.tasks.filter((t) => (showDone || !t.doneAt) && (!term || norm(`${t.itemId} ${t.title || ""}`).includes(term))),
    })).filter((g) => g.tasks.length > 0);
  }, [data, q, showDone]);

  const toggle = async (g: RobotDailyGroup, t: RobotDailyTask) => {
    if (!data?.runDay) return;
    const id = `${g.key}:${t.itemId}`;
    setBusy(id);
    try {
      await setDone(data.runDay, g.key, t.itemId, !t.doneAt);
      toast({ title: t.doneAt ? "Tarefa reaberta" : "Tarefa concluída" });
    } catch {
      toast({ title: "Não foi possível salvar", description: "Tente de novo em instantes.", variant: "destructive" });
    } finally { setBusy(null); }
  };

  return (
    <div className="flex-1 flex flex-col">
      <div className="border-b bg-white sticky top-0 z-40 shadow-sm">
        <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SidebarTrigger className="md:hidden" />
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-bold text-slate-900">Alertas</h1>
              <p className="text-xs text-slate-500">Tarefas diárias que o robô identificou na sua conta</p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="gap-2" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Atualizar
          </Button>
        </div>
      </div>

      <div className="flex-1 p-4 md:p-6 space-y-4 bg-slate-50/50">
        {!enabled ? (
          <Empty title="Escolha uma conta de Publicidade" text="As tarefas diárias do robô aparecem para as contas do plano Publicidade." />
        ) : isLoading ? (
          <div className="flex h-[300px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-blue-500" /></div>
        ) : data === null ? (
          <Empty title="Disponível só para Publicidade" text="Esta conta não é do plano Publicidade." />
        ) : (
          <>
            {!data?.robotActive && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <Bot className="h-5 w-5 shrink-0" />
                <span className="flex-1">O robô está desligado para a sua conta. Enquanto isso, não entram tarefas novas.</span>
                <Button size="sm" variant="outline" className="gap-1.5 bg-white" onClick={() => navigate("/settings?tab=robo")}><Settings2 className="h-4 w-4" /> Configurar robô</Button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl bg-white px-4 py-3 shadow-sm">
                <p className="text-2xl font-black text-slate-900">{data?.open ?? 0}<span className="text-sm font-semibold text-slate-400"> de {data?.total ?? 0}</span></p>
                <p className="text-xs text-slate-500">tarefas em aberto{data?.runDay ? ` · análise de ${br(data.runDay)}` : ""}</p>
              </div>
              <label className="relative min-w-[220px] flex-1">
                <span className="sr-only">Buscar anúncio</span>
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <Input className="h-9 bg-white pl-8" placeholder="Buscar por título ou MLB" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" className="h-4 w-4" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Mostrar concluídas
              </label>
            </div>

            {!data?.runDay ? (
              <Empty title="Ainda sem análise" text="O robô roda toda madrugada. As tarefas da sua conta aparecem aqui depois da primeira rodada." />
            ) : groups.length === 0 ? (
              <Empty ok title={data.open === 0 ? "Tudo certo!" : "Nada com esse filtro"} text={data.open === 0 ? "Nenhuma tarefa em aberto na última análise do robô." : "Mude a busca ou marque “Mostrar concluídas”."} />
            ) : groups.map((g) => {
              const isClosed = closed[g.key];
              return (
                <section key={g.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                  <button type="button" onClick={() => setClosed((c) => ({ ...c, [g.key]: !c[g.key] }))} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900">{g.label} <span className="ml-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">{g.open} em aberto</span></p>
                      {g.description && <p className="mt-0.5 text-xs text-slate-500">{g.description}</p>}
                    </div>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", isClosed && "-rotate-90")} />
                  </button>
                  {!isClosed && (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                      {g.tasks.map((t) => {
                        const id = `${g.key}:${t.itemId}`;
                        return (
                          <li key={id} className={cn("flex items-start gap-3 px-4 py-3", t.doneAt && "bg-slate-50/70")}>
                            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-100 bg-white">
                              {t.thumbnail && <img src={t.thumbnail.replace("http://", "https://")} alt="" className="h-full w-full object-contain" />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className={cn("text-sm font-semibold text-slate-800 line-clamp-1", t.doneAt && "text-slate-400 line-through")}>{t.title || t.itemId}</p>
                              <p className="text-[11px] text-slate-400">{t.itemId}</p>
                              {t.detail && <p className="mt-1 whitespace-pre-line text-xs text-slate-600 line-clamp-3">{t.detail}</p>}
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                              {t.permalink && (
                                <a href={t.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                                  <ExternalLink className="h-3.5 w-3.5" /> Ver anúncio
                                </a>
                              )}
                              <Button size="sm" variant={t.doneAt ? "ghost" : "outline"} className="h-8 gap-1.5" disabled={busy === id} onClick={() => toggle(g, t)}>
                                {busy === id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className={cn("h-3.5 w-3.5", !t.doneAt && "text-emerald-600")} />}
                                {t.doneAt ? "Reabrir" : "Concluir"}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function Empty({ title, text, ok }: { title: string; text: string; ok?: boolean }) {
  return (
    <div className={cn("flex items-center gap-4 rounded-xl p-6 shadow-sm", ok ? "bg-emerald-50/60" : "bg-white")}>
      <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", ok ? "bg-emerald-100" : "bg-slate-100")}>
        {ok ? <CheckCircle2 className="h-6 w-6 text-emerald-600" /> : <Bot className="h-6 w-6 text-slate-500" />}
      </div>
      <div><p className={cn("text-sm font-bold", ok ? "text-emerald-800" : "text-slate-800")}>{title}</p><p className="mt-0.5 text-xs text-slate-500">{text}</p></div>
    </div>
  );
}
