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
    const { campaign_id, owner_id, promotion_type, item_id, price } = await req.json();

    if (!campaign_id || !owner_id || !promotion_type || !item_id || !price) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: campaign_id, owner_id, promotion_type, item_id, price' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`Adding item ${item_id} to campaign ${campaign_id} (${promotion_type}) with price ${price}`);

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

    // Check if item already participates in campaign
    console.log('Checking if item already exists in campaign...');
    const campaignItemsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}/items?promotion_type=${promotion_type}&app_version=v2`,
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
    
    // Check if item is already in campaign with started or pending status
    // Handle duplicate MLB items: ignore "candidate" if "started" exists
    const campaignItems = campaignItemsData.items || campaignItemsData.results || [];
    const matchingItems = campaignItems.filter((item: any) => item.item_id === item_id);
    
    console.log(`Found ${matchingItems.length} matching items for ${item_id}:`, matchingItems.map((i: any) => i.status));
    
    // If there are multiple items with same MLB, check if any has "started" status
    const hasStarted = matchingItems.some((item: any) => item.status === 'started');
    const hasPending = matchingItems.some((item: any) => item.status === 'pending');
    
    if (hasStarted || hasPending) {
      const blockedStatus = hasStarted ? 'started' : 'pending';
      console.log(`Item ${item_id} is already in campaign with status ${blockedStatus}`);
      return new Response(
        JSON.stringify({ error: `Esse produto já está na campanha (status: ${blockedStatus})` }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`Item ${item_id} can be added to campaign`);

    // Prepare item payload based on promotion type
    const priceField = promotion_type === 'DEAL' ? 'deal_price' : 'price';
    const itemPayload = {
      promotion_id: campaign_id,
      promotion_type: promotion_type,
      [priceField]: price
    };

    console.log(`Adding item with ${priceField}:`, itemPayload);

    const fullPayload = itemPayload;
    console.log('Adicionando na campanha - Payload completo:', JSON.stringify({
      url: `https://api.mercadolibre.com/seller-promotions/items/${item_id}?app_version=v2`,
      method: 'POST',
      payload: fullPayload
    }, null, 2));

    // Rate limiting protection: add a small delay to avoid exceeding API limits
    await new Promise(resolve => setTimeout(resolve, 200)); // 200ms delay between requests

    // Add item to campaign using correct endpoint (per item)
    const addResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/items/${item_id}?app_version=v2`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(itemPayload),
      }
    );

    if (!addResponse.ok) {
      const errorText = await addResponse.text();
      console.error('ML API Error Response:', errorText);
      
      let errorMessage = errorText;
      try {
        const errorData = JSON.parse(errorText);
        errorMessage = errorData.message || errorData.error || errorText;
      } catch (e) {
        // Keep original text if not JSON
      }

      const translatedError = translateError(errorMessage);

      return new Response(
        JSON.stringify({ error: translatedError }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Handle response - ML API may return empty body on 200 OK
    const responseText = await addResponse.text();
    console.log('ML API Response (raw text):', responseText);

    // Check if response is empty
    if (!responseText || responseText.trim() === '') {
      console.error('Empty response from ML API');
      return new Response(
        JSON.stringify({ error: 'API do ML retornou resposta vazia' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Try to parse response as JSON
    let addResponseData;
    try {
      addResponseData = JSON.parse(responseText);
      console.log('ML API Response (parsed):', JSON.stringify(addResponseData, null, 2));
    } catch (e) {
      console.error('Failed to parse ML API response as JSON:', e);
      return new Response(
        JSON.stringify({ error: 'Resposta inválida da API do ML' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Validate results from API
    if (!addResponseData.results || addResponseData.results.length === 0) {
      console.error('Invalid API response: no results');
      return new Response(
        JSON.stringify({ error: 'Resposta inválida da API do ML' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    const itemResult = addResponseData.results[0];
    console.log('Item result:', JSON.stringify(itemResult, null, 2));

    // Check if item was actually added (status = started)
    if (itemResult.status !== 'started') {
      const errorReason = itemResult.reason || itemResult.status || 'Erro desconhecido';
      console.error(`Item not added. Status: ${itemResult.status}, Reason: ${errorReason}`);
      
      const translatedError = translateError(errorReason);
      
      return new Response(
        JSON.stringify({ error: translatedError }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Format price for display
    const formattedPrice = price.toFixed(2).replace('.', ',');

    return new Response(
      JSON.stringify({
        success: true,
        message: `Produto adicionado à campanha com preço R$ ${formattedPrice}`
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in ml-add-items-to-campaign:', error);
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    return new Response(
      JSON.stringify({ error: translateError(errorMessage) }),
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
    'Item already exists in campaign': 'Esse item já está na campanha',
    'Invalid price': 'Preço inválido',
    'Price out of range': 'Preço fora do intervalo permitido',
    'Campaign not found': 'Campanha não encontrada',
    'Unauthorized': 'Não autorizado',
    'Token expired': 'Token expirado',
    'Failed to fetch campaign items': 'Falha ao buscar itens da campanha',
    'Failed to refresh token': 'Falha ao renovar token',
    'API do ML retornou resposta vazia': 'API do ML retornou resposta vazia',
    'Resposta inválida da API do ML': 'Resposta inválida da API do ML',
    'without stock': 'sem estoque',
    'not eligible': 'não elegível',
    'already exists': 'já está na campanha',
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
