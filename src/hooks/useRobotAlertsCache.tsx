import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export const useRobotAlertsCache = (userId: string | null, role: string | null, enabled: boolean = true) => {
    return useQuery({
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
        staleTime: 5 * 60 * 1000, // 5 minutes cache
        gcTime: 15 * 60 * 1000,
    });
};
