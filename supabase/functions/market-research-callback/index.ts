import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseAdmin = createClient(supabaseUrl ?? "", supabaseServiceKey ?? "");

    const body = await req.json();
    console.log("Received market research data:", { clickup_task_id: body.clickup_task_id });

    // Validar campos obrigatórios
    if (!body.clickup_task_id || !body.query || !body.url || !body.timestamp) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: clickup_task_id, query, url, timestamp' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verificar se já existe uma pesquisa para esta tarefa
    const { data: existingResearch } = await supabaseAdmin
      .from('market_research')
      .select('id')
      .eq('clickup_task_id', body.clickup_task_id)
      .single();

    if (existingResearch) {
      // Atualizar pesquisa existente
      const { data, error } = await supabaseAdmin
        .from('market_research')
        .update({
          query: body.query,
          url: body.url,
          timestamp: body.timestamp,
          specialist_review: body.specialist_review || null,
          research_data: body,
          updated_at: new Date().toISOString()
        })
        .eq('clickup_task_id', body.clickup_task_id)
        .select()
        .single();

      if (error) {
        console.error("Error updating market research:", error);
        return new Response(
          JSON.stringify({ error: 'Failed to update market research', details: error.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      console.log("Market research updated successfully:", data.id);
      return new Response(
        JSON.stringify({ success: true, id: data.id, updated: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    } else {
      // Inserir nova pesquisa
      const { data, error } = await supabaseAdmin
        .from('market_research')
        .insert({
          clickup_task_id: body.clickup_task_id,
          query: body.query,
          url: body.url,
          timestamp: body.timestamp,
          specialist_review: body.specialist_review || null,
          research_data: body
        })
        .select()
        .single();

      if (error) {
        console.error("Error inserting market research:", error);
        return new Response(
          JSON.stringify({ error: 'Failed to save market research', details: error.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      console.log("Market research saved successfully:", data.id);
      return new Response(
        JSON.stringify({ success: true, id: data.id, created: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
  } catch (error) {
    console.error("Error in market-research-callback:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});