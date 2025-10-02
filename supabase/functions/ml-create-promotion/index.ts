import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { owner_id, promotion_data } = await req.json();
    console.log(`Creating promotion for owner: ${owner_id}`);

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

    let accessToken = tokenData.access_token;

    // Check if token is expired
    if (new Date(tokenData.expires_at) <= new Date()) {
      console.log("Token expired, refreshing...");
      const refreshResponse = await supabaseAdmin.functions.invoke('ml-refresh-token', {
        body: { owner_id, refresh_token: tokenData.refresh_token }
      });

      if (refreshResponse.error) throw new Error('Erro ao renovar token');
      accessToken = refreshResponse.data.access_token;
    }

    // Create promotion
    const createResponse = await fetch('https://api.mercadolibre.com/seller-promotions/items', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(promotion_data),
    });

    if (!createResponse.ok) {
      const errorData = await createResponse.json();
      console.error("ML API error:", errorData);
      throw new Error(errorData.message || 'Erro ao criar promoção');
    }

    const result = await createResponse.json();
    console.log("Promotion created successfully:", result);

    return new Response(
      JSON.stringify({ success: true, promotion: result }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-create-promotion:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
