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
    const { owner_id, campaign_id } = await req.json();

    if (!owner_id || !campaign_id) {
      throw new Error('owner_id and campaign_id are required');
    }

    console.info('Fetching eligible items for campaign:', campaign_id, 'owner:', owner_id);
    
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

    // Fetch eligible items from Mercado Livre API
    console.info('Calling eligible items endpoint...');
    const response = await fetch(
      `https://api.mercadolibre.com/seller-promotions/campaigns/${campaign_id}/eligible_items`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/json'
        }
      }
    );

    let items = [];

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Failed to fetch eligible items:', response.status, errorText);
      
      // If 404, this campaign type (SMART/UNHEALTHY_STOCK) doesn't support eligible_items endpoint
      // Return empty array - frontend will handle using campaign items instead
      if (response.status === 404) {
        console.info('Eligible items endpoint not available for this campaign type (likely SMART/UNHEALTHY_STOCK), returning empty array');
        items = [];
      } else {
        throw new Error(`Failed to fetch eligible items: ${response.status}`);
      }
    } else {
      const data = await response.json();
      console.info('Eligible items fetched:', data);

      // Transform to simpler format
      items = (data.results || []).map((item: any) => ({
        id: item.id,
        title: item.title,
        price: item.price,
        available_quantity: item.available_quantity,
        thumbnail: item.thumbnail
      }));

      console.info(`Processed ${items.length} eligible items`);
    }

    return new Response(
      JSON.stringify({ campaign_id, items }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );

  } catch (error: any) {
    console.error('Error in ml-get-campaign-eligible:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400 
      }
    );
  }
});
