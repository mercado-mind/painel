import rateLimit from 'express-rate-limit';

// Limite Global para proteger a API de DDoS e Spam pesado
export const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 1000, // Limite de 1000 requisições por IP por janela (15 min)
    message: { error: "Muitas requisições. Por favor, tente novamente mais tarde." },
    standardHeaders: true, // Retorna os headers de RateLimit
    legacyHeaders: false, // Desabilita os headers X-RateLimit-*
});

// Auth: Login, Cadastro, Recuperação de Senha (5 por minuto)
export const authLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minuto
    max: 5,
    message: { error: "Muitas tentativas de acesso. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        // Usa o IP real (considerando proxies como Cloudflare/nginx)
        return req.ip || req.headers['x-forwarded-for']?.toString() || 'anon';
    }
});

// Sync / Conectar ML (2 por minuto)
export const syncLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minuto
    max: 2,
    message: { error: "Muitas solicitações de conexão ou sincronização. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
});

// UI Refresh / Recarregar do painel (5 por minuto)
export const refreshLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minuto
    max: 5,
    message: { error: "Você está recarregando o painel muitas vezes. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
});
