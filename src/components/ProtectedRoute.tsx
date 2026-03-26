import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: ("admin" | "funcionario" | "cliente" | "cliente_saas" | "aluno_white_label" | "cliente_white_label")[];
}

const ProtectedRoute = ({ children, allowedRoles }: ProtectedRouteProps) => {
  const { user, role, loading } = useAuth();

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

  // Se houver roles permitidas e o usuário não tiver uma delas
  if (allowedRoles && role && !allowedRoles.includes(role)) {
    // Se for admin tentando acessar algo de cliente ou vice-versa, redirecionamos para o dashboard padrão deles
    if (role === 'admin') return <>{children}</>; // Admin pode tudo por padrão
    
    return <Navigate to="/anuncios" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
