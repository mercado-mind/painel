import { apiGet, apiPost, apiDelete } from "@/lib/api";
import { useAuth } from "./useAuth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export interface WhiteLabelFormField {
  name: string;
  type: 'text' | 'enum' | 'attachment';
  options?: string[]; // Para Enums como "Sim, Não"
  required?: boolean;
}

export interface WhiteLabelForm {
  id: string;
  created_at: string;
  aluno_id: string;
  title: string;
  description: string;
  fields: WhiteLabelFormField[];
}

export function useWhiteLabelForms() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: forms, isLoading } = useQuery({
    queryKey: ['white-label-forms', user?.id],
    queryFn: async () => {
      const response = await apiGet('/api/white-label-forms');
      return response as WhiteLabelForm[];
    },
    enabled: !!user
  });

  const createFormMutation = useMutation({
    mutationFn: async (newForm: Partial<WhiteLabelForm>) => {
      const response = await apiPost('/api/white-label-forms', newForm);
      return response as WhiteLabelForm;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['white-label-forms'] });
      toast.success("Formulário criado com sucesso!");
    },
    onError: (error: any) => {
      toast.error(error.message || "Erro ao criar formulário.");
    }
  });

  const deleteFormMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiDelete(`/api/white-label-forms/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['white-label-forms'] });
      toast.success("Formulário removido!");
    }
  });

  return {
    forms,
    isLoading,
    createForm: createFormMutation.mutate,
    isCreating: createFormMutation.isPending,
    deleteForm: deleteFormMutation.mutate,
    isDeleting: deleteFormMutation.isPending
  };
}
