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
  id: string;
  owner_id: string;
  client_name: string;
  list_id: string;
  anuncios: number;
  pesquisa_mercado: number;
  data_inicio: string | null;
  data_conclusao: string | null;
  format_contrat: string | null;
  plano: string | null;
  is_active?: boolean;
  market_research_extra_access?: boolean;
}

interface DashboardData {
  tasks: Task[];
  clientData: ClientData;
  demandaAnuncioListId: string | null;
  demandaGeraisListId: string | null;
}

export const useDashboardCache = (userId: string | null, role: string | null, enabled: boolean = true) => {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["dashboard", userId, role],
    queryFn: async (): Promise<DashboardData | null> => {
      if (!userId || role !== "cliente") return null;

      // Get linked_owner_id for this cliente
      const { data: roleData, error: roleError } = await supabase
        .from('user_roles')
        .select('linked_owner_id')
        .eq('user_id', userId)
        .eq('role', 'cliente')
        .single();

      if (roleError || !roleData?.linked_owner_id) {
        throw new Error("Erro ao carregar dados do cliente");
      }

      const ownerId = roleData.linked_owner_id;

      // Load client data via Backend API
      const { apiGet, apiPost } = await import("@/lib/api");

      const accountsData = await apiGet('/api/ml/accounts');
      const clientData = accountsData?.accounts?.find((a: any) => a.owner_id === ownerId);

      if (!clientData) {
        throw new Error("Dados do cliente não encontrados na API");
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

      const demandaAnuncioList = clientFolder.lists.find((list: any) => list.name === "Demanda Anúncio");
      const demandaGeraisList = clientFolder.lists.find((list: any) => list.name === "Demanda Gerais");

      // Get the list IDs to fetch tasks from
      const listIds = [demandaAnuncioList?.id, demandaGeraisList?.id].filter(Boolean);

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
    enabled: enabled && !!userId && role === "cliente",
    staleTime: 15 * 60 * 1000, // 15 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
    retry: 1,
  });

  const invalidateDashboard = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard", userId, role] });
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
