import { useState, useEffect } from "react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { AccountSwitcher } from "@/components/AccountSwitcher";
import { MetricsTab } from "@/components/MetricsTab";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { LogOut, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";

import { useAccountSelection } from "@/hooks/useAccountSelection";

export default function Metrics() {
    const { user, role, loading: authLoading, signOut } = useAuth();
    const navigate = useNavigate();
    const { selectedOwnerId, setSelectedAccount } = useAccountSelection();

    // Redirect if not logged in
    useEffect(() => {
        if (!authLoading && !user) {
            navigate("/login");
        }
    }, [user, authLoading, navigate]);

    return (
        <>
            <div className="flex-1 flex flex-col">
                {/* Header */}
                <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
                    <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
                        <div>
                            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Métricas</h1>
                        </div>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 p-4 md:p-8 pb-32 md:pb-8">
                    <MetricsTab ownerId={selectedOwnerId || ""} />
                </div>
            </div>
        </>
    );
}
