import { useEffect, useMemo, useState } from "react";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronsUpDown,
  X,
  ExternalLink,
  RefreshCw,
  Search,
  HelpCircle,
  ChevronRight,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { ClickUpEvent } from "@/hooks/useClickUpEvents";

/**
 * Blocos compartilhados entre o Controle operacional (time) e a Gestão
 * operacional (admin): fila de tarefas com subtarefas, painel lateral com
 * comentários, "Quem está fazendo o quê" e "Clientes sem entrega".
 */

export type RoutineSignalKey =
  | "overdue"
  | "dueToday"
  | "dueTomorrow"
  | "unassigned"
  | "stalled"
  | "reviewWaiting"
  | "postponed"
  | "robotStandBy"
  | "noDueDate"
  | "completedToday";

export type FlowStage = "stand_by" | "iniciado" | "em_processo" | "revisao" | "concluido";

export interface RoutineTask {
  taskId: string;
  name: string;
  url: string;
  listName: string;
  listKind: "anuncio" | "gerais" | "outra";
  ownerId: string | null;
  clientName: string;
  status: string;
  statusColor: string | null;
  assignees: Array<{ id: string; name: string }>;
  dateCreated: number | null;
  dueDate: number | null;
  updatedAt: number | null;
  dateDone: number | null;
  completed: boolean;
  flowStage: FlowStage | null;
  subtasks: { done: number; total: number };
  dueDateChanges: number;
  signals: Array<{ key: RoutineSignalKey; label: string; weight: number }>;
  attention: boolean;
  parentId: string | null;
  parentName: string | null;
  /** false quando o item só aparece como contexto (filtro de responsável). */
  counted: boolean;
  /** Subtarefas visíveis (só nas linhas de pai). */
  children?: RoutineTask[];
}

export interface OperationalRoutine {
  responseVersion: number;
  generatedAt: number;
  dueDateHistorySince: string | null;
  today: string;
  counts: Record<QueueTab, number> & { clientsWithoutDelivery: number; activeClients: number; open: number; openParents: number };
  tasks: RoutineTask[];
  people: Array<{ id: string; name: string; open: number; executing: number; standBy: number; review: number; overdue: number; completedToday: number }>;
  clientsWithoutDelivery: Array<{ ownerId: string; clientName: string; lastDeliveryAt: number | null; daysWithoutDelivery: number | null; openTasks: number }>;
}

// Tons semânticos já usados no painel (cards e badges).
export const TONE = {
  error: "bg-red-50 text-red-600",
  warning: "bg-amber-50 text-amber-700",
  info: "bg-blue-50 text-blue-600",
  success: "bg-emerald-50 text-emerald-700",
  neutral: "bg-slate-100 text-slate-600",
} as const;
export type Tone = keyof typeof TONE;

export const SIGNAL_TONE: Record<RoutineSignalKey, Tone> = {
  overdue: "error",
  dueToday: "neutral",
  dueTomorrow: "neutral",
  unassigned: "info",
  stalled: "warning",
  reviewWaiting: "warning",
  postponed: "warning",
  robotStandBy: "warning",
  noDueDate: "neutral",
  completedToday: "success",
};

export type QueueTab = "all" | "attention" | RoutineSignalKey;
export const FILTER_OPTIONS: Array<{ key: QueueTab; label: string; rule: string }> = [
  { key: "all", label: "Todas", rule: "Todas as tarefas abertas: tarefas e subtarefas visíveis (status diferente de Concluído)" },
  { key: "attention", label: "Precisa de atenção", rule: "Atrasadas, paradas, sem responsável, revisão esperando ou adiadas mais de 3 vezes" },
  { key: "overdue", label: "Atrasadas", rule: "Aberta com vencimento antes de hoje (tarefa ou subtarefa)" },
  { key: "dueToday", label: "Vencem hoje", rule: "Aberta com vencimento hoje" },
  { key: "dueTomorrow", label: "Vencem amanhã", rule: "Aberta com vencimento amanhã" },
  { key: "unassigned", label: "Sem responsável", rule: "Aberta sem responsável" },
  { key: "stalled", label: "Paradas", rule: "Iniciado/em processo sem atualização há 2+ dias úteis" },
  { key: "reviewWaiting", label: "Revisão esperando", rule: "Em revisão há 1 dia ou mais" },
  { key: "postponed", label: "Adiadas mais de 3 vezes", rule: "Vencimento alterado 4 vezes ou mais" },
  { key: "robotStandBy", label: "Stand by do robô", rule: "[ROBÔ] em stand by criada há 3+ dias" },
  { key: "noDueDate", label: "Sem data", rule: "Aberta sem vencimento" },
  { key: "completedToday", label: "Concluídas hoje", rule: "Tarefa (pai) com status Concluído e data de hoje" },
];
export const CLIENTS_WITHOUT_DELIVERY_RULE = "Cliente ativo sem conclusão de tarefa (pai) há 3+ dias";

export const FLOW_STEPS: Array<{ key: FlowStage; label: string }> = [
  { key: "stand_by", label: "Stand by" },
  { key: "iniciado", label: "Iniciado" },
  { key: "em_processo", label: "Em processo" },
  { key: "revisao", label: "Revisão" },
  { key: "concluido", label: "Concluído" },
];

const QUEUE_PAGE_SIZE = 25;

export function formatShortDate(value: number | null) {
  return value ? new Date(value).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
}

export function formatDateTime(value: number | null) {
  return value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
}

export function relativeTime(value: number | undefined, now: number) {
  if (!value) return "—";
  const minutes = Math.max(0, Math.floor((now - value) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `há ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

export function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold", TONE[tone], className)}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  return <span className="inline-flex items-center whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">{status || "—"}</span>;
}

export function SignalBadge({ task, emptyLabel = "—" }: { task: RoutineTask; emptyLabel?: string }) {
  const signal = task.signals[0];
  if (!signal) return <span className="text-xs text-slate-400">{emptyLabel}</span>;
  return <ToneBadge tone={SIGNAL_TONE[signal.key]}>{signal.label}</ToneBadge>;
}

export function assigneeNames(task: RoutineTask) {
  return task.assignees.length ? task.assignees.map((assignee) => assignee.name).join(", ") : "Sem responsável";
}

// Mesmas regras de server/src/services/operationalQueueRows.ts (contagem por item).
export const ATTENTION_KEYS: RoutineSignalKey[] = ["overdue", "stalled", "unassigned", "reviewWaiting", "postponed"];
export function itemMatches(item: RoutineTask, key: QueueTab) {
  if (!item.counted) return false;
  if (key === "all") return !item.completed;
  if (key === "attention") return item.signals.some((signal) => ATTENTION_KEYS.includes(signal.key));
  return item.signals.some((signal) => signal.key === key);
}
export function rowItems(row: RoutineTask) {
  return [row, ...(row.children || [])];
}
export function rowMatches(row: RoutineTask, key: QueueTab) {
  return rowItems(row).some((item) => itemMatches(item, key));
}
export interface QueueRowView {
  row: RoutineTask;
  /** Subtarefas destacadas (com o sinal do filtro ou achadas pela busca). */
  highlighted: Set<string>;
}
/** Com busca: procura em todas as tarefas abertas (ignora o filtro). */
export function buildQueueRows(rows: RoutineTask[], key: QueueTab, search: string): QueueRowView[] {
  const term = search.trim().toLowerCase();
  if (term) {
    const hit = (item: RoutineTask) => item.name.toLowerCase().includes(term) || item.taskId.toLowerCase().includes(term);
    return rows
      .map((row) => ({ row, parentHit: hit(row), childHits: (row.children || []).filter(hit).map((child) => child.taskId) }))
      .filter((result) => result.parentHit || result.childHits.length)
      .map((result) => ({ row: result.row, highlighted: new Set(result.childHits) }));
  }
  return rows
    .filter((row) => rowMatches(row, key))
    .map((row) => ({
      row,
      highlighted: new Set(key === "all" ? [] : (row.children || []).filter((child) => itemMatches(child, key)).map((child) => child.taskId)),
    }));
}

interface TaskCommentsResponse {
  taskId: string;
  status: "ok" | "loading" | "throttled";
  message: string | null;
  checkedAt: string | null;
  source: "database" | "clickup";
  comments: Array<{ id: string; authorName: string; date: number | null; text: string; resolved: boolean }>;
}

const URL_PATTERN = /(https?:\/\/[^\s<>"']+)/g;

/** Texto do comentário como texto puro; só links http(s) viram <a>. Nada de HTML. */
function CommentText({ text }: { text: string }) {
  const parts = text.split(URL_PATTERN);
  return (
    <p className="whitespace-pre-wrap break-words text-sm text-slate-700">
      {parts.map((part, index) => index % 2 === 1
        ? <a key={index} href={part} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-600 underline underline-offset-2">{part}</a>
        : <span key={index}>{part}</span>)}
    </p>
  );
}

const REFRESH_COOLDOWN_MS = 60_000;

// Recebe os eventos do useClickUpEvents da tela (um único canal Realtime:
// abrir outro "clickup-events" reaproveitaria e depois removeria o mesmo canal).
function TaskComments({ taskId, clickUpEvents }: { taskId: string; clickUpEvents: ClickUpEvent[] }) {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshAt, setLastRefreshAt] = useState<Record<string, number>>({});
  const [clock, setClock] = useState(() => Date.now());
  const query = useQuery<TaskCommentsResponse>({
    queryKey: ["task-comments", taskId],
    queryFn: () => apiGet(`/api/clickup/task-comments/${encodeURIComponent(taskId)}`) as Promise<TaskCommentsResponse>,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    retry: false,
    // Se o ClickUp pediu para esperar, tenta de novo sozinho em alguns segundos.
    refetchInterval: (current) => current.state.data?.status === "loading" ? 15_000 : false,
  });
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);
  const cooldownLeft = Math.max(0, (lastRefreshAt[taskId] || 0) + REFRESH_COOLDOWN_MS - clock);

  // Aviso em tempo real: comentário novo/editado nesta tarefa → relê do banco
  // (o endpoint lê do banco quando a tarefa já foi conferida; sem polling).
  const latestCommentEvent = clickUpEvents.find((event) => event.task_id === taskId && String(event.event).startsWith("taskComment"));
  const latestCommentEventKey = latestCommentEvent ? `${latestCommentEvent.event}:${latestCommentEvent.timestamp}` : null;
  useEffect(() => {
    if (!latestCommentEventKey) return;
    void queryClient.invalidateQueries({ queryKey: ["task-comments", taskId] });
  }, [latestCommentEventKey, queryClient, taskId]);

  const refresh = async () => {
    if (refreshing || cooldownLeft > 0) return;
    setRefreshing(true);
    setLastRefreshAt((current) => ({ ...current, [taskId]: Date.now() }));
    try {
      const result = await apiPost(`/api/clickup/task-comments/${encodeURIComponent(taskId)}/refresh`) as TaskCommentsResponse;
      queryClient.setQueryData(["task-comments", taskId], result);
    } catch {
      queryClient.setQueryData(["task-comments", taskId], (current: TaskCommentsResponse | undefined) => current
        ? { ...current, status: "loading", message: "Comentários carregando, tente em instantes." }
        : current);
    } finally {
      setRefreshing(false);
    }
  };

  const data = query.data;
  return (
    <section aria-labelledby="task-comments-title" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p id="task-comments-title" className="text-xs font-medium uppercase tracking-wide text-slate-400">Comentários</p>
        <Button type="button" variant="outline" size="sm" onClick={refresh} disabled={refreshing || cooldownLeft > 0 || query.isLoading}>
          <RefreshCw className={cn("mr-2 h-3.5 w-3.5", refreshing && "animate-spin")} />
          {cooldownLeft > 0 ? `Atualizar (${Math.ceil(cooldownLeft / 1000)}s)` : "Atualizar comentários"}
        </Button>
      </div>
      {query.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" />Carregando comentários…</div>
      ) : query.isError ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">Comentários carregando, tente em instantes.</p>
      ) : data ? (
        <>
          {data.message && (
            <p className={cn("rounded-md px-3 py-2 text-xs", data.status === "loading" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600")}>{data.message}</p>
          )}
          {data.comments.length ? (
            <ol className="space-y-3">
              {data.comments.map((comment) => (
                <li key={comment.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="font-semibold text-slate-900">{comment.authorName}</span>
                    <span className="text-slate-400">{formatDateTime(comment.date)}</span>
                  </div>
                  <CommentText text={comment.text} />
                  {comment.resolved && <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Resolvido</span>}
                </li>
              ))}
            </ol>
          ) : data.status !== "loading" ? <p className="py-2 text-sm text-slate-400">Nenhum comentário nesta tarefa.</p> : null}
          <p className="text-[11px] text-slate-400">
            {data.checkedAt ? `Conferido no ClickUp em ${formatDateTime(new Date(data.checkedAt).getTime())}` : "Ainda não conferido no ClickUp."}
          </p>
        </>
      ) : null}
    </section>
  );
}

export function TaskDetailDrawer({ task, onClose, clickUpEvents }: { task: RoutineTask | null; onClose: () => void; clickUpEvents: ClickUpEvent[] }) {
  const currentStep = task ? FLOW_STEPS.findIndex((step) => step.key === task.flowStage) : -1;
  const rows: Array<[string, string]> = task ? [
    ...(task.parentId ? [["Tarefa pai", task.parentName || task.parentId] as [string, string]] : []),
    ["Cliente", task.clientName],
    ["Lista", task.listName || "—"],
    ["Responsável", assigneeNames(task)],
    ["Criada em", formatShortDate(task.dateCreated)],
    ["Vencimento", task.dueDate ? formatShortDate(task.dueDate) : "Sem data"],
    ["Vencimento alterado", `${task.dueDateChanges} ${task.dueDateChanges === 1 ? "vez" : "vezes"}`],
    ["Última atualização", formatDateTime(task.updatedAt)],
    ...(task.parentId ? [] : [["Subtarefas", task.subtasks.total ? `${task.subtasks.done} de ${task.subtasks.total} concluídas` : "Nenhuma"] as [string, string]]),
  ] : [];
  return (
    <Sheet open={Boolean(task)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto border-slate-200 bg-white p-0 sm:max-w-lg">
        {task && (
          <div className="space-y-5 p-6">
            <SheetHeader className="space-y-3 pr-6 text-left">
              <SheetTitle className="text-base">{task.parentId ? "Detalhe da subtarefa" : "Detalhe da tarefa"}</SheetTitle>
              <SheetDescription asChild>
                <div>
                  <p className="break-words text-sm font-semibold text-slate-900">{task.name}</p>
                  <p className="mt-1 font-mono text-xs text-slate-400">ID: {task.taskId}</p>
                </div>
              </SheetDescription>
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={task.status} />
                {task.signals.map((signal) => <ToneBadge key={signal.key} tone={SIGNAL_TONE[signal.key]}>{signal.label}</ToneBadge>)}
              </div>
            </SheetHeader>
            <dl className="divide-y divide-slate-100 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2">
                  <dt className="shrink-0 text-slate-500">{label}</dt>
                  <dd className="min-w-0 text-right font-medium text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Caminho no fluxo</p>
              <ol className="flex flex-wrap items-center gap-1.5 text-xs">
                {FLOW_STEPS.map((step, index) => (
                  <li key={step.key} className="flex items-center gap-1.5">
                    <span aria-current={index === currentStep ? "step" : undefined} className={cn(
                      "rounded-full px-2.5 py-1 font-semibold",
                      index === currentStep ? "bg-blue-600 text-white" : index < currentStep ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-500",
                    )}>{step.label}</span>
                    {index < FLOW_STEPS.length - 1 && <span className="text-slate-300">→</span>}
                  </li>
                ))}
              </ol>
              {currentStep < 0 && <p className="mt-2 text-xs text-slate-400">O status "{task.status}" não faz parte deste caminho.</p>}
            </div>
            <Button asChild className="w-full">
              <a href={task.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Abrir no ClickUp</a>
            </Button>
            <div className="border-t border-slate-100 pt-5">
              <TaskComments key={task.taskId} taskId={task.taskId} clickUpEvents={clickUpEvents} />
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}


/** Fila de tarefas (seletor da rotina do dia, busca global, subtarefas, painel lateral). */
export function OperationalQueue({ routine, clickUpEvents, onClientsShortcut, resetKey = "", containerRef }: {
  routine: OperationalRoutine;
  clickUpEvents: ClickUpEvent[];
  onClientsShortcut?: () => void;
  resetKey?: string;
  containerRef?: React.Ref<HTMLDivElement>;
}) {
  const [search, setSearch] = useState("");
  const [queueTab, setQueueTab] = useState<QueueTab>("attention");
  const [filterOpen, setFilterOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const [queuePage, setQueuePage] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const queueRows = useMemo(() => buildQueueRows(routine.tasks || [], queueTab, search), [routine.tasks, queueTab, search]);
  const searching = Boolean(search.trim());
  const itemsShown = queueRows.reduce((total, view) => total + (searching
    ? 1 + view.highlighted.size
    : rowItems(view.row).filter((item) => itemMatches(item, queueTab)).length), 0);
  const pageCount = Math.max(1, Math.ceil(queueRows.length / QUEUE_PAGE_SIZE));
  const currentPage = Math.min(queuePage, pageCount - 1);
  const pageRows = queueRows.slice(currentPage * QUEUE_PAGE_SIZE, (currentPage + 1) * QUEUE_PAGE_SIZE);
  const allItems = useMemo(() => (routine.tasks || []).flatMap(rowItems), [routine.tasks]);
  const selectedTask = allItems.find((task) => task.taskId === selectedTaskId) || null;
  const isExpanded = (view: QueueRowView) => expandedOverrides[view.row.taskId] ?? view.highlighted.size > 0;
  const toggleExpanded = (view: QueueRowView) => setExpandedOverrides((current) => ({ ...current, [view.row.taskId]: !isExpanded(view) }));

  useEffect(() => { setQueuePage(0); setExpandedOverrides({}); }, [queueTab, search, resetKey]);

  const selectFilter = (key: QueueTab | "clientsWithoutDelivery") => {
    setFilterOpen(false);
    if (key === "clientsWithoutDelivery") {
      onClientsShortcut?.();
      return;
    }
    setQueueTab(key);
  };
  const filterCount = (key: QueueTab) => Number(routine.counts[key] || 0);
  const activeFilter = FILTER_OPTIONS.find((option) => option.key === queueTab) || FILTER_OPTIONS[1];

  return (
    <div ref={containerRef} className="scroll-mt-20">
            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader className="space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                    <CardTitle className="shrink-0 text-base">Fila de tarefas</CardTitle>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Popover open={filterOpen} onOpenChange={setFilterOpen}>
                        <PopoverTrigger asChild>
                          <Button variant="outline" role="combobox" aria-expanded={filterOpen} aria-label="Filtro da rotina do dia" className="flex h-10 w-full min-w-0 justify-between bg-background px-3 font-normal sm:w-[280px]">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate">{activeFilter.label}</span>
                              <span className="text-xs font-bold text-slate-500">{filterCount(activeFilter.key).toLocaleString("pt-BR")}</span>
                            </span>
                            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[300px] p-0" align="start">
                          <Command>
                            <CommandInput placeholder="Buscar filtro..." />
                            <CommandList>
                              <CommandEmpty>Nenhum filtro encontrado.</CommandEmpty>
                              <CommandGroup heading="Rotina do dia">
                                {FILTER_OPTIONS.map((option) => (
                                  <CommandItem key={option.key} value={option.label} onSelect={() => selectFilter(option.key)}>
                                    <Check className={cn("mr-2 h-4 w-4", queueTab === option.key ? "opacity-100" : "opacity-0")} />
                                    <span className="flex-1">{option.label}</span>
                                    <span className={cn("ml-3 text-xs font-bold", option.key === "overdue" && filterCount(option.key) > 0 ? "text-red-600" : "text-slate-500")}>{filterCount(option.key).toLocaleString("pt-BR")}</span>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                              <CommandGroup heading="Clientes">
                                <CommandItem value="Clientes sem entrega" onSelect={() => selectFilter("clientsWithoutDelivery")}>
                                  <span className="ml-6 flex-1">Clientes sem entrega</span>
                                  <span className="ml-3 text-xs font-bold text-slate-500">{Number(routine.counts.clientsWithoutDelivery || 0).toLocaleString("pt-BR")}</span>
                                </CommandItem>
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-slate-500" aria-label="O que significa cada filtro" onClick={() => setHelpOpen(true)}>
                        <HelpCircle className="h-5 w-5" />
                      </Button>
                    </div>
                  </div>
                  <div className="w-full space-y-1 lg:w-auto lg:min-w-[300px] lg:max-w-sm">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input aria-label="Buscar tarefa por nome ou ID" className="pl-9" placeholder="Buscar em todas as tarefas (nome ou ID)" value={search} onChange={(event) => setSearch(event.target.value)} />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
                  <span className="text-slate-500">Mostrando:</span>
                  <span className="font-semibold text-slate-900">{searching ? `Busca em todas as tarefas abertas` : activeFilter.label}</span>
                  <span className="text-slate-500">· {queueRows.length.toLocaleString("pt-BR")} {queueRows.length === 1 ? "tarefa" : "tarefas"}{!searching && itemsShown !== queueRows.length ? ` (${itemsShown.toLocaleString("pt-BR")} itens com subtarefas)` : ""} · ordenadas por gravidade</span>
                  {(searching || queueTab !== "attention") && (
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => { setSearch(""); setQueueTab("attention"); }}>
                      <X className="mr-1 h-3.5 w-3.5" />Limpar
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {pageRows.length ? (
                  <>
                    <div className="max-h-[640px] overflow-auto">
                      <table className="w-full min-w-[980px] text-left text-sm">
                        <thead className="sticky top-0 z-10 border-b bg-white text-xs uppercase tracking-wide text-slate-400">
                          <tr>
                            <th className="pb-3 pr-3">Tarefa</th>
                            <th className="pb-3 pr-3">Cliente</th>
                            <th className="pb-3 pr-3">Status</th>
                            <th className="pb-3 pr-3">Responsável</th>
                            <th className="pb-3 pr-3">Criada</th>
                            <th className="pb-3 pr-3">Vence</th>
                            <th className="pb-3 pr-3">Última atualização</th>
                            <th className="pb-3">Sinal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pageRows.flatMap((view) => {
                            const task = view.row;
                            const children = task.children || [];
                            const expanded = children.length > 0 && isExpanded(view);
                            const open = (item: RoutineTask) => setSelectedTaskId(item.taskId);
                            const rowProps = (item: RoutineTask) => ({
                              tabIndex: 0,
                              onClick: () => open(item),
                              onKeyDown: (event: React.KeyboardEvent) => {
                                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(item); }
                              },
                            });
                            const parentRow = (
                              <tr
                                key={task.taskId}
                                aria-label={`Abrir detalhe da tarefa ${task.name}`}
                                {...rowProps(task)}
                                className={cn("cursor-pointer hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", selectedTaskId === task.taskId && "bg-blue-50/60")}
                              >
                                <td className="max-w-[300px] py-3 pr-3">
                                  <p className="truncate font-semibold text-slate-900" title={task.name}>{task.name}</p>
                                  <p className="truncate text-xs text-slate-400">{task.listName || "—"} · <span className="font-mono">{task.taskId}</span></p>
                                  {children.length > 0 && (
                                    <button
                                      type="button"
                                      aria-expanded={expanded}
                                      onClick={(event) => { event.stopPropagation(); toggleExpanded(view); }}
                                      onKeyDown={(event) => event.stopPropagation()}
                                      className="mt-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                      {children.length} {children.length === 1 ? "subtarefa" : "subtarefas"}
                                    </button>
                                  )}
                                </td>
                                <td className="py-3 pr-3 text-slate-600">{task.clientName}</td>
                                <td className="py-3 pr-3"><StatusBadge status={task.status} /></td>
                                <td className="max-w-[180px] truncate py-3 pr-3 text-slate-600" title={assigneeNames(task)}>{assigneeNames(task)}</td>
                                <td className="whitespace-nowrap py-3 pr-3 text-slate-500">{formatShortDate(task.dateCreated)}</td>
                                <td className="whitespace-nowrap py-3 pr-3 text-slate-500">{task.dueDate ? formatShortDate(task.dueDate) : "Sem data"}</td>
                                <td className="whitespace-nowrap py-3 pr-3 text-slate-500">{formatShortDate(task.updatedAt)}</td>
                                <td className="py-3"><SignalBadge task={task} emptyLabel={searching ? "sem sinal" : "—"} /></td>
                              </tr>
                            );
                            if (!expanded) return [parentRow];
                            return [parentRow, ...children.map((child) => {
                              const highlighted = view.highlighted.has(child.taskId);
                              return (
                                <tr
                                  key={child.taskId}
                                  aria-label={`Abrir detalhe da subtarefa ${child.name}`}
                                  {...rowProps(child)}
                                  className={cn("cursor-pointer bg-slate-50/60 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", selectedTaskId === child.taskId && "bg-blue-50/60", highlighted && "bg-amber-50/50")}
                                >
                                  <td className="max-w-[300px] py-2.5 pl-6 pr-3">
                                    <p className="flex items-center gap-2 truncate font-medium text-slate-800" title={child.name}>
                                      <span className="text-slate-300">└</span>
                                      <span className="truncate">{child.name}</span>
                                      {highlighted && <ToneBadge tone="warning" className="px-1.5 py-0 text-[10px]">{searching ? "encontrada" : "no filtro"}</ToneBadge>}
                                    </p>
                                    <p className="truncate pl-5 text-xs text-slate-400">Subtarefa · <span className="font-mono">{child.taskId}</span></p>
                                  </td>
                                  <td className="py-2.5 pr-3 text-slate-500">{child.clientName}</td>
                                  <td className="py-2.5 pr-3"><StatusBadge status={child.status} /></td>
                                  <td className="max-w-[180px] truncate py-2.5 pr-3 text-slate-600" title={assigneeNames(child)}>{assigneeNames(child)}</td>
                                  <td className="whitespace-nowrap py-2.5 pr-3 text-slate-500">{formatShortDate(child.dateCreated)}</td>
                                  <td className="whitespace-nowrap py-2.5 pr-3 text-slate-500">{child.dueDate ? formatShortDate(child.dueDate) : "Sem data"}</td>
                                  <td className="whitespace-nowrap py-2.5 pr-3 text-slate-500">{formatShortDate(child.updatedAt)}</td>
                                  <td className="py-2.5"><SignalBadge task={child} emptyLabel={searching ? "sem sinal" : "—"} /></td>
                                </tr>
                              );
                            })];
                          })}
                        </tbody>
                      </table>
                    </div>
                    {pageCount > 1 && (
                      <div className="mt-4 flex items-center justify-between gap-3 text-xs text-slate-500">
                        <span>Página {currentPage + 1} de {pageCount}</span>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" disabled={currentPage === 0} onClick={() => setQueuePage(currentPage - 1)}>Anterior</Button>
                          <Button variant="outline" size="sm" disabled={currentPage >= pageCount - 1} onClick={() => setQueuePage(currentPage + 1)}>Próxima</Button>
                        </div>
                      </div>
                    )}
                  </>
                ) : <div className="py-12 text-center text-sm text-slate-400">{searching ? "Nenhuma tarefa aberta encontrada com esse nome ou ID." : "Nenhuma tarefa neste filtro."}</div>}
              </CardContent>
            </Card>
            <TaskDetailDrawer task={selectedTask} onClose={() => setSelectedTaskId(null)} clickUpEvents={clickUpEvents} />
            <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
              <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Filtros da rotina do dia</DialogTitle>
                  <DialogDescription>Datas no horário de Brasília; dia útil = segunda a sexta. Aberta = status diferente de Concluído. A contagem é por item: tarefa e cada subtarefa contam separado.</DialogDescription>
                </DialogHeader>
                <dl className="divide-y divide-slate-100 text-sm">
                  {[...FILTER_OPTIONS.map((option) => [option.label, option.rule]), ["Clientes sem entrega", CLIENTS_WITHOUT_DELIVERY_RULE]].map(([label, rule]) => (
                    <div key={label} className="py-2.5">
                      <dt className="font-semibold text-slate-900">{label}</dt>
                      <dd className="mt-0.5 text-slate-500">{rule}</dd>
                    </div>
                  ))}
                </dl>
              </DialogContent>
            </Dialog>
    </div>
  );
}

export interface PersonWork { id: string; name: string; open: number; executing: number; standBy: number; review: number; overdue: number; completedToday: number }

/**
 * "Quem está fazendo o quê" a partir das linhas da fila (por item, mesma regra
 * do servidor). includeRobot=false tira as tarefas [ROBÔ] e suas subtarefas.
 */
export function computePeopleFromRows(rows: RoutineTask[], options: { includeRobot: boolean }): PersonWork[] {
  const people = new Map<string, PersonWork>();
  const isRobot = (row: RoutineTask) => /^\[rob[oô]\]/i.test(row.name.trim());
  for (const row of rows) {
    if (!options.includeRobot && isRobot(row)) continue;
    for (const item of rowItems(row)) {
      if (!item.counted) continue;
      for (const assignee of item.assignees) {
        const person = people.get(assignee.id) || { id: assignee.id, name: assignee.name, open: 0, executing: 0, standBy: 0, review: 0, overdue: 0, completedToday: 0 };
        people.set(assignee.id, person);
        if (item.completed) { person.completedToday += 1; continue; }
        person.open += 1;
        if (item.flowStage === "iniciado" || item.flowStage === "em_processo") person.executing += 1;
        if (item.flowStage === "stand_by") person.standBy += 1;
        if (item.flowStage === "revisao") person.review += 1;
        if (item.signals.some((signal) => signal.key === "overdue")) person.overdue += 1;
      }
    }
  }
  return [...people.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name, "pt-BR"));
}

/** Tabela "Quem está fazendo o quê" (opcional: liga/desliga das tarefas do robô). */
export function PeopleWorkCard({ people, robotToggle }: { people: PersonWork[]; robotToggle?: { checked: boolean; onChange: (value: boolean) => void } }) {
  const routine = { people };
  return (
            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader className="gap-2 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
                <CardTitle className="text-base">Quem está fazendo o quê</CardTitle>
                {robotToggle && (
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <Switch checked={robotToggle.checked} onCheckedChange={robotToggle.onChange} aria-label="Incluir tarefas do robô" />
                    Incluir tarefas do robô
                  </label>
                )}
              </CardHeader>
              <CardContent>
                {routine.people.length ? (
                  <div className="max-h-[360px] overflow-auto">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="sticky top-0 border-b bg-white text-xs uppercase tracking-wide text-slate-400">
                        <tr>
                          <th className="pb-3 pr-3">Pessoa</th>
                          <th className="pb-3 pr-3 text-right">Em aberto</th>
                          <th className="pb-3 pr-3 text-right">Executando</th>
                          <th className="pb-3 pr-3 text-right">Stand by</th>
                          <th className="pb-3 pr-3 text-right">Em revisão</th>
                          <th className="pb-3 pr-3 text-right">Atrasadas</th>
                          <th className="pb-3 text-right">Concluídas hoje</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {routine.people.map((person) => (
                          <tr key={person.id}>
                            <td className="py-3 pr-3 font-semibold text-slate-900">{person.name}</td>
                            <td className="py-3 pr-3 text-right text-slate-600">{person.open}</td>
                            <td className="py-3 pr-3 text-right text-slate-600">{person.executing}</td>
                            <td className="py-3 pr-3 text-right text-slate-600">{person.standBy}</td>
                            <td className="py-3 pr-3 text-right text-slate-600">{person.review}</td>
                            <td className="py-3 pr-3 text-right">{person.overdue > 0 ? <ToneBadge tone="error">{person.overdue}</ToneBadge> : <span className="text-slate-600">0</span>}</td>
                            <td className="py-3 text-right text-slate-600">{person.completedToday}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <div className="py-12 text-center text-sm text-slate-400">Nenhuma tarefa atribuída.</div>}
              </CardContent>
            </Card>
  );
}

/** "Clientes sem entrega há 3 dias ou mais" (mesma regra do Controle operacional). */
export function ClientsWithoutDeliveryCard({ routine }: { routine: OperationalRoutine }) {
  return (
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="gap-1 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
                <CardTitle className="text-base">Clientes sem entrega há 3 dias ou mais</CardTitle>
                <p className="text-xs text-slate-500">
                  <strong className="text-slate-800">{routine.counts.clientsWithoutDelivery}</strong> de <strong className="text-slate-800">{routine.counts.activeClients}</strong> clientes ativos no painel
                </p>
              </CardHeader>
              <CardContent>
                {routine.clientsWithoutDelivery.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                        <tr>
                          <th className="pb-3 pr-3">Cliente</th>
                          <th className="pb-3 pr-3">Dias sem entrega</th>
                          <th className="pb-3 pr-3">Última entrega</th>
                          <th className="pb-3 text-right">Tarefas em aberto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {routine.clientsWithoutDelivery.map((client) => (
                          <tr key={client.ownerId}>
                            <td className="py-3 pr-3 font-semibold text-slate-900">{client.clientName}</td>
                            <td className="py-3 pr-3">
                              <ToneBadge tone={client.daysWithoutDelivery === null || client.daysWithoutDelivery >= 7 ? "error" : "warning"}>
                                {client.daysWithoutDelivery === null ? "Nunca entregou" : `${client.daysWithoutDelivery} dias`}
                              </ToneBadge>
                            </td>
                            <td className="py-3 pr-3 text-slate-500">{client.lastDeliveryAt ? formatShortDate(client.lastDeliveryAt) : "—"}</td>
                            <td className="py-3 text-right text-slate-600">{client.openTasks}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <div className="py-12 text-center text-sm text-slate-400">Todos os clientes tiveram entrega nos últimos 3 dias.</div>}
              </CardContent>
            </Card>
  );
}
