import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { validateAuth, validateOwnerAccess } from '../_shared/auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id, source_item_id, target_campaign_id } = await req.json();
    
    console.log(`Duplicating promotion from ${source_item_id} to campaign ${target_campaign_id}`);
    
    const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    // Get token
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from('ml_tokens')
      .select('access_token, expires_at, refresh_token')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenData) {
      throw new Error('Token não encontrado');
    }

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptError } = await supabaseAdmin
      .rpc('decrypt_token', {
        encrypted_token: tokenData.access_token,
        encryption_key: encryptionKey
      });

    if (decryptError || !decryptedAccessToken) {
      console.error('Token decryption failed:', decryptError);
      throw new Error('Failed to decrypt access token');
    }

    let accessToken = decryptedAccessToken;

    // Check if token is expired
    if (new Date(tokenData.expires_at) <= new Date()) {
      console.log("Token expired, refreshing...");
      const refreshResponse = await supabaseAdmin.functions.invoke('ml-refresh-token', {
        body: { owner_id, refresh_token: tokenData.refresh_token }
      });

      if (refreshResponse.error) throw new Error('Erro ao renovar token');
      accessToken = refreshResponse.data.access_token;
    }

    // Get source promotion details
    const promotionResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/items/${source_item_id}?app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      }
    );

    if (!promotionResponse.ok) {
      throw new Error('Erro ao buscar dados da promoção origem');
    }

    const promotionData = await promotionResponse.json();
    console.log("Source promotion data:", promotionData);

    // Get applied price from source promotion
    const appliedPrice = promotionData.price || promotionData.deal_price;
    if (!appliedPrice) {
      throw new Error('Não foi possível obter o preço aplicado na promoção origem');
    }

    // Check if item is already in target campaign
    const participatingResponse = await supabaseAdmin.functions.invoke('ml-get-campaign-participating', {
      body: { campaign_id: target_campaign_id, owner_id }
    });

    const participatingItems = participatingResponse.data?.items || [];
    const alreadyInCampaign = participatingItems.some(
      (item: any) => item.id === source_item_id
    );

    if (alreadyInCampaign) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          message: 'Produto já está na campanha destino' 
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Add item to target campaign with the same price
    const addToCampaignResponse = await fetch(
      `https://api.mercadolibre.com/seller-promotions/campaigns/${target_campaign_id}/items`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          item_id: source_item_id,
          deal_price: appliedPrice
        }),
      }
    );

    if (!addToCampaignResponse.ok) {
      const errorData = await addToCampaignResponse.json();
      console.error("ML API error:", errorData);
      throw new Error(errorData.message || 'Erro ao adicionar item na campanha');
    }

    const result = await addToCampaignResponse.json();
    console.log("Item added to campaign successfully");

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: 'Promoção duplicada com sucesso',
        data: result 
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-duplicate-promotion:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
