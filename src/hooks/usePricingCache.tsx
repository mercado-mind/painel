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
      
      // Load listings
      const { data: listingsData, error: listingsError } = await invokeFunction("ml-get-listings", {
        body: { owner_id: linkedOwnerId }
      });

      if (listingsError) {
        throw new Error("Erro ao carregar anúncios");
      }

      const baseItems = listingsData.items || [];
      
      // Fetch real prices for all items
      const itemsWithPrices = await Promise.all(
        baseItems.map(async (item: any) => {
          try {
            const { data: priceData } = await invokeFunction('ml-get-item-price', {
              body: { item_id: item.id, owner_id: linkedOwnerId }
            });
            if (priceData?.promotional_price) {
              return { ...item, price: priceData.promotional_price };
            }
          } catch (e) {
            console.error(`Error fetching price for ${item.id}:`, e);
          }
          return item;
        })
      );

      // Load current account
      let currentAccount = null;
      try {
        const { data: accountsData } = await invokeFunction('ml-get-all-accounts');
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
