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
    const { item_id, owner_id } = await req.json();
    
    console.log(`Getting price for item ${item_id}`);
    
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

    // Get access token
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from('ml_tokens')
      .select('access_token, expires_at')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenData) {
      throw new Error('Token não encontrado');
    }

    // Decrypt token
    const { data: decryptedToken } = await supabaseAdmin.rpc('decrypt_token', {
      encrypted_token: tokenData.access_token,
      encryption_key: Deno.env.get('ML_TOKEN_ENCRYPTION_KEY') || ''
    });

    if (!decryptedToken) {
      throw new Error('Falha ao descriptografar o token');
    }

    let accessToken = decryptedToken;

    // Check if token is expired and refresh if needed
    const expiresAt = new Date(tokenData.expires_at);
    const now = new Date();
    if (expiresAt <= now) {
      console.log('Token expired, refreshing...');
      const { data: refreshData } = await supabaseAdmin.functions.invoke('ml-refresh-token', {
        body: { owner_id }
      });
      if (refreshData?.access_token) {
        accessToken = refreshData.access_token;
      }
    }

    // Get item price from ML API
    const priceResponse = await fetch(`https://api.mercadolibre.com/items/${item_id}/prices`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    if (!priceResponse.ok) {
      const errorText = await priceResponse.text();
      console.error('ML API Error:', errorText);
      throw new Error(`Erro ao buscar preço do item: ${priceResponse.status}`);
    }

    const priceData = await priceResponse.json();
    console.log('Price data:', priceData);

    // Find the lowest price among all prices (standard and promotion)
    let lowestPrice = null;
    
    if (priceData && Array.isArray(priceData.prices)) {
      const prices = priceData.prices
        .map((p: any) => p.amount)
        .filter((amount: number) => typeof amount === 'number' && amount > 0);

      if (prices.length > 0) {
        lowestPrice = Math.min(...prices);
      }
    }

    if (lowestPrice === null) {
      console.log('No valid price found');
      throw new Error('Nenhum preço válido encontrado para este item');
    }

    console.log('Lowest price found:', lowestPrice);

    return new Response(
      JSON.stringify({ 
        promotional_price: lowestPrice,
        full_data: priceData 
      }),
      { 
        headers: { 
          ...corsHeaders, 
          "Content-Type": "application/json" 
        } 
      }
    );
  } catch (error: any) {
    console.error("Error in ml-get-item-price:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { 
          ...corsHeaders, 
          "Content-Type": "application/json" 
        } 
      }
    );
  }
});
