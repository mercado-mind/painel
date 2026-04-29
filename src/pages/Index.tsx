import { useState, useEffect } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CheckCircle, LogOut, RefreshCw, Loader2, Plus, Zap, Search, CheckCircle2, Trash2, Copy, Trash } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { AnunciosPromocoes } from "@/components/AnunciosPromocoes";
import { Clientes } from "@/components/Clientes";
import { useListingsCache } from "@/hooks/useListingsCache";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { apiGet, apiPost, apiPostMultipart } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { MLAdCreationDialog } from "@/components/MLAdCreationDialog";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { MLDraftsDialog } from "@/components/MLDraftsDialog";
import { apiPut, apiDelete } from "@/lib/api";
import { FileText } from "lucide-react";


const Index = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { toast } = useToast();
    const { user, role, signOut } = useAuth();
    const tab = searchParams.get("tab") || "operador";

    const { selectedOwnerId, selectedMLUserId } = useAccountSelection();
    const { data: listingsData, isFetching: loading, refetchListings } = useListingsCache(selectedOwnerId);
    const { data: syncStatus } = useSyncStatus(selectedOwnerId, selectedMLUserId, true);
    const isCurrentlySyncing = loading || syncStatus?.status === 'syncing';

    // States for Create Ad flow
    const [createAdDialogOpen, setCreateAdDialogOpen] = useState(false);
    const [itemToDuplicateId, setItemToDuplicateId] = useState<string | null>(null);
    const [isActionLoading, setIsActionLoading] = useState(false);

    // States for Drafts flow
    const [draftsDialogOpen, setDraftsDialogOpen] = useState(false);
    const [draftInitialData, setDraftInitialData] = useState<any>(null);
    const [pendingDraftId, setPendingDraftId] = useState<string | null>(null);

    const handleDuplicate = (id: string) => {
        if (!selectedOwnerId) {
            toast({ title: "Atenção", description: "Selecione uma conta primeiro.", variant: "destructive" });
            return;
        }
        setItemToDuplicateId(id);
        setCreateAdDialogOpen(true);
    };

    const handleManualSync = async () => {
        if (!selectedOwnerId) {
            toast({ title: "Atenção", description: "Selecione uma conta no menu lateral.", variant: "destructive" });
            return;
        }

        setIsActionLoading(true);
        try {
            await refetchListings(true);
            toast({ title: "Sincronização iniciada", description: "A varredura de anúncios começou." });
        } catch (err: any) {
            console.error("Erro ao sincronizar:", err);
            toast({ title: "Erro na sincronização", description: err.message || "Tente novamente.", variant: "destructive" });
        } finally {
            setIsActionLoading(false);
        }
    };

    const handleOpenCreateAd = () => {
        if (!selectedOwnerId) {
            toast({ title: "Atenção", description: "Selecione uma conta no menu lateral.", variant: "destructive" });
            return;
        }
        setDraftInitialData(null);
        setItemToDuplicateId(null);
        setCreateAdDialogOpen(true);
    };

    const handleUseDraft = (payload: any, draftId: string) => {
        setDraftInitialData(payload);
        setPendingDraftId(draftId);
        setItemToDuplicateId(null);
        setDraftsDialogOpen(false);
        setCreateAdDialogOpen(true);
    };

    const handleCreationSuccess = async () => {
        if (pendingDraftId) {
            await apiDelete(`/api/ml/drafts/${pendingDraftId}`);
            setPendingDraftId(null);
        }
        handleManualSync();
    };


    const handleSignOut = async () => {
        await signOut();
        navigate("/login");
    };

    useEffect(() => {
        if (!user) {
            navigate("/login");
            return;
        }

        if (role === "admin" || role === "aluno_white_label") {
            navigate("/white-label");
            return;
        }
    }, [user, role, navigate]);

    return (
        <div className="flex flex-col min-h-screen w-full bg-[#F8FAFC]">
            <header className="h-16 border-b bg-white flex items-center justify-between px-6 sticky top-0 z-10">
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-3">
                        <h1 className="text-lg font-bold text-slate-900">
                            {tab === "clientes" ? "Clientes" : "Anúncios"}
                        </h1>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {tab !== "clientes" && (
                        <>
                            {role === "funcionario" && (
                                <Button
                                    className="bg-primary hover:bg-slate-900 text-white font-bold h-9 px-4 gap-2 rounded-xl transition-all shadow-sm"
                                    onClick={handleOpenCreateAd}
                                    disabled={isActionLoading || isCurrentlySyncing}
                                >
                                    <Plus className="h-4 w-4" />
                                    Criar Anúncio
                                </Button>
                            )}

                            {role === "funcionario" && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9 rounded-xl font-bold bg-primary/5 border-primary/20 text-primary hover:bg-primary/10 gap-2 transition-all shadow-sm"
                                    onClick={() => setDraftsDialogOpen(true)}
                                >
                                    <FileText className="h-4 w-4" />

                                </Button>
                            )}


                            <Button
                                variant="outline"
                                size="sm"
                                className="h-9 rounded-xl font-bold bg-white border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                                onClick={handleManualSync}
                                disabled={isActionLoading || isCurrentlySyncing}
                            >
                                {(isActionLoading || isCurrentlySyncing) ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                                Sincronizar
                            </Button>
                        </>
                    )}
                </div>
            </header>

            <main className="flex-1 p-6">
                {tab === "clientes" ? (
                    <Clientes />
                ) : (
                    <>
                        <AnunciosPromocoes
                            listings={listingsData?.items || []}
                            selectedOwnerId={selectedOwnerId}
                            onRefresh={refetchListings}
                            pricingData={listingsData?.pricing || {}}
                            role={role}
                            onDuplicate={handleDuplicate}
                        />

                        <MLAdCreationDialog
                            open={createAdDialogOpen}
                            onOpenChange={setCreateAdDialogOpen}
                            selectedOwnerId={selectedOwnerId!}
                            onSuccess={handleCreationSuccess}
                            itemToDuplicateId={itemToDuplicateId}
                            initialData={draftInitialData}
                        />

                        <MLDraftsDialog
                            open={draftsDialogOpen}
                            onOpenChange={setDraftsDialogOpen}
                            selectedOwnerId={selectedOwnerId || ""}
                            onUseDraft={handleUseDraft}
                        />
                    </>
                )}
            </main>
        </div>
    );
};

export default Index;