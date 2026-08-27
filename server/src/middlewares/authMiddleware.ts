import { Request, Response, NextFunction } from "express";
import { supabase } from "../config/supabase";
import { enrichObservabilityContext } from "../utils/observability";

export interface AuthenticatedRequest extends Request {
    user?: {
        id: string;
        email?: string;
        role?: string;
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

        // Validar token com Supabase
        const { data: { user }, error } = await supabase.auth.getUser(token);

        if (error || !user) {
            console.error("❌ Token inválido:", error?.message);
            return res.status(401).json({ error: "Sessão inválida ou expirada" });
        }

        // Check if user is active in user_roles
        const { data: roleData } = await (supabase
            .from('user_roles') as any)
            .select('role, is_active')
            .eq('user_id', user.id)
            .maybeSingle();

        if (roleData && roleData.is_active === false && roleData.role !== 'admin' && roleData.role !== 'funcionario') {
            console.warn(`❌ Bloqueando acesso API de usuário inativo: ${user.email}`);
            return res.status(403).json({ error: "Sua conta está inativa. Entre em contato com o suporte." });
        }

        // Adicionar usuário e token à requisição
        req.user = {
            id: user.id,
            email: user.email,
            role: roleData?.role || user.role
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
