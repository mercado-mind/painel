import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { useAccountSelection } from "@/hooks/useAccountSelection";

/** Resumo da rodada mais recente (só contagens): card "Tarefas diárias" da Visão Geral. */
export interface RobotDailyTasks { runDay: string | null; robotActive: boolean; open: number; groups: { key: string; label: string; count: number }[] }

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

/** Resumo das tarefas diárias do robô. `data === null` quando a conta não é de Publicidade. */
export function useRobotDailyTasks() {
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
  return { ...query, enabled };
}
