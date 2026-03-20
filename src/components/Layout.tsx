import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

import { GlobalAnnouncements } from "./GlobalAnnouncements";
import { MobileNav } from "./MobileNav";

export function Layout({ children }: { children: React.ReactNode }) {
    const { role, loading, tier } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    // Pages that don't should show the sidebar
    const noSidebarPaths = ["/login", "/forgot-password", "/reset-password", "/obrigado"];
    const isNoSidebarPath = noSidebarPaths.includes(location.pathname);

    // Protection and Redirect logic
    useEffect(() => {
        if (!loading && role) {
            const currentPath = location.pathname;

            // 1. Admin redirection logic
            if (role === 'admin') {
                const adminAllowedPaths = ["/admin", "/admin-dashboard", "/admin-logs", "/admin-announcements", "/log", "/settings"];
                const isAdminAllowed = adminAllowedPaths.includes(currentPath);

                if (!isAdminAllowed && !isNoSidebarPath) {
                    console.log("Admin tentando acessar rota restrita, redirecionando para seu dashboard");
                    navigate("/admin-dashboard", { replace: true });
                    return;
                }
            }

            // 2. Cliente redirection logic
            if (isCliente(role)) {
                // Tier access control (Gestão = 'full')
                const restrictedTierPaths = ["/dashboard", "/planos"];
                const isRestrictedForTier = restrictedTierPaths.some(p => currentPath === p || currentPath.startsWith(p + "/"));

                if (isRestrictedForTier && tier !== 'full') {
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
                    "/autorizar-ml",
                    "/mlb/callback",
                    "/log"
                ];
                const isAllowed = allowedPaths.includes(currentPath) ||
                    currentPath.startsWith("/planos/") ||
                    currentPath.startsWith("/pesquisa-mercado/");

                if (!isAllowed && !isNoSidebarPath) {
                    navigate("/pricing", { replace: true });
                }
            }
        }
    }, [loading, role, tier, location.pathname, navigate, isNoSidebarPath]);

    if (isNoSidebarPath) {
        return <>{children}</>;
    }

    return (
        <SidebarProvider>
            <div className={cn(
                "flex min-h-screen w-full bg-slate-50",
                isCliente(role) && "pb-24' md:pb-0" // Space for mobile nav
            )}>
                {/* Hide sidebar on mobile for clients */}
                <div className={cn(isCliente(role) && "hidden md:block")}>
                    <AppSidebar />
                </div>
                
                <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                    <main className="flex-1 overflow-y-auto overflow-x-hidden">
                        <div className="px-6 pt-6">
                            <GlobalAnnouncements />
                        </div>
                        <div className={cn(isCliente(role) && "pb-24 md:pb-0")}>
                            {children}
                        </div>
                    </main>
                </div>

                {isCliente(role) && <MobileNav />}
            </div>

            {/* Global style to hide SidebarTrigger on mobile for clients */}
            {isCliente(role) && (
                <style dangerouslySetInnerHTML={{ __html: `
                    @media (max-width: 768px) {
                        [data-sidebar="trigger"] { display: none !important; }
                    }
                `}} />
            )}
        </SidebarProvider>
    );
}
