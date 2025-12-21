import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.58.0';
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
    const { owner_id, promotion_id, promotion_type } = await req.json();

    if (!owner_id || !promotion_id) {
      throw new Error('owner_id and promotion_id are required');
    }

    console.info('Fetching promotion validation for:', promotion_id, 'type:', promotion_type || 'not specified');
    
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

    // Get access token for this owner
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, expires_at, refresh_token')
      .eq('owner_id', owner_id)
      .single();

    if (tokenError || !tokenData) {
      console.error('No tokens found for owner:', owner_id);
      throw new Error('Not authenticated with Mercado Livre');
    }

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptError } = await supabase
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
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();

    if (expiresAt <= now) {
      console.info('Token expired, refreshing...');
      
      const { data: refreshData, error: refreshError } = await supabase.functions.invoke(
        'ml-refresh-token',
        { body: { owner_id } }
      );

      if (refreshError || !refreshData?.access_token) {
        throw new Error('Failed to refresh token');
      }

      accessToken = refreshData.access_token;
      console.info('Token refreshed successfully');
    }

    // Fetch promotion validation from Mercado Livre API
    console.info('Calling promotion validation endpoint...');
    const typeParam = promotion_type ? `&promotion_type=${promotion_type}` : '';
    const response = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${promotion_id}/items?app_version=v2${typeParam}`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/json'
        }
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Failed to fetch promotion validation:', response.status, errorText);
      
      // If it's a 400 or 404, return empty validations instead of throwing error
      if (response.status === 400 || response.status === 404) {
        console.info('Validation not available for this campaign, returning empty validations');
        return new Response(
          JSON.stringify({ promotion_id, validations: {} }),
          { 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 200 
          }
        );
      }
      
      throw new Error(`Failed to fetch promotion validation: ${response.status}`);
    }

    const data = await response.json();
    console.info('Promotion validation fetched:', data);

    // Transform results to include validation info
    const validations: Record<string, any> = {};
    
    if (data.results && Array.isArray(data.results)) {
      data.results.forEach((item: any) => {
        validations[item.id] = {
          status: item.status,
          price: item.price,
          original_price: item.original_price,
          min_discounted_price: item.min_discounted_price,
          max_discounted_price: item.max_discounted_price,
          suggested_discounted_price: item.suggested_discounted_price,
          meli_percentage: item.meli_percentage,
          seller_percentage: item.seller_percentage,
          offer_id: item.offer_id,
        };
      });
    }

    console.info(`Processed validation for ${Object.keys(validations).length} items`);

    return new Response(
      JSON.stringify({ promotion_id, validations }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );

  } catch (error: any) {
    console.error('Error in ml-get-promotion-validation:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400 
      }
    );
  }
});
