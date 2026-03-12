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
}

export const useDashboardCache = (userId: string | null, roleData: any, enabled: boolean = true, ownerId?: string | null) => {
  const queryClient = useQueryClient();
  const role = roleData?.role || null;

  const query = useQuery<DashboardData | null>({
    queryKey: ["dashboard", userId, role, ownerId],
    queryFn: async (): Promise<DashboardData | null> => {
      if (!userId) return null;

      // Extract role and linkedOwnerId safely whether roleData is string or object
      const currentRole = typeof roleData === 'string' ? roleData : roleData?.role;
      const linkedOwnerId = ownerId || (typeof roleData === 'object' ? roleData?.linked_owner_id : null);

      console.log(`[useDashboardCache] Fetching for UserId=${userId}, Role=${currentRole}, LinkedOwnerId=${linkedOwnerId}`);

      if (!linkedOwnerId && currentRole !== 'admin' && currentRole !== 'funcionario') {
        console.warn("[useDashboardCache] No linkedOwnerId found and user is not admin/employee");
        return null;
      }

      // Load client data via Backend API
      const { apiGet, apiPost, apiRequest } = await import("@/lib/api");

      const accountsData = await apiRequest('/api/ml/accounts');
      const clientData = accountsData?.accounts?.find((a: any) => a.owner_id === linkedOwnerId);

      console.log(`[useDashboardCache] UserId=${userId}, LinkedOwnerId=${linkedOwnerId}`);
      console.log(`[useDashboardCache] Accounts found:`, accountsData?.accounts?.length || 0);
      console.log(`[useDashboardCache] Matching account found:`, !!clientData);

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
        console.warn("Cliente não possui lista no ClickUp configurada");
        return {
          tasks: [],
          clientData,
          demandaAnuncioListId: null,
          demandaGeraisListId: null,
        };
      }

      // Load folders and tasks (Migration to Node.js Backend)
      const foldersData = await apiGet("/api/clickup/folders");

      if (!foldersData?.folders) {
        console.warn("Erro ao buscar pastas do ClickUp");
        return {
          tasks: [],
          clientData,
          demandaAnuncioListId: null,
          demandaGeraisListId: null,
        };
      }

      // Find the client's folder and get the task lists from it
      const clientFolder = foldersData.folders.find((folder: any) => folder.id === clientData.list_id);

      if (!clientFolder?.lists) {
        console.warn("Pasta do cliente não encontrada no ClickUp");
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
      if (listIds.length > 0) {
        const tasksData = await apiPost("/api/clickup/tasks", { listIds });
        tasks = tasksData?.tasks || [];
      }

      const result = {
        tasks: tasks,
        clientData,
        demandaAnuncioListId: demandaAnuncioList?.id || null,
        demandaGeraisListId: demandaGeraisList?.id || null,
      };

      // Store in localStorage
      localStorage.setItem(`dashboard_cache_${userId}`, JSON.stringify(result));

      return result;
    },
    placeholderData: (previousData) => {
      if (previousData) return previousData;
      const cached = localStorage.getItem(`dashboard_cache_${userId}`);
      return cached ? JSON.parse(cached) : undefined;
    },
    enabled: enabled && !!userId && (!!ownerId || role === "cliente" || role === "cliente_saas"),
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
