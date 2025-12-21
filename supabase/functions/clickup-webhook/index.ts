import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Only accept POST requests
  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }), 
      { 
        status: 405, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }

  try {
    // Parse ClickUp webhook payload
    const payload = await req.json();
    
    console.log('ClickUp webhook received:', {
      event: payload.event,
      webhook_id: payload.webhook_id,
      task_id: payload.task_id,
      timestamp: new Date().toISOString()
    });

    // Create Supabase client for broadcasting
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Broadcast event to all connected clients via Realtime
    const channel = supabase.channel('clickup-events');
    
    await channel.send({
      type: 'broadcast',
      event: 'clickup-update',
      payload: {
        event: payload.event,
        task_id: payload.task_id,
        history_items: payload.history_items || [],
        task_data: payload.task || {},
        webhook_id: payload.webhook_id,
        timestamp: new Date().toISOString()
      }
    });

    console.log('Event broadcasted successfully');

    // Return success to ClickUp
    return new Response(
      JSON.stringify({ 
        success: true,
        message: 'Webhook received and broadcasted'
      }), 
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('Error processing ClickUp webhook:', error);
    
    return new Response(
      JSON.stringify({ 
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error'
      }), 
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
