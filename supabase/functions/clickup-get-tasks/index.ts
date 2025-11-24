import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { listId } = await req.json();
    
    if (!listId) {
      throw new Error('listId is required');
    }

    console.log('Fetching ClickUp tasks for list:', listId);
    
    const clickupApiKey = Deno.env.get('CHAVE_CLICKUP');
    if (!clickupApiKey) {
      throw new Error('CHAVE_CLICKUP not configured');
    }

    const response = await fetch(
      `https://api.clickup.com/api/v2/list/${listId}/task?include_closed=true`,
      {
        method: 'GET',
        headers: {
          'Authorization': clickupApiKey,
          'Accept': 'application/json',
        },
      }
    );

    if (!response.ok) {
      throw new Error(`ClickUp API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log('ClickUp tasks fetched successfully');

    return new Response(
      JSON.stringify({ tasks: data.tasks || [] }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );
  } catch (error) {
    console.error('Error fetching ClickUp tasks:', error);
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
