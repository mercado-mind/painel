import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export interface SyncStatus {
    status: 'idle' | 'syncing' | 'completed' | 'error';
    progress: number;
}

export const useSyncStatus = (ownerId: string | null, enabled: boolean = true) => {
    return useQuery<SyncStatus>({
        queryKey: ["syncStatus", ownerId],
        queryFn: async () => {
            if (!ownerId) return { status: 'idle', progress: 0 };
            const data = await apiRequest(`/api/ml/sync-status?owner_id=${ownerId}`);
            return data;
        },
        enabled: enabled && !!ownerId,
        refetchInterval: (query) => {
            // Polling only while syncing
            const status = query.state.data?.status;
            return status === 'syncing' ? 2000 : 60000; // 2s if syncing, 60s if idle
        },
        staleTime: 5000,
    });
};
