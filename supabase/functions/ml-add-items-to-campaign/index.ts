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
    const { campaign_id, owner_id, promotion_type, item_id, price, offer_id } = await req.json();

    if (!campaign_id || !owner_id || !promotion_type || !item_id || !price) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: campaign_id, owner_id, promotion_type, item_id, price' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`Adding item ${item_id} to campaign ${campaign_id} (${promotion_type}) with price ${price}${offer_id ? ` and offer_id ${offer_id}` : ''}`);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get or refresh access token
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

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      return new Response(
        JSON.stringify({ error: 'Encryption key not configured' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptAccessError } = await supabase
      .rpc('decrypt_token', {
        encrypted_token: tokenData.access_token,
        encryption_key: encryptionKey
      });

    if (decryptAccessError || !decryptedAccessToken) {
      console.error('Token decryption failed:', decryptAccessError);
      return new Response(
        JSON.stringify({ error: 'Failed to decrypt access token' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    let accessToken = decryptedAccessToken;

    // Check if token needs refresh
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();
    
    if (expiresAt <= now) {
      console.log('Token expired, refreshing...');
      
      // Decrypt refresh token
      const { data: decryptedRefreshToken, error: decryptRefreshError } = await supabase
        .rpc('decrypt_token', {
          encrypted_token: tokenData.refresh_token,
          encryption_key: encryptionKey
        });

      if (decryptRefreshError || !decryptedRefreshToken) {
        console.error('Refresh token decryption failed:', decryptRefreshError);
        return new Response(
          JSON.stringify({ error: 'Failed to decrypt refresh token' }),
          { 
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        );
      }

      const refreshResponse = await fetch('https://api.mercadolibre.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: Deno.env.get('ML_CLIENT_ID')!,
          client_secret: Deno.env.get('ML_CLIENT_SECRET')!,
          refresh_token: decryptedRefreshToken,
        }),
      });

      if (!refreshResponse.ok) {
        throw new Error('Failed to refresh token');
      }

      const refreshData = await refreshResponse.json();
      accessToken = refreshData.access_token;

      // Encrypt tokens before storing
      const { data: encryptedNewAccessToken, error: encryptAccessError } = await supabase
        .rpc('encrypt_token', {
          token: refreshData.access_token,
          encryption_key: encryptionKey
        });

      const { data: encryptedNewRefreshToken, error: encryptRefreshError } = await supabase
        .rpc('encrypt_token', {
          token: refreshData.refresh_token,
          encryption_key: encryptionKey
        });

      if (encryptAccessError || encryptRefreshError || !encryptedNewAccessToken || !encryptedNewRefreshToken) {
        console.error('Token encryption failed:', encryptAccessError || encryptRefreshError);
        return new Response(
          JSON.stringify({ error: 'Failed to encrypt tokens' }),
          { 
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        );
      }

      await supabase
        .from('ml_tokens')
        .update({
          access_token: encryptedNewAccessToken,
          refresh_token: encryptedNewRefreshToken,
          expires_at: new Date(Date.now() + refreshData.expires_in * 1000).toISOString(),
        })
        .eq('owner_id', owner_id);
      
      console.log('Token refreshed and encrypted successfully');
    }
    
    console.log('Using decrypted access token for API calls');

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

    // Validate item is eligible (candidate) for this campaign
    console.log('Checking if item is eligible (candidate) for campaign...');
    const validationResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}/items/validate?promotion_type=${promotion_type}&app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      }
    );

    if (!validationResponse.ok) {
      console.error('Failed to fetch campaign validation');
      return new Response(
        JSON.stringify({ error: 'Erro ao validar elegibilidade do item na campanha' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    const validationData = await validationResponse.json();
    const validationResults = validationData.results || [];
    
    // Find this specific item in validation results
    const itemValidation = validationResults.find((v: any) => v.id === item_id);
    
    if (!itemValidation) {
      console.error(`Item ${item_id} not found in campaign eligibility list`);
      return new Response(
        JSON.stringify({ 
          error: 'Este produto não é elegível para esta campanha',
          details: 'O produto não aparece na lista de itens candidatos desta campanha. Verifique se o produto atende aos critérios da campanha no Mercado Livre.'
        }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Check if item has 'candidate' status
    if (itemValidation.status !== 'candidate') {
      console.error(`Item ${item_id} is not a candidate. Status: ${itemValidation.status}`);
      
      let statusMessage = 'Este produto não está disponível para ser adicionado à campanha';
      if (itemValidation.status === 'started') {
        statusMessage = 'Este produto já está participando da campanha';
      } else if (itemValidation.status === 'paused') {
        statusMessage = 'Este produto está pausado na campanha';
      }
      
      return new Response(
        JSON.stringify({ 
          error: statusMessage,
          current_status: itemValidation.status
        }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`✅ Item ${item_id} is eligible (candidate) for campaign`);

    // Validate price is within allowed range
    const minPrice = itemValidation.min_discounted_price;
    const maxPrice = itemValidation.max_discounted_price;
    
    if (minPrice !== undefined && price < minPrice) {
      console.error(`Price ${price} is below minimum ${minPrice}`);
      return new Response(
        JSON.stringify({ 
          error: `Preço abaixo do mínimo permitido. Mínimo: R$ ${minPrice.toFixed(2).replace('.', ',')}`,
          min_price: minPrice,
          max_price: maxPrice,
          provided_price: price
        }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    if (maxPrice !== undefined && price > maxPrice) {
      console.error(`Price ${price} is above maximum ${maxPrice}`);
      return new Response(
        JSON.stringify({ 
          error: `Preço acima do máximo permitido. Máximo: R$ ${maxPrice.toFixed(2).replace('.', ',')}`,
          min_price: minPrice,
          max_price: maxPrice,
          provided_price: price
        }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`✅ Price ${price} is within allowed range [${minPrice}, ${maxPrice}]`);

    // All campaign types now use deal_price consistently
    const itemPayload: any = {
      promotion_id: campaign_id,
      promotion_type: promotion_type,
      deal_price: price
    };

    // Add offer_id if provided
    if (offer_id) {
      itemPayload.offer_id = offer_id;
      console.log(`Including offer_id: ${offer_id}`);
    }

    console.log(`Adding item to ${promotion_type} campaign with deal_price = ${price}:`, itemPayload);

    const fullPayload = itemPayload;
    console.log('Adicionando na campanha - Payload completo:', JSON.stringify({
      url: `https://api.mercadolibre.com/seller-promotions/items/${item_id}?app_version=v2`,
      method: 'POST',
      payload: fullPayload
    }, null, 2));

    // Rate limiting protection with jitter
    const baseDelay = 200 + Math.random() * 100; // 200-300ms with jitter
    await new Promise(resolve => setTimeout(resolve, baseDelay));

    // Add item to campaign with retry logic for rate limiting
    let addResponse: Response | undefined;
    let retryCount = 0;
    const maxRetries = 3;

    while (retryCount <= maxRetries) {
      addResponse = await fetch(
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

      // Handle rate limiting with exponential backoff
      if (addResponse.status === 429 && retryCount < maxRetries) {
        const backoffDelay = Math.pow(2, retryCount) * 1000; // 1s, 2s, 4s
        console.log(`Rate limited (429). Retrying after ${backoffDelay}ms... (attempt ${retryCount + 1}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, backoffDelay));
        retryCount++;
        continue;
      }

      break;
    }

    if (!addResponse) {
      return new Response(
        JSON.stringify({ error: 'Erro ao tentar adicionar item - falha na requisição' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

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
          status: addResponse.status === 429 ? 429 : 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Handle response - ML API may return empty body or different formats
    const responseText = await addResponse.text();
    console.log('ML API Response (raw text):', responseText);

    // Check if response is empty
    if (!responseText || responseText.trim() === '') {
      console.error('Empty response from ML API - this should not happen on success');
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

    // Handle two possible response formats:
    // Format 1: { results: [{ status: "started", ... }] } - older format
    // Format 2: { price: X, original_price: Y, currency_id: "BRL" } - newer format
    
    let postSuccess = false;
    let needsVerification = false;

    if (addResponseData.results && addResponseData.results.length > 0) {
      // Format 1: results array
      const itemResult = addResponseData.results[0];
      console.log('Item result (format 1):', JSON.stringify(itemResult, null, 2));

      if (itemResult.status === 'started') {
        console.log('Item successfully added (confirmed via results[0].status)');
        postSuccess = true;
      } else {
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
    } else if (addResponseData.price !== undefined || addResponseData.original_price !== undefined) {
      // Format 2: price/original_price object (newer API response)
      console.log('Item response (format 2 - price object):', JSON.stringify(addResponseData, null, 2));
      console.log('POST returned price info - will verify item was actually added');
      postSuccess = true;
      needsVerification = true;
    } else {
      console.error('Invalid API response: unexpected format', addResponseData);
      return new Response(
        JSON.stringify({ error: 'Resposta inválida da API do ML (formato desconhecido)' }),
        { 
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Post-POST verification: confirm item is in campaign with started/pending status
    if (needsVerification) {
      console.log('Verifying item was added to campaign...');
      
      let verifyResponse: Response | undefined;
      let verifyRetryCount = 0;

      while (verifyRetryCount <= maxRetries) {
        verifyResponse = await fetch(
          `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}/items?promotion_type=${promotion_type}&app_version=v2`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        );

        if (verifyResponse.status === 429 && verifyRetryCount < maxRetries) {
          const backoffDelay = Math.pow(2, verifyRetryCount) * 1000;
          console.log(`Verification rate limited (429). Retrying after ${backoffDelay}ms...`);
          await new Promise(resolve => setTimeout(resolve, backoffDelay));
          verifyRetryCount++;
          continue;
        }

        break;
      }

      if (verifyResponse && verifyResponse.ok) {
        const verifyData = await verifyResponse.json();
        const verifyItems = verifyData.items || verifyData.results || [];
        const foundItem = verifyItems.find((item: any) => item.item_id === item_id);

        if (foundItem) {
          console.log(`Verification: item found with status "${foundItem.status}"`);
          if (foundItem.status === 'started' || foundItem.status === 'pending') {
            console.log('Verification successful: item confirmed in campaign');
            postSuccess = true;
          } else {
            console.warn(`Warning: item found but status is "${foundItem.status}" (expected started/pending)`);
            // Still consider success since POST succeeded
          }
        } else {
          console.warn('Warning: item not found in verification GET - may need time to propagate');
          // Still consider success since POST succeeded and returned valid price info
        }
      } else {
        console.warn('Warning: verification GET failed, but POST succeeded - considering success');
      }
    }

    // Get campaign details to return min/max price info
    let minPrice = null;
    let maxPrice = null;
    
    try {
      const campaignDetailsResponse = await fetch(
        `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}?app_version=v2`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
        }
      );

      if (campaignDetailsResponse.ok) {
        const campaignDetails = await campaignDetailsResponse.json();
        
        // Extract min/max price from campaign constraints
        if (campaignDetails.constraints) {
          const priceConstraint = campaignDetails.constraints.find(
            (c: any) => c.type === 'FINAL_PRICE' || c.type === 'PRICE_RANGE'
          );
          
          if (priceConstraint && priceConstraint.values) {
            minPrice = priceConstraint.values.min || priceConstraint.values.from;
            maxPrice = priceConstraint.values.max || priceConstraint.values.to;
          }
        }
      }
    } catch (e) {
      console.warn('Could not fetch campaign price limits:', e);
      // Continue without price limits - not critical
    }

    // Format price for display
    const formattedPrice = price.toFixed(2).replace('.', ',');

    const response: any = {
      success: true,
      message: `Produto adicionado à campanha com preço R$ ${formattedPrice}`
    };

    // Add price limits as advisory info if available
    if (minPrice !== null || maxPrice !== null) {
      response.price_limits = {
        min: minPrice,
        max: maxPrice,
        message: `Faixa de preço sugerida: R$ ${minPrice?.toFixed(2).replace('.', ',')} - R$ ${maxPrice?.toFixed(2).replace('.', ',')}`
      };
    }

    return new Response(
      JSON.stringify(response),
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
    'FINAL_PRICE_LOWER_THAN_ZERO': 'Preço final inválido (verifique se o valor está dentro do intervalo permitido)',
    'FINAL PRICE must be greater than': 'O preço final deve ser maior que o valor mínimo',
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
