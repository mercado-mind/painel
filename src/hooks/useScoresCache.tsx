import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

type ScoreState = 'ok' | 'loading' | 'catalog' | 'inactive' | 'error';

interface ScoreResult {
    score: number;
    state: ScoreState;
}

export type ScoresMap = Record<string, number>;
export type StatesMap = Record<string, ScoreState>;

export const useScoresCache = (ownerId: string | null, listings: any[], enabled: boolean = true) => {
    return useQuery({
        // Key includes listings length to trigger re-fetch if listings change
        queryKey: ["allItemScores", ownerId, listings?.length],
        queryFn: async () => {
            if (!ownerId || !listings || listings.length === 0) {
                return { scores: {}, states: {} };
            }

            const scores: ScoresMap = {};
            const states: StatesMap = {};

            // We only process active items (inactive don't have scores typically)
            // Limit to top 100 for performance if list is huge
            const targetItems = listings.filter(l => l.status === 'active').slice(0, 100);

            // Fetch in batches to avoid overwhelming the API
            const batchSize = 10;
            for (let i = 0; i < targetItems.length; i += batchSize) {
                const batch = targetItems.slice(i, i + batchSize);

                await Promise.allSettled(
                    batch.map(async (item) => {
                        try {
                            const data = await apiGet(`/api/ml/listings/performance/${item.id}?owner_id=${ownerId}`);
                            if (data && data.score !== undefined) {
                                scores[item.id] = data.score;
                                states[item.id] = 'ok';
                            } else {
                                states[item.id] = 'error';
                            }
                        } catch (e: any) {
                            const isCatalog = e.status === 400 ||
                                e.message?.includes("Product items are not supported") ||
                                item.catalog_listing;
                            if (isCatalog) {
                                states[item.id] = 'catalog';
                            } else if (item.status !== 'active') {
                                states[item.id] = 'inactive';
                            } else {
                                states[item.id] = 'error';
                            }
                        }
                    })
                );
            }

            return { scores, states };
        },
        enabled: enabled && !!ownerId && !!listings && listings.length > 0,
        staleTime: 20 * 60 * 1000, // 20 minutes
        gcTime: 40 * 60 * 1000,
    });
};
