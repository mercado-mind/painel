import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { canSeeGoals, hasSection, isActiveAdmin, type ExtraSection } from "@/lib/routeAccess";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: ("admin" | "funcionario" | "cliente" | "cliente_saas" | "aluno_white_label" | "cliente_white_label" | "acessos")[];
  /** Só admin ativo (user_roles.role = admin e is_active = true); sem exceções. */
  adminOnly?: boolean;
  /** Área com acesso extra (Marketing, Comercial, Meta): admin ativo ou usuário com o acesso liberado. */
  section?: ExtraSection;
  /** Aba Meta: admin, funcionário e quem tem Meta, Marketing ou Comercial (ver canSeeGoals). */
  goals?: boolean;
}

const ProtectedRoute = ({ children, allowedRoles, adminOnly, section, goals }: ProtectedRouteProps) => {
  const { user, role, roleData, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
          <p className="text-slate-500 font-bold animate-pulse uppercase tracking-widest text-xs">Protegendo sua conta...</p>
        </div>
      </div>
    );
  }

  // Se não estiver logado, redireciona para a LP
  if (!user) {
    return <Navigate to="/" replace />;
  }

  if (goals) return canSeeGoals(role, roleData) ? <>{children}</> : <Navigate to="/anuncios" replace />;

  // Área com acesso extra: quem tem o acesso entra, sem passar pelas outras regras de cargo.
  if (section) return hasSection(role, roleData, section) ? <>{children}</> : <Navigate to="/anuncios" replace />;

  // Guard só de admin (não é o de staff): qualquer outro role, sem role ou admin inativo é negado.
  if (adminOnly && !isActiveAdmin(role, roleData)) {
    return <Navigate to="/anuncios" replace />;
  }

  const isMarketResearchOnly =
    (role === "cliente" || role === "cliente_saas") &&
    roleData?.plano?.trim().toLowerCase() === "pesquisa de mercado";

  if (isMarketResearchOnly) {
    const allowedPaths = ["/pricing", "/dashboard", "/settings"];
    const isAllowed =
      allowedPaths.includes(location.pathname) ||
      location.pathname.startsWith("/pesquisa-mercado/");

    if (!isAllowed) {
      return <Navigate to="/pricing" replace />;
    }
  }

  // Se houver roles permitidas e o usuário não tiver uma delas
  if (allowedRoles && role && !allowedRoles.includes(role)) {
    // Se for admin tentando acessar algo de cliente ou vice-versa, redirecionamos para o dashboard padrão deles
    if (role === 'admin') return <>{children}</>; // Admin pode tudo por padrão
    
    return <Navigate to="/anuncios" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
