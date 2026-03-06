import { useQuery } from "@tanstack/react-query";
import { getMLMetrics, MLMetricsData, MLAd, getMLAdsMetrics } from "@/services/metricsService";
import { apiGet } from "@/lib/api";

export const useMetricsCache = (
    dateFrom: string,
    dateTo: string,
    ownerId: string | null,
    enabled: boolean = true
) => {
    return useQuery({
        queryKey: ["mlMetrics", ownerId, dateFrom, dateTo],
        queryFn: async (): Promise<MLMetricsData> => {
            if (!ownerId) throw new Error("Owner ID is required");
            return getMLMetrics(dateFrom, dateTo, ownerId);
        },
        enabled: enabled && !!ownerId && !!dateFrom && !!dateTo,
        staleTime: 15 * 60 * 1000, // 15 minutes
        gcTime: 30 * 60 * 1000,
    });
};

export const useAdsMetricsCache = (
    dateFrom: string,
    dateTo: string,
    ownerId: string | null,
    campaignId: string | null,
    enabled: boolean = true
) => {
    return useQuery({
        queryKey: ["mlAdsMetrics", ownerId, campaignId, dateFrom, dateTo],
        queryFn: async (): Promise<MLAd[]> => {
            if (!ownerId) throw new Error("Owner ID is required");
            return getMLAdsMetrics(dateFrom, dateTo, ownerId, campaignId || undefined);
        },
        enabled: enabled && !!ownerId && !!campaignId && !!dateFrom && !!dateTo,
        staleTime: 15 * 60 * 1000, // 15 minutes
        gcTime: 30 * 60 * 1000,
    });
};

export const usePlanKpisCache = (ownerId: string | null, enabled: boolean = true) => {
    return useQuery({
        queryKey: ["planKpis", ownerId],
        queryFn: async () => {
            if (!ownerId) return null;
            try {
                const kpiData = await apiGet(`/api/plans-action/kpis?owner_id=${ownerId}`);
                return kpiData;
            } catch (error) {
                console.warn("Erro ao buscar KPIs do plano:", error);
                return null;
            }
        },
        enabled: enabled && !!ownerId && ownerId !== "todos",
        staleTime: 15 * 60 * 1000, // 15 minutes
        gcTime: 30 * 60 * 1000,
    });
};
