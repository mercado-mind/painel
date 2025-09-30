import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Get the most recent token from database
    const { data: tokenData, error: dbError } = await supabase
      .from("ml_tokens")
      .select("*")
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

    console.log("Fetching user info...");

    // Get user ID
    const userResponse = await fetch("https://api.mercadolibre.com/users/me", {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });

    if (!userResponse.ok) {
      throw new Error("Failed to fetch user info");
    }

    const userData = await userResponse.json();
    const userId = userData.id;
    
    console.log("User ID:", userId);
    console.log("Fetching active listings...");

    // Get active listings
    const listingsResponse = await fetch(
      `https://api.mercadolibre.com/users/${userId}/items/search?status=active`,
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      }
    );

    if (!listingsResponse.ok) {
      const errorText = await listingsResponse.text();
      console.error("Failed to fetch listings:", errorText);
      throw new Error("Failed to fetch listings");
    }

    const listingsData = await listingsResponse.json();
    console.log("Found listings:", listingsData.results?.length || 0);

    // Fetch details for each listing
    const itemIds = listingsData.results || [];
    const items = [];

    for (const itemId of itemIds) {
      try {
        const itemResponse = await fetch(
          `https://api.mercadolibre.com/items/${itemId}`,
          {
            headers: {
              Authorization: `Bearer ${tokenData.access_token}`,
            },
          }
        );

        if (itemResponse.ok) {
          const itemData = await itemResponse.json();
          items.push({
            id: itemData.id,
            title: itemData.title,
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
