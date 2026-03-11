import rateLimit from 'express-rate-limit';

// Limite Global para proteger a API de DDoS e Spam pesado
export const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 1000, // Limite de 1000 requisições por IP por janela (15 min)
    message: { error: "Muitas requisições. Por favor, tente novamente mais tarde." },
    standardHeaders: true, // Retorna os headers de RateLimit
    legacyHeaders: false, // Desabilita os headers X-RateLimit-*
});

// Limite mais restrito para rotas pesadas (ex: sincronização manual com ML)
export const syncLimiter = rateLimit({
    windowMs: 5 * 60 * 1000, // 5 minutos
    max: 10, // Max 10 sincronizações completas a cada 5 minutos por IP
    message: { error: "Você está sincronizando muitas vezes. Aguarde alguns minutos." },
    standardHeaders: true,
    legacyHeaders: false,
});
