import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export interface SyncStatus {
    status: 'idle' | 'syncing' | 'completed' | 'error';
    progress: number;
    stalled?: boolean;
    job_id?: string;
    message?: string;
}

export const useSyncStatus = (ownerId: string | null, mlUserId: string | null = null, enabled: boolean = true) => {
    return useQuery<SyncStatus>({
        queryKey: ["syncStatus", ownerId, mlUserId],
        queryFn: async () => {
            if (!ownerId) return { status: 'idle', progress: 0 };
            const url = mlUserId 
                ? `/api/ml/sync-status?owner_id=${ownerId}&ml_user_id=${mlUserId}`
                : `/api/ml/sync-status?owner_id=${ownerId}`;
            const data = await apiRequest(url);
            return data;
        },
        enabled: enabled && !!ownerId,
        refetchInterval: (query) => {
            // Polling only while syncing
            const status = query.state.data?.status;
            return status === 'syncing' ? 5000 : 60000; // 5s if syncing, 60s if idle
        },
        staleTime: 5000,
    });
};
