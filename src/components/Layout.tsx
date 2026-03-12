import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useEffect } from "react";

export function Layout({ children }: { children: React.ReactNode }) {
    const { role, loading, tier } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    // Pages that don't should show the sidebar
    const noSidebarPaths = ["/login", "/forgot-password", "/reset-password", "/obrigado"];
    const isNoSidebarPath = noSidebarPaths.includes(location.pathname);

    // Protection and Redirect logic (centralized from old useAuth hook)
    useEffect(() => {
        if (!loading && isCliente(role)) {
            const currentPath = location.pathname;

            // Tier access control (Gestão = 'full')
            const restrictedTierPaths = ["/dashboard", "/planos"];
            const isRestrictedForTier = restrictedTierPaths.some(p => currentPath === p || currentPath.startsWith(p + "/"));

            if (isRestrictedForTier && tier !== 'full') {
                console.log("Redirecionando por restrição de tier:", currentPath);
                navigate("/overview", { replace: true });
                return;
            }

            const allowedPaths = [
                "/pricing",
                "/dashboard",
                "/planos",
                "/metrics",
                "/overview",
                "/robot-test",
                "/settings",
                "/checkout",
                "/autorizar-ml",
                "/mlb/callback",
                "/log"
            ];
            const isAllowed = allowedPaths.includes(currentPath) ||
                currentPath.startsWith("/planos/") ||
                currentPath.startsWith("/pesquisa-mercado/");

            if (!isAllowed && !isNoSidebarPath) {
                console.log("Redirecionando por restrição de role:", currentPath);
                navigate("/pricing", { replace: true });
            }
        }
    }, [loading, role, tier, location.pathname, navigate, isNoSidebarPath]);

    if (isNoSidebarPath) {
        return <>{children}</>;
    }

    return (
        <SidebarProvider>
            <div className="flex min-h-screen w-full bg-slate-50">
                <AppSidebar />
                <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                    {children}
                </div>
            </div>
        </SidebarProvider>
    );
}
