import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('[receive-pricing] Received request');
    
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const requestData = await req.json();
    console.log('[receive-pricing] Request data:', JSON.stringify(requestData));

    // Validate required fields
    if (!requestData.clickup_task_id) {
      console.error('[receive-pricing] Missing required field: clickup_task_id');
      return new Response(
        JSON.stringify({ error: 'clickup_task_id é obrigatório' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Check if record already exists
    const { data: existingData, error: fetchError } = await supabase
      .from('item_pricing_pesquisa')
      .select('id')
      .eq('clickup_task_id', requestData.clickup_task_id)
      .maybeSingle();

    if (fetchError) {
      console.error('[receive-pricing] Error checking existing record:', fetchError);
      return new Response(
        JSON.stringify({ error: 'Erro ao verificar registro existente', details: fetchError }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    let result;
    
    if (existingData) {
      // Update existing record
      console.log('[receive-pricing] Updating existing record:', existingData.id);
      const { data: updateData, error: updateError } = await supabase
        .from('item_pricing_pesquisa')
        .update({
          mlb: requestData.mlb,
          title: requestData.title,
          url: requestData.url,
          images: requestData.images,
          input_data: requestData.input_data,
          fees_data: requestData.fees_data,
          shipping_data: requestData.shipping_data,
          result_data: requestData.result_data,
        })
        .eq('id', existingData.id)
        .select()
        .single();

      if (updateError) {
        console.error('[receive-pricing] Error updating record:', updateError);
        return new Response(
          JSON.stringify({ error: 'Erro ao atualizar registro', details: updateError }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        );
      }
      
      result = updateData;
      console.log('[receive-pricing] Record updated successfully');
    } else {
      // Insert new record
      console.log('[receive-pricing] Creating new record');
      const { data: insertData, error: insertError } = await supabase
        .from('item_pricing_pesquisa')
        .insert({
          clickup_task_id: requestData.clickup_task_id,
          mlb: requestData.mlb,
          title: requestData.title,
          url: requestData.url,
          images: requestData.images,
          input_data: requestData.input_data,
          fees_data: requestData.fees_data,
          shipping_data: requestData.shipping_data,
          result_data: requestData.result_data,
        })
        .select()
        .single();

      if (insertError) {
        console.error('[receive-pricing] Error inserting record:', insertError);
        return new Response(
          JSON.stringify({ error: 'Erro ao inserir registro', details: insertError }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        );
      }
      
      result = insertData;
      console.log('[receive-pricing] Record created successfully');
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        id: result.id,
        message: existingData ? 'Registro atualizado com sucesso' : 'Registro criado com sucesso'
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('[receive-pricing] Unexpected error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    return new Response(
      JSON.stringify({ error: 'Erro interno do servidor', details: errorMessage }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});