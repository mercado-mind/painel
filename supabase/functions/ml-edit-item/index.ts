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

    const { item_id, owner_id, updates } = await req.json();
    console.log(`Editing item: ${item_id} for owner: ${owner_id}`);

    // Validate user has access to this owner_id
    if (owner_id !== user.id) {
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role, linked_owner_id')
        .eq('user_id', user.id)
        .single();
      
      const hasAccess = 
        roleData?.role === 'admin' ||
        (roleData?.role === 'funcionario' && roleData?.linked_owner_id === owner_id) ||
        (roleData?.role === 'cliente' && roleData?.linked_owner_id === owner_id);
      
      if (!hasAccess) {
        return new Response(
          JSON.stringify({ error: 'Forbidden: No access to this owner' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    // Get token
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from('ml_tokens')
      .select('access_token, expires_at, refresh_token')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenData) {
      throw new Error('Token não encontrado');
    }

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptError } = await supabaseAdmin
      .rpc('decrypt_token', {
        encrypted_token: tokenData.access_token,
        encryption_key: encryptionKey
      });

    if (decryptError || !decryptedAccessToken) {
      console.error('Token decryption failed:', decryptError);
      throw new Error('Failed to decrypt access token');
    }

    let accessToken = decryptedAccessToken;

    // Check if token is expired
    if (new Date(tokenData.expires_at) <= new Date()) {
      console.log("Token expired, refreshing...");
      const refreshResponse = await supabaseAdmin.functions.invoke('ml-refresh-token', {
        body: { owner_id, refresh_token: tokenData.refresh_token }
      });

      if (refreshResponse.error) throw new Error('Erro ao renovar token');
      accessToken = refreshResponse.data.access_token;
    }

    // Edit item
    const editResponse = await fetch(`https://api.mercadolibre.com/items/${item_id}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updates),
    });

    if (!editResponse.ok) {
      const errorData = await editResponse.json();
      console.error("ML API error:", errorData);
      throw new Error(errorData.message || 'Erro ao editar anúncio');
    }

    const result = await editResponse.json();
    console.log("Item edited successfully:", result.id);

    return new Response(
      JSON.stringify({ success: true, item: result }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-edit-item:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
