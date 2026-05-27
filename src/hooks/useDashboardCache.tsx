import { useQuery, useQueryClient } from "@tanstack/react-query";
import { invokeFunction } from "@/lib/supabaseClient";
import { supabase } from "@/integrations/supabase/client";

interface Task {
  id: string;
  name: string;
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

interface ClientData {
  id?: string;
  owner_id: string;
  ml_user_id?: string;
  client_name: string;
  list_id: string;
  anuncios: number;
  pesquisa_mercado: number;
  reunioes?: number;
  data_inicio: string | null;
  data_conclusao: string | null;
  format_contrat: string | null;
  plano: string | null;
  extra_cost?: number;
  is_active?: boolean;
  market_research_extra_access?: boolean;
}

interface DashboardData {
  tasks: Task[];
  clientData: ClientData;
  demandaAnuncioListId: string | null;
  demandaGeraisListId: string | null;
  pagination?: {
    page: number;
    limit: number;
    hasMore: boolean;
  };
  summary?: {
    total: number;
    completed: number;
    open: number;
    anunciosCriados: number;
    pesquisaFeita: number;
  };
}

type TaskMode = "all" | "regular" | "market_research" | "summary";

const getCurrentCycleStart = (clientData: ClientData): number | undefined => {
  if (!clientData?.data_inicio) return undefined;

  const startDate = new Date(clientData.data_inicio);
  const currentDate = new Date();

  if (clientData.format_contrat === "contrato" && clientData.data_conclusao) {
    return startDate.getTime();
  }

  const resetDay = startDate.getDate();
  const currentPeriodStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), resetDay);
  if (currentDate.getDate() < resetDay) {
    currentPeriodStart.setMonth(currentPeriodStart.getMonth() - 1);
  }
  currentPeriodStart.setHours(0, 0, 0, 0);
  return currentPeriodStart.getTime();
};

const safeSetCache = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("[useDashboardCache] Nao foi possivel salvar cache local", error);
  }
};

export const useDashboardCache = (
  userId: string | null,
  roleData: any,
  enabled: boolean = true,
  ownerId?: string | null,
  taskMode: TaskMode = "all",
  taskPage: number = 0,
  taskLimit: number = 100,
  dateCreatedGt?: number | null
) => {
  const queryClient = useQueryClient();
  const role = roleData?.role || null;

  const query = useQuery<DashboardData | null>({
    queryKey: ["dashboard", userId, role, ownerId, taskMode, taskPage, taskLimit, dateCreatedGt === undefined ? "cycle" : (dateCreatedGt === null ? "all" : dateCreatedGt)],
    queryFn: async (): Promise<DashboardData | null> => {
      if (!userId) return null;

      // Extract role and linkedOwnerId safely whether roleData is string or object
      const currentRole = typeof roleData === 'string' ? roleData : roleData?.role;
      const linkedOwnerId = ownerId || (currentRole === 'cliente_white_label' ? userId : (typeof roleData === 'object' ? roleData?.linked_owner_id : null));

      if (!linkedOwnerId && currentRole !== 'admin' && currentRole !== 'funcionario' && currentRole !== 'cliente_white_label') {
        console.warn("[useDashboardCache] No linkedOwnerId found and user is not admin/employee");
        return null;
      }

      // Load client data via Backend API
      const { apiGet, apiPost, apiRequest } = await import("@/lib/api");

      const accountsData = await apiRequest('/api/ml/accounts');
      const clientData = accountsData?.accounts?.find((a: any) => a.owner_id === linkedOwnerId);

      if (!clientData) {
        console.warn(`[useDashboardCache] Dados do cliente não encontrados para ${linkedOwnerId} nos ${accountsData?.accounts?.length} registros retornados`);
        return {
          tasks: [],
          clientData: { owner_id: linkedOwnerId, client_name: 'Desconhecido' } as any,
          demandaAnuncioListId: null,
          demandaGeraisListId: null,
        };
      }

      if (!clientData.list_id) {
        return {
          tasks: [],
          clientData,
          demandaAnuncioListId: null,
          demandaGeraisListId: null,
        };
      }

      if (taskMode === "summary") {
        const summaryData = await apiPost("/api/clickup/tasks-summary", { owner_id: linkedOwnerId });
        const result = {
          tasks: [],
          clientData,
          demandaAnuncioListId: null,
          demandaGeraisListId: null,
          summary: summaryData?.summary,
        };

        safeSetCache(`dashboard_cache_${userId}_${taskMode}`, result);
        return result;
      }

      const foldersData = await apiGet("/api/clickup/folders");

      if (!foldersData?.folders) {
        return {
          tasks: [],
          clientData,
          demandaAnuncioListId: null,
          demandaGeraisListId: null,
        };
      }

      const clientFolder = foldersData.folders.find((folder: any) => folder.id === clientData.list_id);

      if (!clientFolder?.lists) {
        return {
          tasks: [],
          clientData,
          demandaAnuncioListId: null,
          demandaGeraisListId: null,
        };
      }

      // Busca flexível dos nomes para identificar as listas de métricas
      const demandaAnuncioList = clientFolder.lists.find((list: any) => 
        list.name.trim().toLowerCase().includes("demanda anúncio") || 
        list.name.trim().toLowerCase().includes("demanda anuncio")
      );
      const demandaGeraisList = clientFolder.lists.find((list: any) => 
        list.name.trim().toLowerCase().includes("gerais")
      );

      // Get ALL list IDs from the folder to fetch all tasks (matches Dashboard.tsx logic)
      const listIds = clientFolder.lists.map((l: any) => l.id).filter(Boolean);

      let tasks = [];
      let summary = undefined;
      let pagination = undefined;
      if (listIds.length > 0) {
        const effectiveDateCreatedGt = dateCreatedGt === undefined ? getCurrentCycleStart(clientData) : (dateCreatedGt || undefined);
        const tasksData = await apiPost("/api/clickup/tasks", {
          listIds,
          owner_id: linkedOwnerId,
          mode: taskMode,
          page: taskPage,
          limit: taskLimit,
          date_created_gt: effectiveDateCreatedGt,
        });
        tasks = tasksData?.tasks || [];
        pagination = tasksData?.pagination;
      }

      const result = {
        tasks: tasks,
        clientData,
        demandaAnuncioListId: demandaAnuncioList?.id || null,
        demandaGeraisListId: demandaGeraisList?.id || null,
        pagination,
        summary,
      };

      return result;
    },
    placeholderData: (previousData) => {
      if (taskMode !== "summary") return undefined;
      if (previousData) return previousData;
      try {
        const cached = localStorage.getItem(`dashboard_cache_${userId}_${taskMode}`);
        if (!cached || cached === "undefined") return undefined;
        return JSON.parse(cached);
      } catch (e) {
        return undefined;
      }
    },
    enabled: enabled && !!userId && (!!ownerId || role === "cliente" || role === "cliente_saas" || role === "cliente_white_label"),
    staleTime: 15 * 60 * 1000, // 15 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
    retry: 1,
  });

  const invalidateDashboard = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard", userId, role, ownerId] });
  };

  const refetchDashboard = () => {
    return query.refetch();
  };

  return {
    ...query,
    invalidateDashboard,
    refetchDashboard,
  };
};
