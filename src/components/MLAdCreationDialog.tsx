import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { CheckCircle, RefreshCw, Loader2, Plus, Zap, Search, CheckCircle2, Trash2, Copy, Trash, ExternalLink, ChevronDown, ChevronRight, Image as ImageIcon, X, Rocket } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { apiGet, apiPost, apiPostMultipart } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { getMLErrorDetails } from "@/constants/mlErrors";
import { getVariationSaleAttributes } from "@/lib/mlSaleAttributes";
import { carrySheetAttributesToVariation } from "@/lib/variationAttributes";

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
    initialData?: any;
}

function AttributeSelect({
    label,
    placeholder,
    values,
    value,
    onChange,
    isMulti = false,
    className = "",
    attributeId = "",
    disabled = false
}: {
    label?: string;
    placeholder?: string;
    values: any[];
    value: string | string[];
    onChange: (val: string | string[]) => void;
    isMulti?: boolean;
    className?: string;
    attributeId?: string;
    disabled?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const containerRef = useRef<HTMLDivElement>(null);

    const selectedValues = isMulti ? (Array.isArray(value) ? value : [value].filter(Boolean)) : [value].filter(Boolean);
    const filteredValues = values.filter(v => String(v.name).toLowerCase().includes(search.toLowerCase()));

    // Fechar ao clicar fora
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const toggleValue = (val: string) => {
        if (isMulti) {
            const next = selectedValues.includes(val)
                ? selectedValues.filter(x => x !== val)
                : [...selectedValues, val];
            onChange(next);
        } else {
            onChange(val);
            setSearch(val);
            setOpen(false);
        }
    };

    return (
        <div ref={containerRef} className={cn("space-y-1.5 relative group", className)}>
            <div className="flex items-center justify-between ml-1">
                {label && <Label className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</Label>}
            </div>
            <div className="relative">
                <div
                    className={cn(
                        "min-h-11 w-full rounded-2xl bg-white border border-slate-200 font-bold px-3 py-2 transition-all pr-10 shadow-sm flex flex-wrap gap-1.5 cursor-text",
                        open ? "border-primary ring-4 ring-primary/10 shadow-md" : "hover:border-slate-300",
                        disabled && "opacity-50 pointer-events-none bg-slate-50"
                    )}
                    onClick={() => !disabled && setOpen(true)}
                >
                    {isMulti && selectedValues.map((val, idx) => (
                        <div key={idx} className="bg-primary/10 text-primary text-[11px] font-black px-2 py-1 rounded-lg flex items-center gap-1 animate-in zoom-in-95">
                            <span>{val}</span>
                            <X
                                className="h-3 w-3 cursor-pointer hover:text-primary-foreground hover:bg-primary rounded-full transition-all"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    toggleValue(val);
                                }}
                            />
                        </div>
                    ))}

                    <input
                        className="flex-1 bg-transparent border-none outline-none text-sm font-bold min-w-[60px] placeholder:text-slate-400 placeholder:font-medium h-7"
                        placeholder={selectedValues.length === 0 ? (placeholder || "Selecione...") : ""}
                        value={open ? search : (!isMulti ? (selectedValues[0] || "") : "")}
                        onFocus={() => setOpen(true)}
                        onChange={e => {
                            if (disabled) return;
                            const val = e.target.value;
                            setSearch(val);
                            if (!isMulti) onChange(val);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && search) {
                                e.preventDefault();
                                toggleValue(search);
                                setSearch("");
                            }
                        }}
                    />
                </div>

                <div className="absolute right-4 top-5.5 -translate-y-1/2 text-slate-400 group-hover:text-primary transition-colors pointer-events-none">
                    <ChevronDown className={cn("h-4 w-4 transition-transform duration-300", open && "rotate-180")} />
                </div>

                {open && (
                    <div className="absolute left-0 right-0 top-[calc(100%+6px)] bg-white border border-slate-100 rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.1)] z-[100] max-h-64 overflow-y-auto custom-scrollbar p-1.5 animate-in fade-in zoom-in-95 duration-200">
                        {filteredValues.length > 0 ? (
                            filteredValues.map((v: any) => {
                                const isSelected = selectedValues.includes(v.name);
                                return (
                                    <div
                                        key={v.id}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            toggleValue(v.name);
                                            if (isMulti) setSearch("");
                                        }}
                                        className={cn(
                                            "px-4 py-3 text-xs font-bold flex items-center justify-between cursor-pointer rounded-xl mb-1 transition-all",
                                            isSelected ? "bg-primary text-white shadow-md shadow-primary/20" : "text-slate-600 hover:bg-slate-50 hover:text-primary"
                                        )}
                                    >
                                        <span>{v.name}</span>
                                        {isSelected && <CheckCircle2 className="h-4 w-4" />}
                                    </div>
                                );
                            })
                        ) : (
                            search && (
                                <div
                                    onMouseDown={(e) => {
                                        e.preventDefault();
                                        toggleValue(search);
                                        setSearch("");
                                    }}
                                    className="px-4 py-4 text-xs font-black text-primary bg-primary/5 cursor-pointer rounded-xl flex items-center gap-3 border border-dashed border-primary/30 hover:bg-primary/10 transition-all"
                                >
                                    <Plus className="h-4 w-4" />
                                    <span>Usar "{search}" como valor manual</span>
                                </div>
                            )
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export function MLAdCreationDialog({ open, onOpenChange, selectedOwnerId, onSuccess, itemToDuplicateId, initialData }: MLAdCreationDialogProps) {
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
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Global Configs
    const [enableFlex, setEnableFlex] = useState(false);
    const [warrantyType, setWarrantyType] = useState("Garantia do vendedor");
    const [warrantyValue, setWarrantyValue] = useState("");
    const [warrantyUnit, setWarrantyUnit] = useState("dias");
    const [isFlexEligible, setIsFlexEligible] = useState(false);
    const [isLoadingFlex, setIsLoadingFlex] = useState(false);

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
    const [draftCategories, setDraftCategories] = useState<string[]>([]);

    // Category Navigation State
    const [rootCategories, setRootCategories] = useState<any[]>([]);
    const [categoryPath, setCategoryPath] = useState<any[]>([]);
    const [currentCategoryDetails, setCurrentCategoryDetails] = useState<any>(null);
    const [isLoadingCategoriesList, setIsLoadingCategoriesList] = useState(false);

    // Função de Normalização para Match Perfeito
    const normalizeForMatch = (str: string) => {
        return str.toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "") // Remove acentos
            .trim();
    };

    // GERADOR DE EAN-13 VÁLIDO (GS1 Brazil)
    const generateEAN13 = () => {
        const prefix = "789";
        // Gera 9 dígitos aleatórios para completar os 12 primeiros
        let digits = prefix;
        for (let i = 0; i < 9; i++) {
            digits += Math.floor(Math.random() * 10).toString();
        }

        // Cálculo do dígito verificador (Check Digit)
        let sum = 0;
        for (let i = 0; i < 12; i++) {
            const digit = parseInt(digits[i]);
            // Posições ímpares (1, 3, 5...) peso 1, posições pares peso 3
            // Como o índice i começa em 0, i par é posição ímpar, i ímpar é posição par
            sum += (i % 2 === 0) ? digit * 1 : digit * 3;
        }
        const checkDigit = (10 - (sum % 10)) % 10;
        return digits + checkDigit.toString();
    };

    // GERADOR DE SKU INTELIGENTE
    const generateSKU = (title: string, brand?: string) => {
        const clean = (s: string) => normalizeForMatch(s).replace(/[^a-z0-9]/g, '');
        const titleWords = title.split(' ').filter(w => w.length > 2);
        const productPart = titleWords.slice(0, 2).join(''); // Pega as 2 primeiras palavras significativas
        const brandPart = brand ? clean(brand) : '';
        return (clean(productPart) + brandPart).toLowerCase().slice(0, 20);
    };

    const loadRootCategories = async () => {
        setIsLoadingCategoriesList(true);
        try {
            const res = await apiGet('/api/ml/categories', { owner_id: selectedOwnerId });
            setRootCategories(Array.isArray(res) ? res : []);
            setCurrentCategoryDetails(null);
            setCategoryPath([]);
        } finally {
            setIsLoadingCategoriesList(false);
        }
    };

    const loadCategory = async (id: string) => {
        setIsLoadingCategoriesList(true);
        try {
            const res = await apiGet(`/api/ml/categories/${id}`, { owner_id: selectedOwnerId });
            setCurrentCategoryDetails(res);
            setCategoryPath(res.path_from_root || []);
            setScratchData(s => ({ ...s, category_id: res.id }));
            return res; // Retornar para uso na navegação automática
        } finally {
            setIsLoadingCategoriesList(false);
        }
    };

    // Navegação automática de categorias baseada no rascunho
    const autoNavigateCategories = async () => {
        if (draftCategories.length === 0) return;

        console.log("[AutoNav] Iniciando navegação para:", draftCategories);
        let currentList = rootCategories;

        // Se a lista root estiver vazia, carrega primeiro
        if (currentList.length === 0) {
            await loadRootCategories();
            // A lista vai atualizar e o useEffect vai disparar novamente
            return;
        }

        // Tenta encontrar a próxima categoria do draft na lista atual
        for (const targetName of draftCategories) {
            const targetClean = normalizeForMatch(targetName);

            // Match Perfeito: Apenas se o nome for exatamente igual (ignorando acentos/case)
            const match = currentList.find(c => normalizeForMatch(c.name) === targetClean);

            if (match) {
                console.log(`[AutoNav] MATCH PERFEITO: "${targetName}" -> "${match.name}"`);
                const details = await loadCategory(match.id);
                if (details.children_categories && details.children_categories.length > 0) {
                    currentList = details.children_categories;
                } else {
                    console.log("[AutoNav] Chegamos na categoria final:", match.name);
                    // Não avançamos o step automaticamente, deixamos o usuário clicar em Próxima Etapa
                    break;
                }
            } else {
                console.log(`[AutoNav] Parando: Não encontrei nada parecido com "${targetName}" na lista atual.`);
                break;
            }
        }
    };

    useEffect(() => {
        if (creationStep === 2 && draftCategories.length > 0 && rootCategories.length > 0) {
            autoNavigateCategories();
        }
    }, [creationStep, draftCategories, rootCategories]);

    // Lógica de Match de Atributos do Draft
    const matchAttributesFromDraft = (attrs: any[]) => {
        if (!initialData || !attrs || attrs.length === 0) return;

        console.log("[MatchAttrs] Iniciando casamento de atributos...");
        const payload = initialData;
        const matched: Record<string, any> = { ...manualAttributes };

        // Achata todas as características em um único objeto para facilitar a busca
        const flatDraft: Record<string, string> = {};
        Object.keys(payload).forEach(key => {
            if (key.startsWith('Características') && typeof payload[key] === 'object') {
                Object.entries(payload[key]).forEach(([attrKey, attrVal]) => {
                    // Chave normalizada para busca
                    flatDraft[normalizeForMatch(attrKey)] = String(attrVal);
                });
            }
        });

        // Tenta dar match em cada atributo do ML
        attrs.forEach(mlAttr => {
            const mlNameClean = normalizeForMatch(mlAttr.name);
            const draftValue = flatDraft[mlNameClean];

            if (draftValue && !matched[mlAttr.id]) {
                console.log(`[MatchAttrs] MATCH PERFEITO: ${mlAttr.name} -> ${draftValue}`);

                const isMulti = (() => {
                    if (!mlAttr?.tags) return false;
                    const t = Array.isArray(mlAttr.tags) ? mlAttr.tags : Object.keys(mlAttr.tags).filter(k => mlAttr.tags[k]);
                    return t.includes('multivalued');
                })();

                // 1. Caso especial: Atributos numéricos ou de unidade (ex: 20 cm, 500 g)
                if (mlAttr.value_type === 'number_unit' || mlAttr.value_type === 'number') {
                    const numMatch = draftValue.match(/(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)/);
                    if (numMatch) {
                        const numPart = parseFloat(numMatch[1].replace(',', '.'));
                        const unitPart = numMatch[2] || mlAttr.default_unit || (mlAttr.allowed_units?.[0]?.id);
                        
                        const valObj = { 
                            value_number: numPart, 
                            value_unit: unitPart,
                            value_name: draftValue 
                        };
                        matched[mlAttr.id] = isMulti ? [valObj] : valObj;
                        return;
                    }
                }

                // 2. Caso: Atributo com valores pré-definidos (Lista)
                if (mlAttr.values && mlAttr.values.length > 0) {
                    const matchedVal = mlAttr.values.find((v: any) => {
                        const mlVal = v.name.toLowerCase().trim();
                        const drVal = draftValue.toLowerCase().trim();
                        if (mlVal === drVal) return true;
                        const rootML = mlVal.replace(/[ao]$/, '');
                        const rootDr = drVal.replace(/[ao]$/, '');
                        if (rootML.length > 3 && rootML === rootDr) return true;
                        return mlVal.includes(drVal) || drVal.includes(mlVal);
                    });

                    if (matchedVal) {
                        const valObj = { value_id: matchedVal.id, value_name: matchedVal.name };
                        matched[mlAttr.id] = isMulti ? [valObj] : valObj;
                        return;
                    }
                }

                // 3. Caso padrão: Texto simples
                const defaultVal = { value_name: draftValue };
                matched[mlAttr.id] = isMulti ? [defaultVal] : defaultVal;
            }
        });

        setManualAttributes(matched);
    };

    useEffect(() => {
        if (categoryAttributes.length > 0 && initialData && creationStep >= 3) {
            matchAttributesFromDraft(categoryAttributes);
        }

        // FORÇA CONDIÇÃO "NOVO" SEMPRE (Pré-configuração do sistema)
        if (categoryAttributes.length > 0) {
            const conditionAttr = categoryAttributes.find(a => a.id === 'ITEM_CONDITION');
            if (conditionAttr) {
                const novoVal = conditionAttr.values?.find((v: any) => v.name === 'Novo' || v.id === '2230284');
                if (novoVal) {
                    setManualAttributes(prev => ({
                        ...prev,
                        ITEM_CONDITION: { value_id: novoVal.id, value_name: novoVal.name }
                    }));
                }
            }
        }
    }, [categoryAttributes, creationStep, initialData]);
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
    const [successData, setSuccessData] = useState<{ items: Array<{ mlb?: string; permalink?: string; title: string; success: boolean; errors?: any[] }> } | null>(null);

    // Variations state
    const checkTag = (a: any, tag: string) => {
        if (!a?.tags) return false;
        const tags = Array.isArray(a.tags) ? a.tags : Object.keys(a.tags).filter(k => a.tags[k]);
        return tags.includes(tag);
    };
    const hasVariations = categoryAttributes.some((a: any) => a.hierarchy === 'CHILD_PK' || checkTag(a, 'allow_variations'));

    // Drag and Drop state
    const [draggedImgIdx, setDraggedImgIdx] = useState<number | null>(null);
    const [draggedCardIdx, setDraggedCardIdx] = useState<number | null>(null);

    const handleImageDrop = (targetIdx: number, targetCardIdx: number | null = null) => {
        if (draggedImgIdx === null || (draggedImgIdx === targetIdx && draggedCardIdx === targetCardIdx)) return;
        if (draggedCardIdx !== targetCardIdx) return;

        if (targetCardIdx === null) {
            const n = [...scratchData.images];
            const [moved] = n.splice(draggedImgIdx, 1);
            n.splice(targetIdx, 0, moved);
            setScratchData({ ...scratchData, images: n });
        } else {
            const n = [...variationsCards];
            const [moved] = n[targetCardIdx].images.splice(draggedImgIdx, 1);
            n[targetCardIdx].images.splice(targetIdx, 0, moved);
            setVariationsCards(n);
        }
        setDraggedImgIdx(null);
        setDraggedCardIdx(null);
    };
    useEffect(() => {
        if (creationStep === 6 && variationsCards.length === 0 && initialData) {
            console.log("[MatchVariations] Criando primeira variação a partir do draft...");
            const newId = Date.now().toString();
            const matchedAttrs: Record<string, string> = {};

            // Achata o draft para busca (Mesma lógica de match perfeito)
            const flatDraft: Record<string, string> = {};
            Object.keys(initialData).forEach(key => {
                if (key.startsWith('Características') && typeof initialData[key] === 'object') {
                    Object.entries(initialData[key]).forEach(([attrKey, attrVal]) => {
                        flatDraft[normalizeForMatch(attrKey)] = String(attrVal);
                    });
                }
            });

            // Pega os atributos que pertencem às variações (CHILD_PK)
            categoryAttributes
                .filter(a => (a.hierarchy === 'CHILD_PK' || checkTag(a, 'allow_variations')) && a.id !== 'SIZE' && a.id !== 'SIZE_GRID_ROW_ID')
                .forEach(attr => {
                    const draftValue = flatDraft[normalizeForMatch(attr.name)];

                    if (draftValue) {
                        console.log(`[MatchVariations] MATCH PERFEITO: ${attr.name} -> ${draftValue}`);
                        if (attr.values && attr.values.length > 0) {
                            const match = attr.values.find((v: any) => {
                                const mlVal = v.name.toLowerCase().trim();
                                const drVal = draftValue.toLowerCase().trim();

                                // 1. Match Exato
                                if (mlVal === drVal) return true;

                                // 2. Match de Gênero (Seguro)
                                const rootML = mlVal.replace(/[ao]$/, '');
                                const rootDr = drVal.replace(/[ao]$/, '');
                                if (rootML.length > 3 && rootML === rootDr) return true;

                                // 3. Match de Inclusão
                                return mlVal.includes(drVal) || drVal.includes(mlVal);
                            });

                            if (match) {
                                console.log(`[MatchVariations] Valor encontrado (Fuzzy Universal): ${draftValue} -> ${match.name}`);
                                matchedAttrs[attr.id] = [match.name];
                            } else {
                                matchedAttrs[attr.id] = [draftValue];
                            }
                        } else {
                            matchedAttrs[attr.id] = [draftValue];
                        }
                    }
                });

            const defaultSize = selectedGridId ? [] : [{
                id: newId,
                sizeValue: '',
                sizeValueId: '',
                rowId: '',
                quantity: '1',
                sku: scratchData.sku, // Corrigido: usando scratchData em vez de autoSku
                ean: generateEAN13()
            }];
            setVariationsCards([{ id: newId, attributes: matchedAttrs, images: [], sizes: defaultSize }]);
        }
    }, [creationStep, categoryAttributes, initialData, scratchData.sku]);

    const [variationsCards, setVariationsCards] = useState<Array<{
        id: string;
        attributes: Record<string, any>;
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
            } else if (initialData) {
                handleLoadFromDraft(initialData);
            } else {
                resetForm();
            }
        }
    }, [open, itemToDuplicateId, initialData]);

    const resetForm = () => {
        console.log("[MLDialog] Resetando formulário...");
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
        setEnableFlex(false);
        setIsFlexEligible(false);
        setDraftCategories([]); // Limpa categorias do draft anterior
    };

    const checkFlexEligibility = async () => {
        console.log("[FlexCheck] Triggered. Owner:", selectedOwnerId);
        if (!selectedOwnerId) return;
        setIsLoadingFlex(true);
        try {
            const res = await apiGet(`/api/ml/accounts/${selectedOwnerId}/shipping-modes`);
            console.log("[FlexCheck] Response RAW:", res);
            // Agora o backend retorna { mode: 'FLEX', status: 'in' | 'out' | 'not_found' }
            setIsFlexEligible(res?.status === 'in');
        } catch (error) {
            console.error("[FlexCheck] Error:", error);
            setIsFlexEligible(false);
        } finally {
            setIsLoadingFlex(false);
        }
    };

    useEffect(() => {
        if (open && selectedOwnerId) {
            checkFlexEligibility();
        }
    }, [open, selectedOwnerId]);

    const handleLoadFromDraft = async (data: any) => {
        resetForm(); // Limpa tudo antes de carregar o novo rascunho
        setLoadingStepData(true);
        try {
            // Mapeia o payload da extensão para o formato do formulário
            const aiData = data['AI_Optimized'];
            const title = aiData?.titles?.[0] || data['Título'] || "";
            const description = aiData?.description || data['Descrição'] || "";

            // 3. Preenchimento Automático de EAN, SKU e Condição
            const draftBrand = data['Características gerais']?.['Marca'] || data['Características 1']?.['Marca'] || data['Características']?.['Marca'] || '';
            const autoSku = generateSKU(title, draftBrand);
            const autoEan = generateEAN13();

            setScratchData(prev => ({
                ...prev,
                title: title.slice(0, 60),
                description: description,
                condition: "new",
                sku: autoSku,
                ean: autoEan,
                price: "",
                available_quantity: "1",
                images: []
            }));

            // Lógica de Mapeamento Inteligente de Categorias
            const extractedCategories = data['Categorias'];
            if (Array.isArray(extractedCategories) && extractedCategories.length > 0) {
                setDraftCategories(extractedCategories);
            }

            // NOVA LÓGICA: Se houver dados de IA para múltiplos anúncios, preenche as duplicações
            if (aiData && aiData.quantity > 1) {
                const q = aiData.quantity;
                setBatchQuantity(q);

                const newDups = Array(10).fill(null).map((_, i) => {
                    const aiTitle = aiData.titles?.[i + 1] || title;
                    const aiLongTail = aiData.longTailKeywords?.[i + 1] || "";
                    return {
                        title: aiTitle.slice(0, 60),
                        longTail: aiLongTail,
                        sku: autoSku // Usa o mesmo SKU base para todas as cópias
                    };
                });
                setDuplicationsData(newDups);

                console.log(`[MLDraft] Configurando ${q} anúncios com IA (Títulos e Caldas Longas).`);
            }

            toast({ title: "Dados importados", description: aiData ? `IA otimizou ${aiData.quantity} anúncios para você.` : "O rascunho da extensão foi carregado com sucesso." });
        } catch (err) {
            console.error("Erro ao carregar rascunho:", err);
            toast({ title: "Erro na importação", description: "Falha ao carregar os dados do rascunho.", variant: "destructive" });
        } finally {
            setLoadingStepData(false);
        }
    };

    const handleLoadItemToDuplicate = async (id: string) => {
        setLoadingStepData(true);
        try {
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
                    description: "",
                    images: item.pictures?.map((p: any) => ({ id: p.id, url: p.url })) || []
                });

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
        try {
            const domain_id = currentCategoryDetails?.settings?.catalog_domain || scratchData.category_id;

            // Converte os atributos globais para o formato da API
            const attributesPayload = Object.entries(currentAttrs).map(([id, val]) => {
                const isId = /^\d+$/.test(val);
                return isId ? { id, value_id: val } : { id, value_name: val };
            });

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
        const domain_id = currentCategoryDetails?.settings?.catalog_domain || scratchData.category_id;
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

        let domain_id = currentCategoryDetails?.settings?.catalog_domain || scratchData.category_id;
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
                    .map(([id, val]) => {
                        const attrDef = chartTechnicalSheet?.attributes?.find((a: any) => a.id === id);
                        const valueObj = attrDef?.values?.find((v: any) => String(v.id) === String(val) || v.name === val);

                        return {
                            id,
                            values: [
                                valueObj?.id
                                    ? { id: String(valueObj.id), name: valueObj.name }
                                    : { name: String(val) }
                            ]
                        };
                    }),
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
                if (!newDups[i].title) newDups[i].title = scratchData.title.slice(0, 60);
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
                <DialogContent className={cn(
                    "max-h-[90vh] overflow-y-auto rounded-3xl transition-all duration-500",
                    creationStep >= 5 ? "max-w-5xl" : "max-w-2xl"
                )}>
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

                            {/* STEP 1: TÍTULO */}
                            {creationStep === 1 && (
                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4">

                                    {/* Mercado Envios Flex (No Início como solicitado) */}
                                    {isLoadingFlex ? (
                                        <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl animate-pulse mb-2">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-10 w-10 bg-slate-200 rounded-xl" />
                                                    <div className="space-y-2">
                                                        <div className="h-3 w-32 bg-slate-200 rounded-full" />
                                                        <div className="h-2 w-24 bg-slate-100 rounded-full" />
                                                    </div>
                                                </div>
                                                <div className="w-12 h-6 bg-slate-200 rounded-full" />
                                            </div>
                                        </div>
                                    ) : isFlexEligible && (
                                        <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-2xl animate-in zoom-in-95 mb-2">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-10 w-10 bg-emerald-100 rounded-xl flex items-center justify-center">
                                                        <Rocket className="h-5 w-5 text-emerald-600" />
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <div className="flex items-center gap-1.5">
                                                            <Label className="text-xs font-black text-slate-700">Ativar Envios Flex?</Label>
                                                            <span className="text-[7px] bg-emerald-100 text-emerald-600 px-1.5 py-0.5 rounded-full font-black uppercase tracking-tighter">Disponível</span>
                                                        </div>
                                                        <p className="text-[10px] text-slate-500 font-medium italic leading-none">Entregas no mesmo dia para sua região</p>
                                                    </div>
                                                </div>
                                                <div
                                                    className={cn(
                                                        "w-12 h-6 rounded-full p-1 cursor-pointer transition-colors duration-300",
                                                        enableFlex ? "bg-emerald-500" : "bg-slate-200"
                                                    )}
                                                    onClick={() => setEnableFlex(!enableFlex)}
                                                >
                                                    <div className={cn(
                                                        "w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-300",
                                                        enableFlex ? "translate-x-6" : "translate-x-0"
                                                    )} />
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 1: Título do Anúncio</Label>
                                    <div className="space-y-1">
                                        <div className="flex justify-between items-center">
                                            <Label className="text-[10px] font-bold text-slate-400">Qual o título do produto?</Label>
                                            <span className={cn("text-[10px] font-bold", scratchData.title.length >= 60 ? "text-red-500" : "text-slate-400")}>
                                                {scratchData.title.length}/60
                                            </span>
                                        </div>
                                        <Input
                                            value={scratchData.title}
                                            onChange={(e) => setScratchData({ ...scratchData, title: e.target.value })}
                                            placeholder="Digite o título..."
                                            maxLength={60}
                                            className="h-14 rounded-2xl text-base font-bold shadow-sm"
                                        />
                                    </div>
                                    <div className="space-y-3 p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                                        <Label className="text-[10px] font-black uppercase text-slate-400">Tipo de Anúncio</Label>
                                        <div className="grid grid-cols-2 gap-3">
                                            <button
                                                onClick={() => setScratchData({ ...scratchData, listing_type_id: "gold_special" })}
                                                className={cn(
                                                    "p-3 rounded-xl border-2 transition-all flex flex-col gap-1 text-left",
                                                    scratchData.listing_type_id === "gold_special"
                                                        ? "border-primary bg-primary/5 ring-4 ring-primary/10"
                                                        : "border-white bg-white hover:border-slate-200"
                                                )}
                                            >
                                                <span className="text-[11px] font-black text-slate-900">CLÁSSICO</span>
                                                <span className="text-[9px] font-medium text-slate-500 leading-tight">Exposição média, sem parcelamento sem juros.</span>
                                            </button>
                                            <button
                                                onClick={() => setScratchData({ ...scratchData, listing_type_id: "gold_pro" })}
                                                className={cn(
                                                    "p-3 rounded-xl border-2 transition-all flex flex-col gap-1 text-left",
                                                    scratchData.listing_type_id === "gold_pro"
                                                        ? "border-primary bg-primary/5 ring-4 ring-primary/10"
                                                        : "border-white bg-white hover:border-slate-200"
                                                )}
                                            >
                                                <span className="text-[11px] font-black text-slate-900">PREMIUM</span>
                                                <span className="text-[9px] font-medium text-slate-500 leading-tight">Exposição máxima e parcelamento sem juros.</span>
                                            </button>
                                        </div>
                                    </div>

                                    <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                                        <p className="text-[10px] text-slate-500 font-medium leading-relaxed">
                                            Dica: Use palavras-chave fortes para atrair compradores. Evite usar símbolos como !! ou &&.
                                        </p>
                                    </div>
                                    <Button
                                        className="w-full h-14 rounded-2xl font-black bg-slate-900 text-white shadow-lg active:scale-[0.98] transition-all"
                                        disabled={!scratchData.title}
                                        onClick={() => {
                                            setCreationStep(2);
                                            if (rootCategories.length === 0) loadRootCategories();
                                        }}
                                    >
                                        PRÓXIMA ETAPA
                                    </Button>
                                </div>
                            )}

                            {/* STEP 2: SELEÇÃO DE CATEGORIA (MANUAL TREE) */}
                            {creationStep === 2 && (
                                <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 2: Seleção de Categoria</Label>
                                        <Button variant="ghost" size="sm" onClick={loadRootCategories} className="text-[10px] font-black uppercase text-primary">Recomeçar</Button>
                                    </div>

                                    {/* Breadcrumb */}
                                    <div className="flex flex-wrap items-center gap-2 p-3 bg-slate-50 rounded-2xl border border-slate-100">
                                        <button
                                            onClick={loadRootCategories}
                                            className={cn("text-xs font-bold transition-colors", categoryPath.length === 0 ? "text-slate-400" : "text-primary hover:underline")}
                                        >
                                            Início
                                        </button>
                                        {categoryPath.map((path, idx) => (
                                            <div key={path.id} className="flex items-center gap-2">
                                                <ChevronRight className="h-3 w-3 text-slate-300" />
                                                <button
                                                    onClick={() => loadCategory(path.id)}
                                                    className={cn(
                                                        "text-xs font-bold transition-colors",
                                                        idx === categoryPath.length - 1 ? "text-slate-900" : "text-primary hover:underline"
                                                    )}
                                                >
                                                    {path.name}
                                                </button>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Listagem de Categorias */}
                                    <div className="max-h-[350px] overflow-y-auto space-y-2 pr-2 custom-scrollbar border border-slate-50 rounded-2xl p-1">
                                        {isLoadingCategoriesList ? (
                                            <div className="flex flex-col items-center justify-center py-20 gap-3">
                                                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                                <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Carregando categorias...</p>
                                            </div>
                                        ) : (
                                            <>
                                                {(currentCategoryDetails?.children_categories || (categoryPath.length === 0 ? rootCategories : [])).map((cat: any) => (
                                                    <button
                                                        key={cat.id}
                                                        onClick={() => loadCategory(cat.id)}
                                                        className="w-full p-4 bg-white border border-slate-100 rounded-2xl flex items-center justify-between hover:border-primary/30 hover:bg-slate-50/50 transition-all group shadow-sm hover:shadow-md"
                                                    >
                                                        <div className="text-left">
                                                            <div className="text-xs font-black text-slate-700 group-hover:text-primary transition-colors">{cat.name}</div>
                                                            {cat.total_items_in_this_category !== undefined && (
                                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-tighter">
                                                                    {new Intl.NumberFormat('pt-BR').format(cat.total_items_in_this_category)} anúncios
                                                                </div>
                                                            )}
                                                        </div>
                                                        <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-primary group-hover:translate-x-1 transition-all" />
                                                    </button>
                                                ))}
                                            </>
                                        )}
                                    </div>

                                    <div className="flex gap-2 pt-2">
                                        <Button variant="ghost" onClick={() => setCreationStep(1)} className="h-14 rounded-2xl font-bold px-8">Voltar</Button>
                                        <Button
                                            className="flex-1 h-14 rounded-2xl font-black bg-slate-900 text-white shadow-lg shadow-slate-900/10 active:scale-[0.98] transition-all"
                                            disabled={!scratchData.category_id || (currentCategoryDetails?.children_categories?.length > 0) || isLoadingCategoriesList || loadingStepData}
                                            onClick={async () => {
                                                setLoadingStepData(true);
                                                try {
                                                    const attrs = await apiPost('/api/ml/category-attributes', { category_id: scratchData.category_id, owner_id: selectedOwnerId });
                                                    setCategoryAttributes(attrs || []);
                                                    setSizeGrids([]);
                                                    setSelectedGridId("");
                                                    setManualAttributes({});
                                                    setCreationStep(3);
                                                } finally {
                                                    setLoadingStepData(false);
                                                }
                                            }}
                                        >
                                            {loadingStepData ? <Loader2 className="h-5 w-5 animate-spin" /> : "PRÓXIMA ETAPA"}
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {/* STEP 3: DADOS DE VENDA */}
                            {creationStep === 3 && (
                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 3: Dados de Venda</Label>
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
                                        <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl text-blue-600 text-[10px] font-black uppercase tracking-tight">
                                            Esta categoria permite/exige variações. Estoque, fotos e código de barras serão definidos nos passos de variação específica!
                                        </div>
                                    )}
                                    <div className="flex gap-2 pt-6">
                                        <Button variant="ghost" onClick={() => setCreationStep(2)} className="h-12 rounded-xl font-bold px-8">Voltar</Button>
                                        <Button className="flex-1 h-12 rounded-xl font-black bg-slate-900 text-white shadow-lg" onClick={() => setCreationStep(4)}>PRÓXIMA ETAPA</Button>
                                    </div>
                                </div>
                            )}

                            {/* STEP 4: FICHA TÉCNICA */}
                            {creationStep === 4 && (
                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 4: Detalhes Técnicos</Label>
                                    <div className="max-h-[350px] overflow-y-auto space-y-3 pr-2 custom-scrollbar">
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
                                                a.hierarchy !== 'CHILD_PK' &&
                                                !checkTag(a, 'variation_attribute')
                                            );

                                            for (const d of DIMENSION_ATTRS) {
                                                if (!visible.some(a => a.id === d.id)) {
                                                    visible.push(d as any);
                                                }
                                            }

                                            const required = visible.filter(a => checkTag(a, 'required'));
                                            const optional = visible.filter(a => !checkTag(a, 'required'));
                                            const allVisible = [...required, ...optional];

                                            // Validação para habilitar o botão de Próximo
                                            const isComplete = required.every(attr => {
                                                const val = manualAttributes[attr.id];
                                                if (!val) return false;
                                                if (attr.value_type === 'number_unit') {
                                                    return val.value_number !== undefined && val.value_number !== null && val.value_number !== "";
                                                }
                                                if (Array.isArray(val)) return val.length > 0;
                                                return !!(val.value_name || val.value_id);
                                            });

                                            return { items: allVisible, isComplete };
                                        })().items.map(attr => (
                                            <div key={attr.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                                <Label className="text-[10px] font-black uppercase text-slate-500">
                                                    {attr.name} {(attr.tags?.required || (Array.isArray(attr.tags) && attr.tags.includes('required'))) ? "*" : ""}
                                                </Label>
                                                {attr.values && attr.values.length > 0 ? (
                                                    <AttributeSelect
                                                        placeholder={`Selecione o(a) ${attr.name.toLowerCase()}...`}
                                                        values={attr.values}
                                                        isMulti={checkTag(attr, 'multivalued')}
                                                        attributeId={attr.id}
                                                        value={
                                                            checkTag(attr, 'multivalued')
                                                                ? (Array.isArray(manualAttributes[attr.id]) ? manualAttributes[attr.id] : (manualAttributes[attr.id] ? [manualAttributes[attr.id]] : [])).map((v: any) => v.value_name)
                                                                : (Array.isArray(manualAttributes[attr.id]) ? manualAttributes[attr.id][0]?.value_name || "" : manualAttributes[attr.id]?.value_name || "")
                                                        }
                                                        disabled={manualAttributes[attr.id]?.value_name === "Não se aplica"}
                                                        onChange={(val) => {
                                                            const names = Array.isArray(val) ? val : [val];
                                                            const results = names.map(name => {
                                                                const found = attr.values?.find((v: any) => v.name === name);
                                                                return found ? { value_id: found.id, value_name: found.name } : { value_name: name };
                                                            });
                                                            setManualAttributes({
                                                                ...manualAttributes,
                                                                [attr.id]: checkTag(attr, 'multivalued') ? results : results[0]
                                                            });
                                                        }}
                                                        className="mt-1"
                                                    />
                                                ) : attr.value_type === 'number_unit' ? (
                                                    <div className="flex gap-2 mt-1">
                                                        <Input
                                                            type="number"
                                                            placeholder="Valor"
                                                            className="h-10 text-xs rounded-xl bg-white font-bold flex-1"
                                                            value={manualAttributes[attr.id]?.value_number || ""}
                                                            disabled={manualAttributes[attr.id]?.value_name === "Não se aplica"}
                                                            onChange={e => setManualAttributes({
                                                                ...manualAttributes,
                                                                [attr.id]: {
                                                                    ...manualAttributes[attr.id],
                                                                    value_number: e.target.value === "" ? "" : Number(e.target.value),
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
                                                    <div className="relative">
                                                        <Input
                                                            type={attr.value_type === 'number' ? 'number' : 'text'}
                                                            className="h-10 text-xs rounded-xl bg-white mt-1 font-bold pr-10"
                                                            value={manualAttributes[attr.id]?.value_name === "Não se aplica" ? "" : (manualAttributes[attr.id]?.value_name || "")}
                                                            disabled={manualAttributes[attr.id]?.value_name === "Não se aplica"}
                                                            onChange={e => setManualAttributes({ ...manualAttributes, [attr.id]: { value_name: e.target.value } })}
                                                            placeholder={manualAttributes[attr.id]?.value_name === "Não se aplica" ? "N/A" : `Digite ${attr.name.toLowerCase()}...`}
                                                        />
                                                    </div>
                                                )}
                                                {/* Checkbox "Não se Aplica" */}
                                                {attr.id !== 'BRAND' && attr.id !== 'MODEL' && !(attr.tags?.required || (Array.isArray(attr.tags) && attr.tags.includes('required'))) && (
                                                    <div className="flex items-center gap-2 mt-2 ml-1">
                                                        <Checkbox
                                                            id={`na-${attr.id}`}
                                                            checked={manualAttributes[attr.id]?.value_name === "Não se aplica"}
                                                            onCheckedChange={(checked) => {
                                                                if (checked) {
                                                                    setManualAttributes({ ...manualAttributes, [attr.id]: { value_name: "Não se aplica" } });
                                                                } else {
                                                                    const n = { ...manualAttributes };
                                                                    delete n[attr.id];
                                                                    setManualAttributes(n);
                                                                }
                                                            }}
                                                        />
                                                        <Label htmlFor={`na-${attr.id}`} className="text-[10px] font-black text-slate-500 cursor-pointer uppercase tracking-tighter">Não se Aplica</Label>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    <div className="flex gap-2 pt-6">
                                        <Button variant="ghost" onClick={() => setCreationStep(3)} className="h-12 rounded-xl font-bold px-8">Voltar</Button>
                                        {(() => {
                                            const required = categoryAttributes.filter(a => checkTag(a, 'required') && !checkTag(a, 'read_only') && a.hierarchy !== 'CHILD_PK' && !checkTag(a, 'variation_attribute'));
                                            const isComplete = required.every(attr => {
                                                const val = manualAttributes[attr.id];
                                                if (!val) return false;
                                                const aDef = categoryAttributes.find(x => x.id === attr.id);
                                                if (aDef?.value_type === 'number_unit') {
                                                    return val.value_number !== undefined && val.value_number !== null && val.value_number !== "";
                                                }
                                                if (Array.isArray(val)) return val.length > 0;
                                                return !!(val.value_name || val.value_id);
                                            });

                                            return (
                                                <Button
                                                    className="flex-1 h-12 rounded-xl font-black bg-slate-900 text-white shadow-lg disabled:opacity-50"
                                                    disabled={!isComplete}
                                                    onClick={async () => {
                                                        if (categoryAttributes.some(a => a.id === 'SIZE_GRID_ID')) {
                                                            setCreationStep(5);
                                                            setLoadingStepData(true);
                                                            try {
                                                                const domainId = currentCategoryDetails?.settings?.catalog_domain || currentCategoryDetails?.domain_id || scratchData.category_id;
                                                                const gridFilterAttrs = categoryAttributes
                                                                    .filter(a => checkTag(a, 'grid_template_required') || checkTag(a, 'grid_filter') || checkTag(a, 'size_grid_filter'))
                                                                    .map(a => {
                                                                        const filled = manualAttributes[a.id];
                                                                        if (!filled) return null;
                                                                        const sourceValues = Array.isArray(filled) ? filled : [filled];
                                                                        const values = sourceValues
                                                                            .map((v: any) => ({
                                                                                ...(v?.value_id ? { id: String(v.value_id) } : {}),
                                                                                ...(v?.value_name ? { name: String(v.value_name) } : {})
                                                                            }))
                                                                            .filter((v: any) => v.id || v.name);
                                                                        return values.length > 0 ? { id: a.id, values } : null;
                                                                    })
                                                                    .filter(Boolean);

                                                                console.log('[SizeGrid] Buscando guias', {
                                                                    owner_id: selectedOwnerId,
                                                                    domain_id: domainId,
                                                                    attributes: gridFilterAttrs
                                                                });

                                                                const grids = await apiPost('/api/ml/size-grids', {
                                                                    owner_id: selectedOwnerId,
                                                                    domain_id: domainId,
                                                                    attributes: gridFilterAttrs
                                                                });

                                                                const normalizedGrids = Array.isArray(grids) ? grids : [];
                                                                console.log('[SizeGrid] Guias encontradas', normalizedGrids);
                                                                setSizeGrids(normalizedGrids);
                                                                setSelectedGridId("");
                                                            } catch (error: any) {
                                                                console.error('[SizeGrid] Erro ao buscar guias', error);
                                                                setSizeGrids([]);
                                                                setSelectedGridId("");
                                                                toast({
                                                                    title: "Erro ao buscar guias de tamanhos",
                                                                    description: error?.message || "Não foi possível consultar as guias do Mercado Livre.",
                                                                    variant: "destructive"
                                                                });
                                                            } finally {
                                                                setLoadingStepData(false);
                                                            }
                                                        } else {
                                                            setCreationStep(6);
                                                        }
                                                    }}
                                                >
                                                    PRÓXIMA ETAPA
                                                </Button>
                                            );
                                        })()}
                                    </div>
                                </div>
                            )}

                            {/* STEP 5: GUIA DE TAMANHOS */}
                            {creationStep === 5 && (() => {
                                const getRowAttr = (row: any, id: string) =>
                                    row.attributes?.find((a: any) => a.id === id)?.values?.[0]?.name || '';

                                const selectedGrid = sizeGrids.find((g: any) => String(g.id) === String(selectedGridId));
                                const rows = selectedGrid?.rows || [];

                                const EXCLUDED_IDS = ['SIZE', 'FILTRABLE_SIZE'];
                                const measureCols: { id: string; label: string }[] = [];
                                if (rows.length > 0) {
                                    const seen = new Set<string>();
                                    rows[0].attributes?.forEach((a: any) => {
                                        if (!EXCLUDED_IDS.includes(a.id) && !seen.has(a.id)) {
                                            seen.add(a.id);
                                            measureCols.push({ id: a.id, label: a.label || a.name });
                                        }
                                    });
                                }

                                return (
                                    <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                        <Label className="text-base font-black uppercase tracking-widest text-slate-900">Passo 5: Guia de Tamanhos</Label>

                                        <div className="relative">
                                            {loadingStepData && (
                                                <div className="absolute inset-0 z-50 bg-white/60 backdrop-blur-[2px] flex flex-col items-center justify-center rounded-2xl gap-2 animate-in fade-in duration-300">
                                                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                                    <p className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Sincronizando com ML...</p>
                                                </div>
                                            )}

                                            <div className="flex items-center gap-2">
                                                <div className="flex-1">
                                                    <AttributeSelect
                                                        placeholder="Selecione a guia de tamanhos..."
                                                        values={sizeGrids.map((g: any) => ({
                                                            id: g.id,
                                                            name: `${g.names?.MLB || g.names?.MLA || g.id} – ${g.type === 'SPECIFIC' ? 'Personalizada' : g.type === 'BRAND' ? 'Marca' : 'Padrão'}`
                                                        }))}
                                                        value={sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.names?.MLB || sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.names?.MLA || selectedGridId || ""}
                                                        onChange={async (val) => {
                                                            const grid = sizeGrids.find((g: any) => {
                                                                const composite = `${g.names?.MLB || g.names?.MLA || g.id} – ${g.type === 'SPECIFIC' ? 'Personalizada' : g.type === 'BRAND' ? 'Marca' : 'Padrão'}`;
                                                                return composite === val || String(g.id) === String(val);
                                                            });
                                                            if (!grid) return;

                                                            const gridId = String(grid.id);
                                                            setSelectedGridId(gridId);
                                                            setManualAttributes(prev => {
                                                                const n = { ...prev };
                                                                n.SIZE_GRID_ID = { value_name: gridId };
                                                                delete n.SIZE_GRID_ROW_ID;
                                                                return n;
                                                            });

                                                            setLoadingStepData(true);
                                                            try {
                                                                console.log('[SizeGrid] Buscando detalhes da guia', gridId);
                                                                const detail = await apiGet(`/api/ml/size-grids/${encodeURIComponent(gridId)}`, {
                                                                    owner_id: selectedOwnerId
                                                                });
                                                                console.log('[SizeGrid] Detalhes da guia', detail);

                                                                if (detail && typeof detail === 'object') {
                                                                    setSizeGrids(prev => prev.map((item: any) =>
                                                                        String(item.id) === gridId ? { ...item, ...detail } : item
                                                                    ));
                                                                }
                                                            } catch (error: any) {
                                                                console.error('[SizeGrid] Erro ao buscar detalhes da guia', error);
                                                                toast({
                                                                    title: "Erro ao carregar a guia",
                                                                    description: error?.message || "A guia foi encontrada, mas não foi possível carregar os tamanhos.",
                                                                    variant: "destructive"
                                                                });
                                                            } finally {
                                                                setLoadingStepData(false);
                                                            }
                                                        }}
                                                    />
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
                                            <Button variant="ghost" onClick={() => setCreationStep(4)} className="h-12 rounded-xl font-bold px-8">Voltar</Button>
                                            <Button
                                                className="flex-1 h-12 rounded-xl font-black bg-slate-900 text-white shadow-lg"
                                                disabled={!selectedGridId && sizeGrids.length > 0}
                                                onClick={() => setCreationStep(6)}
                                            >
                                                PRÓXIMA ETAPA
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* STEP 6: VARIAÇÕES E FOTOS */}
                            {creationStep === 6 && (
                                <div className="space-y-6 animate-in fade-in slide-in-from-right-4">

                                    {hasVariations ? (
                                        <div className="space-y-8">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <Label className="text-base font-black uppercase tracking-widest text-slate-900">Passo 6: Variações (Cores e Tamanhos)</Label>
                                                    <p className="text-[10px] text-slate-500 font-medium">Crie grupos para cada cor ou estampa. Dentro deles, adicione os tamanhos disponíveis.</p>
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        const newId = Date.now().toString();
                                                        const defaultSize = selectedGridId ? [] : [{
                                                            id: newId,
                                                            sizeValue: '',
                                                            sizeValueId: '',
                                                            rowId: '',
                                                            quantity: '1',
                                                            sku: scratchData.sku, // Herda SKU base
                                                            ean: generateEAN13()  // EAN Único
                                                        }];
                                                        setVariationsCards([...variationsCards, { id: newId, attributes: {}, images: [], sizes: defaultSize }]);
                                                    }}
                                                    className="rounded-xl border-primary text-primary hover:bg-primary/5 font-black uppercase tracking-wider shadow-sm transition-all"
                                                >
                                                    + Novo Bloco (Ex: Cor)
                                                </Button>
                                            </div>

                                            {variationsCards.map((card, cIndex) => (
                                                <div key={card.id} className="p-6 border border-slate-200 bg-white rounded-3xl shadow-sm relative space-y-6">
                                                    <div className="absolute top-0 left-0 w-2 h-full bg-primary rounded-l-3xl" />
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
                                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                        {categoryAttributes
                                                            .filter(a => a.hierarchy === 'CHILD_PK' && a.id !== 'SIZE' && a.id !== 'SIZE_GRID_ROW_ID')
                                                            .map(attr => (
                                                                attr.values && attr.values.length > 0 ? (
                                                                    <div key={attr.id} className="space-y-1">
                                                                        <AttributeSelect
                                                                            label={attr.name}
                                                                            placeholder={`Selecione ${attr.name.toLowerCase()}...`}
                                                                            values={attr.values}
                                                                            isMulti={true}
                                                                            value={card.attributes[attr.id] || []}
                                                                            disabled={card.attributes[attr.id]?.[0] === "Não se aplica"}
                                                                            onChange={(val) => {
                                                                                const n = [...variationsCards];
                                                                                n[cIndex].attributes[attr.id] = Array.isArray(val) ? val : [val];
                                                                                setVariationsCards(n);
                                                                            }}
                                                                        />
                                                                        {/* Checkbox "Não se Aplica" para Variação */}
                                                                        {!(attr.tags?.required || (Array.isArray(attr.tags) && attr.tags.includes('required'))) && (
                                                                            <div className="flex items-center gap-2 mt-1 ml-0.5">
                                                                                <Checkbox
                                                                                    id={`na-var-${cIndex}-${attr.id}`}
                                                                                    checked={card.attributes[attr.id]?.[0] === "Não se aplica"}
                                                                                    onCheckedChange={(checked) => {
                                                                                        const n = [...variationsCards];
                                                                                        if (checked) {
                                                                                            n[cIndex].attributes[attr.id] = ["Não se aplica"];
                                                                                        } else {
                                                                                            delete n[cIndex].attributes[attr.id];
                                                                                        }
                                                                                        setVariationsCards(n);
                                                                                    }}
                                                                                />
                                                                                <Label htmlFor={`na-var-${cIndex}-${attr.id}`} className="text-[9px] font-black text-slate-400 cursor-pointer uppercase tracking-tighter">Não se Aplica</Label>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ) : (
                                                                    <div key={attr.id} className="space-y-1">
                                                                        <Label className="text-[10px] font-black uppercase text-slate-500">{attr.name}</Label>
                                                                        <Input
                                                                            type={attr.value_type === 'number' ? 'number' : 'text'}
                                                                            className="h-10 text-xs rounded-xl bg-white border-slate-200 font-bold"
                                                                            placeholder={card.attributes[attr.id]?.[0] === "Não se aplica" ? "N/A" : `Digite ${attr.name.toLowerCase()}...`}
                                                                            value={card.attributes[attr.id]?.[0] === "Não se aplica" ? "" : (card.attributes[attr.id]?.[0] || "")}
                                                                            disabled={card.attributes[attr.id]?.[0] === "Não se aplica"}
                                                                            onChange={e => {
                                                                                const n = [...variationsCards];
                                                                                n[cIndex].attributes[attr.id] = [e.target.value];
                                                                                setVariationsCards(n);
                                                                            }}
                                                                        />
                                                                        {/* Checkbox "Não se Aplica" para Variação */}
                                                                        {!(attr.tags?.required || (Array.isArray(attr.tags) && attr.tags.includes('required'))) && (
                                                                            <div className="flex items-center gap-2 mt-1 ml-0.5">
                                                                                <Checkbox
                                                                                    id={`na-var-input-${cIndex}-${attr.id}`}
                                                                                    checked={card.attributes[attr.id]?.[0] === "Não se aplica"}
                                                                                    onCheckedChange={(checked) => {
                                                                                        const n = [...variationsCards];
                                                                                        if (checked) {
                                                                                            n[cIndex].attributes[attr.id] = ["Não se aplica"];
                                                                                        } else {
                                                                                            delete n[cIndex].attributes[attr.id];
                                                                                        }
                                                                                        setVariationsCards(n);
                                                                                    }}
                                                                                />
                                                                                <Label htmlFor={`na-var-input-${cIndex}-${attr.id}`} className="text-[9px] font-black text-slate-400 cursor-pointer uppercase tracking-tighter">Não se Aplica</Label>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )
                                                            ))}
                                                    </div>

                                                    {/* Fotos da Variação */}
                                                    <div className="space-y-2 pt-4 border-t border-slate-100">
                                                        <Label className="text-[10px] font-black uppercase text-slate-500">Fotos desta Variação *</Label>
                                                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                                            {card.images.map((img, idx) => (
                                                                <div
                                                                    key={idx}
                                                                    draggable
                                                                    onDragStart={() => {
                                                                        setDraggedImgIdx(idx);
                                                                        setDraggedCardIdx(cIndex);
                                                                    }}
                                                                    onDragOver={(e) => e.preventDefault()}
                                                                    onDrop={() => handleImageDrop(idx, cIndex)}
                                                                    onDragEnd={() => {
                                                                        setDraggedImgIdx(null);
                                                                        setDraggedCardIdx(null);
                                                                    }}
                                                                    className={cn(
                                                                        "relative aspect-square rounded-xl border bg-white overflow-hidden group cursor-move transition-all",
                                                                        draggedImgIdx === idx && draggedCardIdx === cIndex && "opacity-50 scale-95"
                                                                    )}
                                                                >
                                                                    <div className="absolute top-0.5 left-0.5 z-10 bg-black/60 text-white text-[8px] font-black px-1.5 rounded-md h-4 flex items-center">
                                                                        #{idx + 1}
                                                                    </div>
                                                                    {img.loading ? (
                                                                        <div className="absolute inset-0 flex items-center justify-center bg-white/80">
                                                                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                                                                        </div>
                                                                    ) : (
                                                                        <>
                                                                            <img src={img.url} alt="Variation" className="h-full w-full object-cover" />
                                                                            <button
                                                                                onClick={() => {
                                                                                    const n = [...variationsCards];
                                                                                    n[cIndex].images.splice(idx, 1);
                                                                                    setVariationsCards(n);
                                                                                }}
                                                                                className="absolute top-0.5 right-0.5 p-1 bg-red-500 text-white rounded-md opacity-0 group-hover:opacity-100 transition-opacity"
                                                                            >
                                                                                <Trash2 className="h-2.5 w-2.5" />
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                </div>
                                                            ))}
                                                            {card.images.length < 10 && (
                                                                <div className="relative aspect-square rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-0.5 text-slate-400 hover:bg-white hover:border-primary transition-all cursor-pointer group">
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
                                                                                } catch (err) {
                                                                                    setVariationsCards(curr => {
                                                                                        const n = [...curr];
                                                                                        n[cIndex].images = n[cIndex].images.filter(img => img.url !== tempUrl);
                                                                                        return n;
                                                                                    });
                                                                                    toast({ title: "Erro no upload", description: "Não foi possível carregar a imagem.", variant: "destructive" });
                                                                                }
                                                                            }
                                                                            e.target.value = "";
                                                                        }}
                                                                    />
                                                                    <Plus className="h-4 w-4 text-slate-400 mb-0.5" />
                                                                    <span className="text-[7px] font-black uppercase text-center text-slate-400 leading-tight">Anexar</span>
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
                                                                (selectedGridId || categoryAttributes.some((a: any) => a.id === 'SIZE')) ? "grid-cols-2 md:grid-cols-4" : "grid-cols-1 md:grid-cols-3"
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
                                                                    <AttributeSelect
                                                                        label="Tamanho da Grid"
                                                                        placeholder="Selecione..."
                                                                        values={sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.rows?.map((r: any) => {
                                                                            const filtrableName = r.attributes?.find((a: any) => a.id === 'FILTRABLE_SIZE')?.values?.[0]?.name;
                                                                            const labelName = r.attributes?.find((a: any) => a.id === 'SIZE')?.values?.[0]?.name;
                                                                            const displayName = filtrableName ? (filtrableName !== labelName ? `${filtrableName} (${labelName})` : filtrableName) : labelName;
                                                                            return { id: r.id, name: displayName || r.id };
                                                                        }) || []}
                                                                        value={(() => {
                                                                            const row = sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.rows?.find((r: any) => String(r.id) === String(sz.rowId));
                                                                            const filtrableName = row?.attributes?.find((a: any) => a.id === 'FILTRABLE_SIZE')?.values?.[0]?.name;
                                                                            const labelName = row?.attributes?.find((a: any) => a.id === 'SIZE')?.values?.[0]?.name;
                                                                            return filtrableName ? (filtrableName !== labelName ? `${filtrableName} (${labelName})` : filtrableName) : labelName || "";
                                                                        })()}
                                                                        onChange={val => {
                                                                            const n = [...variationsCards];
                                                                            const grid = sizeGrids.find((g: any) => String(g.id) === String(selectedGridId));
                                                                            const selectedRow = grid?.rows?.find((r: any) => {
                                                                                const filtrableName = r.attributes?.find((a: any) => a.id === 'FILTRABLE_SIZE')?.values?.[0]?.name;
                                                                                const labelName = r.attributes?.find((a: any) => a.id === 'SIZE')?.values?.[0]?.name;
                                                                                const displayName = filtrableName ? (filtrableName !== labelName ? `${filtrableName} (${labelName})` : filtrableName) : labelName;
                                                                                return displayName === val || String(r.id) === val;
                                                                            });

                                                                            if (!selectedRow) return;

                                                                            const rowId = selectedRow.id;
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
                                                                    />
                                                                )}
                                                                {/* Sem guia de tamanhos: a categoria ainda pode exigir Tamanho (ex.: chapéus) — campo próprio da variação */}
                                                                {!selectedGridId && (() => {
                                                                    const sizeDef: any = categoryAttributes.find((a: any) => a.id === 'SIZE');
                                                                    if (!sizeDef) return null;
                                                                    const listId = `size-values-${card.id}-${sz.id}`;
                                                                    return (
                                                                        <div className="space-y-1">
                                                                            <Label className="text-[9px] font-bold text-slate-400 uppercase">Tamanho {checkTag(sizeDef, 'required') ? '*' : ''}</Label>
                                                                            <Input
                                                                                list={listId}
                                                                                placeholder="Ex.: Único"
                                                                                className={cn("h-10 text-xs rounded-xl font-bold bg-white", !sz.sizeValue && checkTag(sizeDef, 'required') && "border-amber-300")}
                                                                                value={sz.sizeValue}
                                                                                onChange={e => {
                                                                                    const n = [...variationsCards];
                                                                                    const typed = e.target.value;
                                                                                    const match = (sizeDef.values || []).find((v: any) => String(v.name).trim().toUpperCase() === typed.trim().toUpperCase());
                                                                                    n[cIndex].sizes[sIdx].sizeValue = typed;
                                                                                    n[cIndex].sizes[sIdx].sizeValueId = match?.id ? String(match.id) : '';
                                                                                    setVariationsCards(n);
                                                                                }}
                                                                            />
                                                                            <datalist id={listId}>
                                                                                {(sizeDef.values || []).slice(0, 200).map((v: any) => <option key={v.id} value={v.name} />)}
                                                                            </datalist>
                                                                        </div>
                                                                    );
                                                                })()}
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
                                                                    n[cIndex].sizes.push({
                                                                        id: Date.now().toString(),
                                                                        sizeValue: '',
                                                                        sizeValueId: '',
                                                                        rowId: '',
                                                                        quantity: '1',
                                                                        sku: scratchData.sku, // Herda SKU base
                                                                        ean: generateEAN13()  // EAN Único
                                                                    });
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
                                                <Label className="text-base font-black uppercase tracking-widest text-slate-900">Passo 6: Imagens</Label>
                                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                                    {scratchData.images.map((img, idx) => (
                                                        <div
                                                            key={idx}
                                                            draggable
                                                            onDragStart={() => {
                                                                setDraggedImgIdx(idx);
                                                                setDraggedCardIdx(null);
                                                            }}
                                                            onDragOver={(e) => e.preventDefault()}
                                                            onDrop={() => handleImageDrop(idx, null)}
                                                            onDragEnd={() => {
                                                                setDraggedImgIdx(null);
                                                                setDraggedCardIdx(null);
                                                            }}
                                                            className={cn(
                                                                "relative aspect-square rounded-2xl border bg-white overflow-hidden group cursor-move transition-all",
                                                                draggedImgIdx === idx && draggedCardIdx === null && "opacity-50 scale-95"
                                                            )}
                                                        >
                                                            <div className="absolute top-1 left-1 z-10 bg-black/60 text-white text-[10px] font-black px-2 py-0.5 rounded-lg h-6 flex items-center">
                                                                #{idx + 1} {idx === 0 && <span className="ml-1.5 text-[8px] text-primary">(Principal)</span>}
                                                            </div>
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

                                    {/* FLEX E GARANTIA (CONFIGURAÇÕES GLOBAIS) */}
                                    <div className="mt-10 p-8 bg-slate-50 border border-slate-200 rounded-[32px] space-y-8">
                                        <div className="flex items-center gap-3">
                                            <div className="h-10 w-10 bg-blue-100 rounded-xl flex items-center justify-center text-blue-600">
                                                <Zap className="h-5 w-5" />
                                            </div>
                                            <h4 className="text-sm font-black text-slate-800 uppercase tracking-wider">Configurações de Envio e Garantia</h4>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                            {/* Garantia (Tipo) */}
                                            <div className="space-y-2">
                                                <Label className="text-[10px] font-black uppercase text-slate-500 ml-1">Tipo de Garantia</Label>
                                                <select
                                                    value={warrantyType}
                                                    onChange={(e) => setWarrantyType(e.target.value)}
                                                    className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white font-bold text-xs outline-none focus:ring-2 focus:ring-primary/20"
                                                >
                                                    <option value="Garantia do vendedor">Garantia do vendedor</option>
                                                    <option value="Garantia de fábrica">Garantia de fábrica</option>
                                                    <option value="Sem garantia">Sem garantia</option>
                                                </select>
                                            </div>

                                            {warrantyType !== "Sem garantia" && (
                                                <div className="md:col-span-2 grid grid-cols-2 gap-4 animate-in fade-in duration-300">
                                                    <div className="space-y-2">
                                                        <Label className="text-[10px] font-black uppercase text-slate-500 ml-1">Tempo de Garantia</Label>
                                                        <Input
                                                            type="number"
                                                            placeholder="Ex: 90"
                                                            value={warrantyValue}
                                                            onChange={(e) => setWarrantyValue(e.target.value)}
                                                            className="h-11 rounded-xl border-slate-200 font-black text-sm"
                                                        />
                                                    </div>
                                                    <div className="space-y-2">
                                                        <Label className="text-[10px] font-black uppercase text-slate-500 ml-1">Unidade</Label>
                                                        <select
                                                            value={warrantyUnit}
                                                            onChange={(e) => setWarrantyUnit(e.target.value)}
                                                            className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white font-bold text-xs outline-none focus:ring-2 focus:ring-primary/20"
                                                        >
                                                            <option value="dias">dias</option>
                                                            <option value="meses">meses</option>
                                                            <option value="anos">anos</option>
                                                        </select>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Descrição Global (Fora do ternary para aparecer sempre no Passo 6) */}
                                    <div className="space-y-2 mt-8 pt-6 border-t border-slate-100">
                                        <div className="flex items-center gap-2 mb-1">
                                            <Label className="text-xs font-black uppercase text-slate-700 tracking-widest">Descrição Textual do Produto</Label>
                                            <span className="text-[8px] bg-slate-100 text-slate-400 px-1.5 py-0.5 rounded-full font-bold">ÚNICA PARA TODAS</span>
                                        </div>
                                        <textarea
                                            rows={10}
                                            value={scratchData.description}
                                            onChange={(e) => setScratchData({ ...scratchData, description: e.target.value })}
                                            className="w-full p-4 rounded-2xl border border-slate-200 text-xs font-semibold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all bg-slate-50/30"
                                            placeholder="Descreva os detalhes do produto que aparecerão em todas as variações..."
                                        />
                                    </div>

                                    {/* ESCALAMENTO PROFISSIONAL (LONG TAIL) */}
                                    <div className="mt-12 pt-10 border-t border-slate-100">
                                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-10">
                                            <div className="flex items-center gap-4">
                                                <div className="h-14 w-14 bg-primary/10 rounded-2xl flex items-center justify-center text-primary shadow-inner">
                                                    <Copy className="h-7 w-7" />
                                                </div>
                                                <div>
                                                    <h4 className="text-lg font-black text-slate-900 tracking-tight leading-none mb-1">Escalamento Profissional</h4>
                                                    <p className="text-xs text-slate-500 font-medium">Domine o mercado criando variações estratégicas do seu anúncio.</p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1 bg-slate-100/80 p-1.5 rounded-[20px] border border-slate-200/50">
                                                {[1, 2, 3, 5, 10].map(q => (
                                                    <button
                                                        key={q}
                                                        type="button"
                                                        onClick={() => handleSetBatchQuantity(q)}
                                                        className={cn(
                                                            "px-5 py-2.5 rounded-2xl text-xs font-black transition-all duration-300",
                                                            batchQuantity === q
                                                                ? "bg-white text-primary shadow-[0_4px_12px_-2px_rgba(0,0,0,0.08)] scale-105"
                                                                : "text-slate-400 hover:text-slate-600 hover:bg-white/50"
                                                        )}
                                                    >
                                                        {q === 1 ? 'Nenhum' : `${q} Anúncios`}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {batchQuantity > 1 && (
                                            <div className="grid grid-cols-1 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
                                                {Array.from({ length: batchQuantity - 1 }).map((_, idx) => (
                                                    <div key={idx} className="group relative bg-white border border-slate-200 rounded-[32px] p-8 shadow-sm hover:shadow-xl hover:border-primary/20 transition-all duration-500 overflow-hidden">
                                                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-slate-100 group-hover:bg-primary transition-colors" />

                                                        <div className="flex items-center justify-between mb-8">
                                                            <div className="flex items-center gap-3">
                                                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-white text-[10px] font-black shadow-lg">
                                                                    {idx + 2}
                                                                </span>
                                                                <span className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">Cópia Estratégica</span>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
                                                            <div className="xl:col-span-12 space-y-2">
                                                                <Label className="text-xs font-black text-slate-500 uppercase tracking-wider ml-1">Título do Anúncio {idx + 2}</Label>
                                                                <div className="relative">
                                                                    <Input
                                                                        value={duplicationsData[idx]?.title || ""}
                                                                        maxLength={60}
                                                                        onChange={e => {
                                                                            const n = [...duplicationsData];
                                                                            n[idx] = { ...n[idx], title: e.target.value.slice(0, 60) };
                                                                            setDuplicationsData(n);
                                                                        }}
                                                                        placeholder={scratchData.title ? scratchData.title.slice(0, 60) : "Ex: Título chamativo..."}
                                                                        className="h-16 text-sm rounded-2xl font-black border-slate-200 bg-slate-50/30 focus:bg-white focus:ring-4 focus:ring-primary/10 transition-all px-6"
                                                                    />
                                                                    <div className="absolute right-6 top-1/2 -translate-y-1/2 flex items-center gap-2">
                                                                        <span className={cn(
                                                                            "text-[10px] font-black px-2 py-1 rounded-md",
                                                                            (duplicationsData[idx]?.title || "").length >= 55 ? "text-orange-500 bg-orange-50" : "text-slate-300 bg-slate-50"
                                                                        )}>
                                                                            {(duplicationsData[idx]?.title || "").length}/60
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            <div className="xl:col-span-8 space-y-2">
                                                                <Label className="text-[10px] font-black text-slate-400 uppercase tracking-wider ml-1">Calda Longa (Marca ou Linha)</Label>
                                                                <Input
                                                                    value={duplicationsData[idx]?.longTail || ""}
                                                                    onChange={e => {
                                                                        const n = [...duplicationsData];
                                                                        n[idx] = { ...n[idx], longTail: e.target.value };
                                                                        setDuplicationsData(n);
                                                                    }}
                                                                    placeholder="Ex: Nike Air Max / Linha Premium"
                                                                    className="h-14 text-xs rounded-2xl font-bold border-slate-200 bg-white"
                                                                />
                                                            </div>

                                                            <div className="xl:col-span-4 space-y-2">
                                                                <Label className="text-[10px] font-black text-slate-400 uppercase tracking-wider ml-1">SKU Customizado</Label>
                                                                <Input
                                                                    value={duplicationsData[idx]?.sku || ""}
                                                                    onChange={e => {
                                                                        const n = [...duplicationsData];
                                                                        n[idx] = { ...n[idx], sku: e.target.value };
                                                                        setDuplicationsData(n);
                                                                    }}
                                                                    placeholder="SKU-PERSONALIZADO"
                                                                    className="h-14 text-xs rounded-2xl font-bold border-slate-200 bg-white"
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
                            {creationStep === 6 && (
                                <Button
                                    variant="outline"
                                    onClick={() => setCreationStep(categoryAttributes.some(a => a.id === 'SIZE_GRID_ID') ? 5 : 4)}
                                    className="rounded-xl font-bold border-slate-200"
                                >
                                    Voltar
                                </Button>
                            )}
                        </div>

                        {creationStep === 6 && (
                            <div className="flex-1 flex gap-2">
                                <Button
                                    disabled={isSubmitting || !scratchData.title || !scratchData.price}
                                    onClick={async () => {
                                        // Tamanho obrigatório na categoria: cada variação precisa ter (da guia ou digitado).
                                        const sizeDef: any = categoryAttributes.find((a: any) => a.id === 'SIZE');
                                        if (hasVariations && sizeDef && checkTag(sizeDef, 'required') && !manualAttributes['SIZE']) {
                                            const missing = variationsCards.flatMap((c: any) => c.sizes).filter((sz: any) => !String(sz.sizeValue || '').trim() && !sz.sizeValueId);
                                            if (missing.length > 0) {
                                                toast({ title: "Falta o Tamanho", description: selectedGridId ? "Escolha o tamanho da guia em todas as variações." : "Preencha o campo Tamanho em todas as variações (ex.: Único).", variant: "destructive" });
                                                return;
                                            }
                                        }
                                        setIsSubmitting(true);
                                        try {
                                            const globalAttributes = Object.entries(manualAttributes)
                                                .flatMap(([id, val]: [string, any]) => {
                                                    const attr = categoryAttributes.find(a => a.id === id);

                                                    // Se for array (multi-valorado)
                                                    if (Array.isArray(val)) {
                                                        return val.map(v => {
                                                            const isNA = v.value_name === "Não se aplica";
                                                            return {
                                                                id,
                                                                value_id: isNA ? "-1" : (v.value_id ? String(v.value_id) : undefined),
                                                                value_name: isNA ? null : v.value_name
                                                            };
                                                        });
                                                    }

                                                    if (attr?.value_type === 'number_unit' || (val.value_number !== undefined && attr?.value_type !== 'number')) {
                                                        const num = Number(val.value_number);
                                                        if (isNaN(num) || (num === 0 && !id.includes('PACKAGE_'))) return [];
                                                        
                                                        // Só adiciona unidade se for do tipo number_unit. As medidas do pacote são
                                                        // acrescentadas pelo painel quando a categoria não as traz: também levam unidade.
                                                        if (attr?.value_type === 'number_unit' || id.startsWith('SELLER_PACKAGE_')) {
                                                            let unit = val.value_unit || attr?.default_unit || (id.includes('WEIGHT') ? 'g' : 'cm');
                                                            return [{ id, value_name: `${num} ${unit}` }];
                                                        }
                                                        
                                                        // Se for apenas number (como UNITS_PER_PACK), manda apenas o número como string
                                                        return [{ id, value_name: String(num) }];
                                                    }

                                                    if (!val.value_id && !val.value_name) return [];
                                                    const isNA = val.value_name === "Não se aplica";
                                                    return [{
                                                        id,
                                                        value_id: isNA ? "-1" : (val.value_id ? String(val.value_id) : undefined),
                                                        value_name: isNA ? null : val.value_name
                                                    }];
                                                });

                                            // Montar sale_terms
                                            const saleTerms = [];
                                            if (warrantyType !== "Sem garantia") {
                                                saleTerms.push({ id: "WARRANTY_TYPE", value_name: warrantyType });
                                                if (warrantyValue) {
                                                    saleTerms.push({ id: "WARRANTY_TIME", value_name: `${warrantyValue} ${warrantyUnit}` });
                                                }
                                            }

                                            // Montar shipping
                                            const shipping: any = {
                                                mode: "me2",
                                                local_pick_up: false,
                                                free_shipping: false
                                            };
                                            if (enableFlex) {
                                                shipping.tags = ["self_service_onboarding"]; // Tag para Flex
                                            }

                                            const payloadData: any = {
                                                family_name: scratchData.title,
                                                category_id: scratchData.category_id,
                                                price: Number(scratchData.price),
                                                condition: scratchData.condition,
                                                currency_id: "BRL",
                                                listing_type_id: scratchData.listing_type_id,
                                                description_text: scratchData.description,
                                                sale_terms: saleTerms,
                                                shipping: shipping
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
                                                    // Mantemos SALE_FORMAT e UNITS_PER_PACK no global por segurança
                                                    const isVariationAttr = ca && checkTag(ca, 'allow_variations') && !['SALE_FORMAT', 'UNITS_PER_PACK'].includes(a.id);
                                                    return !isVariationAttr && !['SIZE', 'COLOR', 'SIZE_GRID_ID', 'SIZE_GRID_ROW_ID'].includes(a.id);
                                                });

                                                payloadData.variations = variationsCards.flatMap(card => {
                                                    const gridId = manualAttributes['SIZE_GRID_ID']?.value_id || manualAttributes['SIZE_GRID_ID']?.value_name;
                                                    const saleAttributes = getVariationSaleAttributes(card.attributes, categoryAttributes, globalAttributes);
                                                    return card.sizes.flatMap(sz => {
                                                        const baseComb = categoryAttributes
                                                            .filter(a => checkTag(a, 'allow_variations') && a.id !== 'SIZE' && !['SALE_FORMAT', 'UNITS_PER_PACK'].includes(a.id))
                                                            .map(attr => {
                                                                const valArray = card.attributes[attr.id];
                                                                // Se for array (multi-select), pegamos o primeiro por enquanto no flatMap principal
                                                                // MAS vamos expandir isso agora para criar todas as combinações
                                                                return { attr, values: Array.isArray(valArray) ? valArray : (valArray ? [valArray] : []) };
                                                            });

                                                        // Função para gerar combinações cartesianas de atributos
                                                        const generateCombinations = (attrs: any[]): any[][] => {
                                                            if (attrs.length === 0) return [[]];
                                                            const [first, ...rest] = attrs;
                                                            const restCombs = generateCombinations(rest);
                                                            return first.values.flatMap((v: string) =>
                                                                restCombs.map(c => [
                                                                    {
                                                                        id: first.attr.id,
                                                                        value_id: v === "Não se aplica" ? "-1" : (first.attr.values?.find((av: any) => av.name === v)?.id ? String(first.attr.values.find((av: any) => av.name === v).id) : undefined),
                                                                        value_name: v === "Não se aplica" ? null : v
                                                                    },
                                                                    ...c
                                                                ])
                                                            );
                                                        };

                                                        const allAttrCombs = generateCombinations(baseComb);

                                                        return allAttrCombs.flatMap(attrComb => {
                                                            const finalComb = [...attrComb];
                                                            if (sz.sizeValue || sz.sizeValueId) {
                                                                finalComb.push({ id: 'SIZE', value_id: sz.sizeValueId || undefined, value_name: sz.sizeValue });
                                                            }

                                                            return {
                                                                price: Number(scratchData.price),
                                                                available_quantity: Math.max(1, Number(sz.quantity || 1)),
                                                                attribute_combinations: finalComb,
                                                                attributes: [
                                                                    ...(sz.sku ? [{ id: 'SELLER_SKU', value_name: sz.sku }] : []),
                                                                    ...(sz.ean ? [{ id: 'GTIN', value_name: sz.ean }] : []),
                                                                    ...(sz.rowId ? [{ id: 'SIZE_GRID_ROW_ID', value_id: String(sz.rowId), value_name: String(sz.rowId) }] : []),
                                                                    ...(gridId ? [{ id: 'SIZE_GRID_ID', value_id: String(gridId), value_name: String(gridId) }] : []),
                                                                    ...saleAttributes,
                                                                    // Lógica de Herança: Pega do card (Passo 6) ou fallback para manualAttributes (Passo 4)
                                                                    ...categoryAttributes
                                                                        .filter(a => {
                                                                            const isInComb = finalComb.some(c => c.id === a.id);
                                                                            const isSystemAttr = ['SIZE', 'COLOR', 'SELLER_SKU', 'GTIN', 'SIZE_GRID_ID', 'SIZE_GRID_ROW_ID', 'SALE_FORMAT', 'UNITS_PER_PACK'].includes(a.id);
                                                                            return checkTag(a, 'variation_attribute') && !isInComb && !isSystemAttr;
                                                                        })
                                                                        .flatMap(attr => {
                                                                            const val = card.attributes[attr.id] || manualAttributes[attr.id];
                                                                            if (!val) return [];
                                                                            const names = Array.isArray(val) ? val : [val];
                                                                            return names.map(v => {
                                                                                // Se vier como string (comum no Passo 6), normalizamos para objeto
                                                                                const vObj = typeof v === 'string' ? { value_name: v } : v;
                                                                                
                                                                                if (!vObj.value_id && !vObj.value_name && vObj.value_number === undefined) return null;
                                                                                const isNA = vObj.value_name === "Não se aplica";

                                                                                if (attr.value_type === 'number_unit' || attr.value_type === 'number' || vObj.value_number !== undefined) {
                                                                                    const num = Number(vObj.value_number !== undefined ? vObj.value_number : vObj.value_name);
                                                                                    if (isNaN(num)) return null;

                                                                                    if (attr.value_type === 'number_unit') {
                                                                                        const unit = vObj.value_unit || attr.default_unit || (attr.id.includes('WEIGHT') ? 'g' : 'cm');
                                                                                        return { id: attr.id, value_name: `${num} ${unit}` };
                                                                                    }
                                                                                    
                                                                                    // Para tipo 'number' ou fallback, apenas o número
                                                                                    return { id: attr.id, value_name: String(num) };
                                                                                }

                                                                                // Tenta recuperar o value_id caso tenha vindo apenas o nome
                                                                                let finalValueId = vObj.value_id;
                                                                                if (!finalValueId && vObj.value_name && attr.values) {
                                                                                    const found = attr.values.find((av: any) => av.name === vObj.value_name);
                                                                                    if (found) finalValueId = found.id;
                                                                                }

                                                                                return {
                                                                                    id: attr.id,
                                                                                    value_id: isNA ? "-1" : (finalValueId ? String(finalValueId) : undefined),
                                                                                    value_name: isNA ? null : vObj.value_name
                                                                                };
                                                                            }).filter(Boolean);
                                                                        })
                                                                ],
                                                                picture_ids: card.images.filter(i => !i.loading && i.id).map(i => i.id)
                                                            };
                                                        });
                                                    });
                                                });
                                                // O que foi preenchido na ficha (passo 4) e saiu dos atributos gerais (ex.: Tamanho,
                                                // medidas do pacote) vai para cada variação; o que a variação já tem prevalece.
                                                const keptIds = new Set((payloadData.attributes || []).map((a: any) => a.id));
                                                const droppedFromSheet = globalAttributes.filter((a: any) => !keptIds.has(a.id));
                                                const isAxisAttr = (id: string) => id === 'SIZE' || id === 'COLOR' || checkTag(categoryAttributes.find(ca => ca.id === id), 'allow_variations');
                                                payloadData.variations = payloadData.variations.map((v: any) => carrySheetAttributesToVariation(v, droppedFromSheet, isAxisAttr));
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
                                                        custom_sku: d.sku || scratchData.sku,
                                                        description_text: scratchData.description
                                                    }))
                                                } : null
                                            };

                                            const resp = await apiPost('/api/ml/listings/create-zero', payload);
                                            if (resp.success) {
                                                const allSuccess = Array.isArray(resp.results) ? resp.results.every((r: any) => r.success !== false) : true;

                                                if (resp.persistence_pending) {
                                                    toast({
                                                        title: "Publicado!",
                                                        description: resp.message || "O anúncio foi publicado e será exibido no painel em instantes."
                                                    });
                                                } else if (allSuccess) {
                                                    toast({
                                                        title: "Publicado!",
                                                        description: batchQuantity > 1 ? `Criado e escalado para ${batchQuantity} anúncios.` : "Anúncio publicado no Mercado Livre."
                                                    });
                                                } else {
                                                    const successCount = Array.isArray(resp.results) ? resp.results.filter((r: any) => r.success !== false).length : 0;
                                                    toast({
                                                        title: "Publicação Parcial",
                                                        description: `${successCount} anúncios criados, mas alguns falharam. Verifique os detalhes.`,
                                                        variant: "destructive"
                                                    });
                                                }

                                                // Prepara a lista de itens para o modal de sucesso
                                                const items: any[] = [];

                                                if (Array.isArray(resp.results)) {
                                                    resp.results.forEach((r: any) => {
                                                        items.push({
                                                            mlb: r.item_id,
                                                            permalink: r.permalink || "",
                                                            title: r.title || scratchData.title,
                                                            success: r.success !== false,
                                                            errors: (() => {
                                                                const err = r.error;
                                                                if (!err) return [];

                                                                // Procura por 'cause' em vários níveis
                                                                const causeArr = err.cause || err.error?.cause || err.details?.cause || err.details;

                                                                if (Array.isArray(causeArr)) {
                                                                    return causeArr
                                                                        .filter((c: any) => c.type === 'error' || !c.type) // Apenas erros ou sem tipo definido
                                                                        .map((c: any) => getMLErrorDetails(c.cause_id || c.id, c.message || c.error));
                                                                }

                                                                if (typeof err === 'string') return [getMLErrorDetails(0, err)];
                                                                return [getMLErrorDetails(0, err.message || "Erro desconhecido")];
                                                            })()
                                                        });
                                                    });
                                                } else {
                                                    if (resp.item_id) {
                                                        items.push({ mlb: resp.item_id, permalink: resp.permalink || "", title: scratchData.title, success: true });
                                                    }
                                                }

                                                setSuccessData({ items });
                                                setSuccessDialogOpen(true);
                                                // onOpenChange(false); // REMOVIDO PARA PERMITIR VOLTAR E REVISAR
                                                if (onSuccess) onSuccess();
                                            }
                                        } catch (e: any) {
                                            const errorData = e.data;
                                            let errorMessage = e.message;

                                            // Tenta extrair causas de vários níveis possíveis
                                            const rawCause = errorData?.cause || errorData?.error?.cause || errorData?.details?.cause || errorData?.details;

                                            if (Array.isArray(rawCause)) {
                                                const messages = rawCause
                                                    .map((c: any) => c.message || c.error || (typeof c === 'string' ? c : null))
                                                    .filter(Boolean);

                                                if (messages.length > 0) {
                                                    // Remove duplicados e junta
                                                    errorMessage = Array.from(new Set(messages)).join(' | ');
                                                }
                                            } else if (errorData?.details?.message || errorData?.message || errorData?.error) {
                                                errorMessage = errorData.details?.message || errorData.message || (typeof errorData.error === 'string' ? errorData.error : errorMessage);
                                            }

                                            toast({
                                                title: "Erro na Publicação",
                                                description: errorMessage,
                                                variant: "destructive",
                                                duration: 10000 // Aumentado para dar tempo de ler múltiplos erros
                                            });
                                        } finally {
                                            setIsSubmitting(false);
                                        }
                                    }}
                                    className="flex-1 bg-slate-900 text-white font-black rounded-2xl h-16 text-lg shadow-xl active:scale-95 hover:bg-slate-800 transition-all w-full font-sans"
                                >
                                    {isSubmitting ? <Loader2 className="h-6 w-6 animate-spin" /> : "FINALIZAR E PUBLICAR AGORA"}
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

                                {!item.success && item.errors && item.errors.length > 0 && (
                                    <div className="space-y-2">
                                        {item.errors.map((err: any, eIdx: number) => (
                                            <div key={eIdx} className="p-3 bg-red-100/50 rounded-xl border border-red-200/50 space-y-1">
                                                <div className="flex items-start gap-2">
                                                    <div className="h-4 w-4 rounded-full bg-red-500 flex items-center justify-center flex-shrink-0 mt-0.5">
                                                        <span className="text-[10px] text-white font-bold">!</span>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <p className="text-[11px] text-red-700 font-black leading-tight">
                                                            {err.description}
                                                        </p>
                                                        <div className="flex flex-col gap-1">
                                                            <span className="text-[9px] text-red-500 font-bold uppercase tracking-wider">Possível Solução:</span>
                                                            <p className="text-[10px] text-slate-600 font-medium leading-normal bg-white/50 p-1.5 rounded-lg border border-red-100">
                                                                {err.solution}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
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

                    <DialogFooter className="p-6 border-t bg-slate-50/50 flex flex-col gap-2">
                        <Button
                            onClick={() => {
                                setSuccessDialogOpen(false);
                                onOpenChange(false);
                            }}
                            className="w-full h-12 rounded-2xl font-black bg-slate-900 text-white shadow-lg active:scale-95 transition-all"
                        >
                            FECHAR E VOLTAR AO PAINEL
                        </Button>
                        <Button
                            variant="ghost"
                            onClick={() => setSuccessDialogOpen(false)}
                            className="w-full h-12 rounded-2xl font-bold text-slate-500"
                        >
                            VOLTAR E REVISAR ANÚNCIO
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
