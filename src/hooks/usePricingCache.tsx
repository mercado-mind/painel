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
}

interface PricingData {
  listings: ListingItem[];
  linkedOwnerId: string;
  currentAccount: any;
  itemPricingData: Record<string, any>;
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

export const usePricingCache = (userId: string | null, role: any, enabled: boolean = true, ownerId?: string | null) => {
  const queryClient = useQueryClient(); // Keep queryClient for invalidate/refetch

  const query = useQuery<PricingData | null>({
    queryKey: ["pricing", userId, role, ownerId],
    queryFn: async (): Promise<PricingData | null> => {
      if (!userId) return null;

      let linkedOwnerId: string | null = ownerId || null;

      if (!linkedOwnerId && (role === "cliente" || role === "cliente_asaas")) {
        const { data: roleData, error: roleError } = await supabase
          .from('user_roles')
          .select('linked_owner_id')
          .eq('user_id', userId)
          .in('role', ['cliente', 'cliente_asaas'] as any)
          .single();

        if (roleError || !roleData?.linked_owner_id) {
          console.error("Error fetching linked owner ID:", roleError);
          return null;
        }
        linkedOwnerId = roleData.linked_owner_id;
      }

      if (!linkedOwnerId) return null;


      // Load listings using PHP/Node Backend
      let baseItems: any[] = [];
      try {
        const listingsData = await apiRequest(`/api/ml/listings?owner_id=${linkedOwnerId}`);
        baseItems = listingsData.items || [];
      } catch (err) {
        console.error("Erro ao carregar anúncios do backend:", err);
        throw new Error("Erro ao carregar anúncios");
      }

      const itemsWithPrices = await fetchRealPrices(baseItems, linkedOwnerId);

      // Load current account using PHP/Node Backend
      let currentAccount = null;
      try {
        const accountsData = await apiRequest('/api/ml/accounts');
        currentAccount = accountsData?.accounts?.find((a: any) => a.owner_id === linkedOwnerId) || null;
      } catch (error) {
        console.error("Error loading account:", error);
      }

      // Load item pricing data
      // Load item pricing data
      const pricingResponse = await apiGet(`/api/ml/pricing?owner_id=${linkedOwnerId}`);
      const pricingData = pricingResponse.results;

      const pricingMap: Record<string, any> = {};
      pricingData?.forEach((item) => {
        pricingMap[item.item_id] = item;
      });

      const result = {
        listings: itemsWithPrices,
        linkedOwnerId,
        currentAccount,
        itemPricingData: pricingMap,
      };

      // Store in localStorage for faster subsequent loads
      localStorage.setItem(`pricing_cache_${userId}`, JSON.stringify(result));

      return result;
    },
    placeholderData: (previousData) => {
      if (previousData) return previousData;
      const cached = localStorage.getItem(`pricing_cache_${userId}`);
      return cached ? JSON.parse(cached) : undefined;
    },
    enabled: enabled && !!userId && (!!ownerId || role === "cliente" || role === "cliente_asaas"),
    staleTime: 30 * 60 * 1000, // 30 minutes - Prevent constant reloading when changing pages
    gcTime: 60 * 60 * 1000, // 60 minutes
    retry: 1,
  });

  const invalidatePricing = () => {
    queryClient.invalidateQueries({ queryKey: ["pricing", userId, role, ownerId] });
  };

  const refetchPricing = () => {
    return query.refetch();
  };

  return {
    ...query,
    invalidatePricing,
    refetchPricing,
  };
};
