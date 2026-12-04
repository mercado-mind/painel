/**
 * Regras de acesso por rota compartilhadas (Layout, ProtectedRoute e menu).
 * Sem dependências de navegador: testadas em server/tests/routeAccess.test.ts.
 */

/** Rotas que o admin pode abrir (as demais o Layout manda para /admin-dashboard). */
export const ADMIN_ALLOWED_PATHS = ["/admin", "/admin-dashboard", "/admin-announcements", "/admin-logs", "/log", "/settings", "/estudio-pro", "/testando-agente"];
export const ADMIN_ALLOWED_PREFIXES = ["/gestao-operacional/", "/financeiro/", "/juridico/", "/marketing/", "/comercial/", "/publicidade/", "/meta/", "/configuracoes/"];

/**
 * Acessos extras (Gestão de usuários): somam às abas do cargo. O admin sempre vê tudo.
 * O servidor aplica a mesma regra (server/src/middlewares/requireAdmin.ts › hasSection).
 */
export const EXTRA_SECTIONS = [
  { key: "marketing", label: "Marketing", prefix: "/marketing/" },
  { key: "comercial", label: "Comercial", prefix: "/comercial/" },
  { key: "meta", label: "Meta", prefix: "/meta/" },
  { key: "processos", label: "Processos (Base de Conhecimento)", prefix: "/base-de-conhecimento/gerenciar" },
] as const;
export type ExtraSection = (typeof EXTRA_SECTIONS)[number]["key"];

export function sectionOfPath(path: string): ExtraSection | null {
  return EXTRA_SECTIONS.find((s) => path.startsWith(s.prefix))?.key ?? null;
}

export function hasSection(role: string | null | undefined, roleData: { is_active?: boolean | null; extra_access?: string[] | null } | null | undefined, section: ExtraSection): boolean {
  if (isActiveAdmin(role, roleData)) return true;
  return !!role && roleData?.is_active !== false && Array.isArray(roleData?.extra_access) && roleData!.extra_access!.includes(section);
}

/**
 * Aba Meta: admin, funcionário ativo ou quem tem Meta, Marketing ou Comercial nos acessos.
 * Dentro dela cada um vê só os blocos dele (o servidor filtra: server/src/middlewares/requireAdmin.ts › goalsViewOf).
 */
export function canSeeGoals(role: string | null | undefined, roleData: { is_active?: boolean | null; extra_access?: string[] | null } | null | undefined): boolean {
  if (isActiveAdmin(role, roleData)) return true;
  if (!role || roleData?.is_active === false) return false;
  return role === "funcionario" || (["meta", "marketing", "comercial"] as const).some((s) => hasSection(role, roleData, s));
}

/**
 * Base de Conhecimento (a mesma para o operacional e para os clientes): "time" vê tudo; "cliente" ativo vê só o que é para clientes.
 * Cadastro = admin ou acesso "processos". O servidor aplica a mesma regra (requireAdmin.ts › kbViewerKind).
 */
export const KB_PREFIX = "/base-de-conhecimento";
export function kbViewerKind(role: string | null | undefined, roleData: { is_active?: boolean | null } | null | undefined): "time" | "cliente" | null {
  if (isActiveAdmin(role, roleData)) return "time";
  if (!role || roleData?.is_active === false) return null;
  if (role === "funcionario" || role === ACCESS_ONLY_ROLE) return "time";
  if (role === "cliente" || role === "cliente_saas" || role === "cliente_white_label") return "cliente";
  return null;
}
export function canReadKb(role: string | null | undefined, roleData: { is_active?: boolean | null } | null | undefined): boolean {
  return kbViewerKind(role, roleData) !== null;
}
export function canEditKb(role: string | null | undefined, roleData: { is_active?: boolean | null; extra_access?: string[] | null } | null | undefined): boolean {
  return hasSection(role, roleData, "processos");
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

/**
 * Cargo + acessos como caixas de marcar (Gestão de usuários).
 * Admin, Funcionário e Cliente são exclusivos entre si; sem nenhum deles o cargo é "acessos" (só as áreas marcadas).
 */
export const BASE_ROLES = [
  { key: "admin", label: "Admin" },
  { key: "funcionario", label: "Funcionário" },
  { key: "cliente", label: "Cliente" },
] as const;
export const ACCESS_ONLY_ROLE = "acessos";
export type AccessState = { role: string; extra_access: string[] };

export function toggleAccess(state: AccessState, key: string): AccessState | { error: string } {
  const extras = state.extra_access || [];
  const isBase = BASE_ROLES.some((b) => b.key === key);
  if (isBase) {
    if (state.role === key) {
      // Desmarcar o cargo: fica só com as áreas marcadas.
      if (!extras.length) return { error: "Marque pelo menos uma área (Marketing, Comercial, Meta ou Processos) antes de tirar o cargo." };
      return { role: ACCESS_ONLY_ROLE, extra_access: extras };
    }
    return { role: key, extra_access: key === "admin" ? [] : extras };
  }
  if (state.role === "admin") return { error: "O admin já vê todas as áreas." };
  const next = extras.includes(key) ? extras.filter((k) => k !== key) : [...extras, key];
  if (state.role === ACCESS_ONLY_ROLE && !next.length) return { error: "Este usuário só tem áreas: deixe pelo menos uma marcada ou marque um cargo." };
  return { role: state.role, extra_access: EXTRA_SECTIONS.map((s) => s.key).filter((k) => next.includes(k)) };
}

/** Primeira área liberada (para onde vai quem tem só áreas, sem cargo). */
export function firstSectionHome(extra: string[] | null | undefined): string {
  const home: Record<string, string> = { marketing: "/marketing/overview", comercial: "/comercial/visao-geral", meta: "/meta/visao-geral", processos: "/base-de-conhecimento" };
  const first = EXTRA_SECTIONS.find((s) => (extra || []).includes(s.key));
  return first ? home[first.key] : "/login";
}
