import { TaskTypeSelector } from "@/components/TaskTypeSelector";
import { MarketResearchTypeSelector } from "@/components/MarketResearchTypeSelector";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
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
import { toast } from "sonner";
import { TrendingUp, FileText, Calendar, RefreshCw, Plus } from "lucide-react";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import CreateMarketResearchDialog from "@/components/CreateMarketResearchDialog";
import CreateGeneralTaskDialog from "@/components/CreateGeneralTaskDialog";
import { MarketResearchTab } from "@/components/MarketResearchTab";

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

export default function Dashboard() {
  const { user, role, roleData, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Get initial state from URL or defaults
  const initialClientId = searchParams.get("client") || "";
  const initialTab = searchParams.get("tab") || "todas";

  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId);
  const [activeTab, setActiveTab] = useState<string>(initialTab);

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

  const { data: dashboardData, isLoading: dashboardLoading, refetchDashboard } = useDashboardCache(
    user?.id || null,
    roleData,
    role === "cliente" || role === "cliente_saas"
  );

  const [clients, setClients] = useState<any[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filteredTasks, setFilteredTasks] = useState<Task[]>([]);
  const [dateFilter, setDateFilter] = useState({ start: "", end: "" });
  const [loading, setLoading] = useState(false);
  const [clientData, setClientData] = useState<any>({ anuncios: 0, pesquisa_mercado: 0, data_inicio: null, format_contrat: null, plano: null });
  const [metrics, setMetrics] = useState({ anunciosCriados: 0, pesquisaFeita: 0 });
  const [resetInfo, setResetInfo] = useState<{ currentPeriodStart: string; nextReset: string; } | null>(null);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [taskCounts, setTaskCounts] = useState({ total: 0, completed: 0, open: 0 });
  const [demandaAnuncioListId, setDemandaAnuncioListId] = useState<string | null>(null);
  const [demandaGeraisListId, setDemandaGeraisListId] = useState<string | null>(null);

  const [taskTypeSelectorOpen, setTaskTypeSelectorOpen] = useState(false);
  const [marketResearchTypeSelectorOpen, setMarketResearchTypeSelectorOpen] = useState(false);
  const [createAnuncioOpen, setCreateAnuncioOpen] = useState(false);
  const [createMarketResearchOpen, setCreateMarketResearchOpen] = useState(false);
  const [createGeneralOpen, setCreateGeneralOpen] = useState(false);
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
        console.log("Dashboard: Detecção de atualização de clientes, recarregando...");
        loadClients();
        if (role === 'cliente' || role === 'cliente_saas') refetchDashboard();
      };

      window.addEventListener('clients-updated', handleUpdate);
      return () => {
        clearInterval(interval);
        window.removeEventListener('clients-updated', handleUpdate);
      };
    }
  }, [authLoading, user, clientData.market_research_extra_access, role]);

  useEffect(() => {
    if ((role === "cliente" || role === "cliente_saas") && dashboardData) {
      console.log(`[Dashboard-Client] Dashboard data received. Client owner_id: ${dashboardData.clientData?.owner_id || 'EMPTY'}`);
      console.log(`[Dashboard-Client] Raw tasks:`, dashboardData.tasks.length);
      
      setTasks(dashboardData.tasks);
      const ownerId = dashboardData.clientData?.owner_id || roleData?.linked_owner_id;
      if (ownerId) setSelectedClientId(ownerId);
      
      const { cutoffTimestamp, currentPeriodStart, nextReset } = getCutoffDate(
        dashboardData.clientData.data_inicio,
        dashboardData.clientData.format_contrat,
        dashboardData.clientData.data_conclusao
      );

      console.log(`[Dashboard-Client] Cutoff calculated: ${new Date(cutoffTimestamp).toLocaleDateString()}, Mode: ${dashboardData.clientData.format_contrat || 'mensal'}`);

      if (dashboardData.clientData.data_inicio) {
        setResetInfo({ currentPeriodStart: currentPeriodStart.toLocaleDateString('pt-BR'), nextReset: nextReset.toLocaleDateString('pt-BR') });
      }
      
      const baseTasks = showAllTasks ? dashboardData.tasks : dashboardData.tasks.filter(t => parseInt(t.date_created) >= cutoffTimestamp);
      console.log(`[Dashboard-Client] Base tasks (filtered by period):`, baseTasks.length);

      const anunciosCriados = baseTasks.filter(t => t.list?.name.toLowerCase().includes("demanda anúncio")).length * 3;
      const pesquisaFeita = baseTasks.filter(t => t.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado")))
        .reduce((sum, task) => {
          const field = task.custom_fields?.find(f => f.name === "Qntd de produto");
          return sum + (field?.value ? parseInt(field.value) : 0);
        }, 0);
      
      setMetrics({ anunciosCriados, pesquisaFeita });
      const completed = baseTasks.filter(t => {
        const s = t.status?.status?.toLowerCase();
        return s === "complete" || s === "closed" || s === "concluido" || t.status?.type === "closed" || t.date_done !== null;
      }).length;
      
      setTaskCounts({ total: baseTasks.length, completed, open: baseTasks.length - completed });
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
  }, [dashboardData, role, showAllTasks]);

  useEffect(() => {
    if ((role !== "cliente" && role !== "cliente_saas") || !dashboardData) { if (role === "cliente" || role === "cliente_saas") setFilteredTasks([]); return; }
    const { cutoffTimestamp } = getCutoffDate(
      dashboardData.clientData.data_inicio,
      dashboardData.clientData.format_contrat,
      dashboardData.clientData.data_conclusao
    );
    const baseTasks = dashboardData.tasks;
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
  }, [role, dashboardData, tasks, showAllTasks, dateFilter]);

  const loadClients = async () => {
    try {
      const { apiRequest } = await import("@/lib/api");
      const res = await apiRequest("/api/ml/accounts");
      if (res?.accounts) {
        const valid = res.accounts.filter((c: any) => c.client_name && c.list_id);
        setClients(valid);
        if (selectedClientId === "todos" && role !== "cliente") loadAllClientsTasksWithClients(valid);
        else if (selectedClientId) {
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
    } catch (e) { toast.error("Erro ao carregar clientes"); }
  };

  const loadDemandaAnuncioListForClient = async (client: any) => {
    try {
      const { apiGet } = await import("@/lib/api");
      const res = await apiGet("/api/clickup/folders");
      const folder = res?.folders?.find((f: any) => f.id === client.list_id);
      if (folder) {
        const adsListId = folder.lists.find((l: any) => l.name.includes("Demanda Anúncio"))?.id || null;
        const geralListId = folder.lists.find((l: any) => l.name.includes("Gerais"))?.id || null;

        console.log(`[Dashboard] Listas encontradas - Anúncio: ${adsListId}, Gerais: ${geralListId}`);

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
        const completed = all.filter((t: Task) => {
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
      const valid = all.filter(c => c.list_id);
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
        const compl = allTasks.filter((t: Task) => {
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
    if (role === "cliente" || role === "cliente_saas") return;
    if (!dateFilter.start && !dateFilter.end) { setFilteredTasks(tasks); return; }
    setFilteredTasks(tasks.filter(t => {
      const d = new Date(parseInt(t.date_created));
      const s = dateFilter.start ? new Date(dateFilter.start) : null;
      const e = dateFilter.end ? new Date(dateFilter.end + "T23:59:59") : null;
      return (!s || d >= s) && (!e || d <= e);
    }));
  }, [tasks, dateFilter, role]);

  const formatDate = (t: string | null) => t ? new Date(parseInt(t)).toLocaleDateString("pt-BR") : "-";

  return (
    <div className="flex-1 flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <div className="border-b bg-white sticky top-0 z-50 shadow-sm shrink-0">
        <div className="px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Tarefas</h1>
          </div>

          <div className="flex items-center gap-2">
            {(selectedClientId && selectedClientId !== "todos" && (role === 'cliente' || role === 'cliente_saas' || demandaAnuncioListId)) && (
              <>
                <Button variant="default" size="sm" onClick={() => setTaskTypeSelectorOpen(true)} className="font-bold">
                  <Plus className="h-4 w-4 mr-2" />
                  Criar tarefa
                </Button>
                <Button variant="outline" size="sm" onClick={() => {
                  if (role === "cliente" || role === "cliente_saas") refetchDashboard();
                  else loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks);
                  toast.success("Tarefas recarregadas");
                }} className="font-bold">
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Recarregar
                </Button>
              </>
            )}
            {selectedClientId === "todos" && role !== "cliente" && (
              <Button variant="outline" size="sm" onClick={() => { loadAllClientsTasksWithClients(clients); toast.success("Tarefas recarregadas"); }} className="font-bold">
                <RefreshCw className="h-4 w-4 mr-2" />
                Recarregar
              </Button>
            )}
          </div>
        </div>
      </div>

      <main className="flex-1 p-6 overflow-auto bg-slate-50/50 space-y-6">
        {(role === "cliente" || role === "cliente_saas") && dashboardLoading && (
          <div className="flex items-center justify-center h-[calc(100vh-10rem)]">
            <div className="text-center space-y-4">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
              <p className="text-muted-foreground">Carregando seus dados...</p>
            </div>
          </div>
        )}
        {(role !== "cliente" || !dashboardLoading) && (
          <>

            {role !== "cliente" && (
              <Card className="mb-6">
                <CardHeader><CardTitle>Selecionar Cliente</CardTitle></CardHeader>
                <CardContent>
                  <Select value={selectedClientId} onValueChange={handleClientChange}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Selecione um cliente" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos os Clientes</SelectItem>
                      {clients.map(c => <SelectItem key={c.owner_id} value={c.owner_id}>{c.client_name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            )}

            {selectedClientId && (
              <>
                {clientData.data_inicio && resetInfo && (
                  <Card className="mb-4 border-primary/20 bg-primary/5">
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 text-sm">
                        <Calendar className="h-4 w-4 text-primary" />
                        <div className="flex-1"><p className="font-medium">Período Atual de Contabilização</p><p className="text-muted-foreground">De {resetInfo.currentPeriodStart} até {resetInfo.nextReset}</p></div>
                      </div>
                    </CardContent>
                  </Card>
                )}
                <div className="grid gap-4 md:grid-cols-2 mb-6">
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
                <Card className="mb-6">
                  <CardHeader><CardTitle className="text-base">Resumo de Tarefas</CardTitle></CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-3 gap-4">
                      <div className="text-center"><p className="text-2xl font-bold text-primary">{taskCounts.total}</p><p className="text-xs text-muted-foreground">Total</p></div>
                      <div className="text-center"><p className="text-2xl font-bold text-green-600">{taskCounts.completed}</p><p className="text-xs text-muted-foreground">Concluídas</p></div>
                      <div className="text-center"><p className="text-2xl font-bold text-orange-600">{taskCounts.open}</p><p className="text-xs text-muted-foreground">Em Aberto</p></div>
                    </div>
                  </CardContent>
                </Card>
              </>
            )}

            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="mb-4">
                <TabsTrigger value="todas">Todas as Tarefas</TabsTrigger>
                <TabsTrigger value="pesquisa">Pesquisa de Mercado</TabsTrigger>
              </TabsList>
              <TabsContent value="todas">
                {selectedClientId && (
                  <Card className="mb-6">
                    <CardHeader className="flex flex-row items-center justify-between">
                      <CardTitle className="text-base">{showAllTasks ? "Filtrar por Período" : "Tarefas do Ciclo Atual"}</CardTitle>
                      <Button variant={showAllTasks ? "default" : "outline"} size="sm" onClick={toggleShowAllTasks}>{showAllTasks ? "Voltar ao Ciclo" : "Ver Todas as Tarefas"}</Button>
                    </CardHeader>
                    {showAllTasks && (
                      <CardContent>
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="space-y-2"><Label>Data Inicial</Label><Input type="date" value={dateFilter.start} onChange={e => setDateFilter(p => ({ ...p, start: e.target.value }))} /></div>
                          <div className="space-y-2"><Label>Data Final</Label><Input type="date" value={dateFilter.end} onChange={e => setDateFilter(p => ({ ...p, end: e.target.value }))} /></div>
                        </div>
                      </CardContent>
                    )}
                  </Card>
                )}
                {loading ? <div className="space-y-4">{[1, 2, 3].map(i => <Card key={i}><CardContent className="p-6"><Skeleton className="h-6 w-3/4 mb-2" /><Skeleton className="h-4 w-1/2" /></CardContent></Card>)}</div>
                  : (filteredTasks.filter(t => !t.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado"))).length > 0 ? (
                    <div className="grid gap-3">
                      {filteredTasks.filter(t => !t.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado"))).map(task => (
                        <Card key={task.id} className="hover:shadow-md transition-shadow">
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between gap-4 mb-3">
                              <div className="flex-1">
                                <h3 className="font-medium text-sm leading-tight mb-2">{task.name}</h3>
                                <div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="text-xs">{task.list?.name}</Badge><Badge variant="secondary" className="text-xs">ID: {task.id}</Badge></div>
                              </div>
                              {task.status ? <Badge style={{ backgroundColor: task.status.color, color: '#fff' }}>{task.status.status}</Badge> : <Badge variant="outline">Sem status</Badge>}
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
                    </div>
                  ) : <Card><CardContent className="p-6 text-center text-muted-foreground">{!showAllTasks ? "Nenhuma tarefa encontrada neste período." : "Nenhuma tarefa encontrada."}</CardContent></Card>)}
              </TabsContent>
              <TabsContent value="pesquisa">
                <MarketResearchTab tasks={tasks} dataInicio={clientData.data_inicio} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </main>

      <TaskTypeSelector
        open={taskTypeSelectorOpen}
        onOpenChange={setTaskTypeSelectorOpen}
        onSelectAnuncio={() => setCreateAnuncioOpen(true)}
        onSelectPesquisa={() => setMarketResearchTypeSelectorOpen(true)}
        onSelectGeral={() => setCreateGeneralOpen(true)}
        isMarketResearchEnabled={isMarketResearchEnabled}
        plano={clientData.plano}
      />
      <MarketResearchTypeSelector open={marketResearchTypeSelectorOpen} onOpenChange={setMarketResearchTypeSelectorOpen} onSelectType={t => { setSelectedResearchType(t); setCreateMarketResearchOpen(true); }} />
      {demandaAnuncioListId && <CreateTaskDialog listId={demandaAnuncioListId} ownerId={selectedClientId} onTaskCreated={() => loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks)} open={createAnuncioOpen} onOpenChange={setCreateAnuncioOpen} />}
      {demandaGeraisListId && <CreateMarketResearchDialog listId={demandaGeraisListId} ownerId={selectedClientId} onTaskCreated={() => loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks)} open={createMarketResearchOpen} onOpenChange={setMarketResearchTypeSelectorOpen} researchType={selectedResearchType} />}
      {
        demandaGeraisListId && (
          <CreateGeneralTaskDialog
            listId={demandaGeraisListId}
            owner_id={selectedClientId}
            onTaskCreated={() => {
              if (role === "cliente" || role === "cliente_saas") refetchDashboard();
              else loadTasksForClient(clients.find(c => c.owner_id === selectedClientId), showAllTasks);
            }}
            open={createGeneralOpen}
            onOpenChange={setCreateGeneralOpen}
          />
        )
      }
    </div>
  );
}
