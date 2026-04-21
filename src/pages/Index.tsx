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

const Index = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { toast } = useToast();
    const { user, role, signOut } = useAuth();
    const tab = searchParams.get("tab") || "operador";

    const { selectedOwnerId } = useAccountSelection();
    const { data: listingsData, isLoading: loading, refetch: refetchListings } = useListingsCache(selectedOwnerId);

    // States for Create Ad flow
    const [successDialogOpen, setSuccessDialogOpen] = useState(false);
    const [successData, setSuccessData] = useState<{ mlb: string; permalink: string } | null>(null);
    const [createAdDialogOpen, setCreateAdDialogOpen] = useState(false);
    const [creationStep, setCreationStep] = useState(1);
    const [batchQuantity, setBatchQuantity] = useState(1);
    const [duplicationsData, setDuplicationsData] = useState([
        { title: "", longTail: "", sku: "" },
        { title: "", longTail: "", sku: "" }
    ]);
    const [isDuplicating, setIsDuplicating] = useState(false);

    const [scratchData, setScratchData] = useState({
        title: "",
        category_id: "",
        price: "",
        available_quantity: "1",
        condition: "new",
        listing_type_id: "gold_special",
        sku: "",
        ean: "",
        description: "",
        images: [] as { id: string, url: string, loading?: boolean }[]
    });
    const [suggestedCategories, setSuggestedCategories] = useState<any[]>([]);
    const [categoryAttributes, setCategoryAttributes] = useState<any[]>([]);
    const [manualAttributes, setManualAttributes] = useState<Record<string, any>>({});
    const [loadingStepData, setLoadingStepData] = useState(false);
    const [sizeGrids, setSizeGrids] = useState<any[]>([]); // grades de tamanho disponíveis
    const [selectedGridId, setSelectedGridId] = useState<string>("");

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
                    {/* Removed SidebarTrigger icon as requested */}
                    <div className="flex items-center gap-3">
                        <h1 className="text-lg font-bold text-slate-900">
                            {tab === "clientes" ? "Clientes" : "Anúncios"}
                        </h1>
                        {/* Removed Conectado badge as requested */}
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {tab !== "clientes" && (
                        <>
                            {role === "funcionario" && (
                                <Button
                                    className="bg-primary hover:bg-slate-900 text-white font-bold h-9 px-4 gap-2 rounded-xl transition-all shadow-sm"
                                    onClick={() => setCreateAdDialogOpen(true)}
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

                    {/* Removed Logout button as requested from header */}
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
                        />

                        {/* Create Ad Dialog Chain */}
                        <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
                            <DialogContent className="max-w-md rounded-3xl">
                                <DialogHeader>
                                    <DialogTitle className="flex items-center gap-2 text-xl font-black text-slate-900">
                                        <CheckCircle className="h-6 w-6 text-green-500" />
                                        Publicado com Sucesso!
                                    </DialogTitle>
                                </DialogHeader>
                                <div className="space-y-4 py-4">
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-500">MLB do Produto</Label>
                                        <div className="flex gap-2">
                                            <Input value={successData?.mlb || ""} readOnly className="bg-slate-50 border-slate-200 rounded-xl" />
                                            <Button variant="outline" size="icon" onClick={() => { navigator.clipboard.writeText(successData?.mlb || ""); toast({ title: "Copiado!" }); }} className="rounded-xl">
                                                <Copy className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-500">Link do Anúncio</Label>
                                        <div className="flex gap-2 text-primary font-bold break-all p-3 border rounded-xl bg-slate-50">
                                            {successData?.permalink}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex justify-end gap-2">
                                    <Button variant="outline" onClick={() => window.open(successData?.permalink || "", "_blank")} className="rounded-xl font-bold">Ver no Mercado Livre</Button>
                                    <Button onClick={() => setSuccessDialogOpen(false)} className="rounded-xl font-black">Fechar</Button>
                                </div>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={createAdDialogOpen} onOpenChange={setCreateAdDialogOpen}>
                            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl">
                                <DialogHeader className="border-b pb-4 mb-4">
                                    <DialogTitle className="flex items-center gap-2 text-xl font-black text-slate-900">
                                        <Zap className="h-6 w-6 text-primary" />
                                        Publicação Profissional ML
                                    </DialogTitle>
                                    <DialogDescription className="font-medium text-slate-500">
                                        Siga o padrão profissional para subir seus anúncios.
                                    </DialogDescription>
                                </DialogHeader>

                                <div className="space-y-6 pt-2">
                                    <div className="space-y-6">
                                        {creationStep === 1 && (
                                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                                <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 1: Título e Categoria</Label>
                                                <div className="space-y-1">
                                                    <Label className="text-[10px] font-bold text-slate-400">Qual o título do produto?</Label>
                                                    <div className="relative">
                                                        <Input
                                                            value={scratchData.title}
                                                            onChange={(e) => {
                                                                setScratchData({ ...scratchData, title: e.target.value });
                                                                if (suggestedCategories.length > 0) setSuggestedCategories([]);
                                                            }}
                                                            placeholder="Digite o título..."
                                                            className="h-14 pr-12 rounded-2xl text-base font-bold"
                                                        />
                                                        <button
                                                            disabled={!scratchData.title || loadingStepData}
                                                            onClick={async () => {
                                                                setLoadingStepData(true);
                                                                try {
                                                                    const resp = await apiGet('/api/ml/predict-category', { title: scratchData.title, owner_id: selectedOwnerId });
                                                                    setSuggestedCategories(resp || []);
                                                                    if (resp?.[0]) setScratchData(s => ({ ...s, category_id: resp[0].category_id }));
                                                                } finally {
                                                                    setLoadingStepData(false);
                                                                }
                                                            }}
                                                            className="absolute right-3 top-3 h-8 w-8 flex items-center justify-center text-primary"
                                                        >
                                                            {loadingStepData ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="grid gap-2">
                                                    {suggestedCategories.slice(0, 10).map(cat => (
                                                        <button
                                                            key={cat.category_id}
                                                            onClick={() => setScratchData({ ...scratchData, category_id: cat.category_id })}
                                                            className={cn("p-4 border rounded-2xl text-left transition-all flex items-center justify-between", scratchData.category_id === cat.category_id ? "border-primary bg-primary/5 ring-1 ring-primary" : "bg-slate-50")}
                                                        >
                                                            <div>
                                                                <div className="font-extrabold text-xs uppercase tracking-tight">{cat.domain_name}</div>
                                                                <div className="text-[10px] text-slate-400 font-bold">{cat.category_name} | {cat.category_id}</div>
                                                            </div>
                                                            {scratchData.category_id === cat.category_id && <CheckCircle2 className="h-5 w-5 text-primary" />}
                                                        </button>
                                                    ))}
                                                </div>
                                                <Button className="w-full h-14 rounded-2xl font-black bg-slate-900 text-white" disabled={!scratchData.category_id || loadingStepData} onClick={async () => {
                                                    setLoadingStepData(true);
                                                    try {
                                                        const attrs = await apiPost('/api/ml/category-attributes', { category_id: scratchData.category_id, owner_id: selectedOwnerId });
                                                        setCategoryAttributes(attrs || []);
                                                        setSizeGrids([]);
                                                        setSelectedGridId("");
                                                        setManualAttributes({});
                                                        setCreationStep(2);
                                                    } finally {
                                                        setLoadingStepData(false);
                                                    }
                                                }}>{loadingStepData ? <Loader2 className="h-4 w-4 animate-spin" /> : "PRÓXIMO PASSO"}</Button>
                                            </div>
                                        )}
                                        {creationStep === 2 && (
                                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                                <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 2: Dados de Venda</Label>
                                                <div className="grid grid-cols-2 gap-4">
                                                    <div className="space-y-1">
                                                        <Label className="text-[10px] font-black text-slate-400">Preço (R$)</Label>
                                                        <Input type="number" placeholder="0,00" value={scratchData.price} onChange={e => setScratchData({ ...scratchData, price: e.target.value })} className="h-12 rounded-xl font-bold" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label className="text-[10px] font-black text-slate-400">Estoque</Label>
                                                        <Input type="number" value={scratchData.available_quantity} onChange={e => setScratchData({ ...scratchData, available_quantity: e.target.value })} className="h-12 rounded-xl font-bold" />
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                    <div className="space-y-1">
                                                        <Label className="text-[10px] font-black text-slate-400">SKU de Referência</Label>
                                                        <Input placeholder="Ex: PROD-01" value={scratchData.sku} onChange={e => setScratchData({ ...scratchData, sku: e.target.value })} className="h-12 rounded-xl font-bold" />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label className="text-[10px] font-black text-slate-400">GTIN / EAN (Cód. de Barras)</Label>
                                                        <Input placeholder="789..." value={scratchData.ean} onChange={e => setScratchData({ ...scratchData, ean: e.target.value })} className="h-12 rounded-xl font-bold" />
                                                    </div>
                                                </div>

                                                <div className="flex gap-2 pt-6">
                                                    <Button variant="ghost" onClick={() => setCreationStep(1)} className="h-12 rounded-xl font-bold">Voltar</Button>
                                                    <Button className="flex-1 h-12 rounded-xl font-black" onClick={() => setCreationStep(3)}>CONTINUAR ATRIBUTOS</Button>
                                                </div>
                                            </div>
                                        )}
                                        {creationStep === 3 && (
                                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                                <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 3: Detalhes Técnicos</Label>
                                                <div className="max-h-[350px] overflow-y-auto space-y-3 pr-2">
                                                    {/* === Atributos Gerais (sem SIZE_GRID pois vai para o próximo passo) === */}
                                                    {(() => {
                                                        const SYSTEM_IDS = [
                                                            'SIZE_GRID_ID', 'SIZE_GRID_ROW_ID',
                                                            'SELLER_SKU',
                                                            'FAMILY_ID', 'PARENT_SKU', 'PRODUCT_IDENTIFIER',
                                                            'HAZMAT_TRANSPORTABILITY', 'IS_DANGEROUS_GOOD',
                                                            'IS_TOM_BRAND', 'IS_EMERGING_BRAND', 'IS_HIGHLIGHT_BRAND',
                                                        ];
                                                        const DIMENSION_ATTRS = [
                                                            { id: 'SELLER_PACKAGE_WEIGHT', name: 'Peso do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'g', name: 'g' }, { id: 'kg', name: 'kg' }] },
                                                            { id: 'SELLER_PACKAGE_HEIGHT', name: 'Altura do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'cm', name: 'cm' }] },
                                                            { id: 'SELLER_PACKAGE_WIDTH', name: 'Largura do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'cm', name: 'cm' }] },
                                                            { id: 'SELLER_PACKAGE_LENGTH', name: 'Comprimento do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'cm', name: 'cm' }] },
                                                        ];

                                                        const finalVisible = [...categoryAttributes.filter(a => !SYSTEM_IDS.includes(a.id) && !a.tags?.read_only)];
                                                        for (const d of DIMENSION_ATTRS) {
                                                            if (!finalVisible.some(a => a.id === d.id)) {
                                                                finalVisible.push(d);
                                                            }
                                                        }

                                                        const required = finalVisible.filter(a => a.tags?.required);
                                                        const optional = finalVisible.filter(a => !a.tags?.required);
                                                        return [...required, ...optional];
                                                    })().map(attr => (
                                                        <div key={attr.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                                            <Label className="text-[10px] font-black uppercase text-slate-500">
                                                                {attr.name} {attr.tags?.required && "*"}
                                                            </Label>

                                                            {attr.values && attr.values.length > 0 ? (
                                                                <select
                                                                    className="w-full h-10 text-xs rounded-xl bg-white border border-slate-200 mt-1 font-bold px-3 focus:ring-1 focus:ring-primary outline-none appearance-none"
                                                                    value={manualAttributes[attr.id]?.value_id || manualAttributes[attr.id]?.value_name || ""}
                                                                    onChange={e => {
                                                                        const selectedVal = e.target.value;
                                                                        const found = attr.values.find((v: any) => v.id === selectedVal || v.name === selectedVal);
                                                                        if (found) {
                                                                            setManualAttributes({ ...manualAttributes, [attr.id]: { value_id: found.id, value_name: found.name } });
                                                                        } else {
                                                                            setManualAttributes({ ...manualAttributes, [attr.id]: { value_name: selectedVal } });
                                                                        }
                                                                    }}
                                                                >
                                                                    <option value="">Selecione {attr.name.toLowerCase()}...</option>
                                                                    {attr.values.map((v: any) => (
                                                                        <option key={v.id} value={v.id}>{v.name}</option>
                                                                    ))}
                                                                </select>
                                                            ) : attr.value_type === 'number_unit' ? (
                                                                <div className="flex gap-2 mt-1">
                                                                    <Input
                                                                        type="number"
                                                                        placeholder="Valor"
                                                                        className="h-10 text-xs rounded-xl bg-white font-bold flex-1"
                                                                        value={manualAttributes[attr.id]?.value_number || ""}
                                                                        onChange={e => setManualAttributes({
                                                                            ...manualAttributes,
                                                                            [attr.id]: {
                                                                                ...manualAttributes[attr.id],
                                                                                value_number: Number(e.target.value),
                                                                                value_unit: manualAttributes[attr.id]?.value_unit || attr.default_unit || attr.allowed_units?.[0]?.id
                                                                            }
                                                                        })}
                                                                    />
                                                                    {attr.allowed_units && attr.allowed_units.length > 0 && (
                                                                        <select
                                                                            className="w-24 h-10 text-[10px] rounded-xl bg-white border border-slate-200 font-bold px-2 outline-none"
                                                                            value={manualAttributes[attr.id]?.value_unit || attr.default_unit || (attr.id.includes('WEIGHT') ? 'g' : 'cm')}
                                                                            onChange={e => setManualAttributes({
                                                                                ...manualAttributes,
                                                                                [attr.id]: { ...manualAttributes[attr.id], value_unit: e.target.value }
                                                                            })}
                                                                        >
                                                                            {attr.allowed_units?.map((u: any) => (
                                                                                <option key={u.id} value={u.id}>{u.name}</option>
                                                                            )) || (
                                                                                <>
                                                                                    <option value={attr.id.includes('WEIGHT') ? 'g' : 'cm'}>{attr.id.includes('WEIGHT') ? 'g' : 'cm'}</option>
                                                                                    {attr.id.includes('WEIGHT') && <option value="kg">kg</option>}
                                                                                </>
                                                                            )}
                                                                        </select>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <Input
                                                                    className="h-10 text-xs rounded-xl bg-white mt-1 font-bold"
                                                                    value={manualAttributes[attr.id]?.value_name || ""}
                                                                    onChange={e => setManualAttributes({ ...manualAttributes, [attr.id]: { value_name: e.target.value } })}
                                                                    placeholder={`Informe o(a) ${attr.name.toLowerCase()}`}
                                                                />
                                                            )}
                                                        </div>
                                                    ))}
                                                    {categoryAttributes.filter(a => !a.tags?.read_only && !a.tags?.variation_attribute && (a.tags?.required || !a.tags?.hidden)).length === 0 && (
                                                        <div className="text-center p-8 text-slate-400 italic text-xs">A categoria não exige atributos específicos.</div>
                                                    )}
                                                </div>
                                                <div className="flex gap-2 pt-6">
                                                    <Button variant="ghost" onClick={() => setCreationStep(2)} className="h-12 rounded-xl font-bold">Voltar</Button>
                                                    <Button
                                                        className="flex-1 h-12 rounded-xl font-black"
                                                        disabled={loadingStepData}
                                                        onClick={async () => {
                                                            const needsGrid = categoryAttributes.some(a => a.id === 'SIZE_GRID_ID');
                                                            if (!needsGrid) return setCreationStep(5);
                                                            // Passo 4 = seleção da grade — buscar agora com os attrs já preenchidos
                                                            setLoadingStepData(true);
                                                            try {
                                                                const domainInfo = suggestedCategories.find(c => c.category_id === scratchData.category_id);
                                                                const domain_id = domainInfo?.domain_id || scratchData.category_id;
                                                                // Filtra apenas atributos com tag grid_filter ou grid_template_required
                                                                // Ex: BRAND, GENDER — os que o ML usa para encontrar as guias
                                                                const GRID_FILTER_TAGS = ['grid_filter', 'grid_template_required'];
                                                                const gridFilterAttrs = categoryAttributes
                                                                    .filter(a => {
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
                                                                setSelectedGridId("");
                                                                setCreationStep(4);
                                                            } finally {
                                                                setLoadingStepData(false);
                                                            }
                                                        }}
                                                    >
                                                        {loadingStepData ? <Loader2 className="h-4 w-4 animate-spin" /> : (categoryAttributes.some(a => a.id === 'SIZE_GRID_ID') ? 'GUIA DE TAMANHOS' : 'MÍDIA E DESCRIÇÃO')}
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                        {/* === PASSO 4: Seleção da Grade de Tamanho (apenas se categoria exige) === */}
                                        {creationStep === 4 && (() => {
                                            // Helper: extrai o primeiro valor de um atributo por ID dentro de uma row
                                            const getRowAttr = (row: any, id: string) =>
                                                row.attributes?.find((a: any) => a.id === id)?.values?.[0]?.name || '';

                                            // Pega as colunas únicas de medida da grade selecionada (ex: Largura, Comprimento)
                                            const selectedGrid = sizeGrids.find((g: any) => g.id === selectedGridId);
                                            const rows = selectedGrid?.rows || [];

                                            // Colunas de medida: todos os attribute IDs que não sejam SIZE nem FILTRABLE_SIZE
                                            const MEASURE_IDS = ['GARMENT_CHEST_WIDTH_FROM', 'GARMENT_LENGTH_FROM', 'GARMENT_SHOULDER_WIDTH_FROM',
                                                'GARMENT_CHEST_WIDTH_TO', 'GARMENT_LENGTH_TO'];
                                            const measureCols: { id: string; label: string }[] = [];
                                            if (rows.length > 0) {
                                                const seen = new Set<string>();
                                                rows[0].attributes?.forEach((a: any) => {
                                                    if (MEASURE_IDS.includes(a.id) && !seen.has(a.label)) {
                                                        seen.add(a.label);
                                                        measureCols.push({ id: a.id, label: a.label });
                                                    }
                                                });
                                            }

                                            return (
                                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 4: Guia de Tamanhos</Label>

                                                    {/* Seletor de guia */}
                                                    <div className="flex items-center gap-2">
                                                        <div className="flex-1 relative">
                                                            <select
                                                                className="w-full h-11 text-sm rounded-xl bg-white border border-slate-200 font-semibold px-4 pr-8 focus:ring-2 focus:ring-blue-400 outline-none appearance-none shadow-sm"
                                                                value={selectedGridId}
                                                                onChange={e => {
                                                                    const val = e.target.value;
                                                                    setSelectedGridId(val);
                                                                    const grid = sizeGrids.find((g: any) => g.id === val);
                                                                    const firstRowId = grid?.rows?.[0]?.id;
                                                                    
                                                                    setManualAttributes(prev => {
                                                                        const n = { ...prev };
                                                                        if (val) {
                                                                            n.SIZE_GRID_ID = { value_name: val };
                                                                            if (firstRowId) n.SIZE_GRID_ROW_ID = { value_name: firstRowId };
                                                                            else delete n.SIZE_GRID_ROW_ID;
                                                                        } else {
                                                                            delete n.SIZE_GRID_ID;
                                                                            delete n.SIZE_GRID_ROW_ID;
                                                                        }
                                                                        return n;
                                                                    });
                                                                }}
                                                            >
                                                                <option value="">Selecione a guia de tamanhos...</option>
                                                                {sizeGrids.map((g: any) => {
                                                                    const name = g.names?.MLB || g.names?.MLA || g.id;
                                                                    const type = g.type === 'SPECIFIC' ? 'Personalizada' : g.type === 'BRAND' ? 'Marca' : 'Padrão';
                                                                    return <option key={g.id} value={g.id}>{name} — {type}</option>;
                                                                })}
                                                            </select>
                                                            <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">▾</div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="text-[11px] font-black text-blue-500 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-2 rounded-xl transition-colors whitespace-nowrap h-11"
                                                            onClick={() => { /* TODO: abrir modal criar guia */ }}
                                                        >
                                                            + Criar Guia
                                                        </button>
                                                    </div>

                                                    {/* Tabela de medidas da guia selecionada */}
                                                    {selectedGridId && (
                                                        <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-sm min-w-0">
                                                            {rows.length === 0 ? (
                                                                <div className="p-6 text-center text-slate-400 text-xs">Esta guia não possui linhas.</div>
                                                            ) : (
                                                                <div className="overflow-x-auto overflow-y-auto max-h-[280px] w-full">
                                                                    <table className="w-full text-xs border-collapse table-auto">
                                                                        <thead className="bg-slate-50 sticky top-0 z-10">
                                                                            <tr>
                                                                                <th className="text-left px-3 py-2.5 font-black text-slate-700 border-b border-slate-200 whitespace-nowrap">
                                                                                    Tamanho na etiqueta
                                                                                    <div className="text-[9px] text-blue-500 font-black uppercase tracking-wider mt-0.5">Tamanho principal</div>
                                                                                </th>
                                                                                <th className="text-left px-3 py-2.5 font-semibold text-slate-500 border-b border-slate-200 whitespace-nowrap">Equivalências</th>
                                                                                {measureCols.map(col => (
                                                                                    <th key={col.id} className="text-left px-3 py-2.5 font-semibold text-slate-500 border-b border-slate-200 whitespace-nowrap">{col.label}</th>
                                                                                ))}
                                                                            </tr>
                                                                        </thead>
                                                                        <tbody>
                                                                            {rows.map((row: any, idx: number) => {
                                                                                const size = getRowAttr(row, 'SIZE');
                                                                                const equiv = row.attributes?.filter((a: any) => a.id === 'FILTRABLE_SIZE').flatMap((a: any) => a.values?.map((v: any) => v.name)).join(', ') || '—';
                                                                                const isSelected = manualAttributes['SIZE_GRID_ROW_ID']?.value_name === row.id;
                                                                                return (
                                                                                    <tr
                                                                                        key={row.id}
                                                                                        className={`transition-colors border-b border-slate-100 last:border-0 ${isSelected ? 'bg-blue-50' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}`}
                                                                                    >
                                                                                        <td className="px-3 py-2.5">
                                                                                            <span className={`font-bold ${isSelected ? 'text-blue-700' : 'text-slate-800'}`}>{size || row.id}</span>
                                                                                        </td>
                                                                                        <td className="px-3 py-2.5 text-slate-600">{equiv}</td>
                                                                                        {measureCols.map(col => (
                                                                                            <td key={col.id} className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                                                                                                {getRowAttr(row, col.id) || '—'}
                                                                                            </td>
                                                                                        ))}
                                                                                    </tr>
                                                                                );
                                                                            })}
                                                                        </tbody>
                                                                    </table>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {!selectedGridId && sizeGrids.length === 0 && (
                                                        <div className="text-center py-8 border-2 border-dashed border-slate-200 rounded-2xl">
                                                            <p className="text-[12px] text-slate-400 font-semibold">Nenhuma guia cadastrada ainda.</p>
                                                            <p className="text-[10px] text-slate-300 mt-1">Use o botão "Criar Guia" para começar.</p>
                                                        </div>
                                                    )}

                                                    <div className="flex gap-2 pt-1">
                                                        <Button variant="ghost" onClick={() => setCreationStep(3)} className="h-12 rounded-xl font-bold">Voltar</Button>
                                                        <Button
                                                            className="flex-1 h-12 rounded-xl font-black"
                                                            disabled={!selectedGridId && sizeGrids.length > 0}
                                                            onClick={() => setCreationStep(5)}
                                                        >
                                                            MÍDIA E DESCRIÇÃO
                                                        </Button>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                        {creationStep === 5 && (
                                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                                                <div className="space-y-4">
                                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 5: Imagens e Descrição</Label>
                                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                                        {scratchData.images.map((img, idx) => (
                                                            <div key={idx} className="relative aspect-square rounded-2xl border bg-white overflow-hidden group">
                                                                {img.loading ? (
                                                                    <div className="absolute inset-0 flex items-center justify-center bg-white/80">
                                                                        <Loader2 className="h-5 w-5 animate-spin text-primary" />
                                                                    </div>
                                                                ) : (
                                                                    <>
                                                                        <img src={img.url} alt="Prod" className="h-full w-full object-cover" />
                                                                        <button onClick={() => {
                                                                            const n = [...scratchData.images]; n.splice(idx, 1); setScratchData({ ...scratchData, images: n });
                                                                        }} className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 className="h-3 w-3" /></button>
                                                                    </>
                                                                )}
                                                            </div>
                                                        ))}
                                                        {scratchData.images.length < 10 && (
                                                            <div className="relative aspect-square rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-1 text-slate-400 hover:bg-white hover:border-primary transition-all cursor-pointer group">
                                                                <input type="file" multiple accept="image/*" className="absolute inset-0 opacity-0 cursor-pointer z-10" onChange={async (e) => {
                                                                    const files = e.target.files;
                                                                    if (!files || files.length === 0) return;

                                                                    console.log(`[Dashboard] Iniciando upload de ${files.length} arquivos.`);

                                                                    for (let i = 0; i < files.length; i++) {
                                                                        const file = files[i];
                                                                        if (scratchData.images.length >= 10) break;

                                                                        const tempUrl = URL.createObjectURL(file);
                                                                        console.log(`[Dashboard] Processando arquivo ${i + 1}: ${file.name}`);

                                                                        setScratchData(current => ({
                                                                            ...current,
                                                                            images: [...current.images, { id: "", url: tempUrl, loading: true }]
                                                                        }));

                                                                        try {
                                                                            const fd = new FormData();
                                                                            fd.append('file', file);
                                                                            fd.append('owner_id', selectedOwnerId);

                                                                            console.log(`[Dashboard] Chamando apiPostMultipart para ${file.name}`);
                                                                            const res = await apiPostMultipart('/api/ml/pictures/upload', fd);

                                                                            if (res?.id) {
                                                                                console.log(`[Dashboard] Upload concluído para ${file.name}: ${res.id}`);
                                                                                setScratchData(current => ({
                                                                                    ...current,
                                                                                    images: current.images.map(img =>
                                                                                        img.url === tempUrl ? { id: res.id, url: res.variations?.[0]?.url || tempUrl, loading: false } : img
                                                                                    )
                                                                                }));
                                                                            }
                                                                        } catch (err: any) {
                                                                            console.error(`[Dashboard] Erro no upload do arquivo ${file.name}:`, err.message);
                                                                            toast({ title: "Erro no upload", description: `Falha ao subir ${file.name}`, variant: "destructive" });
                                                                            setScratchData(current => ({
                                                                                ...current,
                                                                                images: current.images.filter(img => img.url !== tempUrl)
                                                                            }));
                                                                        }
                                                                    }
                                                                    e.target.value = "";
                                                                }} />
                                                                <Plus className="h-6 w-6 group-hover:scale-110 transition-transform" />
                                                                <span className="text-[9px] font-black uppercase">Anexar</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <Label className="text-[10px] font-black uppercase text-slate-500">Descrição Textual</Label>
                                                    <textarea
                                                        rows={5}
                                                        value={scratchData.description}
                                                        onChange={(e) => setScratchData({ ...scratchData, description: e.target.value })}
                                                        className="w-full p-4 rounded-2xl border border-slate-200 text-xs font-semibold focus:ring-1 focus:ring-primary outline-none"
                                                        placeholder="Detalhes do produto..."
                                                    />
                                                </div>
                                                <div className="flex flex-col gap-4">
                                                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-2 bg-primary/10 rounded-xl">
                                                                <Copy className="h-5 w-5 text-primary" />
                                                            </div>
                                                            <div>
                                                                <p className="text-xs font-black text-slate-900">Quantas Cópias Adicionais?</p>
                                                                <p className="text-[10px] text-slate-400 font-medium tracking-tight">Crie anúncios idênticos em massa</p>
                                                            </div>
                                                        </div>
                                                        <select
                                                            value={batchQuantity}
                                                            onChange={(e) => {
                                                                const val = Number(e.target.value);
                                                                setBatchQuantity(val);
                                                                if (val > 1) {
                                                                    const newDups = [...duplicationsData];
                                                                    for (let i = 0; i < val - 1; i++) {
                                                                        if (!newDups[i].title) newDups[i].title = scratchData.title;
                                                                        if (!newDups[i].sku) newDups[i].sku = scratchData.sku;
                                                                    }
                                                                    setDuplicationsData(newDups);
                                                                }
                                                            }}
                                                            className="bg-white border text-sm font-bold rounded-xl px-4 h-10 focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                                                        >
                                                            <option value={1}>Apenas 1 (Original)</option>
                                                            <option value={2}>2 Anúncios (Original + 1 Cópia)</option>
                                                            <option value={3}>3 Anúncios (Original + 2 Cópias)</option>
                                                        </select>
                                                    </div>

                                                    {batchQuantity > 1 && (
                                                        <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
                                                            {[...Array(batchQuantity - 1)].map((_, idx) => (
                                                                <div key={idx} className="p-4 bg-orange-50/50 rounded-2xl border border-orange-100 space-y-4">
                                                                    <div className="flex items-center gap-2 mb-1">
                                                                        <Zap className="h-4 w-4 text-orange-500 fill-orange-500" />
                                                                        <p className="text-[10px] font-black text-orange-600 uppercase tracking-widest text-center flex-1">Dados da Cópia {idx + 1}</p>
                                                                    </div>

                                                                    <div className="grid grid-cols-1 gap-3">
                                                                        <div className="space-y-1">
                                                                            <Label className="text-[9px] font-bold text-slate-400 uppercase">Título do Anúncio {idx + 2}</Label>
                                                                            <Input
                                                                                placeholder="Título exclusivo para a cópia"
                                                                                value={duplicationsData[idx].title}
                                                                                onChange={e => {
                                                                                    const newDups = [...duplicationsData];
                                                                                    newDups[idx].title = e.target.value;
                                                                                    setDuplicationsData(newDups);
                                                                                }}
                                                                                className="h-10 text-xs rounded-xl border-orange-200 focus:border-orange-400 focus:ring-orange-100"
                                                                            />
                                                                        </div>
                                                                        <div className="grid grid-cols-2 gap-3">
                                                                            <div className="space-y-1">
                                                                                <Label className="text-[9px] font-bold text-slate-400 uppercase">Calda Longa (Anúncio {idx + 2})</Label>
                                                                                <Input
                                                                                    placeholder="Ex: Novo Modelo 2024"
                                                                                    value={duplicationsData[idx].longTail}
                                                                                    onChange={e => {
                                                                                        const newDups = [...duplicationsData];
                                                                                        newDups[idx].longTail = e.target.value;
                                                                                        setDuplicationsData(newDups);
                                                                                    }}
                                                                                    className="h-10 text-xs rounded-xl border-orange-200 focus:border-orange-400 focus:ring-orange-100"
                                                                                />
                                                                            </div>
                                                                            <div className="space-y-1">
                                                                                <Label className="text-[9px] font-bold text-slate-400 uppercase">SKU (Anúncio {idx + 2})</Label>
                                                                                <Input
                                                                                    placeholder="Ex: SKU-COPIA"
                                                                                    value={duplicationsData[idx].sku}
                                                                                    onChange={e => {
                                                                                        const newDups = [...duplicationsData];
                                                                                        newDups[idx].sku = e.target.value;
                                                                                        setDuplicationsData(newDups);
                                                                                    }}
                                                                                    className="h-10 text-xs rounded-xl border-orange-200 focus:border-orange-400 focus:ring-orange-100"
                                                                                />
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex gap-2">
                                                    <button onClick={() => setCreationStep(categoryAttributes.some(a => a.id === 'SIZE_GRID_ID') ? 4 : 3)} className="text-xs font-bold text-slate-400 px-4">Voltar</button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <DialogFooter className="mt-8 border-t pt-6">
                                    <Button variant="ghost" onClick={() => setCreateAdDialogOpen(false)} className="font-bold text-slate-400">Cancelar</Button>
                                    {creationStep === 5 && (
                                        <Button disabled={isDuplicating || !scratchData.title || !scratchData.price || scratchData.images.length === 0 || (!!manualAttributes['SIZE_GRID_ID'] && !manualAttributes['SIZE_GRID_ROW_ID'])} onClick={async () => {
                                            setIsDuplicating(true);
                                            try {
                                                const payload = {
                                                    owner_id: selectedOwnerId,
                                                    data: {
                                                        title: scratchData.title,
                                                        category_id: suggestedCategories.find(c => c.domain_id === scratchData.category_id)?.category_id || scratchData.category_id,
                                                        price: Number(scratchData.price),
                                                        available_quantity: Number(scratchData.available_quantity),
                                                        condition: scratchData.condition,
                                                        currency_id: "BRL",
                                                        listing_type_id: scratchData.listing_type_id,
                                                        family_name: scratchData.title,
                                                        pictures: scratchData.images.filter(i => !i.loading).map(img => ({ id: img.id })),
                                                        attributes: [
                                                            ...(scratchData.ean ? [{ id: "EAN", value_name: scratchData.ean }] : []),
                                                            ...Object.entries(manualAttributes).map(([id, val]: [string, any]) => {
                                                                // SIZE_GRID: value_id como string
                                                                if (id === 'SIZE' && manualAttributes['SIZE_GRID_ID']) return null;
                                                                if (id === 'SIZE_GRID_ID' || id === 'SIZE_GRID_ROW_ID') {
                                                                    const gridVal = String(val.value_id || val.value_name || '');
                                                                    if (!gridVal) return null;
                                                                    return { id, value_id: gridVal };
                                                                }

                                                                // number_unit (DIMENSÕES/PESO)
                                                                const attr = categoryAttributes.find(a => a.id === id);
                                                                const isNumberUnit = attr?.value_type === 'number_unit' || id.includes('PACKAGE_') || val.value_number !== undefined;
                                                                
                                                                if (isNumberUnit) {
                                                                    const num = Number(val.value_number);
                                                                    if (isNaN(num) || (num === 0 && !id.includes('PACKAGE_'))) return null;
                                                                    
                                                                    // Fallback de unidade se não informada
                                                                    let unit = val.value_unit || attr?.default_unit || attr?.allowed_units?.[0]?.id;
                                                                    if (!unit) {
                                                                        unit = id.includes('WEIGHT') ? 'g' : 'cm';
                                                                    }

                                                                    return { id, value_name: `${num} ${unit}` };
                                                                }

                                                                // Outros atributos
                                                                if (!val.value_id && !val.value_name) return null;
                                                                return { 
                                                                    id, 
                                                                    value_id: val.value_id ? String(val.value_id) : undefined, 
                                                                    value_name: val.value_name 
                                                                };
                                                            }).filter(Boolean)
                                                        ],
                                                        description_text: scratchData.description,
                                                        seller_custom_field: scratchData.sku
                                                    },
                                                    scaling: batchQuantity > 1 ? {
                                                        quantity: batchQuantity - 1,
                                                        items: duplicationsData.slice(0, batchQuantity - 1).map(d => ({
                                                            title: d.title || scratchData.title,
                                                            long_tail: d.longTail,
                                                            custom_sku: d.sku || scratchData.sku
                                                        }))
                                                    } : null
                                                };
                                                const resp = await apiPost('/api/ml/listings/create-zero', payload);
                                                if (resp.success) {
                                                    toast({ title: "Publicado!", description: batchQuantity > 1 ? `Criado e escalado para ${batchQuantity} anúncios.` : "Anúncio publicado no Mercado Livre." });
                                                    setScratchData({
                                                        title: "",
                                                        category_id: "",
                                                        price: "",
                                                        available_quantity: "1",
                                                        condition: "new",
                                                        listing_type_id: "gold_special",
                                                        sku: "",
                                                        ean: "",
                                                        description: "",
                                                        images: [] as { id: string, url: string, loading?: boolean }[]
                                                    });
                                                    setManualAttributes({});
                                                    setCategoryAttributes([]);
                                                    setSuggestedCategories([]);
                                                    setBatchQuantity(1);
                                                    setDuplicationsData([
                                                        { title: "", longTail: "", sku: "" },
                                                        { title: "", longTail: "", sku: "" }
                                                    ]);
                                                    setCreateAdDialogOpen(false);
                                                    setCreationStep(1);
                                                    await refetchListings();
                                                }
                                            } catch (e: any) {
                                                toast({ title: "Erro", description: e.message, variant: "destructive" });
                                            } finally {
                                                setIsDuplicating(false);
                                            }
                                        }} className="flex-1 bg-slate-900 text-white font-black rounded-2xl h-14 shadow-lg active:scale-95 transition-all">
                                            {isDuplicating ? <Loader2 className="h-6 w-6 animate-spin" /> : "FINALIZAR E PUBLICAR AGORA"}
                                        </Button>
                                    )}
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    </>
                )}
            </main>
        </div>
    );
};

export default Index;
