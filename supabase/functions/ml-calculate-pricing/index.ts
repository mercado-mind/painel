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
    const { item_id, owner_id, promotional_price, cost_price } = await req.json();
    
    console.log(`Calculating pricing for item ${item_id}`);
    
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

    // Get access token, tax rate, and ml_user_id
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from('ml_tokens')
      .select('access_token, expires_at, tax_rate, ml_user_id')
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
    const mlUserId = tokenData.ml_user_id;

    console.log(`Category: ${categoryId}, Listing Type: ${listingTypeId}, Price: ${promotional_price}, ML User: ${mlUserId}`);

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
    
    // Extract percentage_fee for calculation
    const percentageFee = num(feeObj?.sale_fee_details?.percentage_fee) ?? 0;
    const rawGrossAmount = num(feeObj?.sale_fee_details?.gross_amount) ?? num(feeObj?.sale_fee_amount) ?? 0;
    let saleFee = 0;
    let saleFeeSource = 'deferred';

    // Calculate shipping cost
    let shippingCost = 0;
    
    if (promotional_price >= 79) {
      // For prices >= 79, call shipping API
      console.log('Price >= 79, fetching shipping cost from API...');
      try {
        const shippingUrl = `https://api.mercadolibre.com/users/${mlUserId}/shipping_options/free?item_id=${item_id}&item_price=${promotional_price}`;
        console.log('[shipping] URL:', shippingUrl);
        
        const shippingResponse = await fetch(shippingUrl, {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });

        console.log('[shipping] Response status:', shippingResponse.status);

        if (shippingResponse.ok) {
          const shippingData = await shippingResponse.json();
          const dataPreview = JSON.stringify(shippingData)?.slice(0, 500);
          console.log('[shipping] Raw data preview:', dataPreview);
          
          // Try to extract list_cost from various possible structures
          let listCost: number | undefined;
          
          // Handle array response
          if (Array.isArray(shippingData) && shippingData.length > 0) {
            const first = shippingData[0];
            listCost = num(first?.coverage?.all_country?.list_cost) 
                    || num(first?.list_cost)
                    || num(first?.cost);
          } 
          // Handle object response
          else if (typeof shippingData === 'object') {
            listCost = num(shippingData?.coverage?.all_country?.list_cost)
                    || num(shippingData?.list_cost)
                    || num(shippingData?.cost);
          }
          
          if (listCost !== undefined && listCost > 0) {
            shippingCost = listCost;
            console.log('[shipping] Extracted list_cost:', shippingCost);
          } else {
            console.warn('[shipping] Could not extract list_cost from response, using 0');
            console.warn('[shipping] Full response:', JSON.stringify(shippingData));
          }
        } else {
          const errorText = await shippingResponse.text();
          console.warn('[shipping] API returned non-OK status:', shippingResponse.status, errorText);
        }
      } catch (shippingError) {
        console.error('[shipping] Error fetching shipping cost:', shippingError);
      }
    } else {
      // For prices < 79, use fixed_fee from sale_fee_details
      const fixedFee = num(feeObj?.sale_fee_details?.fixed_fee);
      if (fixedFee !== undefined) {
        shippingCost = fixedFee;
        console.log('[shipping] Using fixed_fee as shipping cost:', shippingCost);
      } else {
        console.warn('[shipping] No fixed_fee found for price < 79');
      }
    }

    console.log('Final shipping cost:', shippingCost);

    // Calculate ML fee using percentage when >= 79, otherwise use gross_amount - shipping
    if (promotional_price >= 79 && percentageFee > 0) {
      saleFee = (promotional_price * percentageFee) / 100;
      saleFeeSource = `percentage_fee (${percentageFee}%)`;
      console.log('[ML Fee] Using percentage_fee:', { percentageFee, promotional_price, saleFee });
    } else if (rawGrossAmount !== undefined && rawGrossAmount !== null) {
      const candidate = Math.max(0, rawGrossAmount - (shippingCost || 0));
      saleFee = Number.isFinite(candidate) ? candidate : 0;
      saleFeeSource = 'gross_amount - shipping';
      console.log('[ML Fee] Using gross_amount - shipping:', { rawGrossAmount, shippingCost, saleFee });
    } else {
      saleFee = 0;
      saleFeeSource = 'default (0)';
      console.log('[ML Fee] No valid calculation method found, using 0');
    }
    
    console.log('[ML Fee Debug]', {
      promotional_price,
      percentageFee,
      rawGrossAmount,
      shippingCost,
      saleFee,
      saleFeeSource,
      calculation: promotional_price >= 79 ? `${promotional_price} * ${percentageFee}% = ${saleFee}` : `${rawGrossAmount} - ${shippingCost} = ${saleFee}`,
      isNegative: saleFee < 0
    });

    // Calculate tax amount based on sale price
    const taxAmount = (promotional_price * taxRate) / 100;
    console.log('Tax calculation:', { promotional_price, taxRate, taxAmount });

    // Calculate total cost: Cost + ML Fee + Tax + Shipping
    const totalCost = (cost_price || 0) + saleFee + taxAmount + shippingCost;
    console.log('Total cost breakdown:', {
      cost_price: cost_price || 0,
      saleFee,
      taxAmount,
      shippingCost,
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
        shipping_cost: shippingCost,
        total_cost: totalCost,
        profit,
        profit_margin: profitMargin,
        fees_details: feeObj,
        sale_fee_source: saleFeeSource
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
