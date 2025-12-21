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
    // Configuração da PONTE:
    // Conecta no banco do Lovable (cesatohbarlbsfohtedh) usando as credenciais do .env
    const LOVABLE_URL = "https://cesatohbarlbsfohtedh.supabase.co"
    const LOVABLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNlc2F0b2hiYXJsYnNmb2h0ZWRoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTkyMjUxOTYsImV4cCI6MjA3NDgwMTE5Nn0.4qRP560IWRG89Kbj-hJwH_KxZ3AV7rAWwH0xHrlqx-w"

    const supabase = createClient(LOVABLE_URL, LOVABLE_KEY)

    const body = await req.json();
    console.log("Received market research data:", { clickup_task_id: body.clickup_task_id, mm_ref: body.mm_ref });

    // Validar campos obrigatórios
    if (!body.clickup_task_id || !body.query || !body.url || !body.timestamp) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: clickup_task_id, query, url, timestamp' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Inserir nova pesquisa (SEMPRE cria uma nova, permitindo histórico)
    const { data, error } = await supabase
      .from('market_research')
      .insert({
        clickup_task_id: body.clickup_task_id,
        mm_ref: body.mm_ref, // Salva o identificador único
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
        JSON.stringify({ error: error.message, details: error }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log("Market research saved successfully:", data.id);
    return new Response(
      JSON.stringify({ success: true, id: data.id, created: true }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error("Error in market-research-callback:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});