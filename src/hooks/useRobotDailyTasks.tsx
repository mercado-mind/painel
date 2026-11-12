import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { apiGet, apiPatch } from "@/lib/api";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { useAccountSelection } from "@/hooks/useAccountSelection";

export interface RobotDailyTask { itemId: string; title: string | null; thumbnail: string | null; permalink: string | null; detail: string | null; doneAt: string | null; doneBy: string | null }
export interface RobotDailyGroup { key: string; label: string; description: string | null; open: number; tasks: RobotDailyTask[] }
export interface RobotDailyTasks { runDay: string | null; robotActive: boolean; total: number; open: number; groups: RobotDailyGroup[] }

export const isPublicidadePlan = (plano?: string | null) => String(plano || "").trim().toLowerCase() === "publicidade";

/** Conta que a tela mostra: a do cliente logado, ou a escolhida pela equipe no seletor. */
export function useRobotOwner() {
  const { role, roleData } = useAuth();
  const { selectedOwnerId } = useAccountSelection();
  const staff = role === "admin" || role === "funcionario";
  const ownerParam = staff && selectedOwnerId ? { ownerId: selectedOwnerId } : undefined;
  // Cliente: só Publicidade. Equipe: o servidor responde 403 se a conta escolhida não for de Publicidade.
  const enabled = staff ? !!selectedOwnerId : isCliente(role) && isPublicidadePlan(roleData?.plano);
  return { ownerParam, enabled, key: staff ? selectedOwnerId : "me" };
}

/** Tarefas diárias do robô (última rodada da conta). `data === null` quando a conta não é de Publicidade. */
export function useRobotDailyTasks() {
  const queryClient = useQueryClient();
  const { ownerParam, enabled, key } = useRobotOwner();
  const queryKey = ["robotDailyTasks", key];
  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<RobotDailyTasks | null> => {
      try { return await apiGet("/api/ml/robot/daily-tasks", ownerParam); }
      catch (err) { if ((err as { status?: number })?.status === 403) return null; throw err; }
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });
  const setDone = useCallback(async (runDay: string, checkKey: string, itemId: string, done: boolean) => {
    await apiPatch(`/api/ml/robot/daily-tasks${ownerParam ? `?ownerId=${encodeURIComponent(ownerParam.ownerId)}` : ""}`, { runDay, key: checkKey, itemId, done });
    await queryClient.invalidateQueries({ queryKey });
  }, [ownerParam, queryClient, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...query, enabled, setDone };
}
