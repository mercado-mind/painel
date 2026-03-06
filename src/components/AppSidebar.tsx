import { useEffect, useState } from "react";
import { Package, Settings, ScrollText, Activity, LayoutDashboard, DollarSign, BarChart3, Home, ClipboardList, Users } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

type UserRole = "admin" | "funcionario" | "cliente" | null;

const allItems = [
  // Admin/Funcionário Specific items
  { title: "Anúncios", url: "/?tab=operador", icon: Package, value: "operador", roles: ["admin", "funcionario"] },
  { title: "Clientes", url: "/?tab=clientes", icon: Users, value: "clientes", roles: ["admin", "funcionario"] },

  // Cliente Specific items
  { title: "Visão Geral", url: "/overview", icon: Home, value: "overview", roles: ["cliente"] },
  { title: "Meus Anúncios", url: "/pricing", icon: Package, value: "pricing", roles: ["cliente"] },

  // Shared items
  { title: "Tarefas", url: "/dashboard", icon: ClipboardList, value: "dashboard", roles: ["admin", "funcionario", "cliente"], requiredTier: "full" },
  { title: "Métricas", url: "/metrics", icon: BarChart3, value: "metrics", roles: ["admin", "funcionario", "cliente"] },
  { title: "Plano de Ação", url: "/planos", icon: Activity, value: "planos", roles: ["admin", "funcionario", "cliente"], requiredTier: "full" },
  { title: "Logs", url: "/log", icon: ScrollText, value: "log", roles: ["admin", "funcionario"] },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const { role, tier, loading } = useAuth();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get("tab") || "operador";

  // State to persist role and avoid "white screen" menu during navigation
  const [activeRole, setActiveRole] = useState<UserRole>(() => {
    return (localStorage.getItem("app_sidebar_role") as UserRole) || null;
  });

  useEffect(() => {
    if (role) {
      setActiveRole(role);
      localStorage.setItem("app_sidebar_role", role);
    }
  }, [role]);

  // Filter items based on user role AND tier
  const items = allItems.filter(item => {
    // Primeiro: verifica se o role tem acesso
    if (!activeRole || !item.roles.includes(activeRole)) return false;
    // Segundo: se o item exige um tier específico, verifica
    // Admin e funcionário sempre passam (eles não têm tier)
    if (item.requiredTier && activeRole === 'cliente') {
      return tier === item.requiredTier;
    }
    return true;
  });

  const isActive = (value: string) => {
    if (value === "log") return location.pathname === "/log";
    if (value === "overview") return location.pathname === "/overview";
    if (value === "dashboard") return location.pathname === "/dashboard";
    if (value === "metrics") return location.pathname === "/metrics";
    if (value === "pricing") return location.pathname === "/pricing";
    if (value === "planos") return location.pathname === "/planos" || location.pathname.startsWith("/planos/");
    return currentTab === value;
  };

  const isCollapsed = state === "collapsed";

  return (
    <Sidebar
      className={cn(
        "border-r transition-all duration-300",
        isCollapsed ? "w-14" : "w-64",
        "bg-[#124675] text-slate-100" // New requested color
      )}
      collapsible="icon"
    >
      <SidebarContent className="bg-[#124675] border-none pt-4">
        {/* Mercado Mind Branding */}
        <div className={cn(
          "flex items-center gap-3 px-4 mb-8 transition-all duration-300 overflow-hidden",
          isCollapsed && "px-1 justify-center"
        )}>
          <div className="h-9 w-9 flex-shrink-0">
            <img src="/favicon.png" alt="Mercado Mind" className="h-full w-full object-contain" />
          </div>
          {!isCollapsed && (
            <span className="font-black text-xl tracking-tighter text-white whitespace-nowrap">
              Mercado <span className="text-blue-300">Mind</span>
            </span>
          )}
        </div>

        <SidebarGroup>
          {/* Menu Principal Label Removed as requested */}
          {/* <div className={cn("h-6 mb-4 mt-2", isCollapsed ? "opacity-0" : "opacity-100")} /> */}

          <SidebarGroupContent>
            <SidebarMenu className="gap-2">
              {items.map((item) => {
                const active = isActive(item.value);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      className={cn(
                        "flex items-center gap-3 px-3 py-6 rounded-xl transition-all duration-200",
                        active
                          ? "bg-white text-[#124675] shadow-lg"
                          : "text-slate-300 hover:bg-white/5 hover:text-white"
                      )}
                    >
                      <NavLink to={item.url} className="w-full">
                        <item.icon className={cn("h-5 w-5", active ? "text-[#124675]" : "text-slate-300")} />
                        {!isCollapsed && (
                          <span className="font-semibold text-sm tracking-tight ml-1">
                            {item.title}
                          </span>
                        )}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
