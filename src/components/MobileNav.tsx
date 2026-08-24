import { Home, LayoutDashboard, Megaphone, BarChart3, Settings, LogOut, Users, ClipboardList } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

export function MobileNav() {
  const { role, roleData, signOut } = useAuth();
  const location = useLocation();

  const isWhiteLabelAluno = role === 'aluno_white_label';
  const isClienteRole = isCliente(role);
  const isMarketResearchOnly =
    (role === "cliente" || role === "cliente_saas") &&
    roleData?.plano?.trim().toLowerCase() === "pesquisa de mercado";

  // Só renderiza para clientes ou aluno_white_label
  if (!isClienteRole && !isWhiteLabelAluno) return null;

  // Nav items para clientes normais
  const clienteNavItems = [
    { title: "Início", url: "/overview", icon: Home },
    { title: "Anúncios", url: "/pricing", icon: Megaphone },
    { title: "Métricas", url: "/metrics", icon: BarChart3 },
    { title: "Sair", url: "#", icon: LogOut, onClick: signOut },
  ];

  const marketResearchNavItems = [
    { title: "Anúncios", url: "/pricing", icon: Megaphone },
    { title: "Tarefas", url: "/dashboard", icon: ClipboardList },
    { title: "Config.", url: "/settings", icon: Settings },
    { title: "Sair", url: "#", icon: LogOut, onClick: signOut },
  ];

  // Nav items para aluno_white_label (gestor)
  const whiteLabelNavItems = [
    { title: "Dashboard", url: "/white-label/dashboard", icon: LayoutDashboard },
    { title: "Anúncios", url: "/white-label/ads", icon: Megaphone },
    { title: "Licenças", url: "/white-label/licenses", icon: Users },
    { title: "Tarefas", url: "/white-label/tasks", icon: ClipboardList },
    { title: "Sair", url: "#", icon: LogOut, onClick: signOut },
  ];

  const navItems = isWhiteLabelAluno
    ? whiteLabelNavItems
    : (isMarketResearchOnly ? marketResearchNavItems : clienteNavItems);

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[90%] md:hidden">
      <div className="bg-primary border border-white/5 rounded-full px-4 py-3 shadow-2xl flex items-center justify-between gap-1">
        {navItems.map((item) => {
          const isActive = location.pathname === item.url;

          if (item.onClick) {
            return (
              <button
                key={item.title}
                onClick={item.onClick}
                className="flex flex-col items-center justify-center flex-1 gap-1 text-red-100/60 hover:text-red-400 transition-colors"
              >
                <item.icon className="h-5 w-5" />
                <span className="text-[10px] font-bold uppercase tracking-tighter">{item.title}</span>
              </button>
            );
          }

          return (
            <NavLink
              key={item.title}
              to={item.url}
              className={({ isActive }) => cn(
                "flex flex-col items-center justify-center flex-1 gap-1 transition-all duration-300",
                isActive
                  ? "text-blue-400 scale-110"
                  : "text-white/60 hover:text-white"
              )}
            >
              <item.icon className="h-5 w-5" />
              <span className="text-[10px] font-bold uppercase tracking-tighter">{item.title}</span>
            </NavLink>
          );
        })}
      </div>
    </div>
  );
}
