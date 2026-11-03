import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "./authMiddleware";

/**
 * Guard SÓ de admin (não é o guard de staff do Controle operacional):
 * libera apenas user_roles.role = 'admin' com is_active diferente de false
 * (coluna nullable, default true; null = ativo, como no resto do painel e na
 * regra do front em src/lib/routeAccess.ts), lidos no servidor pelo authenticateUser. Qualquer outro role
 * (cliente, cliente_saas, aluno_white_label, cliente_white_label,
 * funcionario) ou admin inativo recebe 403.
 */
export function isActiveAdmin(user: AuthenticatedRequest["user"]): boolean {
    return user?.role === "admin" && user?.isActive === true;
}

/** Aba Meta (somente leitura): admin ativo ou colaborador com a função meta_operacional ativa. */
export function isGoalsViewer(user: AuthenticatedRequest["user"]): boolean {
    return isActiveAdmin(user) || (user?.role === "meta_operacional" && user?.isActive === true);
}
export function requireGoalsViewer(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if (!isGoalsViewer(req.user)) return res.status(403).json({ error: "Sem acesso às metas" });
    return next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if (!isActiveAdmin(req.user)) return res.status(403).json({ error: "Acesso exclusivo para administradores" });
    return next();
}
