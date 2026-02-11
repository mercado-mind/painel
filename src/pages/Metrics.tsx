import { useState, useEffect } from "react";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AccountSwitcher } from "@/components/AccountSwitcher";
import { MetricsTab } from "@/components/MetricsTab";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { LogOut, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";

export default function Metrics() {
    const { user, role, loading: authLoading, signOut } = useAuth();
    const navigate = useNavigate();
    const { toast } = useToast();

    // State for selected owner
    const [selectedOwnerId, setSelectedOwnerId] = useState<string | null>(
        localStorage.getItem("selectedOwnerId")
    );

    // Redirect if not logged in
    useEffect(() => {
        if (!authLoading && !user) {
            navigate("/login");
        }
    }, [user, authLoading, navigate]);

    // Auto-load client's account
    useEffect(() => {
        const loadClientAccount = async () => {
            if (role === "cliente" && user && !selectedOwnerId) {
                try {
                    const { apiRequest } = await import("@/lib/api");
                    const data = await apiRequest("/api/ml/accounts");
                    const accounts = data?.accounts || [];

                    if (accounts.length > 0) {
                        const ownerId = accounts[0].owner_id;
                        setSelectedOwnerId(ownerId);
                        localStorage.setItem("selectedOwnerId", ownerId);
                    }
                } catch (error) {
                    console.error("Error loading client account:", error);
                }
            }
        };

        if (role && user) {
            loadClientAccount();
        }
    }, [role, user, selectedOwnerId]);

    const handleAccountChange = (ownerId: string) => {
        setSelectedOwnerId(ownerId);
        localStorage.setItem("selectedOwnerId", ownerId);
    };

    const handleLogout = async () => {
        await signOut();
        toast({
            title: "Desconectado",
            description: "Você foi desconectado com sucesso",
        });
        navigate("/login");
    };

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <SidebarProvider>
            <div className="flex min-h-screen w-full bg-background">
                <AppSidebar />
                <div className="flex-1 flex flex-col">
                    {/* Header */}
                    <div className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50 shadow-soft">
                        <div className="px-6 py-4 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <SidebarTrigger />
                                <h1 className="text-lg font-semibold">Métricas</h1>
                            </div>
                            <div className="flex items-center gap-2">
                                {(role === "admin" || role === "funcionario") && (
                                    <AccountSwitcher
                                        onAccountChange={handleAccountChange}
                                        currentOwnerId={selectedOwnerId}
                                    />
                                )}
                                {role === "admin" && (
                                    <Button variant="outline" size="sm" onClick={() => navigate("/admin")}>
                                        Painel Admin
                                    </Button>
                                )}
                                <Button variant="outline" size="sm" onClick={handleLogout} className="hover:bg-destructive hover:text-destructive-foreground transition-colors">
                                    <LogOut className="mr-2 h-4 w-4" />
                                    Sair
                                </Button>
                            </div>
                        </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 p-6">
                        <MetricsTab ownerId={selectedOwnerId || ""} />
                    </div>
                </div>
            </div>
        </SidebarProvider>
    );
}
