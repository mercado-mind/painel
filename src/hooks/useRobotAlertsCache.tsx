import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch } from "@/lib/api";
import { useCallback } from "react";
import { useRobotOwner } from "@/hooks/useRobotDailyTasks";

export interface RobotAlert { id: string; key: string; mlb_id: string; title: string; listing_title: string | null; message: string; thumbnail: string | null; created_at: string }
export interface RobotAlertsPage {
    runDay: string | null; robotActive: boolean; page: number; pages: number; pageSize: number; total: number;
    items: RobotAlert[]; filters: { key: string; label: string; count: number }[];
}
export interface RobotAlertsQuery { page: number; q: string; keys: string[] }

/**
 * Alertas do robô (aba Alertas, só Publicidade): tarefas em aberto da rodada mais recente da conta, de 50 em 50.
 * Busca por MLB e filtro por consulta são feitos no servidor; "Concluir" marca a tarefa do dia como feita.
 */
export const useRobotAlertsCache = (userId: string | null, role: string | null, enabled: boolean = true, params: RobotAlertsQuery = { page: 1, q: "", keys: [] }) => {
    const queryClient = useQueryClient();
    const owner = useRobotOwner();
    const queryKey = ["robotAlerts", userId, role, owner.key, params.page, params.q, params.keys.join(",")];

    const query = useQuery({
        queryKey,
        queryFn: async (): Promise<RobotAlertsPage | null> => {
            const qs: Record<string, string> = { ...(owner.ownerParam || {}), page: String(params.page) };
            if (params.q) qs.q = params.q;
            if (params.keys.length) qs.keys = params.keys.join(",");
            return apiGet('/api/ml/robot/alerts-page', qs);
        },
        enabled: enabled && !!userId && owner.enabled,
        placeholderData: keepPreviousData,
        staleTime: 15 * 60 * 1000, // 15 minutes cache
        gcTime: 15 * 60 * 1000,
    });

    const markAlertAsRead = useCallback(async (alertId: string) => {
        const [runDay, key, ...rest] = alertId.split("|");
        const qs = owner.ownerParam ? `?ownerId=${encodeURIComponent(owner.ownerParam.ownerId)}` : "";
        await apiPatch(`/api/ml/robot/daily-tasks${qs}`, { runDay, key, itemId: rest.join("|"), done: true });
        queryClient.invalidateQueries({ queryKey: ["robotAlerts"] });
        queryClient.invalidateQueries({ queryKey: ["robotDailyTasks"] });
    }, [owner.ownerParam, queryClient]);

    return {
        ...query,
        markAlertAsRead,
    };
};
