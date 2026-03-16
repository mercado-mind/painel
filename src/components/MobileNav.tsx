import { Home, Package, BarChart3, LifeBuoy, LogOut, ClipboardList } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

export function MobileNav() {
  const { role, tier, signOut } = useAuth();
  const location = useLocation();

  if (!isCliente(role)) return null;

  const navItems = [
    { title: "Início", url: "/overview", icon: Home },
    { title: "Anúncios", url: "/pricing", icon: Package },
    { title: "Métricas", url: "/metrics", icon: BarChart3 },
    { 
        title: tier === 'full' ? "Tarefas" : "Suporte", 
        url: tier === 'full' ? "/dashboard" : "/support", 
        icon: tier === 'full' ? ClipboardList : LifeBuoy 
    },
    { title: "Sair", url: "#", icon: LogOut, onClick: signOut },
  ];

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[90%] md:hidden">
      <div className="bg-[#124675]/80 backdrop-blur-xl border border-white/10 rounded-full px-4 py-3 shadow-2xl flex items-center justify-between gap-1">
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
