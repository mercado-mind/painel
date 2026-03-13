import { useEffect, useState } from "react";
import {
  Package,
  Settings,
  ScrollText,
  Activity,
  LayoutDashboard,
  DollarSign,
  BarChart3,
  Home,
  ClipboardList,
  Users,
  LogOut,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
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
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { AccountSwitcher } from "./AccountSwitcher";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { Button } from "./ui/button";

type UserRole = "admin" | "funcionario" | "cliente" | "cliente_saas" | null;

const allItems = [
  // Admin Exclusive Items
  { title: "Dashboard Admin", url: "/admin-dashboard", icon: LayoutDashboard, value: "admin_dashboard", roles: ["admin"] },
  { title: "Gestão de Usuários", url: "/admin", icon: Users, value: "admin_users", roles: ["admin"] },
  { title: "Monitor de Backend", url: "/admin-logs", icon: Activity, value: "admin_logs", roles: ["admin"] },
  { title: "Comunicados", url: "/admin-announcements", icon: DollarSign, value: "admin_announcements", roles: ["admin"] },
  
  // Employee Exclusive Items
  { title: "Anúncios", url: "/?tab=operador", icon: Package, value: "operador", roles: ["funcionario"] },
  { title: "Clientes", url: "/?tab=clientes", icon: Users, value: "clientes", roles: ["funcionario"] },

  // Cliente Specific items
  { title: "Visão Geral", url: "/overview", icon: Home, value: "overview", roles: ["cliente", "cliente_saas"] },
  { title: "Meus Anúncios", url: "/pricing", icon: Package, value: "pricing", roles: ["cliente", "cliente_saas"] },

  // Shared items
  { title: "Tarefas", url: "/dashboard", icon: ClipboardList, value: "dashboard", roles: ["funcionario", "cliente", "cliente_saas"], requiredTier: "full" },
  { title: "Métricas", url: "/metrics", icon: BarChart3, value: "metrics", roles: ["funcionario", "cliente", "cliente_saas"] },
  { title: "Plano de Ação", url: "/planos", icon: Activity, value: "planos", roles: ["funcionario", "cliente", "cliente_saas"], requiredTier: "full" },
  { title: "Configurações", url: "/settings", icon: Settings, value: "settings", roles: ["cliente", "cliente_saas"] },
  { title: "Logs de Uso", url: "/log", icon: ScrollText, value: "log", roles: ["funcionario"] },
];

export function AppSidebar() {

  const { state, toggleSidebar } = useSidebar();
  const { role, tier, loading, signOut } = useAuth();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get("tab") || "operador";
  const { selectedOwnerId, setSelectedAccount } = useAccountSelection();

  // State to persist role and avoid "white screen" menu during navigation
  const [activeRole, setActiveRole] = useState<UserRole>(() => {
    const p = localStorage.getItem("mm_profile");
    return p ? JSON.parse(p)?.role || null : (localStorage.getItem("app_sidebar_role") as UserRole);
  });

  useEffect(() => {
    if (role && !loading) {
      setActiveRole(role);
      localStorage.setItem("app_sidebar_role", role);
    } else if (!loading && !role) {
      setActiveRole(null);
      localStorage.removeItem("app_sidebar_role");
    }
  }, [role, loading]);

  // Filter items based on user role AND tier
  const items = allItems.filter(item => {
    // Primeiro: verifica se o role tem acesso
    if (!activeRole || !item.roles.includes(activeRole)) return false;
    // Segundo: se o item exige um tier específico, verifica
    // Admin e funcionário sempre passam (eles não têm tier)
    if (item.requiredTier && (activeRole === 'cliente' || activeRole === 'cliente_saas')) {
      return tier === item.requiredTier;
    }
    return true;
  });

  const isActive = (value: string) => {
    if (value === "admin_dashboard") return location.pathname === "/admin-dashboard";
    if (value === "admin_users") return location.pathname === "/admin";
    if (value === "admin_logs") return location.pathname === "/admin-logs";
    if (value === "admin_announcements") return location.pathname === "/admin-announcements";
    if (value === "log") return location.pathname === "/log";
    if (value === "overview") return location.pathname === "/overview";
    if (value === "dashboard") return location.pathname === "/dashboard";
    if (value === "metrics") return location.pathname === "/metrics";
    if (value === "pricing") return location.pathname === "/pricing";
    if (value === "settings") return location.pathname === "/settings";
    if (value === "planos") return location.pathname === "/planos" || location.pathname.startsWith("/planos/");
    return currentTab === value;
  };

  const isCollapsed = state === "collapsed";

  return (
    <Sidebar
      className={cn(
        "border-r transition-all duration-300",
        isCollapsed ? "w-16" : "w-64",
        role === "admin" ? "admin-theme bg-background text-foreground border-border/50" : "bg-[#124675] text-slate-100"
      )}
      collapsible="icon"
    >
      <SidebarHeader className={cn(
        "border-none pt-6 px-4",
        role === "admin" ? "admin-theme bg-background" : "bg-[#124675]"
      )}>
        <div className="flex items-center justify-between">
          <div className={cn(
            "flex items-center gap-3 transition-all duration-300 overflow-hidden",
            isCollapsed && "hidden"
          )}>
            <div className="h-8 w-8 flex-shrink-0">
              <img src="/favicon.png" alt="Mercado Mind" className="h-full w-full object-contain" />
            </div>
            <span className={cn(
              "font-black text-lg tracking-tighter whitespace-nowrap",
              role === "admin" ? "text-primary" : "text-white"
            )}>
              Mercado <span className={role === "admin" ? "text-foreground" : "text-blue-300"}>Mind</span>
            </span>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className={cn(
              "h-8 w-8 ml-auto",
              role === "admin" ? "text-primary hover:bg-primary/10" : "text-white hover:bg-white/10"
            )}
          >
            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        {/* Account Switcher - Only for non-admins when not collapsed */}
        {!isCollapsed && activeRole && activeRole !== "admin" && (
          <div className="mt-6">
            <p className="text-[10px] font-bold text-blue-300 uppercase tracking-widest px-1 mb-2">Conta Ativa</p>
            <div className="bg-white/5 rounded-xl p-1 border border-white/10">
              <AccountSwitcher
                onAccountChange={setSelectedAccount}
                currentOwnerId={selectedOwnerId}
                variant="sidebar"
              />
            </div>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className={cn(
        "border-none pt-4",
        role === "admin" ? "admin-theme bg-background" : "bg-[#124675]"
      )}>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1.5">
              {items.map((item) => {
                const active = isActive(item.value);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      className={cn(
                        "flex items-center gap-3 px-3 py-5 rounded-xl transition-all duration-200",
                        active
                          ? (role === "admin" ? "bg-primary text-primary-foreground shadow-[var(--glow-cyan)]" : "bg-white text-[#124675] shadow-lg")
                          : "text-slate-300 hover:bg-white/5 hover:text-white"
                      )}
                    >
                      <NavLink to={item.url} className="w-full">
                        <item.icon className={cn("h-5 w-5", active ? (role === "admin" ? "text-primary-foreground" : "text-[#124675]") : "text-slate-300")} />
                        {!isCollapsed && (
                          <span className="font-bold text-[13px] tracking-tight">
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

      <SidebarFooter className={cn(
        "border-none p-4",
        role === "admin" ? "admin-theme bg-background" : "bg-[#124675]"
      )}>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={signOut}
              className="flex items-center gap-3 px-3 py-5 rounded-xl text-slate-300 hover:bg-red-500/10 hover:text-red-400 transition-all duration-200"
            >
              <LogOut className="h-5 w-5" />
              {!isCollapsed && (
                <span className="font-bold text-[13px] tracking-tight">
                  Sair do Painel
                </span>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
