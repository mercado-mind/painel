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
    const { owner_id } = await req.json();

    if (!owner_id) {
      return new Response(
        JSON.stringify({ error: 'owner_id é obrigatório' }),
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
      return new Response(
        JSON.stringify({ error: 'User ID não encontrado' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Payload Final:', {
      ml_user_id: userData.ml_user_id,
      owner_id: owner_id,
      api_url: `https://api.mercadolibre.com/seller-promotions/users/${userData.ml_user_id}?app_version=v2`
    });

    // Get all campaigns for the user
    const campaignsResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/users/${userData.ml_user_id}?app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!campaignsResponse.ok) {
      const errorText = await campaignsResponse.text();
      console.error('ML API Error:', errorText);
      throw new Error(`Erro ao buscar campanhas: ${campaignsResponse.status}`);
    }

    const campaignsData = await campaignsResponse.json();
    
    console.log('Return:', {
      total_promotions: campaignsData.promotions?.length || 0,
      promotions_sample: campaignsData.promotions?.slice(0, 3) || []
    });
    
    // Filter campaigns by type (DEAL or SELLER_CAMPAIGN)
    const filteredCampaigns = campaignsData.promotions?.filter((campaign: any) => 
      campaign.type === 'DEAL' || campaign.type === 'SELLER_CAMPAIGN'
    ) || [];

    console.log('Return Filtered:', {
      filtered_count: filteredCampaigns.length,
      filtered_campaigns: filteredCampaigns
    });

    return new Response(
      JSON.stringify({ campaigns: filteredCampaigns }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('Error in ml-get-all-campaigns:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
