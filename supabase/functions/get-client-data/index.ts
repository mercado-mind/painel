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
    const { folderId } = await req.json();
    
    if (!folderId) {
      throw new Error('folderId is required');
    }

    console.log('Fetching client data for folder:', folderId);
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Find client by list_id matching any list in the folder
    const { data: clients, error } = await supabase
      .from('ml_tokens')
      .select('client_name, anuncios, pesquisa_mercado, list_id')
      .eq('list_id', folderId);

    if (error) {
      throw error;
    }

    if (!clients || clients.length === 0) {
      return new Response(
        JSON.stringify({ 
          client: null,
          anuncios: 0,
          pesquisa_mercado: 0
        }),
        { 
          headers: { 
            ...corsHeaders, 
            'Content-Type': 'application/json' 
          } 
        }
      );
    }

    const client = clients[0];

    return new Response(
      JSON.stringify({ 
        client: client.client_name,
        anuncios: client.anuncios || 0,
        pesquisa_mercado: client.pesquisa_mercado || 0
      }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );
  } catch (error) {
    console.error('Error fetching client data:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { 
        status: 500,
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );
  }
});
