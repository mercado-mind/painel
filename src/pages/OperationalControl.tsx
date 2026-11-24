import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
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
} from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { useClickUpEvents } from "@/hooks/useClickUpEvents";
import { CompletionsChartCard } from "@/components/operational/CompletionsChartCard";
import {
  ClientsWithoutDeliveryCard,
  OperationalQueue,
  PeopleWorkCard,
  formatDateTime,
  relativeTime,
  type OperationalRoutine,
} from "@/components/operational/OperationalQueue";
import ClientEvolution from "@/components/ClientEvolution";
import ClientGoals from "@/components/ClientGoals";
import ClientGoalsSettings from "@/components/ClientGoalsSettings";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDaysIso, calendarMonth, Period, PeriodPicker } from "@/components/PeriodPicker";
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
  firstDataDate?: string | null;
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


type ListKindFilter = "" | "anuncio" | "gerais";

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
  const [clientFilterOpen, setClientFilterOpen] = useState(false);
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
          <OperationalQueue
            routine={routine}
            clickUpEvents={clickUpEvents}
            resetKey={`${assigneeId}|${ownerId}|${listKind}`}
            containerRef={queueRef}
            onClientsShortcut={() => clientsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          />

          <div className="grid gap-5 xl:grid-cols-2">
            <CompletionsChartCard data={data} />

            <PeopleWorkCard people={routine.people} />
          </div>

          <div ref={clientsRef} className="scroll-mt-20">
            <ClientsWithoutDeliveryCard routine={routine} />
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
  if (!available) return <span title="Faltam dias coletados no período ou no período anterior usado na comparação." className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">Histórico insuficiente</span>;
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

const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function ClientMetricsDashboard() {
  const [sorts, setSorts] = useState<ClientMetricSort[]>([]);
  const [search, setSearch] = useState('');
  // null = padrão: os 7 dias mais recentes de cada cliente × os 7 anteriores
  const [period, setPeriod] = useState<Period | null>(null);
  // Ontem no fuso de São Paulo (o mesmo que o servidor usa para fechar os dias).
  const yesterday = useMemo(() => addDaysIso(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()), -1), []);
  const periodQs = period ? `?from=${period.from}&to=${period.to}` : '';
  const query = useQuery<ClientCommerceMetricsListResponse>({
    queryKey: ['client-commerce-metrics', 'ads-v1', periodQs],
    queryFn: () => apiGet(`/api/clickup/client-commerce-metrics${periodQs}`),
    staleTime: 5 * 60_000,
    gcTime: 24 * 60 * 60_000,
    refetchOnMount: 'always',
    placeholderData: keepPreviousData,
  });
  const periodPresets = useMemo(() => {
    const last = (days: number) => ({ from: addDaysIso(yesterday, -(days - 1)), to: yesterday });
    const thisMonth = calendarMonth(yesterday);
    return [
      { label: 'Últimos 7 dias', period: last(7) },
      { label: 'Últimos 14 dias', period: last(14) },
      { label: 'Últimos 30 dias', period: last(30) },
      { label: 'Este mês', period: { from: thisMonth.from, to: yesterday } },
      { label: 'Mês anterior', period: calendarMonth(yesterday, -1) },
    ];
  }, [yesterday]);
  const allClients = useMemo(() => query.data?.clients || [], [query.data?.clients]);
  const clients = useMemo(() => {
    const term = normalizeSearch(search);
    if (!term) return allClients;
    return allClients.filter(({ client }) => normalizeSearch(`${client.name || ''} ${client.mlUserId || ''}`).includes(term));
  }, [allClients, search]);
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
  const filters = <Card className="mb-4 border-slate-200 shadow-sm"><CardContent className="grid gap-3 p-4 sm:grid-cols-[1fr_minmax(260px,320px)_auto] sm:items-end">
    <label className="space-y-1 text-[11px] font-bold uppercase tracking-widest text-slate-500">Buscar cliente
      <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome do cliente ou ID do Mercado Livre" className="h-10 text-sm font-normal normal-case tracking-normal" />
    </label>
    <PeriodPicker label="Período" value={period || periodPresets[0].period} onChange={setPeriod} presets={periodPresets} minDate={query.data?.firstDataDate} maxDate={yesterday} />
    <Button type="button" variant="ghost" size="sm" className="h-10" disabled={!period} onClick={() => setPeriod(null)}>Padrão</Button>
    <p className="text-xs text-slate-500 sm:col-span-3">{period ? 'Comparado com o período anterior de mesmo tamanho.' : 'Padrão: os 7 dias mais recentes de cada cliente comparados com os 7 anteriores.'}{query.isFetching && ' Atualizando…'}</p>
  </CardContent></Card>;
  // Erro: mantém os filtros na tela para dar para voltar ao padrão ou escolher outro período.
  if (query.isError) return <div>{filters}<Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{(query.error as Error).message}</CardContent></Card></div>;
  if (!clients.length) return <div>{filters}<Card className="border-slate-200 shadow-sm"><CardContent className="p-10 text-center text-sm text-slate-500">{search ? 'Nenhum cliente encontrado com essa busca.' : period ? 'Nenhum cliente tem métricas coletadas neste período.' : 'Nenhum cliente possui métricas coletadas.'}</CardContent></Card></div>;
  return <div>
    {filters}
    <Card className="overflow-hidden border-slate-200 shadow-sm"><CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between"><CardTitle className="shrink-0 text-base">Desempenho dos clientes{search && <span className="ml-2 text-xs font-normal text-slate-500">{clients.length} de {allClients.length}</span>}</CardTitle><div className="max-w-2xl text-xs leading-5 text-slate-500 sm:text-right"><p className="font-medium text-slate-600">{comparisonPeriodLabel}</p><p>Dados reconciliados diariamente.</p></div></CardHeader><CardContent className="p-0">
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

function AssignmentSettings() {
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

function OperationalSettings() {
  const location = useLocation();
  const initial = new URLSearchParams(location.search).get("aba") === "metas" ? "metas" : "responsaveis";
  return (
    <Tabs defaultValue={initial} className="space-y-5">
      <TabsList>
        <TabsTrigger value="responsaveis">Responsáveis</TabsTrigger>
        <TabsTrigger value="metas">Configurar metas</TabsTrigger>
      </TabsList>
      <TabsContent value="responsaveis"><AssignmentSettings /></TabsContent>
      <TabsContent value="metas"><ClientGoalsSettings /></TabsContent>
    </Tabs>
  );
}

export default function OperationalControl() {
  const location = useLocation();
  const isAnalysis = location.pathname.endsWith("/analise-cliente");
  const isSettings = location.pathname.endsWith("/configuracoes");
  const isClientMetrics = location.pathname.endsWith("/metricas-cliente");
  const isEvolution = location.pathname.endsWith("/evolucao-cliente");
  const isGoals = location.pathname.endsWith("/metas-cliente");
  return (
    <div className="flex min-h-screen w-full flex-col bg-slate-50">
      <header className="sticky top-0 z-10 flex h-16 items-center border-b bg-white px-6">
        <h1 className="text-lg font-bold text-slate-900">{isSettings ? "Configurações" : isGoals ? "Metas por cliente" : isEvolution ? "Evolução do cliente" : isClientMetrics ? "Métricas do Cliente" : isAnalysis ? "Análise do cliente" : "Tarefas internas"}</h1>
      </header>
      <div className="mx-auto w-full max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
        {isSettings ? <OperationalSettings /> : isGoals ? <ClientGoals /> : isEvolution ? <ClientEvolution /> : isClientMetrics ? <ClientMetricsDashboard /> : isAnalysis ? <ClientAnalysisDashboard /> : <InternalTasksDashboard />}
      </div>
    </div>
  );
}
