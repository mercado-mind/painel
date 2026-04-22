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


const Index = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { toast } = useToast();
    const { user, role, signOut } = useAuth();
    const tab = searchParams.get("tab") || "operador";

    const { selectedOwnerId } = useAccountSelection();
    const { data: listingsData, isLoading: loading, refetch: refetchListings } = useListingsCache(selectedOwnerId);

    // States for Create Ad flow
    const [createAdDialogOpen, setCreateAdDialogOpen] = useState(false);
    const [itemToDuplicateId, setItemToDuplicateId] = useState<string | null>(null);

    const handleDuplicate = (id: string) => {
        setItemToDuplicateId(id);
        setCreateAdDialogOpen(true);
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

    const handleOpenCreateChart = async () => {
        const domain_id = suggestedCategories.find(c => c.category_id === scratchData.category_id)?.domain_id || scratchData.category_id;
        setLoadingTechnicalSheet(true);
        setCreateChartDialogOpen(true);
        try {
            const sheet = await apiGet(`/api/ml/charts/technical-sheet?owner_id=${selectedOwnerId}&domain_id=${domain_id}`);
            setChartTechnicalSheet(sheet);

            // Inicializar primeira linha e atributos obrigatórios
            const genderAttr = sheet.attributes?.find((a: any) => a.id === 'GENDER');
            const initialAttrs: Record<string, any> = {};
            if (genderAttr) {
                const manualGender = manualAttributes['GENDER'];
                if (manualGender) initialAttrs['GENDER'] = manualGender.value_name || manualGender.value_id;
            }

            const mainAttrId = sheet.main_attribute?.attributes?.[0]?.id || 'SIZE';

            setNewChartData({
                name: `Guia de Medidas - ${scratchData.title}`,
                measure_type: "BODY_MEASURE",
                attributes: initialAttrs,
                rows: [{ id: Date.now().toString(), [mainAttrId]: "" }]
            });
        } catch (err) {
            toast({ title: "Erro", description: "Não foi possível carregar a ficha técnica da guia.", variant: "destructive" });
            setCreateChartDialogOpen(false);
        } finally {
            setLoadingTechnicalSheet(false);
        }
    };

    const handleSaveChart = async () => {
        if (!newChartData.name) {
            toast({ title: "Erro", description: "O nome da guia é obrigatório.", variant: "destructive" });
            return;
        }

        const domain_id = suggestedCategories.find(c => c.category_id === scratchData.category_id)?.domain_id || scratchData.category_id;
        const mainAttrId = chartTechnicalSheet?.main_attribute?.attributes?.[0]?.id || 'SIZE';

        if (newChartData.rows.length === 0) {
            toast({ title: "Erro", description: "Adicione pelo menos uma linha na guia.", variant: "destructive" });
            return;
        }

        if (newChartData.rows.some(r => !r[mainAttrId])) {
            toast({ title: "Erro", description: "Preencha o tamanho principal em todas as linhas.", variant: "destructive" });
            return;
        }

        try {
            const payload = {
                owner_id: selectedOwnerId,
                names: { MLB: newChartData.name },
                domain_id: domain_id,
                site_id: 'MLB',
                measure_type: newChartData.measure_type,
                main_attribute: {
                    attributes: [{ site_id: 'MLB', id: mainAttrId }]
                },
                attributes: Object.entries(newChartData.attributes)
                    .filter(([_, val]) => val)
                    .map(([id, val]) => ({
                        id,
                        values: [{ name: val }]
                    })),
                rows: newChartData.rows.map(r => ({
                    attributes: Object.entries(r)
                        .filter(([id, val]) => id !== 'id' && val)
                        .map(([id, val]) => ({
                            id,
                            values: [{ name: val }]
                        }))
                }))
            };

            const res = await apiPost('/api/ml/charts', payload);
            if (res.id) {
                toast({ title: "Sucesso!", description: "Guia de tamanhos criada com sucesso." });
                setCreateChartDialogOpen(false);

                // Atualizar lista de guias
                const gridFilterAttrs = categoryAttributes
                    .filter(a => {
                        const GRID_FILTER_TAGS = ['grid_filter', 'size_grid_filter'];
                        const tags = Array.isArray(a.tags) ? a.tags : Object.keys(a.tags || {}).filter(k => a.tags[k]);
                        return tags.some((t: string) => GRID_FILTER_TAGS.includes(t));
                    })
                    .map(a => {
                        const filled = manualAttributes[a.id];
                        if (!filled?.value_name && !filled?.value_id) return null;
                        return {
                            id: a.id,
                            values: [{ id: filled.value_id || undefined, name: filled.value_name }]
                        };
                    })
                    .filter(Boolean);

                const grids = await apiPost('/api/ml/size-grids', {
                    owner_id: selectedOwnerId,
                    domain_id,
                    attributes: gridFilterAttrs
                }).catch(() => []);

                setSizeGrids(Array.isArray(grids) ? grids : []);
                setSelectedGridId(res.id);

                setManualAttributes(prev => ({
                    ...prev,
                    SIZE_GRID_ID: { value_id: res.id, value_name: res.id },
                    SIZE_GRID_ROW_ID: { value_id: res.rows?.[0]?.id, value_name: res.rows?.[0]?.id }
                }));
            }
        } catch (err: any) {
            toast({ title: "Erro ao criar guia", description: err.message, variant: "destructive" });
        }
    };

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
                                    onClick={() => {
                                        setItemToDuplicateId(null);
                                        setCreateAdDialogOpen(true);
                                    }}
                                >
                                    <Plus className="h-4 w-4" />
                                    Criar Anúncio
                                </Button>
                            )}


                            <Button
                                variant="outline"
                                size="sm"
                                className="h-9 rounded-xl font-bold bg-white border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                                onClick={() => refetchListings(true)}
                                disabled={loading}
                            >
                                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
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
                            selectedOwnerId={selectedOwnerId}
                            onSuccess={() => refetchListings(true)}
                            itemToDuplicateId={itemToDuplicateId}
                        />
                    </>
                )}
            </main>
        </div>
    );
};

export default Index;