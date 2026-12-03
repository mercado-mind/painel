import { lazy, Suspense, useEffect, useState } from "react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { OnboardingQualificationModal } from "./OnboardingQualificationModal";
import { ACCESS_ONLY_ROLE, canSeeGoals, firstSectionHome, hasSection, isAdminAllowedPath, sectionOfPath } from "@/lib/routeAccess";

// Lazy loading components that are only used inside the dashboard
const AppSidebar = lazy(() => import("./AppSidebar").then(module => ({ default: module.AppSidebar })));
const GlobalAnnouncements = lazy(() => import("./GlobalAnnouncements").then(module => ({ default: module.GlobalAnnouncements })));
const MobileNav = lazy(() => import("./MobileNav").then(module => ({ default: module.MobileNav })));
const MobileTopBar = lazy(() => import("./MobileTopBar").then(module => ({ default: module.MobileTopBar })));

export function Layout({ children }: { children: React.ReactNode }) {
    const { role, roleData, loading, tier, refreshAuth } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [onboardingOpen, setOnboardingOpen] = useState(false);

    // Pages that don't should show the sidebar
    const noSidebarPaths = ["/", "/login", "/forgot-password", "/reset-password", "/obrigado", "/checkout", "/checkout-licenca", "/faq", "/assets"];
    const isNoSidebarPath = noSidebarPaths.some(path => location.pathname === path || location.pathname.startsWith("/assets/")) ||
        location.pathname.startsWith("/cadastro-cliente/") || location.pathname === "/cadastro-cliente-retorno" ||
        location.pathname === "/base-de-conhecimento" || location.pathname.startsWith("/base-de-conhecimento/");
    const requiresOnboarding = !loading && isCliente(role) && roleData?.onboarding_completed === false;
    const isMarketResearchOnly =
        (role === "cliente" || role === "cliente_saas") &&
        roleData?.plano?.trim().toLowerCase() === "pesquisa de mercado";

    useEffect(() => {
        if (!requiresOnboarding || isNoSidebarPath) {
            setOnboardingOpen(false);
            return;
        }

        // Aguarda o painel terminar de aparecer antes de abrir a qualificação.
        const timer = window.setTimeout(() => {
            setOnboardingOpen(true);
        }, 5000);

        return () => window.clearTimeout(timer);
    }, [requiresOnboarding, isNoSidebarPath]);

    // Protection and Redirect logic
    useEffect(() => {
        if (!loading && role) {
            const currentPath = location.pathname;

            // 1. Admin redirection logic
            if (role === 'admin') {
                // Inclui /gestao-operacional/* (sem isso o admin era jogado de volta para /admin-dashboard).
                const isAdminAllowed = isAdminAllowedPath(currentPath);

                if (!isAdminAllowed && !isNoSidebarPath) {
                    console.log("Admin tentando acessar rota restrita, redirecionando para seu dashboard");
                    navigate("/admin-dashboard", { replace: true });
                    return;
                }
            }

            // 1b. Acesso extra (Marketing, Comercial, Meta) liberado na Gestão de usuários: a página é permitida para este usuário.
            const section = sectionOfPath(currentPath);
            if (section && role !== 'admin' && hasSection(role, roleData, section)) return;
            // Aba Meta: funcionário e quem tem Marketing ou Comercial também entram (cada um vê só os blocos dele).
            if (section === "meta" && role !== 'admin' && canSeeGoals(role, roleData)) return;
            // Só áreas (sem cargo): fora das áreas liberadas, vai para a primeira delas.
            if (role === ACCESS_ONLY_ROLE) {
                if (!isNoSidebarPath) navigate(firstSectionHome(roleData?.extra_access), { replace: true });
                return;
            }

            // 2. White Label Aluno (Gestor) redirection logic
            if (role === 'aluno_white_label') {
                const wlAllowedPaths = ["/white-label", "/white-label/dashboard", "/white-label/ads", "/white-label/metrics", "/white-label/licenses", "/white-label/clients", "/white-label/tasks", "/white-label/settings", "/settings", "/log", "/checkout-licenca", "/estudio-pro"];
                const isWlAllowed = wlAllowedPaths.includes(currentPath);

                if (!isWlAllowed && !isNoSidebarPath) {
                    navigate("/white-label", { replace: true });
                    return;
                }
            }

            // 3. Cliente / Cliente White Label redirection logic
            if (isCliente(role)) {
                if (isMarketResearchOnly) {
                    const researchAllowedPaths = ["/pricing", "/dashboard", "/settings"];
                    const isResearchAllowed =
                        researchAllowedPaths.includes(currentPath) ||
                        currentPath.startsWith("/pesquisa-mercado/");

                    if (!isResearchAllowed && !isNoSidebarPath) {
                        navigate("/pricing", { replace: true });
                    }
                    return;
                }

                // Tier access control (Gestão = 'full')
                const restrictedTierPaths = ["/dashboard", "/planos"];
                const isRestrictedForTier = restrictedTierPaths.some(p => currentPath === p || currentPath.startsWith(p + "/"));

                // Clientes White Label não têm tier por enquanto, vamos tratar como acesso básico ou conforme o plano deles.
                // Mas por enquanto vamos manter a lógica de restrição se tier não for full para os clientes normais.
                if (isRestrictedForTier && tier !== 'full' && role !== 'cliente_white_label') {
                    navigate("/overview", { replace: true });
                    return;
                }

                const allowedPaths = [
                    "/pricing",
                    "/dashboard",
                    "/planos",
                    "/metrics",
                    "/alertas",
                    "/overview",
                    "/settings",
                    "/support",
                    "/checkout",
                    "/checkout-licenca",
                    "/autorizar-ml",
                    "/mlb/callback",
                    "/log",
                    "/estudio-pro"
                ];
                const isAllowed = allowedPaths.includes(currentPath) ||
                    currentPath.startsWith("/planos/") ||
                    currentPath.startsWith("/pesquisa-mercado/");

                if (!isAllowed && !isNoSidebarPath) {
                    navigate("/overview", { replace: true });
                }
            }
        }
    }, [loading, role, roleData, tier, location.pathname, navigate, isNoSidebarPath, isMarketResearchOnly]);

    if (isNoSidebarPath) {
        return <main>{children}</main>;
    }

    return (
        <>
        <OnboardingQualificationModal
            open={onboardingOpen}
            onCompleted={() => {
                setOnboardingOpen(false);
                void refreshAuth();
            }}
        />
        <SidebarProvider>
            <div className={cn(
                "flex min-h-screen w-full bg-slate-50",
                role === 'aluno_white_label' && "pb-24 md:pb-0"
            )}>
                <Suspense fallback={null}>
                    {/* Cliente: AppSidebar aparece no mobile como gaveta (Sheet). White-label aluno continua com a barra inferior. */}
                    <div className={cn(role === 'aluno_white_label' && "hidden md:block")}>
                        <AppSidebar />
                    </div>
                </Suspense>

                <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                    <main className="flex-1 overflow-y-auto overflow-x-hidden">
                        <Suspense fallback={null}>
                            {isCliente(role) && <MobileTopBar />}
                        </Suspense>
                        <Suspense fallback={null}>
                            <div className="px-6 pt-6">
                                <GlobalAnnouncements />
                            </div>
                        </Suspense>
                        <div className={cn(role === 'aluno_white_label' && "pb-24 md:pb-0")}>
                            {children}
                        </div>
                    </main>
                </div>

                <Suspense fallback={null}>
                    {role === 'aluno_white_label' && <MobileNav />}
                </Suspense>
            </div>

            {(isCliente(role) || role === 'aluno_white_label') && (
                <style dangerouslySetInnerHTML={{ __html: `
                    @media (max-width: 768px) {
                        [data-sidebar="trigger"] { display: none !important; }
                    }
                `}} />
            )}
        </SidebarProvider>
        </>
    );
}
