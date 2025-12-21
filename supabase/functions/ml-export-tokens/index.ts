import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      throw new Error('No authorization header');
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

    // Verify user authentication
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
    
    if (userError || !user) {
      console.error('Authentication error:', userError);
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if user is admin
    const { data: roleData, error: roleError } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .single();

    if (roleError || roleData?.role !== 'admin') {
      console.error('User is not admin:', user.id);
      return new Response(
        JSON.stringify({ error: 'Forbidden: Admin access required' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Admin user verified:', user.email);

    // Get encryption key
    const encryptionKey = Deno.env.get('ML_TOKEN_ENCRYPTION_KEY');
    if (!encryptionKey) {
      throw new Error('ML_TOKEN_ENCRYPTION_KEY not configured');
    }

    // Fetch all tokens
    const { data: tokens, error: fetchError } = await supabaseAdmin
      .from('ml_tokens')
      .select('*');

    if (fetchError) {
      console.error('Error fetching tokens:', fetchError);
      throw fetchError;
    }

    console.log(`Found ${tokens?.length || 0} tokens to decrypt`);

    // Decrypt all tokens
    const decryptedTokens = [];
    let successCount = 0;
    let errorCount = 0;

    for (const token of tokens || []) {
      try {
        // Decrypt access_token
        const { data: decryptedAccess, error: accessError } = await supabaseAdmin.rpc('decrypt_token', {
          encrypted_token: token.access_token,
          encryption_key: encryptionKey
        });

        if (accessError) {
          console.error(`Error decrypting access_token for ${token.ml_user_id}:`, accessError);
          errorCount++;
          continue;
        }

        // Decrypt refresh_token
        const { data: decryptedRefresh, error: refreshError } = await supabaseAdmin.rpc('decrypt_token', {
          encrypted_token: token.refresh_token,
          encryption_key: encryptionKey
        });

        if (refreshError) {
          console.error(`Error decrypting refresh_token for ${token.ml_user_id}:`, refreshError);
          errorCount++;
          continue;
        }

        decryptedTokens.push({
          owner_id: token.owner_id,
          ml_user_id: token.ml_user_id,
          client_name: token.client_name,
          access_token: decryptedAccess,
          refresh_token: decryptedRefresh,
          expires_at: token.expires_at,
          ml_user_data: token.ml_user_data,
          tax_rate: token.tax_rate,
          created_at: token.created_at,
          updated_at: token.updated_at
        });

        successCount++;
      } catch (error) {
        console.error(`Exception decrypting tokens for ${token.ml_user_id}:`, error);
        errorCount++;
      }
    }

    // Log audit trail
    const { data: userData } = await supabaseAdmin
      .from('user_roles')
      .select('user_name')
      .eq('user_id', user.id)
      .single();

    await supabaseAdmin
      .from('action_logs')
      .insert({
        user_id: user.id,
        user_name: userData?.user_name || user.email || 'Unknown Admin',
        owner_id: user.id,
        action_type: 'EXPORT_TOKENS_FOR_MIGRATION',
        action_details: {
          total_tokens_found: tokens?.length || 0,
          successfully_decrypted: successCount,
          failed_to_decrypt: errorCount,
          timestamp: new Date().toISOString()
        }
      });

    console.log(`Export completed: ${successCount} success, ${errorCount} errors`);

    // Generate CSV
    const csvHeaders = [
      'owner_id',
      'ml_user_id',
      'client_name',
      'access_token',
      'refresh_token',
      'expires_at',
      'tax_rate',
      'created_at',
      'updated_at'
    ];

    const csvRows = decryptedTokens.map(token => [
      token.owner_id,
      token.ml_user_id,
      token.client_name || '',
      token.access_token,
      token.refresh_token,
      token.expires_at,
      token.tax_rate || '',
      token.created_at,
      token.updated_at
    ]);

    const csvContent = [
      csvHeaders.join(','),
      ...csvRows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    return new Response(
      csvContent,
      { 
        status: 200, 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="ml-tokens-export-${new Date().toISOString().split('T')[0]}.csv"`
        } 
      }
    );

  } catch (error) {
    console.error('Error in ml-export-tokens:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
