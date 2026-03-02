import { supabase } from "@/integrations/supabase/client";

const API_BASE_URL = import.meta.env.VITE_API_URL ||
    (import.meta.env.PROD ? "" : "http://localhost:3000");

export async function apiRequest(endpoint: string, options: RequestInit = {}) {
    let sessionData = await supabase.auth.getSession();
    let accessToken = sessionData.data.session?.access_token;

    const headers = {
        'Content-Type': 'application/json',
        ...options.headers,
    } as HeadersInit;

    if (accessToken) {
        (headers as any)['Authorization'] = `Bearer ${accessToken}`;
    }

    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;

    let response = await fetch(url, {
        ...options,
        headers,
    });

    // Se receber 401, tentar renovar o token e tentar novamente
    if (response.status === 401) {
        console.warn('⚠️ Recebido 401, tentando renovar sessão...');
        const { data, error } = await supabase.auth.refreshSession();

        if (!error && data.session) {
            console.log('✅ Sessão renovada com sucesso');
            accessToken = data.session.access_token;
            (headers as any)['Authorization'] = `Bearer ${accessToken}`;

            // Re-tentar a requisição original
            response = await fetch(url, {
                ...options,
                headers,
            });
        } else {
            console.error('❌ Falha ao renovar sessão:', error);
        }
    }

    if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        const message = errorBody.error || errorBody.message || 'Erro na requisição API';
        const error: any = new Error(message);
        error.status = response.status;
        error.data = errorBody;
        throw error;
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
    let sessionData = await supabase.auth.getSession();
    let accessToken = sessionData.data.session?.access_token;

    const headers: any = {};
    if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
    }

    // Note: Do NOT set Content-Type header when sending FormData, 
    // the browser sets it automatically with the boundary.

    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;

    let response = await fetch(url, {
        method: 'POST',
        headers,
        body: formData,
    });

    if (response.status === 401) {
        console.warn('⚠️ Recebido 401 em multipart, tentando renovar sessão...');
        const { data, error } = await supabase.auth.refreshSession();

        if (!error && data.session) {
            console.log('✅ Sessão renovada com sucesso');
            accessToken = data.session.access_token;
            headers['Authorization'] = `Bearer ${accessToken}`;

            // Re-tentar a requisição original
            response = await fetch(url, {
                method: 'POST',
                headers,
                body: formData,
            });
        }
    }

    if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(errorBody.error || errorBody.message || 'Erro na requisição API');
    }

    return response.json();
}
