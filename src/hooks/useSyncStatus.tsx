import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export interface SyncStatus {
    id?: string;
    status: 'idle' | 'queued' | 'running' | 'syncing' | 'completed' | 'partial' | 'failed' | 'error';
    progress: number;
    stage?: string;
    total_items?: number;
    processed_items?: number;
    failed_items?: number;
    stages?: SyncStage[];
    errors?: Array<{ stage: string; message: string; at?: string }>;
}

export interface SyncStage {
    key: string;
    label: string;
    status: 'pending' | 'running' | 'completed' | 'partial' | 'failed';
    detail?: string;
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
            return ['queued', 'running', 'syncing'].includes(status || '') ? 2000 : 60000;
        },
        staleTime: 5000,
    });
};
