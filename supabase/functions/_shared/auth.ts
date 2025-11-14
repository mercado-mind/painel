import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

export async function validateAuth(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    throw new Error('Unauthorized: Missing authorization header');
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  );

  const jwt = authHeader.replace('Bearer ', '');
  const { data: { user }, error } = await supabase.auth.getUser(jwt);

  if (error || !user) {
    throw new Error('Unauthorized: Invalid token');
  }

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
