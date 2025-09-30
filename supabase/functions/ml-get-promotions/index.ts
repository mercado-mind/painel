import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.58.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Parse request body
    let body;
    try {
      const text = await req.text();
      body = text ? JSON.parse(text) : {};
    } catch (e) {
      console.error('Failed to parse request body:', e);
      throw new Error('Invalid request body');
    }

    const { owner_id } = body;

    if (!owner_id) {
      throw new Error('owner_id is required');
    }

    console.info('Fetching promotions for owner:', owner_id);

    // Get access token and ml_user_id for this owner
    const { data: tokenData, error: tokenError } = await supabase
      .from('ml_tokens')
      .select('access_token, expires_at, refresh_token, ml_user_id')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (tokenError || !tokenData) {
      console.error('No tokens found for owner:', owner_id);
      throw new Error('Not authenticated with Mercado Livre');
    }

    let accessToken = tokenData.access_token;
    const sellerId = tokenData.ml_user_id;

    // Check if token is expired
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();

    if (expiresAt <= now) {
      console.info('Token expired, refreshing...');
      
      // Call refresh token function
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

    // Fetch promotions from Mercado Livre API using seller ID
    console.info('Fetching seller promotions for seller:', sellerId);
    const response = await fetch(
      `https://api.mercadolibre.com/seller-promotions/users/${sellerId}/promotions?app_version=v2`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/json'
        }
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Failed to fetch promotions:', response.status, errorText);
      throw new Error(`Failed to fetch promotions: ${response.status} - ${errorText}`);
    }

    const promotionsData = await response.json();
    console.info('Promotions fetched:', promotionsData);

    // Transform the response to a standardized format
    const campaigns = (promotionsData.results || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      type: p.type,
      start_date: p.start_date,
      end_date: p.end_date,
      items_count: p.items?.length || 0
    }));

    console.info(`Processed ${campaigns.length} promotions`);

    return new Response(
      JSON.stringify({ campaigns }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );

  } catch (error: any) {
    console.error('Error in ml-get-promotions:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400 
      }
    );
  }
});
