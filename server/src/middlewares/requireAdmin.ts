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

/** Acessos extras que o admin libera por usuário (Gestão de usuários): somam às abas do cargo. */
export const EXTRA_SECTIONS = ["marketing", "comercial", "meta"] as const;
export type ExtraSection = (typeof EXTRA_SECTIONS)[number];
export const cleanExtraAccess = (value: unknown): ExtraSection[] =>
    Array.isArray(value) ? EXTRA_SECTIONS.filter((s) => value.includes(s)) : [];

/** Admin ativo sempre; os demais só se ativos e com o acesso extra liberado. */
export function hasSection(user: AuthenticatedRequest["user"], section: ExtraSection): boolean {
    return isActiveAdmin(user) || (user?.isActive === true && (user?.extraAccess || []).includes(section));
}
export function requireSection(section: ExtraSection) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
        if (!hasSection(req.user, section)) return res.status(403).json({ error: "Sem acesso a esta área" });
        return next();
    };
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if (!isActiveAdmin(req.user)) return res.status(403).json({ error: "Acesso exclusivo para administradores" });
    return next();
}
