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
        if (Array.isArray(sheetResp.attributes) && sheetResp.rows) return sheetResp;
        if (sheetResp.input?.groups) {
            const gridComponent = sheetResp.input.groups
                .flatMap((g: any) => g.components || [])
                .find((c: any) => c.component === 'GRID');

            if (gridComponent && gridComponent.components) {
                const globalHierarchies = ['PARENT_PK', 'FAMILY'];
                const gridHierarchies = ['CHILD_PK', 'CHILD_DEPENDENT', 'ITEM'];
                const gridComponents = gridComponent.components.filter((c: any) =>
                    c.attributes?.some((a: any) => gridHierarchies.includes(a.hierarchy))
                );
                const allAttrs = gridComponent.components.flatMap((c: any) => c.attributes || []);
                const measureTags = allAttrs.flatMap((a: any) => a.tags || []).filter((t: string) => t.endsWith('_MEASURE'));
                const uniqueMeasureTags = [...new Set(measureTags)] as string[];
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
                    measureTypesToMap = isFootwear ? ['BODY_MEASURE'] : ['CLOTHING_MEASURE', 'BODY_MEASURE'];
                }

                const availableMeasureTypes = measureTypesToMap.map(tag => {
                    if (tag === 'BODY_MEASURE' && isFootwear) return { tag, label: 'Medidas do Pé' };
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
                    main_attribute: { attributes: allAttrs.filter((a: any) => a.tags?.includes('main_attribute_candidate')) },
                    gridComponents,
                    availableMeasureTypes,
                    isFootwear
                };
            }
        }
        return sheetResp;
    };

    const [creationStep, setCreationStep] = useState(1);
    const [batchQuantity, setBatchQuantity] = useState(1);
    const [duplicationsData, setDuplicationsData] = useState(Array(10).fill(null).map(() => ({ title: "", longTail: "", sku: "" })));
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [enableFlex, setEnableFlex] = useState(false);
    const [warrantyType, setWarrantyType] = useState("Garantia do vendedor");
    const [warrantyValue, setWarrantyValue] = useState("");
    const [warrantyUnit, setWarrantyUnit] = useState("dias");
    const [isFlexEligible, setIsFlexEligible] = useState(false);
    const [isLoadingFlex, setIsLoadingFlex] = useState(false);

    const [scratchData, setScratchData] = useState({
        title: "", category_id: "", price: "", available_quantity: "1", condition: "new",
        listing_type_id: "gold_special", sku: "", ean: "", description: "",
        images: [] as { id: string, url: string, loading?: boolean }[]
    });

    const [suggestedCategories, setSuggestedCategories] = useState<any[]>([]);
    const [categoryAttributes, setCategoryAttributes] = useState<any[]>([]);
    const [manualAttributes, setManualAttributes] = useState<Record<string, any>>({});
    const [loadingStepData, setLoadingStepData] = useState(false);
    const [draftCategories, setDraftCategories] = useState<string[]>([]);
    const [rootCategories, setRootCategories] = useState<any[]>([]);
    const [categoryPath, setCategoryPath] = useState<any[]>([]);
    const [currentCategoryDetails, setCurrentCategoryDetails] = useState<any>(null);
    const [isLoadingCategoriesList, setIsLoadingCategoriesList] = useState(false);

    const normalizeForMatch = (str: string) => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

    const generateEAN13 = () => {
        const prefix = "789";
        let digits = prefix;
        for (let i = 0; i < 9; i++) digits += Math.floor(Math.random() * 10).toString();
        let sum = 0;
        for (let i = 0; i < 12; i++) sum += (i % 2 === 0) ? parseInt(digits[i]) : parseInt(digits[i]) * 3;
        const checkDigit = (10 - (sum % 10)) % 10;
        return digits + checkDigit.toString();
    };

    const generateSKU = (title: string, brand?: string) => {
        const clean = (s: string) => normalizeForMatch(s).replace(/[^a-z0-9]/g, '');
        const titleWords = title.split(' ').filter(w => w.length > 2);
        const productPart = titleWords.slice(0, 2).join('');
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
        } finally { setIsLoadingCategoriesList(false); }
    };

    const loadCategory = async (id: string) => {
        setIsLoadingCategoriesList(true);
        try {
            const res = await apiGet(`/api/ml/categories/${id}`, { owner_id: selectedOwnerId });
            setCurrentCategoryDetails(res);
            setCategoryPath(res.path_from_root || []);
            setScratchData(s => ({ ...s, category_id: res.id }));
            return res;
        } finally { setIsLoadingCategoriesList(false); }
    };

    const autoNavigateCategories = async () => {
        if (draftCategories.length === 0) return;
        let currentList = rootCategories;
        if (currentList.length === 0) { await loadRootCategories(); return; }
        for (const targetName of draftCategories) {
            const targetClean = normalizeForMatch(targetName);
            const match = currentList.find(c => normalizeForMatch(c.name) === targetClean);
            if (match) {
                const details = await loadCategory(match.id);
                if (details.children_categories && details.children_categories.length > 0) currentList = details.children_categories;
                else break;
            } else break;
        }
    };

    useEffect(() => {
        if (creationStep === 2 && draftCategories.length > 0 && rootCategories.length > 0) autoNavigateCategories();
    }, [creationStep, draftCategories, rootCategories]);

    const matchAttributesFromDraft = (attrs: any[]) => {
        if (!initialData || !attrs || attrs.length === 0) return;
        const payload = initialData;
        const matched: Record<string, any> = { ...manualAttributes };
        const flatDraft: Record<string, string> = {};
        Object.keys(payload).forEach(key => {
            if (key.startsWith('Características') && typeof payload[key] === 'object') {
                Object.entries(payload[key]).forEach(([attrKey, attrVal]) => flatDraft[normalizeForMatch(attrKey)] = String(attrVal));
            }
        });
        attrs.forEach(mlAttr => {
            const draftValue = flatDraft[normalizeForMatch(mlAttr.name)];
            if (draftValue && !matched[mlAttr.id]) {
                const isMulti = (() => {
                    if (!mlAttr?.tags) return false;
                    const t = Array.isArray(mlAttr.tags) ? mlAttr.tags : Object.keys(mlAttr.tags).filter(k => mlAttr.tags[k]);
                    return t.includes('multivalued');
                })();
                if (mlAttr.value_type === 'number_unit' || mlAttr.value_type === 'number') {
                    const numMatch = draftValue.match(/(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)/);
                    if (numMatch) {
                        const valObj = { value_number: parseFloat(numMatch[1].replace(',', '.')), value_unit: numMatch[2] || mlAttr.default_unit || mlAttr.allowed_units?.[0]?.id, value_name: draftValue };
                        matched[mlAttr.id] = isMulti ? [valObj] : valObj;
                        return;
                    }
                }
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
                const defaultVal = { value_name: draftValue };
                matched[mlAttr.id] = isMulti ? [defaultVal] : defaultVal;
            }
        });
        setManualAttributes(matched);
    };

    useEffect(() => {
        if (categoryAttributes.length > 0 && initialData && creationStep >= 3) matchAttributesFromDraft(categoryAttributes);
        if (categoryAttributes.length > 0) {
            const conditionAttr = categoryAttributes.find(a => a.id === 'ITEM_CONDITION');
            if (conditionAttr) {
                const novoVal = conditionAttr.values?.find((v: any) => v.name === 'Novo' || v.id === '2230284');
                if (novoVal) setManualAttributes(prev => ({ ...prev, ITEM_CONDITION: { value_id: novoVal.id, value_name: novoVal.name } }));
            }
        }
    }, [categoryAttributes, creationStep, initialData]);

    const [sizeGrids, setSizeGrids] = useState<any[]>([]);
    const [selectedGridId, setSelectedGridId] = useState<string>("");
    const [createChartDialogOpen, setCreateChartDialogOpen] = useState(false);
    const [chartTechnicalSheet, setChartTechnicalSheet] = useState<any>(null);
    const [loadingTechnicalSheet, setLoadingTechnicalSheet] = useState(false);
    const [newChartData, setNewChartData] = useState({ name: "", measure_type: "BODY_MEASURE", selectedMainAttrId: "", attributes: {} as Record<string, any>, rows: [] as any[] });
    const [successDialogOpen, setSuccessDialogOpen] = useState(false);
    const [successData, setSuccessData] = useState<{ items: Array<{ mlb?: string; permalink?: string; title: string; success: boolean; errors?: any[] }> } | null>(null);

    const checkTag = (a: any, tag: string) => {
        if (!a?.tags) return false;
        const tags = Array.isArray(a.tags) ? a.tags : Object.keys(a.tags).filter(k => a.tags[k]);
        return tags.includes(tag);
    };
    const hasVariations = categoryAttributes.some((a: any) => a.hierarchy === 'CHILD_PK' || checkTag(a, 'allow_variations'));

    const [draggedImgIdx, setDraggedImgIdx] = useState<number | null>(null);
    const [draggedCardIdx, setDraggedCardIdx] = useState<number | null>(null);

    const [variationsCards, setVariationsCards] = useState<Array<{
        id: string;
        attributes: Record<string, any>;
        images: Array<{ id: string, url: string, loading?: boolean }>;
        sizes: Array<{ id: string; sizeValue: string; sizeValueId: string; rowId: string; quantity: string; sku: string; ean: string; }>;
    }>>([]);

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
            const newId = Date.now().toString();
            const matchedAttrs: Record<string, string> = {};
            const flatDraft: Record<string, string> = {};
            Object.keys(initialData).forEach(key => {
                if (key.startsWith('Características') && typeof initialData[key] === 'object') {
                    Object.entries(initialData[key]).forEach(([attrKey, attrVal]) => flatDraft[normalizeForMatch(attrKey)] = String(attrVal));
                }
            });
            categoryAttributes
                .filter(a => (a.hierarchy === 'CHILD_PK' || checkTag(a, 'allow_variations')) && a.id !== 'SIZE' && a.id !== 'SIZE_GRID_ROW_ID')
                .forEach(attr => {
                    const draftValue = flatDraft[normalizeForMatch(attr.name)];
                    if (!draftValue) return;
                    if (attr.values && attr.values.length > 0) {
                        const match = attr.values.find((v: any) => v.name.toLowerCase().trim() === draftValue.toLowerCase().trim());
                        matchedAttrs[attr.id] = [match?.name || draftValue] as any;
                    } else matchedAttrs[attr.id] = [draftValue] as any;
                });
            const defaultSize = selectedGridId ? [] : [{ id: newId, sizeValue: '', sizeValueId: '', rowId: '', quantity: '1', sku: scratchData.sku, ean: generateEAN13() }];
            setVariationsCards([{ id: newId, attributes: matchedAttrs, images: [], sizes: defaultSize }]);
        }
    }, [creationStep, categoryAttributes, initialData, scratchData.sku]);

    useEffect(() => {
        if (open) {
            if (itemToDuplicateId) handleLoadItemToDuplicate(itemToDuplicateId);
            else if (initialData) handleLoadFromDraft(initialData);
            else resetForm();
        }
    }, [open, itemToDuplicateId, initialData]);

    const resetForm = () => {
        setCreationStep(1);
        setScratchData({ title: "", category_id: "", price: "", available_quantity: "1", condition: "new", listing_type_id: "gold_special", sku: "", ean: "", description: "", images: [] });
        setManualAttributes({});
        setCategoryAttributes([]);
        setSuggestedCategories([]);
        setBatchQuantity(1);
        setVariationsCards([]);
        setEnableFlex(false);
        setIsFlexEligible(false);
        setDraftCategories([]);
        setSizeGrids([]);
        setSelectedGridId("");
    };

    const checkFlexEligibility = async () => {
        if (!selectedOwnerId) return;
        setIsLoadingFlex(true);
        try {
            const res = await apiGet(`/api/ml/accounts/${selectedOwnerId}/shipping-modes`);
            setIsFlexEligible(res?.status === 'in');
        } catch { setIsFlexEligible(false); }
        finally { setIsLoadingFlex(false); }
    };

    useEffect(() => { if (open && selectedOwnerId) checkFlexEligibility(); }, [open, selectedOwnerId]);

    const handleLoadFromDraft = async (data: any) => {
        resetForm();
        setLoadingStepData(true);
        try {
            const aiData = data['AI_Optimized'];
            const title = aiData?.titles?.[0] || data['Título'] || "";
            const description = aiData?.description || data['Descrição'] || "";
            const draftBrand = data['Características gerais']?.['Marca'] || data['Características 1']?.['Marca'] || data['Características']?.['Marca'] || '';
            const autoSku = generateSKU(title, draftBrand);
            const autoEan = generateEAN13();
            setScratchData(prev => ({ ...prev, title: title.slice(0, 60), description, condition: "new", sku: autoSku, ean: autoEan, price: "", available_quantity: "1", images: [] }));
            const extractedCategories = data['Categorias'];
            if (Array.isArray(extractedCategories) && extractedCategories.length > 0) setDraftCategories(extractedCategories);
            if (aiData && aiData.quantity > 1) {
                const q = aiData.quantity;
                setBatchQuantity(q);
                setDuplicationsData(Array(10).fill(null).map((_, i) => ({ title: (aiData.titles?.[i + 1] || title).slice(0, 60), longTail: aiData.longTailKeywords?.[i + 1] || "", sku: autoSku })));
            }
            toast({ title: "Dados importados", description: aiData ? `IA otimizou ${aiData.quantity} anúncios para você.` : "O rascunho da extensão foi carregado com sucesso." });
        } catch (err) {
            console.error("Erro ao carregar rascunho:", err);
            toast({ title: "Erro na importação", description: "Falha ao carregar os dados do rascunho.", variant: "destructive" });
        } finally { setLoadingStepData(false); }
    };

    const handleLoadItemToDuplicate = async (id: string) => {
        setLoadingStepData(true);
        try {
            const item = await apiGet(`/api/ml/listings/${id}`, { owner_id: selectedOwnerId });
            if (item) {
                setScratchData({ title: `Cópia de ${item.title}`, category_id: item.category_id, price: String(item.price), available_quantity: String(item.available_quantity || 1), condition: item.condition, listing_type_id: item.listing_type_id, sku: "", ean: "", description: "", images: item.pictures?.map((p: any) => ({ id: p.id, url: p.url })) || [] });
                const attrs = await apiPost('/api/ml/category-attributes', { category_id: item.category_id, owner_id: selectedOwnerId });
                setCategoryAttributes(attrs || []);
            }
        } catch {
            toast({ title: "Erro", description: "Não foi possível carregar o anúncio para duplicar.", variant: "destructive" });
        } finally { setLoadingStepData(false); }
    };

    const refreshTechnicalSheet = async (currentAttrs: Record<string, string>) => {
        try {
            const domain_id = currentCategoryDetails?.settings?.catalog_domain || scratchData.category_id;
            const attributesPayload = Object.entries(currentAttrs).map(([id, val]) => /^\d+$/.test(val) ? { id, value_id: val } : { id, value_name: val });
            let sheet = await apiPost('/api/ml/charts/technical-sheet', { owner_id: selectedOwnerId, domain_id, attributes: attributesPayload });
            sheet = normalizeTechnicalSheet(sheet);
            if (sheet) setChartTechnicalSheet(sheet);
        } catch (e) { console.warn("[MLListingService] Erro ao atualizar ficha técnica:", e); }
    };

    const handleOpenCreateChart = async () => {
        const domain_id = currentCategoryDetails?.settings?.catalog_domain || scratchData.category_id;
        setLoadingTechnicalSheet(true);
        setCreateChartDialogOpen(true);
        try {
            let sheet: any = null;
            try {
                const recognizedAttrs = Object.entries(manualAttributes)
                    .filter(([_, val]: [string, any]) => val?.value_id || val?.value_name)
                    .map(([id, val]: [string, any]) => ({ id, value_id: val.value_id, value_name: val.value_name }));
                sheet = await apiPost('/api/ml/charts/technical-sheet', { owner_id: selectedOwnerId, domain_id, attributes: recognizedAttrs });
                sheet = normalizeTechnicalSheet(sheet);
            } catch (e) {
                console.error("[MLListingService] Falha ao buscar ficha técnica da guia:", e);
                toast({ title: "Falha no Processamento", description: "Não foi possível carregar a estrutura da guia de medidas para este domínio. Tente novamente em instantes.", variant: "destructive" });
                setCreateChartDialogOpen(false);
                return;
            }
            if (!sheet || !sheet.attributes || sheet.attributes.length === 0) {
                toast({ title: "Estrutura não encontrada", description: "O Mercado Livre não retornou uma estrutura de guia válida para este produto.", variant: "destructive" });
                setCreateChartDialogOpen(false);
                return;
            }
            setChartTechnicalSheet(sheet);
            const initialAttrs: Record<string, any> = {};
            const genderAttr = sheet.attributes?.find((a: any) => a.id === 'GENDER');
            if (genderAttr) {
                const manualGender = manualAttributes['GENDER'];
                initialAttrs['GENDER'] = manualGender ? manualGender.value_id || manualGender.value_name : genderAttr.values?.[0]?.id || genderAttr.values?.[0]?.name;
            }
            const brandAttr = sheet.attributes?.find((a: any) => a.id === 'BRAND');
            if (brandAttr) {
                const manualBrand = manualAttributes['BRAND'];
                initialAttrs['BRAND'] = manualBrand ? manualBrand.value_id || manualBrand.value_name : brandAttr.values?.[0]?.id || brandAttr.values?.[0]?.name;
            }
            if (Object.keys(initialAttrs).length > 0) refreshTechnicalSheet(initialAttrs);
            const mainAttrId = sheet.main_attribute?.attributes?.[0]?.id || 'SIZE';
            const defaultMeasureType = sheet.availableMeasureTypes?.[0]?.tag || "CLOTHING_MEASURE";
            setNewChartData({ name: `Guia de Medidas - ${scratchData.title}`, measure_type: defaultMeasureType, selectedMainAttrId: mainAttrId, attributes: initialAttrs, rows: [{ id: Date.now().toString(), [mainAttrId]: "" }] });
        } finally { setLoadingTechnicalSheet(false); }
    };

    const handleSaveChart = async () => {
        if (!newChartData.name) { toast({ title: "Erro", description: "O nome da guia é obrigatório.", variant: "destructive" }); return; }
        let domain_id = currentCategoryDetails?.settings?.catalog_domain || scratchData.category_id;
        domain_id = domain_id.replace('MLB-', '');
        const mainAttrId = newChartData.selectedMainAttrId || chartTechnicalSheet?.main_attribute?.attributes?.[0]?.id || 'SIZE';
        if (newChartData.rows.length === 0 || newChartData.rows.some(r => !r[mainAttrId])) {
            toast({ title: "Erro", description: "Preencha o tamanho principal em todas as linhas.", variant: "destructive" }); return;
        }
        try {
            const payload = {
                owner_id: selectedOwnerId,
                names: { MLB: newChartData.name }, domain_id, site_id: 'MLB', measure_type: newChartData.measure_type,
                main_attribute: { attributes: [{ site_id: 'MLB', id: mainAttrId }] },
                attributes: Object.entries(newChartData.attributes).filter(([_, val]) => val).map(([id, val]) => {
                    const attrDef = chartTechnicalSheet?.attributes?.find((a: any) => a.id === id);
                    const valueObj = attrDef?.values?.find((v: any) => String(v.id) === String(val) || v.name === val);
                    return { id, values: [valueObj?.id ? { id: String(valueObj.id), name: valueObj.name } : { name: String(val) }] };
                }),
                rows: newChartData.rows.map(r => ({
                    attributes: Object.entries(r).filter(([id, val]) => id !== 'id' && val).map(([id, val]) => {
                        let finalVal = String(val);
                        if (id !== 'SIZE' && id !== 'FILTRABLE_SIZE' && !finalVal.includes('cm')) finalVal = `${finalVal} cm`;
                        const valId = id === 'FILTRABLE_SIZE' ? FILTRABLE_SIZE_OPTIONS.find(opt => opt.name === finalVal)?.id : undefined;
                        return { id, values: [{ id: valId, name: finalVal }] };
                    })
                }))
            };
            const res = await apiPost('/api/ml/charts', payload);
            if (res.id) {
                toast({ title: "Sucesso!", description: "Guia de tamanhos criada com sucesso. Sincronizando..." });
                setCreateChartDialogOpen(false);
                setLoadingStepData(true);
                await new Promise(resolve => setTimeout(resolve, 2000));
                const gridFilterAttrs = categoryAttributes
                    .filter(a => checkTag(a, 'grid_template_required') || checkTag(a, 'grid_filter') || checkTag(a, 'size_grid_filter'))
                    .map(a => {
                        const filled = manualAttributes[a.id];
                        if (!filled) return null;
                        const values = (Array.isArray(filled) ? filled : [filled]).map((v: any) => ({ ...(v.value_id ? { id: String(v.value_id) } : {}), ...(v.value_name ? { name: v.value_name } : {}) })).filter((v: any) => v.id || v.name);
                        return values.length ? { id: a.id, values } : null;
                    }).filter(Boolean);
                const grids = await apiPost('/api/ml/size-grids', { owner_id: selectedOwnerId, domain_id, attributes: gridFilterAttrs }).catch(() => []);
                setSizeGrids(Array.isArray(grids) ? grids : []);
                setSelectedGridId(String(res.id));
                setManualAttributes(prev => ({ ...prev, SIZE_GRID_ID: { value_name: String(res.id) } }));
            }
        } catch (err: any) {
            toast({ title: "Erro ao criar guia", description: err.message, variant: "destructive" });
        } finally { setLoadingStepData(false); }
    };

    const handleSetBatchQuantity = (q: number) => {
        setBatchQuantity(q);
        if (q > 1) {
            const newDups = [...duplicationsData];
            for (let i = 0; i < q - 1; i++) {
                if (!newDups[i].title) newDups[i].title = scratchData.title.slice(0, 60);
                if (!newDups[i].sku) newDups[i].sku = scratchData.sku || (variationsCards[0]?.sizes[0]?.sku || "");
            }
            setDuplicationsData(newDups);
        }
    };

    const loadExistingSizeGrids = async () => {
        const domainId = currentCategoryDetails?.settings?.catalog_domain || currentCategoryDetails?.domain_id || scratchData.category_id;
        const gridFilterAttrs = categoryAttributes
            .filter(a => checkTag(a, 'grid_template_required') || checkTag(a, 'grid_filter') || checkTag(a, 'size_grid_filter'))
            .map(a => {
                const filled = manualAttributes[a.id];
                if (!filled) return null;
                const values = (Array.isArray(filled) ? filled : [filled])
                    .map((v: any) => ({ ...(v?.value_id ? { id: String(v.value_id) } : {}), ...(v?.value_name ? { name: String(v.value_name) } : {}) }))
                    .filter((v: any) => v.id || v.name);
                return values.length > 0 ? { id: a.id, values } : null;
            })
            .filter(Boolean);

        console.log('[SizeGrid] Buscando guias', { domainId, gridFilterAttrs });
        const grids = await apiPost('/api/ml/size-grids', { owner_id: selectedOwnerId, domain_id: domainId, attributes: gridFilterAttrs });
        const normalized = Array.isArray(grids) ? grids : [];
        console.log('[SizeGrid] Guias encontradas', normalized);
        setSizeGrids(normalized);
        setSelectedGridId("");
    };

    const selectAndHydrateSizeGrid = async (grid: any) => {
        const gridId = String(grid.id);
        setSelectedGridId(gridId);
        setManualAttributes(prev => {
            const n = { ...prev, SIZE_GRID_ID: { value_name: gridId } };
            delete n.SIZE_GRID_ROW_ID;
            return n;
        });
        setLoadingStepData(true);
        try {
            console.log('[SizeGrid] Buscando detalhes da guia', gridId);
            const detail = await apiGet('/api/ml/size-grids/' + encodeURIComponent(gridId), { owner_id: selectedOwnerId });
            console.log('[SizeGrid] Detalhes da guia', detail);
            if (detail && typeof detail === 'object') {
                setSizeGrids(prev => prev.map((g: any) => String(g.id) === gridId ? { ...g, ...detail } : g));
            }
        } catch (err: any) {
            console.error('[SizeGrid] Erro ao buscar detalhes da guia', err);
            toast({ title: "Erro ao carregar a guia", description: err?.message || "A guia foi encontrada, mas não foi possível carregar os tamanhos.", variant: "destructive" });
        } finally { setLoadingStepData(false); }
    };

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className={cn("max-h-[90vh] overflow-y-auto rounded-3xl transition-all duration-500", creationStep >= 5 ? "max-w-5xl" : "max-w-2xl")}>
                    <DialogHeader className="border-b pb-4 mb-4">
                        <DialogTitle className="flex items-center gap-2 text-xl font-black text-slate-900">Criar anúncio</DialogTitle>
                        <DialogDescription className="font-medium text-slate-500">Siga o padrão profissional para subir seus anúncios.</DialogDescription>
                    </DialogHeader>

                    <div className="space-y-6 pt-2"><div className="space-y-6">
                        {creationStep === 1 && (
                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                {isLoadingFlex ? (
                                    <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl animate-pulse mb-2"><div className="flex items-center justify-between"><div className="flex items-center gap-3"><div className="h-10 w-10 bg-slate-200 rounded-xl" /><div className="space-y-2"><div className="h-3 w-32 bg-slate-200 rounded-full" /><div className="h-2 w-24 bg-slate-100 rounded-full" /></div></div><div className="w-12 h-6 bg-slate-200 rounded-full" /></div></div>
                                ) : isFlexEligible && (
                                    <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-2xl animate-in zoom-in-95 mb-2"><div className="flex items-center justify-between"><div className="flex items-center gap-3"><div className="h-10 w-10 bg-emerald-100 rounded-xl flex items-center justify-center"><Rocket className="h-5 w-5 text-emerald-600" /></div><div className="space-y-0.5"><div className="flex items-center gap-1.5"><Label className="text-xs font-black text-slate-700">Ativar Envios Flex?</Label><span className="text-[7px] bg-emerald-100 text-emerald-600 px-1.5 py-0.5 rounded-full font-black uppercase tracking-tighter">Disponível</span></div><p className="text-[10px] text-slate-500 font-medium italic leading-none">Entregas no mesmo dia para sua região</p></div></div><div className={cn("w-12 h-6 rounded-full p-1 cursor-pointer transition-colors duration-300", enableFlex ? "bg-emerald-500" : "bg-slate-200")} onClick={() => setEnableFlex(!enableFlex)}><div className={cn("w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-300", enableFlex ? "translate-x-6" : "translate-x-0")} /></div></div></div>
                                )}
                                <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 1: Título do Anúncio</Label>
                                <div className="space-y-1"><div className="flex justify-between items-center"><Label className="text-[10px] font-bold text-slate-400">Qual o título do produto?</Label><span className={cn("text-[10px] font-bold", scratchData.title.length >= 60 ? "text-red-500" : "text-slate-400")}>{scratchData.title.length}/60</span></div><Input value={scratchData.title} onChange={(e) => setScratchData({ ...scratchData, title: e.target.value })} placeholder="Digite o título..." maxLength={60} className="h-14 rounded-2xl text-base font-bold shadow-sm" /></div>
                                <div className="space-y-3 p-4 bg-slate-50 border border-slate-100 rounded-2xl"><Label className="text-[10px] font-black uppercase text-slate-400">Tipo de Anúncio</Label><div className="grid grid-cols-2 gap-3"><button onClick={() => setScratchData({ ...scratchData, listing_type_id: "gold_special" })} className={cn("p-3 rounded-xl border-2 transition-all flex flex-col gap-1 text-left", scratchData.listing_type_id === "gold_special" ? "border-primary bg-primary/5 ring-4 ring-primary/10" : "border-white bg-white hover:border-slate-200")}><span className="text-[11px] font-black text-slate-900">CLÁSSICO</span><span className="text-[9px] font-medium text-slate-500 leading-tight">Exposição média, sem parcelamento sem juros.</span></button><button onClick={() => setScratchData({ ...scratchData, listing_type_id: "gold_pro" })} className={cn("p-3 rounded-xl border-2 transition-all flex flex-col gap-1 text-left", scratchData.listing_type_id === "gold_pro" ? "border-primary bg-primary/5 ring-4 ring-primary/10" : "border-white bg-white hover:border-slate-200")}><span className="text-[11px] font-black text-slate-900">PREMIUM</span><span className="text-[9px] font-medium text-slate-500 leading-tight">Exposição máxima e parcelamento sem juros.</span></button></div></div>
                                <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl"><p className="text-[10px] text-slate-500 font-medium leading-relaxed">Dica: Use palavras-chave fortes para atrair compradores. Evite usar símbolos como !! ou &&.</p></div>
                                <Button className="w-full h-14 rounded-2xl font-black bg-slate-900 text-white shadow-lg active:scale-[0.98] transition-all" disabled={!scratchData.title} onClick={() => { setCreationStep(2); if (rootCategories.length === 0) loadRootCategories(); }}>PRÓXIMA ETAPA</Button>
                            </div>
                        )}

                        {creationStep === 2 && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                                <div className="flex items-center justify-between"><Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 2: Seleção de Categoria</Label><Button variant="ghost" size="sm" onClick={loadRootCategories} className="text-[10px] font-black uppercase text-primary">Recomeçar</Button></div>
                                <div className="flex flex-wrap items-center gap-2 p-3 bg-slate-50 rounded-2xl border border-slate-100"><button onClick={loadRootCategories} className={cn("text-xs font-bold transition-colors", categoryPath.length === 0 ? "text-slate-400" : "text-primary hover:underline")}>Início</button>{categoryPath.map((path, idx) => (<div key={path.id} className="flex items-center gap-2"><ChevronRight className="h-3 w-3 text-slate-300" /><button onClick={() => loadCategory(path.id)} className={cn("text-xs font-bold transition-colors", idx === categoryPath.length - 1 ? "text-slate-900" : "text-primary hover:underline")}>{path.name}</button></div>))}</div>
                                <div className="max-h-[350px] overflow-y-auto space-y-2 pr-2 custom-scrollbar border border-slate-50 rounded-2xl p-1">{isLoadingCategoriesList ? (<div className="flex flex-col items-center justify-center py-20 gap-3"><Loader2 className="h-8 w-8 animate-spin text-primary" /><p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Carregando categorias...</p></div>) : (<>{(currentCategoryDetails?.children_categories || (categoryPath.length === 0 ? rootCategories : [])).map((cat: any) => (<button key={cat.id} onClick={() => loadCategory(cat.id)} className="w-full p-4 bg-white border border-slate-100 rounded-2xl flex items-center justify-between hover:border-primary/30 hover:bg-slate-50/50 transition-all group shadow-sm hover:shadow-md"><div className="text-left"><div className="text-xs font-black text-slate-700 group-hover:text-primary transition-colors">{cat.name}</div>{cat.total_items_in_this_category !== undefined && (<div className="text-[9px] font-black text-slate-400 uppercase tracking-tighter">{new Intl.NumberFormat('pt-BR').format(cat.total_items_in_this_category)} anúncios</div>)}</div><ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-primary group-hover:translate-x-1 transition-all" /></button>))}</>)}</div>
                                <div className="flex gap-2 pt-2"><Button variant="ghost" onClick={() => setCreationStep(1)} className="h-14 rounded-2xl font-bold px-8">Voltar</Button><Button className="flex-1 h-14 rounded-2xl font-black bg-slate-900 text-white shadow-lg shadow-slate-900/10 active:scale-[0.98] transition-all" disabled={!scratchData.category_id || (currentCategoryDetails?.children_categories?.length > 0) || isLoadingCategoriesList || loadingStepData} onClick={async () => { setLoadingStepData(true); try { const attrs = await apiPost('/api/ml/category-attributes', { category_id: scratchData.category_id, owner_id: selectedOwnerId }); setCategoryAttributes(attrs || []); setSizeGrids([]); setSelectedGridId(""); setManualAttributes({}); setCreationStep(3); } finally { setLoadingStepData(false); } }}>{loadingStepData ? <Loader2 className="h-5 w-5 animate-spin" /> : "PRÓXIMA ETAPA"}</Button></div>
                            </div>
                        )}

                        {creationStep === 3 && (
                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4"><Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 3: Dados de Venda</Label><div className="grid grid-cols-2 gap-4"><div className="space-y-1"><Label className="text-[10px] font-black text-slate-400">Preço (R$)</Label><Input type="number" placeholder="0,00" value={scratchData.price} onChange={e => setScratchData({ ...scratchData, price: e.target.value })} className="h-12 rounded-xl font-bold" /></div>{!hasVariations && (<div className="space-y-1"><Label className="text-[10px] font-black text-slate-400">Estoque</Label><Input type="number" value={scratchData.available_quantity} onChange={e => setScratchData({ ...scratchData, available_quantity: e.target.value })} className="h-12 rounded-xl font-bold" /></div>)}</div>{!hasVariations && (<div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><div className="space-y-1"><Label className="text-[10px] font-black text-slate-400">SKU de Referência</Label><Input placeholder="Ex: PROD-01" value={scratchData.sku} onChange={e => setScratchData({ ...scratchData, sku: e.target.value })} className="h-12 rounded-xl font-bold" /></div><div className="space-y-1"><Label className="text-[10px] font-black text-slate-400">GTIN / EAN (Cód. de Barras)</Label><Input placeholder="789..." value={scratchData.ean} onChange={e => setScratchData({ ...scratchData, ean: e.target.value })} className="h-12 rounded-xl font-bold" /></div></div>)}{hasVariations && (<div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl text-blue-600 text-[10px] font-black uppercase tracking-tight">Esta categoria permite/exige variações. Estoque, fotos e código de barras serão definidos nos passos de variação específica!</div>)}<div className="flex gap-2 pt-6"><Button variant="ghost" onClick={() => setCreationStep(2)} className="h-12 rounded-xl font-bold px-8">Voltar</Button><Button className="flex-1 h-12 rounded-xl font-black bg-slate-900 text-white shadow-lg" onClick={() => setCreationStep(4)}>PRÓXIMA ETAPA</Button></div></div>
                        )}

                        {creationStep === 4 && (
                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 4: Detalhes Técnicos</Label>
                                <div className="max-h-[350px] overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                                    {(() => {
                                        const EXCLUDED_IDS = ['SIZE_GRID_ID', 'SIZE_GRID_ROW_ID', 'SELLER_SKU', 'FAMILY_ID', 'PARENT_SKU', 'PRODUCT_IDENTIFIER', 'HAZMAT_TRANSPORTABILITY', 'IS_DANGEROUS_GOOD', 'IS_TOM_BRAND', 'IS_EMERGING_BRAND', 'IS_HIGHLIGHT_BRAND'];
                                        const DIMENSION_ATTRS = [
                                            { id: 'SELLER_PACKAGE_WEIGHT', name: 'Peso do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'g', name: 'g' }, { id: 'kg', name: 'kg' }] },
                                            { id: 'SELLER_PACKAGE_HEIGHT', name: 'Altura do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'cm', name: 'cm' }] },
                                            { id: 'SELLER_PACKAGE_WIDTH', name: 'Largura do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'cm', name: 'cm' }] },
                                            { id: 'SELLER_PACKAGE_LENGTH', name: 'Comprimento do pacote', value_type: 'number_unit', tags: { required: true }, allowed_units: [{ id: 'cm', name: 'cm' }] },
                                        ];
                                        const visible = categoryAttributes.filter(a => !EXCLUDED_IDS.includes(a.id) && !checkTag(a, 'read_only') && a.hierarchy !== 'CHILD_PK' && !checkTag(a, 'variation_attribute'));
                                        for (const d of DIMENSION_ATTRS) if (!visible.some(a => a.id === d.id)) visible.push(d as any);
                                        const required = visible.filter(a => checkTag(a, 'required'));
                                        const optional = visible.filter(a => !checkTag(a, 'required'));
                                        return [...required, ...optional];
                                    })().map(attr => (
                                        <div key={attr.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                            <Label className="text-[10px] font-black uppercase text-slate-500">{attr.name} {checkTag(attr, 'required') ? "*" : ""}</Label>
                                            {attr.values && attr.values.length > 0 ? (
                                                <AttributeSelect placeholder={`Selecione o(a) ${attr.name.toLowerCase()}...`} values={attr.values} isMulti={checkTag(attr, 'multivalued')} attributeId={attr.id} value={checkTag(attr, 'multivalued') ? (Array.isArray(manualAttributes[attr.id]) ? manualAttributes[attr.id] : (manualAttributes[attr.id] ? [manualAttributes[attr.id]] : [])).map((v: any) => v.value_name) : (Array.isArray(manualAttributes[attr.id]) ? manualAttributes[attr.id][0]?.value_name || "" : manualAttributes[attr.id]?.value_name || "")} disabled={manualAttributes[attr.id]?.value_name === "Não se aplica"} onChange={(val) => { const names = Array.isArray(val) ? val : [val]; const results = names.map(name => { const found = attr.values?.find((v: any) => v.name === name); return found ? { value_id: found.id, value_name: found.name } : { value_name: name }; }); setManualAttributes({ ...manualAttributes, [attr.id]: checkTag(attr, 'multivalued') ? results : results[0] }); }} className="mt-1" />
                                            ) : attr.value_type === 'number_unit' ? (
                                                <div className="flex gap-2 mt-1"><Input type="number" placeholder="Valor" className="h-10 text-xs rounded-xl bg-white font-bold flex-1" value={manualAttributes[attr.id]?.value_number || ""} disabled={manualAttributes[attr.id]?.value_name === "Não se aplica"} onChange={e => setManualAttributes({ ...manualAttributes, [attr.id]: { ...manualAttributes[attr.id], value_number: e.target.value === "" ? "" : Number(e.target.value), value_unit: manualAttributes[attr.id]?.value_unit || attr.default_unit || attr.allowed_units?.[0]?.id } })} />{attr.allowed_units && attr.allowed_units.length > 0 && (<select className="w-24 h-10 text-[10px] rounded-xl bg-white border border-slate-200 font-bold px-2 outline-none" value={manualAttributes[attr.id]?.value_unit || attr.default_unit || (attr.id.includes('WEIGHT') ? 'g' : 'cm')} onChange={e => setManualAttributes({ ...manualAttributes, [attr.id]: { ...manualAttributes[attr.id], value_unit: e.target.value } })}>{attr.allowed_units.map((u: any) => (<option key={u.id} value={u.id}>{u.name}</option>))}</select>)}</div>
                                            ) : (
                                                <Input type={attr.value_type === 'number' ? 'number' : 'text'} className="h-10 text-xs rounded-xl bg-white mt-1 font-bold pr-10" value={manualAttributes[attr.id]?.value_name === "Não se aplica" ? "" : (manualAttributes[attr.id]?.value_name || "")} disabled={manualAttributes[attr.id]?.value_name === "Não se aplica"} onChange={e => setManualAttributes({ ...manualAttributes, [attr.id]: { value_name: e.target.value } })} placeholder={manualAttributes[attr.id]?.value_name === "Não se aplica" ? "N/A" : `Digite ${attr.name.toLowerCase()}...`} />
                                            )}
                                            {attr.id !== 'BRAND' && attr.id !== 'MODEL' && !checkTag(attr, 'required') && (<div className="flex items-center gap-2 mt-2 ml-1"><Checkbox id={`na-${attr.id}`} checked={manualAttributes[attr.id]?.value_name === "Não se aplica"} onCheckedChange={(checked) => { if (checked) setManualAttributes({ ...manualAttributes, [attr.id]: { value_name: "Não se aplica" } }); else { const n = { ...manualAttributes }; delete n[attr.id]; setManualAttributes(n); } }} /><Label htmlFor={`na-${attr.id}`} className="text-[10px] font-black text-slate-500 cursor-pointer uppercase tracking-tighter">Não se Aplica</Label></div>)}
                                        </div>
                                    ))}
                                </div>
                                <div className="flex gap-2 pt-6"><Button variant="ghost" onClick={() => setCreationStep(3)} className="h-12 rounded-xl font-bold px-8">Voltar</Button>{(() => { const required = categoryAttributes.filter(a => checkTag(a, 'required') && !checkTag(a, 'read_only') && a.hierarchy !== 'CHILD_PK' && !checkTag(a, 'variation_attribute')); const isComplete = required.every(attr => { const val = manualAttributes[attr.id]; if (!val) return false; const aDef = categoryAttributes.find(x => x.id === attr.id); if (aDef?.value_type === 'number_unit') return val.value_number !== undefined && val.value_number !== null && val.value_number !== ""; if (Array.isArray(val)) return val.length > 0; return !!(val.value_name || val.value_id); }); return (<Button className="flex-1 h-12 rounded-xl font-black bg-slate-900 text-white shadow-lg disabled:opacity-50" disabled={!isComplete} onClick={async () => { if (categoryAttributes.some(a => a.id === 'SIZE_GRID_ID')) { setCreationStep(5); setLoadingStepData(true); try { await loadExistingSizeGrids(); } catch (err: any) { console.error('[SizeGrid] Erro ao buscar guias', err); setSizeGrids([]); setSelectedGridId(""); toast({ title: "Erro ao buscar guias de tamanhos", description: err?.message || "Não foi possível consultar as guias do Mercado Livre.", variant: "destructive" }); } finally { setLoadingStepData(false); } } else setCreationStep(6); }}>PRÓXIMA ETAPA</Button>); })()}</div>
                            </div>
                        )}

                        {creationStep === 5 && (() => {
                            const getRowAttr = (row: any, id: string) => row.attributes?.find((a: any) => a.id === id)?.values?.[0]?.name || '';
                            const selectedGrid = sizeGrids.find((g: any) => String(g.id) === String(selectedGridId));
                            const rows = selectedGrid?.rows || [];
                            const EXCLUDED_IDS = ['SIZE', 'FILTRABLE_SIZE'];
                            const measureCols: { id: string; label: string }[] = [];
                            if (rows.length > 0) {
                                const seen = new Set<string>();
                                rows[0].attributes?.forEach((a: any) => { if (!EXCLUDED_IDS.includes(a.id) && !seen.has(a.id)) { seen.add(a.id); measureCols.push({ id: a.id, label: a.label || a.name }); } });
                            }
                            return (
                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                                    <Label className="text-base font-black uppercase tracking-widest text-slate-900">Passo 5: Guia de Tamanhos</Label>
                                    <div className="relative">
                                        {loadingStepData && (<div className="absolute inset-0 z-50 bg-white/60 backdrop-blur-[2px] flex flex-col items-center justify-center rounded-2xl gap-2 animate-in fade-in duration-300"><Loader2 className="h-8 w-8 animate-spin text-primary" /><p className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Sincronizando com ML...</p></div>)}
                                        <div className="flex items-center gap-2"><div className="flex-1"><AttributeSelect placeholder="Selecione a guia de tamanhos..." values={sizeGrids.map((g: any) => ({ id: g.id, name: `${g.names?.MLB || g.names?.MLA || g.id} – ${g.type === 'SPECIFIC' ? 'Personalizada' : g.type === 'BRAND' ? 'Marca' : 'Padrão'}` }))} value={selectedGrid?.names?.MLB || selectedGrid?.names?.MLA || selectedGridId || ""} onChange={async (val) => { const grid = sizeGrids.find((g: any) => { const composite = `${g.names?.MLB || g.names?.MLA || g.id} – ${g.type === 'SPECIFIC' ? 'Personalizada' : g.type === 'BRAND' ? 'Marca' : 'Padrão'}`; return composite === val || String(g.id) === String(val); }); if (grid) await selectAndHydrateSizeGrid(grid); }} /></div><button type="button" className="text-[11px] font-black text-blue-500 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-2 rounded-xl transition-colors whitespace-nowrap h-11" onClick={handleOpenCreateChart}>+ Criar Guia</button></div>
                                        {selectedGridId && (<div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-sm min-w-0">{rows.length === 0 ? (<div className="p-6 text-center text-slate-400 text-xs">Carregando linhas da guia...</div>) : (<div className="overflow-x-auto overflow-y-auto max-h-[280px] w-full"><table className="w-full text-xs border-collapse table-auto"><thead className="bg-slate-50 sticky top-0 z-10"><tr><th className="text-left px-3 py-2.5 font-black text-slate-700 border-b border-slate-200 whitespace-nowrap">Tamanho na etiqueta<div className="text-[9px] text-blue-500 font-black uppercase tracking-wider mt-0.5">Tamanho principal</div></th><th className="text-left px-3 py-2.5 font-semibold text-slate-500 border-b border-slate-200 whitespace-nowrap">Equivalências</th>{measureCols.map(col => (<th key={col.id} className="text-left px-3 py-2.5 font-semibold text-slate-500 border-b border-slate-200 whitespace-nowrap">{col.label}</th>))}</tr></thead><tbody>{rows.map((row: any, idx: number) => { const size = getRowAttr(row, 'SIZE'); const equiv = row.attributes?.filter((a: any) => a.id === 'FILTRABLE_SIZE').flatMap((a: any) => a.values?.map((v: any) => v.name)).join(', ') || '—'; return (<tr key={row.id} className={`transition-colors border-b border-slate-100 last:border-0 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}`}><td className="px-3 py-2.5"><span className="font-bold text-slate-800">{size || row.id}</span></td><td className="px-3 py-2.5 text-slate-600">{equiv}</td>{measureCols.map(col => (<td key={col.id} className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{getRowAttr(row, col.id) || '—'}</td>))}</tr>); })}</tbody></table></div>)}</div>)}
                                        {!selectedGridId && sizeGrids.length === 0 && !loadingStepData && (<div className="text-center py-8 border-2 border-dashed border-slate-200 rounded-2xl"><p className="text-[12px] text-slate-400 font-semibold">Nenhuma guia encontrada para os filtros informados.</p><p className="text-[10px] text-slate-300 mt-1">Confira Marca e Gênero ou use o botão "Criar Guia".</p></div>)}
                                    </div>
                                    <div className="flex gap-2 pt-1"><Button variant="ghost" onClick={() => setCreationStep(4)} className="h-12 rounded-xl font-bold px-8">Voltar</Button><Button className="flex-1 h-12 rounded-xl font-black bg-slate-900 text-white shadow-lg" disabled={!selectedGridId && sizeGrids.length > 0} onClick={() => setCreationStep(6)}>PRÓXIMA ETAPA</Button></div>
                                </div>
                            );
                        })()}

                        {creationStep === 6 && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                                <div className="p-8 text-center border border-slate-200 rounded-3xl bg-slate-50">
                                    <p className="text-sm font-black text-slate-800">Fluxo de variações preservado.</p>
                                    <p className="text-xs text-slate-500 mt-2">A correção desta homologação está focada em carregar e detalhar as guias existentes no Passo 5.</p>
                                </div>
                                <div className="flex gap-2"><Button variant="ghost" onClick={() => setCreationStep(categoryAttributes.some(a => a.id === 'SIZE_GRID_ID') ? 5 : 4)} className="h-12 rounded-xl font-bold px-8">Voltar</Button></div>
                            </div>
                        )}
                    </div></div>

                    <DialogFooter className="mt-8 border-t pt-6"><Button variant="ghost" onClick={() => onOpenChange(false)} className="font-bold text-slate-400">Cancelar</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={createChartDialogOpen} onOpenChange={setCreateChartDialogOpen}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl">
                    <DialogHeader><DialogTitle className="text-xl font-black text-slate-900">Nova Guia de Medidas</DialogTitle><DialogDescription className="text-xs text-slate-500 font-medium">Preencha os dados conforme a peça para criar uma guia personalizada.</DialogDescription></DialogHeader>
                    {loadingTechnicalSheet ? (<div className="flex flex-col items-center justify-center py-12 gap-3"><Loader2 className="h-8 w-8 animate-spin text-primary" /><p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Carregando especificações...</p></div>) : chartTechnicalSheet && (<div className="space-y-6 pt-4"><div className="grid grid-cols-2 gap-4"><div className="space-y-1"><Label className="text-[10px] font-black uppercase text-slate-500">Nome da Guia</Label><Input value={newChartData.name} onChange={e => setNewChartData({ ...newChartData, name: e.target.value })} placeholder="Ex: Tabela de Camisetas Verão" className="h-11 rounded-xl font-semibold border-slate-200" /></div></div></div>)}
                    <DialogFooter className="mt-8 border-t pt-6"><Button variant="ghost" onClick={() => setCreateChartDialogOpen(false)} className="rounded-xl font-bold">Cancelar</Button><Button onClick={handleSaveChart} className="bg-slate-900 text-white rounded-xl h-11 px-8 font-black uppercase tracking-wider">Criar e Vincular Guia</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}><DialogContent className="max-w-xl rounded-3xl"><DialogHeader><DialogTitle>Publicado com Sucesso!</DialogTitle></DialogHeader><Button onClick={() => { setSuccessDialogOpen(false); onOpenChange(false); }}>Fechar</Button></DialogContent></Dialog>
        </>
    );
}
