import { useQuery, useQueryClient } from "@tanstack/react-query";
import { invokeFunction } from "@/lib/supabaseClient";
import { supabase } from "@/integrations/supabase/client";
import { apiGet, apiPost, apiRequest } from "@/lib/api";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  original_price?: number;
  thumbnail?: string;
  status?: string;
  sku?: string;
  permalink?: string;
  available_quantity?: number;
  shipping_mode?: string;
  logistic_type?: string;
}

interface PricingData {
  listings: ListingItem[];
  linkedOwnerId: string;
  currentAccount: any;
  itemPricingData: Record<string, any>;
  pagination: {
    page: number;
    page_size: number;
    total: number;
    total_pages: number;
  };
}

interface PriceResponseItem {
  item_id: string;
  price: number;
  original_price: number | null;
}

const fetchRealPrices = async (items: ListingItem[], ownerId: string) => {
  try {
    if (items.length === 0) return items;

    // Buscar preços de todos os itens em uma única requisição batch (MUITO MAIS RÁPIDO!)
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
    console.error("Error fetching real prices:", error);
    return items;
  }
};

export const usePricingCache = (userId: string | null, roleData: any, enabled: boolean = true, ownerId?: string | null, page: number = 1, search: string = '') => {
  const queryClient = useQueryClient(); // Keep queryClient for invalidate/refetch
  const role = roleData?.role || null;

  const query = useQuery<PricingData | null>({
    queryKey: ["pricing", userId, role, ownerId, page, search],
    queryFn: async (): Promise<PricingData | null> => {
      if (!userId) return null;

      let linkedOwnerId: string | null = ownerId || (role === 'cliente_white_label' ? userId : (roleData?.linked_owner_id as string)) || null;

      if (!linkedOwnerId) return null;


      // Load listings using PHP/Node Backend
      let baseItems: any[] = [];
      let listingsPagination: PricingData['pagination'];
      try {
        const listingsData = await apiRequest(
          `/api/ml/listings?owner_id=${linkedOwnerId}&page=${page}&page_size=50&search=${encodeURIComponent(search)}`
        );
        if (!listingsData.pagination) {
          throw new Error("A API de anúncios não retornou os dados de paginação.");
        }
        baseItems = listingsData.items || [];
        listingsPagination = listingsData.pagination;
      } catch (err) {
        console.error("Erro ao carregar anúncios do backend:", err);
        throw new Error("Erro ao carregar anúncios");
      }

      // Use baseItems directly from database instead of calling real-time API
      const itemsWithPrices = baseItems;

      // Load current account using PHP/Node Backend
      let currentAccount = null;
      try {
        const accountsData = await apiRequest('/api/ml/accounts');
        currentAccount = accountsData?.accounts?.find((a: any) => a.owner_id === linkedOwnerId && a.ml_user_id && a.ml_user_id !== 'null') || null;
      } catch (error) {
        console.error("Error loading account:", error);
      }

      // Load item pricing data
      // Load item pricing data
      const itemIds = baseItems.map((item: ListingItem) => item.id).join(',');
      const pricingResponse = itemIds
        ? await apiGet(`/api/ml/pricing?owner_id=${linkedOwnerId}&item_ids=${encodeURIComponent(itemIds)}`)
        : { results: [] };
      const pricingData = pricingResponse.results;

      const pricingMap: Record<string, any> = {};
      pricingData?.forEach((item: any) => {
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

      const result = {
        listings: itemsWithPrices,
        linkedOwnerId,
        currentAccount,
        itemPricingData: pricingMap,
        pagination: listingsPagination,
      };

      // Store in localStorage for faster subsequent loads
      localStorage.setItem(`pricing_cache_${userId}_${linkedOwnerId}_${page}_${search}`, JSON.stringify(result));

      return result;
    },
    initialData: () => {
      if (typeof window === 'undefined') return undefined;
      // Note: we can't easily get linkedOwnerId here as it's computed in the queryFn
      // So we'll try to find any cache for this user as a fallback, 
      // but ideally we should match the current ownerId.
      const currentLinkedOwnerId = ownerId || (role === 'cliente_white_label' ? userId : (roleData?.linked_owner_id as string));
      if (currentLinkedOwnerId) {
        const cached = localStorage.getItem(`pricing_cache_${userId}_${currentLinkedOwnerId}_${page}_${search}`);
        if (cached) {
          try {
            return JSON.parse(cached);
          } catch (e) {
            return undefined;
          }
        }
      }
      return undefined;
    },
    enabled: enabled && !!userId && (!!ownerId || role === "cliente" || role === "cliente_saas" || role === "cliente_white_label"),
    staleTime: 15 * 60 * 1000, // 15 minutes fresh
    gcTime: 60 * 60 * 1000, // 60 minutes
    retry: 1,
  });

  const invalidatePricing = () => {
    queryClient.invalidateQueries({ queryKey: ["pricing", userId, role, ownerId] });
  };

  const refetchPricing = () => {
    return query.refetch();
  };

  const performSync = async () => {
    let linkedOwnerId: string | null = ownerId || (role === 'cliente_white_label' ? userId : (roleData?.linked_owner_id as string)) || null;
    if (!linkedOwnerId) return;
    
    await apiRequest(`/api/ml/listings?owner_id=${linkedOwnerId}&page=${page}&page_size=50&sync=true`);
    await queryClient.invalidateQueries({ queryKey: ["syncStatus", linkedOwnerId] });
    return refetchPricing();
  };

  return {
    ...query,
    invalidatePricing,
    refetchPricing,
    performSync
  };
};
