import { supabase } from "@/integrations/supabase/client";

const API_BASE_URL = import.meta.env.VITE_API_URL ||
    (import.meta.env.PROD ? "" : "http://localhost:3000");

// Função auxiliar para pegar a sessão do localStorage sem chamar o Supabase
function getLocalSession() {
    try {
        const sessionStr = localStorage.getItem('mm_session');
        if (!sessionStr) return null;
        return JSON.parse(sessionStr);
    } catch (e) {
        console.error("Erro ao ler sessão do localStorage:", e);
        return null;
    }
}

// Retorna uma sessão garantidamente válida (no pior caso, tenta revalidar com o refresh_token via nosso backend)
async function getValidSession() {
    let session = getLocalSession();
    
    // Auto-renovação: Checa se o token está a 5 minutos de expirar (ou já expirou) e tem refresh_token
    if (session?.expires_at && session?.refresh_token) {
        const expiresAtMs = session.expires_at * 1000;
        const isExpired = Date.now() >= (expiresAtMs - 5 * 60 * 1000); // 5 min margin
        
        if (isExpired) {
            try {
                // Chamamos nosso backend em vez do Supabase diretamente
                const url = `${API_BASE_URL}/api/auth/refresh`;
                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ refresh_token: session.refresh_token })
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data?.session) {
                        session = data.session;
                        localStorage.setItem('mm_session', JSON.stringify(session));
                    }
                } else {
                    const errorBody = await response.json().catch(() => ({}));
                    console.error("❌ Falha ao renovar sessão via backend. Usuário precisa logar novamente.", errorBody);
                    
                    // Se a renovação falhou, limpamos a sessão para forçar logout
                    localStorage.removeItem('mm_session');
                    localStorage.removeItem('mm_profile');
                    session = null;
                }
            } catch (e) {
                console.error("❌ Erro de conexão ao tentar renovar sessão:", e);
            }
        }
    }
    return session;
}

// Cache para evitar requisições idênticas simultâneas ou muito próximas (Throttle de 3s para GET)
const requestCache = new Map<string, { promise: Promise<any>, timestamp: number }>();

export async function apiRequest(endpoint: string, options: RequestInit & { noCache?: boolean } = {}) {
    const isGet = !options.method || options.method === 'GET';
    const cacheKey = `${endpoint}`;

    // Se for GET e estiver no cache nos últimos 3 segundos, retorna a mesma promessa/resultado
    if (isGet && !options.noCache) {
        const cached = requestCache.get(cacheKey);
        if (cached && (Date.now() - cached.timestamp < 3000)) {
            return cached.promise;
        }
    }

    const executeRequest = async () => {
        let session = await getValidSession();
        let accessToken = session?.access_token;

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

        if (!response.ok) {
            const errorBody = await response.json().catch(() => ({}));
            const message = errorBody.error || errorBody.message || 'Erro na requisição API';
            const error: any = new Error(message);
            error.status = response.status;
            error.data = errorBody;
            throw error;
        }

        return response.json();
    };

    const promise = executeRequest();

    if (isGet) {
        requestCache.set(cacheKey, { promise, timestamp: Date.now() });
        // Limpa o cache após o tempo de vida para não ficar com dados velhos se não for usado
        setTimeout(() => {
            const current = requestCache.get(cacheKey);
            if (current && current.promise === promise) {
                requestCache.delete(cacheKey);
            }
        }, 5000);
    }

    return promise;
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

export async function apiPatch(endpoint: string, body?: any) {
    return apiRequest(endpoint, {
        method: 'PATCH',
        body: body ? JSON.stringify(body) : undefined,
    });
}

export async function apiPostMultipart(endpoint: string, formData: FormData) {
    let session = await getValidSession();
    let accessToken = session?.access_token;

    const headers: any = {};
    if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
    }

    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    console.log(`[apiPostMultipart] Iniciando requisição para: ${url}`);

    try {
        let response = await fetch(url, {
            method: 'POST',
            headers,
            body: formData,
        });

        console.log(`[apiPostMultipart] Resposta recebida: ${response.status}`);

        if (!response.ok) {
            const errorBody = await response.json().catch(() => ({}));
            console.error(`[apiPostMultipart] Erro na resposta:`, errorBody);
            const message = errorBody.error || errorBody.message || 'Erro na requisição API';
            const error: any = new Error(message);
            error.status = response.status;
            error.data = errorBody;
            throw error;
        }

        return response.json();
    } catch (err: any) {
        console.error(`[apiPostMultipart] Erro na conexão:`, err.message);
        throw err;
    }
}
