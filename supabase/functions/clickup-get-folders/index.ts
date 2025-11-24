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
    console.log('Fetching ClickUp folders...');
    
    const clickupApiKey = Deno.env.get('CHAVE_CLICKUP');
    if (!clickupApiKey) {
      throw new Error('CHAVE_CLICKUP not configured');
    }

    const response = await fetch('https://api.clickup.com/api/v2/space/90137342754/folder', {
      method: 'GET',
      headers: {
        'Authorization': clickupApiKey,
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`ClickUp API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log('ClickUp folders fetched successfully');

    // Extract folders with id, name, and lists
    const folders = data.folders?.map((folder: any) => ({
      id: folder.id,
      name: folder.name,
      lists: folder.lists?.map((list: any) => ({
        id: list.id,
        name: list.name,
      })) || [],
    })) || [];

    return new Response(
      JSON.stringify({ folders }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );
  } catch (error) {
    console.error('Error fetching ClickUp folders:', error);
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
