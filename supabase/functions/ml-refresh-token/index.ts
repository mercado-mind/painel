import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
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
    const authHeader = req.headers.get('authorization');
    const { owner_id } = await req.json();

    if (!owner_id) {
      throw new Error("owner_id is required");
    }

    // Check if this is an internal call using service role key
    const isServiceRoleCall = authHeader?.includes(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    
    if (!isServiceRoleCall) {
      // External call - validate user authentication
      const { user, supabase: authSupabase } = await validateAuth(req);
      const hasAccess = await validateOwnerAccess(authSupabase, user.id, owner_id);
      if (!hasAccess) {
        return new Response(
          JSON.stringify({ error: 'Forbidden: No access to this owner' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    } else {
      console.log('Internal service role call detected, skipping user authentication');
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Get the most recent token from database for this owner
    const { data: tokenData, error: dbError } = await supabase
      .from("ml_tokens")
      .select("*")
      .eq("owner_id", owner_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (dbError) {
      console.error("Database error:", dbError);
      throw new Error(`Database error: ${dbError.message}`);
    }

    if (!tokenData) {
      throw new Error("No authentication token found");
    }

    console.log("Refreshing token for ML user:", tokenData.ml_user_id);

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Decrypt the refresh token
    const { data: decryptedRefreshToken, error: decryptError } = await supabase
      .rpc('decrypt_token', {
        encrypted_token: tokenData.refresh_token,
        encryption_key: encryptionKey
      });

    if (decryptError || !decryptedRefreshToken) {
      console.error('Failed to decrypt refresh token:', decryptError);
      throw new Error('Failed to decrypt refresh token');
    }

    console.log("Refresh token decrypted successfully, length:", decryptedRefreshToken.length);

    const clientId = Deno.env.get('ML_CLIENT_ID');
    const clientSecret = Deno.env.get('ML_CLIENT_SECRET');
    
    if (!clientId || !clientSecret) {
      throw new Error('ML_CLIENT_ID or ML_CLIENT_SECRET not configured');
    }

    // Refresh the access token
    const tokenResponse = await fetch("https://api.mercadolibre.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: decryptedRefreshToken,
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error("Token refresh failed:", errorText);
      
      // Check if it's an invalid_grant error (token expired or revoked)
      try {
        const errorJson = JSON.parse(errorText);
        if (errorJson.error === 'invalid_grant') {
          throw new Error('REAUTH_REQUIRED: Refresh token is invalid or expired. User needs to reauthorize the application.');
        }
      } catch (e) {
        // If parsing fails, continue with generic error
      }
      
      throw new Error("Failed to refresh token");
    }

    const newTokenData = await tokenResponse.json();
    console.log("Token refreshed successfully");

    // Calculate new expiration time
    const expiresAt = new Date(Date.now() + newTokenData.expires_in * 1000);

    // Encrypt tokens before storing
    const { data: encryptedAccessToken, error: encryptAccessError } = await supabase
      .rpc('encrypt_token', {
        token: newTokenData.access_token,
        encryption_key: encryptionKey
      });

    const { data: encryptedRefreshToken, error: encryptRefreshError } = await supabase
      .rpc('encrypt_token', {
        token: newTokenData.refresh_token,
        encryption_key: encryptionKey
      });

    if (encryptAccessError || encryptRefreshError || !encryptedAccessToken || !encryptedRefreshToken) {
      console.error('Token encryption failed:', encryptAccessError || encryptRefreshError);
      throw new Error('Failed to encrypt tokens');
    }

    // Update tokens in database
    const { error: updateError } = await supabase
      .from("ml_tokens")
      .update({
        access_token: encryptedAccessToken,
        refresh_token: encryptedRefreshToken,
        expires_at: expiresAt.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", tokenData.id);

    if (updateError) {
      console.error("Failed to update tokens:", updateError);
      throw new Error("Failed to update tokens in database");
    }

    console.log("Tokens updated in database");

    // Return decrypted token for immediate use
    return new Response(
      JSON.stringify({ 
        access_token: newTokenData.access_token,
        success: true 
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in ml-refresh-token:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
