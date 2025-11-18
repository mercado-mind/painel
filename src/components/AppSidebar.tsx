import { Package, Target, TrendingUp, Palette, Settings, ScrollText, ChevronRight, ShoppingBag, Tag, DollarSign } from "lucide-react";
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
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const operadorSubItems = [
  { title: "Anúncios", url: "/?tab=operador&subtab=anuncios", icon: ShoppingBag, value: "anuncios" },
  { title: "Promoções", url: "/?tab=operador&subtab=promocoes", icon: Tag, value: "promocoes" },
  { title: "Preços Diferentes", url: "/?tab=operador&subtab=precos-diferentes", icon: DollarSign, value: "precos-diferentes" },
];

const items = [
  { title: "Clientes", url: "/?tab=clientes", icon: Settings, value: "clientes" },
  { title: "Estratégico", url: "/?tab=estrategico", icon: Target, value: "estrategico" },
  { title: "Pesquisa", url: "/?tab=pesquisa", icon: TrendingUp, value: "pesquisa" },
  { title: "Designer", url: "/?tab=designer", icon: Palette, value: "designer" },
  { title: "Logs", url: "/log", icon: ScrollText, value: "log" },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get("tab") || "operador";
  const currentSubTab = searchParams.get("subtab") || "anuncios";

  const isActive = (value: string) => {
    if (value === "log") {
      return location.pathname === "/log";
    }
    return currentTab === value;
  };

  const isSubActive = (value: string) => {
    return currentTab === "operador" && currentSubTab === value;
  };

  const isOperadorOpen = currentTab === "operador";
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
              <Collapsible open={isOperadorOpen} className="group/collapsible">
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton asChild isActive={isActive("operador")}>
                      <NavLink to="/?tab=operador" className="flex items-center gap-3">
                        <Package className="h-4 w-4" />
                        {!isCollapsed && <span>Operador</span>}
                        {!isCollapsed && (
                          <ChevronRight className="ml-auto h-4 w-4 transition-transform group-data-[state=open]/collapsible:rotate-90" />
                        )}
                      </NavLink>
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  {!isCollapsed && (
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {operadorSubItems.map((subItem) => (
                          <SidebarMenuSubItem key={subItem.title}>
                            <SidebarMenuSubButton asChild isActive={isSubActive(subItem.value)}>
                              <NavLink to={subItem.url} className="flex items-center gap-3">
                                <subItem.icon className="h-4 w-4" />
                                <span>{subItem.title}</span>
                              </NavLink>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  )}
                </SidebarMenuItem>
              </Collapsible>
              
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
