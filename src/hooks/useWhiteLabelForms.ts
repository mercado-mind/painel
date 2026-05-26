import { apiGet, apiPost, apiDelete, apiPatch } from "@/lib/api";
import { useAuth } from "./useAuth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export interface WhiteLabelFormField {
  name: string;
  type: 'text' | 'enum' | 'attachment' | 'checkbox';
  options?: string[]; // Para Enums e Checkbox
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
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const isWhiteLabelRole = role === 'cliente_white_label' || role === 'aluno_white_label';

  const { data: forms, isLoading } = useQuery({
    queryKey: ['white-label-forms', user?.id],
    queryFn: async () => {
      const response = await apiGet('/api/white-label-forms');
      return response as WhiteLabelForm[];
    },
    enabled: !!user && isWhiteLabelRole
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

  const updateFormMutation = useMutation({
    mutationFn: async ({ id, ...updates }: Partial<WhiteLabelForm> & { id: string }) => {
      const response = await apiPatch(`/api/white-label-forms/${id}`, updates);
      return response as WhiteLabelForm;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['white-label-forms'] });
      toast.success("Formulário atualizado!");
    },
    onError: (error: any) => {
      toast.error(error.message || "Erro ao atualizar formulário.");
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
    updateForm: updateFormMutation.mutate,
    isUpdating: updateFormMutation.isPending,
    deleteForm: deleteFormMutation.mutate,
    isDeleting: deleteFormMutation.isPending
  };
}
