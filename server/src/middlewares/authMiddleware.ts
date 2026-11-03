import { Request, Response, NextFunction } from "express";
import { supabase } from "../config/supabase";
import { enrichObservabilityContext } from "../utils/observability";
import { createHash } from "crypto";

const AUTH_USER_CACHE_TTL_MS = 30_000;
const authUserCache = new Map<string, { user: any; expiresAt: number }>();
const authUserValidations = new Map<string, Promise<any | null>>();

const tokenCacheKey = (token: string) => createHash("sha256").update(token).digest("hex");

const getAuthenticatedUser = async (token: string) => {
    const key = tokenCacheKey(token);
    const cached = authUserCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.user;
    if (cached) authUserCache.delete(key);

    const pending = authUserValidations.get(key);
    if (pending) return pending;

    const validation = supabase.auth.getUser(token)
        .then(({ data: { user }, error }) => {
            if (error || !user) return null;
            authUserCache.set(key, { user, expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS });
            return user;
        })
        .finally(() => authUserValidations.delete(key));

    authUserValidations.set(key, validation);
    return validation;
};

export interface AuthenticatedRequest extends Request {
    user?: {
        id: string;
        email?: string;
        role?: string;
        /** user_roles.is_active !== false (coluna nullable, default true); false sem linha em user_roles. */
        isActive?: boolean;
        /** Acessos extras liberados pelo admin (marketing, comercial, meta). */
        extraAccess?: string[];
    };
    token?: string;
    files?: any;
    file?: any;
}

export const authenticateUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader) {
            return res.status(401).json({ error: "Token de autenticação não fornecido" });
        }

        const token = authHeader.replace('Bearer ', '');

        // Valida no Supabase e reaproveita por 30s apenas resultados positivos do
        // mesmo token, reduzindo pressão no Auth sem cachear falhas.
        const user = await getAuthenticatedUser(token);

        if (!user) {
            console.error("❌ Token inválido ou expirado");
            return res.status(401).json({ error: "Sessão inválida ou expirada" });
        }

        // Check if user is active in user_roles
        let { data: roleData, error: roleError } = await (supabase
            .from('user_roles') as any)
            .select('role, is_active, extra_access')
            .eq('user_id', user.id)
            .maybeSingle();
        if (roleError) {
            // Banco sem a coluna extra_access (migração ainda não rodou): segue sem acessos extras.
            ({ data: roleData } = await (supabase.from('user_roles') as any).select('role, is_active').eq('user_id', user.id).maybeSingle());
        }

        if (roleData && roleData.is_active === false && roleData.role !== 'admin' && roleData.role !== 'funcionario') {
            console.warn(`❌ Bloqueando acesso API de usuário inativo: ${user.email}`);
            return res.status(403).json({ error: "Sua conta está inativa. Entre em contato com o suporte." });
        }

        // Adicionar usuário e token à requisição
        req.user = {
            id: user.id,
            email: user.email,
            role: roleData?.role || user.role,
            isActive: roleData ? roleData.is_active !== false : false,
            extraAccess: Array.isArray(roleData?.extra_access) ? roleData.extra_access : [],
        };
        req.token = token;

        // Enriquece o contexto criado no middleware global sem persistir token/email.
        enrichObservabilityContext({ user_id: user.id });

        next();
    } catch (error) {
        console.error("❌ Erro no middleware de autenticação:", error);
        res.status(500).json({ error: "Erro interno de autenticação" });
    }
};
