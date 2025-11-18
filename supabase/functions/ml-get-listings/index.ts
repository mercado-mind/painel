import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validateAuth, validateOwnerAccess } from '../_shared/auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Extract JWT for passing to other functions
    const authHeader = req.headers.get('authorization');
    const jwt = authHeader?.replace('Bearer ', '');
    
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id } = await req.json();

    if (!owner_id) {
      throw new Error("owner_id is required");
    }
    
    const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Get the most recent token from database for this owner
    const { data: tokenData, error: dbError } = await supabase
      .from("ml_tokens")
      .select("*")
      .eq("owner_id", owner_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (dbError) {
      console.error("Database error:", dbError);
      throw new Error(`Database error: ${dbError.message}`);
    }

    if (!tokenData) {
      throw new Error("No authentication token found");
    }

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptError } = await supabase
      .rpc('decrypt_token', {
        encrypted_token: tokenData.access_token,
        encryption_key: encryptionKey
      });

    if (decryptError || !decryptedAccessToken) {
      console.error('Token decryption failed:', decryptError);
      throw new Error('Failed to decrypt access token');
    }

    // Check if token is expired
    const now = new Date();
    const expiresAt = new Date(tokenData.expires_at);
    
    let accessToken = decryptedAccessToken;
    
    if (now >= expiresAt) {
      console.log("Access token expired, refreshing...");
      
      // Call refresh token function with service role key
      const refreshResponse = await fetch(
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-refresh-token`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ owner_id }),
        }
      );

      if (!refreshResponse.ok) {
        throw new Error("Failed to refresh access token");
      }

      const refreshData = await refreshResponse.json();
      accessToken = refreshData.access_token;
      console.log("Token refreshed successfully");
    }

    console.log("Fetching user info...");

    // Get user ID
    const userResponse = await fetch("https://api.mercadolibre.com/users/me", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!userResponse.ok) {
      throw new Error("Failed to fetch user info");
    }

    const userData = await userResponse.json();
    const userId = userData.id;
    
    console.log("User ID:", userId);
    console.log("Fetching listings...");

    // Get all listings (active and paused) with pagination
    const statusesToFetch = ['active', 'paused'];
    let allItemIds: string[] = [];
    
    for (const status of statusesToFetch) {
      let offset = 0;
      const limit = 50;
      let hasMoreResults = true;
      
      while (hasMoreResults) {
        console.log(`Fetching ${status} items: offset=${offset}, limit=${limit}`);
        
        const listingsResponse = await fetch(
          `https://api.mercadolibre.com/users/${userId}/items/search?status=${status}&limit=${limit}&offset=${offset}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        if (listingsResponse.ok) {
          const listingsData = await listingsResponse.json();
          const results = listingsData.results || [];
          
          if (results.length === 0) {
            // No more results, stop pagination
            hasMoreResults = false;
            console.log(`No more ${status} items found at offset ${offset}`);
          } else {
            allItemIds = [...allItemIds, ...results];
            offset += limit;
            console.log(`Found ${results.length} ${status} items, total so far: ${allItemIds.length}`);
          }
        } else {
          console.error(`Error fetching ${status} items at offset ${offset}`);
          hasMoreResults = false;
        }
      }
    }

    console.log("Found listings:", allItemIds.length);

    // Fetch details for each listing
    const itemIds = allItemIds;
    const items = [];

    for (const itemId of itemIds) {
      try {
        const itemResponse = await fetch(
          `https://api.mercadolibre.com/items/${itemId}?include_attributes=all`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        if (itemResponse.ok) {
          const itemData = await itemResponse.json();
          
          let resolvedSku = '';
          
          // Check if item has variations
          if (itemData.variations && itemData.variations.length > 0) {
            // Extract only the FIRST SKU from variations
            for (const variation of itemData.variations) {
              if (variation.attributes && Array.isArray(variation.attributes)) {
                const skuAttr = variation.attributes.find((a: any) => a.id === 'SELLER_SKU');
                if (skuAttr?.value_name) {
                  resolvedSku = skuAttr.value_name;
                  break; // Stop at first SKU found
                }
              }
            }
          } else {
            // No variations - get SKU from main attributes
            const attrs = Array.isArray(itemData.attributes) ? itemData.attributes : [];
            const skuAttr = attrs.find((a: any) => (a?.id?.toUpperCase?.() === 'SELLER_SKU') || (a?.name?.toUpperCase?.() === 'SKU'));
            resolvedSku = skuAttr?.value_name || (Array.isArray(skuAttr?.values) ? skuAttr.values[0]?.name : undefined) || itemData.seller_custom_field || '';
          }
          
          items.push({
            id: itemData.id,
            title: itemData.title,
            price: itemData.price,
            original_price: itemData.original_price ?? null,
            thumbnail: itemData.thumbnail,
            status: itemData.status,
            sku: resolvedSku || undefined,
            date_created: itemData.date_created,
            catalog_listing: itemData.catalog_listing || false,
            permalink: itemData.permalink || `https://produto.mercadolivre.com.br/MLB-${itemData.id}`,
          });
        }
      } catch (error) {
        console.error(`Error fetching item ${itemId}:`, error);
      }
    }

    console.log("Processed items:", items.length);

    return new Response(
      JSON.stringify({ items }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-get-listings:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
