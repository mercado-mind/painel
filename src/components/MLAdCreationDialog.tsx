import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { CheckCircle, RefreshCw, Loader2, Plus, Zap, Search, CheckCircle2, Trash2, Copy, Trash, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiGet, apiPost, apiPostMultipart } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

const FILTRABLE_SIZE_OPTIONS = [
    { id: '2920261', name: 'P' }, { id: '2920262', name: 'M' }, { id: '13853814', name: 'G' },
    { id: '2920264', name: 'GG' }, { id: '2920265', name: 'XG' },
    { id: '12917804', name: 'G1' }, { id: '12917798', name: 'G2' }, { id: '12917801', name: 'G3' }, { id: '12917807', name: 'G4' },
    { id: '2920257', name: '36' }, { id: '2920258', name: '38' }, { id: '2920259', name: '40' },
    { id: '2920260', name: '42' }, { id: '2920266', name: '44' }, { id: '2920267', name: '46' }, { id: '2920268', name: '48' }
];

interface MLAdCreationDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    selectedOwnerId: string;
    onSuccess?: () => void;
    itemToDuplicateId?: string | null;
}

export function MLAdCreationDialog({ open, onOpenChange, selectedOwnerId, onSuccess, itemToDuplicateId }: MLAdCreationDialogProps) {
    const { toast } = useToast();

    const normalizeTechnicalSheet = (sheetResp: any) => {
        if (!sheetResp || Object.keys(sheetResp).length === 0) return null;

        // Se já estiver no formato legado (array de attributes no root)
        if (Array.isArray(sheetResp.attributes) && sheetResp.rows) return sheetResp;
        // Se estiver no formato novo do ML (input.groups)
        if (sheetResp.input?.groups) {
            const gridComponent = sheetResp.input.groups
                .flatMap((g: any) => g.components || [])
                .find((c: any) => c.component === 'GRID');

            if (gridComponent && gridComponent.components) {
                const globalHierarchies = ['PARENT_PK', 'FAMILY'];
                const gridHierarchies = ['CHILD_PK', 'CHILD_DEPENDENT', 'ITEM'];

                // Mapeia os componentes do GRID para serem usados como colunas
                const gridComponents = gridComponent.components.filter((c: any) =>
                    c.attributes?.some((a: any) => gridHierarchies.includes(a.hierarchy))
                );

                const allAttrs = gridComponent.components.flatMap((c: any) => c.attributes || []);
                const measureTags = allAttrs.flatMap((a: any) => a.tags || []).filter((t: string) => t.endsWith('_MEASURE'));
                const uniqueMeasureTags = [...new Set(measureTags)] as string[];

                // Detecção de Calçado para especializar BODY_MEASURE
                const isFootwear = gridComponents.some((c: any) =>
                    c.label?.toLowerCase().includes('pé') ||
                    c.label?.toLowerCase().includes('foot') ||
                    c.attributes?.some((a: any) =>
                        a.name?.toLowerCase().includes('pé') ||
                        a.name?.toLowerCase().includes('foot') ||
                        ['FOOT_LENGTH', 'BR_SIZE', 'US_SIZE', 'EU_SIZE', 'UK_SIZE'].includes(a.id)
                    )
                );

                let measureTypesToMap = uniqueMeasureTags;
                if (measureTypesToMap.length === 0) {
                    // Fallback se o ML não enviar as tags de tipo de medida
                    measureTypesToMap = isFootwear ? ['BODY_MEASURE'] : ['CLOTHING_MEASURE', 'BODY_MEASURE'];
                }

                const availableMeasureTypes = measureTypesToMap.map(tag => {
                    if (tag === 'BODY_MEASURE' && isFootwear) {
                        return { tag, label: 'Medidas do Pé' };
                    }
                    const translations: Record<string, string> = {
                        'BODY_MEASURE': 'Medidas Corporais',
                        'CLOTHING_MEASURE': 'Medidas da Peça',
                        'MIXED_MEASURE': 'Ambas as Medidas'
                    };
                    return { tag, label: translations[tag] || tag };
                });

                return {
                    id: sheetResp.id || 'new',
                    name: sheetResp.name || '',
                    attributes: allAttrs.filter((a: any) => globalHierarchies.includes(a.hierarchy)),
                    main_attribute: {
                        attributes: allAttrs.filter((a: any) => a.tags?.includes('main_attribute_candidate'))
                    },
                    // Agora enviamos os componentes para a tabela para manter o agrupamento De/Até
                    gridComponents: gridComponents,
                    availableMeasureTypes,
                    isFootwear
                };
            }
        }

        return sheetResp;
    };

    // States for Create Ad flow
    const [creationStep, setCreationStep] = useState(1);
    const [batchQuantity, setBatchQuantity] = useState(1);
    const [duplicationsData, setDuplicationsData] = useState(Array(10).fill(null).map(() => ({ title: "", longTail: "", sku: "" })));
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
    const [sizeGrids, setSizeGrids] = useState<any[]>([]);
    const [selectedGridId, setSelectedGridId] = useState<string>("");

    const [createChartDialogOpen, setCreateChartDialogOpen] = useState(false);
    const [chartTechnicalSheet, setChartTechnicalSheet] = useState<any>(null);
    const [loadingTechnicalSheet, setLoadingTechnicalSheet] = useState(false);
    const [newChartData, setNewChartData] = useState({
        name: "",
        measure_type: "BODY_MEASURE",
        selectedMainAttrId: "",
        attributes: {} as Record<string, any>,
        rows: [] as any[]
    });

    const [successDialogOpen, setSuccessDialogOpen] = useState(false);
    const [successData, setSuccessData] = useState<{ items: Array<{ mlb?: string; permalink?: string; title: string; success: boolean; error?: string }> } | null>(null);

    // Variations state
    const checkTag = (a: any, tag: string) => a?.tags?.[tag] || (Array.isArray(a?.tags) && a.tags.includes(tag));
    const hasVariations = categoryAttributes.some((a: any) => checkTag(a, 'allow_variations'));
    const [variationsCards, setVariationsCards] = useState<Array<{
        id: string;
        attributes: Record<string, string>;
        images: Array<{ id: string, url: string, loading?: boolean }>;
        sizes: Array<{
            id: string;
            sizeValue: string;
            sizeValueId: string;
            rowId: string;
            quantity: string;
            sku: string;
            ean: string;
        }>;
    }>>([]);

    // Reset when opening
    useEffect(() => {
        if (open) {
            if (itemToDuplicateId) {
                handleLoadItemToDuplicate(itemToDuplicateId);
            } else {
                resetForm();
            }
        }
    }, [open, itemToDuplicateId]);

    const resetForm = () => {
        setCreationStep(1);
        setScratchData({
            title: "", category_id: "", price: "", available_quantity: "1", condition: "new",
            listing_type_id: "gold_special", sku: "", ean: "", description: "", images: []
        });
        setManualAttributes({});
        setCategoryAttributes([]);
        setSuggestedCategories([]);
        setBatchQuantity(1);
        setVariationsCards([]);
        setSizeGrids([]);
        setSelectedGridId("");
    };

    const handleLoadItemToDuplicate = async (id: string) => {
        setLoadingStepData(true);
        try {
            // Logic to load item data and populate scratchData
            // For now just setting title as placeholder if we had the API
            const item = await apiGet(`/api/ml/listings/${id}`, { owner_id: selectedOwnerId });
            if (item) {
                setScratchData({
                    title: `Cópia de ${item.title}`,
                    category_id: item.category_id,
                    price: String(item.price),
                    available_quantity: String(item.available_quantity || 1),
                    condition: item.condition,
                    listing_type_id: item.listing_type_id,
                    sku: "",
                    ean: "",
                    description: "", // Descriptions are usually separate
                    images: item.pictures?.map((p: any) => ({ id: p.id, url: p.url })) || []
                });

                // Fetch attributes for category
                const attrs = await apiPost('/api/ml/category-attributes', { category_id: item.category_id, owner_id: selectedOwnerId });
                setCategoryAttributes(attrs || []);
            }
        } catch (err) {
            toast({ title: "Erro", description: "Não foi possível carregar o anúncio para duplicar.", variant: "destructive" });
        } finally {
            setLoadingStepData(false);
        }
    };

    const refreshTechnicalSheet = async (currentAttrs: Record<string, string>) => {
        const domain_id = suggestedCategories.find(c => c.category_id === scratchData.category_id)?.domain_id || scratchData.category_id;

        // Converte os atributos globais para o formato da API
        const attributesPayload = Object.entries(currentAttrs).map(([id, val]) => {
            // Se o valor parece um ID (numérico longo), manda como value_id
            const isId = /^\d+$/.test(val);
            return isId ? { id, value_id: val } : { id, value_name: val };
        });

        try {
            let sheet = await apiPost('/api/ml/charts/technical-sheet', {
                owner_id: selectedOwnerId,
                domain_id: domain_id,
                attributes: attributesPayload
            });

            sheet = normalizeTechnicalSheet(sheet);
            if (sheet) {
                setChartTechnicalSheet(sheet);
            }
        } catch (e) {
            console.warn("[MLListingService] Erro ao atualizar ficha técnica:", e);
        }
    };

    const handleOpenCreateChart = async () => {
        const domain_id = suggestedCategories.find(c => c.category_id === scratchData.category_id)?.domain_id || scratchData.category_id;
        setLoadingTechnicalSheet(true);
        setCreateChartDialogOpen(true);
        try {
            let sheet: any = null;
            try {
                const recognizedAttrs = Object.entries(manualAttributes)
                    .filter(([_, val]) => val?.value_id || val?.value_name)
                    .map(([id, val]) => ({ id, value_id: val.value_id, value_name: val.value_name }));

                sheet = await apiPost('/api/ml/charts/technical-sheet', {
                    owner_id: selectedOwnerId,
                    domain_id: domain_id,
                    attributes: recognizedAttrs
                });

                sheet = normalizeTechnicalSheet(sheet);
            } catch (e) {
                console.error("[MLListingService] Falha ao buscar ficha técnica da guia:", e);
                toast({
                    title: "Falha no Processamento",
                    description: "Não foi possível carregar a estrutura da guia de medidas para este domínio. Tente novamente em instantes.",
                    variant: "destructive"
                });
                setCreateChartDialogOpen(false);
                setLoadingTechnicalSheet(false);
                return;
            }

            // Validar se temos uma ficha técnica mínima
            if (!sheet || !sheet.attributes || sheet.attributes.length === 0) {
                toast({
                    title: "Estrutura não encontrada",
                    description: "O Mercado Livre não retornou uma estrutura de guia válida para este produto.",
                    variant: "destructive"
                });
                setCreateChartDialogOpen(false);
                setLoadingTechnicalSheet(false);
                return;
            }

            setChartTechnicalSheet(sheet);

            const genderAttr = sheet.attributes?.find((a: any) => a.id === 'GENDER');
            const initialAttrs: Record<string, any> = {};

            // Tenta pré-selecionar o gênero se já estiver preenchido nos atributos do produto
            if (genderAttr) {
                const manualGender = manualAttributes['GENDER'];
                if (manualGender) initialAttrs['GENDER'] = manualGender.value_id || manualGender.value_name;
                else initialAttrs['GENDER'] = genderAttr.values?.[0]?.id || genderAttr.values?.[0]?.name;
            }

            // Tenta pré-selecionar a marca
            const brandAttr = sheet.attributes?.find((a: any) => a.id === 'BRAND');
            if (brandAttr) {
                const manualBrand = manualAttributes['BRAND'];
                if (manualBrand) initialAttrs['BRAND'] = manualBrand.value_id || manualBrand.value_name;
                else initialAttrs['BRAND'] = brandAttr.values?.[0]?.id || brandAttr.values?.[0]?.name;
            }

            // Se mudou algum atributo inicial, tenta dar um refresh para liberar as colunas se necessário
            if (Object.keys(initialAttrs).length > 0) {
                refreshTechnicalSheet(initialAttrs);
            }

            const mainAttrId = sheet.main_attribute?.attributes?.[0]?.id || 'SIZE';
            const defaultMeasureType = sheet.availableMeasureTypes?.[0]?.tag || "CLOTHING_MEASURE";

            setNewChartData({
                name: `Guia de Medidas - ${scratchData.title}`,
                measure_type: defaultMeasureType,
                selectedMainAttrId: mainAttrId,
                attributes: initialAttrs,
                rows: [{ id: Date.now().toString(), [mainAttrId]: "" }]
            });
        } catch (err) {
            console.error("Erro ao preparar formulário de guia:", err);
            toast({ title: "Atenção", description: "Iniciando com template padrão de medidas.", variant: "default" });
        } finally {
            setLoadingTechnicalSheet(false);
        }
    };

    const handleSaveChart = async () => {
        if (!newChartData.name) {
            toast({ title: "Erro", description: "O nome da guia é obrigatório.", variant: "destructive" });
            return;
        }

        let domain_id = suggestedCategories.find(c => c.category_id === scratchData.category_id)?.domain_id || scratchData.category_id;
        domain_id = domain_id.replace('MLB-', '');
        const mainAttrId = newChartData.selectedMainAttrId || chartTechnicalSheet?.main_attribute?.attributes?.[0]?.id || 'SIZE';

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
                        .map(([id, val]) => {
                            let finalVal = String(val);
                            // Adiciona " cm" se for uma medida e o usuário não tiver colocado
                            if (id !== 'SIZE' && id !== 'FILTRABLE_SIZE' && !finalVal.includes('cm')) {
                                finalVal = `${finalVal} cm`;
                            }

                            // Se for FILTRABLE_SIZE, tenta achar o ID
                            let valId = undefined;
                            if (id === 'FILTRABLE_SIZE') {
                                valId = FILTRABLE_SIZE_OPTIONS.find(opt => opt.name === finalVal)?.id;
                            }

                            return {
                                id,
                                values: [{ id: valId, name: finalVal }]
                            };
                        })
                }))
            };

            const res = await apiPost('/api/ml/charts', payload);
            if (res.id) {
                toast({ title: "Sucesso!", description: "Guia de tamanhos criada com sucesso. Sincronizando..." });
                setCreateChartDialogOpen(false);
                setLoadingStepData(true);

                // Aguarda 2 segundos para o Mercado Livre processar a nova guia
                await new Promise(resolve => setTimeout(resolve, 2000));

                // Refresh grids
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
        } finally {
            setLoadingStepData(false);
        }
    };

    const handleSetBatchQuantity = (q: number) => {
        setBatchQuantity(q);
        if (q > 1) {
            const newDups = [...duplicationsData];
            for (let i = 0; i < q - 1; i++) {
                if (!newDups[i].title) newDups[i].title = scratchData.title;
                if (!newDups[i].sku) {
                    newDups[i].sku = scratchData.sku || (variationsCards[0]?.sizes[0]?.sku || "");
                }
            }
            setDuplicationsData(newDups);
        }
    };

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl">
                    <DialogHeader className="border-b pb-4 mb-4">
                        <DialogTitle className="flex items-center gap-2 text-xl font-black text-slate-900">
                            Criar anúncio
                        </DialogTitle>
                        <DialogDescription className="font-medium text-slate-500">
                            Siga o padrão profissional para subir seus anúncios.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-6 pt-2">
                        <div className="space-y-6">

                            {/* STEP 1 */}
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
                                    <Button
                                        className="w-full h-14 rounded-2xl font-black bg-slate-900 text-white"
                                        disabled={!scratchData.category_id || loadingStepData}
                                        onClick={async () => {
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
                                        }}
                                    >
                                        {loadingStepData ? <Loader2 className="h-4 w-4 animate-spin" /> : "PRÓXIMA ETAPA"}
                                    </Button>
                                </div>
                            )}

                            {/* STEP 2 */}
                            {creationStep === 2 && (
                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 2: Dados de Venda</Label>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <Label className="text-[10px] font-black text-slate-400">Preço (R$)</Label>
                                            <Input type="number" placeholder="0,00" value={scratchData.price} onChange={e => setScratchData({ ...scratchData, price: e.target.value })} className="h-12 rounded-xl font-bold" />
                                        </div>
                                        {!hasVariations && (
                                            <div className="space-y-1">
                                                <Label className="text-[10px] font-black text-slate-400">Estoque</Label>
                                                <Input type="number" value={scratchData.available_quantity} onChange={e => setScratchData({ ...scratchData, available_quantity: e.target.value })} className="h-12 rounded-xl font-bold" />
                                            </div>
                                        )}
                                    </div>
                                    {!hasVariations && (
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
                                    )}
                                    {hasVariations && (
                                        <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl text-blue-600 text-xs font-medium">
                                            Esta categoria permite/exige variações. Estoque, fotos e código de barras serão definidos nos próximos passos por variação específica!
                                        </div>
                                    )}
                                    <div className="flex gap-2 pt-6">
                                        <Button variant="ghost" onClick={() => setCreationStep(1)} className="h-12 rounded-xl font-bold">Voltar</Button>
                                        <Button className="flex-1 h-12 rounded-xl font-black" onClick={() => setCreationStep(3)}>PRÓXIMA ETAPA</Button>
                                    </div>
                                </div>
                            )}

                            {/* STEP 3 */}
                            {creationStep === 3 && (
                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 3: Detalhes Técnicos</Label>
                                    <div className="max-h-[350px] overflow-y-auto space-y-3 pr-2">
                                        {(() => {
                                            const EXCLUDED_IDS = [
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

                                            const visible = categoryAttributes.filter(a =>
                                                !EXCLUDED_IDS.includes(a.id) &&
                                                !checkTag(a, 'read_only') &&
                                                !checkTag(a, 'allow_variations') &&
                                                !checkTag(a, 'variation_attribute')
                                            );

                                            for (const d of DIMENSION_ATTRS) {
                                                if (!visible.some(a => a.id === d.id)) {
                                                    visible.push(d as any);
                                                }
                                            }

                                            const required = visible.filter(a => checkTag(a, 'required'));
                                            const optional = visible.filter(a => !checkTag(a, 'required'));
                                            return [...required, ...optional];
                                        })().map(attr => (
                                            <div key={attr.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                                <Label className="text-[10px] font-black uppercase text-slate-500">
                                                    {attr.name} {(attr.tags?.required || (Array.isArray(attr.tags) && attr.tags.includes('required'))) && "*"}
                                                </Label>
                                                {attr.values && attr.values.length > 0 ? (
                                                    <div className="relative mt-1 group">
                                                        <Input
                                                            className="w-full h-10 text-xs rounded-xl bg-white border border-slate-200 font-bold px-3 pr-10 focus:ring-2 focus:ring-primary/20 transition-all outline-none"
                                                            value={manualAttributes[attr.id]?.value_name || ""}
                                                            onChange={e => {
                                                                const val = e.target.value;
                                                                const found = attr.values.find((v: any) => v.name.toLowerCase() === val.toLowerCase());
                                                                if (found) {
                                                                    setManualAttributes({ ...manualAttributes, [attr.id]: { value_id: found.id, value_name: found.name } });
                                                                } else {
                                                                    setManualAttributes({ ...manualAttributes, [attr.id]: { value_name: val } });
                                                                }
                                                            }}
                                                            placeholder={`Digite ou selecione o(a) ${attr.name.toLowerCase()}...`}
                                                        />
                                                        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 group-focus-within:text-primary transition-colors">
                                                            <Search className="h-3.5 w-3.5" />
                                                        </div>
                                                        <div className="hidden group-focus-within:block absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-48 overflow-y-auto custom-scrollbar">
                                                            {attr.values.filter((v: any) => v.name.toLowerCase().includes((manualAttributes[attr.id]?.value_name || "").toLowerCase())).map((v: any) => (
                                                                <div
                                                                    key={v.id}
                                                                    onMouseDown={() => setManualAttributes({ ...manualAttributes, [attr.id]: { value_id: v.id, value_name: v.name } })}
                                                                    className="px-4 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 hover:text-primary cursor-pointer transition-colors"
                                                                >
                                                                    {v.name}
                                                                </div>
                                                            ))}
                                                            {attr.values.filter((v: any) => v.name.toLowerCase().includes((manualAttributes[attr.id]?.value_name || "").toLowerCase())).length === 0 && (
                                                                <div className="px-4 py-2 text-[10px] font-bold text-slate-400 italic">Usar valor manual digitado</div>
                                                            )}
                                                        </div>
                                                    </div>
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
                                    </div>
                                    <div className="flex gap-2 pt-6">
                                        <Button variant="ghost" onClick={() => setCreationStep(2)} className="h-12 rounded-xl font-bold">Voltar</Button>
                                        {(() => {
                                            const EXCLUDED_IDS = [
                                                'SIZE_GRID_ID', 'SIZE_GRID_ROW_ID',
                                                'SELLER_SKU',
                                                'FAMILY_ID', 'PARENT_SKU', 'PRODUCT_IDENTIFIER',
                                                'HAZMAT_TRANSPORTABILITY', 'IS_DANGEROUS_GOOD',
                                                'IS_TOM_BRAND', 'IS_EMERGING_BRAND', 'IS_HIGHLIGHT_BRAND',
                                            ];

                                            const visible = categoryAttributes.filter(a =>
                                                !EXCLUDED_IDS.includes(a.id) &&
                                                !checkTag(a, 'read_only') &&
                                                !checkTag(a, 'allow_variations') &&
                                                !checkTag(a, 'variation_attribute')
                                            );

                                            const DIMENSION_ATTRS = [
                                                { id: 'SELLER_PACKAGE_WEIGHT', name: 'Peso do pacote', tags: { required: true }, value_type: 'number_unit' },
                                                { id: 'SELLER_PACKAGE_HEIGHT', name: 'Altura do pacote', tags: { required: true }, value_type: 'number_unit' },
                                                { id: 'SELLER_PACKAGE_WIDTH', name: 'Largura do pacote', tags: { required: true }, value_type: 'number_unit' },
                                                { id: 'SELLER_PACKAGE_LENGTH', name: 'Comprimento do pacote', tags: { required: true }, value_type: 'number_unit' },
                                            ];

                                            const allToValidate = [...visible];
                                            for (const d of DIMENSION_ATTRS) {
                                                if (!allToValidate.some(a => a.id === d.id)) {
                                                    allToValidate.push(d as any);
                                                }
                                            }

                                            const missingRequired = allToValidate.filter(a => {
                                                if (!checkTag(a, 'required')) return false;
                                                const val = manualAttributes[a.id];
                                                if (a.value_type === 'number_unit') return !val?.value_number;
                                                return !val?.value_id && !val?.value_name;
                                            });

                                            const isMissing = missingRequired.length > 0;

                                            return (
                                                <Button
                                                    className={cn(
                                                        "flex-1 h-12 rounded-xl font-black transition-all",
                                                        isMissing
                                                            ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-default"
                                                            : "bg-primary text-white shadow-lg active:scale-95"
                                                    )}
                                                    disabled={loadingStepData}
                                                    onClick={async () => {
                                                        if (isMissing) {
                                                            toast({
                                                                title: "Atributos Obrigatórios",
                                                                description: `Para prosseguir, preencha: ${missingRequired.map(m => m.name).join(", ")}`,
                                                                variant: "destructive"
                                                            });
                                                            return;
                                                        }

                                                        setLoadingStepData(true);
                                                        try {
                                                            const domain_id = suggestedCategories.find(c => c.category_id === scratchData.category_id)?.domain_id || scratchData.category_id;

                                                            // 1. Tenta buscar a ficha técnica primeiro para saber se o domínio suporta guias e qual a estrutura
                                                            let sheet = null;
                                                            try {
                                                                const recognizedAttrs = Object.entries(manualAttributes)
                                                                    .filter(([_, val]) => val?.value_id || val?.value_name)
                                                                    .map(([id, val]) => ({ id, value_id: val.value_id, value_name: val.value_name }));

                                                                const sheetResp = await apiPost('/api/ml/charts/technical-sheet', {
                                                                    owner_id: selectedOwnerId,
                                                                    domain_id,
                                                                    attributes: recognizedAttrs
                                                                });
                                                                sheet = normalizeTechnicalSheet(sheetResp);
                                                                if (sheet) setChartTechnicalSheet(sheet);
                                                            } catch (e) {
                                                                console.warn("[MLListing] Domínio não suporta ficha técnica de guias ou erro na chamada:", e);
                                                            }

                                                            // 2. Decide se deve ir para o passo de guias
                                                            if (hasVariations && variationsCards.length === 0) {
                                                                setVariationsCards([{
                                                                    id: Date.now().toString(),
                                                                    attributes: {},
                                                                    images: [],
                                                                    sizes: [{ id: Date.now().toString(), sizeValue: '', sizeValueId: '', rowId: '', quantity: '1', sku: '', ean: '' }]
                                                                }]);
                                                            }

                                                            const hasGridAttr = categoryAttributes.some(a => a.id === 'SIZE_GRID_ID');
                                                            if (!hasGridAttr && !sheet) {
                                                                return setCreationStep(5);
                                                            }

                                                            // 3. Busca grids existentes
                                                            const GRID_FILTER_TAGS = ['grid_filter', 'grid_template_required', 'size_grid_filter'];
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
                                                    {loadingStepData ? <Loader2 className="h-4 w-4 animate-spin" /> : 'PRÓXIMA ETAPA'}
                                                </Button>
                                            );
                                        })()}
                                    </div>
                                </div>
                            )}

                            {/* STEP 4 */}
                            {creationStep === 4 && (() => {
                                const getRowAttr = (row: any, id: string) =>
                                    row.attributes?.find((a: any) => a.id === id)?.values?.[0]?.name || '';

                                const selectedGrid = sizeGrids.find((g: any) => g.id === selectedGridId);
                                const rows = selectedGrid?.rows || [];

                                const EXCLUDED_IDS = ['SIZE', 'FILTRABLE_SIZE'];
                                const measureCols: { id: string; label: string }[] = [];
                                if (rows.length > 0) {
                                    const seen = new Set<string>();
                                    // Coleta todos os atributos que não são tamanho ou equivalência para mostrar como colunas
                                    rows[0].attributes?.forEach((a: any) => {
                                        if (!EXCLUDED_IDS.includes(a.id) && !seen.has(a.id)) {
                                            seen.add(a.id);
                                            measureCols.push({ id: a.id, label: a.label || a.name });
                                        }
                                    });
                                }

                                return (
                                    <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                        <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 4: Guia de Tamanhos</Label>

                                        <div className="relative">
                                            {loadingStepData && (
                                                <div className="absolute inset-0 z-50 bg-white/60 backdrop-blur-[2px] flex flex-col items-center justify-center rounded-2xl gap-2 animate-in fade-in duration-300">
                                                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                                    <p className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Sincronizando com ML...</p>
                                                </div>
                                            )}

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
                                                                    n.SIZE_GRID_ID = { value_id: val, value_name: val };
                                                                    if (firstRowId) n.SIZE_GRID_ROW_ID = { value_id: firstRowId, value_name: firstRowId };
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
                                                            return <option key={g.id} value={g.id}>{name} – {type}</option>;
                                                        })}
                                                    </select>
                                                    <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">▾</div>
                                                </div>
                                                <button
                                                    type="button"
                                                    className="text-[11px] font-black text-blue-500 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-2 rounded-xl transition-colors whitespace-nowrap h-11"
                                                    onClick={handleOpenCreateChart}
                                                >
                                                    + Criar Guia
                                                </button>
                                            </div>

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

                                            {!selectedGridId && sizeGrids.length === 0 && !loadingStepData && (
                                                <div className="text-center py-8 border-2 border-dashed border-slate-200 rounded-2xl">
                                                    <p className="text-[12px] text-slate-400 font-semibold">Nenhuma guia cadastrada ainda.</p>
                                                    <p className="text-[10px] text-slate-300 mt-1">Use o botão "Criar Guia" para começar.</p>
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex gap-2 pt-1">
                                            <Button variant="ghost" onClick={() => setCreationStep(3)} className="h-12 rounded-xl font-bold">Voltar</Button>
                                            <Button
                                                className="flex-1 h-12 rounded-xl font-black"
                                                disabled={!selectedGridId && sizeGrids.length > 0}
                                                onClick={() => setCreationStep(5)}
                                            >
                                                PRÓXIMA ETAPA
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* STEP 5 */}
                            {creationStep === 5 && (
                                <div className="space-y-6 animate-in fade-in slide-in-from-right-4">

                                    {hasVariations ? (
                                        <div className="space-y-8">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 5: Variações (Cores e Tamanhos)</Label>
                                                    <p className="text-[10px] text-slate-500 font-medium">Crie grupos para cada cor ou estampa. Dentro deles, adicione os tamanhos disponíveis.</p>
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        const newId = Date.now().toString();
                                                        const defaultSize = selectedGridId ? [] : [{ id: newId, sizeValue: '', sizeValueId: '', rowId: '', quantity: '1', sku: '', ean: '' }];
                                                        setVariationsCards([...variationsCards, { id: newId, attributes: {}, images: [], sizes: defaultSize }]);
                                                    }}
                                                    className="rounded-xl border-primary text-primary hover:bg-primary/5 font-black uppercase tracking-wider shadow-sm transition-all"
                                                >
                                                    + Novo Bloco (Ex: Cor)
                                                </Button>
                                            </div>

                                            {variationsCards.map((card, cIndex) => (
                                                <div key={card.id} className="p-6 border border-slate-200 bg-white rounded-3xl shadow-sm relative space-y-6 overflow-hidden">
                                                    <div className="absolute top-0 left-0 w-2 h-full bg-primary" />
                                                    <div className="flex items-center justify-between">
                                                        <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">Variação {cIndex + 1}</h3>
                                                        {variationsCards.length > 0 && (
                                                            <button
                                                                onClick={() => {
                                                                    const n = [...variationsCards];
                                                                    n.splice(cIndex, 1);
                                                                    setVariationsCards(n);
                                                                }}
                                                                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                                            >
                                                                <Trash2 className="h-5 w-5" />
                                                            </button>
                                                        )}
                                                    </div>

                                                    {/* Eixos da Variação */}
                                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                                        {categoryAttributes.filter(a => a.tags?.allow_variations && a.id !== 'SIZE').map(attr => (
                                                            <div key={attr.id} className="space-y-1">
                                                                <Label className="text-[10px] font-black uppercase text-slate-500">{attr.name} *</Label>
                                                                {attr.values && attr.values.length > 0 ? (
                                                                    <select
                                                                        className="w-full h-11 text-xs rounded-xl bg-slate-50 border border-slate-200 px-3 font-semibold focus:ring-1 focus:ring-primary outline-none"
                                                                        value={card.attributes[attr.id] || ""}
                                                                        onChange={e => {
                                                                            const n = [...variationsCards];
                                                                            n[cIndex].attributes[attr.id] = e.target.value;
                                                                            setVariationsCards(n);
                                                                        }}
                                                                    >
                                                                        <option value="">Selecione a {attr.name.toLowerCase()}...</option>
                                                                        {attr.values.map((v: any) => <option key={v.id} value={v.name}>{v.name}</option>)}
                                                                    </select>
                                                                ) : (
                                                                    <Input
                                                                        className="h-11 text-xs rounded-xl bg-slate-50 border-slate-200 font-semibold"
                                                                        placeholder={`Ex: ${attr.name}`}
                                                                        value={card.attributes[attr.id] || ""}
                                                                        onChange={e => {
                                                                            const n = [...variationsCards];
                                                                            n[cIndex].attributes[attr.id] = e.target.value;
                                                                            setVariationsCards(n);
                                                                        }}
                                                                    />
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>

                                                    {/* Fotos da Variação */}
                                                    <div className="space-y-2 pt-4 border-t border-slate-100">
                                                        <Label className="text-[10px] font-black uppercase text-slate-500">Fotos desta Variação *</Label>
                                                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                                            {card.images.map((img, idx) => (
                                                                <div key={idx} className="relative aspect-square rounded-lg border bg-white overflow-hidden group">
                                                                    {img.loading ? (
                                                                        <Loader2 className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-5 animate-spin text-primary" />
                                                                    ) : (
                                                                        <>
                                                                            <img src={img.url} className="h-full w-full object-cover" />
                                                                            <button
                                                                                onClick={() => {
                                                                                    const n = [...variationsCards];
                                                                                    n[cIndex].images.splice(idx, 1);
                                                                                    setVariationsCards(n);
                                                                                }}
                                                                                className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded bg-opacity-80 opacity-0 group-hover:opacity-100"
                                                                            >
                                                                                <Trash2 className="h-3 w-3" />
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                </div>
                                                            ))}
                                                            {card.images.length < 10 && (
                                                                <div className="relative aspect-square rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-100 p-2">
                                                                    <input
                                                                        type="file"
                                                                        multiple
                                                                        accept="image/*"
                                                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                                                        onChange={async (e) => {
                                                                            const files = e.target.files;
                                                                            if (!files) return;
                                                                            for (let i = 0; i < files.length; i++) {
                                                                                const file = files[i];
                                                                                const tempUrl = URL.createObjectURL(file);
                                                                                setVariationsCards(curr => {
                                                                                    const n = [...curr];
                                                                                    n[cIndex].images.push({ id: "", url: tempUrl, loading: true });
                                                                                    return n;
                                                                                });
                                                                                try {
                                                                                    const fd = new FormData();
                                                                                    fd.append('file', file);
                                                                                    fd.append('owner_id', selectedOwnerId);
                                                                                    const res = await apiPostMultipart('/api/ml/pictures/upload', fd);
                                                                                    if (res?.id) {
                                                                                        setVariationsCards(curr => {
                                                                                            const n = [...curr];
                                                                                            const imgRef = n[cIndex].images.find(img => img.url === tempUrl);
                                                                                            if (imgRef) { imgRef.id = res.id; imgRef.loading = false; }
                                                                                            return n;
                                                                                        });
                                                                                    }
                                                                                } catch (err) { }
                                                                            }
                                                                            e.target.value = "";
                                                                        }}
                                                                    />
                                                                    <Plus className="h-5 w-5 text-slate-400 mb-1" />
                                                                    <span className="text-[8px] font-black uppercase text-center text-slate-400 leading-tight">Anexar</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Dados de Estoque/SKU (Variáveis conforme Grid) */}
                                                    <div className="space-y-4 pt-4 border-t border-slate-100">
                                                        {selectedGridId && (
                                                            <div className="flex items-center justify-between mb-1">
                                                                <Label className="text-[10px] font-black uppercase text-slate-500">Tamanhos Disponíveis</Label>
                                                            </div>
                                                        )}
                                                        {card.sizes.map((sz, sIdx) => (
                                                            <div key={sz.id} className={cn(
                                                                "p-5 bg-slate-50 border border-slate-200 rounded-2xl grid gap-4 relative group transition-all hover:border-primary/20",
                                                                selectedGridId ? "grid-cols-2 md:grid-cols-4" : "grid-cols-1 md:grid-cols-3"
                                                            )}>
                                                                {selectedGridId && (
                                                                    <button
                                                                        onClick={() => {
                                                                            const n = [...variationsCards];
                                                                            n[cIndex].sizes.splice(sIdx, 1);
                                                                            setVariationsCards(n);
                                                                        }}
                                                                        className="absolute top-2 right-2 text-slate-300 hover:text-red-500 transition-colors"
                                                                    >
                                                                        <Trash className="h-4 w-4" />
                                                                    </button>
                                                                )}

                                                                {selectedGridId && (
                                                                    <div className="space-y-1">
                                                                        <Label className="text-[9px] font-bold text-slate-400 uppercase">Tamanho da Grid</Label>
                                                                        <select
                                                                            className="w-full h-10 text-xs rounded-xl bg-white border border-slate-200 px-3 font-bold"
                                                                            value={sz.rowId}
                                                                            onChange={e => {
                                                                                const n = [...variationsCards];
                                                                                const rowId = e.target.value;
                                                                                const selectedRow = sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.rows?.find((r: any) => String(r.id) === String(rowId));

                                                                                if (!selectedRow) return;

                                                                                const filtrableAttr = selectedRow.attributes?.find((a: any) => a.id === 'FILTRABLE_SIZE');
                                                                                const sizeAttr = selectedRow.attributes?.find((a: any) => a.id === 'SIZE');

                                                                                const sizeNameFromRow = filtrableAttr?.values?.[0]?.name || sizeAttr?.values?.[0]?.name || '';
                                                                                const sizeIdFromRow = filtrableAttr?.values?.[0]?.id || sizeAttr?.values?.[0]?.id || '';

                                                                                const sizeAttrFromCategory = categoryAttributes
                                                                                    .find((a: any) => a.id === 'SIZE')
                                                                                    ?.values
                                                                                    ?.find((v: any) =>
                                                                                        String(v.name).trim().toUpperCase() === String(sizeNameFromRow).trim().toUpperCase() ||
                                                                                        String(v.id) === String(sizeIdFromRow)
                                                                                    );

                                                                                const finalSizeId = sizeAttrFromCategory?.id ? String(sizeAttrFromCategory.id) : (sizeIdFromRow ? String(sizeIdFromRow) : '');

                                                                                n[cIndex].sizes[sIdx].sizeValue = sizeNameFromRow;
                                                                                n[cIndex].sizes[sIdx].rowId = rowId;
                                                                                n[cIndex].sizes[sIdx].sizeValueId = finalSizeId;
                                                                                setVariationsCards(n);
                                                                            }}
                                                                        >
                                                                            <option value="">Selecione...</option>
                                                                            {sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.rows?.map((r: any) => {
                                                                                const filtrableName = r.attributes?.find((a: any) => a.id === 'FILTRABLE_SIZE')?.values?.[0]?.name;
                                                                                const labelName = r.attributes?.find((a: any) => a.id === 'SIZE')?.values?.[0]?.name;
                                                                                const displayName = filtrableName ? (filtrableName !== labelName ? `${filtrableName} (${labelName})` : filtrableName) : labelName;
                                                                                return displayName ? <option key={r.id} value={r.id}>{displayName}</option> : null;
                                                                            })}
                                                                        </select>
                                                                    </div>
                                                                )}
                                                                <div className="space-y-1">
                                                                    <Label className="text-[9px] font-bold text-slate-400 uppercase">Estoque *</Label>
                                                                    <Input
                                                                        type="number"
                                                                        className="h-10 text-xs rounded-xl font-bold bg-white"
                                                                        placeholder="Unid."
                                                                        value={sz.quantity}
                                                                        onChange={e => {
                                                                            const n = [...variationsCards];
                                                                            n[cIndex].sizes[sIdx].quantity = e.target.value;
                                                                            setVariationsCards(n);
                                                                        }}
                                                                    />
                                                                </div>
                                                                <div className="space-y-1">
                                                                    <Label className="text-[9px] font-bold text-slate-400 uppercase">Cód. Univ (GTIN/EAN)</Label>
                                                                    <Input
                                                                        placeholder="EAN..."
                                                                        className="h-10 text-xs rounded-xl font-bold bg-white"
                                                                        value={sz.ean}
                                                                        onChange={e => {
                                                                            const n = [...variationsCards];
                                                                            n[cIndex].sizes[sIdx].ean = e.target.value;
                                                                            setVariationsCards(n);
                                                                        }}
                                                                    />
                                                                </div>
                                                                <div className="space-y-1">
                                                                    <Label className="text-[9px] font-bold text-slate-400 uppercase">SKU (Referência)</Label>
                                                                    <Input
                                                                        placeholder="PROD-XXX"
                                                                        className="h-10 text-xs rounded-xl font-bold bg-white"
                                                                        value={sz.sku}
                                                                        onChange={e => {
                                                                            const n = [...variationsCards];
                                                                            n[cIndex].sizes[sIdx].sku = e.target.value;
                                                                            setVariationsCards(n);
                                                                        }}
                                                                    />
                                                                </div>
                                                            </div>
                                                        ))}

                                                        {selectedGridId && card.sizes.length === 0 && (
                                                            <div className="text-center p-8 bg-white border border-dashed rounded-2xl border-slate-200 text-slate-400 text-xs font-bold animate-in fade-in zoom-in-95">
                                                                Nenhum tamanho adicionado.
                                                            </div>
                                                        )}

                                                        {selectedGridId && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() => {
                                                                    const n = [...variationsCards];
                                                                    n[cIndex].sizes.push({ id: Date.now().toString(), sizeValue: '', sizeValueId: '', rowId: '', quantity: '1', sku: '', ean: '' });
                                                                    setVariationsCards(n);
                                                                }}
                                                                className="w-full h-11 rounded-xl border-2 border-dashed border-slate-300 text-slate-500 font-bold hover:bg-slate-50 bg-transparent"
                                                            >
                                                                + Adicionar Tamanho
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <>
                                            <div className="space-y-4">
                                                <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 5: Imagens</Label>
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
                                                                    <button
                                                                        onClick={() => {
                                                                            const n = [...scratchData.images];
                                                                            n.splice(idx, 1);
                                                                            setScratchData({ ...scratchData, images: n });
                                                                        }}
                                                                        className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                                                                    >
                                                                        <Trash2 className="h-3 w-3" />
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    ))}
                                                    {scratchData.images.length < 10 && (
                                                        <div className="relative aspect-square rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-1 text-slate-400 hover:bg-white hover:border-primary transition-all cursor-pointer group">
                                                            <input
                                                                type="file"
                                                                multiple
                                                                accept="image/*"
                                                                className="absolute inset-0 opacity-0 cursor-pointer z-10"
                                                                onChange={async (e) => {
                                                                    const files = e.target.files;
                                                                    if (!files || files.length === 0) return;

                                                                    for (let i = 0; i < files.length; i++) {
                                                                        const file = files[i];
                                                                        if (scratchData.images.length >= 10) break;

                                                                        const tempUrl = URL.createObjectURL(file);

                                                                        setScratchData(current => ({
                                                                            ...current,
                                                                            images: [...current.images, { id: "", url: tempUrl, loading: true }]
                                                                        }));

                                                                        try {
                                                                            const fd = new FormData();
                                                                            fd.append('file', file);
                                                                            fd.append('owner_id', selectedOwnerId);

                                                                            const res = await apiPostMultipart('/api/ml/pictures/upload', fd);

                                                                            if (res?.id) {
                                                                                setScratchData(current => ({
                                                                                    ...current,
                                                                                    images: current.images.map(img =>
                                                                                        img.url === tempUrl ? { id: res.id, url: res.variations?.[0]?.url || tempUrl, loading: false } : img
                                                                                    )
                                                                                }));
                                                                            }
                                                                        } catch (err: any) {
                                                                            toast({ title: "Erro no upload", description: `Falha ao subir ${file.name}`, variant: "destructive" });
                                                                            setScratchData(current => ({
                                                                                ...current,
                                                                                images: current.images.filter(img => img.url !== tempUrl)
                                                                            }));
                                                                        }
                                                                    }
                                                                    e.target.value = "";
                                                                }}
                                                            />
                                                            <Plus className="h-6 w-6 group-hover:scale-110 transition-transform" />
                                                            <span className="text-[9px] font-black uppercase">Anexar</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex flex-col gap-4 mt-4">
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
                                        </>
                                    )}

                                    {/* Descrição Global (Fora do ternary para aparecer sempre no Passo 5) */}
                                    <div className="space-y-2 mt-8 pt-6 border-t border-slate-100">
                                        <div className="flex items-center gap-2 mb-1">
                                            <Label className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Descrição Textual do Produto</Label>
                                            <span className="text-[8px] bg-slate-100 text-slate-400 px-1.5 py-0.5 rounded-full font-bold">ÚNICA PARA TODAS</span>
                                        </div>
                                        <textarea
                                            rows={6}
                                            value={scratchData.description}
                                            onChange={(e) => setScratchData({ ...scratchData, description: e.target.value })}
                                            className="w-full p-4 rounded-2xl border border-slate-200 text-xs font-semibold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all bg-slate-50/30"
                                            placeholder="Descreva os detalhes do produto que aparecerão em todas as variações..."
                                        />
                                    </div>

                                    {/* ESCALAMENTO PROFISSIONAL (LONG TAIL) */}
                                    <div className="mt-10 pt-8 border-t-2 border-dashed border-slate-100">
                                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                                            <div className="flex items-center gap-3">
                                                <div className="p-2.5 bg-primary/10 rounded-xl text-primary">
                                                    <Copy className="h-5 w-5" />
                                                </div>
                                                <div>
                                                    <h4 className="text-sm font-black text-slate-800 uppercase tracking-tight">Escalamento Profissional (Long Tail)</h4>
                                                    <p className="text-[10px] text-slate-500 font-bold">Domine a primeira página criando cópias estratégicas deste anúncio.</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl w-fit">
                                                {[1, 2, 3, 5, 10].map(q => (
                                                    <button
                                                        key={q}
                                                        type="button"
                                                        onClick={() => handleSetBatchQuantity(q)}
                                                        className={cn(
                                                            "px-4 py-2 rounded-xl text-[10px] font-black transition-all",
                                                            batchQuantity === q ? "bg-white text-primary shadow-sm" : "text-slate-400 hover:text-slate-600"
                                                        )}
                                                    >
                                                        {q === 1 ? 'Nenhum' : `${q} Anúncios`}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {batchQuantity > 1 && (
                                            <div className="space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-500">
                                                {Array.from({ length: batchQuantity - 1 }).map((_, idx) => (
                                                    <div key={idx} className="p-5 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-4 relative overflow-hidden group hover:border-primary/30 transition-all">
                                                        <div className="absolute top-0 left-0 w-1 h-full bg-slate-100 group-hover:bg-primary transition-colors" />
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Cópia Estratégica #{idx + 2}</span>
                                                            <div className="h-5 w-5 rounded-full bg-slate-50 flex items-center justify-center text-[9px] font-black text-slate-400">
                                                                {idx + 2}
                                                            </div>
                                                        </div>
                                                        
                                                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                                                            <div className="md:col-span-6 space-y-1.5">
                                                                <Label className="text-[9px] font-black text-slate-500 uppercase ml-1">Novo Título {idx + 2}</Label>
                                                                <Input 
                                                                    value={duplicationsData[idx]?.title || ""} 
                                                                    onChange={e => {
                                                                        const n = [...duplicationsData];
                                                                        n[idx] = { ...n[idx], title: e.target.value };
                                                                        setDuplicationsData(n);
                                                                    }}
                                                                    placeholder="Ex: Bolsa de Mão Luxo Original..."
                                                                    className="h-11 text-xs rounded-xl font-bold border-slate-200 bg-slate-50/30 focus:bg-white transition-all" 
                                                                />
                                                            </div>
                                                            <div className="md:col-span-3 space-y-1.5">
                                                                <Label className="text-[9px] font-black text-slate-500 uppercase ml-1">Calda Longa (Marca/Linha)</Label>
                                                                <Input 
                                                                    value={duplicationsData[idx]?.longTail || ""} 
                                                                    onChange={e => {
                                                                        const n = [...duplicationsData];
                                                                        n[idx] = { ...n[idx], longTail: e.target.value };
                                                                        setDuplicationsData(n);
                                                                    }}
                                                                    placeholder="MODEL ou LINE"
                                                                    className="h-11 text-xs rounded-xl font-bold border-slate-200 bg-slate-50/30 focus:bg-white transition-all" 
                                                                />
                                                            </div>
                                                            <div className="md:col-span-3 space-y-1.5">
                                                                <Label className="text-[9px] font-black text-slate-500 uppercase ml-1">SKU Customizado</Label>
                                                                <Input 
                                                                    value={duplicationsData[idx]?.sku || ""} 
                                                                    onChange={e => {
                                                                        const n = [...duplicationsData];
                                                                        n[idx] = { ...n[idx], sku: e.target.value };
                                                                        setDuplicationsData(n);
                                                                    }}
                                                                    placeholder="SKU"
                                                                    className="h-11 text-xs rounded-xl font-bold border-slate-200 bg-slate-50/30 focus:bg-white transition-all" 
                                                                />
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                        </div>
                    </div>

                    <DialogFooter className="mt-8 border-t pt-6">
                        <div className="flex items-center gap-2">
                            <Button variant="ghost" onClick={() => onOpenChange(false)} className="font-bold text-slate-400">Cancelar</Button>
                            {creationStep === 5 && (
                                <Button
                                    variant="outline"
                                    onClick={() => setCreationStep(categoryAttributes.some(a => a.id === 'SIZE_GRID_ID') ? 4 : 3)}
                                    className="rounded-xl font-bold border-slate-200"
                                >
                                    Voltar
                                </Button>
                            )}
                        </div>

                        {creationStep === 5 && (
                            <div className="flex-1 flex gap-2">
                                <Button
                                    disabled={isDuplicating || !scratchData.title || !scratchData.price}
                                    onClick={async () => {
                                        setIsDuplicating(true);
                                        try {
                                            const globalAttributes = Object.entries(manualAttributes)
                                                .map(([id, val]: [string, any]) => {
                                                    const attr = categoryAttributes.find(a => a.id === id);
                                                    if (attr?.value_type === 'number_unit' || id.includes('PACKAGE_') || val.value_number !== undefined) {
                                                        const num = Number(val.value_number);
                                                        if (isNaN(num) || (num === 0 && !id.includes('PACKAGE_'))) return null;
                                                        let unit = val.value_unit || attr?.default_unit || (id.includes('WEIGHT') ? 'g' : 'cm');
                                                        return { id, value_name: `${num} ${unit}` };
                                                    }
                                                    if (!val.value_id && !val.value_name) return null;
                                                    return { id, value_id: val.value_id ? String(val.value_id) : undefined, value_name: val.value_name };
                                                }).filter(Boolean);

                                            const payloadData: any = {
                                                family_name: scratchData.title,
                                                category_id: suggestedCategories.find(c => c.domain_id === scratchData.category_id)?.category_id || scratchData.category_id,
                                                price: Number(scratchData.price),
                                                condition: scratchData.condition,
                                                currency_id: "BRL",
                                                listing_type_id: scratchData.listing_type_id,
                                                description_text: scratchData.description,
                                            };

                                            if (!hasVariations) {
                                                payloadData.family_name = scratchData.title;
                                                payloadData.available_quantity = Math.max(1, Number(scratchData.available_quantity || 1));
                                                payloadData.seller_custom_field = scratchData.sku;
                                                payloadData.pictures = scratchData.images.filter(i => !i.loading).map(img => ({ id: img.id }));
                                                payloadData.attributes = [
                                                    ...(scratchData.ean ? [{ id: "GTIN", value_name: scratchData.ean }] : []),
                                                    ...globalAttributes
                                                ];
                                            } else {
                                                payloadData.attributes = globalAttributes.filter((a: any) => {
                                                    const ca = categoryAttributes.find(ca => ca.id === a.id);
                                                    const isVariationAttr = ca && checkTag(ca, 'allow_variations');
                                                    return !isVariationAttr && !['SIZE', 'COLOR', 'SIZE_GRID_ID', 'SIZE_GRID_ROW_ID'].includes(a.id);
                                                });

                                                payloadData.variations = variationsCards.flatMap(card => {
                                                    const gridId = manualAttributes['SIZE_GRID_ID']?.value_id || manualAttributes['SIZE_GRID_ID']?.value_name;
                                                    return card.sizes.map(sz => {
                                                        const comb = categoryAttributes
                                                            .filter(a => a.tags?.allow_variations && a.id !== 'SIZE')
                                                            .map(attr => {
                                                                const valName = card.attributes[attr.id];
                                                                if (!valName) return null;
                                                                const foundValue = attr.values?.find((v: any) => String(v.name).trim().toUpperCase() === String(valName).trim().toUpperCase());
                                                                return { id: attr.id, value_id: foundValue?.id ? String(foundValue.id) : undefined, value_name: valName };
                                                            }).filter(Boolean);

                                                        if (sz.sizeValue || sz.sizeValueId) {
                                                            comb.push({ id: 'SIZE', value_id: sz.sizeValueId || undefined, value_name: sz.sizeValue });
                                                        }

                                                        return {
                                                            price: Number(scratchData.price),
                                                            available_quantity: Math.max(1, Number(sz.quantity || 1)),
                                                            attribute_combinations: comb,
                                                            attributes: [
                                                                ...(sz.sku ? [{ id: 'SELLER_SKU', value_name: sz.sku }] : []),
                                                                ...(sz.ean ? [{ id: 'GTIN', value_name: sz.ean }] : []),
                                                                ...(sz.rowId ? [{ id: 'SIZE_GRID_ROW_ID', value_id: String(sz.rowId), value_name: String(sz.rowId) }] : []),
                                                                ...(gridId ? [{ id: 'SIZE_GRID_ID', value_id: String(gridId), value_name: String(gridId) }] : [])
                                                            ],
                                                            picture_ids: card.images.filter(i => !i.loading && i.id).map(i => i.id)
                                                        };
                                                    });
                                                });
                                                const allPics = Array.from(new Set(variationsCards.flatMap(c => c.images.map(i => i.id)).filter(Boolean)));
                                                payloadData.pictures = allPics.map(id => ({ id }));
                                            }

                                            const payload = {
                                                owner_id: selectedOwnerId,
                                                data: payloadData,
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
                                                toast({
                                                    title: "Publicado!",
                                                    description: batchQuantity > 1 ? `Criado e escalado para ${batchQuantity} anúncios.` : "Anúncio publicado no Mercado Livre."
                                                });

                                                // Prepara a lista de itens para o modal de sucesso
                                                const items: any[] = [];

                                                if (Array.isArray(resp.results)) {
                                                    resp.results.forEach((r: any) => {
                                                        items.push({ 
                                                            mlb: r.item_id, 
                                                            permalink: r.permalink || "", 
                                                            title: r.title || scratchData.title,
                                                            success: r.success !== false,
                                                            error: r.error?.message || r.error
                                                        });
                                                    });
                                                } else {
                                                    if (resp.item_id) {
                                                        items.push({ mlb: resp.item_id, permalink: resp.permalink || "", title: scratchData.title, success: true });
                                                    }
                                                }

                                                setSuccessData({ items });
                                                setSuccessDialogOpen(true);
                                                onOpenChange(false);
                                                if (onSuccess) onSuccess();
                                            }
                                        } catch (e: any) {
                                            toast({ title: "Erro", description: e.message, variant: "destructive" });
                                        } finally {
                                            setIsDuplicating(false);
                                        }
                                    }}
                                    className="flex-1 bg-slate-900 text-white font-black rounded-2xl h-14 shadow-lg active:scale-95 transition-all w-full font-sans"
                                >
                                    {isDuplicating ? <Loader2 className="h-6 w-6 animate-spin" /> : "FINALIZAR E PUBLICAR AGORA"}
                                </Button>
                            </div>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Create Chart Dialog */}
            <Dialog open={createChartDialogOpen} onOpenChange={setCreateChartDialogOpen}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-black text-slate-900">Nova Guia de Medidas</DialogTitle>
                        <DialogDescription className="text-xs text-slate-500 font-medium">Preencha os dados conforme a peça para criar uma guia personalizada.</DialogDescription>
                    </DialogHeader>

                    {loadingTechnicalSheet ? (
                        <div className="flex flex-col items-center justify-center py-12 gap-3">
                            <Loader2 className="h-8 w-8 animate-spin text-primary" />
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Carregando especificações...</p>
                        </div>
                    ) : chartTechnicalSheet && (
                        <div className="space-y-6 pt-4">
                            {/* Apenas Nome e Tipo de Medida, como solicitado */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <Label className="text-[10px] font-black uppercase text-slate-500">Nome da Guia</Label>
                                    <Input
                                        value={newChartData.name}
                                        onChange={e => setNewChartData({ ...newChartData, name: e.target.value })}
                                        placeholder="Ex: Tabela de Camisetas Verão"
                                        className="h-11 rounded-xl font-semibold border-slate-200"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[10px] font-black uppercase text-slate-500">
                                        {chartTechnicalSheet.isFootwear ? "Tamanho Principal" : "Tipo de Medida"}
                                    </Label>
                                    {chartTechnicalSheet.isFootwear ? (
                                        <select
                                            className="w-full h-11 text-xs rounded-xl bg-slate-50 border border-slate-200 px-3 font-semibold"
                                            value={newChartData.selectedMainAttrId}
                                            onChange={e => {
                                                const oldMainId = newChartData.selectedMainAttrId;
                                                const newMainId = e.target.value;
                                                // Ao mudar o atributo principal, limpamos as linhas para evitar inconsistência de dados
                                                setNewChartData({
                                                    ...newChartData,
                                                    selectedMainAttrId: newMainId,
                                                    rows: newChartData.rows.map(r => ({ id: r.id, [newMainId]: r[oldMainId] || "" }))
                                                });
                                            }}
                                        >
                                            {(chartTechnicalSheet.main_attribute?.attributes || []).map((attr: any) => (
                                                <option key={attr.id} value={attr.id}>Com tamanho de {attr.name}</option>
                                            ))}
                                        </select>
                                    ) : (
                                        <select
                                            className="w-full h-11 text-xs rounded-xl bg-slate-50 border border-slate-200 px-3 font-semibold"
                                            value={newChartData.measure_type}
                                            onChange={e => setNewChartData({ ...newChartData, measure_type: e.target.value })}
                                        >
                                            {(chartTechnicalSheet?.availableMeasureTypes || []).map((t: any) => (
                                                <option key={t.tag} value={t.tag}>{t.label}</option>
                                            ))}
                                            {(!chartTechnicalSheet?.availableMeasureTypes || chartTechnicalSheet.availableMeasureTypes.length === 0) && (
                                                <>
                                                    <option value="CLOTHING_MEASURE">Medidas da peça</option>
                                                    <option value="BODY_MEASURE">Medidas corporais</option>
                                                </>
                                            )}
                                        </select>
                                    )}
                                </div>
                            </div>

                            <div className="border-t pt-6">
                                <div className="flex items-center justify-between mb-4">
                                    <Label className="text-[10px] font-black uppercase text-slate-500">Medidas por Tamanho</Label>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            const mainAttrId = newChartData.selectedMainAttrId || chartTechnicalSheet.main_attribute?.attributes?.[0]?.id || 'SIZE';
                                            setNewChartData({ ...newChartData, rows: [...newChartData.rows, { id: Date.now().toString(), [mainAttrId]: "" }] })
                                        }}
                                        className="rounded-xl h-9 text-[10px] font-black uppercase border-dashed border-2"
                                    >
                                        + Adicionar Linha
                                    </Button>
                                </div>
                                <div className="border border-slate-100 rounded-2xl overflow-hidden">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-slate-50">
                                                <th className="px-3 py-2 text-[10px] font-black uppercase text-slate-500 border-b w-32">
                                                    {chartTechnicalSheet.main_attribute?.attributes?.find((a: any) => a.id === (newChartData.selectedMainAttrId || 'SIZE'))?.name || 'Tamanho Label'}
                                                </th>
                                                {(() => {
                                                    const mainAttrId = newChartData.selectedMainAttrId || chartTechnicalSheet.main_attribute?.attributes?.[0]?.id || 'SIZE';
                                                    const type = newChartData.measure_type;

                                                    return (chartTechnicalSheet.gridComponents || []).filter((comp: any) => {
                                                        const attrs = comp.attributes || [];
                                                        if (attrs.some((a: any) => a.id === mainAttrId)) return false;

                                                        const isBody = attrs.some((a: any) => a.tags?.includes('BODY_MEASURE'));
                                                        const isClothing = attrs.some((a: any) => a.tags?.includes('CLOTHING_MEASURE'));

                                                        if (!isBody && !isClothing) return true;
                                                        if (type === 'BODY_MEASURE') return isBody;
                                                        if (type === 'CLOTHING_MEASURE') return isClothing;
                                                        return true;
                                                    }).map((comp: any) => (
                                                        <th key={comp.label} className="px-3 py-2 text-[10px] font-black uppercase text-slate-500 border-b whitespace-nowrap">
                                                            {comp.label}
                                                        </th>
                                                    ));
                                                })()}
                                                <th className="w-10 border-b"></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {newChartData.rows.map((row, rIdx) => {
                                                const mainAttrId = newChartData.selectedMainAttrId || chartTechnicalSheet.main_attribute?.attributes?.[0]?.id || 'SIZE';
                                                return (
                                                    <tr key={row.id} className="border-b last:border-0 hover:bg-slate-50/50 transition-colors">
                                                        <td className="p-2">
                                                            <Input
                                                                className="h-9 text-xs rounded-lg font-bold border-slate-200 bg-white"
                                                                placeholder={`Ex: ${chartTechnicalSheet.main_attribute?.attributes?.find((a: any) => a.id === mainAttrId)?.name || '38'}...`}
                                                                value={row[mainAttrId] || ""}
                                                                onChange={e => {
                                                                    const n = [...newChartData.rows];
                                                                    n[rIdx][mainAttrId] = e.target.value;
                                                                    setNewChartData({ ...newChartData, rows: n });
                                                                }}
                                                            />
                                                        </td>
                                                        {(() => {
                                                            const type = newChartData.measure_type;

                                                            return (chartTechnicalSheet.gridComponents || []).filter((comp: any) => {
                                                                const attrs = comp.attributes || [];
                                                                if (attrs.some((a: any) => a.id === mainAttrId)) return false;

                                                                const isBody = attrs.some((a: any) => a.tags?.includes('BODY_MEASURE'));
                                                                const isClothing = attrs.some((a: any) => a.tags?.includes('CLOTHING_MEASURE'));

                                                                if (!isBody && !isClothing) return true;
                                                                if (type === 'BODY_MEASURE') return isBody;
                                                                if (type === 'CLOTHING_MEASURE') return isClothing;
                                                                return true;
                                                            }).map((comp: any) => (
                                                                <td key={comp.label} className="p-2">
                                                                    <div className="flex items-center gap-1">
                                                                        {comp.attributes?.map((attr: any, aIdx: number) => (
                                                                            <div key={attr.id} className="flex-1 flex items-center gap-1">
                                                                                {attr.values ? (
                                                                                    <select
                                                                                        className="w-full h-9 text-xs rounded-lg border-slate-200 bg-white px-2 font-semibold"
                                                                                        value={row[attr.id] || ""}
                                                                                        onChange={e => {
                                                                                            const n = [...newChartData.rows];
                                                                                            n[rIdx][attr.id] = e.target.value;
                                                                                            setNewChartData({ ...newChartData, rows: n });
                                                                                        }}
                                                                                    >
                                                                                        <option value="">Selecione...</option>
                                                                                        {attr.values.map((v: any) => <option key={v.id} value={v.name}>{v.name}</option>)}
                                                                                    </select>
                                                                                ) : (
                                                                                    <Input
                                                                                        className="h-9 text-xs rounded-lg border-slate-200 bg-white"
                                                                                        placeholder={comp.attributes.length > 1 ? (aIdx === 0 ? "De" : "Até") : "80 cm"}
                                                                                        value={row[attr.id] || ""}
                                                                                        onChange={e => {
                                                                                            const n = [...newChartData.rows];
                                                                                            n[rIdx][attr.id] = e.target.value;
                                                                                            setNewChartData({ ...newChartData, rows: n });
                                                                                        }}
                                                                                    />
                                                                                )}
                                                                                {comp.attributes.length > 1 && aIdx === 0 && <span className="text-slate-300">-</span>}
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </td>
                                                            ));
                                                        })()}
                                                        <td className="p-2 text-center">
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                onClick={() => {
                                                                    const n = [...newChartData.rows];
                                                                    n.splice(rIdx, 1);
                                                                    setNewChartData({ ...newChartData, rows: n });
                                                                }}
                                                                className="text-slate-300 hover:text-red-500 rounded-full h-8 w-8"
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}
                    <DialogFooter className="mt-8 border-t pt-6">
                        <Button variant="ghost" onClick={() => setCreateChartDialogOpen(false)} className="rounded-xl font-bold">Cancelar</Button>
                        <Button onClick={handleSaveChart} className="bg-slate-900 text-white rounded-xl h-11 px-8 font-black uppercase tracking-wider">Criar e Vincular Guia</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Success Dialog */}
            <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
                <DialogContent className="max-w-xl rounded-3xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
                    <DialogHeader className="p-6 pb-2">
                        <DialogTitle className="flex items-center gap-2 text-xl font-black text-slate-900">
                            <CheckCircle className="h-6 w-6 text-green-500" />
                            {successData?.items && successData.items.length > 1 ? `${successData.items.length} Anúncios Publicados!` : "Publicado com Sucesso!"}
                        </DialogTitle>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                        {successData?.items?.map((item, idx) => (
                            <div key={idx} className={cn(
                                "p-4 border rounded-2xl space-y-3 relative group transition-all",
                                item.success ? "bg-slate-50 border-slate-100 hover:border-primary/30" : "bg-red-50 border-red-100"
                            )}>
                                <div className="flex items-center justify-between">
                                    <p className={cn(
                                        "text-[10px] font-black uppercase tracking-widest",
                                        item.success ? "text-primary" : "text-red-500"
                                    )}>
                                        Anúncio {idx + 1} {item.success ? "" : "- Falhou"}
                                    </p>
                                    <span className="text-[9px] font-bold text-slate-400">{item.mlb || "N/A"}</span>
                                </div>
                                <p className="text-xs font-bold text-slate-700 line-clamp-1">{item.title}</p>

                                {!item.success && item.error && (
                                    <div className="p-2 bg-red-100/50 rounded-lg">
                                        <p className="text-[10px] text-red-600 font-medium">Erro: {item.error}</p>
                                    </div>
                                )}

                                {item.success && item.mlb && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                                        <div className="space-y-1">
                                            <Label className="text-[9px] font-black uppercase text-slate-400">MLB do Produto</Label>
                                            <div className="flex gap-2">
                                                <Input value={item.mlb} readOnly className="h-9 text-[10px] bg-white border-slate-200 rounded-xl font-mono" />
                                                <Button
                                                    variant="outline"
                                                    size="icon"
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(item.mlb || "");
                                                        toast({ title: "MLB Copiado!" });
                                                    }}
                                                    className="h-9 w-9 rounded-xl shrink-0"
                                                >
                                                    <Copy className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[9px] font-black uppercase text-slate-400">Ações</Label>
                                            <div className="flex gap-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => window.open(item.permalink, "_blank")}
                                                    className="flex-1 h-9 rounded-xl font-bold text-[10px] bg-white"
                                                >
                                                    Ver no ML
                                                </Button>
                                                <Button
                                                    variant="outline"
                                                    size="icon"
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(item.permalink || "");
                                                        toast({ title: "Link Copiado!" });
                                                    }}
                                                    className="h-9 w-9 rounded-xl shrink-0"
                                                >
                                                    <ExternalLink className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    <DialogFooter className="p-6 border-t bg-slate-50/50">
                        <Button onClick={() => setSuccessDialogOpen(false)} className="w-full h-12 rounded-2xl font-black bg-slate-900 text-white shadow-lg active:scale-95 transition-all">
                            FECHAR E VOLTAR AO PAINEL
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
