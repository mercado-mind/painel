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

            try {
                // 1. Buscar todo o cache de saúde de uma só vez (MUITO MAIS RÁPIDO)
                const cacheData = await apiGet(`/api/ml/listings/health/cache?owner_id=${linkedOwnerId}`);
                if (!Array.isArray(cacheData)) return [];

                // 2. Mapear anúncios existentes para acesso rápido
                const listingMap = new Map(listings.map(l => [l.id, l]));

                // 3. Processar cada item do cache para identificar ações pendentes
                const pending: PendingAction[] = cacheData
                    .map((data: any) => {
                        const item = listingMap.get(data.item_id);
                        if (!item || item.status !== 'active') return null;

                        let pendingBuckets: PendingBucket[] = [];
                        
                        // Se health_pending_titles existe, usamos ele como bucket simplificado
                        if (Array.isArray(data.health_pending_titles) && data.health_pending_titles.length > 0) {
                            pendingBuckets = [{
                                key: 'MELHORIAS',
                                title: 'Melhorias Pendentes',
                                variables: data.health_pending_titles.map((titleStr: string) => {
                                    let resolvedTitle = titleStr;
                                    let resolvedLink = null;
                                    
                                    try {
                                        const parsed = JSON.parse(titleStr);
                                        if (parsed && typeof parsed === 'object') {
                                            resolvedTitle = parsed.title || titleStr;
                                            resolvedLink = parsed.link || null;
                                        }
                                    } catch (e) {
                                        // Pode ser string simples de versões anteriores, apenas ignora o erro
                                    }

                                    return {
                                        key: resolvedTitle,
                                        title: resolvedTitle,
                                        status: 'PENDING',
                                        rules: resolvedLink ? [{
                                            key: 'rule_link',
                                            status: 'PENDING',
                                            label: 'Corrigir no Mercado Livre',
                                            link: resolvedLink,
                                            description: resolvedTitle
                                        }] : []
                                    };
                                })
                            }];
                        }

                        if (pendingBuckets.length === 0) return null;

                        return {
                            itemId: data.item_id,
                            title: item.title,
                            thumbnail: item.thumbnail || "",
                            pendingBuckets,
                            score: data.health_score || 0,
                        };
                    })
                    .filter((pa): pa is PendingAction => pa !== null);

                return pending.sort((a, b) => a.score - b.score);
            } catch (error) {
                console.error("Erro ao processar cache de qualidade:", error);
                return [];
            }
        },
        enabled: enabled && !!userId && !!linkedOwnerId && !!listings && listings.length > 0,
        staleTime: 15 * 60 * 1000, // 15 minutes cache
        gcTime: 30 * 60 * 1000,
    });
};
