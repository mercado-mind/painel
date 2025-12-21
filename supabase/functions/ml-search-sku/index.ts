import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { validateAuth, validateOwnerAccess } from '../_shared/auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { user, supabase: authSupabase } = await validateAuth(req);
    const { owner_id, sku } = await req.json();
    
    if (!owner_id || !sku) {
      return new Response(JSON.stringify({ error: 'owner_id e sku são obrigatórios' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    
    const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // Get token row (includes ml_user_id)
    const { data: tokenRow, error: tokenError } = await supabaseAdmin
      .from('ml_tokens')
      .select('access_token, ml_user_id, expires_at')
      .eq('owner_id', owner_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenRow) throw new Error('Token não encontrado');

    // Decrypt token
    const { data: decryptedToken } = await supabaseAdmin.rpc('decrypt_token', {
      encrypted_token: tokenRow.access_token,
      encryption_key: Deno.env.get('ML_TOKEN_ENCRYPTION_KEY') || ''
    });

    if (!decryptedToken) throw new Error('Falha ao descriptografar o token');

    let accessToken = decryptedToken as string;

    // Refresh if expired (best-effort)
    const expiresAt = new Date(tokenRow.expires_at);
    if (expiresAt <= new Date()) {
      try {
        const { data: refreshData } = await supabaseAdmin.functions.invoke('ml-refresh-token', { body: { owner_id } });
        if (refreshData?.access_token) accessToken = refreshData.access_token;
      } catch (e) {
        console.warn('Falha ao tentar refresh token, seguindo com token atual');
      }
    }

    const mlUserId = tokenRow.ml_user_id;
    const skuTrimmed = sku.trim();
    
    // First attempt: exact match with quotes
    const quotedSku = `"${skuTrimmed}"`;
    const query = encodeURIComponent(quotedSku);
    const url = `https://api.mercadolibre.com/users/${mlUserId}/items/search?seller_sku=${query}`;
    
    console.log('[sku-search] URL (quoted):', url);

    let res = await fetch(url, {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });

    console.log('[sku-search] Response status (quoted):', res.status);

    if (!res.ok) {
      const txt = await res.text();
      console.error('[sku-search] ML API error (quoted):', res.status, txt);
      return new Response(JSON.stringify({ error: 'Erro ao buscar SKU', status: res.status, details: txt }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    let data = await res.json();
    let item_ids: string[] = Array.isArray(data?.results) ? data.results : [];
    
    console.log('[sku-search] Results (quoted):', item_ids.length);

    // If no results with quotes, try without quotes (fallback)
    if (item_ids.length === 0) {
      console.log('[sku-search] No results with quotes, trying without quotes...');
      const queryUnquoted = encodeURIComponent(skuTrimmed);
      const urlUnquoted = `https://api.mercadolibre.com/users/${mlUserId}/items/search?seller_sku=${queryUnquoted}`;
      console.log('[sku-search] URL (unquoted):', urlUnquoted);

      res = await fetch(urlUnquoted, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });

      console.log('[sku-search] Response status (unquoted):', res.status);

      if (res.ok) {
        data = await res.json();
        item_ids = Array.isArray(data?.results) ? data.results : [];
        console.log('[sku-search] Results (unquoted):', item_ids.length);
      }
    }

    return new Response(JSON.stringify({ item_ids }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (error: any) {
    console.error('Error in ml-search-sku:', error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});