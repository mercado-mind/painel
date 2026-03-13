import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch } from "@/lib/api";
import { useCallback } from "react";

export const useRobotAlertsCache = (userId: string | null, role: string | null, enabled: boolean = true) => {
    const queryClient = useQueryClient();

    const query = useQuery({
        queryKey: ["robotAlerts", userId, role],
        queryFn: async (): Promise<any[]> => {
            if (!userId) return [];
            try {
                const data = await apiGet('/api/ml/robot/alerts');
                return data || [];
            } catch (err) {
                console.error("Erro ao buscar alertas do robô:", err);
                return [];
            }
        },
        enabled: enabled && !!userId,
        staleTime: 15 * 60 * 1000, // 15 minutes cache
        gcTime: 15 * 60 * 1000,
    });

    const markAlertAsRead = useCallback(async (alertId: string) => {
        await apiPatch(`/api/ml/robot/alerts/${alertId}`);
        // Invalidar o cache para atualizar a lista
        queryClient.invalidateQueries({ queryKey: ["robotAlerts", userId, role] });
    }, [userId, role, queryClient]);

    return {
        ...query,
        markAlertAsRead,
    };
};
