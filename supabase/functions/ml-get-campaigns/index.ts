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
    const { item_id, owner_id } = await req.json();

    if (!item_id) {
      throw new Error("item_id is required");
    }

    if (!owner_id) {
      throw new Error("owner_id is required");
    }

    console.log("Fetching campaigns for item:", item_id);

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

    // Check if token is expired
    const now = new Date();
    const expiresAt = new Date(tokenData.expires_at);
    
    let accessToken = tokenData.access_token;
    
    if (now >= expiresAt) {
      console.log("Access token expired, refreshing...");
      
      // Call refresh token function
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

    // Fetch ads campaigns
    console.log("Fetching ads campaigns...");
    let adsCampaigns: any[] = [];
    try {
      const adsResponse = await fetch(
        `https://api.mercadolibre.com/items/${item_id}/ads`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      if (adsResponse.ok) {
        const adsData = await adsResponse.json();
        adsCampaigns = Array.isArray(adsData) ? adsData.map((ad: any) => ({
          id: ad.id,
          name: ad.name || ad.campaign_name || "Campanha sem nome",
          status: ad.status || "unknown",
          budget: ad.budget || null,
          type: "ads"
        })) : [];
        console.log("Ads campaigns found:", adsCampaigns.length);
      } else {
        console.log("No ads campaigns or error fetching:", adsResponse.status);
      }
    } catch (error) {
      console.error("Error fetching ads:", error);
    }

    // Fetch promotion campaigns
    console.log("Fetching promotion campaigns...");
    let promotionCampaigns: any[] = [];
    try {
      const promotionResponse = await fetch(
        `https://api.mercadolibre.com/items/${item_id}/promotion`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      if (promotionResponse.ok) {
        const promotionData = await promotionResponse.json();
        promotionCampaigns = Array.isArray(promotionData) ? promotionData.map((promo: any) => ({
          id: promo.id,
          description: promo.name || promo.description || "Promoção",
          status: promo.status || "unknown",
          type: "promotion"
        })) : (promotionData && promotionData.id ? [{
          id: promotionData.id,
          description: promotionData.name || promotionData.description || "Promoção",
          status: promotionData.status || "unknown",
          type: "promotion"
        }] : []);
        console.log("Promotion campaigns found:", promotionCampaigns.length);
      } else {
        console.log("No promotion campaigns or error fetching:", promotionResponse.status);
      }
    } catch (error) {
      console.error("Error fetching promotions:", error);
    }

    const response = {
      item_id,
      ads_campaigns: adsCampaigns,
      promotion_campaigns: promotionCampaigns
    };

    console.log("Campaigns fetched successfully");

    return new Response(
      JSON.stringify(response),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-get-campaigns:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
