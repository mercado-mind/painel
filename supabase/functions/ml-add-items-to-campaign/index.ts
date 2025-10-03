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
    const { campaign_id, owner_id, promotion_type, items } = await req.json();

    if (!campaign_id || !owner_id || !promotion_type || !items || !Array.isArray(items)) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: campaign_id, owner_id, promotion_type, items' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`Adding ${items.length} items to campaign ${campaign_id} (${promotion_type})`);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get or refresh access token
    let accessToken = '';
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, refresh_token, expires_at')
      .eq('owner_id', owner_id)
      .single();

    if (tokenError || !tokenData) {
      console.error('Token not found:', tokenError);
      return new Response(
        JSON.stringify({ error: 'ML token not found for this user' }),
        { 
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Check if token needs refresh
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();
    
    if (expiresAt <= now) {
      console.log('Token expired, refreshing...');
      const refreshResponse = await fetch('https://api.mercadolibre.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: Deno.env.get('ML_CLIENT_ID')!,
          client_secret: Deno.env.get('ML_CLIENT_SECRET')!,
          refresh_token: tokenData.refresh_token,
        }),
      });

      if (!refreshResponse.ok) {
        throw new Error('Failed to refresh token');
      }

      const refreshData = await refreshResponse.json();
      accessToken = refreshData.access_token;

      await supabase
        .from('ml_tokens')
        .update({
          access_token: refreshData.access_token,
          refresh_token: refreshData.refresh_token,
          expires_at: new Date(Date.now() + refreshData.expires_in * 1000).toISOString(),
        })
        .eq('owner_id', owner_id);
    } else {
      accessToken = tokenData.access_token;
    }

    // Get current campaign items to check which are already started
    console.log('Fetching current campaign items...');
    const campaignItemsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}/items`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      }
    );

    if (!campaignItemsResponse.ok) {
      throw new Error('Failed to fetch campaign items');
    }

    const campaignItemsData = await campaignItemsResponse.json();
    
    // Create a Set of items that are already started
    const startedItemIds = new Set(
      campaignItemsData.results
        ?.filter((item: any) => item.status === 'started')
        ?.map((item: any) => item.id) || []
    );

    console.log(`Found ${startedItemIds.size} items already started in campaign`);

    // Filter out items that are already started
    const itemsToAdd = items.filter(item => {
      if (startedItemIds.has(item.id)) {
        console.log(`Item ${item.id} is already started in campaign, skipping`);
        return false;
      }
      return true;
    });

    if (itemsToAdd.length === 0) {
      return new Response(
        JSON.stringify({
          success: 0,
          errors: items.map(item => ({
            item_id: item.id,
            message: 'Item já está na campanha'
          }))
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Prepare items payload based on promotion type
    const priceField = promotion_type === 'DEAL' ? 'deal_price' : 'price';
    const itemsPayload = itemsToAdd.map(item => ({
      id: item.id,
      [priceField]: item.price
    }));

    console.log(`Adding ${itemsPayload.length} items with ${priceField}:`, itemsPayload);

    // Add items to campaign using official endpoint
    const addResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}/items?promotion_type=${promotion_type}&app_version=v2`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ items: itemsPayload }),
      }
    );

    const responseText = await addResponse.text();
    console.log('ML API Response:', responseText);

    if (!addResponse.ok) {
      let errorMessage = responseText;
      try {
        const errorData = JSON.parse(responseText);
        errorMessage = errorData.message || errorData.error || responseText;
      } catch (e) {
        // Keep original text if not JSON
      }

      const translatedError = translateError(errorMessage);

      return new Response(
        JSON.stringify({
          success: 0,
          errors: itemsToAdd.map(item => ({
            item_id: item.id,
            message: translatedError
          }))
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Parse successful response
    let successCount = itemsToAdd.length;
    const errors: Array<{ item_id: string; message: string }> = [];

    try {
      const responseData = JSON.parse(responseText);
      
      // Check if response contains partial failures
      if (responseData.results) {
        responseData.results.forEach((result: any) => {
          if (result.status === 'error' || result.error) {
            successCount--;
            errors.push({
              item_id: result.id || result.item_id,
              message: translateError(result.error || result.message || 'Erro desconhecido')
            });
          }
        });
      }
    } catch (e) {
      console.log('Response parsed as success');
    }

    return new Response(
      JSON.stringify({
        success: successCount,
        errors: errors
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in ml-add-items-to-campaign:', error);
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    return new Response(
      JSON.stringify({ 
        success: 0,
        errors: [{ message: translateError(errorMessage) }]
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});

// Helper function to translate common errors
function translateError(error: string): string {
  const translations: Record<string, string> = {
    'Is not possible to activate an item without stock': 'Não é possível ativar um item sem estoque',
    'Item is not eligible for this campaign': 'Item não é elegível para esta campanha',
    'Item already exists in campaign': 'Item já está na campanha',
    'Invalid price': 'Preço inválido',
    'Price out of range': 'Preço fora do intervalo permitido',
    'Campaign not found': 'Campanha não encontrada',
    'Unauthorized': 'Não autorizado',
    'Token expired': 'Token expirado',
    'without stock': 'sem estoque',
    'not eligible': 'não elegível',
    'already exists': 'já existe',
  };

  // Check for exact matches
  if (translations[error]) {
    return translations[error];
  }

  // Check for partial matches
  for (const [key, value] of Object.entries(translations)) {
    if (error.toLowerCase().includes(key.toLowerCase())) {
      return value;
    }
  }

  return error;
}
