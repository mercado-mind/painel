import { supabase } from "@/integrations/supabase/client";

/**
 * Wrapper for supabase.functions.invoke that automatically includes auth headers
 * and handles session refresh when needed
 */
export async function invokeFunction<T = any>(
  functionName: string,
  options?: {
    body?: any;
    headers?: Record<string, string>;
  }
): Promise<{ data: T | null; error: any }> {
  try {
    // Try to get current session
    let { data: { session }, error: sessionError } = await supabase.auth.getSession();
    
    // If no session or session error, try to refresh
    if (!session || sessionError) {
      console.log('[invokeFunction] Session invalid or expired, attempting refresh...');
      const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
      
      if (refreshError || !refreshData.session) {
        console.error('[invokeFunction] Failed to refresh session:', refreshError);
        return { 
          data: null, 
          error: { message: 'Sessão expirada. Por favor, faça login novamente.' } 
        };
      }
      
      session = refreshData.session;
      console.log('[invokeFunction] Session refreshed successfully');
    }
    
    const headers: Record<string, string> = {
      ...(options?.headers || {}),
    };
    
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    } else {
      return { 
        data: null, 
        error: { message: 'Não autenticado. Por favor, faça login.' } 
      };
    }

    const result = await supabase.functions.invoke(functionName, {
      body: options?.body,
      headers,
    });
    
    return result;
  } catch (error: any) {
    console.error(`[invokeFunction] Error calling ${functionName}:`, error);
    return { data: null, error };
  }
}
