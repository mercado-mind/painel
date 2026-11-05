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
export const EXTRA_SECTIONS = ["marketing", "comercial", "meta", "processos"] as const;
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

/**
 * Aba Meta: admin, funcionário ativo ou quem tem Meta, Marketing ou Comercial nos acessos.
 * O que cada um vê dentro dela está em goalsViewOf (meta financeira para todos).
 */
export function canSeeGoals(user: AuthenticatedRequest["user"]): boolean {
    if (isActiveAdmin(user)) return true;
    if (user?.isActive !== true) return false;
    return user.role === "funcionario" || (["meta", "marketing", "comercial"] as const).some((s) => (user.extraAccess || []).includes(s));
}
export function goalsViewOf(user: AuthenticatedRequest["user"]) {
    const admin = isActiveAdmin(user);
    return {
        isAdmin: admin,
        email: user?.email ? String(user.email).toLowerCase() : null,
        finance: canSeeGoals(user),
        operational: admin || (user?.isActive === true && user.role === "funcionario"),
        marketing: hasSection(user, "marketing"),
        comercial: hasSection(user, "comercial"),
    };
}
export type GoalsView = ReturnType<typeof goalsViewOf>;

/**
 * Base de Conhecimento: quem lê e o que vê.
 * "time" = admin, funcionário e acessos ativos (vê tudo); "cliente" = cliente ativo (vê só o que é para clientes).
 */
export const KB_CLIENT_ROLES = ["cliente", "cliente_saas", "cliente_white_label"];
export function kbViewerKind(user: AuthenticatedRequest["user"]): "time" | "cliente" | null {
    if (isActiveAdmin(user)) return "time";
    if (user?.isActive !== true) return null;
    if (user.role === "funcionario" || user.role === "acessos") return "time";
    if (KB_CLIENT_ROLES.includes(String(user.role))) return "cliente";
    return null;
}
export function canReadKb(user: AuthenticatedRequest["user"]): boolean {
    return kbViewerKind(user) !== null;
}
/** Base de Conhecimento: cadastrar e publicar processos = admin ou acesso extra "processos". */
export function canEditKb(user: AuthenticatedRequest["user"]): boolean {
    return hasSection(user, "processos");
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if (!isActiveAdmin(req.user)) return res.status(403).json({ error: "Acesso exclusivo para administradores" });
    return next();
}
