import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "./authMiddleware";

/**
 * Guard SÓ de admin (não é o guard de staff do Controle operacional):
 * libera apenas user_roles.role = 'admin' com user_roles.is_active = true,
 * lidos no servidor pelo authenticateUser. Qualquer outro role
 * (cliente, cliente_saas, aluno_white_label, cliente_white_label,
 * funcionario) ou admin inativo recebe 403.
 */
export function isActiveAdmin(user: AuthenticatedRequest["user"]): boolean {
    return user?.role === "admin" && user?.isActive === true;
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if (!isActiveAdmin(req.user)) return res.status(403).json({ error: "Acesso exclusivo para administradores" });
    return next();
}
