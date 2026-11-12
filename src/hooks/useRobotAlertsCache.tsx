import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch } from "@/lib/api";
import { useCallback } from "react";
import { useRobotOwner, type RobotDailyTasks } from "@/hooks/useRobotDailyTasks";

/**
 * Alertas do robô (aba Alertas, só Publicidade). Desde 11/11/2026 vêm da tabela que o robô preenche toda
 * madrugada (achados da última rodada da conta), no mesmo formato que a tela já usava.
 * "Concluir" marca a tarefa do dia como feita.
 */
export const useRobotAlertsCache = (userId: string | null, role: string | null, enabled: boolean = true) => {
    const queryClient = useQueryClient();
    const owner = useRobotOwner();
    const queryKey = ["robotAlerts", userId, role, owner.key];

    const query = useQuery({
        queryKey,
        queryFn: async (): Promise<any[]> => {
            if (!userId) return [];
            try {
                const data: RobotDailyTasks | null = await apiGet('/api/ml/robot/daily-tasks', owner.ownerParam);
                if (!data?.runDay) return [];
                return data.groups.flatMap((g) => g.tasks.filter((t) => !t.doneAt).map((t) => ({
                    id: `${data.runDay}|${g.key}|${t.itemId}`,
                    mlb_id: t.itemId,
                    title: g.label,
                    message: t.detail || `Identificado pelo robô: ${g.label}`,
                    thumbnail: t.thumbnail,
                    created_at: `${data.runDay}T06:00:00Z`,
                })));
            } catch (err) {
                console.error("Erro ao buscar alertas do robô:", err);
                return [];
            }
        },
        enabled: enabled && !!userId && owner.enabled,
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
