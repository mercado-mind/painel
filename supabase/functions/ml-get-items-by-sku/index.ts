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
    const { owner_id, sku } = await req.json();

    if (!owner_id || !sku) {
      return new Response(
        JSON.stringify({ error: 'owner_id and sku are required' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`Getting items with SKU: ${sku}`);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get access token
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, refresh_token, expires_at, ml_user_id')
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
      
      console.log('Token refreshed successfully');
    }

    // Get all user items and filter by SKU
    const userResponse = await fetch("https://api.mercadolibre.com/users/me", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!userResponse.ok) {
      throw new Error("Failed to fetch user info");
    }

    const userData = await userResponse.json();
    const userId = userData.id;

    console.log("User ID:", userId);

    // Get all active and paused items
    const statusesToFetch = ['active', 'paused'];
    let allItemIds: string[] = [];
    
    for (const status of statusesToFetch) {
      let offset = 0;
      const limit = 50;
      let hasMoreResults = true;
      
      while (hasMoreResults) {
        const listingsResponse = await fetch(
          `https://api.mercadolibre.com/users/${userId}/items/search?status=${status}&limit=${limit}&offset=${offset}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        if (listingsResponse.ok) {
          const listingsData = await listingsResponse.json();
          const results = listingsData.results || [];
          
          if (results.length === 0) {
            hasMoreResults = false;
          } else {
            allItemIds = [...allItemIds, ...results];
            offset += limit;
          }
        } else {
          hasMoreResults = false;
        }
      }
    }

    console.log(`Found ${allItemIds.length} total items (active + paused), filtering by SKU "${sku}"...`);

    // Fetch details and filter by SKU
    const matchingItems = [];

    for (const itemId of allItemIds) {
      try {
        const itemResponse = await fetch(
          `https://api.mercadolibre.com/items/${itemId}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        if (itemResponse.ok) {
          const itemData = await itemResponse.json();
          
          // Check SKU in attributes
          const attributes = itemData.attributes || [];
          const skuAttribute = attributes.find((attr: any) => attr.id === 'SELLER_SKU');
          const itemSku = skuAttribute?.value_name || '';

          if (itemSku && itemSku.toLowerCase().includes(sku.toLowerCase())) {
            console.log(`Item ${itemId} SKU="${itemSku}" matches search SKU="${sku}"`);
            matchingItems.push({
              id: itemData.id,
              title: itemData.title,
              price: itemData.price,
              thumbnail: itemData.thumbnail,
              status: itemData.status,
              sku: itemSku,
            });
          }
        }
      } catch (error) {
        console.error(`Error fetching item ${itemId}:`, error);
      }
    }

    console.log(`Found ${matchingItems.length} items with SKU matching "${sku}"`);
    matchingItems.forEach(item => console.log(`  - ${item.id}: ${item.title} (${item.status})`));

    return new Response(
      JSON.stringify({ items: matchingItems }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );

  } catch (error: any) {
    console.error('Error in ml-get-items-by-sku:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
