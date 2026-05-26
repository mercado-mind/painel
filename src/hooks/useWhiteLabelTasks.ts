import { useState } from "react";
import { apiGet, apiPost, apiPatch, apiDelete } from "@/lib/api";
import { useAuth } from "./useAuth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export interface WhiteLabelTask {
  id: string;
  created_at: string;
  title: string;
  description: string;
  status: 'pendente' | 'em_progresso' | 'concluida' | 'cancelada';
  priority: 'baixa' | 'media' | 'alta';
  client_id: string;
  aluno_id: string;
  due_date: string | null;
  custom_fields: any;
}

export function useWhiteLabelTasks() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const isWhiteLabelRole = role === 'cliente_white_label' || role === 'aluno_white_label';

  const { data: tasks, isLoading, refetch } = useQuery({
    queryKey: ['white-label-tasks', user?.id],
    queryFn: async () => {
      const response = await apiGet('/api/white-label-tasks');
      return response as WhiteLabelTask[];
    },
    enabled: !!user && isWhiteLabelRole
  });

  const createTaskMutation = useMutation({
    mutationFn: async (newTask: Partial<WhiteLabelTask>) => {
      const response = await apiPost('/api/white-label-tasks', newTask);
      return response as WhiteLabelTask;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['white-label-tasks'] });
      toast.success("Tarefa criada com sucesso!");
    },
    onError: (error: any) => {
      console.error("Erro ao criar tarefa:", error);
      toast.error(error.message || "Erro ao criar tarefa interna.");
    }
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string, status: WhiteLabelTask['status'] }) => {
      const response = await apiPatch(`/api/white-label-tasks/${id}`, { status });
      return response as WhiteLabelTask;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['white-label-tasks'] });
      toast.success("Status atualizado!");
    }
  });

  return {
    tasks,
    isLoading,
    refetch,
    createTask: createTaskMutation.mutate,
    isCreating: createTaskMutation.isPending,
    updateStatus: updateStatusMutation.mutate,
    isUpdating: updateStatusMutation.isPending,
    updateTask: useMutation({
      mutationFn: async (updatedTask: Partial<WhiteLabelTask>) => {
        const response = await apiPatch(`/api/white-label-tasks/${updatedTask.id}`, updatedTask);
        return response as WhiteLabelTask;
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['white-label-tasks'] });
        toast.success("Tarefa atualizada com sucesso!");
      }
    }).mutate,
    deleteTask: useMutation({
      mutationFn: async (id: string) => {
        await apiDelete(`/api/white-label-tasks/${id}`);
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['white-label-tasks'] });
        toast.success("Tarefa excluída com sucesso!");
      }
    }).mutate
  };
}
