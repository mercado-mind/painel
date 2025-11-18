import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { validateAuth, validateOwnerAccess } from "../_shared/auth.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Validate authentication
    const { user, supabase } = await validateAuth(req);
    
    const { owner_id } = await req.json();

    if (!owner_id) {
      return new Response(
        JSON.stringify({ error: 'owner_id is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate user has access to this owner
    const hasAccess = await validateOwnerAccess(supabase, user.id, owner_id);
    
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    // Create admin client for database operations
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.39.3");
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log(`Fetching price mismatches for owner: ${owner_id}`);

    // Get access token
    const { data: tokenData } = await supabaseAdmin
      .from('ml_tokens')
      .select('access_token, ml_user_id, client_name')
      .eq('owner_id', owner_id)
      .single();

    if (!tokenData) {
      return new Response(
        JSON.stringify({ error: 'No ML token found for this owner' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Decrypt token
    const ENCRYPTION_KEY = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!ENCRYPTION_KEY) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    const { data: decryptedToken, error: decryptError } = await supabaseAdmin.rpc(
      'decrypt_token',
      {
        encrypted_token: tokenData.access_token,
        encryption_key: ENCRYPTION_KEY
      }
    );

    if (decryptError || !decryptedToken) {
      console.error('Error decrypting token:', decryptError);
      throw new Error('Failed to decrypt access token');
    }

    // Fetch item pricing data with mismatches
    const { data: pricingData, error: pricingError } = await supabaseAdmin
      .from('item_pricing')
      .select('item_id, cost_price, final_price, owner_id')
      .eq('owner_id', owner_id)
      .not('final_price', 'is', null);

    if (pricingError) {
      console.error('Error fetching pricing data:', pricingError);
      throw pricingError;
    }

    if (!pricingData || pricingData.length === 0) {
      return new Response(
        JSON.stringify({ mismatches: [] }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch current prices from ML API
    const mismatches = [];

    for (const pricing of pricingData) {
      try {
        const mlResponse = await fetch(
          `https://api.mercadolibre.com/items/${pricing.item_id}`,
          {
            headers: {
              'Authorization': `Bearer ${decryptedToken}`,
            },
          }
        );

        if (!mlResponse.ok) {
          console.log(`Failed to fetch item ${pricing.item_id}: ${mlResponse.status}`);
          continue;
        }

        const itemData = await mlResponse.json();
        const currentPrice = itemData.price;

        // Check if prices are different (with 0.01 tolerance for floating point)
        if (Math.abs(currentPrice - pricing.final_price) > 0.01) {
          const difference = currentPrice - pricing.final_price;
          const differencePercentage = (difference / pricing.final_price) * 100;

          mismatches.push({
            item_id: pricing.item_id,
            item_title: itemData.title,
            current_price: currentPrice,
            final_price: pricing.final_price,
            difference: difference,
            difference_percentage: differencePercentage,
            owner_id: pricing.owner_id,
            client_name: tokenData.client_name,
            permalink: itemData.permalink,
            thumbnail: itemData.thumbnail,
            sku: itemData.seller_custom_field || '',
          });
        }
      } catch (error) {
        console.error(`Error processing item ${pricing.item_id}:`, error);
        continue;
      }
    }

    console.log(`Found ${mismatches.length} price mismatches`);

    return new Response(
      JSON.stringify({ mismatches }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('Error in ml-get-price-mismatches:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});