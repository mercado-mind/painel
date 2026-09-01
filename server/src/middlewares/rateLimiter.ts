import rateLimit from 'express-rate-limit';

/**
 * Função auxiliar para identificar o usuário.
 * Prioriza o ID do usuário autenticado, caso contrário usa o IP real.
 */
const getUserOrIp = (req: any) => {
    // Se o middleware de auth já rodou, usamos o ID do usuário para o limite ser individual
    if (req.user?.id) {
        return `user:${req.user.id}`;
    }
    // Caso contrário (rotas públicas), usamos o IP capturado pelo 'trust proxy'
    return `ip:${req.ip || req.headers['x-forwarded-for']?.toString() || 'anon'}`;
};

// Limite Global: Protege a infraestrutura contra inundação (IP-based)
// Aumentado para 200 requisições a cada 15 minutos por IP
export const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 2000, // Generoso: 2000 req / 15 min por IP
    message: { error: "Muitas requisições. Por favor, aguarde alguns minutos." },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserOrIp,
    validate: { default: false }
});

// Auth: Login, Registro (Baseado em IP por segurança contra brute force)
export const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10, // Aumentado para 10 por minuto (seguro mas justo)
    message: { error: "Muitas tentativas de acesso. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserOrIp,
    validate: { default: false }
});

// Sync / Conectar ML: Ações pesadas de escrita ou sync
export const syncLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 15, // Aumentado para 15 por minuto por usuário (Generoso)
    message: { error: "Muitas solicitações de sincronização. Aguarde um momento." },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserOrIp,
    validate: { default: false }
});

// Sincronizacao completa de anuncios: operacao pesada e protegida tambem por
// lock distribuido por owner_id. Tres tentativas por minuto sao suficientes
// para absorver duplo clique/retry sem permitir polling agressivo desta rota.
export const listingsSyncLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 3,
    message: { error: "Muitas solicitacoes de sincronizacao. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserOrIp,
    validate: { default: false }
});

// UI Refresh / Métricas: Ações de leitura frequentes do painel
export const refreshLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60, // Super Generoso: 60 por minuto (1 por segundo) por usuário
    message: { error: "Muitas atualizações em curto tempo. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserOrIp,
    validate: { default: false }
});
