import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { campaign_id, owner_id, item_ids } = await req.json();

    if (!campaign_id || !owner_id) {
      return new Response(
        JSON.stringify({ error: 'campaign_id and owner_id are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Adding items to campaign ${campaign_id} for owner ${owner_id}`);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get ML access token
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, expires_at, ml_user_id')
      .eq('owner_id', owner_id)
      .single();

    if (tokenError || !tokenData) {
      console.error('Token error:', tokenError);
      return new Response(
        JSON.stringify({ error: 'No ML token found' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let accessToken = tokenData.access_token;

    // Check if token is expired
    if (new Date(tokenData.expires_at) < new Date()) {
      console.log('Token expired, refreshing...');
      const { data: refreshData, error: refreshError } = await supabase.functions.invoke(
        'ml-refresh-token',
        { body: { owner_id } }
      );

      if (refreshError || !refreshData?.access_token) {
        console.error('Refresh error:', refreshError);
        return new Response(
          JSON.stringify({ error: 'Failed to refresh token' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      accessToken = refreshData.access_token;
    }

    // Get items to process - either specific items or all active listings
    let itemIds: string[] = [];
    
    if (item_ids && Array.isArray(item_ids) && item_ids.length > 0) {
      // Use specific item IDs provided
      itemIds = item_ids;
      console.log(`Processing ${itemIds.length} specific items`);
    } else {
      // Get all user's active listings
      console.log('Fetching active listings...');
      const listingsResponse = await fetch(
        `https://api.mercadolibre.com/users/${tokenData.ml_user_id}/items/search?status=active&limit=50`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
        }
      );

      if (!listingsResponse.ok) {
        const errorText = await listingsResponse.text();
        console.error('Error fetching listings:', errorText);
        return new Response(
          JSON.stringify({ error: 'Failed to fetch listings', details: errorText }),
          { status: listingsResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const listingsData = await listingsResponse.json();
      itemIds = listingsData.results || [];
      console.log(`Found ${itemIds.length} active items`);
    }

    if (itemIds.length === 0) {
      return new Response(
        JSON.stringify({ message: 'No active items found', added_count: 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get items already participating in the campaign
    console.log('Fetching campaign items...');
    const campaignItemsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}/items?promotion_type=SELLER_CAMPAIGN&app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      }
    );

    let participatingItemIds: string[] = [];
    if (campaignItemsResponse.ok) {
      const campaignItemsData = await campaignItemsResponse.json();
      // Only consider items that are already started or pending, not candidates
      participatingItemIds = campaignItemsData.results
        ?.filter((item: any) => item.status === 'started' || item.status === 'pending')
        .map((item: any) => item.id) || [];
      console.log(`Found ${participatingItemIds.length} items already active/pending in campaign`);
    }

    // Process each item to get promotion details
    let addedCount = 0;
    const errors: any[] = [];

    for (const itemId of itemIds) {
      try {
        // Skip if already in campaign
        if (participatingItemIds.includes(itemId)) {
          console.log(`Item ${itemId} already in campaign, skipping`);
          continue;
        }

        // Get item promotions to find candidate status and suggested price
        const promotionsResponse = await fetch(
          `https://api.mercadolibre.com/seller-promotions/items/${itemId}?app_version=v2`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        );

        if (!promotionsResponse.ok) {
          console.error(`Failed to get promotions for item ${itemId}`);
          continue;
        }

        const promotions = await promotionsResponse.json();
        
        // Find the campaign in the promotions
        const campaignPromo = promotions.find((p: any) => 
          p.id === campaign_id && p.status === 'candidate'
        );

        if (!campaignPromo) {
          console.log(`Item ${itemId} is not a candidate for campaign ${campaign_id}`);
          continue;
        }

        console.log(`Found campaign promo for item ${itemId}:`, JSON.stringify(campaignPromo));

        // Determine the correct promotion_type
        let promotionType = 'SELLER_CAMPAIGN'; // Default
        if (campaignPromo.type === 'DEAL') {
          promotionType = 'DEAL';
        } else if (campaignPromo.type === 'SELLER_CAMPAIGN') {
          promotionType = 'SELLER_CAMPAIGN';
        }

        // Prepare payload based on campaign type and subtype
        const payload: any = {
          promotion_id: campaign_id,
          promotion_type: promotionType,
        };

        console.log(`Using promotion_type: ${promotionType} for campaign ${campaign_id}`);

        // For FLEXIBLE_PERCENTAGE campaigns, we need to include prices
        if (campaignPromo.sub_type === 'FLEXIBLE_PERCENTAGE' || campaignPromo.type === 'DEAL') {
          // Use suggested price, fallback to min price if suggested is 0 or undefined
          let dealPrice = campaignPromo.suggested_discounted_price || campaignPromo.min_discounted_price;
          
          // Ensure price is within allowed range
          if (dealPrice < campaignPromo.min_discounted_price) {
            dealPrice = campaignPromo.min_discounted_price;
          }
          if (dealPrice > campaignPromo.max_discounted_price) {
            dealPrice = campaignPromo.max_discounted_price;
          }
          
          // Round to 2 decimal places
          payload.deal_price = Math.round(dealPrice * 100) / 100;
        }

        console.log(`Adding item ${itemId} with payload:`, JSON.stringify(payload));

        // Add item to campaign
        const addResponse = await fetch(
          `https://api.mercadolibre.com/seller-promotions/items/${itemId}?app_version=v2`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          }
        );

        if (addResponse.ok) {
          addedCount++;
          console.log(`Successfully added item ${itemId} to campaign`);
        } else {
          const errorText = await addResponse.text();
          console.error(`Failed to add item ${itemId}:`, errorText);
          errors.push({ item_id: itemId, error: errorText });
        }

        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 200));

      } catch (error: any) {
        console.error(`Error processing item ${itemId}:`, error);
        errors.push({ item_id: itemId, error: error.message });
      }
    }

    console.log(`Successfully added ${addedCount} items to campaign`);

    return new Response(
      JSON.stringify({
        message: `Added ${addedCount} items to campaign`,
        added_count: addedCount,
        errors: errors.length > 0 ? errors : undefined,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('Error in ml-add-items-to-campaign:', error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
