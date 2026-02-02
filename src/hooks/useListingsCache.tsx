import { useQuery, useQueryClient } from "@tanstack/react-query";
import { invokeFunction } from "@/lib/supabaseClient";
import { supabase } from "@/integrations/supabase/client";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  original_price?: number | null;
  thumbnail?: string;
  status?: string;
  sku?: string;
  date_created?: string;
  catalog_listing?: boolean;
  permalink?: string;
}

const fetchRealPrices = async (items: ListingItem[], ownerId: string) => {
  try {
    const pricePromises = items.map((item) =>
      supabase.functions
        .invoke("ml-get-item-price", {
          body: { owner_id: ownerId, item_id: item.id },
        })
        .then((response) => ({
          itemId: item.id,
          price: response.data?.price,
          original_price: response.data?.original_price,
        }))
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
    console.error("Error fetching prices:", error);
    return items;
  }
};

export const useListingsCache = (ownerId: string | null, enabled: boolean = true) => {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["listings", ownerId],
    queryFn: async () => {
      if (!ownerId) throw new Error("Owner ID is required");

      // Use Backend API
      const { apiRequest } = await import("@/lib/api");
      const data = await apiRequest(`/api/ml/listings?owner_id=${ownerId}`);

      // Adaptation: Backend returns { results: [...] }, Frontend expects { items: [...] }
      const items = data.results || [];
      return items;
    },
    enabled: enabled && !!ownerId,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes (previously cacheTime)
    retry: 1,
  });

  const invalidateListings = () => {
    queryClient.invalidateQueries({ queryKey: ["listings", ownerId] });
  };

  const refetchListings = () => {
    return query.refetch();
  };

  return {
    ...query,
    invalidateListings,
    refetchListings,
  };
};
