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
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id, item_ids, campaign_ids, price } = await req.json();

    if (!owner_id || !item_ids || !Array.isArray(item_ids) || !campaign_ids || !Array.isArray(campaign_ids) || !price) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: owner_id, item_ids (array), campaign_ids (array), price' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    console.log(`Adding ${item_ids.length} items to ${campaign_ids.length} campaigns with price ${price}`);
    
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

    // Get access token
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

    // Get campaign details first
    const campaignDetails: any[] = [];
    for (const campaignId of campaign_ids) {
      try {
        const campaignResponse = await fetch(
          `https://api.mercadolibre.com/seller-promotions/promotions/${campaignId}?app_version=v2`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        );

        if (campaignResponse.ok) {
          const campaign = await campaignResponse.json();
          campaignDetails.push({
            id: campaignId,
            promotion_type: campaign.promotion_type,
            name: campaign.name
          });
        }
      } catch (error) {
        console.error(`Error fetching campaign ${campaignId}:`, error);
      }
    }

    console.log(`Fetched details for ${campaignDetails.length} campaigns`);

    // Process each campaign
    const results = [];

    for (const campaign of campaignDetails) {
      const campaignResult: any = {
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        items_added: [],
        items_failed: []
      };

      // Get campaign items to check candidate status
      try {
        const campaignItemsResponse = await fetch(
          `https://api.mercadolibre.com/seller-promotions/promotions/${campaign.id}/items?promotion_type=${campaign.promotion_type}&app_version=v2`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        );

        if (!campaignItemsResponse.ok) {
          campaignResult.error = 'Não foi possível verificar os itens da campanha';
          results.push(campaignResult);
          continue;
        }

        const campaignItemsData = await campaignItemsResponse.json();
        const campaignItems = campaignItemsData.items || campaignItemsData.results || [];

        // Process each item
        for (const itemId of item_ids) {
          const matchingItems = campaignItems.filter((item: any) => (item.item_id || item.id) === itemId);
          
          // Check if already in campaign
          const hasStarted = matchingItems.some((item: any) => item.status === 'started');
          const hasPending = matchingItems.some((item: any) => item.status === 'pending');

          if (hasStarted || hasPending) {
            const status = hasStarted ? 'started' : 'pending';
            campaignResult.items_failed.push({
              item_id: itemId,
              error: `Item já está na campanha (${status})`
            });
            continue;
          }

          // Check if candidate
          const candidateEntry = matchingItems.find((item: any) => item.status === 'candidate');
          
          if (!candidateEntry) {
            campaignResult.items_failed.push({
              item_id: itemId,
              error: 'Item não é elegível para esta campanha'
            });
            continue;
          }

          // Try to add item
          const itemPayload: any = {
            promotion_id: campaign.id,
            promotion_type: campaign.promotion_type,
            deal_price: price
          };

          if (candidateEntry.offer_id) {
            itemPayload.offer_id = candidateEntry.offer_id;
          }

          const baseDelay = 200 + Math.random() * 100;
          await new Promise(resolve => setTimeout(resolve, baseDelay));

          try {
            const addResponse = await fetch(
              `https://api.mercadolibre.com/seller-promotions/items/${itemId}?app_version=v2`,
              {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify(itemPayload),
              }
            );

            if (addResponse.ok) {
              campaignResult.items_added.push({
                item_id: itemId,
                price: price
              });
            } else {
              const errorText = await addResponse.text();
              let errorMessage = 'Erro ao adicionar item';
              
              try {
                const errorData = JSON.parse(errorText);
                errorMessage = errorData.message || errorData.error || errorText;
              } catch (e) {
                errorMessage = errorText;
              }

              campaignResult.items_failed.push({
                item_id: itemId,
                error: errorMessage
              });
            }
          } catch (error: any) {
            campaignResult.items_failed.push({
              item_id: itemId,
              error: error.message || 'Erro desconhecido'
            });
          }
        }

        results.push(campaignResult);

      } catch (error: any) {
        campaignResult.error = error.message || 'Erro ao processar campanha';
        results.push(campaignResult);
      }
    }

    console.log('Results:', JSON.stringify(results, null, 2));

    return new Response(
      JSON.stringify({ results }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );

  } catch (error: any) {
    console.error('Error in ml-add-items-to-campaigns:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
