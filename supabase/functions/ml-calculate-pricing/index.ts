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
    console.log('Fees data structure:', {
      type: typeof feesData,
      isArray: Array.isArray(feesData),
      keys: Object.keys(feesData),
      data: JSON.stringify(feesData, null, 2)
    });

    // Helper function to safely convert to number
    const num = (value: any): number | undefined => {
      const n = Number(value);
      return Number.isFinite(n) ? n : undefined;
    };

    // Determine if feesData is array or object
    const feeObj = Array.isArray(feesData) ? feesData[0] : feesData;
    
    console.log('Fee object to extract from:', {
      sale_fee_amount_raw: feeObj?.sale_fee_amount,
      sale_fee_details_gross_amount_raw: feeObj?.sale_fee_details?.gross_amount,
      sale_fee_details: feeObj?.sale_fee_details
    });

    // Extract sale fee with priority: sale_fee_amount first, then gross_amount from details
    let saleFee = num(feeObj?.sale_fee_amount);
    let saleFeeSource = 'sale_fee_amount';
    
    if (saleFee === undefined) {
      saleFee = num(feeObj?.sale_fee_details?.gross_amount);
      saleFeeSource = 'sale_fee_details.gross_amount';
    }
    
    if (saleFee === undefined) {
      saleFee = 0;
      saleFeeSource = 'default (0)';
    }

    console.log('ML Fee extracted:', {
      value: saleFee,
      source: saleFeeSource,
      type: typeof saleFee
    });

    // Calculate tax amount based on sale price
    const taxAmount = (promotional_price * taxRate) / 100;
    console.log('Tax calculation:', { promotional_price, taxRate, taxAmount });

    // Calculate total cost: Cost + ML Fee + Tax
    const totalCost = (cost_price || 0) + saleFee + taxAmount;
    console.log('Total cost breakdown:', {
      cost_price: cost_price || 0,
      saleFee,
      taxAmount,
      totalCost
    });

    // Calculate profit: Sale Price - Total Cost
    const profit = promotional_price - totalCost;
    const profitMargin = promotional_price > 0 ? (profit / promotional_price) * 100 : 0;
    
    console.log('Profit calculation:', {
      promotional_price,
      totalCost,
      profit,
      profitMargin
    });

    return new Response(
      JSON.stringify({
        promotional_price,
        cost_price: cost_price || 0,
        ml_fee: saleFee,
        tax_rate: taxRate,
        tax_amount: taxAmount,
        total_cost: totalCost,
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
