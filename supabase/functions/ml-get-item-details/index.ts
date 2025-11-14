import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { validateAuth, validateOwnerAccess } from '../_shared/auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Extract JWT for passing to other functions
    const authHeader = req.headers.get('authorization');
    const jwt = authHeader?.replace('Bearer ', '');
    
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id, item_id } = await req.json();

    console.log(`[ml-get-item-details] Getting details for item: ${item_id}`);
    
    const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get and decrypt access token
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, refresh_token, expires_at')
      .eq('owner_id', owner_id)
      .single();

    if (tokenError || !tokenData) {
      console.error('[ml-get-item-details] Token not found:', tokenError);
      return new Response(
        JSON.stringify({ error: 'ML token not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    const { data: accessToken } = await supabase.rpc('decrypt_token', {
      encrypted_token: tokenData.access_token,
      encryption_key: encryptionKey
    });

    // Check if token needs refresh
    let finalAccessToken = accessToken;
    if (tokenData.expires_at && new Date(tokenData.expires_at) <= new Date()) {
      console.log('[ml-get-item-details] Token expired, refreshing...');
      const { data: refreshData } = await supabase.functions.invoke('ml-refresh-token', {
        body: { owner_id },
        headers: { Authorization: `Bearer ${jwt}` }
      });
      finalAccessToken = refreshData?.access_token || accessToken;
    }

    // Fetch item details from ML API with all attributes
    const itemResponse = await fetch(
      `https://api.mercadolibre.com/items/${item_id}?include_attributes=all`,
      { headers: { Authorization: `Bearer ${finalAccessToken}` } }
    );

    if (!itemResponse.ok) {
      console.error(`[ml-get-item-details] Failed to fetch item: ${itemResponse.status}`);
      throw new Error(`Failed to fetch item: ${itemResponse.status}`);
    }

    const itemData = await itemResponse.json();
    console.log(`[ml-get-item-details] Item fetched successfully, has ${itemData.attributes?.length || 0} attributes`);

    // Process SKU information based on variations
    let skuInputs = [];
    let hasVariations = false;

    if (itemData.variations && itemData.variations.length > 0) {
      // Product has variations - map each variation with its name and SKU
      console.log(`[ml-get-item-details] Product has ${itemData.variations.length} variations`);
      hasVariations = true;
      
      skuInputs = itemData.variations.map((variation: any) => {
        // Build variation name from attribute_combinations
        const name = variation.attribute_combinations
          ?.map((attr: any) => attr.value_name)
          .join(' / ') || `Variação ${variation.id}`;
        
        // Extract SKU from variation attributes
        const skuAttr = variation.attributes?.find((attr: any) => attr.id === 'SELLER_SKU');
        const sku = skuAttr?.value_name || '';
        
        console.log(`[ml-get-item-details] Variation ${variation.id}: ${name}, SKU: ${sku || 'none'}`);
        
        return {
          id: variation.id,
          name: name,
          sku: sku
        };
      });
    } else {
      // Product without variations - use SELLER_SKU from attributes
      console.log(`[ml-get-item-details] Product has no variations`);
      hasVariations = false;
      
      const skuAttribute = itemData.attributes?.find((attr: any) => attr.id === 'SELLER_SKU');
      const sku = skuAttribute?.value_name || '';
      console.log(`[ml-get-item-details] SKU attribute found:`, sku || 'none');
      
      skuInputs = [{
        id: itemData.id,
        name: itemData.title,
        sku: sku
      }];
    }

    const response = {
      ...itemData,
      sku_inputs: skuInputs,
      has_variations: hasVariations
    };

    return new Response(
      JSON.stringify(response),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('[ml-get-item-details] Error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
