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
    const { listIds, date_created_gt } = await req.json();
    
    if (!listIds || !Array.isArray(listIds) || listIds.length === 0) {
      throw new Error('listIds array is required');
    }

    console.log('Fetching ClickUp tasks for lists:', listIds);
    if (date_created_gt) {
      console.log('Filtering tasks created after:', new Date(date_created_gt).toISOString());
    }
    
    const clickupApiKey = Deno.env.get('CHAVE_CLICKUP');
    if (!clickupApiKey) {
      throw new Error('CHAVE_CLICKUP not configured');
    }

    // Fetch all tasks from all lists with pagination
    const allTasks: any[] = [];
    
    for (const listId of listIds) {
      let page = 0;
      let hasMore = true;
      
      while (hasMore) {
        // Build URL with optional date filter
        let url = `https://api.clickup.com/api/v2/list/${listId}/task?page=${page}&include_closed=true`;
        if (date_created_gt) {
          url += `&date_created_gt=${date_created_gt}`;
        }
        
        const response = await fetch(url,
          {
            method: 'GET',
            headers: {
              'Authorization': clickupApiKey,
              'Accept': 'application/json',
            },
          }
        );

        if (!response.ok) {
          console.error(`ClickUp API error for list ${listId}:`, response.status);
          break;
        }

        const data = await response.json();
        const tasks = data.tasks || [];
        
        // Log first task structure for debugging
        if (tasks.length > 0 && page === 0) {
          console.log('Sample task structure:', JSON.stringify({ 
            id: tasks[0].id, 
            custom_id: tasks[0].custom_id,
            name: tasks[0].name,
            tags: tasks[0].tags?.map((t: any) => t.name),
            url: tasks[0].url
          }));
        }
        
        if (tasks.length === 0) {
          hasMore = false;
        } else {
          allTasks.push(...tasks);
          page++;
          console.log(`Fetched ${tasks.length} tasks from list ${listId}, page ${page}`);
        }
      }
    }

    console.log(`Total tasks fetched: ${allTasks.length}`);

    return new Response(
      JSON.stringify({ tasks: allTasks }),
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
