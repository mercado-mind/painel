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
      
      // Load client data directly
      const { data: clientData, error: clientError } = await supabase
        .from('ml_tokens')
        .select('id, owner_id, client_name, list_id, anuncios, pesquisa_mercado, data_inicio, data_conclusao')
        .eq('owner_id', ownerId)
        .single();
      
      if (clientError || !clientData) {
        throw new Error("Erro ao carregar dados do cliente");
      }

      if (!clientData.list_id) {
        throw new Error("Cliente não possui lista no ClickUp configurada");
      }

      // Load folders and tasks
      const { data: foldersData } = await invokeFunction("clickup-get-folders");
      
      if (!foldersData?.folders) {
        throw new Error("Erro ao buscar pastas do ClickUp");
      }
      
      // Find the client's folder and get the task lists from it
      const clientFolder = foldersData.folders.find((folder: any) => folder.id === clientData.list_id);
      
      if (!clientFolder?.lists) {
        throw new Error("Pasta do cliente não encontrada no ClickUp");
      }
      
      const demandaAnuncioList = clientFolder.lists.find((list: any) => list.name === "Demanda Anúncio");
      const demandaGeraisList = clientFolder.lists.find((list: any) => list.name === "Demanda Gerais");
      
      // Get the list IDs to fetch tasks from
      const listIds = [demandaAnuncioList?.id, demandaGeraisList?.id].filter(Boolean);
      
      if (listIds.length === 0) {
        throw new Error("Listas de tarefas não encontradas para este cliente");
      }
      
      const { data: tasksData, error: tasksError } = await invokeFunction("clickup-get-tasks", {
        body: { listIds }
      });
      
      if (tasksError) {
        throw new Error("Erro ao carregar tarefas");
      }

      return {
        tasks: tasksData?.tasks || [],
        clientData,
        demandaAnuncioListId: demandaAnuncioList?.id || null,
        demandaGeraisListId: demandaGeraisList?.id || null,
      };
    },
    enabled: enabled && !!userId && role === "cliente",
    staleTime: 5 * 60 * 1000, // 5 minutes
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
