import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  try {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");
    const state = url.searchParams.get("state"); // owner_id

    // Get the frontend origin from environment or default
    const frontendUrl = Deno.env.get("FRONTEND_URL") || url.origin;

    if (error) {
      console.error("OAuth error:", error);
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    if (!code) {
      console.error("No authorization code received");
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    if (!state) {
      console.error("No owner_id (state) received");
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    const ownerId = state;

    console.log("Exchanging code for tokens...");

    // Exchange code for access token
    const clientId = Deno.env.get('ML_CLIENT_ID');
    const clientSecret = Deno.env.get('ML_CLIENT_SECRET');
    
    if (!clientId || !clientSecret) {
      console.error('ML_CLIENT_ID or ML_CLIENT_SECRET not configured');
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }
    
    const redirectUri = "https://cesatohbarlbsfohtedh.supabase.co/functions/v1/ml-oauth-callback";

    const tokenResponse = await fetch("https://api.mercadolibre.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code: code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error("Token exchange failed:", errorText);
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    const tokenData = await tokenResponse.json();
    console.log("Token exchange successful");

    // Get user info
    const userResponse = await fetch("https://api.mercadolibre.com/users/me", {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });

    if (!userResponse.ok) {
      console.error("Failed to fetch user info");
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    const userData = await userResponse.json();
    console.log("User ID:", userData.id);

    // Store tokens in database
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      console.error('ML_TOKEN_ENCRYPTION_KEY not configured');
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    // Encrypt tokens before storing
    const { data: encryptedAccessToken, error: encryptAccessError } = await supabase
      .rpc('encrypt_token', {
        token: tokenData.access_token,
        encryption_key: encryptionKey
      });

    const { data: encryptedRefreshToken, error: encryptRefreshError } = await supabase
      .rpc('encrypt_token', {
        token: tokenData.refresh_token,
        encryption_key: encryptionKey
      });

    if (encryptAccessError || encryptRefreshError || !encryptedAccessToken || !encryptedRefreshToken) {
      console.error('Token encryption failed:', encryptAccessError || encryptRefreshError);
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    // Check if user already exists
    const { data: existingToken } = await supabase
      .from("ml_tokens")
      .select("owner_id")
      .eq("ml_user_id", userData.id.toString())
      .single();

    // Use existing owner_id or the new one from state
    const finalOwnerId = existingToken?.owner_id || ownerId;

    const { error: dbError } = await supabase
      .from("ml_tokens")
      .upsert({
        owner_id: finalOwnerId,
        ml_user_id: userData.id.toString(),
        access_token: encryptedAccessToken,
        refresh_token: encryptedRefreshToken,
        expires_at: expiresAt.toISOString(),
        ml_user_data: userData,
      }, {
        onConflict: 'ml_user_id'
      });

    if (dbError) {
      console.error("Database error:", dbError);
      return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
    }

    console.log("Tokens stored successfully");

    // Redirect to frontend with success
    return Response.redirect(`${frontendUrl}/obrigado?auth=success`, 302);
  } catch (error: any) {
    console.error("Error in ml-oauth-callback:", error);
    const url = new URL(req.url);
    const frontendUrl = Deno.env.get("FRONTEND_URL") || url.origin;
    return Response.redirect(`${frontendUrl}/obrigado?auth=failed`, 302);
  }
});
