import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { validateAuth, validateOwnerAccess } from '../_shared/auth.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { user, supabase } = await validateAuth(req);
    const { owner_id, name, start_date, finish_date } = await req.json();
    
    const hasAccess = await validateOwnerAccess(supabase, user.id, owner_id);
    if (!hasAccess) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: No access to this owner' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    console.log(`Creating campaign: ${name} for owner: ${owner_id}`);
    
    // Get current time
    const now = new Date();
    const currentTime = now.toTimeString().slice(0, 8); // Format: HH:MM:SS
    
    // Format dates with current time (local format, no timezone)
    const formattedStartDate = `${start_date}T${currentTime}`;
    const formattedFinishDate = `${finish_date}T${currentTime}`;
    
    console.log(`Formatted dates: start=${formattedStartDate}, finish=${formattedFinishDate}`);

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // Get token
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from("ml_tokens")
      .select("access_token, expires_at, refresh_token")
      .eq("owner_id", owner_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (tokenError || !tokenData) {
      throw new Error("Token não encontrado");
    }

    // Get encryption key
    const encryptionKey = Deno.env.get("ML_TOKEN_ENCRYPTION_KEY");
    if (!encryptionKey) {
      throw new Error("ML_TOKEN_ENCRYPTION_KEY not configured");
    }

    // Decrypt access token
    const { data: decryptedAccessToken, error: decryptError } = await supabaseAdmin.rpc("decrypt_token", {
      encrypted_token: tokenData.access_token,
      encryption_key: encryptionKey,
    });

    if (decryptError || !decryptedAccessToken) {
      console.error("Token decryption failed:", decryptError);
      throw new Error("Failed to decrypt access token");
    }

    let accessToken = decryptedAccessToken;

    // Check if token is expired
    if (new Date(tokenData.expires_at) <= new Date()) {
      console.log("Token expired, refreshing...");
      const refreshResponse = await supabaseAdmin.functions.invoke("ml-refresh-token", {
        body: { owner_id, refresh_token: tokenData.refresh_token },
      });

      if (refreshResponse.error) throw new Error("Erro ao renovar token");
      accessToken = refreshResponse.data.access_token;
    }

    // Create campaign
    const campaignResponse = await fetch("https://api.mercadolibre.com/seller-promotions/promotions?app_version=v2", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        promotion_type: "SELLER_CAMPAIGN",
        name,
        sub_type: "FLEXIBLE_PERCENTAGE",
        start_date: formattedStartDate,
        finish_date: formattedFinishDate,
      }),
    });

    if (!campaignResponse.ok) {
      const errorData = await campaignResponse.json();
      console.error("ML API error:", errorData);
      throw new Error(errorData.message || "Erro ao criar campanha");
    }

    const result = await campaignResponse.json();
    console.log("Campaign created successfully:", result.id);

    return new Response(JSON.stringify({ success: true, campaign: result }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error in ml-create-campaign:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
