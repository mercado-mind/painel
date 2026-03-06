import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export interface PendingVariable {
    key: string;
    title: string;
    status: string;
    rules: {
        key: string;
        status: string;
        label: string;
        link: string;
        description: string;
    }[];
}

export interface PendingBucket {
    key: string;
    title: string;
    variables: PendingVariable[];
}

export interface PendingAction {
    itemId: string;
    title: string;
    thumbnail: string;
    pendingBuckets: PendingBucket[];
    score: number;
}

export const useQualityCache = (userId: string | null, role: string | null, listings: any[], linkedOwnerId: string | null, enabled: boolean = true) => {
    return useQuery({
        queryKey: ["quality", userId, linkedOwnerId, listings?.length],
        queryFn: async (): Promise<PendingAction[]> => {
            if (!listings || !linkedOwnerId) return [];

            const pending: PendingAction[] = [];
            const activeListings = listings.filter(l => l.status === "active").slice(0, 20);

            await Promise.allSettled(
                activeListings.map(async (item) => {
                    try {
                        const data = await apiGet(`/api/ml/listings/performance/${item.id}?owner_id=${linkedOwnerId}`);

                        if (data?.buckets) {
                            const pendingBuckets: PendingBucket[] = data.buckets
                                .filter((b: any) => b.status === "PENDING")
                                .map((b: any) => ({
                                    key: b.key,
                                    title: b.title || b.key,
                                    variables: (b.variables || [])
                                        .filter((v: any) => v.status === "PENDING")
                                        .map((v: any) => ({
                                            key: v.key,
                                            title: v.title || v.key,
                                            status: v.status,
                                            rules: (v.rules || [])
                                                .filter((r: any) => r.status === "PENDING")
                                                .map((r: any) => ({
                                                    key: r.key,
                                                    status: r.status,
                                                    label: r.wordings?.label || "Corrigir",
                                                    link: r.wordings?.link || "",
                                                    description: r.wordings?.title || "",
                                                })),
                                        })),
                                }));

                            if (pendingBuckets.length > 0) {
                                pending.push({
                                    itemId: item.id,
                                    title: item.title,
                                    thumbnail: item.thumbnail || "",
                                    pendingBuckets,
                                    score: data.score || 0,
                                });
                            }
                        }
                    } catch {
                        // ignore
                    }
                })
            );

            return pending.sort((a, b) => a.score - b.score);
        },
        enabled: enabled && !!userId && !!linkedOwnerId && !!listings && listings.length > 0,
        staleTime: 15 * 60 * 1000, // 15 minutes cache
        gcTime: 30 * 60 * 1000,
    });
};
