import { useState, useEffect } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CheckCircle, LogOut, RefreshCw, Loader2, Plus, Zap, Search, CheckCircle2, Trash2, Copy, Trash, Download } from "lucide-react";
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";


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
    const [isExporting, setIsExporting] = useState(false);

    // States for Drafts flow
    const [draftsDialogOpen, setDraftsDialogOpen] = useState(false);
    const [draftInitialData, setDraftInitialData] = useState<any>(null);
    const [pendingDraftId, setPendingDraftId] = useState<string | null>(null);

    // New Duplication States
    const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
    const [duplicateItemId, setDuplicateItemId] = useState<string | null>(null);
    const [duplicateItemTitle, setDuplicateItemTitle] = useState("");
    const [newTitle, setNewTitle] = useState("");
    const [longTail, setLongTail] = useState("");
    const [customSku, setCustomSku] = useState("");
    const [duplicatingItem, setDuplicatingItem] = useState<string | null>(null);
    const [successDialogOpen, setSuccessDialogOpen] = useState(false);
    const [successData, setSuccessData] = useState<{ mlb: string; permalink: string } | null>(null);

    const [missingAttributesDialog, setMissingAttributesDialog] = useState<{
        open: boolean;
        attributes: any[];
        itemId: string;
        newTitle: string;
    }>({ open: false, attributes: [], itemId: "", newTitle: "" });
    const [manualAttributeValues, setManualAttributeValues] = useState<Record<string, string>>({});

    const handleOpenDuplicateDialog = (itemId: string, itemTitle: string, itemSku?: string) => {
        setDuplicateItemId(itemId);
        setDuplicateItemTitle(itemTitle);
        setNewTitle(itemTitle);
        setLongTail("");
        setCustomSku(itemSku || "");
        setDuplicateDialogOpen(true);
    };

    const handleDuplicateItem = async (manualAttributes?: Record<string, string>) => {
        const itemId = manualAttributes ? missingAttributesDialog.itemId : duplicateItemId;
        const titleToUse = manualAttributes ? missingAttributesDialog.newTitle : newTitle.trim();

        if (!user || !selectedOwnerId || !itemId || !titleToUse) {
            toast({
                title: "Erro",
                description: "Título não pode estar vazio",
                variant: "destructive",
            });
            return;
        }

        setDuplicatingItem(itemId);
        try {
            const body: any = {
                owner_id: selectedOwnerId,
                item_id: itemId,
                new_title: titleToUse,
            };
            if (longTail.trim()) body.long_tail = longTail.trim();
            if (customSku.trim()) body.custom_sku = customSku.trim();
            if (manualAttributes) body.manual_attributes = manualAttributes;

            const data = await apiPost("/api/ml/listings/duplicate", body);

            if (data.needs_manual_input && data.missing_attributes) {
                setMissingAttributesDialog({
                    open: true,
                    attributes: data.missing_attributes,
                    itemId: itemId,
                    newTitle: titleToUse,
                });
                setManualAttributeValues({});
                setDuplicateDialogOpen(false);
                return;
            }

            if (data.error) {
                toast({
                    title: "Erro",
                    description: data.error,
                    variant: "destructive",
                });
                return;
            }

            setSuccessData({
                mlb: data.new_item_id,
                permalink: data.permalink || `https://produto.mercadolivre.com.br/${data.new_item_id}`
            });
            setSuccessDialogOpen(true);

            setDuplicateDialogOpen(false);
            setDuplicateItemId(null);
            setNewTitle("");
            setLongTail("");
            setCustomSku("");
            setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" });
            await refetchListings(true);
        } catch (error: any) {
            console.error("Error duplicating item:", error);
            toast({
                title: "Erro",
                description: error.message || "Falha ao duplicar anúncio",
                variant: "destructive",
            });
        } finally {
            setDuplicatingItem(null);
        }
    };

    const handleSubmitManualAttributes = () => {
        const missingFields = missingAttributesDialog.attributes.filter(
            attr => !manualAttributeValues[attr.id]
        );

        if (missingFields.length > 0) {
            toast({
                title: "Erro",
                description: "Por favor, preencha todos os campos obrigatórios",
                variant: "destructive",
            });
            return;
        }

        handleDuplicateItem(manualAttributeValues);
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

    const handleExportListings = async () => {
        if (!selectedOwnerId) {
            toast({ title: "Atenção", description: "Selecione uma conta no menu lateral.", variant: "destructive" });
            return;
        }

        const accountListings = (listingsData?.items || []).filter((item: any) =>
            !selectedMLUserId || !item.ml_user_id || item.ml_user_id === selectedMLUserId
        );

        if (accountListings.length === 0) {
            toast({ title: "Nenhum anúncio", description: "Não há anúncios disponíveis para exportar nesta conta." });
            return;
        }

        setIsExporting(true);
        try {
            const XLSX = await import("xlsx");
            const statusLabels: Record<string, string> = {
                active: "Ativo",
                paused: "Pausado",
                closed: "Encerrado",
                under_review: "Em revisão",
                inactive: "Inativo",
            };

            const rows = accountListings.map((item: any) => {
                const pricing = listingsData?.pricing?.[item.id] || {};
                const totalCosts =
                    Number(pricing.cost_price || 0) +
                    Number(pricing.extra_cost || 0) +
                    Number(pricing.ml_fee || 0) +
                    Number(pricing.tax_amount || 0) +
                    Number(pricing.shipping_cost || 0);

                return {
                    MLB: item.id || "",
                    Título: item.title || "",
                    SKU: item.sku || "",
                    Status: statusLabels[item.status] || item.status || "",
                    "Anúncio de catálogo": item.catalog_listing ? "Sim" : "Não",
                    "Preço atual (R$)": Number(item.price || 0),
                    "Preço original (R$)": item.original_price != null ? Number(item.original_price) : "",
                    "Preço final calculado (R$)": pricing.final_price != null ? Number(pricing.final_price) : "",
                    "Custo do produto (R$)": pricing.cost_price != null ? Number(pricing.cost_price) : "",
                    "Custo extra (R$)": pricing.extra_cost != null ? Number(pricing.extra_cost) : "",
                    "Taxa Mercado Livre (R$)": pricing.ml_fee != null ? Number(pricing.ml_fee) : "",
                    "Imposto (R$)": pricing.tax_amount != null ? Number(pricing.tax_amount) : "",
                    "Frete (R$)": pricing.shipping_cost != null ? Number(pricing.shipping_cost) : "",
                    "Custos totais (R$)": Object.keys(pricing).length ? totalCosts : "",
                    "Lucro (R$)": pricing.profit != null ? Number(pricing.profit) : "",
                    "Margem de contribuição (%)": pricing.profit_margin != null ? Number(pricing.profit_margin) : "",
                    "Data de criação": item.date_created ? new Date(item.date_created).toLocaleString("pt-BR") : "",
                    "Link do anúncio": item.permalink || "",
                    "Link da imagem": item.thumbnail || "",
                };
            });

            const worksheet = XLSX.utils.json_to_sheet(rows);
            worksheet["!cols"] = Object.keys(rows[0]).map((column) => ({
                wch: Math.min(
                    60,
                    Math.max(column.length + 2, ...rows.map((row: any) => String(row[column] ?? "").length + 2))
                ),
            }));
            worksheet["!autofilter"] = { ref: worksheet["!ref"] || ("A1:S" + (rows.length + 1)) };

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "Meus anúncios");

            const accountLabel = String(selectedMLUserId || selectedOwnerId).replace(/[^a-zA-Z0-9_-]/g, "-");
            const dateLabel = new Date().toISOString().slice(0, 10);
            XLSX.writeFile(workbook, `meus-anuncios-${accountLabel}-${dateLabel}.xlsx`);

            toast({
                title: "Exportação concluída",
                description: `${rows.length} anúncio(s) exportado(s) com sucesso.`,
            });
        } catch (error: any) {
            console.error("Erro ao exportar anúncios:", error);
            toast({
                title: "Erro na exportação",
                description: error?.message || "Não foi possível gerar a planilha.",
                variant: "destructive",
            });
        } finally {
            setIsExporting(false);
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
                                className="h-9 rounded-xl font-bold bg-white border-slate-200 text-slate-600 hover:bg-slate-50 transition-all gap-2"
                                onClick={handleExportListings}
                                disabled={isExporting || loading || !selectedOwnerId}
                            >
                                {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                                {isExporting ? "Exportando..." : "Exportar anúncios"}
                            </Button>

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
                            onDuplicate={(item) => {
                                console.log("[Index] Abrindo modal de duplicação para:", item.id, item.sku);
                                handleOpenDuplicateDialog(item.id, item.title, item.sku);
                            }}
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

                        <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
                            <DialogContent className="sm:max-w-md">
                                <DialogHeader>
                                    <DialogTitle>Duplicar Anúncio</DialogTitle>
                                    <DialogDescription>
                                        Altere o título do anúncio duplicado
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="space-y-4 py-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="original-title">Título Original</Label>
                                        <Input id="original-title" value={duplicateItemTitle} disabled className="bg-muted" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="new-title">Novo Título</Label>
                                        <Input id="new-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Digite o novo título" maxLength={60} />
                                        <p className="text-xs text-muted-foreground">{newTitle.length}/60 caracteres</p>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="long-tail">Calda Longa</Label>
                                        <Input id="long-tail" value={longTail} onChange={(e) => setLongTail(e.target.value)} placeholder="Digite a calda longa (MODEL ou LINE)" />
                                        <p className="text-xs text-muted-foreground">Será usado para preencher MODEL ou LINE (prioridade MODEL)</p>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="custom-sku">SKU Principal</Label>
                                        <Input id="custom-sku" value={customSku} onChange={(e) => setCustomSku(e.target.value)} placeholder="Digite o SKU principal" />
                                    </div>
                                </div>
                                <div className="flex justify-end gap-2">
                                    <Button variant="outline" onClick={() => setDuplicateDialogOpen(false)} disabled={duplicatingItem !== null}>Cancelar</Button>
                                    <Button onClick={() => handleDuplicateItem()} disabled={duplicatingItem !== null || !newTitle.trim()}>
                                        {duplicatingItem ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Duplicando...</> : <><Copy className="mr-2 h-4 w-4" />Duplicar</>}
                                    </Button>
                                </div>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={missingAttributesDialog.open} onOpenChange={(open) => {
                            if (!open) {
                                setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" });
                                setManualAttributeValues({});
                            }
                        }}>
                            <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle>Atributos Obrigatórios Faltando</DialogTitle>
                                    <DialogDescription>Este anúncio requer atributos adicionais que não puderam ser copiados automaticamente.</DialogDescription>
                                </DialogHeader>
                                <div className="space-y-4 py-4">
                                    {missingAttributesDialog.attributes.map((attr) => (
                                        <div key={attr.id} className="space-y-2">
                                            <Label htmlFor={attr.id}>{attr.name} <span className="text-red-500">*</span></Label>
                                            {attr.values && attr.values.length > 0 ? (
                                                <Select value={manualAttributeValues[attr.id] || ""} onValueChange={(value) => setManualAttributeValues(prev => ({ ...prev, [attr.id]: value }))}>
                                                    <SelectTrigger id={attr.id}><SelectValue placeholder="Selecione uma opção" /></SelectTrigger>
                                                    <SelectContent>{attr.values.map((val: any) => <SelectItem key={val.id} value={val.name}>{val.name}</SelectItem>)}</SelectContent>
                                                </Select>
                                            ) : (
                                                <Input id={attr.id} value={manualAttributeValues[attr.id] || ""} onChange={(e) => setManualAttributeValues(prev => ({ ...prev, [attr.id]: e.target.value }))} placeholder={`Digite ${attr.name.toLowerCase()}`} />
                                            )}
                                        </div>
                                    ))}
                                </div>
                                <DialogFooter>
                                    <Button variant="outline" onClick={() => { setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" }); setManualAttributeValues({}); }} disabled={duplicatingItem !== null}>Cancelar</Button>
                                    <Button onClick={handleSubmitManualAttributes} disabled={duplicatingItem !== null}>{duplicatingItem ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Duplicando...</> : <><Copy className="mr-2 h-4 w-4" />Duplicar Anúncio</>}</Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
                            <DialogContent className="sm:max-w-md">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" />Anúncio Duplicado com Sucesso!</DialogTitle>
                                    <DialogDescription>O anúncio foi criado e já está disponível no Mercado Livre</DialogDescription>
                                </DialogHeader>
                                <div className="space-y-4 py-4">
                                    <div className="space-y-2">
                                        <Label>MLB do Produto</Label>
                                        <div className="flex gap-2">
                                            <Input value={successData?.mlb || ""} readOnly className="bg-muted" />
                                            <Button variant="outline" size="icon" onClick={() => { navigator.clipboard.writeText(successData?.mlb || ""); toast({ title: "MLB copiado!" }); }}><Copy className="h-4 w-4" /></Button>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Link do Anúncio</Label>
                                        <div className="flex gap-2">
                                            <Input value={successData?.permalink || ""} readOnly className="bg-muted" />
                                            <Button variant="outline" size="icon" onClick={() => { navigator.clipboard.writeText(successData?.permalink || ""); toast({ title: "Link copiado!" }); }}><Copy className="h-4 w-4" /></Button>
                                        </div>
                                    </div>
                                </div>
                            </DialogContent>
                        </Dialog>
                    </>
                )}
            </main>
        </div>
    );
};

export default Index;