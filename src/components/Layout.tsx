import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { useLocation } from "react-router-dom";

export function Layout({ children }: { children: React.ReactNode }) {
    const { role, loading } = useAuth();
    const location = useLocation();

    // Pages that don't should show the sidebar
    const noSidebarPaths = ["/login", "/forgot-password", "/reset-password", "/obrigado"];
    const isNoSidebarPath = noSidebarPaths.includes(location.pathname);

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
