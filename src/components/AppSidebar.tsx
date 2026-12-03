import { useEffect, useState } from "react";
import {
  Package,
  Settings,
  LayoutDashboard,
  DollarSign,
  FileSignature,
  BarChart3,
  Home,
  ClipboardList,
  Users,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Handshake,
  LifeBuoy,
  Bell,
  BriefcaseBusiness,
  Gauge,
  ChevronDown,
  Target,
  BookOpen,
  Radar
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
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
import { OPERATIONAL_MANAGEMENT_TITLE } from "@/lib/operationalManagement";
import { canSeeGoals, hasSection, isActiveAdmin, type ExtraSection } from "@/lib/routeAccess";

type UserRole = "admin" | "funcionario" | "cliente" | "cliente_saas" | "aluno_white_label" | "cliente_white_label" | "acessos" | null;

const allItems = [
  // Admin Exclusive Items
  { title: "Dashboard", url: "/admin-dashboard", icon: LayoutDashboard, value: "admin_dashboard", roles: ["admin"] },
  { title: "Gestão de Usuários", url: "/admin", icon: Users, value: "admin_users", roles: ["admin"] },
  { title: "Comunicados", url: "/admin-announcements", icon: Megaphone, value: "admin_announcements", roles: ["admin"] },
  {
    title: OPERATIONAL_MANAGEMENT_TITLE,
    url: "/gestao-operacional/dashboard",
    icon: Gauge,
    value: "operational_management",
    roles: ["admin"],
    children: [
      { title: "Dashboard", url: "/gestao-operacional/dashboard", value: "operational_management_dashboard" },
      { title: "Saúde da base", url: "/gestao-operacional/saude-base", value: "operational_management_base_health" },
      { title: "Consultar catálogo", url: "/gestao-operacional/consultar-anuncio", value: "operational_management_reference_item" },
      { title: "Aprovar Tarefas", url: "/gestao-operacional/aprovar-tarefas", value: "operational_management_approvals" },
      { title: "Configurações", url: "/gestao-operacional/configuracoes", value: "operational_management_settings" },
    ],
  },
  // Central (somente admin): uma seção por área.
  { title: "Meta", url: "/meta/visao-geral", icon: Target, value: "goals", roles: ["admin"] },
  {
    title: "Financeiro",
    url: "/financeiro/central",
    icon: DollarSign,
    value: "finance",
    roles: ["admin"],
    children: [
      { title: "Central", url: "/financeiro/central", value: "finance_central" },
      { title: "DRE", url: "/financeiro/dre", value: "finance_dre" },
      { title: "Entradas e saídas", url: "/financeiro/entradas-saidas", value: "finance_cash" },
      { title: "A receber", url: "/financeiro/a-receber", value: "finance_receivables" },
      { title: "Custos", url: "/financeiro/custos", value: "finance_costs" },
      { title: "Pagamentos", url: "/financeiro/pagamentos", value: "finance_payments" },
      { title: "Cartões", url: "/financeiro/cartoes", value: "finance_cards" },
    ],
  },
  {
    title: "Jurídico",
    url: "/juridico/contratos",
    icon: FileSignature,
    value: "legal",
    roles: ["admin"],
    children: [
      { title: "Contratos", url: "/juridico/contratos", value: "legal_contracts" },
      { title: "Ativos", url: "/juridico/ativos", value: "legal_active" },
      { title: "Renovações", url: "/juridico/renovacoes", value: "legal_renewals" },
      { title: "Em negociação", url: "/juridico/em-negociacao", value: "legal_negotiating" },
    ],
  },

  {
    title: "Marketing",
    url: "/marketing/metricas",
    icon: Megaphone,
    value: "marketing",
    roles: ["admin"],
    children: [
      { title: "Métricas", url: "/marketing/metricas", value: "marketing_metricas" },
      { title: "Conteúdo", url: "/marketing/central/hoje", value: "marketing_central", activeWhen: (p: string) => p.startsWith("/marketing/central/") },
    ],
  },
  {
    title: "Comercial",
    url: "/comercial/visao-geral",
    icon: Handshake,
    value: "comercial",
    roles: ["admin"],
    children: [
      { title: "Visão geral", url: "/comercial/visao-geral", value: "comercial_overview" },
      { title: "Tráfego pago", url: "/comercial/trafego", value: "comercial_traffic" },
      { title: "Operação SDR · IA", url: "/comercial/operacao-sdr", value: "comercial_sdr" },
    ],
  },
  // Publicidade (somente admin): base do Agente de Mercado Ads, por frente, e a coleta diária.
  {
    title: "Publicidade",
    url: "/publicidade/visao-geral",
    icon: Radar,
    value: "publicidade",
    roles: ["admin"],
    children: [
      { title: "Visão geral", url: "/publicidade/visao-geral", value: "publicidade_overview" },
      { title: "Coleta", url: "/publicidade/coleta", value: "publicidade_coleta" },
      { title: "Reestruturação", url: "/publicidade/reestruturacao", value: "publicidade_reestruturacao" },
      { title: "Otimização semanal", url: "/publicidade/otimizacao-semanal", value: "publicidade_otimizacao" },
      { title: "Acompanhamento diário", url: "/publicidade/acompanhamento-diario", value: "publicidade_diario" },
      { title: "Relatório semanal", url: "/publicidade/relatorio-semanal", value: "publicidade_relatorio" },
      { title: "Base e fontes", url: "/publicidade/base", value: "publicidade_base" },
    ],
  },
  // Configurações da Central: por último, abaixo do Comercial (Financeiro e Meta separados).
  {
    title: "Configurações",
    url: "/configuracoes/financeiro",
    icon: Settings,
    value: "central_settings",
    roles: ["admin"],
    children: [
      { title: "Financeiro", url: "/configuracoes/financeiro", value: "central_settings_finance" },
      { title: "Meta", url: "/configuracoes/meta", value: "central_settings_goals" },
    ],
  },

  // White Label Aluno (O Gestor)
  { title: "Dashboard", url: "/white-label/dashboard", icon: LayoutDashboard, value: "wl_dashboard", roles: ["aluno_white_label"] },
  { title: "Anúncios", url: "/white-label/ads", icon: Package, value: "wl_ads", roles: ["aluno_white_label"] },
  { title: "Métricas", url: "/white-label/metrics", icon: BarChart3, value: "wl_metrics", roles: ["aluno_white_label"] },
  { title: "Tarefas Internas", url: "/white-label/tasks", icon: ClipboardList, value: "wl_tasks", roles: ["aluno_white_label"] },
  { title: "Licenças", url: "/white-label/licenses", icon: DollarSign, value: "wl_licenses", roles: ["aluno_white_label"] },
  { title: "Configurações", url: "/white-label/settings", icon: Settings, value: "wl_settings", roles: ["aluno_white_label"] },

  // Employee Exclusive Items
  { title: "Anúncios", url: "/anuncios?tab=operador", icon: Package, value: "operador", roles: ["funcionario"] },
  { title: "Central de Promoções", url: "/central-promocoes", icon: Megaphone, value: "promotions_center", roles: ["funcionario"] },
  { title: "Clientes", url: "/anuncios?tab=clientes", icon: Users, value: "clientes", roles: ["funcionario"] },
  {
    title: "Controle Operacional",
    url: "/controle-operacional/tarefas-internas",
    icon: BriefcaseBusiness,
    value: "operational_control",
    roles: ["funcionario"],
    children: [
      { title: "Tarefas internas", url: "/controle-operacional/tarefas-internas", value: "internal_tasks" },
      { title: "Análise do cliente", url: "/controle-operacional/analise-cliente", value: "client_analysis" },
      { title: "Métricas do Cliente", url: "/controle-operacional/metricas-cliente", value: "client_metrics" },
      { title: "Evolução do cliente", url: "/controle-operacional/evolucao-cliente", value: "client_evolution" },
      { title: "Metas por cliente", url: "/controle-operacional/metas-cliente", value: "client_goals" },
      { title: "Configurações", url: "/controle-operacional/configuracoes", value: "operational_settings" },
    ],
  },

  // Cliente / Cliente_SaaS items
  { title: "Visão Geral", url: "/overview", icon: Home, value: "overview", roles: ["cliente", "cliente_saas", "cliente_white_label"] },
  { title: "Meus Anúncios", url: "/pricing", icon: Package, value: "pricing", roles: ["cliente", "cliente_saas", "cliente_white_label"] },
  { title: "Métricas", url: "/metrics", icon: BarChart3, value: "metrics", roles: ["funcionario", "cliente", "cliente_saas", "cliente_white_label"] },
  { title: "Alertas", url: "/alertas", icon: Bell, value: "alertas", roles: ["cliente", "cliente_saas", "cliente_white_label"] },
  { title: "Tarefas", url: "/dashboard", icon: ClipboardList, value: "dashboard", roles: ["funcionario", "cliente", "cliente_saas", "cliente_white_label"], requiredTier: "full" },
  { title: "Suporte", url: "/support", icon: LifeBuoy, value: "support", roles: ["cliente_saas", "cliente_white_label"] },
  { title: "Configurações", url: "/settings", icon: Settings, value: "settings", roles: ["cliente", "cliente_saas", "cliente_white_label"] },

  // Other items
  // Base de Conhecimento: abre em área própria (sem este menu). O time vê tudo; o cliente ativo vê o que é para clientes.
  { title: "Base de Conhecimento", url: "/base-de-conhecimento", icon: BookOpen, value: "kb", roles: ["admin", "funcionario", "acessos", "cliente", "cliente_saas", "cliente_white_label"] },
];

export function AppSidebar() {
  const { state, toggleSidebar } = useSidebar();
  const { role, roleData, tier, loading, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get("tab") || "operador";
  const { selectedOwnerId, setSelectedAccount } = useAccountSelection();
  // Abas com subitens (Controle Operacional, Gestão operacional): aberta se a rota for dela.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    operational_control: location.pathname.startsWith("/controle-operacional"),
    operational_management: location.pathname.startsWith("/gestao-operacional"),
    finance: location.pathname.startsWith("/financeiro"),
    marketing: location.pathname.startsWith("/marketing"),
    comercial: location.pathname.startsWith("/comercial"),
    publicidade: location.pathname.startsWith("/publicidade"),
    legal: location.pathname.startsWith("/juridico"),
    central_settings: location.pathname.startsWith("/configuracoes"),
  }));

  const [activeRole, setActiveRole] = useState<UserRole>(() => {
    try {
      const p = localStorage.getItem("mm_profile");
      if (p && p !== "undefined") {
        return JSON.parse(p)?.role || null;
      }
      return localStorage.getItem("app_sidebar_role") as UserRole;
    } catch (e) {
      return localStorage.getItem("app_sidebar_role") as UserRole;
    }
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

  const isMarketResearchOnly =
    (activeRole === "cliente" || activeRole === "cliente_saas") &&
    roleData?.plano?.trim().toLowerCase() === "pesquisa de mercado";

  const baseItems = allItems.filter(item => {
    if (!activeRole || !item.roles.includes(activeRole)) return false;
    // Gestão operacional: só admin ativo.
    if (item.value === "operational_management" && !isActiveAdmin(activeRole, roleData)) return false;

    // Alertas (tarefas diárias do robô): só clientes do plano Publicidade.
    if (item.value === "alertas" && roleData?.plano?.trim().toLowerCase() !== "publicidade") return false;

    if (isMarketResearchOnly) {
      return ["pricing", "dashboard", "settings", "kb"].includes(item.value);
    }
    if (item.requiredTier && (activeRole === 'cliente' || activeRole === 'cliente_saas')) {
      return tier === item.requiredTier;
    }
    return true;
  });

  // Acessos extras (Gestão de usuários): Marketing, Comercial e Meta entram depois da última aba do cargo,
  // mas nunca abaixo de Configurações. O admin já vê tudo na ordem normal.
  const EXTRA_ITEM: Record<ExtraSection, string> = { marketing: "marketing", comercial: "comercial", meta: "goals", processos: "kb" };
  // Meta: também para funcionário e para quem tem Marketing ou Comercial (cada um vê só os blocos dele).
  const extraItems = activeRole && activeRole !== "admin" && !isMarketResearchOnly
    ? (Object.keys(EXTRA_ITEM) as ExtraSection[])
      .filter((section) => (section === "meta" ? canSeeGoals(activeRole, roleData) : hasSection(activeRole, roleData, section)))
      .map((section) => allItems.find((item) => item.value === EXTRA_ITEM[section]))
      .filter((item): item is NonNullable<typeof item> => !!item && !baseItems.includes(item))
    : [];
  const settingsAt = baseItems.findIndex((item) => item.title === "Configurações");
  const items = settingsAt === -1 ? [...baseItems, ...extraItems] : [...baseItems.slice(0, settingsAt), ...extraItems, ...baseItems.slice(settingsAt)];

  const isActive = (value: string) => {
    if (value === "admin_dashboard") return location.pathname === "/admin-dashboard";
    if (value === "admin_users") return location.pathname === "/admin";
    if (value === "admin_logs") return location.pathname === "/admin-logs";
    if (value === "admin_announcements") return location.pathname === "/admin-announcements";
    if (value === "log") return location.pathname === "/log";
    if (value === "overview") return location.pathname === "/overview";
    if (value === "dashboard") return location.pathname === "/dashboard";
    if (value === "metrics") return location.pathname === "/metrics";
    if (value === "alertas") return location.pathname === "/alertas";
    if (value === "pricing") return location.pathname === "/pricing";
    if (value === "settings") return location.pathname === "/settings";
    if (value === "support") return location.pathname === "/support";
    if (value === "wl_dashboard") return location.pathname === "/white-label" || location.pathname === "/white-label/dashboard";
    if (value === "wl_ads") return location.pathname === "/white-label/ads";
    if (value === "wl_metrics") return location.pathname === "/white-label/metrics";
    if (value === "wl_tasks") return location.pathname === "/white-label/tasks";
    if (value === "wl_licenses") return location.pathname === "/white-label/licenses";
    if (value === "wl_settings") return location.pathname === "/white-label/settings";
    if (value === "promotions_center") return location.pathname === "/central-promocoes";
    if (value === "operational_control") return location.pathname.startsWith("/controle-operacional");
    if (value === "operational_management") return location.pathname.startsWith("/gestao-operacional");
    if (value === "marketing") return location.pathname.startsWith("/marketing");
    if (value === "comercial") return location.pathname.startsWith("/comercial");
    if (value === "publicidade") return location.pathname.startsWith("/publicidade");
    if (value === "finance") return location.pathname.startsWith("/financeiro");
    if (value === "legal") return location.pathname.startsWith("/juridico");
    if (value === "goals") return location.pathname.startsWith("/meta");
    if (value === "central_settings") return location.pathname.startsWith("/configuracoes");
    return currentTab === value;
  };

  const isCollapsed = state === "collapsed";

  return (
    <Sidebar
      className={cn(
        "border-r transition-all duration-300",
        isCollapsed ? "w-16" : "w-64",
        "border-white/5"
      )}
      collapsible="icon"
    >
      <SidebarHeader className={cn("border-none px-4 pt-4")}>
        <div className="flex items-center justify-between">
          <div className={cn(
            "flex items-center gap-3 transition-all duration-300 overflow-hidden",
            isCollapsed && "hidden"
          )}>
            <div className="h-8 w-8 flex-shrink-0">
              <img src="/logo.menu.png" alt="Mercado Mind" className="h-full w-full object-contain" />
            </div>
            <span className="font-black text-lg tracking-tighter whitespace-nowrap text-white">
              Mercado <span className="text-blue-500">Mind</span>
            </span>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="h-8 w-8 ml-auto text-white hover:bg-white/10"
          >
            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        {!isCollapsed && activeRole && activeRole !== "admin" && (
          <div className="mt-4">
            <p className="text-[10px] font-bold text-blue-500 uppercase tracking-widest px-1 mb-2">Conta Ativa</p>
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

      <SidebarContent className="border-none pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {items.map((item) => {
                const active = isActive(item.value);
                if (item.children?.length) {
                  const groupOpen = Boolean(openGroups[item.value]);
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        isActive={active}
                        onClick={() => {
                          if (isCollapsed) navigate(item.url);
                          else setOpenGroups((current) => ({ ...current, [item.value]: !current[item.value] }));
                        }}
                        className={cn(
                          "flex items-center gap-3 rounded-xl px-3 py-4 transition-all duration-200",
                          active ? "bg-white text-primary shadow-lg hover:bg-white hover:text-primary" : "text-slate-300 hover:bg-white/5 hover:text-white"
                        )}
                      >
                        <item.icon className={cn("h-5 w-5", active ? "text-primary" : "text-slate-300")} />
                        {!isCollapsed && <span className="flex-1 text-left font-bold text-[13px] tracking-tight">{item.title}</span>}
                        {!isCollapsed && <ChevronDown className={cn("h-4 w-4 transition-transform", groupOpen && "rotate-180")} />}
                      </SidebarMenuButton>
                      {!isCollapsed && groupOpen && (
                        <div className="ml-5 mt-1 space-y-1 border-l border-white/10 pl-3">
                          {item.children?.map((child) => (
                            <NavLink
                              key={child.value}
                              to={child.url}
                              className={({ isActive: childActive }) => cn(
                                "block rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                                ((child as { activeWhen?: (p: string) => boolean }).activeWhen?.(location.pathname) ?? childActive) ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white"
                              )}
                            >
                              {child.title}
                            </NavLink>
                          ))}
                        </div>
                      )}
                    </SidebarMenuItem>
                  );
                }
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-4 transition-all duration-200",
                        active
                          ? "bg-white text-primary shadow-lg hover:bg-white hover:text-primary"
                          : "text-slate-300 hover:bg-white/5 hover:text-white"
                      )}
                    >
                      <NavLink to={item.url} className="w-full">
                        <item.icon className={cn("h-5 w-5", active ? "text-primary" : "text-slate-300")} />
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

      <SidebarFooter className="border-none px-4 py-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={signOut}
              className="flex items-center gap-3 rounded-xl px-3 py-4 text-slate-300 transition-all duration-200 hover:bg-red-500/10 hover:text-red-400"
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
