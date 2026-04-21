import React, { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Search,
  MoreVertical,
  Trash2,
  Play,
  Pause,
  DollarSign,
  Copy,
  Loader2,
  AlertTriangle,
  Package,
  RefreshCw,
  ShoppingBag,
  Link,
  Filter
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { apiPost, apiGet, apiRequest, apiPut } from "@/lib/api";
import { ErrorDetailsDialog } from "./ErrorDetailsDialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Checkbox } from "@/components/ui/checkbox";

interface ListingItem {
  id: string;
  title: string;
  price: number;
  status: string;
  thumbnail: string;
  permalink: string;
  sku?: string;
  catalog_listing?: boolean;
  date_created?: string;
  original_price?: number;
  ml_user_id?: string;
}

interface PricingInfo {
  id: string;
  final_price: number;
  cost_price: number;
  profit: number;
  profit_margin: number;
  ml_fee?: number;
  tax_amount?: number;
  shipping_cost?: number;
  extra_cost?: number;
}

interface AnunciosPromocoesProps {
  listings: ListingItem[];
  selectedOwnerId: string;
  onRefresh: (sync?: boolean) => Promise<any>;
  pricingData: Record<string, PricingInfo>;
  role?: string;
}

export function AnunciosPromocoes({
  listings,
  selectedOwnerId,
  onRefresh,
  pricingData,
  role
}: AnunciosPromocoesProps) {
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [skuMatchIds, setSkuMatchIds] = useState<Set<string>>(new Set());
  const [skuLoading, setSkuLoading] = useState(false);

  // Checkbox filters
  const [showCatalog, setShowCatalog] = useState(false);
  const [showActive, setShowActive] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [showPriceMismatch, setShowPriceMismatch] = useState(false);
  const [showUnpriced, setShowUnpriced] = useState(false);
  const [showPriced, setShowPriced] = useState(false);

  // Quick price edit
  const [editingCostItemId, setEditingCostItemId] = useState<string | null>(null);
  const [editingCostValue, setEditingCostValue] = useState("");

  const [listingsWithPrices, setListingsWithPrices] = useState<ListingItem[]>(listings || []);

  const handleFilterChange = (setter: (val: boolean) => void, currentVal: boolean) => {
    const activeFiltersCount = [showCatalog, showActive, showRecent, showPriceMismatch, showUnpriced, showPriced].filter(Boolean).length;
    if (!currentVal && activeFiltersCount >= 3) {
      toast({
        title: "Limite de filtros",
        description: "Você só pode selecionar até 3 filtros simultâneos.",
        variant: "destructive"
      });
      return;
    }
    setter(!currentVal);
  };

  const [successDialogOpen, setSuccessDialogOpen] = useState(false);
  const [successData, setSuccessData] = useState<{ mlb: string; permalink: string } | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const { selectedMLUserId } = useAccountSelection();
  const { data: syncStatus } = useSyncStatus(selectedOwnerId, selectedMLUserId, true);
  const isCurrentlySyncing = isSyncing || syncStatus?.status === 'syncing';

  const handleManualSync = async () => {
    if (isCurrentlySyncing) return;
    setIsSyncing(true);
    try {
      await onRefresh(true);
      toast({
        title: "Sincronização Iniciada",
        description: "Seus anúncios estão sendo carregados do Mercado Livre.",
      });
    } catch (err) {
      toast({
        title: "Erro na sincronização",
        description: "Não foi possível sincronizar seus anúncios.",
        variant: "destructive",
      });
    } finally {
      setIsSyncing(false);
    }
  };
  const [errorDialogOpen, setErrorDialogOpen] = useState(false);
  const [errorDetails, setErrorDetails] = useState<{
    title: string;
    message: string;
    details: any[];
    canRetry: boolean;
  } | null>(null);

  // Dialogs de confirmação para ações destrutivas
  const [deleteDialogItem, setDeleteDialogItem] = useState<{ id: string, title: string } | null>(null);
  const [pauseDialogItem, setPauseDialogItem] = useState<{ id: string, title: string, currentStatus: string } | null>(null);

  // Pricing dialog states
  const [pricingDialogOpen, setPricingDialogOpen] = useState(false);
  const [selectedItemForPricing, setSelectedItemForPricing] = useState<ListingItem | null>(null);
  const [pricingCost, setPricingCost] = useState("");
  const [pricingExtraCost, setPricingExtraCost] = useState("");
  const [pricingProductPrice, setPricingProductPrice] = useState("");
  const [calculatingPricing, setCalculatingPricing] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingProfit, setPricingProfit] = useState<number>(0);
  const [pricingMargin, setPricingMargin] = useState<number | null>(null);
  const [pricingResult, setPricingResult] = useState<any>(null);

  const { data: accountsData } = useMLAccounts();
  const currentAccount = accountsData?.accounts?.find((a: any) => a.owner_id === selectedOwnerId && a.ml_user_id && a.ml_user_id !== 'null') || null;

  // Bulk pricing by SKU dialog states
  const [skuPricingDialogOpen, setSkuPricingDialogOpen] = useState(false);
  const [skuPricingInput, setSkuPricingInput] = useState("");
  const [skuPricingLoading, setSkuPricingLoading] = useState(false);
  const [skuPricingItems, setSkuPricingItems] = useState<ListingItem[]>([]);
  const [skuPricingStep, setSkuPricingStep] = useState<'input' | 'select' | 'pricing'>('input');
  const [skuPricingSelectedItems, setSkuPricingSelectedItems] = useState<Set<string>>(new Set());
  const [skuPricingMainItem, setSkuPricingMainItem] = useState<string | null>(null);
  const [skuPricingCost, setSkuPricingCost] = useState("");
  const [skuPricingExtraCost, setSkuPricingExtraCost] = useState("");
  const [skuPricingFinalPrice, setSkuPricingFinalPrice] = useState("");
  const [skuPricingCalculating, setSkuPricingCalculating] = useState(false);
  const [skuPricingResult, setSkuPricingResult] = useState<any>(null);

  // Duplication states
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [itemToDuplicate, setItemToDuplicate] = useState<ListingItem | null>(null);
  const [duplicateNewTitle, setDuplicateNewTitle] = useState("");
  const [duplicateSku, setDuplicateSku] = useState("");
  const [duplicateLongTail, setDuplicateLongTail] = useState("");
  const [variationSkus, setVariationSkus] = useState<Record<string, string>>({});
  const [skuInputs, setSkuInputs] = useState<any[]>([]);
  const [hasVariations, setHasVariations] = useState(false);
  const [loadingItemDetails, setLoadingItemDetails] = useState(false);

  useEffect(() => {
    setListingsWithPrices(listings || []);
  }, [listings]);

  // Account is now handled by the useMLAccounts hook automatically

  const logAction = async (actionType: string, actionDetails: any) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const { data: userData }: any = await (supabase as any)
        .from('profiles')
        .select('user_name')
        .eq('id', session.user.id)
        .single();

      await (supabase as any).from('action_logs').insert({
        owner_id: selectedOwnerId,
        user_id: session.user.id,
        user_name: userData?.user_name || session.user.email || 'Usuário',
        action_type: actionType,
        action_details: actionDetails,
        created_at: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error logging action:', error);
    }
  };

  // Remote SKU search (debounced)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) { setSkuMatchIds(new Set()); return; }
    const handler = setTimeout(async () => {
      try {
        setSkuLoading(true);
        const data = await apiGet("/api/ml/sku/search", {
          owner_id: selectedOwnerId,
          sku: q
        });
        if (data && Array.isArray(data.item_ids)) {
          setSkuMatchIds(new Set<string>(data.item_ids));
        }
      } catch (e) {
        console.error('SKU search error:', e);
      } finally {
        setSkuLoading(false);
      }
    }, 400);
    return () => clearTimeout(handler);
  }, [searchQuery, selectedOwnerId]);

  // loadCurrentAccount removed as it's handled by useMLAccounts hook

  const filteredListings = (listingsWithPrices || [])
    .filter((item) => {
      // 1. Filter by ML User ID se houver para não misturar anúncios
      if (selectedMLUserId && item.ml_user_id && item.ml_user_id !== selectedMLUserId) {
        return false;
      }

      const isSkuMatch = skuMatchIds.has(item.id);
      const q = searchQuery.toLowerCase();
      const matchesText = searchQuery === "" ||
        item.id.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.sku && item.sku.toLowerCase().includes(q));

      // Se temos um match (remoto ou local), ele deve aparecer
      // Ignoramos filtros de catálogo/ativo para matches de busca diretos
      if (searchQuery !== "" && (isSkuMatch || matchesText)) return true;

      // Filtros normais (aplicados quando NÃO há busca ou se o item NÃO deu match)
      if (showCatalog && !item.catalog_listing) return false;
      if (showActive && item.status !== 'active') return false;

      const pricingInfo = pricingData[item.id];
      if (showPriceMismatch) {
        if (!pricingInfo || !item.price) return false;
        const hasPriceMismatch = Math.abs(pricingInfo.final_price - item.price) > 0.01;
        if (!hasPriceMismatch) return false;
      }

      if (showUnpriced && pricingInfo) return false;
      if (showPriced && !pricingInfo) return false;

      return matchesText;
    })
    .sort((a, b) => {
      // 1. Prioridade para Ativos
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;

      // 2. Data de criação se ambos tiverem o mesmo status de prioridade
      if (showRecent && a.date_created && b.date_created) {
        return new Date(b.date_created).getTime() - new Date(a.date_created).getTime();
      }
      return 0;
    });

  const handleDelete = async (itemId: string) => {
    setLoading(true);
    setDeleteDialogItem(null);
    try {
      // É necessário pausar/fechar antes de excluir (deletar) no Mercado Livre
      await apiPut(`/api/ml/listings/${itemId}`, {
        owner_id: selectedOwnerId,
        updates: { status: "closed" }
      });

      await apiPut(`/api/ml/listings/${itemId}`, {
        owner_id: selectedOwnerId,
        updates: { deleted: "true" }
      });

      toast({ title: "Anúncio excluído com sucesso" });
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir anúncio",
        description: error.message || "Falha ao excluir o anúncio no Mercado Livre",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePause = async (itemId: string) => {
    setLoading(true);
    setPauseDialogItem(null);
    try {
      await apiPut(`/api/ml/listings/${itemId}`, {
        owner_id: selectedOwnerId,
        updates: { status: "paused" }
      });
      toast({ title: "Anúncio pausado com sucesso" });
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao pausar anúncio",
        description: error.message || "Falha ao pausar o anúncio",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (itemId: string) => {
    setLoading(true);
    setPauseDialogItem(null);
    try {
      await apiPut(`/api/ml/listings/${itemId}`, {
        owner_id: selectedOwnerId,
        updates: { status: "active" }
      });
      toast({ title: "Anúncio ativado com sucesso" });
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao ativar anúncio",
        description: error.message || "Falha ao ativar o anúncio",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const openPricingDialog = (item: ListingItem) => {
    setSelectedItemForPricing(item);
    const existingPricing = pricingData[item.id];
    setPricingCost(existingPricing?.cost_price?.toString() || "");
    setPricingExtraCost((existingPricing as any)?.extra_cost?.toString() || "0");
    setPricingProductPrice(item.price?.toString() || "");
    setPricingProfit(existingPricing?.profit || 0);
    setPricingMargin(null); // Reset margin to hide results initially as requested
    setPricingResult(null);
    setPricingDialogOpen(true);
  };

  const handleCalculatePricing = async () => {
    if (!selectedItemForPricing || !pricingCost || !pricingProductPrice) return;
    setCalculatingPricing(true);
    try {
      const data = await apiPost("/api/ml/prices/calculate", {
        owner_id: selectedOwnerId,
        item_id: selectedItemForPricing.id,
        cost_price: parseFloat(pricingCost),
        extra_cost: parseFloat(pricingExtraCost || "0"),
        promotional_price: parseFloat(pricingProductPrice)
      });

      setPricingResult(data);
      setPricingProfit(Number(data.profit || 0));
      setPricingMargin(Number(data.profit_margin || 0));
    } catch (error: any) {
      toast({
        title: "Erro ao calcular precificação",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setCalculatingPricing(false);
    }
  };

  const handleSavePricing = async () => {
    if (!selectedItemForPricing || pricingMargin === null || !pricingResult) return;
    setSavingPricing(true);
    try {
      await apiPost("/api/ml/pricing", {
        owner_id: selectedOwnerId,
        item_id: selectedItemForPricing.id,
        title: pricingResult.title,
        category_id: pricingResult.category_id,
        listing_type_id: pricingResult.listing_type_id,
        cost_price: parseFloat(pricingCost),
        extra_cost: parseFloat(pricingExtraCost || "0"),
        final_price: parseFloat(pricingProductPrice),
        ml_fee: pricingResult.ml_fee,
        tax_amount: pricingResult.tax_amount,
        shipping_cost: pricingResult.shipping_cost,
        profit: pricingProfit,
        profit_margin: pricingMargin,
        updated_at: new Date().toISOString()
      });
      toast({ title: "Precificação salva com sucesso" });
      setPricingDialogOpen(false);
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao salvar precificação",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSavingPricing(false);
    }
  };

  const openSkuPricingDialog = () => {
    setSkuPricingInput("");
    setSkuPricingItems([]);
    setSkuPricingStep('input');
    setSkuPricingSelectedItems(new Set());
    setSkuPricingMainItem(null);
    setSkuPricingDialogOpen(true);
  };

  const handleSearchSkuForPricing = async () => {
    if (!skuPricingInput) return;
    setSkuPricingLoading(true);
    try {
      const data = await apiGet("/api/ml/sku/search", {
        owner_id: selectedOwnerId,
        sku: skuPricingInput
      });

      if (data && Array.isArray(data.items) && data.items.length > 0) {
        setSkuPricingItems(data.items);
        // Pre-selecionar todos os itens encontrados automaticamente
        const allIds = new Set<string>(data.items.map((item: any) => item.id));
        setSkuPricingSelectedItems(allIds);
        setSkuPricingStep('select');
      } else {
        setSkuPricingItems([]);
        toast({
          title: "Nenhum item encontrado",
          description: "Não foram encontrados itens para este SKU.",
          variant: "destructive"
        });
      }
    } catch (error: any) {
      toast({
        title: "Erro ao buscar itens",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSkuPricingLoading(false);
    }
  };

  const handleToggleSkuPricingItem = (id: string) => {
    setSkuPricingSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleContinueToSkuPricing = () => {
    setSkuPricingStep('pricing');
    const mainItem = skuPricingItems.find(i => i.id === skuPricingMainItem);
    setSkuPricingCost("");
    setSkuPricingFinalPrice(mainItem?.price?.toString() || "");
    setSkuPricingResult(null);
  };

  const handleCalculateSkuPricing = async () => {
    if (!skuPricingMainItem || !skuPricingCost || !skuPricingFinalPrice) return;
    setSkuPricingCalculating(true);
    try {
      const data = await apiPost("/api/ml/prices/calculate", {
        owner_id: selectedOwnerId,
        item_id: skuPricingMainItem,
        cost_price: parseFloat(skuPricingCost),
        extra_cost: parseFloat(skuPricingExtraCost || "0"),
        promotional_price: parseFloat(skuPricingFinalPrice)
      });
      setSkuPricingResult({
        ...data,
        profit: Number(data.profit || 0),
        profit_margin: Number(data.profit_margin || 0),
        ml_fee: Number(data.ml_fee || 0),
        tax_amount: Number(data.tax_amount || 0),
        shipping_cost: Number(data.shipping_cost || 0)
      });
    } catch (error: any) {
      toast({
        title: "Erro ao calcular precificação",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSkuPricingCalculating(false);
    }
  };

  const handleApplySkuPricing = async () => {
    if (!skuPricingResult) return;
    setSkuPricingLoading(true);
    try {
      const items = Array.from(skuPricingSelectedItems).map(id => ({
        id,
        cost_price: parseFloat(skuPricingCost),
        extra_cost: parseFloat(skuPricingExtraCost || "0"),
        final_price: parseFloat(skuPricingFinalPrice)
      }));

      await apiPost("/api/ml/prices/bulk-process", {
        owner_id: selectedOwnerId,
        items,
        id_type: 'ITEM_ID'
      });
      toast({ title: "Precificação aplicada com sucesso" });
      setSkuPricingDialogOpen(false);
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao aplicar precificação",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSkuPricingLoading(false);
    }
  };

  const openDuplicateDialog = async (item: ListingItem) => {
    setItemToDuplicate(item);
    setDuplicateNewTitle(`Cópia de ${item.title}`);
    setDuplicateSku("");
    setDuplicateLongTail("");
    setSkuInputs([]);
    setHasVariations(false);
    setVariationSkus({});
    setDuplicateDialogOpen(true);

    setLoadingItemDetails(true);
    try {
      const data = await apiGet(`/api/ml/listings/details/${item.id}`, { owner_id: selectedOwnerId });

      if (data?.sku_inputs && data?.has_variations !== undefined) {
        setSkuInputs(data.sku_inputs);
        setHasVariations(data.has_variations);

        if (data.has_variations) {
          const skuMap: Record<string, string> = {};
          data.sku_inputs.forEach((input: any) => {
            skuMap[input.id] = input.sku || "";
          });
          setVariationSkus(skuMap);
        } else {
          setDuplicateSku(data.sku_inputs[0]?.sku || "");
        }
      }
    } catch (error: any) {
      console.error("Error loading item details:", error);
    } finally {
      setLoadingItemDetails(false);
    }
  };

  const handleDuplicate = async (retryWithoutGtin = false) => {
    if (!itemToDuplicate || !duplicateNewTitle) return;

    setLoading(true);
    try {
      const requestBody: any = {
        owner_id: selectedOwnerId,
        item_id: itemToDuplicate.id,
        new_title: duplicateNewTitle,
        long_tail: duplicateLongTail,
        ignore_gtin: retryWithoutGtin,
      };

      if (hasVariations) {
        requestBody.variation_skus = variationSkus;
      } else {
        requestBody.custom_sku = duplicateSku;
      }

      const data = await apiPost("/api/ml/listings/duplicate", requestBody);

      setDuplicateDialogOpen(false);
      setErrorDialogOpen(false);

      setSuccessData({
        mlb: data.new_item_id,
        permalink: data.permalink || `https://www.mercadolivre.com.br/p/${data.new_item_id}`
      });
      setSuccessDialogOpen(true);

      await logAction('anuncio_duplicado', {
        original_item_id: itemToDuplicate.id,
        new_item_id: data.new_item_id,
        new_title: duplicateNewTitle
      });
    } catch (error: any) {
      console.error('Duplicate error:', error);
      let errorData = error.response?.data || error;

      if (errorData.details && Array.isArray(errorData.details)) {
        let errorMessage = `❌ ${errorData.mercadolivre_error || 'Erro ao duplicar anúncio'}\n\n`;
        setErrorDetails({
          title: "Erro ao duplicar anúncio",
          message: errorMessage,
          details: errorData.details.map((detail: any) => ({
            code: detail.code,
            user_friendly_message: detail.message,
            suggested_action: detail.path || ''
          })),
          canRetry: false
        });
        setErrorDialogOpen(true);
      } else {
        toast({
          title: "Erro ao duplicar anúncio",
          description: errorData.message || "Ocorreu um erro",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickUpdatePrice = async (item: ListingItem, newValue: string) => {
    const price = parseFloat(newValue);
    if (isNaN(price)) return;

    setLoading(true);
    try {
      await apiPut(`/api/ml/listings/${item.id}`, {
        owner_id: selectedOwnerId,
        updates: { price }
      });
      toast({ title: "Preço atualizado com sucesso" });
      setEditingCostItemId(null);
      // Invalida o cache do React Query via onRefresh
      onRefresh();
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar preço",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (isCurrentlySyncing) return;
    setRefreshing(true);
    toast({
      title: "Sincronizando...",
      description: "Buscando anúncios atualizados do Mercado Livre. Isso pode levar alguns segundos.",
    });
    try {
      await onRefresh(true);
      toast({ title: "Sincronização concluída", variant: "default" });
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setRefreshing(false);
    }
  };

  // Persistent Syncing State UI - APENAS na primeira sincronização (quando não há anúncios)
  if (isCurrentlySyncing && (listings?.length || 0) === 0) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center p-6 text-center bg-white rounded-2xl border border-dashed border-blue-200 shadow-sm">
        <div className="relative mb-8">
          <div className="absolute inset-0 bg-blue-100 rounded-full animate-ping opacity-20" />
          <div className="relative h-20 w-20 bg-white rounded-full flex items-center justify-center shadow-xl border-2 border-blue-50">
            <RefreshCw className="h-10 w-10 text-blue-600 animate-spin" style={{ animationDuration: '3s' }} />
          </div>
        </div>

        <h2 className="text-2xl font-black text-slate-900 mb-2 animate-pulse">Sincronização em Curso</h2>
        <p className="text-slate-500 font-medium max-w-md mb-8 text-sm">
          O Robô MercadoMind está realizando uma varredura completa.
          veja o progresso abaixo:
        </p>

        <div className="w-full max-w-xs space-y-4">
          <div className="flex justify-between items-end mb-1">
            <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
              </span>
              Esteira de Produção
            </span>
            <span className="text-xs font-black text-slate-900">{syncStatus?.progress || 0}%</span>
          </div>
          <div className="h-3 w-full bg-blue-50 rounded-full border border-blue-100 overflow-hidden p-0.5">
            <div
              className="h-full bg-primary rounded-full transition-all duration-1000 ease-out shadow-[0_0_10px_rgba(37,99,235,0.3)]"
              style={{ width: `${Math.max(syncStatus?.progress || 0, 5)}%` }}
            />
          </div>
        </div>

        <p className="mt-8 text-[9px] font-bold text-slate-400 uppercase tracking-widest">A varredura continuará mesmo se você mudar de aba.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-3 mb-6 items-center flex-wrap bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
        <div className="px-5 py-2 flex flex-col justify-center min-w-[130px] border-r border-slate-100">
          <span className="text-[10px] uppercase font-black text-slate-400 tracking-widest mb-0.5">Anúncios</span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black text-slate-900 leading-none">
              {filteredListings.length}
            </span>
            {filteredListings.length !== (listings?.length || 0) && (
              <span className="text-xs font-bold text-slate-400">
                / {listings?.length || 0}
              </span>
            )}
          </div>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-11 px-5 gap-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50 transition-all active:scale-95">
              <Filter className="h-4 w-4" />
              Filtros
              {(showCatalog || showActive || showRecent || showPriceMismatch || showUnpriced || showPriced) && (
                <Badge className="ml-1 h-5 w-5 p-0 flex items-center justify-center bg-primary text-white rounded-full text-[10px] border-none">
                  {[showCatalog, showActive, showRecent, showPriceMismatch, showUnpriced, showPriced].filter(Boolean).length}
                </Badge>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60 p-2 rounded-2xl border-slate-100 shadow-2xl">
            <DropdownMenuLabel className="text-[10px] font-black uppercase text-slate-400 tracking-widest px-3 py-2 flex justify-between items-center">
              Filtros Combinados <Badge variant="secondary" className="text-[9px] px-1.5 h-4 bg-slate-100">Máx 3</Badge>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-slate-100 my-1" />
            <div className="space-y-0.5">
              <DropdownMenuCheckboxItem checked={showCatalog} onCheckedChange={() => handleFilterChange(setShowCatalog, showCatalog)} className="rounded-xl font-bold text-slate-600 py-2.5 focus:bg-blue-50 focus:text-blue-700">Catálogo</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={showActive} onCheckedChange={() => handleFilterChange(setShowActive, showActive)} className="rounded-xl font-bold text-slate-600 py-2.5 focus:bg-blue-50 focus:text-blue-700">Ativos</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={showRecent} onCheckedChange={() => handleFilterChange(setShowRecent, showRecent)} className="rounded-xl font-bold text-slate-600 py-2.5 focus:bg-blue-50 focus:text-blue-700">Mais Recentes</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={showPriceMismatch} onCheckedChange={() => handleFilterChange(setShowPriceMismatch, showPriceMismatch)} className="rounded-xl font-bold text-slate-600 py-2.5 focus:bg-blue-50 focus:text-blue-700">Preço ≠ Final</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={showUnpriced} onCheckedChange={() => handleFilterChange(setShowUnpriced, showUnpriced)} className="rounded-xl font-bold text-slate-600 py-2.5 focus:bg-blue-50 focus:text-blue-700">Não Precificados</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={showPriced} onCheckedChange={() => handleFilterChange(setShowPriced, showPriced)} className="rounded-xl font-bold text-slate-600 py-2.5 focus:bg-blue-50 focus:text-blue-700">Precificados</DropdownMenuCheckboxItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Pesquisar por MLB ou SKU..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 h-11 bg-slate-50 border-none rounded-xl font-medium focus-visible:ring-blue-500/20"
          />
        </div>

        <Button
          onClick={openSkuPricingDialog}
          className="h-11 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold px-6 shadow-lg shadow-primary/20 border-none transition-all active:scale-95"
        >
          <DollarSign className="mr-2 h-4 w-4" />
          Precificar por SKU
        </Button>

        {isCliente(role as any) && (!currentAccount || !currentAccount.ml_user_id || currentAccount.ml_user_id === 'null') && (
          <Button
            variant="default"
            onClick={() => window.location.href = '/autorizar-ml'}
            className="font-black bg-primary hover:bg-primary-dark text-white h-10 px-4"
          >
            <Link className="mr-2 h-4 w-4" />
            CONECTAR CONTA
          </Button>
        )}
      </div>

      {/* Barra de Progresso Discreta (quando já existem anúncios) */}
      {isCurrentlySyncing && (listings?.length || 0) > 0 && (
        <div className="space-y-1 mb-4">
          <div className="flex justify-between items-center px-1">
            <span className="text-[10px] font-bold text-blue-600 uppercase tracking-tighter flex items-center gap-1.5">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Atualizando Anúncios ({syncStatus?.progress || 0}%)
            </span>
            <span className="text-[9px] font-medium text-slate-400">Varredura em segundo plano</span>
          </div>
          <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-500 ease-out"
              style={{ width: `${Math.max(syncStatus?.progress || 0, 2)}%` }}
            />
          </div>
        </div>
      )}

      {(listings?.length || 0) === 0 && !refreshing && !isSyncing ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-dashed border-blue-200 bg-blue-50/20">
          <div className="h-16 w-16 bg-blue-100 rounded-full flex items-center justify-center mb-6">
            <ShoppingBag className="h-8 w-8 text-blue-600" />
          </div>
          {isCliente(role as any) && (!currentAccount || !currentAccount.ml_user_id || currentAccount.ml_user_id === 'null') ? (
            <>
              <h3 className="text-xl font-black text-slate-900 mb-2">Conecte sua conta</h3>
              <p className="text-slate-500 font-medium text-center max-w-sm mb-8">
                Para começar a gerenciar seus anúncios, você precisa conectar sua conta do Mercado Livre.
              </p>
              <Button
                onClick={() => window.location.href = '/autorizar-ml'}
                className="bg-primary hover:bg-primary-dark text-white font-black px-10 py-6 rounded-xl shadow-lg shadow-primary/20 transition-all hover:scale-105 active:scale-95 text-base"
              >
                <Link className="mr-2 h-5 w-5" />
                CONECTAR CONTA DO ML
              </Button>
            </>
          ) : (
            <>
              <h3 className="text-xl font-black text-slate-900 mb-2">Sua conta está vazia</h3>
              <p className="text-slate-500 font-medium text-center max-w-sm mb-8">
                Ainda não sincronizamos seus anúncios. Clique no botão abaixo para começar a esteira de processamento completa.
              </p>
              <Button
                onClick={handleManualSync}
                disabled={isCurrentlySyncing}
                className="bg-primary hover:bg-primary-dark text-white font-black px-10 py-6 rounded-xl shadow-lg shadow-primary/20 transition-all hover:scale-105 active:scale-95 text-base"
              >
                {isCurrentlySyncing ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                {isCurrentlySyncing ? "Sincronizando..." : "Sincronizar Anúncios"}
              </Button>
            </>
          )}
        </div>
      ) : filteredListings.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-dashed border-slate-300">
          <Package className="h-12 w-12 text-slate-300 mb-4" />
          <p className="text-slate-500 font-medium">Nenhum anúncio encontrado para esta busca/filtro</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredListings.map((item) => (
            <Card key={item.id} className="p-4 relative overflow-hidden">
              <div className={`absolute left-0 top-0 bottom-0 w-1 ${item.status === 'active' ? 'bg-green-500' :
                item.status === 'paused' ? 'bg-yellow-500' :
                  item.status === 'closed' ? 'bg-red-500' : 'bg-gray-300'
                }`} />

              <div className="flex items-center gap-4 pl-2">
                {item.thumbnail && (
                  <img src={item.thumbnail} alt={item.title} className="w-16 h-16 object-cover rounded" />
                )}
                <div className="flex-1">
                  <a
                    href={item.permalink || `https://produto.mercadolivre.com.br/MLB-${item.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline hover:text-primary transition-colors font-semibold text-sm"
                  >
                    {item.title}
                  </a>
                  <div className="flex flex-wrap gap-2 mt-1">
                    <span className="text-xs text-muted-foreground">MLB: {item.id}</span>
                    {item.sku && <span className="text-xs text-muted-foreground">SKU: {item.sku}</span>}
                    <span className={`text-xs px-2 py-0.5 rounded ${item.catalog_listing ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>
                      {item.catalog_listing ? 'Catálogo' : 'Não Catálogo'}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 mt-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Preço:</span>
                      <span className="text-sm font-medium">R$ {item.price?.toFixed(2)}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Estoque:</span>
                      <span className={`text-sm font-black ${(item as any).available_quantity < 5 ? 'text-red-600' : 'text-slate-900'}`}>
                        {(item as any).available_quantity || 0}
                      </span>
                    </div>

                    {pricingData[item.id] && (
                      <div className="flex flex-wrap gap-3 items-center">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Preço Final:</span>
                          {editingCostItemId === item.id ? (
                            <div className="flex items-center gap-1">
                              <Input
                                type="number"
                                step="0.01"
                                value={editingCostValue}
                                onChange={(e) => setEditingCostValue(e.target.value)}
                                className="h-6 w-20 text-xs"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleQuickUpdatePrice(item, editingCostValue);
                                  else if (e.key === 'Escape') setEditingCostItemId(null);
                                }}
                              />
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                onClick={() => handleQuickUpdatePrice(item, editingCostValue)}
                              >
                                ✓
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                onClick={() => setEditingCostItemId(null)}
                              >
                                ✕
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <span
                                className={`text-sm font-bold cursor-pointer hover:text-primary transition-colors ${item.price &&
                                  Math.abs(pricingData[item.id].final_price - item.price) > 0.01
                                  ? 'text-yellow-600'
                                  : 'text-green-600'
                                  }`}
                                onClick={() => {
                                  setEditingCostItemId(item.id);
                                  setEditingCostValue(pricingData[item.id].final_price?.toString() || "");
                                }}
                                title="Clique para editar"
                              >
                                R$ {Number(pricingData[item.id].final_price || 0).toFixed(2)}
                              </span>
                              {item.price &&
                                Math.abs(pricingData[item.id].final_price - item.price) > 0.01 && (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <AlertTriangle className="w-3 h-3 text-yellow-600" />
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p>Preço diferente do atual: R$ {item.price.toFixed(2)}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Custo:</span>
                          <span className="text-sm font-medium">
                            R$ {Number(pricingData[item.id].cost_price || 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Margem R$:</span>
                          <span className={`text-sm font-semibold ${Number(pricingData[item.id].profit || 0) > 0 ? 'text-green-600' : 'text-orange-600'
                            }`}>
                            R$ {Number(pricingData[item.id].profit || 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Margem %:</span>
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className={`text-sm font-semibold cursor-help ${Number(pricingData[item.id].profit_margin || 0) > 10 ? 'text-green-600' : 'text-orange-600'
                                  }`}>
                                  {Number(pricingData[item.id].profit_margin || 0).toFixed(1)}%
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="bg-slate-900 border-slate-800 text-white p-3 shadow-2xl w-56">
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2 border-b border-white/10 pb-1">Composição de Custos</p>
                                  <div className="flex justify-between gap-4 text-[11px]">
                                    <span className="text-slate-400">Custo Produto:</span>
                                    <span className="font-bold">R$ {Number(pricingData[item.id].cost_price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                  </div>
                                  {(pricingData[item.id].extra_cost && pricingData[item.id].extra_cost > 0) ? (
                                    <div className="flex justify-between gap-4 text-[11px]">
                                      <span className="text-slate-400">Custo Extra:</span>
                                      <span className="font-bold text-orange-400">R$ {Number(pricingData[item.id].extra_cost).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                    </div>
                                  ) : null}
                                  <div className="flex justify-between gap-4 text-[11px]">
                                    <span className="text-slate-400">Taxa ML:</span>
                                    <span className="font-bold">R$ {Number(pricingData[item.id].ml_fee || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                  </div>
                                  <div className="flex justify-between gap-4 text-[11px]">
                                    <span className="text-slate-400">Imposto:</span>
                                    <span className="font-bold">R$ {Number(pricingData[item.id].tax_amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                  </div>
                                  <div className="flex justify-between gap-4 text-[11px]">
                                    <span className="text-slate-400">Frete:</span>
                                    <span className="font-bold">R$ {Number(pricingData[item.id].shipping_cost || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                  </div>
                                  <div className="border-t border-white/10 mt-2 pt-2 flex justify-between gap-4 text-[11px]">
                                    <span className="font-black text-red-400 uppercase text-[9px]">Total Custos:</span>
                                    <span className="font-black text-red-400">R$ {((Number(pricingData[item.id].cost_price || 0)) + (Number(pricingData[item.id].extra_cost || 0)) + (Number(pricingData[item.id].ml_fee || 0)) + (Number(pricingData[item.id].tax_amount || 0)) + (Number(pricingData[item.id].shipping_cost || 0))).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                  </div>
                                  <div className="flex justify-between gap-4 text-[11px]">
                                    <span className="font-black text-emerald-400 uppercase text-[9px]">Lucro Líquido:</span>
                                    <span className="font-black text-emerald-400">R$ {Number(pricingData[item.id].profit || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                  </div>
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon"><MoreVertical className="h-4 w-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => openDuplicateDialog(item)}>
                      <Copy className="mr-2 h-4 w-4" /> Duplicar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setPauseDialogItem({ id: item.id, title: item.title, currentStatus: item.status })}>
                      {item.status === "paused" ? <Play className="mr-2 h-4 w-4" /> : <Pause className="mr-2 h-4 w-4" />}
                      {item.status === "paused" ? "Ativar" : "Pausar"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openPricingDialog(item)}>
                      <DollarSign className="mr-2 h-4 w-4" /> Precificação
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setDeleteDialogItem({ id: item.id, title: item.title })} className="text-destructive">
                      <Trash2 className="mr-2 h-4 w-4" /> Excluir
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Dialogs */}
      <AlertDialog open={!!deleteDialogItem} onOpenChange={() => setDeleteDialogItem(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza que deseja excluir?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação removerá permanentemente o anúncio <strong>{deleteDialogItem?.title}</strong> da sua conta do Mercado Livre. O status será alterado para finalizado e em seguida o anúncio será deletado. Essa ação não poderá ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteDialogItem && handleDelete(deleteDialogItem.id)} className="bg-destructive hover:bg-destructive/90 text-white">
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Excluir Anúncio
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!pauseDialogItem} onOpenChange={() => setPauseDialogItem(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar alteração de status?</AlertDialogTitle>
            <AlertDialogDescription>
              Você está prestes a <strong>{pauseDialogItem?.currentStatus === 'paused' ? 'ativar' : 'pausar'}</strong> o anúncio "{pauseDialogItem?.title}".
              Deseja continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => pauseDialogItem && (pauseDialogItem.currentStatus === 'paused' ? handleActivate(pauseDialogItem.id) : handlePause(pauseDialogItem.id))}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : (pauseDialogItem?.currentStatus === 'paused' ? <Play className="mr-2 h-4 w-4" /> : <Pause className="mr-2 h-4 w-4" />)}
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anúncio Duplicado!</DialogTitle>
            <DialogDescription>O novo anúncio foi criado com sucesso.</DialogDescription>
          </DialogHeader>
          <div className="py-4 font-bold text-center">MLB: {successData?.mlb}</div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setSuccessDialogOpen(false); onRefresh(); }}>Fechar</Button>
            <Button asChild>
              <a href={successData?.permalink} target="_blank" rel="noopener noreferrer">Ver no ML</a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ErrorDetailsDialog
        open={errorDialogOpen}
        onOpenChange={setErrorDialogOpen}
        title={errorDetails?.title || "Erro"}
        message={errorDetails?.message || ""}
        details={errorDetails?.details || []}
        canRetry={errorDetails?.canRetry || false}
        onRetry={() => handleDuplicate(true)}
      />

      <Dialog open={pricingDialogOpen} onOpenChange={setPricingDialogOpen}>
        <DialogContent className="max-w-[95vw] sm:max-w-md md:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base sm:text-lg">Precificação - {selectedItemForPricing?.title}</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Cliente: {currentAccount?.client_name || currentAccount?.ml_user_data?.nickname || 'Sem nome'} | Imposto: {currentAccount?.tax_rate || 0}%
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="pricingCost" className="text-sm">Custo do produto</Label>
              <Input
                id="pricingCost"
                type="number"
                step="0.01"
                value={pricingCost}
                onChange={(e) => setPricingCost(e.target.value)}
                placeholder="0.00"
                className="text-sm"
              />
            </div>

            <div>
              <Label htmlFor="pricingExtraCost" className="text-sm">Custo Extra (R$)</Label>
              <Input
                id="pricingExtraCost"
                type="number"
                step="0.01"
                value={pricingExtraCost}
                onChange={(e) => setPricingExtraCost(e.target.value)}
                placeholder="0.00"
                className="text-sm"
              />
            </div>

            <div>
              <Label htmlFor="pricingProductPrice" className="text-sm">Preço do produto</Label>
              <Input
                id="pricingProductPrice"
                type="number"
                step="0.01"
                value={pricingProductPrice}
                onChange={(e) => setPricingProductPrice(e.target.value)}
                placeholder="0.00"
                className="text-sm"
              />
            </div>

            <Button
              onClick={handleCalculatePricing}
              disabled={calculatingPricing || !pricingCost || !pricingProductPrice}
              className="w-full"
            >
              {calculatingPricing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Calcular
            </Button>

            {pricingMargin !== null && (
              <div className="space-y-3">
                <div className="space-y-2 p-3 sm:p-4 rounded-lg bg-muted/50">
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Custo do produto</span>
                    <span className="font-medium">R$ {parseFloat(pricingCost).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Custo Extra</span>
                    <span className="font-medium">R$ {parseFloat(pricingExtraCost || "0").toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Taxa ML</span>
                    <span className="font-medium">R$ {Number(pricingResult?.ml_fee || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Imposto ({currentAccount?.tax_rate || 0}%)</span>
                    <span className="font-medium">R$ {Number(pricingResult?.tax_amount || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Frete</span>
                    <span className="font-medium">R$ {Number(pricingResult?.shipping_cost || 0).toFixed(2)}</span>
                  </div>
                  <div className="border-t pt-2 mt-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm sm:text-base font-semibold text-red-500">Custos totais</span>
                      <span className="font-bold text-red-500 text-base sm:text-lg">
                        R$ {(parseFloat(pricingCost) + parseFloat(pricingExtraCost || "0") + (pricingResult?.ml_fee || 0) + (pricingResult?.tax_amount || 0) + (pricingResult?.shipping_cost || 0)).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 p-3 sm:p-4 rounded-lg bg-muted/50">
                  <div className="flex justify-between items-center text-xs sm:text-sm">
                    <span className="text-muted-foreground">Preço de venda</span>
                    <span className="font-medium">R$ {parseFloat(pricingProductPrice).toFixed(2)}</span>
                  </div>
                  <div className="border-t pt-2 mt-2">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm sm:text-base font-semibold text-green-600">Margem de contribuição</span>
                      <span className="font-bold text-green-600 text-base sm:text-lg">
                        R$ {Number(pricingProfit || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs sm:text-sm text-muted-foreground">Margem %</span>
                      <span className={`text-sm sm:text-base font-semibold ${Number(pricingMargin || 0) > 10 ? 'text-green-600' : 'text-orange-600'}`}>
                        {Number(pricingMargin || 0).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex-row justify-end gap-2">
            <Button variant="outline" onClick={() => setPricingDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handleSavePricing}
              disabled={savingPricing || pricingMargin === null}
              className="bg-primary hover:bg-primary-dark"
            >
              {savingPricing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar Precificação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={skuPricingDialogOpen} onOpenChange={setSkuPricingDialogOpen}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl md:max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Precificar por SKU</DialogTitle>
            <DialogDescription>
              {skuPricingStep === 'input' && "Busque itens pelo SKU para precificá-los em massa"}
              {skuPricingStep === 'select' && "Selecione os itens e escolha o item principal"}
              {skuPricingStep === 'pricing' && "Configure a precificação"}
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            {skuPricingStep === 'input' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="skuSearch">Digite o SKU</Label>
                  <Input
                    id="skuSearch"
                    value={skuPricingInput}
                    onChange={e => setSkuPricingInput(e.target.value)}
                    placeholder="Ex: MLB-12345"
                    className="h-12 text-base"
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchSkuForPricing()}
                  />
                </div>
                <Button
                  onClick={handleSearchSkuForPricing}
                  className="w-full h-12 text-base bg-primary hover:bg-primary-dark"
                  disabled={skuPricingLoading || !skuPricingInput}
                >
                  {skuPricingLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Search className="mr-2 h-5 w-5" />}
                  Buscar Itens
                </Button>
              </div>
            )}

            {skuPricingStep === 'select' && (
              <div className="space-y-6">
                <div className="p-4 bg-muted/50 rounded-lg border border-border">
                  <p className="font-semibold text-sm sm:text-base">
                    {skuPricingItems.length} item(ns) encontrado(s) com o SKU: <span className="text-primary">{skuPricingInput}</span>
                  </p>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                    Selecione os itens que deseja precificar e escolha qual será o item principal
                  </p>
                </div>

                <div className="grid gap-3 overflow-y-auto max-h-[40vh] pr-2">
                  {skuPricingItems.map(item => (
                    <div
                      key={item.id}
                      className={`flex flex-col sm:flex-row items-center gap-4 p-3 rounded-lg border transition-all ${skuPricingSelectedItems.has(item.id)
                        ? 'border-blue-500 bg-blue-50/50'
                        : 'border-border bg-background'
                        }`}
                    >
                      <div className="flex items-center gap-4 w-full">
                        <Checkbox
                          id={`select-${item.id}`}
                          checked={skuPricingSelectedItems.has(item.id)}
                          onCheckedChange={() => handleToggleSkuPricingItem(item.id)}
                        />
                        <div className="h-16 w-16 min-w-[64px] rounded border bg-white flex items-center justify-center overflow-hidden">
                          {item.thumbnail ? (
                            <img src={item.thumbnail} alt={item.title} className="h-full w-full object-contain" />
                          ) : (
                            <Package className="h-8 w-8 text-muted-foreground" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <p className="text-sm font-medium truncate leading-none">{item.title}</p>
                          <p className="text-xs text-muted-foreground">MLB: {item.id}</p>
                          <p className="text-sm font-bold text-green-600">Preço: R$ {item.price?.toFixed(2)}</p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={skuPricingMainItem === item.id ? "default" : "outline"}
                        className={`w-full sm:w-auto h-9 text-xs sm:text-sm ${skuPricingMainItem === item.id ? 'bg-primary' : ''
                          }`}
                        onClick={() => setSkuPricingMainItem(item.id)}
                      >
                        {skuPricingMainItem === item.id ? "Item Principal" : "Definir como Principal"}
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setSkuPricingStep('input')}
                    className="w-full sm:flex-1 h-12"
                  >
                    Voltar
                  </Button>
                  <Button
                    onClick={handleContinueToSkuPricing}
                    className="w-full sm:flex-[2] h-12 bg-primary hover:bg-primary-dark"
                    disabled={skuPricingSelectedItems.size === 0 || !skuPricingMainItem}
                  >
                    Continuar
                  </Button>
                </div>
              </div>
            )}

            {skuPricingStep === 'pricing' && (
              <div className="space-y-6">
                <div className="p-4 bg-muted/50 rounded-lg border border-border">
                  <p className="font-semibold text-sm sm:text-base">
                    {skuPricingSelectedItems.size} item(ns) selecionado(s)
                  </p>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                    A precificação será baseada no item principal
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="skuPricingCost">Custo do produto</Label>
                    <Input
                      id="skuPricingCost"
                      type="number"
                      step="0.01"
                      value={skuPricingCost}
                      onChange={e => setSkuPricingCost(e.target.value)}
                      placeholder="0.00"
                      className="h-11"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="skuPricingExtraCost">Custo Extra (R$)</Label>
                    <Input
                      id="skuPricingExtraCost"
                      type="number"
                      step="0.01"
                      value={skuPricingExtraCost}
                      onChange={e => setSkuPricingExtraCost(e.target.value)}
                      placeholder="0.00"
                      className="h-11"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="skuPricingPrice">Preço de venda</Label>
                    <Input
                      id="skuPricingPrice"
                      type="number"
                      step="0.01"
                      value={skuPricingFinalPrice}
                      onChange={e => setSkuPricingFinalPrice(e.target.value)}
                      placeholder="0.00"
                      className="h-11"
                    />
                  </div>
                </div>

                <Button
                  onClick={handleCalculateSkuPricing}
                  className="w-full h-11 bg-primary hover:bg-primary-dark text-white"
                  disabled={skuPricingCalculating || !skuPricingCost || !skuPricingFinalPrice}
                >
                  {skuPricingCalculating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Calcular Precificação
                </Button>

                {skuPricingResult && (
                  <div className="space-y-6 pt-4">
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between items-center text-muted-foreground">
                        <span>Custo do produto</span>
                        <span className="font-semibold text-foreground">R$ {(parseFloat(skuPricingCost) || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-muted-foreground">
                        <span>Custo Extra</span>
                        <span className="font-semibold text-foreground">R$ {(parseFloat(skuPricingExtraCost) || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-muted-foreground">
                        <span>Taxa ML</span>
                        <span className="font-semibold text-foreground">R$ {(skuPricingResult.ml_fee || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-muted-foreground">
                        <span>Imposto ({skuPricingResult.tax_rate || 0}%)</span>
                        <span className="font-semibold text-foreground">R$ {(skuPricingResult.tax_amount || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-muted-foreground">
                        <span>Frete</span>
                        <span className="font-semibold text-foreground">R$ {(skuPricingResult.shipping_cost || 0).toFixed(2)}</span>
                      </div>

                      <div className="pt-2 border-t border-border">
                        <div className="flex justify-between items-center text-red-500 font-bold">
                          <span>Custos totais</span>
                          <span>R$ {(skuPricingResult.total_cost || 0).toFixed(2)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 text-sm pt-4 border-t border-border bg-slate-50/50 -mx-4 px-4 py-4">
                      <div className="flex justify-between items-center text-muted-foreground">
                        <span>Preço de venda</span>
                        <span className="font-semibold text-foreground">R$ {(parseFloat(skuPricingFinalPrice) || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-emerald-600 font-bold">
                        <span>Margem de contribuição</span>
                        <span>R$ {(skuPricingResult.profit || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-muted-foreground font-medium">Margem %</span>
                        <span className={skuPricingResult.profit_margin >= 0 ? "text-emerald-600 font-bold" : "text-red-500 font-bold"}>
                          {(skuPricingResult.profit_margin || 0).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setSkuPricingStep('select')}
                    className="w-full sm:flex-1 h-12"
                  >
                    Voltar
                  </Button>
                  <Button
                    onClick={handleApplySkuPricing}
                    className="w-full sm:flex-[2] h-12 bg-primary hover:bg-primary-dark"
                    disabled={skuPricingLoading || !skuPricingResult}
                  >
                    {skuPricingLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Aplicar Precificação
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Duplicar Anúncio</DialogTitle>
            <DialogDescription>
              Crie uma cópia do anúncio com um novo título
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="dupTitle">Novo Título</Label>
              <Input
                id="dupTitle"
                value={duplicateNewTitle}
                onChange={e => setDuplicateNewTitle(e.target.value)}
                placeholder="Título"
              />

            </div>

            <div className="space-y-2">
              <Label htmlFor="dupLongTail">Calda Longa</Label>
              <Input
                id="dupLongTail"
                value={duplicateLongTail}
                onChange={e => setDuplicateLongTail(e.target.value)}
                placeholder="Digite a calda longa (MODEL ou LINE)"
              />
              <p className="text-[10px] text-muted-foreground">
                Será usado para preencher MODEL ou LINE (prioridade MODEL)
              </p>
            </div>

            {!hasVariations && (
              <div className="space-y-2">
                <Label htmlFor="dupSku">SKU Principal</Label>
                <Input
                  id="dupSku"
                  value={duplicateSku}
                  onChange={e => setDuplicateSku(e.target.value)}
                  placeholder="Ex: SKU-NOVO-001"
                />
              </div>
            )}

            {hasVariations && (
              <div className="space-y-3 p-3 bg-muted/50 rounded-lg border border-border">
                <Label className="text-sm font-semibold">Variações ({skuInputs.length})</Label>
                <div className="space-y-3 mt-2 max-h-[300px] overflow-y-auto pr-2">
                  {skuInputs.map(v => (
                    <div key={v.id} className="grid gap-1.5 p-2 bg-background rounded border">
                      <Label className="text-[11px] font-medium leading-tight">{v.name}</Label>
                      <Input
                        className="h-8 text-xs"
                        value={variationSkus[v.id] || ""}
                        onChange={e => setVariationSkus(prev => ({ ...prev, [v.id]: e.target.value }))}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              onClick={() => handleDuplicate()}
              disabled={loading || duplicateNewTitle.length === 0}
              className="w-full bg-primary hover:bg-primary-dark"
            >
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Duplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div >
  );
}
