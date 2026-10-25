import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock3,
  ArrowDown,
  ArrowUp,
  Loader2,
  Users,
  Check,
  ChevronsUpDown,
  X,
  ExternalLink,
  RefreshCw,
  Search,
  HelpCircle,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useClickUpEvents, type ClickUpEvent } from "@/hooks/useClickUpEvents";
import { useToast } from "@/hooks/use-toast";

interface AttentionTask {
  taskId: string;
  name: string;
  clientName: string;
  assignees: string[];
  dueDate: number | null;
}

interface OperationalSummary {
  responseVersion: number;
  period: { from: number; to: number };
  completedPeriod?: { total: number; businessDays: number; averagePerBusinessDay: number };
  clients: Array<{ ownerId: string; clientName: string }>;
  cards: { completed: number; overdue: number; dueToday: number; open: number; adsDelivered: number; researchDelivered: number; adsOpen: number; researchOpen: number; researchProductsOpen: number };
  statusDistribution: Array<{ name: string; value: number }>;
  topClients: Array<{ ownerId: string; clientName: string; tasks: number }>;
  completedByAssignee: Array<{ name: string; completed: number }>;
  completedByDay: Array<{ date: string; completed: number }>;
  attentionTasks: {
    overdue: AttentionTask[];
    dueToday: AttentionTask[];
    open: AttentionTask[];
  };
}

interface ClickUpMember {
  id: string;
  username: string;
  email: string | null;
}

interface AssignmentSettingsResponse {
  members: ClickUpMember[];
  assignments: Record<string, string[]>;
}

interface ClientCommerceMetricsResponse {
  client: { ownerId: string; mlUserId: string; name: string };
  coverage: { from: string; to: string; days: number };
  comparison: {
    available: boolean;
    missingDates: string[];
    advertisingAvailable: boolean;
    missingAdvertisingDates: string[];
    currentPeriod: { from: string; to: string };
    previousPeriod: { from: string; to: string };
    current: { revenue: number; visits: number; orders: number; conversionRate: number; adsRevenue: number; adsInvestment: number; roas: number; tacos: number; adsAvailable: boolean };
    previous: { revenue: number; visits: number; orders: number; conversionRate: number; adsRevenue: number; adsInvestment: number; roas: number; tacos: number; adsAvailable: boolean };
    variation: { revenue: number; visits: number; conversionRate: number; adsRevenue: number; adsInvestment: number; roas: number; tacos: number };
  };
  total30Days: { revenue: number; visits: number; orders: number; conversionRate: number };
  daily: Array<{ date: string; revenue: number; visits: number; orders: number; conversionRate: number }>;
}

interface ClientCommerceMetricsListResponse {
  clients: Array<Pick<ClientCommerceMetricsResponse, 'client' | 'coverage' | 'comparison'>>;
}

function toInputDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localTimestamp(value: string, nextDay = false) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day + (nextDay ? 1 : 0)).getTime();
}

function MetricCard({ title, value, subtitle, icon: Icon, tone }: {
  title: string;
  value: number;
  subtitle?: string;
  icon: typeof ClipboardList;
  tone: string;
}) {
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="flex min-h-[108px] items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{value.toLocaleString("pt-BR")}</p>
          {subtitle && <p className="mt-1 text-xs leading-4 text-slate-400">{subtitle}</p>}
        </div>
        <div className={cn("shrink-0 rounded-xl p-2.5", tone)}><Icon className="h-5 w-5" /></div>
      </CardContent>
    </Card>
  );
}

function EmptyChart({ message }: { message: string }) {
  return <div className="flex h-[280px] items-center justify-center text-sm text-slate-400">{message}</div>;
}

type RoutineSignalKey =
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

type ListKindFilter = "" | "anuncio" | "gerais";
type FlowStage = "stand_by" | "iniciado" | "em_processo" | "revisao" | "concluido";

interface RoutineTask {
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

interface OperationalRoutine {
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
const TONE = {
  error: "bg-red-50 text-red-600",
  warning: "bg-amber-50 text-amber-700",
  info: "bg-blue-50 text-blue-600",
  success: "bg-emerald-50 text-emerald-700",
  neutral: "bg-slate-100 text-slate-600",
} as const;
type Tone = keyof typeof TONE;

const SIGNAL_TONE: Record<RoutineSignalKey, Tone> = {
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

type QueueTab = "all" | "attention" | RoutineSignalKey;
const FILTER_OPTIONS: Array<{ key: QueueTab; label: string; rule: string }> = [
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
const CLIENTS_WITHOUT_DELIVERY_RULE = "Cliente ativo sem conclusão de tarefa (pai) há 3+ dias";

const FLOW_STEPS: Array<{ key: FlowStage; label: string }> = [
  { key: "stand_by", label: "Stand by" },
  { key: "iniciado", label: "Iniciado" },
  { key: "em_processo", label: "Em processo" },
  { key: "revisao", label: "Revisão" },
  { key: "concluido", label: "Concluído" },
];

const QUEUE_PAGE_SIZE = 25;

function formatShortDate(value: number | null) {
  return value ? new Date(value).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
}

function formatDateTime(value: number | null) {
  return value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
}

function relativeTime(value: number | undefined, now: number) {
  if (!value) return "—";
  const minutes = Math.max(0, Math.floor((now - value) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `há ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold", TONE[tone], className)}>{children}</span>;
}

function StatusBadge({ status }: { status: string }) {
  return <span className="inline-flex items-center whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">{status || "—"}</span>;
}

function SignalBadge({ task, emptyLabel = "—" }: { task: RoutineTask; emptyLabel?: string }) {
  const signal = task.signals[0];
  if (!signal) return <span className="text-xs text-slate-400">{emptyLabel}</span>;
  return <ToneBadge tone={SIGNAL_TONE[signal.key]}>{signal.label}</ToneBadge>;
}

function assigneeNames(task: RoutineTask) {
  return task.assignees.length ? task.assignees.map((assignee) => assignee.name).join(", ") : "Sem responsável";
}

// Mesmas regras de server/src/services/operationalQueueRows.ts (contagem por item).
const ATTENTION_KEYS: RoutineSignalKey[] = ["overdue", "stalled", "unassigned", "reviewWaiting", "postponed"];
function itemMatches(item: RoutineTask, key: QueueTab) {
  if (!item.counted) return false;
  if (key === "all") return !item.completed;
  if (key === "attention") return item.signals.some((signal) => ATTENTION_KEYS.includes(signal.key));
  return item.signals.some((signal) => signal.key === key);
}
function rowItems(row: RoutineTask) {
  return [row, ...(row.children || [])];
}
function rowMatches(row: RoutineTask, key: QueueTab) {
  return rowItems(row).some((item) => itemMatches(item, key));
}
interface QueueRowView {
  row: RoutineTask;
  /** Subtarefas destacadas (com o sinal do filtro ou achadas pela busca). */
  highlighted: Set<string>;
}
/** Com busca: procura em todas as tarefas abertas (ignora o filtro). */
function buildQueueRows(rows: RoutineTask[], key: QueueTab, search: string): QueueRowView[] {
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

function TaskDetailDrawer({ task, onClose, clickUpEvents }: { task: RoutineTask | null; onClose: () => void; clickUpEvents: ClickUpEvent[] }) {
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

function InternalTasksDashboard() {
  const queryClient = useQueryClient();
  const { events: clickUpEvents } = useClickUpEvents();
  const initialDates = useMemo(() => {
    const now = new Date();
    return { from: toInputDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: toInputDate(now) };
  }, []);
  const [fromDate, setFromDate] = useState(initialDates.from);
  const [toDate, setToDate] = useState(initialDates.to);
  const [assigneeId, setAssigneeId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [listKind, setListKind] = useState<ListKindFilter>("");
  const [search, setSearch] = useState("");
  const [clientFilterOpen, setClientFilterOpen] = useState(false);
  const [queueTab, setQueueTab] = useState<QueueTab>("attention");
  const [filterOpen, setFilterOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const [queuePage, setQueuePage] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const validPeriod = Boolean(fromDate && toDate && fromDate <= toDate);
  const queueRef = useRef<HTMLDivElement>(null);
  const clientsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const membersQuery = useQuery<AssignmentSettingsResponse>({
    queryKey: ["clickup-assignment-settings"],
    queryFn: () => apiGet("/api/clickup/assignment-settings"),
    staleTime: 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });

  const filterParams = {
    ...(assigneeId ? { assignee_id: assigneeId } : {}),
    ...(ownerId ? { owner_id: ownerId } : {}),
    ...(listKind ? { list_kind: listKind } : {}),
  };

  const query = useQuery<OperationalSummary>({
    queryKey: ["operational-control", "v7", fromDate, toDate, assigneeId, ownerId, listKind],
    queryFn: async () => {
      const response = await apiGet("/api/clickup/operational-summary", {
        from: String(localTimestamp(fromDate)),
        to: String(localTimestamp(toDate, true)),
        ...filterParams,
        details: "v2",
      }) as OperationalSummary;
      if (response.responseVersion !== 2 || !response.attentionTasks) {
        throw new Error("O backend precisa ser reiniciado para carregar os detalhes das demandas.");
      }
      return response;
    },
    enabled: validPeriod,
    staleTime: Infinity,
    gcTime: 24 * 60 * 60_000,
  });

  const routineQuery = useQuery<OperationalRoutine>({
    queryKey: ["operational-control", "routine", "v2", assigneeId, ownerId, listKind],
    queryFn: async () => {
      const response = await apiGet("/api/clickup/operational-routine", filterParams) as OperationalRoutine;
      if (response?.responseVersion !== 2 || !Array.isArray(response.tasks)) {
        throw new Error("O backend precisa ser atualizado para carregar a rotina do dia.");
      }
      return response;
    },
    staleTime: Infinity,
    gcTime: 24 * 60 * 60_000,
  });

  // Comentários não mudam números da tela: só eventos de tarefa recarregam os blocos.
  const latestClickUpEvent = clickUpEvents.find((event) => !String(event.event).startsWith("taskComment"))?.timestamp;
  useEffect(() => {
    if (!latestClickUpEvent) return;
    void queryClient.invalidateQueries({ queryKey: ["operational-control"] });
  }, [latestClickUpEvent, queryClient]);

  const data = query.data;
  const routine = routineQuery.data;
  const selectedClient = data?.clients.find((client) => client.ownerId === ownerId);

  const queueRows = useMemo(() => buildQueueRows(routine?.tasks || [], queueTab, search), [routine?.tasks, queueTab, search]);
  const searching = Boolean(search.trim());
  const itemsShown = queueRows.reduce((total, view) => total + (searching
    ? 1 + view.highlighted.size
    : rowItems(view.row).filter((item) => itemMatches(item, queueTab)).length), 0);
  const pageCount = Math.max(1, Math.ceil(queueRows.length / QUEUE_PAGE_SIZE));
  const currentPage = Math.min(queuePage, pageCount - 1);
  const pageRows = queueRows.slice(currentPage * QUEUE_PAGE_SIZE, (currentPage + 1) * QUEUE_PAGE_SIZE);
  const allItems = useMemo(() => (routine?.tasks || []).flatMap(rowItems), [routine?.tasks]);
  const selectedTask = allItems.find((task) => task.taskId === selectedTaskId) || null;
  const isExpanded = (view: QueueRowView) => expandedOverrides[view.row.taskId] ?? view.highlighted.size > 0;
  const toggleExpanded = (view: QueueRowView) => setExpandedOverrides((current) => ({ ...current, [view.row.taskId]: !isExpanded(view) }));

  useEffect(() => { setQueuePage(0); setExpandedOverrides({}); }, [queueTab, search, assigneeId, ownerId, listKind]);

  const selectFilter = (key: QueueTab | "clientsWithoutDelivery") => {
    setFilterOpen(false);
    if (key === "clientsWithoutDelivery") {
      clientsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setQueueTab(key);
  };
  const filterCount = (key: QueueTab) => Number(routine?.counts[key] || 0);
  const activeFilter = FILTER_OPTIONS.find((option) => option.key === queueTab) || FILTER_OPTIONS[1];

  return (
    <div className="space-y-5">
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Filtros</p>
              <p className="mt-1 text-xs text-slate-500">Cliente, responsável e lista valem para todos os blocos. O período vale para "Produção do período" e "Conclusões ao longo do período". A busca por tarefa fica na "Fila de tarefas".</p>
            </div>
            <p className="shrink-0 text-xs text-slate-500" title={routine ? formatDateTime(routine.generatedAt) : undefined}>
              Atualizado {relativeTime(routine?.generatedAt, clock)}
            </p>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            <label className="space-y-1 text-xs font-medium text-slate-500">
              Cliente
              <Popover open={clientFilterOpen} onOpenChange={setClientFilterOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" aria-expanded={clientFilterOpen} className="flex h-10 w-full min-w-0 justify-between bg-background px-3 font-normal">
                    <span className="truncate">{selectedClient?.clientName || "Todos os clientes ativos"}</span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[300px] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Buscar cliente..." />
                    <CommandList>
                      <CommandEmpty>Nenhum cliente ativo encontrado.</CommandEmpty>
                      <CommandGroup>
                        <CommandItem value="Todos os clientes ativos" onSelect={() => { setOwnerId(""); setClientFilterOpen(false); }}>
                          <Check className={cn("mr-2 h-4 w-4", ownerId === "" ? "opacity-100" : "opacity-0")} />
                          Todos os clientes ativos
                        </CommandItem>
                        {(data?.clients || []).map((client) => (
                          <CommandItem key={client.ownerId} value={`${client.clientName} ${client.ownerId}`} onSelect={() => { setOwnerId(client.ownerId); setClientFilterOpen(false); }}>
                            <Check className={cn("mr-2 h-4 w-4", ownerId === client.ownerId ? "opacity-100" : "opacity-0")} />
                            {client.clientName}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-500">
              Responsável
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground" value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}>
                <option value="">Todos os responsáveis</option>
                {(membersQuery.data?.members || []).map((member) => <option key={member.id} value={member.id}>{member.username}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-500">
              Lista
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground" value={listKind} onChange={(event) => setListKind(event.target.value as ListKindFilter)}>
                <option value="">Anúncio e Gerais</option>
                <option value="anuncio">Demanda Anúncio</option>
                <option value="gerais">Demandas Gerais</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-500">
              Data inicial
              <Input type="date" value={fromDate} max={toDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-500">
              Data final
              <Input type="date" value={toDate} min={fromDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
          </div>
        </CardContent>
      </Card>

      {query.isLoading ? (
        <div className="flex min-h-[160px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : query.isError ? (
        <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(query.error as Error).message}</CardContent></Card>
      ) : data ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Produção do período</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard title="Tarefas concluídas" value={data.cards.completed} subtitle="Status Concluído no período" icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" />
            <MetricCard title="Tarefas em aberto" value={data.cards.open} subtitle="Qualquer status diferente de Concluído" icon={Clock3} tone="bg-blue-50 text-blue-600" />
            <MetricCard title="Anúncios realizados" value={data.cards.adsDelivered} icon={ClipboardList} tone="bg-violet-50 text-violet-600" />
            <MetricCard title="Pesquisas realizadas" value={data.cards.researchDelivered} icon={Users} tone="bg-cyan-50 text-cyan-600" />
            <MetricCard title="Pesquisas de mercado em aberto" value={data.cards.researchOpen} subtitle={`Produtos a serem analisados: ${Number(data.cards.researchProductsOpen || 0).toLocaleString("pt-BR")}`} icon={Clock3} tone="bg-amber-50 text-amber-700" />
            <MetricCard title="Anúncios em aberto" value={data.cards.adsOpen} subtitle="Somente o status Concluído finaliza" icon={ClipboardList} tone="bg-orange-50 text-orange-700" />
          </div>
        </section>
      ) : null}

      {routineQuery.isLoading ? (
        <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : routineQuery.isError ? (
        <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(routineQuery.error as Error).message}</CardContent></Card>
      ) : routine ? (
        <>
          <div ref={queueRef} className="scroll-mt-20">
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
                <p className="text-[11px] text-slate-400">
                  Datas no horário de Brasília · dia útil = segunda a sexta · aberta = status diferente de Concluído · subtarefas do robô e de tarefas concluídas ficam ocultas
                  {routine.dueDateHistorySince && <> · alterações de vencimento registradas desde {new Date(routine.dueDateHistorySince).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</>}
                </p>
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

          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader className="space-y-2">
                <CardTitle className="text-base">Conclusões ao longo do período</CardTitle>
                {data && (
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                    <span>Total: <strong className="text-slate-800">{data.completedPeriod?.total ?? data.cards.completed}</strong></span>
                    <span>Média por dia útil: <strong className="text-slate-800">{(data.completedPeriod?.averagePerBusinessDay ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</strong></span>
                    <span>{data.completedPeriod?.businessDays ?? 0} dias úteis no período</span>
                  </div>
                )}
              </CardHeader>
              <CardContent>
                {data?.completedByDay.length ? (
                  <ResponsiveContainer width="100%" height={320}>
                    <LineChart data={data.completedByDay}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(value) => value.slice(5).split("-").reverse().join("/")} tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} />
                      <Tooltip labelFormatter={(value) => String(value).split("-").reverse().join("/")} formatter={(value: number) => [value, "Concluídas"]} />
                      <Line type="monotone" dataKey="completed" stroke="#7c3aed" strokeWidth={2.5} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : <EmptyChart message="Nenhuma conclusão para mostrar." />}
              </CardContent>
            </Card>

            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader><CardTitle className="text-base">Quem está fazendo o quê</CardTitle></CardHeader>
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
          </div>

          <div ref={clientsRef} className="scroll-mt-20">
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
          </div>
        </>
      ) : null}
    </div>
  );
}

interface ClientAnalysisResponse {
  totals: { normal: number; near: number; projected: number; reached: number; unconfigured: number };
  clients: Array<{
    ownerId: string;
    clientName: string;
    cycle: { from: number; to: number } | null;
    ads: { delivered: number; pending: number; projected: number; limit: number };
    research: { delivered: number; pending: number; projected: number; limit: number };
    utilization: number;
    status: "normal" | "near" | "projected" | "reached" | "unconfigured";
  }>;
}

function UsageBar({ delivered, pending, projected, limit }: { delivered: number; pending: number; projected: number; limit: number }) {
  const deliveredPercentage = limit > 0 ? (delivered / limit) * 100 : 0;
  const pendingPercentage = limit > 0 ? (pending / limit) * 100 : 0;
  const deliveredWidth = Math.min(100, deliveredPercentage);
  const pendingWidth = Math.min(Math.max(0, 100 - deliveredWidth), pendingPercentage);
  const projectionPercentage = limit > 0 ? Math.round((projected / limit) * 100) : 0;
  return (
    <div className="min-w-[180px]">
      <div className="mb-1 flex justify-between text-xs">
        <span><strong className="text-emerald-700">{delivered}</strong> + <strong className="text-amber-600">{pending}</strong> / {limit}</span>
        <span className="font-semibold">{limit > 0 ? `${projectionPercentage}%` : "Sem meta"}</span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full bg-emerald-500" style={{ width: `${deliveredWidth}%` }} />
        <div className="h-full bg-amber-400" style={{ width: `${pendingWidth}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-slate-400">Projeção: {projected.toLocaleString("pt-BR")}</p>
    </div>
  );
}

const CLIENT_STATUS = {
  normal: { label: "Dentro do limite", className: "bg-emerald-50 text-emerald-700" },
  near: { label: "Próximo do limite", className: "bg-amber-50 text-amber-700" },
  projected: { label: "Projeção no limite", className: "bg-orange-50 text-orange-700" },
  reached: { label: "Limite entregue", className: "bg-red-50 text-red-600" },
  unconfigured: { label: "Não configurado", className: "bg-slate-100 text-slate-600" },
} as const;

function ClientAnalysisDashboard() {
  const queryClient = useQueryClient();
  const { events: clickUpEvents } = useClickUpEvents();
  const query = useQuery<ClientAnalysisResponse>({
    queryKey: ["operational-client-analysis", "v2"],
    queryFn: () => apiGet("/api/clickup/operational-client-analysis"),
    staleTime: Infinity,
    gcTime: 24 * 60 * 60_000,
  });

  const latestClickUpEvent = clickUpEvents[0]?.timestamp;
  useEffect(() => {
    if (!latestClickUpEvent) return;
    void queryClient.invalidateQueries({ queryKey: ["operational-client-analysis"] });
  }, [latestClickUpEvent, queryClient]);

  if (query.isLoading) return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (query.isError) return <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(query.error as Error).message}</CardContent></Card>;
  const data = query.data;
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard title="Dentro do limite" value={data.totals.normal} subtitle="Projeção abaixo de 80%" icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" />
        <MetricCard title="Próximos do limite" value={data.totals.near} subtitle="Clientes com 80% ou mais" icon={AlertTriangle} tone="bg-amber-50 text-amber-600" />
        <MetricCard title="Projeção no limite" value={data.totals.projected} subtitle="Abertas + concluídas atingem a meta" icon={Clock3} tone="bg-orange-50 text-orange-600" />
        <MetricCard title="Limite entregue" value={data.totals.reached} subtitle="Concluídas atingiram a meta" icon={AlertTriangle} tone="bg-red-50 text-red-600" />
        <MetricCard title="Não configurados" value={data.totals.unconfigured} subtitle="Sem ciclo ou listas vinculadas" icon={Users} tone="bg-slate-100 text-slate-600" />
      </div>
      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Situação de todos os clientes</CardTitle>
          <p className="text-xs text-slate-500">A contabilização usa a data de vencimento das tarefas dentro do ciclo mensal de cada contrato.</p>
          <div className="flex flex-wrap gap-4 pt-2 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Tarefas concluídas</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" />Tarefas ainda em aberto</span>
          </div>
        </CardHeader>
        <CardContent>
          {data.clients.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                  <tr><th className="pb-3">Cliente</th><th className="pb-3">Ciclo vigente</th><th className="pb-3">Anúncios</th><th className="pb-3">Pesquisas</th><th className="pb-3 text-right">Situação</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.clients.map((client) => (
                    <tr key={client.ownerId}>
                      <td className="py-4 font-semibold text-slate-900">{client.clientName}</td>
                      <td className="py-4 text-slate-500">{client.cycle ? <>{new Date(client.cycle.from).toLocaleDateString("pt-BR")} — {new Date(client.cycle.to).toLocaleDateString("pt-BR")}</> : "Não configurado"}</td>
                      <td className="py-4 pr-5"><UsageBar {...client.ads} /></td>
                      <td className="py-4 pr-5"><UsageBar {...client.research} /></td>
                      <td className="py-4 text-right"><span className={cn("rounded-full px-3 py-1 text-xs font-bold", CLIENT_STATUS[client.status].className)}>{CLIENT_STATUS[client.status].label}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="py-16 text-center text-sm text-slate-400">Nenhum cliente ativo encontrado.</div>}
        </CardContent>
      </Card>
    </div>
  );
}

const formatDate = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR');

function ComparisonIndicator({ value, unit = '%', previousValue, lowerIsBetter = false, available = true }: { value: number; unit?: string; previousValue: string; lowerIsBetter?: boolean; available?: boolean }) {
  if (!available) return <span title="O comparativo exige 14 dias consecutivos." className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">Histórico insuficiente</span>;
  const up = value >= 0;
  const favorable = lowerIsBetter ? value <= 0 : value >= 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return <span title={`Valor do Comparativo: ${previousValue}`} className={cn('inline-flex cursor-help items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold', favorable ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')}><Icon className="h-3.5 w-3.5" />{Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} {unit}</span>;
}

type ClientMetricSortKey = 'revenue' | 'conversionRate' | 'visits' | 'adsRevenue' | 'adsInvestment' | 'roas' | 'tacos';
type ClientMetricSort = { key: ClientMetricSortKey; direction: 'asc' | 'desc' };

const clientMetricValue = (data: Pick<ClientCommerceMetricsResponse, 'comparison'>, key: ClientMetricSortKey) => {
  if (key === 'conversionRate') return data.comparison.variation.conversionRate;
  if (key === 'visits') return data.comparison.variation.visits;
  if (key === 'adsRevenue') return data.comparison.variation.adsRevenue;
  if (key === 'adsInvestment') return data.comparison.variation.adsInvestment;
  if (key === 'roas') return data.comparison.variation.roas;
  if (key === 'tacos') return data.comparison.variation.tacos;
  return data.comparison.variation.revenue;
};

const clientMetricAvailable = (data: Pick<ClientCommerceMetricsResponse, 'comparison'>, key: ClientMetricSortKey) =>
  ['adsRevenue', 'adsInvestment', 'roas', 'tacos'].includes(key)
    ? data.comparison.advertisingAvailable
    : data.comparison.available;

function ClientMetricsDashboard() {
  const [sorts, setSorts] = useState<ClientMetricSort[]>([]);
  const query = useQuery<ClientCommerceMetricsListResponse>({
    queryKey: ['client-commerce-metrics', 'ads-v1'],
    queryFn: () => apiGet('/api/clickup/client-commerce-metrics'),
    staleTime: 5 * 60_000,
    gcTime: 24 * 60 * 60_000,
    refetchOnMount: 'always',
  });
  const clients = useMemo(() => query.data?.clients || [], [query.data?.clients]);
  const sortedClients = useMemo(() => [...clients].sort((left, right) => {
    for (const sort of sorts) {
      const leftAvailable = clientMetricAvailable(left, sort.key);
      const rightAvailable = clientMetricAvailable(right, sort.key);
      if (leftAvailable !== rightAvailable) return leftAvailable ? -1 : 1;
      const leftValue = clientMetricValue(left, sort.key);
      const rightValue = clientMetricValue(right, sort.key);
      if (leftValue !== rightValue) return (leftValue - rightValue) * (sort.direction === 'asc' ? 1 : -1);
    }
    return String(left.client.name || '').localeCompare(String(right.client.name || ''), 'pt-BR');
  }), [clients, sorts]);
  const comparisonPeriodLabel = useMemo(() => {
    const periods = new Set(clients.map(({ comparison }) => [
      comparison.currentPeriod.from,
      comparison.currentPeriod.to,
      comparison.previousPeriod.from,
      comparison.previousPeriod.to,
    ].join('|')));

    if (periods.size !== 1) {
      return 'Cada cliente compara os 7 dias mais recentes disponíveis com os 7 dias anteriores. Consulte a data de cada cliente na tabela.';
    }

    const comparison = clients[0]?.comparison;
    if (!comparison) return '';

    const currentPeriod = `${formatDate(comparison.currentPeriod.from)} a ${formatDate(comparison.currentPeriod.to)}`;
    const previousPeriod = `${formatDate(comparison.previousPeriod.from)} a ${formatDate(comparison.previousPeriod.to)}`;
    return `Período analisado: ${currentPeriod}. Comparado com: ${previousPeriod}.`;
  }, [clients]);
  const toggleSort = (key: ClientMetricSortKey) => setSorts(current => {
    const existing = current.find(sort => sort.key === key);
    const otherSorts = current.filter(sort => sort.key !== key);
    if (!existing) return [{ key, direction: 'asc' }, ...otherSorts];
    if (existing.direction === 'asc') return [{ key, direction: 'desc' }, ...otherSorts];
    return current.filter(sort => sort.key !== key);
  });
  const sortableHeader = (label: string, key: ClientMetricSortKey) => {
    const index = sorts.findIndex(sort => sort.key === key);
    const active = index >= 0 ? sorts[index] : null;
    return <button type="button" onClick={() => toggleSort(key)} className={cn('inline-flex items-center gap-1.5 rounded px-1 py-1 transition-colors hover:bg-slate-100 hover:text-slate-700', active && 'text-slate-900')} title={`${label}: 1º clique maior queda percentual, 2º maior alta percentual, 3º normal`}>
      {label}{active && <span className="text-[10px] font-bold">{active.direction === 'asc' ? '↑' : '↓'}{sorts.length > 1 ? index + 1 : ''}</span>}
    </button>;
  };
  if (query.isLoading) return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (query.isError) return <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(query.error as Error).message}</CardContent></Card>;
  if (!clients.length) return <Card className="border-slate-200 shadow-sm"><CardContent className="p-10 text-center text-sm text-slate-500">Nenhum cliente possui métricas coletadas.</CardContent></Card>;
  return <div>
    <Card className="overflow-hidden border-slate-200 shadow-sm"><CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between"><CardTitle className="shrink-0 text-base">Desempenho dos clientes</CardTitle><div className="max-w-2xl text-xs leading-5 text-slate-500 sm:text-right"><p className="font-medium text-slate-600">{comparisonPeriodLabel}</p><p>Dados reconciliados diariamente.</p></div></CardHeader><CardContent className="p-0">
      <div className="max-h-[calc(100vh-12rem)] overflow-auto">
      <table className="w-full min-w-[1360px] border-separate border-spacing-0 text-left text-sm"><thead className="text-xs uppercase tracking-wide text-slate-400"><tr><th className="sticky left-0 top-0 z-30 w-[200px] min-w-[200px] border-b bg-slate-50 px-6 py-4 shadow-[8px_0_12px_-12px_rgba(15,23,42,0.75)]">Cliente</th><th className="sticky top-0 z-20 min-w-[190px] border-b bg-slate-50 px-4 py-4">{sortableHeader('Faturamento', 'revenue')}</th><th className="sticky top-0 z-20 min-w-[165px] border-b bg-slate-50 px-4 py-4">{sortableHeader('Conversão', 'conversionRate')}</th><th className="sticky top-0 z-20 min-w-[150px] border-b bg-slate-50 px-4 py-4">{sortableHeader('Visitas', 'visits')}</th><th className="sticky top-0 z-20 min-w-[200px] border-b bg-slate-50 px-4 py-4">{sortableHeader('Faturamento ADS', 'adsRevenue')}</th><th className="sticky top-0 z-20 min-w-[190px] border-b bg-slate-50 px-4 py-4">{sortableHeader('Investimento', 'adsInvestment')}</th><th className="sticky top-0 z-20 min-w-[145px] border-b bg-slate-50 px-4 py-4">{sortableHeader('ROAS', 'roas')}</th><th className="sticky top-0 z-20 min-w-[145px] border-b bg-slate-50 px-4 py-4">{sortableHeader('TACOS', 'tacos')}</th></tr></thead><tbody>{sortedClients.map(data => {
        const current = data.comparison.current;
        return <tr key={data.client.ownerId} className="border-b last:border-0">
          <td className="sticky left-0 z-10 w-[200px] min-w-[200px] border-b bg-white px-6 py-4 shadow-[8px_0_12px_-12px_rgba(15,23,42,0.75)]"><p className="truncate font-semibold text-slate-950">{data.client.name || 'Cliente sem nome'}</p><p className="text-xs text-slate-400">ML {data.client.mlUserId}</p><p className="text-[11px] text-slate-400">Dados até {formatDate(data.coverage.to)}</p></td>
          <td className="border-b px-4 py-4"><div className="flex items-center gap-2 whitespace-nowrap"><strong className="text-slate-950">{current.revenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong><ComparisonIndicator available={data.comparison.available} value={data.comparison.variation.revenue} previousValue={data.comparison.previous.revenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} /></div></td>
          <td className="border-b px-4 py-4"><div className="flex items-center gap-2 whitespace-nowrap"><strong className="text-slate-950">{current.conversionRate.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</strong><ComparisonIndicator available={data.comparison.available} value={data.comparison.variation.conversionRate} previousValue={`${data.comparison.previous.conversionRate.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`} /></div></td>
          <td className="border-b px-4 py-4"><div className="flex items-center gap-2 whitespace-nowrap"><strong className="text-slate-950">{current.visits.toLocaleString('pt-BR')}</strong><ComparisonIndicator available={data.comparison.available} value={data.comparison.variation.visits} previousValue={data.comparison.previous.visits.toLocaleString('pt-BR')} /></div></td>
          {current.adsAvailable ? <>
            <td className="border-b px-4 py-4"><div className="flex items-center gap-2 whitespace-nowrap"><strong className="text-slate-950">{current.adsRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong><ComparisonIndicator available={data.comparison.advertisingAvailable} value={data.comparison.variation.adsRevenue} previousValue={data.comparison.previous.adsRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} /></div></td>
            <td className="border-b px-4 py-4"><div className="flex items-center gap-2 whitespace-nowrap"><strong className="text-slate-950">{current.adsInvestment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong><ComparisonIndicator available={data.comparison.advertisingAvailable} value={data.comparison.variation.adsInvestment} previousValue={data.comparison.previous.adsInvestment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} /></div></td>
            <td className="border-b px-4 py-4"><div className="flex items-center gap-2 whitespace-nowrap"><strong className="text-slate-950">{current.roas.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x</strong><ComparisonIndicator available={data.comparison.advertisingAvailable} value={data.comparison.variation.roas} previousValue={`${data.comparison.previous.roas.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x`} /></div></td>
            <td className="border-b px-4 py-4"><div className="flex items-center gap-2 whitespace-nowrap"><strong className="text-slate-950">{current.tacos.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</strong><ComparisonIndicator available={data.comparison.advertisingAvailable} value={data.comparison.variation.tacos} previousValue={`${data.comparison.previous.tacos.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`} lowerIsBetter /></div></td>
          </> : <td colSpan={4} className="border-b px-4 py-4 text-xs font-medium text-slate-400">Sem Product Ads</td>}
        </tr>;
      })}</tbody></table>
      </div>
    </CardContent></Card>
  </div>;
}

const ASSIGNMENT_LABELS: Array<{ key: string; title: string; description: string }> = [
  { key: "ad_parent", title: "Demanda anúncio — tarefa pai", description: "Responsáveis que acompanham a entrega completa." },
  { key: "ad_image", title: "Demanda anúncio — criação de imagem", description: "Responsáveis pela primeira subtarefa." },
  { key: "ad_creation", title: "Demanda anúncio — criação do anúncio", description: "Responsáveis pela segunda subtarefa." },
  { key: "general", title: "Demandas gerais", description: "Responsáveis padrão para novas demandas gerais." },
  { key: "market_research", title: "Pesquisa de mercado", description: "Responsáveis padrão para novas pesquisas." },
];

function OperationalSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [assignments, setAssignments] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const query = useQuery<AssignmentSettingsResponse>({
    queryKey: ["clickup-assignment-settings"],
    queryFn: () => apiGet("/api/clickup/assignment-settings"),
    staleTime: 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });

  useEffect(() => {
    if (query.data?.assignments) setAssignments(query.data.assignments);
  }, [query.data]);

  const toggleMember = (key: string, memberId: string) => {
    setAssignments((current) => {
      const selected = current[key] || [];
      return { ...current, [key]: selected.includes(memberId) ? selected.filter((id) => id !== memberId) : [...selected, memberId] };
    });
  };

  const save = async () => {
    try {
      setSaving(true);
      const result = await apiPut("/api/clickup/assignment-settings", { assignments }) as AssignmentSettingsResponse;
      setAssignments(result.assignments);
      queryClient.setQueryData(["clickup-assignment-settings"], result);
      toast({ title: "Responsáveis atualizados", description: "As próximas tarefas já usarão esta configuração." });
    } catch (error: unknown) {
      toast({ title: "Erro ao salvar", description: error instanceof Error ? error.message : "Não foi possível salvar.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (query.isLoading) return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (query.isError) return <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(query.error as Error).message}</CardContent></Card>;

  return (
    <div className="space-y-5">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Responsáveis pelas tarefas criadas no painel</CardTitle>
          <p className="text-xs text-slate-500">As mudanças afetam somente novas tarefas. Tarefas existentes não serão reatribuídas.</p>
        </CardHeader>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        {ASSIGNMENT_LABELS.map((item) => (
          <Card key={item.key} className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">{item.title}</CardTitle>
              <p className="text-xs text-slate-500">{item.description}</p>
            </CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2">
              {(query.data?.members || []).map((member) => (
                <label key={member.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm hover:bg-slate-50">
                  <Checkbox checked={(assignments[item.key] || []).includes(member.id)} onCheckedChange={() => toggleMember(item.key, member.id)} />
                  <span className="min-w-0"><span className="block truncate font-medium text-slate-900">{member.username}</span>{member.email && <span className="block truncate text-xs text-slate-400">{member.email}</span>}</span>
                </label>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="flex justify-end"><Button onClick={save} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar responsáveis</Button></div>
    </div>
  );
}

export default function OperationalControl() {
  const location = useLocation();
  const isAnalysis = location.pathname.endsWith("/analise-cliente");
  const isSettings = location.pathname.endsWith("/configuracoes");
  const isClientMetrics = location.pathname.endsWith("/metricas-cliente");
  return (
    <div className="flex min-h-screen w-full flex-col bg-slate-50">
      <header className="sticky top-0 z-10 flex h-16 items-center border-b bg-white px-6">
        <h1 className="text-lg font-bold text-slate-900">{isSettings ? "Configurações" : isClientMetrics ? "Métricas do Cliente" : isAnalysis ? "Análise do cliente" : "Tarefas internas"}</h1>
      </header>
      <div className="mx-auto w-full max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
        {isSettings ? <OperationalSettings /> : isClientMetrics ? <ClientMetricsDashboard /> : isAnalysis ? <ClientAnalysisDashboard /> : <InternalTasksDashboard />}
      </div>
    </div>
  );
}
