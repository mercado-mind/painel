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
    const { campaign_id, owner_id } = await req.json();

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
      .select('access_token, expires_at')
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

    // Get eligible items for the campaign
    console.log('Fetching eligible items...');
    const eligibleResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/campaigns/${campaign_id}/eligible_items`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!eligibleResponse.ok) {
      const errorText = await eligibleResponse.text();
      console.error('Error fetching eligible items:', errorText);
      return new Response(
        JSON.stringify({ error: 'Failed to fetch eligible items', details: errorText }),
        { status: eligibleResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const eligibleData = await eligibleResponse.json();
    console.log(`Found ${eligibleData.results?.length || 0} eligible items`);

    if (!eligibleData.results || eligibleData.results.length === 0) {
      return new Response(
        JSON.stringify({ message: 'No eligible items found', added_count: 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get items already participating in the campaign
    console.log('Fetching participating items...');
    const participatingResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/campaigns/${campaign_id}/items`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    let participatingItemIds: string[] = [];
    if (participatingResponse.ok) {
      const participatingData = await participatingResponse.json();
      participatingItemIds = participatingData.results?.map((item: any) => item.id) || [];
      console.log(`Found ${participatingItemIds.length} items already in campaign`);
    }

    // Filter out items already in the campaign
    const itemsToAdd = eligibleData.results.filter(
      (item: any) => !participatingItemIds.includes(item.id)
    );

    console.log(`Will add ${itemsToAdd.length} new items to campaign`);

    if (itemsToAdd.length === 0) {
      return new Response(
        JSON.stringify({ message: 'All eligible items are already in the campaign', added_count: 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Prepare items to add with suggested price
    const itemsPayload = itemsToAdd.map((item: any) => ({
      item_id: item.id,
      price: item.suggested_discounted_price || item.price,
    }));

    // Add items to campaign
    console.log('Adding items to campaign...');
    const addResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/campaigns/${campaign_id}/items`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ items: itemsPayload }),
      }
    );

    if (!addResponse.ok) {
      const errorText = await addResponse.text();
      console.error('Error adding items to campaign:', errorText);
      return new Response(
        JSON.stringify({ error: 'Failed to add items to campaign', details: errorText }),
        { status: addResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const addResult = await addResponse.json();
    console.log(`Successfully added ${itemsToAdd.length} items to campaign`);

    return new Response(
      JSON.stringify({
        message: 'Items added successfully',
        added_count: itemsToAdd.length,
        details: addResult,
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
