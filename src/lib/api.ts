// Produção deve priorizar a URL de produção. Antes, a variável de homologação
// tinha precedência em qualquer build e podia fazer o front de `main` consultar
// uma API antiga de homologação (sem o contrato novo de paginação).
const API_BASE_URL = import.meta.env.PROD
    ? (import.meta.env.VITE_API_URL || "")
    : (import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || "http://localhost:3000");

const SESSION_KEY = "mm_session";
const PROFILE_KEY = "mm_profile";
const AUTH_EXPIRED_EVENT = "mm:auth-expired";
// O backend encerra a espera em 30s. A margem evita que o navegador aborte
// imediatamente antes de receber a resposta controlada da API.
const REFRESH_TIMEOUT_MS = 35_000;
const REFRESH_FAILURE_COOLDOWN_MS = 30_000;

type StoredSession = {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
    [key: string]: unknown;
};

function getLocalSession(): StoredSession | null {
    try {
        const sessionStr = localStorage.getItem(SESSION_KEY);
        if (!sessionStr || sessionStr === "undefined") return null;
        return JSON.parse(sessionStr);
    } catch (error) {
        console.error("Erro ao ler sessão do localStorage:", error);
        return null;
    }
}

function notifyExpiredSession() {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(PROFILE_KEY);
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
}

let refreshPromise: Promise<StoredSession | null> | null = null;
let refreshBlockedUntil = 0;
let lastTransientRefreshError: any = null;

async function refreshSessionOnce(refreshToken: string): Promise<StoredSession | null> {
    if (refreshPromise) return refreshPromise;
    if (Date.now() < refreshBlockedUntil && lastTransientRefreshError) {
        throw lastTransientRefreshError;
    }

    refreshPromise = (async () => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);

        try {
            const response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ refresh_token: refreshToken }),
                signal: controller.signal,
            });

            const data = await response.json().catch(() => ({}));

            if (response.ok && data?.session?.access_token) {
                localStorage.setItem(SESSION_KEY, JSON.stringify(data.session));
                refreshBlockedUntil = 0;
                lastTransientRefreshError = null;
                return data.session as StoredSession;
            }

            if (response.status === 400 || response.status === 401) {
                notifyExpiredSession();
                return null;
            }

            const error: any = new Error(data?.error || "Não foi possível renovar a sessão");
            error.status = response.status;
            throw error;
        } catch (error: any) {
            if (error?.name === "AbortError") {
                const timeoutError: any = new Error("A renovação da sessão demorou mais que o esperado");
                timeoutError.status = 504;
                refreshBlockedUntil = Date.now() + REFRESH_FAILURE_COOLDOWN_MS;
                lastTransientRefreshError = timeoutError;
                throw timeoutError;
            }
            if (!error?.status || error.status >= 500) {
                refreshBlockedUntil = Date.now() + REFRESH_FAILURE_COOLDOWN_MS;
                lastTransientRefreshError = error;
            }
            throw error;
        } finally {
            window.clearTimeout(timeout);
        }
    })().finally(() => {
        refreshPromise = null;
    });

    return refreshPromise;
}

async function getValidSession(forceRefresh = false): Promise<StoredSession | null> {
    const session = getLocalSession();
    if (!session) return null;

    const expiresAtMs = session.expires_at ? session.expires_at * 1000 : 0;
    const shouldRefresh = forceRefresh || (expiresAtMs > 0 && Date.now() >= expiresAtMs - 5 * 60 * 1000);

    if (!shouldRefresh) return session;

    if (!session.refresh_token) {
        notifyExpiredSession();
        return null;
    }

    return refreshSessionOnce(session.refresh_token);
}

const requestCache = new Map<string, { promise: Promise<any>; timestamp: number }>();

async function fetchWithSession(endpoint: string, options: RequestInit, session: StoredSession | null) {
    const headers = new Headers(options.headers);
    if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");

    if (session?.access_token) {
        headers.set("Authorization", `Bearer ${session.access_token}`);
    }

    const url = `${API_BASE_URL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
    return fetch(url, { ...options, headers });
}

export async function apiRequest(endpoint: string, options: RequestInit & { noCache?: boolean } = {}) {
    const isGet = !options.method || options.method === "GET";
    const cacheKey = endpoint;

    if (isGet && !options.noCache) {
        const cached = requestCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < 3000) return cached.promise;
    }

    const executeRequest = async () => {
        let session = await getValidSession();
        let response = await fetchWithSession(endpoint, options, session);

        if (response.status === 401 && session?.refresh_token) {
            const latestSession = getLocalSession();
            session = latestSession?.access_token !== session.access_token
                ? latestSession
                : await getValidSession(true);

            if (session?.access_token) {
                response = await fetchWithSession(endpoint, options, session);
            }
        }

        if (!response.ok) {
            const errorBody = await response.json().catch(() => ({}));

            if (response.status === 401) notifyExpiredSession();

            const error: any = new Error(errorBody.error || errorBody.message || "Erro na requisição API");
            error.status = response.status;
            error.data = errorBody;
            throw error;
        }

        if (response.status === 204) return null;
        const responseText = await response.text();
        return responseText ? JSON.parse(responseText) : null;
    };

    const promise = executeRequest();

    if (isGet && !options.noCache) {
        requestCache.set(cacheKey, { promise, timestamp: Date.now() });
        promise.catch(() => {
            if (requestCache.get(cacheKey)?.promise === promise) requestCache.delete(cacheKey);
        });
        window.setTimeout(() => {
            if (requestCache.get(cacheKey)?.promise === promise) requestCache.delete(cacheKey);
        }, 5000);
    }

    return promise;
}

export async function apiGet(endpoint: string, params?: Record<string, string>) {
    const url = params ? `${endpoint}?${new URLSearchParams(params).toString()}` : endpoint;
    return apiRequest(url, { method: "GET" });
}

export async function apiPost(endpoint: string, body?: any) {
    return apiRequest(endpoint, { method: "POST", body: JSON.stringify(body) });
}

export async function apiPut(endpoint: string, body?: any) {
    return apiRequest(endpoint, { method: "PUT", body: JSON.stringify(body) });
}

export async function apiDelete(endpoint: string, body?: any) {
    return apiRequest(endpoint, { method: "DELETE", body: body ? JSON.stringify(body) : undefined });
}

export async function apiPatch(endpoint: string, body?: any) {
    return apiRequest(endpoint, { method: "PATCH", body: body ? JSON.stringify(body) : undefined });
}

export async function apiPostMultipart(endpoint: string, formData: FormData) {
    let session = await getValidSession();
    const url = `${API_BASE_URL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

    const send = (currentSession: StoredSession | null) => fetch(url, {
        method: "POST",
        headers: currentSession?.access_token ? { Authorization: `Bearer ${currentSession.access_token}` } : {},
        body: formData,
    });

    let response = await send(session);
    if (response.status === 401 && session?.refresh_token) {
        session = await getValidSession(true);
        if (session) response = await send(session);
    }

    if (!response.ok) {
        if (response.status === 413) {
            const error = new Error("Limite de imagem atingido. Adicione fotos com até 5 MB.") as Error & { status: number };
            error.status = response.status;
            throw error;
        }
        const errorBody = await response.json().catch(() => ({}));
        if (response.status === 401) notifyExpiredSession();
        const error: any = new Error(errorBody.error || errorBody.message || "Erro na requisição API");
        error.status = response.status;
        error.data = errorBody;
        throw error;
    }

    return response.json();
}
