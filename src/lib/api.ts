import { supabase } from "@/integrations/supabase/client";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

export async function apiRequest(endpoint: string, options: RequestInit = {}) {
    const { data: { session } } = await supabase.auth.getSession();

    const headers = {
        'Content-Type': 'application/json',
        ...options.headers,
    } as HeadersInit;

    if (session?.access_token) {
        (headers as any)['Authorization'] = `Bearer ${session.access_token}`;
    }

    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;

    const response = await fetch(url, {
        ...options,
        headers,
    });

    if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(errorBody.error || errorBody.message || 'Erro na requisição API');
    }

    return response.json();
}

export async function apiGet(endpoint: string, params?: Record<string, string>) {
    let url = endpoint;
    if (params) {
        const queryString = new URLSearchParams(params).toString();
        url = `${endpoint}?${queryString}`;
    }
    return apiRequest(url, { method: 'GET' });
}

export async function apiPost(endpoint: string, body?: any) {
    return apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
    });
}

export async function apiPut(endpoint: string, body?: any) {
    return apiRequest(endpoint, {
        method: 'PUT',
        body: JSON.stringify(body),
    });
}

export async function apiDelete(endpoint: string, body?: any) {
    return apiRequest(endpoint, {
        method: 'DELETE',
        body: body ? JSON.stringify(body) : undefined,
    });
}

export async function apiPostMultipart(endpoint: string, formData: FormData) {
    const { data: { session } } = await supabase.auth.getSession();
    const headers: any = {};
    if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
    }

    // Note: Do NOT set Content-Type header when sending FormData, 
    // the browser sets it automatically with the boundary.

    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;

    const response = await fetch(url, {
        method: 'POST',
        headers,
        body: formData,
    });

    if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(errorBody.error || errorBody.message || 'Erro na requisição API');
    }

    return response.json();
}
