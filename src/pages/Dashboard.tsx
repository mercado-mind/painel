import { TaskTypeSelector } from "@/components/TaskTypeSelector";
import { MarketResearchTypeSelector } from "@/components/MarketResearchTypeSelector";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { useDashboardCache } from "@/hooks/useDashboardCache";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { TrendingUp, FileText, Calendar, RefreshCw, Plus, Users, ClipboardList, ChevronRight, Pencil, Trash2, Info } from "lucide-react";
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle 
} from "@/components/ui/alert-dialog";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import CreateMarketResearchDialog from "@/components/CreateMarketResearchDialog";
import CreateGeneralTaskDialog from "@/components/CreateGeneralTaskDialog";
import { MarketResearchTab } from "@/components/MarketResearchTab";
import { useWhiteLabelTasks } from "@/hooks/useWhiteLabelTasks";
import { CreateWhiteLabelTaskDialog } from "@/components/CreateWhiteLabelTaskDialog";
import { WhiteLabelTaskDetailsDialog } from "@/components/WhiteLabelTaskDetailsDialog";

interface Task {
  id: string;
  name: string;
  custom_id?: string | null;
  status?: {
    status: string;
    color: string;
    type: string;
  };
  due_date: string | null;
  date_created: string;
  date_done: string | null;
  assignees: Array<{
    username: string;
    email: string;
  }>;
  custom_fields: Array<{
    name: string;
    value: any;
  }>;
  list?: {
    id: string;
    name: string;
  };
  tags?: Array<{
    name: string;
    tag_fg: string;
    tag_bg: string;
  }>;
}

const TASK_PAGE_SIZE = 100;

export default function Dashboard() {
  const { user, role, roleData, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isClickUpClient = role === 'cliente' || role === 'cliente_saas';
  const isMarketResearchOnly =
    isClickUpClient &&
    roleData?.plano?.trim().toLowerCase() === "pesquisa de mercado";

  // Get initial state from URL or defaults
  const initialClientId = searchParams.get("client") || "";
  const initialTab = isMarketResearchOnly ? "pesquisa" : (searchParams.get("tab") || "todas");

  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId);
  const [activeTab, setActiveTab] = useState<string>(initialTab);

  useEffect(() => {
    if (isMarketResearchOnly && activeTab !== "pesquisa") {
      setActiveTab("pesquisa");
    }
  }, [isMarketResearchOnly, activeTab]);

  // Sync URL search params with local state
  useEffect(() => {
    const params: Record<string, string> = {};
    if (selectedClientId) params.client = selectedClientId;
    if (activeTab) params.tab = activeTab;

    // Only update if params actually changed to avoid infinite loops
    const currentClient = searchParams.get("client") || "";
    const currentTab = searchParams.get("tab") || "todas";

    if (currentClient !== selectedClientId || currentTab !== activeTab) {
      setSearchParams(params, { replace: true });
    }
  }, [selectedClientId, activeTab, setSearchParams, searchParams]);

  // Calculate cutoff date based on client's data_inicio
  const getCutoffDate = (
    dataInicio: string | null,
    formatContrat: string | null = 'mensal',
    dataConclusao: string | null = null
  ): { cutoffTimestamp: number; currentPeriodStart: Date; nextReset: Date } => {
    if (!dataInicio) return { cutoffTimestamp: 0, currentPeriodStart: new Date(0), nextReset: new Date(0) };

    const startDate = new Date(dataInicio);
    const currentDate = new Date();

    if (formatContrat === 'contrato' && dataConclusao) {
      const endDate = new Date(dataConclusao);
      return {
        cutoffTimestamp: startDate.getTime(),
        currentPeriodStart: startDate,
        nextReset: endDate
      };
    }

    // Default: Monthly reset on the same day
    const resetDay = startDate.getDate();
    const currentPeriodStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), resetDay);

    if (currentDate.getDate() < resetDay) {
      currentPeriodStart.setMonth(currentPeriodStart.getMonth() - 1);
    }

    const nextReset = new Date(currentPeriodStart);
    nextReset.setMonth(nextReset.getMonth() + 1);
    currentPeriodStart.setHours(0, 0, 0, 0);

    return {
      cutoffTimestamp: currentPeriodStart.getTime(),
      currentPeriodStart: currentPeriodStart,
      nextReset: nextReset
    };
  };

  useEffect(() => {
    if (!authLoading && !user) navigate("/login");
  }, [user, authLoading, navigate]);

  const [dateFilter, setDateFilter] = useState({ start: "", end: "" });
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [taskPage, setTaskPage] = useState(0);
  const [hasMoreTasks, setHasMoreTasks] = useState(false);

  const taskDateCreatedGt = dateFilter.start
    ? new Date(dateFilter.start).getTime()
    : (showAllTasks ? null : undefined);

  const { data: dashboardData, isLoading: dashboardLoading, isFetching: dashboardFetching, refetchDashboard } = useDashboardCache(
    user?.id || null,
    roleData,
    isClickUpClient,
    undefined,
    activeTab === "pesquisa" ? "market_research" : "regular",
    taskPage,
    TASK_PAGE_SIZE,
    taskDateCreatedGt
  );
  const { data: dashboardSummaryData, refetchDashboard: refetchDashboardSummary } = useDashboardCache(
    user?.id || null,
    roleData,
    isClickUpClient,
    undefined,
    "summary"
  );

  const [clients, setClients] = useState<any[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filteredTasks, setFilteredTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [clientData, setClientData] = useState<any>({ anuncios: 0, pesquisa_mercado: 0, data_inicio: null, format_contrat: null, plano: null });
  const [metrics, setMetrics] = useState({ anunciosCriados: 0, pesquisaFeita: 0 });
  const [resetInfo, setResetInfo] = useState<{ currentPeriodStart: string; nextReset: string; } | null>(null);
  const [taskCounts, setTaskCounts] = useState({ total: 0, completed: 0, open: 0 });
  const [demandaAnuncioListId, setDemandaAnuncioListId] = useState<string | null>(null);
  const [demandaGeraisListId, setDemandaGeraisListId] = useState<string | null>(null);

  const [taskTypeSelectorOpen, setTaskTypeSelectorOpen] = useState(false);
  const [marketResearchTypeSelectorOpen, setMarketResearchTypeSelectorOpen] = useState(false);
  const [createAnuncioOpen, setCreateAnuncioOpen] = useState(false);
  const [createMarketResearchOpen, setCreateMarketResearchOpen] = useState(false);
  const [createGeneralOpen, setCreateGeneralOpen] = useState(false);
  const [createWhiteLabelOpen, setCreateWhiteLabelOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<any>(null);
  const [selectedWLTask, setSelectedWLTask] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  
  // White Label Tasks Hook
  const { tasks: wlTasks, isLoading: wlLoading, deleteTask } = useWhiteLabelTasks();
  const [selectedResearchType, setSelectedResearchType] = useState<"catalogo" | "individual" | "marca">("catalogo");
  const [calculatedTotals, setCalculatedTotals] = useState<any>(null);
  const [isMarketResearchEnabled, setIsMarketResearchEnabled] = useState(false);

  const checkMarketResearchAvailability = (extraAccess?: boolean) => {
    if (extraAccess) {
      setIsMarketResearchEnabled(true);
      return;
    }
    const day = new Date().getDay();
    // 0 = Sunday, 5 = Friday, 6 = Saturday
    setIsMarketResearchEnabled(day === 5 || day === 6 || day === 0);
  };

  useEffect(() => {
    if (!authLoading && user) {
      loadClients();
      checkMarketResearchAvailability(clientData.market_research_extra_access);
      const interval = setInterval(() => checkMarketResearchAvailability(clientData.market_research_extra_access), 60 * 60 * 1000);

      const handleUpdate = () => {
        loadClients();
        if (isCliente(role)) {
          refetchDashboard();
          refetchDashboardSummary();
        }
      };

      window.addEventListener('clients-updated', handleUpdate);
      return () => {
        clearInterval(interval);
        window.removeEventListener('clients-updated', handleUpdate);
      };
    }
  }, [authLoading, user, clientData.market_research_extra_access, role]);

  useEffect(() => {
    setTaskPage(0);
    setHasMoreTasks(false);
    setTasks([]);
    setFilteredTasks([]);
  }, [activeTab, showAllTasks, dateFilter.start, dateFilter.end]);

  useEffect(() => {
    if (isCliente(role) && dashboardData) {
      setHasMoreTasks(Boolean(dashboardData.pagination?.hasMore));
      setTasks((previousTasks) => {
        if (taskPage === 0) return dashboardData.tasks;
        const nextTasks = [...previousTasks];
        const taskIds = new Set(previousTasks.map((task) => task.id));
        dashboardData.tasks.forEach((task) => {
          if (!taskIds.has(task.id)) nextTasks.push(task);
        });
        return nextTasks;
      });
      const ownerId = dashboardData.clientData?.owner_id || roleData?.linked_owner_id;
      if (ownerId) setSelectedClientId(ownerId);
      
      const { cutoffTimestamp, currentPeriodStart, nextReset } = getCutoffDate(
        dashboardData.clientData.data_inicio,
        dashboardData.clientData.format_contrat,
        dashboardData.clientData.data_conclusao
      );

      if (dashboardData.clientData.data_inicio) {
        setResetInfo({ currentPeriodStart: currentPeriodStart.toLocaleDateString('pt-BR'), nextReset: nextReset.toLocaleDateString('pt-BR') });
      }
      
      const summary = dashboardSummaryData?.summary;
      const mergedTasks = taskPage === 0 ? dashboardData.tasks : [...tasks, ...dashboardData.tasks.filter(task => !tasks.some(existing => existing.id === task.id))];
      const baseTasks = (summary && !showAllTasks) ? [] : (showAllTasks ? mergedTasks : mergedTasks.filter(t => parseInt(t.date_created) >= cutoffTimestamp));

      const anunciosCriados = baseTasks.filter(t => t.list?.name.toLowerCase().includes("demanda anúncio")).length * 3;
      const pesquisaFeita = baseTasks.filter(t => t.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado")))
        .reduce((sum, task) => {
          const field = task.custom_fields?.find(f => f.name === "Qntd de produto");
          return sum + (field?.value ? parseInt(field.value) : 0);
        }, 0);
      
      setMetrics(summary && !showAllTasks ? { anunciosCriados: summary.anunciosCriados, pesquisaFeita: summary.pesquisaFeita } : { anunciosCriados, pesquisaFeita });
      const completed = baseTasks.filter(t => {
        const s = t.status?.status?.toLowerCase();
        return s === "complete" || s === "closed" || s === "concluido" || t.status?.type === "closed" || t.date_done !== null;
      }).length;
      
      setTaskCounts(summary && !showAllTasks ? { total: summary.total, completed: summary.completed, open: summary.open } : { total: baseTasks.length, completed, open: baseTasks.length - completed });
      setClientData({
        anuncios: dashboardData.clientData?.anuncios || 0,
        pesquisa_mercado: dashboardData.clientData?.pesquisa_mercado || 0,
        data_inicio: dashboardData.clientData?.data_inicio || null,
        format_contrat: dashboardData.clientData?.format_contrat || 'mensal',
        market_research_extra_access: dashboardData.clientData?.market_research_extra_access || false,
        plano: dashboardData.clientData?.plano || null,
      });
      setDemandaAnuncioListId(dashboardData.demandaAnuncioListId);
      setDemandaGeraisListId(dashboardData.demandaGeraisListId);
    }
  }, [dashboardData, dashboardSummaryData, role, showAllTasks, taskPage]);

  useEffect(() => {
    if (!isCliente(role) || !dashboardData) {
      if (isCliente(role) && !dashboardFetching && tasks.length === 0) setFilteredTasks([]);
      return;
    }
    const { cutoffTimestamp } = getCutoffDate(
      dashboardData.clientData?.data_inicio || null,
      dashboardData.clientData?.format_contrat || 'mensal',
      dashboardData.clientData?.data_conclusao || null
    );
    const baseTasks = tasks || [];
    let visible: Task[] = [];
    if (!showAllTasks && !dateFilter.start && !dateFilter.end) visible = baseTasks.filter(t => parseInt(t.date_created) >= cutoffTimestamp);
    else if (dateFilter.start || dateFilter.end) visible = baseTasks.filter(t => {
      const d = new Date(parseInt(t.date_created));
      const s = dateFilter.start ? new Date(dateFilter.start) : null;
      const e = dateFilter.end ? new Date(dateFilter.end + "T23:59:59") : null;
      return (!s || d >= s) && (!e || d <= e);
    });
    else visible = [...baseTasks];
    setFilteredTasks(visible);
  }, [role, dashboardData, dashboardFetching, tasks, showAllTasks, dateFilter]);

  const loadClients = async () => {
    try {
      const { apiRequest } = await import("@/lib/api");
      const res = await apiRequest("/api/ml/accounts");
      if (res?.accounts && Array.isArray(res.accounts)) {
        const valid = res.accounts.filter((c: any) => c.client_name && c.list_id);
        setClients(valid);
        if (selectedClientId === "todos" && role !== "cliente") loadAllClientsTasksWithClients(valid);
        else if (selectedClientId && !isClickUpClient) {
          const client = valid.find((c: any) => c.owner_id === selectedClientId);
          if (client) {
            setClientData({
              anuncios: client.anuncios || 0,
              pesquisa_mercado: client.pesquisa_mercado || 0,
              data_inicio: client.data_inicio || null,
              format_contrat: client.format_contrat || 'mensal',
              market_research_extra_access: client.market_research_extra_access || false,
              plano: client.plano || null,
            });
            loadDemandaAnuncioListForClient(client);
            loadTasksForClient(client, false);
          }
        }
      }
    } catch (e: any) { 
      if (e.status === 429) {
        toast.info("Aguarde um momento. Você está recarregando o painel muitas vezes.");
      } else {
        toast.error("Erro ao carregar clientes"); 
      }
    }
  };

  const loadDemandaAnuncioListForClient = async (client: any) => {
    try {
      const { apiGet } = await import("@/lib/api");
      const res = await apiGet("/api/clickup/folders");
      const folder = res?.folders?.find((f: any) => f.id === client.list_id);
      if (folder) {
        const adsListId = folder.lists.find((l: any) => l.name.includes("Demanda Anúncio"))?.id || null;
        const geralListId = folder.lists.find((l: any) => l.name.includes("Gerais"))?.id || null;

        setDemandaAnuncioListId(adsListId);
        setDemandaGeraisListId(geralListId);
      }
    } catch (e) { }
  };

  const loadTasksForClient = async (client: any, forceShowAll = false) => {
    if (!client) return;
    setLoading(true);
    try {
      const { apiGet, apiPost } = await import("@/lib/api");
      const { cutoffTimestamp, currentPeriodStart, nextReset } = getCutoffDate(client.data_inicio, client.format_contrat, client.data_conclusao);
      setResetInfo({ currentPeriodStart: currentPeriodStart.toLocaleDateString('pt-BR'), nextReset: nextReset.toLocaleDateString('pt-BR') });
      const resFolders = await apiGet("/api/clickup/folders");
      const folder = resFolders?.folders?.find((f: any) => f.id === client.list_id);
      if (folder) {
        const listIds = folder.lists.map((l: any) => l.id);
        const data = await apiPost("/api/clickup/tasks", { listIds, date_created_gt: (forceShowAll || dateFilter.start || dateFilter.end) ? undefined : cutoffTimestamp });
        const all = data.tasks || [];
        setTasks(all);
        const completed = (all || []).filter((t: Task) => {
          const s = t.status?.status?.toLowerCase();
          return s === "concluido" || s === "complete" || s === "closed" || t.status?.type === "closed" || t.date_done !== null;
        }).length;
        setTaskCounts({ total: all.length, completed, open: all.length - completed });
        const adsList = folder.lists.find((l: any) => l.name === "Demanda Anúncio");
        const adsCreated = (adsList ? all.filter((t: Task) => t.list?.id === adsList.id) : []).length * 3;
        const researchDone = all.filter(t => t.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado")))
          .reduce((sum, t) => sum + (t.custom_fields?.find(f => f.name === "Qntd de produto")?.value ? parseInt(t.custom_fields.find(f => f.name === "Qntd de produto")!.value) : 0), 0);
        setMetrics({ anunciosCriados: adsCreated, pesquisaFeita: researchDone });
      }
    } finally { setLoading(false); }
  };

  const loadAllClientsTasksWithClients = async (all: any[]) => {
    setLoading(true);
    try {
      const valid = (all || []).filter(c => c.list_id);
      const { apiGet, apiPost } = await import("@/lib/api");
      const folders = await apiGet("/api/clickup/folders");
      const listIds = [];
      for (const c of valid) {
        const f = folders?.folders?.find((f: any) => f.id === c.list_id);
        if (f) listIds.push(...f.lists.map((l: any) => l.id));
      }
      if (listIds.length) {
        const data = await apiPost("/api/clickup/tasks", { listIds });
        const allTasks = data.tasks || [];
        setTasks(allTasks);
        const compl = (allTasks || []).filter((t: Task) => {
          const s = t.status?.status?.toLowerCase();
          return s === "complete" || s === "closed" || s === "concluido" || t.status?.type === "closed" || t.date_done !== null;
        }).length;
        setTaskCounts({ total: allTasks.length, completed: compl, open: allTasks.length - compl });
        let expectedAds = 0, expectedRes = 0, actualAds = 0;
        for (const c of valid) {
          if (c.data_inicio && c.data_conclusao) {
            const m = Math.max(1, (new Date(c.data_conclusao).getFullYear() - new Date(c.data_inicio).getFullYear()) * 12 + (new Date(c.data_conclusao).getMonth() - new Date(c.data_inicio).getMonth()));
            expectedAds += (c.anuncios || 0) * m; expectedRes += (c.pesquisa_mercado || 0) * m;
          }
          const f = folders.folders.find((f: any) => f.id === c.list_id);
          const l = f?.lists.find((l: any) => l.name === "Demanda Anúncio");
          if (l) actualAds += allTasks.filter((t: Task) => t.list?.id === l.id).length * 3;
        }
        const actualRes = allTasks.filter(t => t.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado")))
          .reduce((sum, t) => sum + (t.custom_fields?.find(f => f.name === "Qntd de produto")?.value ? parseInt(t.custom_fields.find(f => f.name === "Qntd de produto")!.value) : 0), 0);
        setMetrics({ anunciosCriados: actualAds, pesquisaFeita: actualRes });
        setCalculatedTotals({ anuncios: expectedAds, pesquisaMercado: expectedRes });
        setClientData({ anuncios: expectedAds, pesquisa_mercado: expectedRes, data_inicio: null, format_contrat: null });
        setResetInfo(null);
      }
    } finally { setLoading(false); }
  };

  const handleClientChange = (id: string) => {
    setSelectedClientId(id);
    setShowAllTasks(false);
    setDateFilter({ start: "", end: "" });
    setDemandaAnuncioListId(null);
    setDemandaGeraisListId(null);
    if (id === "todos") loadAllClientsTasksWithClients(clients);
    else {
      const c = clients.find(c => c.owner_id === id);
      if (c) {
        setClientData({
          anuncios: c.anuncios || 0,
          pesquisa_mercado: c.pesquisa_mercado || 0,
          data_inicio: c.data_inicio || null,
          format_contrat: c.format_contrat || 'mensal',
          market_research_extra_access: c.market_research_extra_access || false,
          plano: c.plano || null,
        });
        loadDemandaAnuncioListForClient(c);
        loadTasksForClient(c, false);
      }
    }
  };

  const toggleShowAllTasks = () => {
    const next = !showAllTasks;
    setShowAllTasks(next);
    setDateFilter({ start: "", end: "" });
    if (role !== "cliente" && selectedClientId !== "todos") {
      const c = clients.find(c => c.owner_id === selectedClientId);
      loadTasksForClient(c, next);
    }
  };

  useEffect(() => {
    if (isCliente(role)) return;
    if (!dateFilter.start && !dateFilter.end) { setFilteredTasks(tasks); return; }
    setFilteredTasks(tasks.filter(t => {
      const d = new Date(parseInt(t.date_created));
      const s = dateFilter.start ? new Date(dateFilter.start) : null;
      const e = dateFilter.end ? new Date(dateFilter.end + "T23:59:59") : null;
      return (!s || d >= s) && (!e || d <= e);
    }));
  }, [tasks, dateFilter, role]);

  const formatDate = (t: string | null) => t ? new Date(parseInt(t)).toLocaleDateString("pt-BR") : "-";
  const regularVisibleTasks = filteredTasks.filter(t => !t.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado")));
  const isInitialTasksLoading = loading || (isCliente(role) && dashboardLoading && taskPage === 0);
  const isLoadingMoreTasks = isCliente(role) && dashboardFetching && taskPage > 0;
  const loadMoreTasks = () => {
    if (!dashboardFetching && hasMoreTasks) {
      setTaskPage((page) => page + 1);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <div className="border-b bg-white sticky top-0 z-50 shadow-sm shrink-0">
        <div className="px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Tarefas</h1>
          </div>

            <div className="flex items-center gap-2">
              {(selectedClientId && selectedClientId !== "todos" && (isCliente(role) || demandaAnuncioListId || role === 'cliente_white_label')) && (
                <>
                <Button 
                  variant="default" 
                  size="sm" 
                  onClick={() => {
                    if (role === 'cliente_white_label') setCreateWhiteLabelOpen(true);
                    else if (isMarketResearchOnly) setMarketResearchTypeSelectorOpen(true);
                    else setTaskTypeSelectorOpen(true);
                  }} 
                  className="font-bold whitespace-nowrap"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Criar tarefa
                </Button>
                <Button variant="outline" size="sm" onClick={() => {
                  if (role === 'cliente_white_label') refetchDashboard();
                  else if (isCliente(role)) {
                    refetchDashboard();
                    refetchDashboardSummary();
                  }
                  else loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks);
                  toast.success("Tarefas recarregadas");
                }} className="font-bold whitespace-nowrap">
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Recarregar
                </Button>
              </>
            )}
            {selectedClientId === "todos" && role !== "cliente" && role !== "cliente_white_label" && (
              <Button variant="outline" size="sm" onClick={() => { loadAllClientsTasksWithClients(clients); toast.success("Tarefas recarregadas"); }} className="font-bold whitespace-nowrap">
                <RefreshCw className="h-4 w-4 mr-2" />
                Recarregar
              </Button>
            )}
          </div>
        </div>
      </div>

      <main className="flex-1 p-6 overflow-auto bg-slate-50/50 space-y-6">
        {isCliente(role) && dashboardLoading && taskPage === 0 && (
          <div className="flex items-center justify-center h-[calc(100vh-10rem)]">
            <div className="text-center space-y-4">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
              <p className="text-muted-foreground">Carregando seus dados...</p>
            </div>
          </div>
        )}
        
        {(role !== "cliente" || !dashboardLoading || taskPage > 0) ? (
          <>
            {/* Seletor de Cliente: Apenas para Funcionários/Admin (Não para White Label nem Cliente Normal) */}
            {role !== "cliente" && role !== "cliente_white_label" && !isMarketResearchOnly && (
              <Card className="mb-6">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-slate-400" />
                    <CardTitle className="text-base font-semibold">Selecionar Cliente Sob Gestão</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="pt-6">
                  <Select value={selectedClientId} onValueChange={handleClientChange}>
                    <SelectTrigger className="w-full h-12 bg-slate-50 border-slate-200">
                      <SelectValue placeholder="Selecione um cliente para gerenciar" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos os Clientes</SelectItem>
                      {clients.map(c => <SelectItem key={c.owner_id} value={c.owner_id}>{c.client_name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            )}

            {(selectedClientId || role === "cliente_white_label") && (
              <div className="space-y-6">
                {/* Métricas e Avisos: Não mostrar para White Label */}
                {role !== 'cliente_white_label' && (
                  <>
                    {clientData.data_inicio && resetInfo && (
                      <Card className="mb-4 border-primary/20 bg-primary/5">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-sm">
                            <Calendar className="h-4 w-4 text-primary" />
                            <div className="flex-1">
                              <p className="font-medium">Período Atual de Contabilização</p>
                              <p className="text-muted-foreground">De {resetInfo.currentPeriodStart} até {resetInfo.nextReset}</p>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    )}
                    <div className={cn("grid gap-4 mb-6", isMarketResearchOnly ? "md:grid-cols-1" : "md:grid-cols-2")}>
                      {!isMarketResearchOnly && (
                      <Card>
                        <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Anúncios</CardTitle></CardHeader>
                        <CardContent>
                          {((showAllTasks && calculatedTotals) || selectedClientId === "todos") ? (
                            <>
                              <div className="text-sm text-muted-foreground mb-1">Total Esperado: <strong>{selectedClientId === "todos" ? clientData.anuncios : calculatedTotals?.anuncios}</strong></div>
                              <div className="text-2xl font-bold">{metrics.anunciosCriados} / {selectedClientId === "todos" ? clientData.anuncios : calculatedTotals?.anuncios}</div>
                              <Progress value={Math.min(100, (metrics.anunciosCriados / (selectedClientId === "todos" ? clientData.anuncios : (calculatedTotals?.anuncios || 1))) * 100)} className="mt-2" />
                            </>
                          ) : (
                            <>
                              <div className="text-2xl font-bold">{metrics.anunciosCriados} / {clientData.anuncios}</div>
                              <Progress value={Math.min(100, (metrics.anunciosCriados / (clientData.anuncios || 1)) * 100)} className="mt-2" />
                              <p className="text-xs text-muted-foreground mt-2">{clientData.anuncios - metrics.anunciosCriados} restantes</p>
                            </>
                          )}
                        </CardContent>
                      </Card>
                      )}
                      <Card>
                        <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Pesquisa de Mercado</CardTitle></CardHeader>
                        <CardContent>
                          {((showAllTasks && calculatedTotals) || selectedClientId === "todos") ? (
                            <>
                              <div className="text-sm text-muted-foreground mb-1">Total Esperado: <strong>{selectedClientId === "todos" ? clientData.pesquisa_mercado : calculatedTotals?.pesquisaMercado}</strong></div>
                              <div className="text-2xl font-bold">{metrics.pesquisaFeita} / {selectedClientId === "todos" ? clientData.pesquisa_mercado : calculatedTotals?.pesquisaMercado}</div>
                              <Progress value={Math.min(100, (metrics.pesquisaFeita / (selectedClientId === "todos" ? clientData.pesquisa_mercado : (calculatedTotals?.pesquisaMercado || 1))) * 100)} className="mt-2" />
                            </>
                          ) : (
                            <>
                              <div className="text-2xl font-bold">{metrics.pesquisaFeita} / {clientData.pesquisa_mercado}</div>
                              <Progress value={Math.min(100, (metrics.pesquisaFeita / (clientData.pesquisa_mercado || 1)) * 100)} className="mt-2" />
                              <p className="text-xs text-muted-foreground mt-2">{clientData.pesquisa_mercado - metrics.pesquisaFeita} restantes</p>
                            </>
                          )}
                        </CardContent>
                      </Card>
                    </div>
                  </>
                )}

                {/* Estrutura de Lista para White Label ou Tabs para outros */}
                {role === 'cliente_white_label' ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-bold text-slate-800">Minhas Solicitações</h2>
                      <Badge variant="outline" className="bg-white">{wlTasks?.length || 0} Tarefas</Badge>
                    </div>
                    {wlLoading ? (
                      <div className="space-y-3">
                        {[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
                      </div>
                    ) : wlTasks && wlTasks.length > 0 ? (
                      <div className="grid gap-3">
                        {wlTasks.map(task => (
                          <Card 
                            key={task.id} 
                            className="border-none shadow-sm hover:shadow-md transition-all border-l-4 border-l-primary overflow-hidden bg-white cursor-pointer active:scale-[0.98]"
                            onClick={() => setSelectedWLTask(task)}
                          >
                            <CardContent className="p-6">
                              <div className="flex items-center justify-between gap-6">
                                <div className="flex-1 min-w-0">
                                  <h3 className="font-bold text-slate-900 truncate mb-1">{task.title}</h3>
                                  <p className="text-xs text-slate-500 line-clamp-1">{task.description || "Sem detalhes adicionais."}</p>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                  <div className="flex items-center gap-1">
                                    <Button 
                                      variant="ghost" 
                                      size="icon" 
                                      className="h-8 w-8 text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingTask(task);
                                        setCreateWhiteLabelOpen(true);
                                      }}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button 
                                      variant="ghost" 
                                      size="icon" 
                                      className="h-8 w-8 text-slate-400 hover:text-red-500 hover:bg-red-50"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDeletingId(task.id);
                                      }}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                  <div className="text-right border-l pl-3">
                                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-0.5">Status</p>
                                    <Badge className={cn(
                                      "font-bold text-[9px] rounded-full px-2 py-0.5 uppercase tracking-tighter",
                                      task.status === 'concluida' ? 'bg-emerald-500 text-white' : 
                                      task.status === 'pendente' ? 'bg-orange-100 text-orange-600' : 'bg-blue-100 text-blue-600'
                                    )}>
                                      {(task.status || 'pendente').replace('_', ' ').toUpperCase()}
                                    </Badge>
                                  </div>
                                  <ChevronRight className="h-4 w-4 text-slate-200" />
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    ) : (
                      <Card className="border-dashed border-2 bg-transparent">
                        <CardContent className="p-12 text-center flex flex-col items-center gap-4">
                          <div className="bg-slate-100 p-4 rounded-full">
                            <ClipboardList className="h-8 w-8 text-slate-400" />
                          </div>
                          <div className="max-w-xs">
                            <p className="font-bold text-slate-900">Nenhuma tarefa no momento</p>
                            <p className="text-sm text-slate-500 mt-1">Use o botão "Criar tarefa" no topo para enviar uma nova solicitação ao seu gestor.</p>
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                ) : (
                  <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <TabsList className="mb-4">
                      {!isMarketResearchOnly && <TabsTrigger value="todas">Todas as Tarefas</TabsTrigger>}
                      <TabsTrigger value="pesquisa">Pesquisa de Mercado</TabsTrigger>
                    </TabsList>
                    <TabsContent value="todas">
                      {selectedClientId && (
                        <Card className="mb-6">
                          <CardHeader className="flex flex-row items-center justify-between">
                            <CardTitle className="text-base">{showAllTasks ? "Filtrar por Período" : "Tarefas do Ciclo Atual"}</CardTitle>
                            <Button variant={showAllTasks ? "default" : "outline"} size="sm" onClick={toggleShowAllTasks}>
                              {showAllTasks ? "Voltar ao Ciclo" : "Ver Todas as Tarefas"}
                            </Button>
                          </CardHeader>
                          {showAllTasks && (
                            <CardContent>
                              <div className="grid gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                  <Label>Data Inicial</Label>
                                  <Input type="date" value={dateFilter.start} onChange={e => setDateFilter(p => ({ ...p, start: e.target.value }))} />
                                </div>
                                <div className="space-y-2">
                                  <Label>Data Final</Label>
                                  <Input type="date" value={dateFilter.end} onChange={e => setDateFilter(p => ({ ...p, end: e.target.value }))} />
                                </div>
                              </div>
                            </CardContent>
                          )}
                        </Card>
                      )}
                      
                      {isInitialTasksLoading ? (
                        <div className="space-y-4">
                          {[1, 2, 3].map(i => (
                            <Card key={i}>
                              <CardContent className="p-6">
                                <Skeleton className="h-6 w-3/4 mb-2" />
                                <Skeleton className="h-4 w-1/2" />
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      ) : (
                        regularVisibleTasks.length > 0 ? (
                          <div className="grid gap-3">
                            {regularVisibleTasks.map(task => (
                              <Card key={task.id} className="hover:shadow-md transition-shadow">
                                <CardContent className="p-4">
                                  <div className="flex items-start justify-between gap-4 mb-3">
                                    <div className="flex-1">
                                      <h3 className="font-medium text-sm leading-tight mb-2">{task.name}</h3>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <Badge variant="outline" className="text-xs">{task.list?.name}</Badge>
                                        <Badge variant="secondary" className="text-xs">ID: {task.id}</Badge>
                                      </div>
                                    </div>
                                    {task.status ? (
                                      <Badge style={{ backgroundColor: task.status.color, color: '#fff' }}>{task.status.status}</Badge>
                                    ) : (
                                      <Badge variant="outline">Sem status</Badge>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                    <div><p className="text-muted-foreground mb-1">Criação</p><p className="font-medium">{formatDate(task.date_created)}</p></div>
                                    <div><p className="text-muted-foreground mb-1">Entrega</p><p className="font-medium">{formatDate(task.due_date)}</p></div>
                                    <div><p className="text-muted-foreground mb-1">Conclusão</p><p className="font-medium">{formatDate(task.date_done)}</p></div>
                                    <div><p className="text-muted-foreground mb-1">Responsável</p><p className="font-medium">{task.assignees?.[0]?.username || "-"}</p></div>
                                  </div>
                                </CardContent>
                              </Card>
                            ))}
                            {hasMoreTasks && (
                              <div className="flex justify-center pt-3">
                                <Button variant="outline" onClick={loadMoreTasks} disabled={isLoadingMoreTasks}>
                                  {isLoadingMoreTasks ? (
                                    <>
                                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                      Carregando...
                                    </>
                                  ) : (
                                    "Carregar mais tarefas"
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <Card>
                            <CardContent className="p-6 text-center text-muted-foreground">
                              {dashboardFetching ? (
                                <div className="flex items-center justify-center gap-2">
                                  <RefreshCw className="h-4 w-4 animate-spin" />
                                  <span>Carregando tarefas...</span>
                                </div>
                              ) : (
                                !showAllTasks ? "Nenhuma tarefa encontrada neste período." : "Nenhuma tarefa encontrada."
                              )}
                            </CardContent>
                          </Card>
                        )
                      )}
                    </TabsContent>
                    <TabsContent value="pesquisa">
                      <MarketResearchTab
                        tasks={tasks}
                        dataInicio={clientData.data_inicio}
                        hasMoreTasks={hasMoreTasks}
                        isLoadingMoreTasks={isLoadingMoreTasks}
                        onLoadMoreTasks={loadMoreTasks}
                      />
                    </TabsContent>
                  </Tabs>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-[calc(100vh-10rem)]">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
          </div>
        )}
      </main>

      {role === 'cliente_white_label' && (
        <>
      <CreateWhiteLabelTaskDialog 
        open={createWhiteLabelOpen} 
        onOpenChange={(open) => {
          setCreateWhiteLabelOpen(open);
          if (!open) setEditingTask(null);
        }} 
        taskToEdit={editingTask}
      />

      <WhiteLabelTaskDetailsDialog
        open={!!selectedWLTask}
        onOpenChange={(open) => !open && setSelectedWLTask(null)}
        task={selectedWLTask}
      />

      {/* Delete Task Confirmation */}
      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Tem certeza que deseja excluir?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. A tarefa será removida permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl font-bold">CANCELAR</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => {
                if (deletingId) deleteTask(deletingId);
                setDeletingId(null);
              }}
              className="bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold"
            >
              SIM, EXCLUIR
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
        </>
      )}

      <TaskTypeSelector
        open={taskTypeSelectorOpen}
        onOpenChange={setTaskTypeSelectorOpen}
        onSelectAnuncio={() => setCreateAnuncioOpen(true)}
        onSelectPesquisa={() => setMarketResearchTypeSelectorOpen(true)}
        onSelectGeral={() => setCreateGeneralOpen(true)}
        isMarketResearchEnabled={isMarketResearchEnabled}
        plano={clientData.plano}
      />
      
      <MarketResearchTypeSelector 
        open={marketResearchTypeSelectorOpen} 
        onOpenChange={setMarketResearchTypeSelectorOpen} 
        onSelectType={t => { setSelectedResearchType(t); setCreateMarketResearchOpen(true); }} 
      />
      
      {demandaAnuncioListId && (
        <CreateTaskDialog 
          listId={demandaAnuncioListId} 
          ownerId={selectedClientId} 
          onTaskCreated={() => loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks)} 
          open={createAnuncioOpen} 
          onOpenChange={setCreateAnuncioOpen} 
        />
      )}
      
      {demandaGeraisListId && (
        <CreateMarketResearchDialog 
          listId={demandaGeraisListId} 
          ownerId={selectedClientId} 
          onTaskCreated={() => loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks)} 
          open={createMarketResearchOpen} 
          onOpenChange={setCreateMarketResearchOpen} 
          researchType={selectedResearchType} 
        />
      )}
      
      {demandaGeraisListId && (
        <CreateGeneralTaskDialog
          listId={demandaGeraisListId}
          owner_id={selectedClientId}
          onTaskCreated={() => {
            if (isCliente(role)) {
              refetchDashboard();
              refetchDashboardSummary();
            }
            else loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks);
          }}
          open={createGeneralOpen}
          onOpenChange={setCreateGeneralOpen}
        />
      )}
    </div>
  );
}
