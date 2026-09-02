import { useQuery } from "@tanstack/react-query";
import { getMLMetrics, getMLAdsMetrics, getMLCampaigns } from "@/services/metricsService";
import { apiGet } from "@/lib/api";

const formatSaoPauloDate = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(date);

// 1. Hook for "Today's Metrics" (Overview Cards)
export const useMetricsCache = (linkedOwnerId: string | null, enabled: boolean = true) => {
    return useQuery({
        queryKey: ["metrics-today", linkedOwnerId],
        queryFn: async () => {
            if (!linkedOwnerId) return { cost: 0, revenue: 0 };
            
            try {
                const yesterday = new Date();
                yesterday.setDate(yesterday.getDate() - 1);
                const consolidatedDate = formatSaoPauloDate(yesterday);
                const data = await getMLMetrics(consolidatedDate, consolidatedDate, linkedOwnerId);
                return {
                    cost: data?.summary?.cost ?? 0,
                    revenue: data?.summary?.total_amount ?? 0
                };
            } catch (error) {
                console.error("Error fetching metrics-today:", error);
                return { cost: 0, revenue: 0 };
            }
        },
        enabled: enabled && !!linkedOwnerId,
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        refetchInterval: 5 * 60 * 1000,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        retry: 1,
    });
};

// 2. Hook for Range Metrics (Charts & Campaigns) - Used in MetricsTab
export const useRangeMetricsCache = (dateFrom: string, dateTo: string, ownerId: string | null, enabled: boolean = true) => {
    return useQuery({
        queryKey: ["metrics-range", dateFrom, dateTo, ownerId],
        queryFn: async () => {
            if (!ownerId) return null;
            return getMLMetrics(dateFrom, dateTo, ownerId);
        },
        enabled: enabled && !!ownerId && !!dateFrom && !!dateTo,
        staleTime: 60 * 60 * 1000,
        gcTime: 2 * 60 * 60 * 1000,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        retry: 1,
    });
};

export const useCampaignsCache = (dateFrom: string, dateTo: string, ownerId: string | null, enabled = false) => {
    return useQuery({
        queryKey: ["metrics-campaigns", dateFrom, dateTo, ownerId],
        queryFn: () => ownerId ? getMLCampaigns(dateFrom, dateTo, ownerId) : [],
        enabled: enabled && !!ownerId && !!dateFrom && !!dateTo,
        staleTime: 60 * 60 * 1000,
        gcTime: 2 * 60 * 60 * 1000,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        retry: 1,
    });
};

// 3. Hook for Ads Metrics (Table) - Used in MetricsTab
export const useAdsMetricsCache = (dateFrom: string, dateTo: string, ownerId: string | null, campaignId: string | null, enabled: boolean = true) => {
    return useQuery({
        queryKey: ["metrics-ads", dateFrom, dateTo, ownerId, campaignId],
        queryFn: async () => {
            if (!ownerId) return [];
            return getMLAdsMetrics(dateFrom, dateTo, ownerId, campaignId || undefined);
        },
        enabled: enabled && !!ownerId && !!dateFrom && !!dateTo,
        staleTime: 60 * 60 * 1000,
        gcTime: 2 * 60 * 60 * 1000,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
    });
};

// 4. Hook for Plan KPIs
export const usePlanKpisCache = (ownerId: string | null, enabled: boolean = true) => {
    return useQuery({
        queryKey: ["plan-kpis", ownerId],
        queryFn: async () => {
            if (!ownerId) return null;
            const res = await apiGet(`/api/plans-action/kpis?owner_id=${ownerId}`);
            return res;
        },
        enabled: enabled && !!ownerId,
        staleTime: 60 * 1000,
        gcTime: 30 * 60 * 1000,
        refetchInterval: 5 * 60 * 1000,
        refetchOnMount: "always",
        refetchOnWindowFocus: true,
    });
};
