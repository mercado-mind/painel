import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4';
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
    const { owner_id, campaign_id } = await req.json();

    if (!owner_id || !campaign_id) {
      return new Response(
        JSON.stringify({ error: 'owner_id e campaign_id são obrigatórios' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Get the most recent token for this owner
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, refresh_token, expires_at')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenData) {
      console.error('Error fetching token:', tokenError);
      return new Response(
        JSON.stringify({ error: 'Token não encontrado' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      return new Response(
        JSON.stringify({ error: 'Encryption key not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptError } = await supabase
      .rpc('decrypt_token', {
        encrypted_token: tokenData.access_token,
        encryption_key: encryptionKey
      });

    if (decryptError || !decryptedAccessToken) {
      console.error('Token decryption failed:', decryptError);
      return new Response(
        JSON.stringify({ error: 'Failed to decrypt access token' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let accessToken = decryptedAccessToken;

    // Check if token is expired
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();
    
    if (expiresAt <= now) {
      console.log('Token expired, refreshing...');
      
      const { data: refreshData, error: refreshError } = await supabase.functions.invoke('ml-refresh-token', {
        body: { owner_id },
        headers: { Authorization: `Bearer ${jwt}` }
      });

      if (refreshError) {
        console.error('Error refreshing token:', refreshError);
        return new Response(
          JSON.stringify({ error: 'Erro ao atualizar token' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      accessToken = refreshData.access_token;
    }

    // Get ml_user_id from token data
    const { data: mlUser, error: mlUserError } = await supabase
      .from('ml_tokens')
      .select('ml_user_id')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (mlUserError || !mlUser) {
      console.error('Error fetching ml_user_id:', mlUserError);
      return new Response(
        JSON.stringify({ error: 'ml_user_id não encontrado' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get campaigns to find the correct promotion_type
    const campaignsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/users/${mlUser.ml_user_id}?app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!campaignsResponse.ok) {
      const errorText = await campaignsResponse.text();
      console.error('ML API Error fetching campaigns:', errorText);
      throw new Error(`Erro ao buscar campanhas: ${campaignsResponse.status}`);
    }

    const campaignsData = await campaignsResponse.json();
    console.log('Campaigns data:', JSON.stringify(campaignsData, null, 2));

    // Find the campaign by id
    const campaign = campaignsData.results?.find((c: any) => c.id === campaign_id);
    
    if (!campaign) {
      return new Response(
        JSON.stringify({ error: 'Campanha não encontrada' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const promotion_type = campaign.type;
    console.log('Found campaign type:', promotion_type);

    // Get items from the new endpoint
    const itemsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${campaign_id}/items?promotion_type=${promotion_type}&app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!itemsResponse.ok) {
      const errorText = await itemsResponse.text();
      console.error('ML API Error:', errorText);
      throw new Error(`Erro ao buscar itens da campanha: ${itemsResponse.status}`);
    }

    const itemsData = await itemsResponse.json();
    console.log('Raw API response for items:', JSON.stringify(itemsData, null, 2));

    // O endpoint pode retornar array com objeto ou objeto direto
    const items = Array.isArray(itemsData) && itemsData.length > 0
      ? itemsData[0].results || []
      : itemsData.results || [];

    // Deduplicate items by ID, prioritizing 'started' over 'candidate'
    const itemsMap = new Map();
    items.forEach((item: any) => {
      const existingItem = itemsMap.get(item.id);
      // If item doesn't exist or current item is 'started' and existing is not
      if (!existingItem || (item.status === 'started' && existingItem.status !== 'started')) {
        itemsMap.set(item.id, item);
      }
    });

    const deduplicatedItems = Array.from(itemsMap.values());
    console.log('Deduplicated items:', deduplicatedItems.length);

    // Get detailed info for each item including prices
    const itemsWithDetails = await Promise.all(
      deduplicatedItems.map(async (item: any) => {
        try {
          // Get item details from ML API
          const itemResponse = await fetch(
            `https://api.mercadolibre.com/items/${item.id}`,
            {
              headers: {
                'Authorization': `Bearer ${accessToken}`,
              },
            }
          );

          if (!itemResponse.ok) {
            console.error(`Error fetching item ${item.id}`);
            return null;
          }

          const itemData = await itemResponse.json();

          return {
            id: item.id,
            title: itemData.title,
            thumbnail: itemData.thumbnail,
            original_price: item.original_price ?? itemData.original_price ?? itemData.price,
            price: item.price ?? itemData.price,
            status: item.status || 'unknown',
            offer_id: item.offer_id,
          };
        } catch (error) {
          console.error(`Error processing item ${item.id}:`, error);
          return null;
        }
      })
    );

    // Filter out null items
    const validItems = itemsWithDetails.filter(item => item !== null);

    // Log items summary by status
    console.log('[ml-get-campaign-items] === ITEMS SUMMARY ===');
    console.log(`Total items returned: ${validItems.length}`);
    console.log('Items by status:');
    const statusCounts: Record<string, number> = {};
    validItems.forEach(item => {
      const status = item.status?.toLowerCase() || 'unknown';
      statusCounts[status] = (statusCounts[status] || 0) + 1;
    });
    console.log(statusCounts);
    console.log('Sample items (first 3):');
    validItems.slice(0, 3).forEach(item => {
      console.log(`  - ${item.id}: ${item.title} (status: ${item.status})`);
    });

    console.log('Return:', {
      campaign_id: campaign_id,
      total_items: validItems.length,
      items_sample: validItems.slice(0, 3)
    });

    return new Response(
      JSON.stringify({ items: validItems }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('Error in ml-get-campaign-items:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
