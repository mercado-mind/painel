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

            try {
                // 1. Buscar todo o cache de saúde de uma só vez (MUITO MAIS RÁPIDO)
                const cacheData = await apiGet(`/api/ml/listings/health/cache?owner_id=${ownerId}`);
                
                if (Array.isArray(cacheData)) {
                    cacheData.forEach((data: any) => {
                        if (data.item_id && data.health_score !== undefined) {
                            scores[data.item_id] = data.health_score;
                            states[data.item_id] = 'ok';
                        }
                    });
                }

                // 2. Para itens que não estão no cache, marcar como catalog ou inactive se apropriado
                listings.forEach(item => {
                    if (!scores[item.id]) {
                        if (item.catalog_listing) {
                            states[item.id] = 'catalog';
                        } else if (item.status !== 'active') {
                            states[item.id] = 'inactive';
                        } else {
                            states[item.id] = 'error';
                        }
                    }
                });

                return { scores, states };
            } catch (error) {
                console.error("Erro ao carregar cache de scores:", error);
                return { scores: {}, states: {} };
            }
        },
        enabled: enabled && !!ownerId && !!listings && listings.length > 0,
        staleTime: 20 * 60 * 1000, // 20 minutes
        gcTime: 40 * 60 * 1000,
    });
};
