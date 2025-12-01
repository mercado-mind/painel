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
    // Helper to get headers with current session
    const getHeaders = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const headers: Record<string, string> = {
        ...(options?.headers || {}),
      };

      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      return headers;
    };

    // First attempt
    let headers = await getHeaders();
    if (!headers['Authorization']) {
      // Try to refresh if no token initially
      const { data: refreshData } = await supabase.auth.refreshSession();
      if (refreshData.session?.access_token) {
        headers['Authorization'] = `Bearer ${refreshData.session.access_token}`;
      } else {
        return {
          data: null,
          error: { message: 'Não autenticado. Por favor, faça login.' }
        };
      }
    }

    let result = await supabase.functions.invoke(functionName, {
      body: options?.body,
      headers,
    });

    // Check for JWT expired error
    const isJwtExpired = result.error && (
      result.error.message?.includes('JWT expired') ||
      result.error.code === 'PGRST303' ||
      (result.error.context?.status === 401) // Edge functions might return 401
    );

    if (isJwtExpired) {
      console.log('[invokeFunction] JWT expired, refreshing session and retrying...');

      // Force refresh session
      const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();

      if (refreshError || !refreshData.session) {
        console.error('[invokeFunction] Failed to refresh session during retry:', refreshError);
        return result; // Return original error
      }

      // Update headers with new token
      headers['Authorization'] = `Bearer ${refreshData.session.access_token}`;

      // Retry the request
      result = await supabase.functions.invoke(functionName, {
        body: options?.body,
        headers,
      });

      if (!result.error) {
        console.log('[invokeFunction] Retry successful');
      }
    }

    return result;
  } catch (error: any) {
    console.error(`[invokeFunction] Error calling ${functionName}:`, error);
    return { data: null, error };
  }
}
