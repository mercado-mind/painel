import { Package, Settings, ScrollText, Activity, LayoutDashboard, DollarSign, BarChart3 } from "lucide-react";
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

const allItems = [
  { title: "Operador", url: "/?tab=operador", icon: Package, value: "operador", roles: ["admin", "funcionario"] },
  { title: "Clientes", url: "/?tab=clientes", icon: Settings, value: "clientes", roles: ["admin", "funcionario"] },
  { title: "Plano de Ação", url: "/planos", icon: Activity, value: "planos", roles: ["admin", "funcionario", "cliente"] },
  { title: "Precificação", url: "/pricing", icon: DollarSign, value: "pricing", roles: ["cliente"] },
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, value: "dashboard", roles: ["admin", "funcionario", "cliente"] },
  { title: "Métricas", url: "/metrics", icon: BarChart3, value: "metrics", roles: ["admin", "funcionario", "cliente"] },
  { title: "Logs", url: "/log", icon: ScrollText, value: "log", roles: ["admin", "funcionario"] },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const { role } = useAuth();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get("tab") || "operador";

  // Filter items based on user role
  const items = allItems.filter(item =>
    role && item.roles.includes(role)
  );

  const isActive = (value: string) => {
    if (value === "log") {
      return location.pathname === "/log";
    }
    if (value === "dashboard") {
      return location.pathname === "/dashboard";
    }
    if (value === "metrics") {
      return location.pathname === "/metrics";
    }
    if (value === "pricing") {
      return location.pathname === "/pricing";
    }
    if (value === "planos") {
      return location.pathname === "/planos" || location.pathname.startsWith("/planos/");
    }
    return currentTab === value;
  };
  const isCollapsed = state === "collapsed";

  return (
    <Sidebar className={isCollapsed ? "w-14" : "w-60"} collapsible="icon">
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className={isCollapsed ? "sr-only" : ""}>
            Menu Principal
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={isActive(item.value)}>
                    <NavLink to={item.url} className="flex items-center gap-3">
                      <item.icon className="h-4 w-4" />
                      {!isCollapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
