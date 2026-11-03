/**
 * Regras de acesso por rota compartilhadas (Layout, ProtectedRoute e menu).
 * Sem dependências de navegador: testadas em server/tests/routeAccess.test.ts.
 */

/** Rotas que o admin pode abrir (as demais o Layout manda para /admin-dashboard). */
export const ADMIN_ALLOWED_PATHS = ["/admin", "/admin-dashboard", "/admin-announcements", "/admin-logs", "/log", "/settings", "/estudio-pro"];
export const ADMIN_ALLOWED_PREFIXES = ["/gestao-operacional/", "/financeiro/", "/juridico/", "/marketing/", "/comercial/", "/meta/", "/configuracoes/"];

/** Função meta_operacional: o colaborador só vê a aba Meta (somente leitura). */
export const GOALS_HOME = "/meta/visao-geral";
export function isGoalsOperatorAllowedPath(path: string): boolean {
  return path === GOALS_HOME || path === "/meta";
}

export function isAdminAllowedPath(path: string): boolean {
  return ADMIN_ALLOWED_PATHS.includes(path) || ADMIN_ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

/**
 * Admin ativo: user_roles.role = 'admin' e is_active diferente de false.
 * A coluna é nullable com default true, e o resto do painel trata null como
 * ativo (authController devolve `is_active ?? true`; só false bloqueia).
 * O servidor usa exatamente a mesma regra (server/src/middlewares/requireAdmin.ts).
 */
export function isActiveAdmin(role: string | null | undefined, roleData: { is_active?: boolean | null } | null | undefined): boolean {
  return role === "admin" && roleData?.is_active !== false;
}
