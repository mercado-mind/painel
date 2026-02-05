import { TaskTypeSelector } from "@/components/TaskTypeSelector";
import { MarketResearchTypeSelector } from "@/components/MarketResearchTypeSelector";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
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
  const { user, role, loading: authLoading } = useAuth();
  const navigate = useNavigate();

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
    if (!authLoading && !user) {
      navigate("/login");
    }
  }, [user, authLoading, navigate]);

  // Use dashboard cache for clients
  const { data: dashboardData, isLoading: dashboardLoading, refetchDashboard } = useDashboardCache(
    user?.id || null,
    role,
    role === "cliente"
  );

  const [clients, setClients] = useState<Array<{
    id: string;
    client_name: string;
    list_id: string;
    anuncios: number;
    pesquisa_mercado: number;
    data_inicio: string | null;
    data_conclusao: string | null;
    format_contrat: string | null;
  }>>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filteredTasks, setFilteredTasks] = useState<Task[]>([]);
  const [dateFilter, setDateFilter] = useState({ start: "", end: "" });
  const [loading, setLoading] = useState(false);
  const [clientData, setClientData] = useState<{
    anuncios: number;
    pesquisa_mercado: number;
    data_inicio: string | null;
    format_contrat: string | null;
  }>({ anuncios: 0, pesquisa_mercado: 0, data_inicio: null, format_contrat: null });
  const [metrics, setMetrics] = useState<{
    anunciosCriados: number;
    pesquisaFeita: number;
  }>({ anunciosCriados: 0, pesquisaFeita: 0 });
  const [resetInfo, setResetInfo] = useState<{
    currentPeriodStart: string;
    nextReset: string;
  } | null>(null);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [taskCounts, setTaskCounts] = useState<{
    total: number;
    completed: number;
    open: number;
  }>({ total: 0, completed: 0, open: 0 });
  const [demandaAnuncioListId, setDemandaAnuncioListId] = useState<string | null>(null);
  const [demandaGeraisListId, setDemandaGeraisListId] = useState<string | null>(null);

  // Dialog states
  const [taskTypeSelectorOpen, setTaskTypeSelectorOpen] = useState(false);
  const [marketResearchTypeSelectorOpen, setMarketResearchTypeSelectorOpen] = useState(false);
  const [createAnuncioOpen, setCreateAnuncioOpen] = useState(false);
  const [createMarketResearchOpen, setCreateMarketResearchOpen] = useState(false);
  const [selectedResearchType, setSelectedResearchType] = useState<"catalogo" | "individual" | "marca">("catalogo");
  const [calculatedTotals, setCalculatedTotals] = useState<{
    anuncios: number;
    pesquisaMercado: number;
  } | null>(null);
  const [isMarketResearchEnabled, setIsMarketResearchEnabled] = useState(false);

  // Check if market research is available (Monday 00:01 to Tuesday 00:00)
  const checkMarketResearchAvailability = () => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Sunday, 1 = Monday, 2 = Tuesday

    // Market research is available on Tuesday (2) only
    setIsMarketResearchEnabled(dayOfWeek === 2);
  };

  useEffect(() => {
    if (!authLoading && user) {
      loadClients();
      checkMarketResearchAvailability();

      // Check every hour if market research should be enabled/disabled
      const interval = setInterval(checkMarketResearchAvailability, 60 * 60 * 1000);

      return () => clearInterval(interval);
    }
  }, [authLoading, user]);

  // Load dashboard data from cache for clientes
  useEffect(() => {
    if (role === "cliente" && dashboardData) {
      console.log('✅ [Dashboard] Dados carregados para cliente:', dashboardData);
      setTasks(dashboardData.tasks);
      // Set the owner_id to show filtered view by default for clients
      if (dashboardData.clientData?.owner_id) {
        console.log('✅ [Dashboard] Definindo selectedClientId:', dashboardData.clientData.owner_id);
        setSelectedClientId(dashboardData.clientData.owner_id);
      } else {
        console.error('❌ [Dashboard] clientData.owner_id ausente:', dashboardData.clientData);
      }
      setShowAllTasks(false); // Ensure filtered view is active
      setClientData({
        anuncios: dashboardData.clientData?.anuncios || 0,
        pesquisa_mercado: dashboardData.clientData?.pesquisa_mercado || 0,
        data_inicio: dashboardData.clientData?.data_inicio || null,
        format_contrat: dashboardData.clientData?.format_contrat || 'mensal',
      });
      setDemandaAnuncioListId(dashboardData.demandaAnuncioListId);
      setDemandaGeraisListId(dashboardData.demandaGeraisListId);
    } else if (role === "cliente") {
      console.log('⏳ [Dashboard] Aguardando dados do cliente... dashboardData:', dashboardData);
    }
  }, [dashboardData, role]);

  // Recalculate metrics when showAllTasks changes for clients
  useEffect(() => {
    if (role === "cliente" && dashboardData && tasks.length > 0) {
      const { cutoffTimestamp, currentPeriodStart, nextReset } = getCutoffDate(
        dashboardData.clientData.data_inicio,
        dashboardData.clientData.format_contrat,
        dashboardData.clientData.data_conclusao
      );

      setResetInfo({
        currentPeriodStart: currentPeriodStart.toLocaleDateString('pt-BR'),
        nextReset: nextReset.toLocaleDateString('pt-BR')
      });

      // Base set of tasks for counting
      const baseTasks = showAllTasks ? tasks : tasks.filter((task: Task) => {
        const taskCreatedTimestamp = parseInt(task.date_created);
        return taskCreatedTimestamp >= cutoffTimestamp;
      });

      const anunciosCriados = baseTasks.filter((task: Task) =>
        task.list?.name === "Demanda Anúncio"
      ).length * 3;

      const pesquisaFeita = baseTasks
        .filter((task: Task) => task.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado")))
        .reduce((sum: number, task: Task) => {
          const qntdField = task.custom_fields?.find(
            (field: any) => field.name === "Qntd de produto"
          );
          return sum + (qntdField?.value ? parseInt(qntdField.value) : 0);
        }, 0);

      setMetrics({
        anunciosCriados,
        pesquisaFeita
      });

      const completed = baseTasks.filter((task: Task) => {
        const status = task.status?.status?.toLowerCase();
        return status === "complete" || status === "closed" || status === "concluido" || task.status?.type === "closed";
      }).length;

      setTaskCounts({
        total: baseTasks.length,
        completed,
        open: baseTasks.length - completed
      });

      // Calculate totals when showing all tasks
      if (showAllTasks && dashboardData.clientData.data_inicio && dashboardData.clientData.data_conclusao) {
        const startDate = new Date(dashboardData.clientData.data_inicio);
        const endDate = new Date(dashboardData.clientData.data_conclusao);

        const months = Math.max(
          1,
          (endDate.getFullYear() - startDate.getFullYear()) * 12 +
          (endDate.getMonth() - startDate.getMonth())
        );

        const totalAnuncios = (dashboardData.clientData.anuncios || 0) * months;
        const totalPesquisaMercado = (dashboardData.clientData.pesquisa_mercado || 0) * months;

        setCalculatedTotals({
          anuncios: totalAnuncios,
          pesquisaMercado: totalPesquisaMercado
        });
      } else {
        setCalculatedTotals(null);
      }
    }
  }, [dashboardData, role, tasks, showAllTasks]);

  // Keep task list for clients aligned with metrics and filters
  useEffect(() => {
    if (role !== "cliente" || !dashboardData || tasks.length === 0) {
      if (role === "cliente") {
        setFilteredTasks([]);
      }
      return;
    }

    console.log('[Dashboard] Filtering tasks for client:', {
      totalTasks: tasks.length,
      showAllTasks,
      dateFilter,
      dataInicio: dashboardData.clientData.data_inicio
    });

    const { cutoffTimestamp } = getCutoffDate(dashboardData.clientData.data_inicio);
    let visibleTasks: Task[] = [];

    if (!showAllTasks && !dateFilter.start && !dateFilter.end) {
      // Default client view: only tasks from current period
      visibleTasks = tasks.filter((task: Task) => {
        const taskCreatedTimestamp = parseInt(task.date_created);
        return taskCreatedTimestamp >= cutoffTimestamp;
      });
      console.log('[Dashboard] Filtered to current period:', visibleTasks.length);
    } else if (dateFilter.start || dateFilter.end) {
      // When using manual date filter, respect the selected range
      visibleTasks = tasks.filter((task: Task) => {
        const taskDate = new Date(parseInt(task.date_created));
        const startDate = dateFilter.start ? new Date(dateFilter.start) : null;
        const endDate = dateFilter.end ? new Date(dateFilter.end + "T23:59:59") : null;

        if (startDate && taskDate < startDate) return false;
        if (endDate && taskDate > endDate) return false;
        return true;
      });
      console.log('[Dashboard] Filtered by date range:', visibleTasks.length);
    } else {
      // Show all tasks when toggle is active
      visibleTasks = [...tasks];
      console.log('[Dashboard] Showing all tasks:', visibleTasks.length);
    }

    setFilteredTasks(visibleTasks);
  }, [role, dashboardData, tasks, showAllTasks, dateFilter]);


  const loadClients = async () => {
    try {
      const { apiRequest } = await import("@/lib/api");
      const response = await apiRequest("/api/ml/accounts");

      if (response && response.accounts) {
        // Filter clients as per original query: client_name and list_id not null
        const validClients = response.accounts.filter((c: any) => c.client_name && c.list_id);
        setClients(validClients);
      } else {
        setClients([]);
      }
    } catch (error) {
      console.error("Error loading clients:", error);
      toast.error("Erro ao carregar clientes");
    }
  };

  const loadClientData = async (clientId: string) => {
    try {
      const client = clients.find(c => c.id === clientId);
      if (!client) return;

      setClientData({
        anuncios: client.anuncios || 0,
        pesquisa_mercado: client.pesquisa_mercado || 0,
        data_inicio: client.data_inicio || null,
        format_contrat: client.format_contrat || 'mensal',
      });
    } catch (error) {
      console.error("Error loading client data:", error);
    }
  };



  // Apply date filter to tasks (admins/funcionários only)
  useEffect(() => {
    if (role === "cliente") {
      // For clients, filtering is handled in the dedicated hook above
      return;
    }

    if (!dateFilter.start && !dateFilter.end) {
      setFilteredTasks(tasks);
      return;
    }

    const filtered = tasks.filter((task) => {
      const taskDate = new Date(parseInt(task.date_created));
      const startDate = dateFilter.start ? new Date(dateFilter.start) : null;
      const endDate = dateFilter.end ? new Date(dateFilter.end + "T23:59:59") : null;

      if (startDate && taskDate < startDate) return false;
      if (endDate && taskDate > endDate) return false;
      return true;
    });

    setFilteredTasks(filtered);
  }, [tasks, dateFilter, role]);

  const loadAllClientsTasks = async () => {
    setLoading(true);
    try {
      const clientsWithListId = clients.filter(c => c.list_id);
      if (clientsWithListId.length === 0) {
        setLoading(false);
        return;
      }

      const { apiGet, apiPost } = await import("@/lib/api");

      // Get folders from ClickUp
      const foldersData = await apiGet("/api/clickup/folders");

      if (!foldersData?.folders) {
        throw new Error("Erro ao carregar pastas do ClickUp");
      }

      // Collect all list IDs from all clients
      const allListIds: string[] = [];
      for (const client of clientsWithListId) {
        const folder = foldersData.folders.find((f: any) => f.id === client.list_id);
        if (folder) {
          const listIds = folder.lists.map((list: any) => list.id);
          allListIds.push(...listIds);
        }
      }

      if (allListIds.length === 0) {
        setLoading(false);
        return;
      }

      // Load tasks from all lists
      const data = await apiPost("/api/clickup/tasks", {
        listIds: allListIds,
        date_created_gt: undefined // Load all tasks
      });

      const allTasks = data.tasks || [];
      setTasks(allTasks);

      // Calculate task counts
      const completedTasks = allTasks.filter((t: Task) => {
        const status = t.status?.status?.toLowerCase();
        return status === "complete" || status === "closed" || status === "concluido" || t.status?.type === "closed" || t.date_done !== null;
      });
      const openTasks = allTasks.filter((t: Task) => {
        const status = t.status?.status?.toLowerCase();
        return !(status === "complete" || status === "closed" || status === "concluido" || t.status?.type === "closed" || t.date_done !== null);
      });

      setTaskCounts({
        total: allTasks.length,
        completed: completedTasks.length,
        open: openTasks.length
      });

      // Calculate totals from all clients
      let totalAnuncios = 0;
      let totalPesquisaMercado = 0;
      let totalAnunciosCriados = 0;
      let totalPesquisaFeita = 0;

      for (const client of clientsWithListId) {
        // Calculate expected totals
        if (client.data_inicio && client.data_conclusao) {
          const startDate = new Date(client.data_inicio);
          const endDate = new Date(client.data_conclusao);
          const months = Math.max(
            1,
            (endDate.getFullYear() - startDate.getFullYear()) * 12 +
            (endDate.getMonth() - startDate.getMonth())
          );

          totalAnuncios += (client.anuncios || 0) * months;
          totalPesquisaMercado += (client.pesquisa_mercado || 0) * months;
        }

        // Calculate actual tasks for this client
        const folder = foldersData.folders.find((f: any) => f.id === client.list_id);
        if (folder) {
          const demandaAnuncioList = folder.lists.find((l: any) => l.name === "Demanda Anúncio");
          if (demandaAnuncioList) {
            const anuncioTasks = allTasks.filter((t: Task) => t.list?.id === demandaAnuncioList.id);
            totalAnunciosCriados += anuncioTasks.length * 3;
          }
        }
      }

      // Calculate pesquisa tasks from all tasks
      const pesquisaTasks = allTasks.filter((t: Task) => {
        return t.tags?.some((tag: any) => tag.name.toLowerCase().includes("pesquisa de mercado"));
      });

      totalPesquisaFeita = pesquisaTasks.reduce((sum: number, task: Task) => {
        const qntdField = task.custom_fields?.find(
          (f: any) => f.name === "Qntd de produto"
        );
        const value = qntdField?.value ? parseInt(qntdField.value) : 0;
        return sum + value;
      }, 0);

      setMetrics({
        anunciosCriados: totalAnunciosCriados,
        pesquisaFeita: totalPesquisaFeita
      });

      setCalculatedTotals({
        anuncios: totalAnuncios,
        pesquisaMercado: totalPesquisaMercado
      });

      setClientData({
        anuncios: totalAnuncios,
        pesquisa_mercado: totalPesquisaMercado,
        data_inicio: null,
        format_contrat: null
      });

      setResetInfo(null);
    } catch (error) {
      console.error("Error loading all clients tasks:", error);
      toast.error("Erro ao carregar tarefas");
    } finally {
      setLoading(false);
    }
  };

  const loadTasks = async (clientId: string, forceShowAll = false) => {
    setLoading(true);
    try {
      const client = clients.find(c => c.id === clientId);
      if (!client || !client.list_id) return;

      const { apiGet, apiPost } = await import("@/lib/api");

      // Get cutoff date for filtering tasks at API level
      const { cutoffTimestamp, currentPeriodStart, nextReset } = getCutoffDate(
        client.data_inicio,
        client.format_contrat,
        client.data_conclusao
      );

      // Update reset info for display
      setResetInfo({
        currentPeriodStart: currentPeriodStart.toLocaleDateString('pt-BR'),
        nextReset: nextReset.toLocaleDateString('pt-BR')
      });

      // Get folders from ClickUp to find lists
      const foldersData = await apiGet("/api/clickup/folders");

      if (!foldersData?.folders) {
        throw new Error("Erro ao carregar pastas do ClickUp");
      }

      const folder = foldersData.folders.find((f: any) => f.id === client.list_id);
      if (!folder) {
        console.warn("Pasta do cliente não encontrada para list_id:", client.list_id);
        setLoading(false);
        return;
      }

      const listIds = folder.lists.map((list: any) => list.id);

      // Apply date filter at API level using ClickUp's date_created_gt parameter
      const data = await apiPost("/api/clickup/tasks", {
        listIds,
        date_created_gt: (forceShowAll || dateFilter.start || dateFilter.end) ? undefined : cutoffTimestamp
      });

      const allTasks = data.tasks || [];
      setTasks(allTasks);

      // Calculate task counts using ClickUp status
      const completedTasks = allTasks.filter((t: Task) => {
        const status = (t as any).status;
        if (!status) return t.date_done !== null;
        const statusName = (status.status || "").toString().toLowerCase();
        const statusType = (status.type || "").toString().toLowerCase();
        return statusName === "concluido" || statusName === "complete" || statusName === "closed" || statusType === "closed" || t.date_done !== null;
      });

      const openTasks = allTasks.filter((t: Task) => {
        const status = (t as any).status;
        if (!status) return t.date_done === null;
        const statusName = (status.status || "").toString().toLowerCase();
        const statusType = (status.type || "").toString().toLowerCase();
        return !(statusName === "concluido" || statusName === "complete" || statusName === "closed" || statusType === "closed" || t.date_done !== null);
      });

      setTaskCounts({
        total: allTasks.length,
        completed: completedTasks.length,
        open: openTasks.length
      });

      // Calculate metrics - tasks are already filtered by API
      const demandaAnuncioList = folder.lists.find((l: any) => l.name === "Demanda Anúncio");
      const anuncioTasks = demandaAnuncioList
        ? allTasks.filter((t: Task) => t.list?.id === demandaAnuncioList.id)
        : [];
      const anunciosCriados = anuncioTasks.length * 3;

      const pesquisaTasks = allTasks.filter((t: Task) => {
        return t.tags?.some((tag: any) => tag.name.toLowerCase().includes("pesquisa de mercado"));
      });

      const pesquisaFeita = pesquisaTasks.reduce((sum: number, task: Task) => {
        const qntdField = task.custom_fields?.find(
          (f: any) => f.name === "Qntd de produto"
        );
        const value = qntdField?.value ? parseInt(qntdField.value) : 0;
        return sum + value;
      }, 0);

      setMetrics({ anunciosCriados, pesquisaFeita });
    } catch (error) {
      console.error("Error loading tasks:", error);
      toast.error("Erro ao carregar tarefas");
    } finally {
      setLoading(false);
    }
  };

  const loadDemandaAnuncioList = async (clientId: string) => {
    try {
      const client = clients.find(c => c.id === clientId);
      if (!client || !client.list_id) return;

      const { apiGet } = await import("@/lib/api");

      const foldersData = await apiGet("/api/clickup/folders");

      if (!foldersData?.folders) {
        throw new Error("Erro ao carregar pastas do ClickUp");
      }

      const folder = foldersData.folders.find((f: any) => f.id === client.list_id);
      if (!folder) {
        console.warn("Pasta do cliente não encontrada ao mapear listas:", client.list_id);
        setDemandaAnuncioListId(null);
        setDemandaGeraisListId(null);
        return;
      }

      const demandaAnuncioList = folder.lists.find((l: any) => l.name === "Demanda Anúncio");
      const demandaGeraisList = folder.lists.find((l: any) => l.name === "Demanda Gerais");

      if (!demandaAnuncioList) {
        console.warn("Lista 'Demanda Anúncio' não encontrada para o cliente:", client.client_name);
        setDemandaAnuncioListId(null);
      } else {
        console.log("[ClickUp] Mapeando lista 'Demanda Anúncio' para criação de tarefa:", {
          clientId,
          clientName: client.client_name,
          folderId: client.list_id,
          demandaAnuncioListId: demandaAnuncioList.id,
        });
        setDemandaAnuncioListId(demandaAnuncioList.id);
      }

      if (!demandaGeraisList) {
        console.warn("Lista 'Demanda Gerais' não encontrada para o cliente:", client.client_name);
        setDemandaGeraisListId(null);
      } else {
        console.log("[ClickUp] Mapeando lista 'Demanda Gerais' para criação de tarefa de pesquisa:", {
          clientId,
          clientName: client.client_name,
          folderId: client.list_id,
          demandaGeraisListId: demandaGeraisList.id,
        });
        setDemandaGeraisListId(demandaGeraisList.id);
      }
    } catch (error) {
      console.error("Error loading demanda lists:", error);
      toast.error("Erro ao carregar listas do ClickUp");
    }
  };

  const handleClientChange = (clientId: string) => {
    setSelectedClientId(clientId);
    setShowAllTasks(false);
    setDateFilter({ start: "", end: "" });
    setDemandaAnuncioListId(null);
    setDemandaGeraisListId(null);

    if (clientId === "todos") {
      loadAllClientsTasks();
    } else {
      loadClientData(clientId);
      loadDemandaAnuncioList(clientId);
      loadTasks(clientId, false);
    }
  };

  const toggleShowAllTasks = () => {
    const newShowAll = !showAllTasks;
    console.log('[Dashboard] Toggling showAllTasks from', showAllTasks, 'to', newShowAll);

    setShowAllTasks(newShowAll);
    setDateFilter({ start: "", end: "" });

    // For non-client roles, reload tasks from API
    if (role !== "cliente" && selectedClientId) {
      // Calculate totals when showing all tasks
      if (newShowAll) {
        const selectedClient = clients.find(c => c.id === selectedClientId);
        if (selectedClient?.data_inicio && selectedClient?.data_conclusao) {
          const startDate = new Date(selectedClient.data_inicio);
          const endDate = new Date(selectedClient.data_conclusao);

          const months = Math.max(
            1,
            (endDate.getFullYear() - startDate.getFullYear()) * 12 +
            (endDate.getMonth() - startDate.getMonth())
          );

          const totalAnuncios = (selectedClient.anuncios || 0) * months;
          const totalPesquisaMercado = (selectedClient.pesquisa_mercado || 0) * months;

          setCalculatedTotals({
            anuncios: totalAnuncios,
            pesquisaMercado: totalPesquisaMercado
          });
        } else {
          setCalculatedTotals(null);
        }
      } else {
        setCalculatedTotals(null);
      }

      loadTasks(selectedClientId, newShowAll);
    }
    // For clients, metrics and filtering are recalculated in the useEffect that watches showAllTasks
  };

  const formatDate = (timestamp: string | null) => {
    if (!timestamp) return "-";
    return new Date(parseInt(timestamp)).toLocaleDateString("pt-BR");
  };


  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />

        <main className="flex-1 p-6">
          {role === "cliente" && dashboardLoading && (
            <div className="flex items-center justify-center h-[calc(100vh-3rem)]">
              <div className="text-center space-y-4">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
                <p className="text-muted-foreground">Carregando seus dados...</p>
              </div>
            </div>
          )}

          {(role !== "cliente" || !dashboardLoading) && (
            <>
              <div className="mb-6 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <SidebarTrigger />
                </div>
                <div className="flex items-center gap-2">
                  {selectedClientId && selectedClientId !== "todos" && demandaAnuncioListId && (
                    <>
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => setTaskTypeSelectorOpen(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Criar tarefa
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (role === "cliente") {
                            refetchDashboard();
                            toast.success("Tarefas recarregadas");
                          } else {
                            loadTasks(selectedClientId, showAllTasks);
                            toast.success("Tarefas recarregadas");
                          }
                        }}
                      >
                        <RefreshCw className="h-4 w-4 mr-2" />
                        Recarregar
                      </Button>
                    </>
                  )}
                  {selectedClientId === "todos" && role !== "cliente" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        loadAllClientsTasks();
                        toast.success("Tarefas recarregadas");
                      }}
                    >
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Recarregar
                    </Button>
                  )}
                </div>
              </div>

              {role !== "cliente" && (
                <Card className="mb-6">
                  <CardHeader>
                    <CardTitle>Selecionar Cliente</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Select value={selectedClientId} onValueChange={handleClientChange}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Selecione um cliente" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todos os Clientes</SelectItem>
                        {clients.map((client) => (
                          <SelectItem key={client.id} value={client.id}>
                            {client.client_name}
                          </SelectItem>
                        ))}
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
                          <div className="flex-1">
                            <p className="font-medium">Período Atual de Contabilização</p>
                            <p className="text-muted-foreground">
                              De {resetInfo.currentPeriodStart} até {resetInfo.nextReset} (próximo reset: {resetInfo.nextReset})
                            </p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  <div className="grid gap-4 md:grid-cols-2 mb-6">
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Anúncios</CardTitle>
                        <FileText className="h-4 w-4 text-muted-foreground" />
                      </CardHeader>
                      <CardContent>
                        {(showAllTasks && calculatedTotals) || selectedClientId === "todos" ? (
                          <>
                            <div className="text-sm text-muted-foreground mb-1">
                              Total Esperado: <strong className="text-foreground">{selectedClientId === "todos" ? clientData.anuncios : calculatedTotals?.anuncios}</strong>
                            </div>
                            <div className="text-2xl font-bold">{metrics.anunciosCriados} / {selectedClientId === "todos" ? clientData.anuncios : calculatedTotals?.anuncios}</div>
                            <Progress
                              value={Math.min(100, (metrics.anunciosCriados / (selectedClientId === "todos" ? clientData.anuncios : calculatedTotals?.anuncios || 1)) * 100)}
                              className="mt-2"
                            />
                          </>
                        ) : (
                          <>
                            <div className="text-2xl font-bold">{metrics.anunciosCriados} / {clientData.anuncios}</div>
                            <Progress
                              value={Math.min(100, (metrics.anunciosCriados / clientData.anuncios) * 100)}
                              className="mt-2"
                            />
                            <p className="text-xs text-muted-foreground mt-2">
                              {clientData.anuncios - metrics.anunciosCriados >= 0
                                ? `${clientData.anuncios - metrics.anunciosCriados} anúncios restantes`
                                : `${Math.abs(clientData.anuncios - metrics.anunciosCriados)} anúncios acima do limite`
                              }
                            </p>
                          </>
                        )}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Pesquisa de Mercado</CardTitle>
                        <TrendingUp className="h-4 w-4 text-muted-foreground" />
                      </CardHeader>
                      <CardContent>
                        {(showAllTasks && calculatedTotals) || selectedClientId === "todos" ? (
                          <>
                            <div className="text-sm text-muted-foreground mb-1">
                              Total Esperado: <strong className="text-foreground">{selectedClientId === "todos" ? clientData.pesquisa_mercado : calculatedTotals?.pesquisaMercado}</strong>
                            </div>
                            <div className="text-2xl font-bold">{metrics.pesquisaFeita} / {selectedClientId === "todos" ? clientData.pesquisa_mercado : calculatedTotals?.pesquisaMercado}</div>
                            <Progress
                              value={Math.min(100, (metrics.pesquisaFeita / (selectedClientId === "todos" ? clientData.pesquisa_mercado : calculatedTotals?.pesquisaMercado || 1)) * 100)}
                              className="mt-2"
                            />
                          </>
                        ) : (
                          <>
                            <div className="text-2xl font-bold">{metrics.pesquisaFeita} / {clientData.pesquisa_mercado}</div>
                            <Progress
                              value={Math.min(100, (metrics.pesquisaFeita / clientData.pesquisa_mercado) * 100)}
                              className="mt-2"
                            />
                            <p className="text-xs text-muted-foreground mt-2">
                              {clientData.pesquisa_mercado - metrics.pesquisaFeita >= 0
                                ? `${clientData.pesquisa_mercado - metrics.pesquisaFeita} pesquisas restantes`
                                : `${Math.abs(clientData.pesquisa_mercado - metrics.pesquisaFeita)} pesquisas acima do limite`
                              }
                            </p>
                          </>
                        )}
                      </CardContent>
                    </Card>
                  </div>

                  <Card className="mb-6">
                    <CardHeader>
                      <CardTitle className="text-base">Resumo de Tarefas</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-3 gap-4">
                        <div className="text-center">
                          <p className="text-2xl font-bold text-primary">{taskCounts.total}</p>
                          <p className="text-xs text-muted-foreground">Total</p>
                        </div>
                        <div className="text-center">
                          <p className="text-2xl font-bold text-green-600">{taskCounts.completed}</p>
                          <p className="text-xs text-muted-foreground">Concluídas</p>
                        </div>
                        <div className="text-center">
                          <p className="text-2xl font-bold text-orange-600">{taskCounts.open}</p>
                          <p className="text-xs text-muted-foreground">Em Aberto</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </>
              )}

              <Tabs defaultValue="todas" className="w-full">
                <TabsList className="mb-4">
                  <TabsTrigger value="todas">Todas as Tarefas</TabsTrigger>
                  <TabsTrigger value="pesquisa">Pesquisa de Mercado</TabsTrigger>
                </TabsList>

                <TabsContent value="todas">
                  {selectedClientId && tasks.length > 0 && (
                    <Card className="mb-6">
                      <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle className="text-base">
                          {showAllTasks ? "Filtrar por Período" : "Todas as Tarefas"}
                        </CardTitle>
                        <Button
                          variant={showAllTasks ? "default" : "outline"}
                          size="sm"
                          onClick={toggleShowAllTasks}
                        >
                          {showAllTasks ? "Voltar" : "Ver Todas as Tarefas"}
                        </Button>
                      </CardHeader>
                      {showAllTasks && (
                        <CardContent>
                          <div className="grid gap-4 md:grid-cols-2">
                            <div className="space-y-2">
                              <Label htmlFor="start-date">Data Inicial</Label>
                              <Input
                                id="start-date"
                                type="date"
                                value={dateFilter.start}
                                onChange={(e) => setDateFilter(prev => ({ ...prev, start: e.target.value }))}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="end-date">Data Final</Label>
                              <Input
                                id="end-date"
                                type="date"
                                value={dateFilter.end}
                                onChange={(e) => setDateFilter(prev => ({ ...prev, end: e.target.value }))}
                              />
                            </div>
                          </div>
                        </CardContent>
                      )}
                    </Card>
                  )}
                  {loading ? (
                    <div className="space-y-4">
                      {[1, 2, 3].map((i) => (
                        <Card key={i}>
                          <CardContent className="p-6">
                            <Skeleton className="h-6 w-3/4 mb-2" />
                            <Skeleton className="h-4 w-1/2" />
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  ) : filteredTasks.filter(t => !t.tags?.some((tag: any) => tag.name.toLowerCase().includes("pesquisa de mercado"))).length > 0 ? (
                    <div className="grid gap-3">
                      {filteredTasks
                        .filter(t => !t.tags?.some((tag: any) => tag.name.toLowerCase().includes("pesquisa de mercado")))
                        .map((task) => {
                          const qntdProdutoField = task.custom_fields?.find(
                            (f: any) => f.name === "Qntd de produto"
                          );
                          const qntdProduto = qntdProdutoField?.value || "0";
                          const isPesquisaMercado = task.tags?.some(
                            (tag: any) => tag.name.toLowerCase().includes("pesquisa de mercado")
                          );

                          return (
                            <Card key={task.id} className="hover:shadow-md transition-shadow">
                              <CardContent className="p-4">
                                <div className="flex items-start justify-between gap-4 mb-3">
                                  <div className="flex-1">
                                    <h3 className="font-medium text-sm leading-tight mb-2">{task.name}</h3>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Badge variant="outline" className="text-xs">
                                        {task.list?.name || "Lista desconhecida"}
                                      </Badge>
                                      <Badge variant="secondary" className="text-xs">
                                        ID: {task.id}
                                      </Badge>
                                      {isPesquisaMercado && (
                                        <Badge variant="default" className="text-xs">
                                          Qntd Produtos: {qntdProduto}
                                        </Badge>
                                      )}
                                    </div>
                                  </div>
                                  {task.status ? (
                                    <Badge
                                      className="shrink-0"
                                      style={{
                                        backgroundColor: task.status.color,
                                        color: '#fff'
                                      }}
                                    >
                                      {task.status.status}
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="shrink-0">
                                      Sem status
                                    </Badge>
                                  )}
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                  <div>
                                    <p className="text-muted-foreground mb-1">Criação</p>
                                    <p className="font-medium">{formatDate(task.date_created)}</p>
                                  </div>
                                  <div>
                                    <p className="text-muted-foreground mb-1">Entrega</p>
                                    <p className="font-medium">{formatDate(task.due_date)}</p>
                                  </div>
                                  <div>
                                    <p className="text-muted-foreground mb-1">Conclusão</p>
                                    <p className="font-medium">{formatDate(task.date_done)}</p>
                                  </div>
                                  <div>
                                    <p className="text-muted-foreground mb-1">Responsável</p>
                                    <p className="font-medium">{task.assignees?.[0]?.username || "-"}</p>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          );
                        })}
                    </div>
                  ) : selectedClientId ? (
                    <Card>
                      <CardContent className="p-6 text-center text-muted-foreground">
                        Nenhuma tarefa encontrada para este cliente.
                      </CardContent>
                    </Card>
                  ) : (
                    <Card>
                      <CardContent className="p-6 text-center text-muted-foreground">
                        Nenhuma tarefa ou Pesquisa de mercado.
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>

                <TabsContent value="pesquisa">
                  <MarketResearchTab tasks={tasks} dataInicio={clientData.data_inicio} />
                </TabsContent>
              </Tabs>
            </>
          )}
        </main>

        {/* Task Type Selector */}
        <TaskTypeSelector
          open={taskTypeSelectorOpen}
          onOpenChange={setTaskTypeSelectorOpen}
          onSelectAnuncio={() => setCreateAnuncioOpen(true)}
          onSelectPesquisa={() => setMarketResearchTypeSelectorOpen(true)}
          isMarketResearchEnabled={isMarketResearchEnabled}
        />

        {/* Market Research Type Selector */}
        <MarketResearchTypeSelector
          open={marketResearchTypeSelectorOpen}
          onOpenChange={setMarketResearchTypeSelectorOpen}
          onSelectType={(type) => {
            setSelectedResearchType(type);
            setCreateMarketResearchOpen(true);
          }}
        />

        {/* Create Anuncio Dialog */}
        {demandaAnuncioListId && (
          <CreateTaskDialog
            listId={demandaAnuncioListId}
            onTaskCreated={() => loadTasks(selectedClientId, showAllTasks)}
            open={createAnuncioOpen}
            onOpenChange={setCreateAnuncioOpen}
          />
        )}

        {/* Create Market Research Dialog */}
        {demandaGeraisListId && (
          <CreateMarketResearchDialog
            listId={demandaGeraisListId}
            onTaskCreated={() => loadTasks(selectedClientId, showAllTasks)}
            open={createMarketResearchOpen}
            onOpenChange={setCreateMarketResearchOpen}
            researchType={selectedResearchType}
          />
        )}
      </div>
    </SidebarProvider>
  );
}
