import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { AlertTriangle, CircleSlash, ExternalLink, Gauge, HelpCircle, History, Loader2, Plus, Trash2, Users } from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import BaseHealthPage from "@/components/BaseHealth";
import ReferenceItemLookup from "@/components/ReferenceItemLookup";
import { useClickUpEvents } from "@/hooks/useClickUpEvents";
import { useToast } from "@/hooks/use-toast";
import { OPERATIONAL_MANAGEMENT_TITLE } from "@/lib/operationalManagement";
import { groupOutOfScope, type OutOfScopeTask } from "@/lib/outOfScope";
import { HelpDialog } from "@/components/HelpDialog";
import { RobotSettingsView } from "@/components/operational/RobotSettingsView";
import { DueDateApprovalsView } from "@/components/operational/DueDateApprovalsView";
import { DASHBOARD_HELP, EXTRA_LISTS_HELP, SETTINGS_HELP, type HelpSection } from "@/lib/operationalManagementHelp";
import { CompletionsChartCard, type CompletionsData } from "@/components/operational/CompletionsChartCard";
import {
  ClientsWithoutDeliveryCard,
  OperationalQueue,
  PeopleWorkCard,
  TaskDetailDrawer,
  ToneBadge,
  computePeopleFromRows,
  formatDateTime,
  relativeTime,
  type OperationalRoutine,
} from "@/components/operational/OperationalQueue";

interface PersonLoad {
  memberId: string;
  name: string;
  role: string | null;
  committedHours: number;
  availableHours: number;
  pct: number | null;
  fixedHours: number;
  lines: Array<{ typeId: string; typeName: string; tasks: number; minutesEach: number; hours: number }>;
}

interface RoleCapacity {
  role: string;
  people: string[];
  availableHours: number;
  committedHours: number;
  freeHours: number;
  perClientHours: number;
  fits: number | null;
}

interface CapacityDashboard {
  generatedAt: number;
  configured: boolean;
  needsSetup: boolean;
  clients: { active: number };
  week: { fromKey: string; toKey: string } | null;
  period?: { kind: PeriodKind; fromKey: string; toKey: string; includeOverdue: boolean; businessDays: number };
  summary: {
    fitsMore: number | null;
    bottleneck: string | null;
    bottleneckPeople: string[];
    occupancyPct: number | null;
    committedHours: number;
    availableHours: number;
    outOfScope: { total: number; noDueDate: number; typeWithoutTime: number; unassigned: number };
  } | null;
  people: PersonLoad[];
  roles: RoleCapacity[];
  outOfScopeTasks?: OutOfScopeTask[];
}

type PeriodKind = "this_week" | "next_week" | "last_7_days" | "custom";
const PERIOD_OPTIONS: Array<{ value: PeriodKind; label: string }> = [
  { value: "this_week", label: "Esta semana" },
  { value: "next_week", label: "Próxima semana" },
  { value: "last_7_days", label: "Últimos 7 dias" },
  { value: "custom", label: "Personalizado" },
];


const hours = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;
const keyToDate = (key: string) => key.split("-").reverse().slice(0, 2).join("/");

function loadTone(pct: number | null) {
  if (pct === null) return { label: "Sem horas", bar: "bg-slate-300", text: "text-slate-600", badge: "neutral" as const };
  if (pct > 100) return { label: "Sobrecarregado", bar: "bg-red-500", text: "text-red-600", badge: "error" as const };
  if (pct >= 80) return { label: "Atenção", bar: "bg-amber-400", text: "text-amber-700", badge: "warning" as const };
  return { label: "Ok", bar: "bg-emerald-500", text: "text-emerald-700", badge: "success" as const };
}

function SummaryCard({ title, value, subtitle, icon: Icon, tone, onClick }: { title: string; value: string; subtitle?: string; icon: typeof Gauge; tone: string; onClick?: () => void }) {
  const card = (
    <Card className={cn("border-slate-200 shadow-sm", onClick && "h-full transition-colors hover:bg-slate-50")}>
      <CardContent className="flex min-h-[108px] items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{value}</p>
          {subtitle && <p className="mt-1 text-xs leading-4 text-slate-400">{subtitle}</p>}
        </div>
        <div className={cn("shrink-0 rounded-xl p-2.5", tone)}><Icon className="h-5 w-5" /></div>
      </CardContent>
    </Card>
  );
  if (!onClick) return card;
  return (
    <button type="button" onClick={onClick} className="rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-haspopup="dialog">
      {card}
    </button>
  );
}

function SetupNotice({ configured }: { configured: boolean }) {
  return (
    <Card className="border-amber-200 bg-amber-50 shadow-sm">
      <CardContent className="flex flex-col gap-2 p-5 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
        <span>
          {configured
            ? "Ainda não há colaboradores na conta de capacidade. Configure em Configurações."
            : "O cadastro de KPIs ainda não existe neste banco. Configure em Configurações depois que as tabelas forem criadas."}
        </span>
        <Button asChild variant="outline" size="sm"><Link to="/gestao-operacional/configuracoes">Ir para Configurações</Link></Button>
      </CardContent>
    </Card>
  );
}

function CapacityDashboardView() {
  const queryClient = useQueryClient();
  const { events: clickUpEvents } = useClickUpEvents();
  const [selected, setSelected] = useState<PersonLoad | null>(null);
  const [includeRobot, setIncludeRobot] = useState(true);
  const [clock, setClock] = useState(() => Date.now());
  const [outOfScopeOpen, setOutOfScopeOpen] = useState(false);
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(null);
  const [periodKind, setPeriodKind] = useState<PeriodKind>("this_week");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const customValid = periodKind !== "custom" || Boolean(customFrom && customTo && customFrom <= customTo);
  const clientsRef = useRef<HTMLDivElement>(null);
  const period = useMemo(() => {
    const now = new Date();
    return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const capacity = useQuery<CapacityDashboard>({
    queryKey: ["operational-management", "capacity", "v2", periodKind, periodKind === "custom" ? customFrom : "", periodKind === "custom" ? customTo : ""],
    queryFn: () => apiGet("/api/operational-capacity/dashboard", {
      period: periodKind,
      ...(periodKind === "custom" ? { from: customFrom, to: customTo } : {}),
    }) as Promise<CapacityDashboard>,
    enabled: customValid,
    staleTime: 5 * 60_000,
  });
  const routineQuery = useQuery<OperationalRoutine>({
    queryKey: ["operational-control", "routine", "v2", "", "", ""],
    queryFn: async () => {
      const response = await apiGet("/api/clickup/operational-routine") as OperationalRoutine;
      if (response?.responseVersion !== 2 || !Array.isArray(response.tasks)) throw new Error("O backend precisa ser atualizado para carregar a fila.");
      return response;
    },
    staleTime: Infinity,
    gcTime: 24 * 60 * 60_000,
  });

  // "Conclusões ao longo do período": mês corrente, mesma fonte do Controle operacional.
  const completions = useQuery<CompletionsData>({
    queryKey: ["operational-control", "management-completions", period.from, period.to],
    queryFn: () => apiGet("/api/clickup/operational-summary", { from: String(period.from), to: String(period.to), details: "v2" }) as Promise<CompletionsData>,
    staleTime: Infinity,
    gcTime: 24 * 60 * 60_000,
  });

  const latestTaskEvent = clickUpEvents.find((event) => !String(event.event).startsWith("taskComment"))?.timestamp;
  useEffect(() => {
    if (!latestTaskEvent) return;
    void queryClient.invalidateQueries({ queryKey: ["operational-control"] });
    void queryClient.invalidateQueries({ queryKey: ["operational-management", "capacity"] });
  }, [latestTaskEvent, queryClient]);

  const routine = routineQuery.data;
  const routineItems = useMemo(() => (routine?.tasks || []).flatMap((row) => [row, ...(row.children || [])]), [routine?.tasks]);
  const drawerTask = routineItems.find((item) => item.taskId === drawerTaskId) || null;
  const people = useMemo(() => computePeopleFromRows(routine?.tasks || [], { includeRobot }), [routine?.tasks, includeRobot]);
  const data = capacity.data;
  const summary = data?.summary;

  const periodLabel = data?.period ? `${keyToDate(data.period.fromKey)} a ${keyToDate(data.period.toKey)}` : "";
  const periodName = PERIOD_OPTIONS.find((option) => option.value === periodKind)?.label || "";

  return (
    <div className="space-y-5">
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs font-medium text-slate-500">
              Período
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground" value={periodKind} onChange={(event) => setPeriodKind(event.target.value as PeriodKind)}>
                {PERIOD_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            {periodKind === "custom" && (
              <>
                <label className="space-y-1 text-xs font-medium text-slate-500">
                  Data inicial
                  <Input type="date" value={customFrom} max={customTo || undefined} onChange={(event) => setCustomFrom(event.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-medium text-slate-500">
                  Data final
                  <Input type="date" value={customTo} min={customFrom || undefined} onChange={(event) => setCustomTo(event.target.value)} />
                </label>
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <p className="text-xs text-slate-500">
              {periodLabel ? <>Período efetivo: <strong className="text-slate-800">{periodLabel}</strong>{data?.period?.includeOverdue ? " + atrasados" : ""} · {data?.period?.businessDays} dias úteis</> : periodKind === "custom" && !customValid ? "Escolha a data inicial e a final." : null}
            </p>
            <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-slate-500" aria-label="Como ler este dashboard" onClick={() => setHelpOpen(true)}>
              <HelpCircle className="h-5 w-5" />
            </Button>
          </div>
        </CardContent>
      </Card>
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} title="Como ler o dashboard" description="O que cada bloco mostra e como as contas são feitas." sections={DASHBOARD_HELP} />

      {!customValid ? null : capacity.isLoading ? (
        <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : capacity.isError ? (
        <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(capacity.error as Error).message}</CardContent></Card>
      ) : data?.needsSetup || !summary ? (
        <SetupNotice configured={Boolean(data?.configured)} />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Capacidade da operação · {periodName}{periodLabel ? ` (${periodLabel})` : ""}
            </h2>
            <p className="text-xs text-slate-500" title={formatDateTime(data.generatedAt)}>Atualizado {relativeTime(data.generatedAt, clock)}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard
              title="Cabem mais"
              value={summary.fitsMore === null ? "—" : `${summary.fitsMore} ${summary.fitsMore === 1 ? "cliente" : "clientes"}`}
              subtitle="Sem contratar, no ritmo dos últimos 30 dias"
              icon={Users}
              tone="bg-emerald-50 text-emerald-600"
            />
            <SummaryCard
              title="Gargalo"
              value={summary.bottleneck || "—"}
              subtitle={summary.bottleneckPeople.length ? summary.bottleneckPeople.join(", ") : "Primeira função a lotar"}
              icon={AlertTriangle}
              tone="bg-amber-50 text-amber-700"
            />
            <SummaryCard
              title="Ocupação do time"
              value={summary.occupancyPct === null ? "—" : `${summary.occupancyPct}%`}
              subtitle={`${hours(summary.committedHours)} comprometidas de ${hours(summary.availableHours)} no período`}
              icon={Gauge}
              tone="bg-blue-50 text-blue-600"
            />
            <SummaryCard
              title="Fora da conta"
              value={`${summary.outOfScope.total} ${summary.outOfScope.total === 1 ? "item" : "itens"}`}
              subtitle={`Sem responsável: ${summary.outOfScope.unassigned} · sem prazo: ${summary.outOfScope.noDueDate} · tipo sem tempo: ${summary.outOfScope.typeWithoutTime}`}
              icon={CircleSlash}
              tone="bg-red-50 text-red-600"
              onClick={() => setOutOfScopeOpen(true)}
            />
          </div>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Carga por pessoa · {periodName}{periodLabel ? ` (${periodLabel})` : ""}</h2>
            {data.people.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {data.people.map((person) => {
                  const tone = loadTone(person.pct);
                  return (
                    <button
                      key={person.memberId}
                      type="button"
                      onClick={() => setSelected(person)}
                      className="rounded-lg border border-slate-200 bg-card text-left shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex flex-col gap-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{person.name}</p>
                            <p className="truncate text-xs text-slate-500">{person.role || "Sem função"}</p>
                          </div>
                          <ToneBadge tone={tone.badge}>{tone.label}</ToneBadge>
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className={cn("text-3xl font-bold tracking-tight", tone.text)}>{person.pct === null ? "—" : `${person.pct}%`}</span>
                          <span className="text-xs text-slate-500">{hours(person.committedHours)} de {hours(person.availableHours)}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                          <div className={cn("h-full rounded-full", tone.bar)} style={{ width: `${Math.min(100, person.pct ?? 0)}%` }} />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {person.lines.slice(0, 4).map((line) => (
                            <span key={line.typeId} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {line.tasks} {line.typeName.toLowerCase()} · {hours(line.hours)}
                            </span>
                          ))}
                          {person.fixedHours > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">fixo · {hours(person.fixedHours)}</span>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : <Card className="border-slate-200 shadow-sm"><CardContent className="p-8 text-center text-sm text-slate-400">Nenhum colaborador ativo na conta.</CardContent></Card>}
          </section>

          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="gap-1 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
              <CardTitle className="text-base">Quantos clientes cabem, por função</CardTitle>
              <p className="text-xs text-slate-500">Mensal (mês atual, base dos últimos 30 dias) · não muda com o período</p>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="pb-3 pr-3">Função</th>
                      <th className="pb-3 pr-3">Pessoas</th>
                      <th className="pb-3 pr-3 text-right">Disponível</th>
                      <th className="pb-3 pr-3 text-right">Comprometido</th>
                      <th className="pb-3 pr-3 text-right">Folga</th>
                      <th className="pb-3 pr-3 text-right">Por cliente novo</th>
                      <th className="pb-3 text-right">Cabem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.roles.map((role) => (
                      <tr key={role.role}>
                        <td className="py-3 pr-3 font-semibold text-slate-900">{role.role}</td>
                        <td className="py-3 pr-3 text-slate-600">{role.people.join(", ") || "—"}</td>
                        <td className="py-3 pr-3 text-right text-slate-600">{hours(role.availableHours)}</td>
                        <td className="py-3 pr-3 text-right text-slate-600">{hours(role.committedHours)}</td>
                        <td className={cn("py-3 pr-3 text-right", role.freeHours < 0 ? "font-semibold text-red-600" : "text-slate-600")}>{hours(role.freeHours)}</td>
                        <td className="py-3 pr-3 text-right text-slate-600">{role.perClientHours > 0 ? hours(role.perClientHours) : "—"}</td>
                        <td className="py-3 text-right">
                          {role.fits === null ? <span className="text-slate-400">—</span> : (
                            <ToneBadge tone={role.role === summary.bottleneck ? "warning" : "success"}>{role.fits} {role.fits === 1 ? "cliente" : "clientes"}</ToneBadge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {routineQuery.isLoading ? (
        <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : routineQuery.isError ? (
        <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(routineQuery.error as Error).message}</CardContent></Card>
      ) : routine ? (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <PeopleWorkCard people={people} robotToggle={{ checked: includeRobot, onChange: setIncludeRobot }} />
            <CompletionsChartCard data={completions.data} />
          </div>
          <OperationalQueue
            routine={routine}
            clickUpEvents={clickUpEvents}
            onClientsShortcut={() => clientsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          />
          <div ref={clientsRef} className="scroll-mt-20">
            <ClientsWithoutDeliveryCard routine={routine} />
          </div>
        </>
      ) : null}

      <Dialog open={outOfScopeOpen} onOpenChange={setOutOfScopeOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Fora da conta</DialogTitle>
            <DialogDescription>Itens que não entram na carga da semana até alguém completar: responsável, prazo ou tempo do tipo.</DialogDescription>
          </DialogHeader>
          {groupOutOfScope(data?.outOfScopeTasks || []).map((group) => (
            <section key={group.reason} className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">{group.label}<ToneBadge tone="neutral">{group.tasks.length}</ToneBadge></h3>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {group.tasks.map((task) => {
                  const inQueue = routineItems.some((item) => item.taskId === task.taskId);
                  return (
                    <li key={task.taskId} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <button
                        type="button"
                        className="min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
                        disabled={!inQueue}
                        onClick={() => { setOutOfScopeOpen(false); setDrawerTaskId(task.taskId); }}
                      >
                        <p className="truncate font-semibold text-slate-900 hover:underline">{task.name}</p>
                        <p className="truncate text-xs text-slate-500">
                          {task.parentName ? `${task.parentName} · ` : ""}{task.clientName} · {task.assignees.length ? task.assignees.join(", ") : "Sem responsável"} · {task.typeName}
                        </p>
                      </button>
                      <a href={task.url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
                        <ExternalLink className="h-3.5 w-3.5" />Abrir no ClickUp
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {!(data?.outOfScopeTasks || []).length && <p className="py-6 text-center text-sm text-slate-400">Nenhum item fora da conta.</p>}
        </DialogContent>
      </Dialog>

      <TaskDetailDrawer task={drawerTask} onClose={() => setDrawerTaskId(null)} clickUpEvents={clickUpEvents} />

      <Sheet open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto border-slate-200 bg-white p-0 sm:max-w-lg">
          {selected && (
            <div className="space-y-5 p-6">
              <SheetHeader className="space-y-1 pr-6 text-left">
                <SheetTitle className="text-base">Detalhe da carga · {selected.name}</SheetTitle>
                <SheetDescription>{selected.role || "Sem função"} · {selected.pct === null ? "sem horas de entrega" : `${selected.pct}% ocupado`}</SheetDescription>
              </SheetHeader>
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                  <tr><th className="pb-2 pr-2">Tipo</th><th className="pb-2 pr-2 text-right">Tarefas</th><th className="pb-2 pr-2 text-right">Tempo padrão</th><th className="pb-2 text-right">Horas</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selected.lines.map((line) => (
                    <tr key={line.typeId}>
                      <td className="py-2 pr-2 text-slate-900">{line.typeName}</td>
                      <td className="py-2 pr-2 text-right text-slate-600">{line.tasks}</td>
                      <td className="py-2 pr-2 text-right text-slate-600">{line.minutesEach.toLocaleString("pt-BR")} min</td>
                      <td className="py-2 text-right font-semibold text-slate-900">{hours(line.hours)}</td>
                    </tr>
                  ))}
                  {selected.fixedHours > 0 && (
                    <tr><td className="py-2 pr-2 text-slate-900" colSpan={3}>Trabalho fixo da função (rateado)</td><td className="py-2 text-right font-semibold text-slate-900">{hours(selected.fixedHours)}</td></tr>
                  )}
                  <tr className="border-t border-slate-200"><td className="py-2 pr-2 font-bold text-slate-900" colSpan={3}>Comprometido no período</td><td className="py-2 text-right font-bold text-slate-900">{hours(selected.committedHours)}</td></tr>
                  <tr><td className="py-1 pr-2 text-slate-500" colSpan={3}>Disponível no período</td><td className="py-1 text-right text-slate-500">{hours(selected.availableHours)}</td></tr>
                </tbody>
              </table>
              <p className="text-xs text-slate-500">Vários responsáveis: o tempo da tarefa é dividido igualmente entre eles.</p>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

interface SettingsResponse {
  configured: boolean;
  types: Array<{ optionId: string; name: string; minutes: number | null; role: string | null; updatedByName: string | null; updatedAt: string | null; volumeMonth: number; openNow?: number }>;
  members: Array<{ memberId: string; name: string; email: string | null; active: boolean; role: string | null; weeklyHours: number; deliveryPct: number }>;
  fixed: Array<{ id: string; name: string; role: string; minutesPerClientWeek: number }>;
  roles: string[];
  extraLists?: Array<{ id: string; name: string }>;
  extraListsAvailable?: Array<{ id: string; name: string; folderName: string | null; clientFolder: boolean; created30: number; openNow: number; enabled: boolean; countedMonth: number; countedOpen: number }>;
  history: Array<{ entity: string; entity_id: string; entity_label: string | null; before_value: unknown; after_value: unknown; changed_by_name: string | null; changed_at: string }>;
  clickupMembers: Array<{ id: string; name: string; email: string | null }>;
}

type EditableFixed = { id?: string; key: string; name: string; role: string; minutesPerClientWeek: string };

const selectClass = "flex h-9 w-full min-w-[170px] rounded-md border border-input bg-background px-2 text-sm text-foreground";

function describeValue(value: unknown) {
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return Object.entries(value as Record<string, unknown>).map(([key, item]) => `${key}: ${item ?? "—"}`).join(" · ");
  return String(value);
}

function CapacitySettingsView() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery<SettingsResponse>({
    queryKey: ["operational-management", "settings", "v1"],
    queryFn: () => apiGet("/api/operational-capacity/settings") as Promise<SettingsResponse>,
    staleTime: 60_000,
  });
  const [types, setTypes] = useState<SettingsResponse["types"]>([]);
  const [members, setMembers] = useState<SettingsResponse["members"]>([]);
  const [fixed, setFixed] = useState<EditableFixed[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [extraListIds, setExtraListIds] = useState<string[]>([]);
  const [extraHelpOpen, setExtraHelpOpen] = useState(false);
  const [newRole, setNewRole] = useState("");
  const [memberToAdd, setMemberToAdd] = useState("");
  const [saving, setSaving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsHelpOpen, setSettingsHelpOpen] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    setTypes(query.data.types);
    setMembers(query.data.members);
    setFixed(query.data.fixed.map((item) => ({ ...item, key: item.id, minutesPerClientWeek: String(item.minutesPerClientWeek) })));
    setRoles(query.data.roles);
    setExtraListIds((query.data.extraLists || []).map((list) => list.id));
  }, [query.data]);

  const data = query.data;
  const availableToAdd = (data?.clickupMembers || []).filter((member) => !members.some((item) => item.memberId === member.id));
  const typesWithoutTime = types.filter((type) => type.minutes === null).length;
  const lastChange = data?.history[0];

  const save = async () => {
    try {
      setSaving(true);
      const result = await apiPut("/api/operational-capacity/settings", {
        types: types.map((type) => ({ optionId: type.optionId, name: type.name, minutes: type.minutes, role: type.role })),
        members,
        fixed: fixed.map((item) => ({ id: item.id, name: item.name, role: item.role, minutesPerClientWeek: Number(item.minutesPerClientWeek) || 0 })),
        roles,
        extraLists: extraListIds.map((id) => ({ id, name: data?.extraListsAvailable?.find((list) => list.id === id)?.name || data?.extraLists?.find((list) => list.id === id)?.name || id })),
      }) as { saved: number };
      toast({ title: "Configurações salvas", description: result.saved ? `${result.saved} alteração(ões) registrada(s) no histórico.` : "Nenhuma alteração." });
      await queryClient.invalidateQueries({ queryKey: ["operational-management"] });
    } catch (error: unknown) {
      toast({ title: "Erro ao salvar", description: error instanceof Error ? error.message : "Não foi possível salvar.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (query.isLoading) return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (query.isError || !data) return <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(query.error as Error)?.message || "Erro ao carregar."}</CardContent></Card>;

  return (
    <div className="space-y-5">
      {!data.configured && (
        <Card className="border-amber-200 bg-amber-50 shadow-sm">
          <CardContent className="p-5 text-sm text-amber-800">As tabelas do cadastro de KPIs ainda não foram criadas neste banco. Dá para conferir os tipos, mas salvar fica disponível depois da migração.</CardContent>
        </Card>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{lastChange ? `Última alteração: ${lastChange.changed_by_name || "—"}, ${formatDateTime(new Date(lastChange.changed_at).getTime())}` : "Sem alterações registradas."}</p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-slate-500" aria-label="O que significa cada campo" onClick={() => setSettingsHelpOpen(true)}><HelpCircle className="h-5 w-5" /></Button>
          <Button type="button" variant="outline" onClick={() => setHistoryOpen(true)}><History className="mr-2 h-4 w-4" />Histórico de alterações</Button>
          <Button type="button" onClick={save} disabled={saving || !data.configured}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar alterações</Button>
        </div>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div>
            <CardTitle className="text-base">Tempo médio por tipo de entrega</CardTitle>
            <p className="mt-1 text-xs text-slate-500">Os tipos vêm do campo "Tipo de entrega" do ClickUp. Tipo novo aparece aqui sem tempo.</p>
          </div>
          {typesWithoutTime > 0 && <ToneBadge tone="warning">{typesWithoutTime} {typesWithoutTime === 1 ? "tipo sem tempo: fica" : "tipos sem tempo: ficam"} fora da conta</ToneBadge>}
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="pb-3 pr-3">Tipo de entrega</th><th className="pb-3 pr-3">Tempo médio</th><th className="pb-3 pr-3">Função que faz</th><th className="pb-3 pr-3 text-right">Volume no mês</th><th className="pb-3 pr-3 text-right">Em aberto</th><th className="pb-3">Alterado por</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {types.map((type, index) => (
                  <tr key={type.optionId}>
                    <td className="py-3 pr-3 font-semibold text-slate-900">{type.name}</td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label={`Tempo médio de ${type.name} em minutos`}
                          type="number" min={0} className={cn("h-9 w-24", type.minutes === null && "border-red-200 bg-red-50/40")}
                          value={type.minutes ?? ""} placeholder="—"
                          onChange={(event) => setTypes((current) => current.map((item, i) => i === index ? { ...item, minutes: event.target.value === "" ? null : Number(event.target.value) } : item))}
                        />
                        <span className="text-xs text-slate-500">min</span>
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <select aria-label={`Função de ${type.name}`} className={selectClass} value={type.role || ""} onChange={(event) => setTypes((current) => current.map((item, i) => i === index ? { ...item, role: event.target.value || null } : item))}>
                        <option value="">Sem função</option>
                        {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                      </select>
                    </td>
                    <td className="py-3 pr-3 text-right text-slate-600">{type.volumeMonth.toLocaleString("pt-BR")}</td>
                    <td className="py-3 pr-3 text-right text-slate-600">{(type.openNow ?? 0).toLocaleString("pt-BR")}</td>
                    <td className="py-3 text-xs text-slate-500">{type.updatedByName ? `${type.updatedByName}, ${formatDateTime(type.updatedAt ? new Date(type.updatedAt).getTime() : null)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">Volume no mês = ocorrências dos últimos 30 dias: tarefas criadas e cada repetição das recorrentes (subtarefas com tipo contam no lugar do pai). Em aberto = itens abertos hoje.</p>
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div>
            <CardTitle className="text-base">Horas por colaborador</CardTitle>
            <p className="mt-1 text-xs text-slate-500">Só entra na conta de capacidade quem estiver marcado. Horas de entrega = horas na semana × % para entrega.</p>
          </div>
          <div className="flex gap-2">
            <select aria-label="Colaborador do ClickUp" className={selectClass} value={memberToAdd} onChange={(event) => setMemberToAdd(event.target.value)}>
              <option value="">Adicionar do ClickUp…</option>
              {availableToAdd.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
            <Button type="button" variant="outline" disabled={!memberToAdd} onClick={() => {
              const member = data.clickupMembers.find((item) => item.id === memberToAdd);
              if (!member) return;
              setMembers((current) => [...current, { memberId: member.id, name: member.name, email: member.email, active: true, role: null, weeklyHours: 40, deliveryPct: 75 }]);
              setMemberToAdd("");
            }}><Plus className="mr-1 h-4 w-4" />Adicionar</Button>
          </div>
        </CardHeader>
        <CardContent>
          {members.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                  <tr><th className="pb-3 pr-3">Entra na conta</th><th className="pb-3 pr-3">Colaborador</th><th className="pb-3 pr-3">Função</th><th className="pb-3 pr-3">Horas na semana</th><th className="pb-3 pr-3">% para entrega</th><th className="pb-3 pr-3 text-right">Horas de entrega</th><th className="pb-3" /></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((member, index) => {
                    const update = (patch: Partial<typeof member>) => setMembers((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
                    return (
                      <tr key={member.memberId} className={cn(!member.active && "text-slate-400")}>
                        <td className="py-3 pr-3"><Switch checked={member.active} onCheckedChange={(checked) => update({ active: checked })} aria-label={`${member.name} entra na conta`} /></td>
                        <td className="py-3 pr-3"><p className="font-semibold text-slate-900">{member.name}</p>{member.email && <p className="text-xs text-slate-400">{member.email}</p>}</td>
                        <td className="py-3 pr-3">
                          <select aria-label={`Função de ${member.name}`} className={selectClass} value={member.role || ""} onChange={(event) => update({ role: event.target.value || null })}>
                            <option value="">Sem função</option>
                            {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                          </select>
                        </td>
                        <td className="py-3 pr-3"><div className="flex items-center gap-2"><Input aria-label={`Horas na semana de ${member.name}`} type="number" min={0} className="h-9 w-20" value={member.weeklyHours} onChange={(event) => update({ weeklyHours: Number(event.target.value) || 0 })} /><span className="text-xs text-slate-500">h</span></div></td>
                        <td className="py-3 pr-3"><div className="flex items-center gap-2"><Input aria-label={`% para entrega de ${member.name}`} type="number" min={0} max={100} className="h-9 w-20" value={member.deliveryPct} onChange={(event) => update({ deliveryPct: Number(event.target.value) || 0 })} /><span className="text-xs text-slate-500">%</span></div></td>
                        <td className="py-3 pr-3 text-right font-semibold text-slate-900">{member.active ? hours(member.weeklyHours * member.deliveryPct / 100) : "fora da conta"}</td>
                        <td className="py-3 text-right"><Button type="button" variant="ghost" size="icon" aria-label={`Remover ${member.name}`} onClick={() => setMembers((current) => current.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="py-10 text-center text-sm text-slate-400">Nenhum colaborador na conta. Adicione a partir do ClickUp.</div>}
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Trabalho fixo que não vira tarefa</CardTitle>
          <p className="text-xs text-slate-500">Minutos que a função gasta por cliente ativo na semana, mesmo sem tarefa no ClickUp.</p>
        </CardHeader>
        <CardContent className="space-y-3">
          {fixed.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                  <tr><th className="pb-3 pr-3">Atividade</th><th className="pb-3 pr-3">Função</th><th className="pb-3 pr-3">Minutos por cliente na semana</th><th className="pb-3" /></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fixed.map((item, index) => {
                    const update = (patch: Partial<EditableFixed>) => setFixed((current) => current.map((row, i) => i === index ? { ...row, ...patch } : row));
                    return (
                      <tr key={item.key}>
                        <td className="py-3 pr-3"><Input aria-label="Atividade" className="h-9" value={item.name} onChange={(event) => update({ name: event.target.value })} /></td>
                        <td className="py-3 pr-3">
                          <select aria-label="Função da atividade" className={selectClass} value={item.role} onChange={(event) => update({ role: event.target.value })}>
                            <option value="">Escolha a função</option>
                            {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                          </select>
                        </td>
                        <td className="py-3 pr-3"><div className="flex items-center gap-2"><Input aria-label="Minutos por cliente na semana" type="number" min={0} className="h-9 w-24" value={item.minutesPerClientWeek} onChange={(event) => update({ minutesPerClientWeek: event.target.value })} /><span className="text-xs text-slate-500">min</span></div></td>
                        <td className="py-3 text-right"><Button type="button" variant="ghost" size="icon" aria-label={`Remover ${item.name || "atividade"}`} onClick={() => setFixed((current) => current.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Button type="button" variant="outline" onClick={() => setFixed((current) => [...current, { key: `novo-${Date.now()}`, name: "", role: "", minutesPerClientWeek: "0" }])}><Plus className="mr-1 h-4 w-4" />Adicionar atividade fixa</Button>
          <p className="text-xs text-slate-500">Vale para todos os clientes ativos (Gestão ou Publicidade).</p>
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div>
            <CardTitle className="text-base">Listas internas que entram na conta</CardTitle>
            <p className="mt-1 text-xs text-slate-500">Listas do ClickUp fora das pastas de clientes ativos. As ligadas entram em toda a conta de capacidade.</p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="h-9 w-9 text-slate-500" aria-label="Como funcionam as listas internas" onClick={() => setExtraHelpOpen(true)}><HelpCircle className="h-5 w-5" /></Button>
        </CardHeader>
        <CardContent>
          {(data.extraListsAvailable || []).length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                  <tr><th className="pb-3 pr-3">Entra na conta</th><th className="pb-3 pr-3">Lista</th><th className="pb-3 pr-3">Onde fica</th><th className="pb-3 pr-3 text-right">Criadas em 30 dias</th><th className="pb-3 pr-3 text-right">Abertas hoje</th><th className="pb-3 text-right">Na conta (mês · em aberto)</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.extraListsAvailable || []).map((list) => {
                    const on = extraListIds.includes(list.id);
                    return (
                      <tr key={list.id} className={cn(!on && "text-slate-500")}>
                        <td className="py-3 pr-3"><Switch checked={on} onCheckedChange={(checked) => setExtraListIds((current) => checked ? [...new Set([...current, list.id])] : current.filter((id) => id !== list.id))} aria-label={`${list.name} entra na conta`} /></td>
                        <td className="py-3 pr-3 font-semibold text-slate-900">{list.name}</td>
                        <td className="py-3 pr-3 text-xs text-slate-500">{list.folderName ? `${list.folderName}${list.clientFolder ? " (pasta de cliente inativo)" : ""}` : "Sem pasta"}</td>
                        <td className="py-3 pr-3 text-right text-slate-600">{list.created30.toLocaleString("pt-BR")}</td>
                        <td className="py-3 pr-3 text-right text-slate-600">{list.openNow.toLocaleString("pt-BR")}</td>
                        <td className="py-3 text-right text-slate-600">{list.enabled ? `${list.countedMonth.toLocaleString("pt-BR")} · ${list.countedOpen.toLocaleString("pt-BR")}` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="py-8 text-center text-sm text-slate-400">Nenhuma lista fora das pastas de clientes ativos com tarefas recentes.</div>}
          <p className="mt-3 text-xs text-slate-500">Aparecem as listas com tarefa criada nos últimos 30 dias ou aberta hoje. "Na conta" mostra o que entrou depois de salvar (mesmas regras do Volume no mês e do Em aberto).</p>
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Funções</CardTitle>
          <p className="text-xs text-slate-500">Lista usada nos tipos de entrega, colaboradores e trabalho fixo.</p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {roles.map((role) => (
              <span key={role} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1 text-xs font-semibold text-slate-700">
                {role}
                <button type="button" aria-label={`Remover função ${role}`} className="rounded-full p-1 hover:bg-slate-200" onClick={() => setRoles((current) => current.filter((item) => item !== role))}><Trash2 className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
          <div className="flex max-w-sm gap-2">
            <Input aria-label="Nova função" placeholder="Nova função" value={newRole} onChange={(event) => setNewRole(event.target.value)} />
            <Button type="button" variant="outline" disabled={!newRole.trim()} onClick={() => { setRoles((current) => [...new Set([...current, newRole.trim()])]); setNewRole(""); }}><Plus className="mr-1 h-4 w-4" />Adicionar</Button>
          </div>
        </CardContent>
      </Card>

      <HelpDialog open={extraHelpOpen} onOpenChange={setExtraHelpOpen} title="Listas internas que entram na conta" description="Para tarefas de clientes que ficam fora da pasta do cliente." sections={EXTRA_LISTS_HELP} />
      <HelpDialog open={settingsHelpOpen} onOpenChange={setSettingsHelpOpen} title="Configurações da capacidade" description="O que cada campo significa." sections={SETTINGS_HELP} />

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Histórico de alterações</DialogTitle>
            <DialogDescription>Quem alterou, quando e o valor antes → depois (últimas 100).</DialogDescription>
          </DialogHeader>
          {data.history.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.history.map((entry, index) => (
                <li key={`${entry.changed_at}-${index}`} className="py-2.5">
                  <p className="font-semibold text-slate-900">{entry.entity_label || entry.entity_id}</p>
                  <p className="text-xs text-slate-500">{entry.changed_by_name || "—"} · {formatDateTime(new Date(entry.changed_at).getTime())}</p>
                  <p className="mt-1 text-xs text-slate-600">{describeValue(entry.before_value)} → {describeValue(entry.after_value)}</p>
                </li>
              ))}
            </ul>
          ) : <p className="py-6 text-center text-sm text-slate-400">Nenhuma alteração registrada.</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function OperationalManagement() {
  const location = useLocation();
  const isSettings = location.pathname.endsWith("/configuracoes");
  const isApprovals = location.pathname.endsWith("/aprovar-tarefas");
  const isBaseHealth = location.pathname.endsWith("/saude-base");
  const isLookup = location.pathname.endsWith("/consultar-anuncio");
  const settingsTab = new URLSearchParams(location.search).get("aba") === "robo" ? "robo" : "capacidade";
  return (
    <div className="flex min-h-screen w-full flex-col bg-slate-50">
      <header className="sticky top-0 z-10 flex h-16 items-center border-b bg-white px-6">
        <h1 className="text-lg font-bold text-slate-900">{OPERATIONAL_MANAGEMENT_TITLE} · {isSettings ? "Configurações" : isApprovals ? "Aprovar Tarefas" : isBaseHealth ? "Saúde da base" : isLookup ? "Consultar catálogo" : "Dashboard"}</h1>
      </header>
      <div className="mx-auto w-full max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
        {isSettings && (
          <div role="tablist" aria-label="Configurações" className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
            {([["capacidade", "Capacidade"], ["robo", "Robô"]] as const).map(([v, t]) => (
              <Link key={v} role="tab" aria-selected={settingsTab === v} to={`/gestao-operacional/configuracoes${v === "robo" ? "?aba=robo" : ""}`} className={cn("h-8 rounded px-3 py-1.5 text-sm", settingsTab === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{t}</Link>
            ))}
          </div>
        )}
        {isSettings ? (settingsTab === "robo" ? <RobotSettingsView /> : <CapacitySettingsView />) : isApprovals ? <DueDateApprovalsView /> : isBaseHealth ? <BaseHealthPage /> : isLookup ? <ReferenceItemLookup /> : <CapacityDashboardView />}
      </div>
    </div>
  );
}
