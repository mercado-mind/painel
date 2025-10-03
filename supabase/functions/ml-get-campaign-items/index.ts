import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { owner_id, campaign_id } = await req.json();

    if (!owner_id || !campaign_id) {
      return new Response(
        JSON.stringify({ error: 'owner_id e campaign_id são obrigatórios' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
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

    let accessToken = tokenData.access_token;

    // Check if token is expired
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();
    
    if (expiresAt <= now) {
      console.log('Token expired, refreshing...');
      
      const { data: refreshData, error: refreshError } = await supabase.functions.invoke('ml-refresh-token', {
        body: { owner_id, refresh_token: tokenData.refresh_token }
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

    // Get items participating in campaign
    const { data: participatingData, error: participatingError } = await supabase.functions.invoke(
      'ml-get-campaign-participating',
      { body: { owner_id, campaign_id } }
    );

    if (participatingError) {
      throw new Error('Erro ao buscar itens da campanha');
    }

    const items = participatingData.items || [];

    // Get ml_user_id (client_id) from token data
    const { data: userData, error: userError } = await supabase
      .from('ml_tokens')
      .select('ml_user_id')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (userError || !userData) {
      console.error('Error fetching ml_user_id:', userError);
      throw new Error('User ID não encontrado');
    }

    console.log('Payload Final:', {
      ml_user_id: userData.ml_user_id,
      campaign_id: campaign_id,
      owner_id: owner_id,
      api_url: `https://api.mercadolibre.com/seller-promotions/users/${userData.ml_user_id}?app_version=v2`
    });

    // Get all promotions for this user in one call
    const userPromosResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/users/${userData.ml_user_id}?app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      }
    );

    let promotionsMap: Record<string, any> = {};
    if (userPromosResponse.ok) {
      const userPromosData = await userPromosResponse.json();
      
      console.log('Before Filter:', {
        total_promotions: userPromosData.promotions?.length || 0,
        promotions_sample: userPromosData.promotions?.slice(0, 3) || []
      });
      
      // Filter only DEAL and SELLER_CAMPAIGN promotions
      const validPromotions = userPromosData.promotions?.filter((p: any) => 
        p.type === 'DEAL' || p.type === 'SELLER_CAMPAIGN'
      ) || [];
      
      // Create a map of item_id -> promotions for quick lookup
      validPromotions.forEach((promo: any) => {
        promo.items?.forEach((item: any) => {
          if (!promotionsMap[item.id]) {
            promotionsMap[item.id] = [];
          }
          promotionsMap[item.id].push({
            id: promo.id,
            applied_price: item.price,
          });
        });
      });
    }

    // Get detailed info for each item including prices
    const itemsWithDetails = await Promise.all(
      items.map(async (item: any) => {
        try {
          // Get item details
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

          // Get campaign price from promotions map
          let campaignPrice = item.price;
          const itemPromotions = promotionsMap[item.id] || [];
          const activeCampaign = itemPromotions.find((p: any) => p.id === campaign_id);
          if (activeCampaign && activeCampaign.applied_price) {
            campaignPrice = activeCampaign.applied_price;
          }

          return {
            id: item.id,
            title: itemData.title,
            thumbnail: itemData.thumbnail,
            price: itemData.price,
            campaign_price: campaignPrice,
            sku: itemData.seller_custom_field || null,
          };
        } catch (error) {
          console.error(`Error processing item ${item.id}:`, error);
          return null;
        }
      })
    );

    // Filter out null items
    const validItems = itemsWithDetails.filter(item => item !== null);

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
