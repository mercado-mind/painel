import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.58.0'
import { validateAuth, validateOwnerAccess } from '../_shared/auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface BulkPricingItem {
  id: string;
  final_price: number;
  cost_price: number;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Extract JWT for passing to other functions
    const authHeader = req.headers.get('authorization');
    const jwt = authHeader?.replace('Bearer ', '');
    
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id, items, id_type } = await req.json();

    if (!owner_id || !items || !Array.isArray(items)) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }
    
    const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Processing ${items.length} items for owner ${owner_id} with ID type ${id_type}`);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          persistSession: false,
        },
      }
    );

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Get ML tokens
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, refresh_token, expires_at, ml_user_id')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenData) {
      throw new Error('ML tokens not found for this owner');
    }

    // Decrypt access token
    const { data: decryptedToken, error: decryptError } = await supabase.rpc('decrypt_token', {
      encrypted_token: tokenData.access_token,
      encryption_key: encryptionKey,
    });

    if (decryptError || !decryptedToken) {
      throw new Error('Failed to decrypt access token');
    }

    let accessToken = decryptedToken;

    // Check if token expired
    const expiresAt = new Date(tokenData.expires_at);
    if (expiresAt <= new Date()) {
      console.log('Token expired, refreshing...');
      const refreshResult = await supabase.functions.invoke('ml-refresh-token', {
        body: { owner_id },
        headers: { Authorization: `Bearer ${jwt}` }
      });

      if (refreshResult.error) {
        throw new Error('Failed to refresh token');
      }

      accessToken = refreshResult.data?.access_token;
    }

    const results = [];

    // Process each item
    for (const item of items as BulkPricingItem[]) {
      try {
        const itemIds: string[] = [];

        // If ID type is SKU, we need to find all item IDs first
        if (id_type === 'SKU') {
          console.log(`Searching for SKU: ${item.id}`);
          
          // Try with quotes first for exact match
          let searchUrl = `https://api.mercadolibre.com/users/${tokenData.ml_user_id}/items/search?seller_sku="${encodeURIComponent(item.id)}"`;
          let searchResponse = await fetch(searchUrl, {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          });

          let searchData = await searchResponse.json();

          // If no results with quotes, try without quotes
          if (!searchData.results || searchData.results.length === 0) {
            console.log(`No results with quotes, trying without quotes for SKU: ${item.id}`);
            searchUrl = `https://api.mercadolibre.com/users/${tokenData.ml_user_id}/items/search?seller_sku=${encodeURIComponent(item.id)}`;
            searchResponse = await fetch(searchUrl, {
              headers: {
                'Authorization': `Bearer ${accessToken}`,
              },
            });
            searchData = await searchResponse.json();
          }

          if (!searchData.results || searchData.results.length === 0) {
            console.log(`No items found for SKU: ${item.id}`);
            results.push({
              id: item.id,
              success: false,
              error: 'Item not found with this SKU',
            });
            continue;
          }

          // Use ALL items found for this SKU
          itemIds.push(...searchData.results);
          console.log(`Found ${itemIds.length} items for SKU ${item.id}: ${itemIds.join(', ')}`);
        } else {
          // If ID type is ITEM_ID, use it directly
          itemIds.push(item.id);
        }

        // Process each item ID found
        let processedCount = 0;
        for (const itemId of itemIds) {
          try {
            console.log(`Processing item ${itemId} with cost_price: ${item.cost_price}, final_price: ${item.final_price}`);

            // Check if item already exists in database
            const { data: existingPricing } = await supabase
              .from('item_pricing')
              .select('id')
              .eq('owner_id', owner_id)
              .eq('item_id', itemId)
              .maybeSingle();

            if (existingPricing) {
              // Update existing record with raw values only
              const { error: updateError } = await supabase
                .from('item_pricing')
                .update({
                  cost_price: item.cost_price,
                  final_price: item.final_price,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', existingPricing.id);

              if (updateError) {
                console.error(`Database update failed for ${itemId}:`, updateError);
                throw new Error(`Database update failed: ${updateError.message}`);
              }
              console.log(`Updated existing record for item ${itemId}`);
            } else {
              // Insert new record with raw values only
              const { error: insertError } = await supabase
                .from('item_pricing')
                .insert({
                  owner_id: owner_id,
                  item_id: itemId,
                  cost_price: item.cost_price,
                  final_price: item.final_price,
                });

              if (insertError) {
                console.error(`Database insert failed for ${itemId}:`, insertError);
                throw new Error(`Database insert failed: ${insertError.message}`);
              }
              console.log(`Inserted new record for item ${itemId}`);
            }

            processedCount++;
          } catch (error: any) {
            console.error(`Error processing item ID ${itemId}:`, error);
            // Continue with other items even if one fails
          }
        }

        results.push({
          id: item.id,
          item_ids: itemIds,
          success: true,
          processed_count: processedCount,
        });

        console.log(`Successfully processed SKU ${item.id} - ${processedCount}/${itemIds.length} items`);
      } catch (error: any) {
        console.error(`Error processing item ${item.id}:`, error);
        results.push({
          id: item.id,
          success: false,
          error: error.message,
        });
      }
    }

    return new Response(
      JSON.stringify({ success: true, results }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('Error in ml-process-bulk-pricing:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
