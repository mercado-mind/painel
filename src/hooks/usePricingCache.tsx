import { useQuery, useQueryClient } from "@tanstack/react-query";
import { invokeFunction } from "@/lib/supabaseClient";
import { supabase } from "@/integrations/supabase/client";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  original_price?: number;
  thumbnail?: string;
  status?: string;
  sku?: string;
  permalink?: string;
}

interface PricingData {
  listings: ListingItem[];
  linkedOwnerId: string;
  currentAccount: any;
  itemPricingData: Record<string, any>;
}

const fetchRealPrices = async (items: ListingItem[], ownerId: string) => {
  try {
    const pricePromises = items.map((item) =>
      invokeFunction("ml-get-item-price", {
        body: { owner_id: ownerId, item_id: item.id },
      }).then(({ data }) => {
        const prices = (data as any)?.full_data?.prices as any[] | undefined;

        // Find the lowest amount from all prices
        let lowestPrice = item.price;

        if (Array.isArray(prices) && prices.length > 0) {
          const amounts = prices
            .map(p => p.amount)
            .filter(amount => typeof amount === 'number' && amount > 0);

          if (amounts.length > 0) {
            lowestPrice = Math.min(...amounts);
          }
        }

        return {
          itemId: item.id,
          price: lowestPrice ?? item.price,
          original_price: item.original_price,
        };
      })
    );

    const prices = await Promise.all(pricePromises);
    const priceMap = new Map(
      prices.map((p) => [p.itemId, { price: p.price, original_price: p.original_price }])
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

export const usePricingCache = (userId: string | null, role: string | null, enabled: boolean = true) => {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["pricing", userId, role],
    queryFn: async (): Promise<PricingData | null> => {
      if (!userId || role !== "cliente") return null;

      // Get linked_owner_id for this cliente
      const { data: roleData, error: roleError } = await supabase
        .from('user_roles')
        .select('linked_owner_id')
        .eq('user_id', userId)
        .eq('role', 'cliente')
        .single();

      if (roleError || !roleData?.linked_owner_id) {
        throw new Error("Erro ao carregar dados do cliente");
      }

      const linkedOwnerId = roleData.linked_owner_id;


      // Load listings using PHP/Node Backend
      let baseItems: any[] = [];
      try {
        const { apiRequest } = await import("@/lib/api");
        const listingsData = await apiRequest(`/api/ml/listings?owner_id=${linkedOwnerId}`);
        baseItems = listingsData.results || [];
      } catch (err) {
        console.error("Erro ao carregar anúncios do backend:", err);
        throw new Error("Erro ao carregar anúncios");
      }

      const itemsWithPrices = await fetchRealPrices(baseItems, linkedOwnerId);

      // Load current account using PHP/Node Backend
      let currentAccount = null;
      try {
        const { apiRequest } = await import("@/lib/api");
        const accountsData = await apiRequest('/api/ml/accounts');
        currentAccount = accountsData?.accounts?.find((a: any) => a.owner_id === linkedOwnerId) || null;
      } catch (error) {
        console.error("Error loading account:", error);
      }

      // Load item pricing data
      const { data: pricingData } = await supabase
        .from('item_pricing')
        .select('*')
        .eq('owner_id', linkedOwnerId);

      const pricingMap: Record<string, any> = {};
      pricingData?.forEach((item) => {
        pricingMap[item.item_id] = item;
      });

      return {
        listings: itemsWithPrices,
        linkedOwnerId,
        currentAccount,
        itemPricingData: pricingMap,
      };
    },
    enabled: enabled && !!userId && role === "cliente",
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
    retry: 1,
  });

  const invalidatePricing = () => {
    queryClient.invalidateQueries({ queryKey: ["pricing", userId, role] });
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
