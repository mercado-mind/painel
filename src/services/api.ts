import axios from 'axios';
import { supabase } from '@/integrations/supabase/client';

// URL do Backend
const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
const API_URL = import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || (isLocal ? "https://ungnawn-georgette-nondeprecating.ngrok-free.dev/api" : "/api");

const api = axios.create({
    baseURL: API_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Interceptor para adicionar o Token do Supabase em cada requisição
api.interceptors.request.use(async (config) => {
    try {
        // 1. Tenta pegar do Supabase Client
        const { data } = await supabase.auth.getSession();
        let token = data.session?.access_token;

        // 2. Fallback para mm_session (usado pelo AuthProvider)
        if (!token) {
            try {
                const mmSession = localStorage.getItem('mm_session');
                if (mmSession && mmSession !== "undefined") {
                    token = JSON.parse(mmSession)?.access_token;
                }
            } catch (e) {
                console.warn("Erro ao ler mm_session no interceptor:", e);
            }
        }

        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        
        // Bypass ngrok warning
        config.headers['ngrok-skip-browser-warning'] = 'true';
        
    } catch (e) {
        console.error("Erro ao obter token para API:", e);
    }
    return config;
});

// Tratamento de erros
api.interceptors.response.use(
    (response) => response,
    (error) => {
        console.error('API Error:', error.response?.data || error.message);
        return Promise.reject(error);
    }
);

export default api;
