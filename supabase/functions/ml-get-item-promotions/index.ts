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
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id, item_id } = await req.json();

    if (!owner_id || !item_id) {
      throw new Error("owner_id and item_id are required");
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

    console.log("Fetching promotions for item:", item_id);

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

    // Get item promotions from Mercado Livre API
    const promotionsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/items/${item_id}?app_version=v2`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!promotionsResponse.ok) {
      const errorText = await promotionsResponse.text();
      console.error("Failed to fetch item promotions:", errorText);
      
      // If the item has no promotions, return empty array instead of error
      if (promotionsResponse.status === 404) {
        return new Response(
          JSON.stringify({ promotions: [] }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      throw new Error("Failed to fetch item promotions");
    }

    const promotionsData = await promotionsResponse.json();
    console.log("=== RAW API RESPONSE ===");
    console.log("Type:", typeof promotionsData);
    console.log("Is Array:", Array.isArray(promotionsData));
    console.log("Data:", JSON.stringify(promotionsData, null, 2));

    // API returns array directly
    if (!Array.isArray(promotionsData)) {
      console.error("API response is not an array:", promotionsData);
      return new Response(
        JSON.stringify({ promotions: [] }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Processing ${promotionsData.length} promotions...`);

    // Transform the response
    const promotions = promotionsData.map((campaign: any) => {
      const promotion = {
        id: campaign.id || `${campaign.type}-${Math.random().toString(36).substr(2, 9)}`,
        name: campaign.name || campaign.type || 'Sem nome',
        type: campaign.type,
        status: campaign.status,
        start_date: campaign.start_date || '',
        end_date: campaign.finish_date || campaign.end_date || '',
        ref_id: campaign.ref_id || '',
        price: campaign.price || 0,
        original_price: campaign.original_price || 0,
      };
      console.log(`Mapped promotion: ${promotion.id} - ${promotion.name} (${promotion.type}) - status: ${promotion.status}`);
      return promotion;
    });

    console.log(`=== FINAL RESULT: ${promotions.length} promotions ===`);

    return new Response(
      JSON.stringify({ promotions }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-get-item-promotions:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
