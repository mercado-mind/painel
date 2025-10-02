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
    const { campaign_id, item_id, owner_id } = await req.json();

    if (!campaign_id || !item_id || !owner_id) {
      return new Response(
        JSON.stringify({ error: 'campaign_id, item_id and owner_id are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Adding item ${item_id} to campaign ${campaign_id} for owner ${owner_id}`);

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

    // Get item promotions to find candidate status and suggested price
    console.log(`Fetching promotions for item ${item_id}...`);
    const promotionsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/items/${item_id}?app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      }
    );

    if (!promotionsResponse.ok) {
      const errorText = await promotionsResponse.text();
      console.error(`Failed to get promotions for item ${item_id}:`, errorText);
      return new Response(
        JSON.stringify({ error: 'Failed to fetch item promotions', details: errorText }),
        { status: promotionsResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const promotions = await promotionsResponse.json();
    
    // Find the campaign in the promotions
    const campaignPromo = promotions.find((p: any) => p.id === campaign_id);

    if (!campaignPromo) {
      console.log(`Item ${item_id} is not eligible for campaign ${campaign_id}`);
      return new Response(
        JSON.stringify({ error: 'Item is not eligible for this campaign' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if already participating
    if (campaignPromo.status === 'started' || campaignPromo.status === 'pending') {
      return new Response(
        JSON.stringify({ message: 'Item is already participating in this campaign', status: campaignPromo.status }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (campaignPromo.status !== 'candidate') {
      return new Response(
        JSON.stringify({ error: `Item cannot be added to campaign. Current status: ${campaignPromo.status}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Found campaign promo for item ${item_id}:`, JSON.stringify(campaignPromo));

    // Prepare payload based on campaign subtype
    const payload: any = {
      promotion_id: campaign_id,
      promotion_type: 'SELLER_CAMPAIGN',
    };

    // For FLEXIBLE_PERCENTAGE campaigns, we need to include prices
    if (campaignPromo.sub_type === 'FLEXIBLE_PERCENTAGE') {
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

    console.log(`Adding item ${item_id} with payload:`, JSON.stringify(payload));

    // Add item to campaign
    const addResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/items/${item_id}?app_version=v2`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    if (!addResponse.ok) {
      const errorText = await addResponse.text();
      console.error(`Failed to add item ${item_id} to campaign:`, errorText);
      return new Response(
        JSON.stringify({ error: 'Failed to add item to campaign', details: errorText }),
        { status: addResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const result = await addResponse.json();
    console.log(`Successfully added item ${item_id} to campaign:`, JSON.stringify(result));

    return new Response(
      JSON.stringify({
        message: 'Item added to campaign successfully',
        item_id,
        campaign_id,
        result
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('Error in ml-add-single-item-to-campaign:', error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
