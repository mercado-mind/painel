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
    const { owner_id } = await req.json();
    
    if (!owner_id) {
      throw new Error("owner_id is required");
    }

    const clientId = Deno.env.get('ML_CLIENT_ID');
    if (!clientId) {
      throw new Error('ML_CLIENT_ID not configured');
    }
    
    const redirectUri = encodeURIComponent("https://cesatohbarlbsfohtedh.supabase.co/functions/v1/ml-oauth-callback");
    const authUrl = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${clientId}&redirect_uri=${redirectUri}&prompt=login&state=${owner_id}`;
    
    return new Response(
      JSON.stringify({ callback_url: authUrl }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-verify-auth:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
