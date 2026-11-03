/**
 * Regras de acesso por rota compartilhadas (Layout, ProtectedRoute e menu).
 * Sem dependências de navegador: testadas em server/tests/routeAccess.test.ts.
 */

/** Rotas que o admin pode abrir (as demais o Layout manda para /admin-dashboard). */
export const ADMIN_ALLOWED_PATHS = ["/admin", "/admin-dashboard", "/admin-announcements", "/admin-logs", "/log", "/settings", "/estudio-pro"];
export const ADMIN_ALLOWED_PREFIXES = ["/gestao-operacional/", "/financeiro/", "/juridico/", "/marketing/", "/comercial/", "/meta/", "/configuracoes/"];

/**
 * Acessos extras (Gestão de usuários): somam às abas do cargo. O admin sempre vê tudo.
 * O servidor aplica a mesma regra (server/src/middlewares/requireAdmin.ts › hasSection).
 */
export const EXTRA_SECTIONS = [
  { key: "marketing", label: "Marketing", prefix: "/marketing/" },
  { key: "comercial", label: "Comercial", prefix: "/comercial/" },
  { key: "meta", label: "Meta", prefix: "/meta/" },
] as const;
export type ExtraSection = (typeof EXTRA_SECTIONS)[number]["key"];

export function sectionOfPath(path: string): ExtraSection | null {
  return EXTRA_SECTIONS.find((s) => path.startsWith(s.prefix))?.key ?? null;
}

export function hasSection(role: string | null | undefined, roleData: { is_active?: boolean | null; extra_access?: string[] | null } | null | undefined, section: ExtraSection): boolean {
  if (isActiveAdmin(role, roleData)) return true;
  return !!role && roleData?.is_active !== false && Array.isArray(roleData?.extra_access) && roleData!.extra_access!.includes(section);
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
