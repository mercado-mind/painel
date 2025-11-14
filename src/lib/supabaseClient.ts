import { supabase } from "@/integrations/supabase/client";

/**
 * Wrapper for supabase.functions.invoke that automatically includes auth headers
 */
export async function invokeFunction<T = any>(
  functionName: string,
  options?: {
    body?: any;
    headers?: Record<string, string>;
  }
): Promise<{ data: T | null; error: any }> {
  const { data: { session } } = await supabase.auth.getSession();
  
  const headers: Record<string, string> = {
    ...(options?.headers || {}),
  };
  
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }

  return supabase.functions.invoke(functionName, {
    body: options?.body,
    headers,
  });
}
