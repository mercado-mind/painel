import { Package, Settings, ScrollText, Activity, LayoutDashboard } from "lucide-react";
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

const items = [
  { title: "Operador", url: "/?tab=operador", icon: Package, value: "operador" },
  { title: "Clientes", url: "/?tab=clientes", icon: Settings, value: "clientes" },
  { title: "ClickUp", url: "/?tab=clickup", icon: Activity, value: "clickup" },
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, value: "dashboard" },
  { title: "Logs", url: "/log", icon: ScrollText, value: "log" },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get("tab") || "operador";

  const isActive = (value: string) => {
    if (value === "log") {
      return location.pathname === "/log";
    }
    if (value === "dashboard") {
      return location.pathname === "/dashboard";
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
