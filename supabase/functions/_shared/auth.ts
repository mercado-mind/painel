import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

export async function validateAuth(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    console.error('Auth validation failed: Missing authorization header');
    throw new Error('Unauthorized: Missing authorization header');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  
  if (!supabaseUrl || !supabaseServiceKey) {
    console.error('Auth validation failed: Missing Supabase environment variables');
    throw new Error('Server configuration error');
  }

  const jwt = authHeader.replace('Bearer ', '');
  
  // Use admin client to validate JWT
  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

  console.log('Validating auth token with admin client...');
  
  // admin.getUser validates the JWT and returns the user
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(jwt);

  if (error) {
    console.error('Auth validation failed:', error.message);
    throw new Error(`Unauthorized: ${error.message}`);
  }

  if (!user) {
    console.error('Auth validation failed: No user found');
    throw new Error('Unauthorized: Invalid token');
  }

  console.log('Auth validation successful for user:', user.id);
  
  // Return a regular client for subsequent operations
  const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? '');
  
  return { user, supabase };
}

export async function validateOwnerAccess(
  supabase: any,
  userId: string,
  ownerId: string
): Promise<boolean> {
  if (ownerId === userId) {
    return true;
  }

  // Use service role to bypass RLS
  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  const { data: roleData } = await supabaseAdmin
    .from('user_roles')
    .select('role, linked_owner_id')
    .eq('user_id', userId)
    .single();
  
  return (
    roleData?.role === 'admin' ||
    roleData?.role === 'funcionario' ||  // Funcionários têm acesso a todas as contas
    (roleData?.role === 'cliente' && roleData?.linked_owner_id === ownerId)
  );
}

export async function validateAdminAccess(
  supabase: any,
  userId: string
): Promise<boolean> {
  // Use service role to bypass RLS
  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  const { data: roleData } = await supabaseAdmin
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .single();
  
  return roleData?.role === 'admin';
}
