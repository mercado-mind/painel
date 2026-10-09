import { useEffect, useRef } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { invokeFunction } from "@/lib/supabaseClient";
import { supabase } from "@/integrations/supabase/client";
import { useSyncStatus } from "@/hooks/useSyncStatus";

interface ListingItem {
  id: string;
  title: string;
  price: number;
  thumbnail: string;
  status: string;
  permalink: string;
  original_price?: number | null;
  sku?: string;
  date_created?: string;
  catalog_listing?: boolean;
}

interface PriceResponseItem {
  item_id: string;
  price: number;
  original_price: number | null;
}

const fetchRealPrices = async (items: ListingItem[], ownerId: string) => {
  try {
    if (items.length === 0) return items;

    const { apiPost } = await import("@/lib/api");

    // Buscar preços de todos os itens em uma única requisição batch
    const itemIds = items.map(item => item.id);
    const response = await apiPost('/api/ml/prices/batch', {
      owner_id: ownerId,
      item_ids: itemIds
    });

    const prices: PriceResponseItem[] = response.prices || [];
    const priceMap = new Map(
      prices.map((p) => [p.item_id, { price: p.price, original_price: p.original_price }])
    );

    return items.map((item) => {
      const priceData = priceMap.get(item.id);
      return {
        ...item,
        price: priceData?.price ?? item.price,
        original_price: priceData?.original_price ?? item.original_price,
      };
    });
  } catch (error) {
    console.error("Error fetching prices:", error);
    return items;
  }
};

export interface ListingsWithPricing {
  items: ListingItem[];
  pricing: Record<string, any>;
  pagination: {
    page: number;
    page_size: number;
    total: number;
    total_pages: number;
  };
  pricingSummary?: {
    average_profit_margin: number | null;
    margin_count: number;
    pricing_count: number;
  };
}

export const useListingsCache = (ownerId: string | null, enabled: boolean = true, page: number = 1, search: string = '') => {
  const queryClient = useQueryClient();
  const { data: syncStatus } = useSyncStatus(ownerId, null, enabled);
  const refreshedSyncJob = useRef<string | null>(null);

  const query = useQuery<ListingsWithPricing>({
    queryKey: ["listings", ownerId, page, search],
    queryFn: async (): Promise<ListingsWithPricing> => {
      if (!ownerId) throw new Error("Owner ID is required");

      const { apiRequest } = await import("@/lib/api");

      const listingsData = await apiRequest(
        `/api/ml/listings?owner_id=${ownerId}&page=${page}&page_size=50&search=${encodeURIComponent(search)}`
      );

      const items = listingsData.items || [];
      const itemIds = items.map((item: ListingItem) => item.id).join(',');
      const pricingData = itemIds
        ? await apiRequest(`/api/ml/pricing?owner_id=${ownerId}&item_ids=${encodeURIComponent(itemIds)}`)
        : { results: [], summary: undefined };

      // Fetch promotional prices from ML
      // Use items directly from database instead of calling real-time API
      const itemsWithPrices = items;

      const pricingMap: Record<string, any> = {};
      const pricingResults = pricingData.results || [];
      pricingResults.forEach((item: any) => {
        pricingMap[item.item_id] = {
          ...item,
          final_price: item.final_price !== null ? Number(item.final_price) : null,
          cost_price: item.cost_price !== null ? Number(item.cost_price) : null,
          profit: item.profit !== null ? Number(item.profit) : null,
          profit_margin: item.profit_margin !== null ? Number(item.profit_margin) : null,
          ml_fee: item.ml_fee !== null ? Number(item.ml_fee) : null,
          tax_amount: item.tax_amount !== null ? Number(item.tax_amount) : null,
          shipping_cost: item.shipping_cost !== null ? Number(item.shipping_cost) : null,
          extra_cost: item.extra_cost !== null ? Number(item.extra_cost) : null,
        };
      });

      if (!listingsData.pagination) {
        throw new Error("A API de anúncios está desatualizada e não retornou os dados de paginação.");
      }

      return {
        items: itemsWithPrices,
        pricing: pricingMap,
        pagination: listingsData.pagination,
        pricingSummary: pricingData.summary
      };
    },
    enabled: enabled && !!ownerId,
    staleTime: 10 * 60 * 1000,    // 10 minutos — não revalida a cada troca de aba
    gcTime: 30 * 60 * 1000,
    placeholderData: keepPreviousData, // Mantém dados antigos visíveis enquanto revalida
    retry: 1,
  });

  useEffect(() => {
    if (!ownerId || syncStatus?.status !== 'completed') return;

    const completionKey = syncStatus.job_id || `${ownerId}:completed`;
    if (refreshedSyncJob.current === completionKey) return;
    refreshedSyncJob.current = completionKey;

    void queryClient.invalidateQueries({ queryKey: ["listings", ownerId] });
  }, [ownerId, queryClient, syncStatus?.job_id, syncStatus?.status]);

  const invalidateListings = () => {
    queryClient.invalidateQueries({ queryKey: ["listings", ownerId] });
  };

  const refetchListings = async (forceSync: boolean = false) => {
    if (forceSync && ownerId) {
      const { apiRequest } = await import("@/lib/api");
      // Chama o endpoint com flag de sincronização forçada
      await apiRequest(`/api/ml/listings?owner_id=${ownerId}&page=${page}&page_size=50&sync=true`);
      await queryClient.invalidateQueries({ queryKey: ["syncStatus", ownerId] });
    }
    return query.refetch();
  };

  return {
    ...query,
    invalidateListings,
    refetchListings,
  };
};
