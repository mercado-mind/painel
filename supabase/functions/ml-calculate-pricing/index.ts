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
    const { item_id, owner_id, promotional_price, cost_price } = await req.json();
    console.log(`Calculating pricing for item ${item_id}`);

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

    // Get access token and tax rate
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from('ml_tokens')
      .select('access_token, expires_at, tax_rate')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenData) {
      throw new Error('Token não encontrado');
    }

    const taxRate = tokenData.tax_rate || 0;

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

    // Get item details to extract category_id and listing_type_id
    const itemResponse = await fetch(`https://api.mercadolibre.com/items/${item_id}`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    if (!itemResponse.ok) {
      const errorText = await itemResponse.text();
      console.error('ML API Error:', errorText);
      throw new Error(`Erro ao buscar item: ${itemResponse.status}`);
    }

    const itemData = await itemResponse.json();
    const categoryId = itemData.category_id;
    const listingTypeId = itemData.listing_type_id;

    console.log(`Category: ${categoryId}, Listing Type: ${listingTypeId}, Price: ${promotional_price}`);

    // Get ML fees
    const feesResponse = await fetch(
      `https://api.mercadolibre.com/sites/MLB/listing_prices?price=${promotional_price}&category_id=${categoryId}&listing_type_id=${listingTypeId}`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      }
    );

    if (!feesResponse.ok) {
      const errorText = await feesResponse.text();
      console.error('ML Fees API Error:', errorText);
      throw new Error(`Erro ao calcular taxas: ${feesResponse.status}`);
    }

    const feesData = await feesResponse.json();
    console.log('Fees data:', feesData);

    // Extract sale fee
    const saleFee = feesData[0]?.sale_fee_amount || 0;

    // Calculate final price
    // Formula: Cost + ML Fee + Tax
    const taxAmount = (promotional_price * taxRate) / 100;
    const totalCost = (cost_price || 0) + saleFee + taxAmount;
    const suggestedPrice = totalCost;

    // Calculate profit margin
    const profit = promotional_price - totalCost;
    const profitMargin = promotional_price > 0 ? (profit / promotional_price) * 100 : 0;

    return new Response(
      JSON.stringify({
        promotional_price,
        cost_price: cost_price || 0,
        ml_fee: saleFee,
        tax_rate: taxRate,
        tax_amount: taxAmount,
        total_cost: totalCost,
        suggested_price: suggestedPrice,
        profit,
        profit_margin: profitMargin,
        fees_details: feesData[0]
      }),
      { 
        headers: { 
          ...corsHeaders, 
          "Content-Type": "application/json" 
        } 
      }
    );
  } catch (error: any) {
    console.error("Error in ml-calculate-pricing:", error);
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
