import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Validate authentication
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    );

    const jwt = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(jwt);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate user role using service role
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: roleData } = await supabaseAdmin
      .from('user_roles')
      .select('role, linked_owner_id')
      .eq('user_id', user.id)
      .single();

    if (!roleData || !['admin', 'funcionario', 'cliente'].includes(roleData.role)) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: Access denied' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Fetching ML accounts for role: ${roleData.role}`);

    // Fetch accounts based on role
    let query = supabaseAdmin
      .from('ml_tokens')
      .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, data_inicio, data_conclusao, anuncios, pesquisa_mercado');

    // If cliente, filter to only their linked account
    if (roleData.role === 'cliente') {
      if (!roleData.linked_owner_id) {
        return new Response(
          JSON.stringify({ accounts: [] }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      query = query.eq('owner_id', roleData.linked_owner_id);
    }

    const { data: accounts, error } = await query.order('created_at', { ascending: false });

    if (error) {
      console.error("Error fetching accounts:", error);
      throw error;
    }

    console.log(`Found ${accounts?.length || 0} accounts`);

    return new Response(
      JSON.stringify({ accounts: accounts || [] }),
      { 
        headers: { 
          ...corsHeaders, 
          "Content-Type": "application/json" 
        } 
      }
    );
  } catch (error: any) {
    console.error("Error in ml-get-all-accounts:", error);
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
