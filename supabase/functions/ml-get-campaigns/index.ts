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
    const { owner_id } = await req.json();

    if (!owner_id) {
      return new Response(
        JSON.stringify({ error: 'owner_id é obrigatório' }),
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

    console.log('Fetching campaigns for seller:', userData.ml_user_id);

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
    
    console.log('Raw API response:', JSON.stringify(campaignsData, null, 2));
    
    // A API retorna um objeto com a propriedade `results`
    const results = campaignsData?.results || [];
    
    // Incluir todas as campanhas sem filtro por tipo
    const allCampaigns = results;

    console.log('Parsed campaigns:', {
      isObject: typeof campaignsData === 'object' && !Array.isArray(campaignsData),
      total_results: results.length,
      total_campaigns: allCampaigns.length,
      types: Array.from(new Set(allCampaigns.map((c: any) => c.type))),
    });

    return new Response(
      JSON.stringify({ campaigns: allCampaigns }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('Error in ml-get-campaigns:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
