import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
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

    const supabaseAuth = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    );

    const jwt = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userAuthError } = await supabaseAuth.auth.getUser(jwt);

    if (userAuthError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create admin client with service role key for role validation (bypasses RLS)
    const adminSupabaseUrl = Deno.env.get("SUPABASE_URL");
    const adminSupabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseAdmin = createClient(adminSupabaseUrl ?? "", adminSupabaseServiceKey ?? "");

    // Validate user has admin or funcionario role using service role client
    const { data: userRoleData, error: userRoleError } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .single();

    if (userRoleError || !userRoleData || !['admin', 'funcionario'].includes(userRoleData.role)) {
      console.error("User role validation failed", { userRoleError, userRoleData });
      return new Response(
        JSON.stringify({ error: 'Forbidden: Admin or Funcionário role required' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log("=== CREATE EMPLOYEE REQUEST ===");
    const requestBody = await req.json();
    console.log("Full request body:", JSON.stringify(requestBody));

    const { email, password } = requestBody;
    const userName = (requestBody.user_name ?? requestBody.userName ?? requestBody.name ?? "").toString().trim();
    const rawRole = (requestBody.role ?? requestBody.userType ?? requestBody.user_type ?? requestBody.type)
      ?.toString()
      .trim()
      .toLowerCase();
    const normalizedRole = rawRole === 'cliente' ? 'cliente' : rawRole === 'admin' ? 'admin' : 'funcionario';
    const linkedOwnerId = (requestBody.linked_owner_id ?? requestBody.linkedOwnerId ?? requestBody.linkedOwner ?? requestBody.owner_id) || null;
    const listId = requestBody.list_id || null;
    const reunioes = requestBody.reunioes ?? 0;
    const anuncios = requestBody.anuncios ?? 0;
    const pesquisaMercado = requestBody.pesquisa_mercado ?? 0;
    const plano = requestBody.plano ?? 'Mind Start';
    const dataInicio = requestBody.data_inicio || null;
    const dataConclusao = requestBody.data_conclusao || null;

    console.log("Email received:", email);
    console.log("Raw role received:", rawRole);
    console.log("Normalized role:", normalizedRole);
    console.log("Linked owner received:", linkedOwnerId);
    console.log("Role type:", typeof rawRole);

    if (!email || !password) {
      console.error("Missing email or password");
      return new Response(
        JSON.stringify({ error: "Email e senha são obrigatórios" }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (password.length < 6) {
      console.error("Password too short");
      return new Response(
        JSON.stringify({ error: "A senha deve ter pelo menos 6 caracteres" }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create Supabase client with service role key (bypasses RLS)
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    
    console.log("Supabase URL configured:", !!supabaseUrl);
    console.log("Service Role Key configured:", !!supabaseKey);
    
    const supabase = createClient(supabaseUrl ?? "", supabaseKey ?? "");

    console.log("Creating employee user:", email);

    // Create user in Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (authError) {
      console.error("Auth error:", authError);
      return new Response(
        JSON.stringify({ error: authError.message }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!authData.user) {
      console.error("No user data returned");
      return new Response(
        JSON.stringify({ error: "Erro ao criar usuário" }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log("User created successfully:", authData.user.id);
    console.log("Now inserting role into user_roles table...");

    // Prepare role data with optional linked_owner_id
    const roleInsertData: any = {
      user_id: authData.user.id,
      role: normalizedRole,
      user_name: userName || null,
    };

    // If role is cliente and linked_owner_id is provided, add it
    if (normalizedRole === 'cliente' && linkedOwnerId) {
      roleInsertData.linked_owner_id = linkedOwnerId;
      console.log("Linking cliente to owner:", linkedOwnerId);
    } else if (normalizedRole === 'cliente') {
      console.warn("Cliente role requested but no linked_owner_id provided");
    }
    
    console.log("Final roleInsertData to be inserted:", JSON.stringify(roleInsertData));

    // Insert role in user_roles table (using service role, bypasses RLS)
    const { data: roleData, error: roleError } = await supabase
      .from("user_roles")
      .insert(roleInsertData)
      .select();

    if (roleError) {
      console.error("Role insertion error:", JSON.stringify(roleError));
      console.log("Attempting to clean up user...");
      await supabase.auth.admin.deleteUser(authData.user.id);
      return new Response(
        JSON.stringify({ 
          error: "Erro ao atribuir função ao usuário",
          details: roleError.message 
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log("Role inserted successfully:", roleData);

    // If cliente, update ml_tokens with additional information
    if (normalizedRole === 'cliente' && linkedOwnerId) {
      console.log("Updating ml_tokens with client limits...");
      const { error: updateError } = await supabase
        .from('ml_tokens')
        .update({
          reunioes,
          anuncios,
          pesquisa_mercado: pesquisaMercado,
          plano,
          list_id: listId,
          data_inicio: dataInicio,
          data_conclusao: dataConclusao
        })
        .eq('owner_id', linkedOwnerId);

      if (updateError) {
        console.error("Error updating ml_tokens:", updateError);
        // Don't fail the entire operation, just log the error
        console.warn("Failed to update ml_tokens but user was created successfully");
      } else {
        console.log("ml_tokens updated successfully with client limits");
      }
    }

    console.log(`${normalizedRole === 'cliente' ? 'Cliente' : 'Funcionário'} created successfully with role`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `${normalizedRole === 'cliente' ? 'Cliente' : 'Funcionário'} cadastrado com sucesso`,
        user_id: authData.user.id,
        role_assigned: true
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error("=== ERROR IN CREATE-EMPLOYEE ===");
    console.error("Error details:", error);
    console.error("Error message:", error.message);
    console.error("Error stack:", error.stack);
    return new Response(
      JSON.stringify({ error: error.message || "Erro interno do servidor" }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
