import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { usePricingCache } from "@/hooks/usePricingCache";
import { useScoresCache, ScoresMap, StatesMap } from "@/hooks/useScoresCache";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Loader2, LogOut, DollarSign, Package, Search, AlertTriangle, RefreshCw, MoreVertical, CheckCircle2, ShoppingBag, Layers, ExternalLink, BarChart3, Tag, Filter, Database, ChevronDown, ChevronLeft, ChevronRight, Zap, Link, Info, Download } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";
import { UpgradeModal } from "@/components/UpgradePrompt";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { useMLAccounts } from "@/hooks/useMLAccounts";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  original_price?: number;
  thumbnail?: string;
  status?: string;
  sku?: string;
  permalink?: string;
  available_quantity?: number;
  catalog_listing?: boolean;
  shipping_mode?: string;
  logistic_type?: string;
}

import { useQueryClient } from "@tanstack/react-query";

export default function ClientePricing() {
  const queryClient = useQueryClient();
  const { user, role, roleData, tier, loading: authLoading, signOut } = useAuth();
  const { selectedOwnerId } = useAccountSelection();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [listingsPage, setListingsPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");

  // Determine which owner ID to use based on role
  const effectiveOwnerId = (role === 'admin' || role === 'funcionario')
    ? selectedOwnerId
    : null;

  // Check if account is actually connected
  const { data: accountsData, isLoading: accountsLoading } = useMLAccounts();
  const clientAccount = accountsData?.accounts?.find(a =>
  (isCliente(role)
    ? a.owner_id === (role === 'cliente_white_label' ? user?.id : (roleData?.linked_owner_id || user?.id))
    : a.owner_id === effectiveOwnerId)
  );

  const isConnected = !!(clientAccount?.ml_user_id) && (clientAccount?.refresh_fail_count || 0) < 3;
  const needsReconnect = !!(clientAccount?.ml_user_id) && (clientAccount?.refresh_fail_count || 0) >= 3;
  const neverConnected = !clientAccount?.ml_user_id;

  const { data: pricingData, isLoading: pricingLoading, refetchPricing, performSync } = usePricingCache(
    user?.id || null,
    roleData,
    isConnected,
    effectiveOwnerId,
    listingsPage,
    debouncedSearchQuery
  );

  const [linkedOwnerId, setLinkedOwnerId] = useState<string | null>(null);

  const { data: syncStatus } = useSyncStatus(
    effectiveOwnerId || linkedOwnerId || (roleData?.linked_owner_id as string),
    null,
    true
  );

  const [isSyncing, setIsSyncing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const isCurrentlySyncing = isSyncing || syncStatus?.status === 'syncing';


  const handleManualSync = async () => {
    if (isCurrentlySyncing) return;
    setIsSyncing(true);
    try {
      await performSync();
      toast({
        title: "Sincronização Iniciada",
        description: "Seus anúncios estão sendo carregados do Mercado Livre.",
      });
    } catch (err: any) {
      if (err.status === 429) {
        toast({
          title: "Aguarde um momento",
          description: "Muitas solicitações em curto tempo. Por favor, aguarde 1 minuto para sincronizar novamente.",
        });
      } else {
        toast({
          title: "Erro na sincronização",
          description: "Não foi possível sincronizar seus anúncios.",
          variant: "destructive",
        });
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportListings = async () => {
    if (listings.length === 0) {
      toast({
        title: "Nenhum anúncio",
        description: "Não há anúncios disponíveis para exportar nesta conta.",
      });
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

      const rows = listings.map((item: any) => {
        const pricing = itemPricingData[item.id] || {};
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
          "Qualidade do anúncio": itemScores[item.id] ?? "",
          "Preço Mercado Livre (R$)": item.price != null ? Number(item.price) : "",
          "Preço original (R$)": item.original_price != null ? Number(item.original_price) : "",
          "Quantidade disponível": item.available_quantity ?? 0,
          "Anúncio de catálogo": item.catalog_listing ? "Sim" : "Não",
          "Tipo de logística": item.logistic_type || "",
          "Modo de envio": item.shipping_mode || "",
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
      if (worksheet["!ref"]) worksheet["!autofilter"] = { ref: worksheet["!ref"] };

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Meus anúncios");

      const accountLabel = String(currentAccount?.ml_user_id || linkedOwnerId || "conta")
        .replace(/[^a-zA-Z0-9_-]/g, "-");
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


  const [listings, setListings] = useState<ListingItem[]>([]);

  // Resiliência: Se estiver sincronizando e não houver anúncios na tela, tenta atualizar a cada 5s
  // Isso garante que os itens apareçam assim que forem salvos, mesmo se o request inicial der timeout (504)
  useEffect(() => {
    let interval: any;
    if (isCurrentlySyncing && listings.length === 0) {
      interval = setInterval(() => {
        console.log("[Pricing] Refetching listings during active sync...");
        refetchPricing();
      }, 5000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isCurrentlySyncing, listings.length, refetchPricing]);
  const [currentAccount, setCurrentAccount] = useState<any>(null);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  // Pricing dialog states
  const [pricingDialogOpen, setPricingDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ListingItem | null>(null);
  const [pricingCost, setPricingCost] = useState("");
  const [pricingExtraCost, setPricingExtraCost] = useState("0");
  const [pricingFinalPrice, setPricingFinalPrice] = useState("");
  const [pricingResult, setPricingResult] = useState<any>(null);
  const [calculatingPricing, setCalculatingPricing] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);

  // Tax rate dialog state
  const [taxDialogOpen, setTaxDialogOpen] = useState(false);
  const [taxInput, setTaxInput] = useState("");
  const [savingTax, setSavingTax] = useState(false);
  const [recalcDialogOpen, setRecalcDialogOpen] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);

  // Search states (SKU, title, item_id)
  const [skuMatchIds, setSkuMatchIds] = useState<Set<string>>(new Set());
  const [skuLoading, setSkuLoading] = useState(false);

  // Saved pricing data from DB
  const [itemPricingData, setItemPricingData] = useState<Record<string, any>>({});

  useEffect(() => {
    setListingsPage(1);
  }, [effectiveOwnerId, roleData?.linked_owner_id, user?.id]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setListingsPage(1);
      setDebouncedSearchQuery(searchQuery);
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [searchQuery]);

  // Inline price editing
  const [editingPriceItemId, setEditingPriceItemId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState("");

  // Performance (Quality) dialog states
  const [performanceDialogOpen, setPerformanceDialogOpen] = useState(false);
  const [performanceData, setPerformanceData] = useState<any>(null);
  const [loadingPerformance, setLoadingPerformance] = useState(false);
  const [performanceErrorMsg, setPerformanceErrorMsg] = useState<string | null>(null);

  // Use Scores Cache
  const { data: scoresData = { scores: {}, states: {} }, isLoading: scoresLoading } = useScoresCache(
    linkedOwnerId,
    listings,
    isCliente(role)
  );

  const itemScores = scoresData.scores;
  const itemScoreStates = scoresData.states;

  const [activeFilters, setActiveFilters] = useState<string[]>([]);

  // Refresh queries when sync is finished so new scores/quality show up
  useEffect(() => {
    if (syncStatus?.status === 'completed') {
      queryClient.invalidateQueries({ queryKey: ["pricing"] });
      queryClient.invalidateQueries({ queryKey: ["allItemScores"] });
      queryClient.invalidateQueries({ queryKey: ["quality"] });
    }
  }, [syncStatus?.job_id, syncStatus?.status, queryClient]);

  // Only clientes, admins and employees can access pricing
  useEffect(() => {
    if (!authLoading && !isCliente(role) && role !== "admin" && role !== "funcionario") {
      navigate("/anuncios");
    }
  }, [authLoading, role, navigate]);

  // Load data from cache
  useEffect(() => {
    if (pricingData) {
      setListings(pricingData.listings);
      setLinkedOwnerId(pricingData.linkedOwnerId);
      setCurrentAccount(pricingData.currentAccount);
      if (!pricingData.currentAccount) {

      }
      setItemPricingData(pricingData.itemPricingData);
      setIsInitialLoad(false);
    }
  }, [pricingData, role]);

  // Handle itemId from search params
  useEffect(() => {
    const itemId = searchParams.get("itemId");
    if (itemId) {
      setSearchQuery(itemId);
    }
  }, [searchParams]);

  // Remote SKU search (debounced)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || !linkedOwnerId) {
      setSkuMatchIds(new Set());
      return;
    }
    const handler = setTimeout(async () => {
      try {
        setSkuLoading(true);
        const responseData = await apiGet('/api/ml/sku/search', {
          owner_id: linkedOwnerId,
          sku: q
        });
        if (responseData && Array.isArray(responseData.item_ids)) {
          setSkuMatchIds(new Set<string>(responseData.item_ids));
        }
      } catch (e) {
        console.error('SKU search error:', e);
      } finally {
        setSkuLoading(false);
      }
    }, 400);
    return () => clearTimeout(handler);
  }, [searchQuery, linkedOwnerId]);

  // Local filter by search and category
  const filteredListings = listings
    .filter(item => {
      // 1. Search Filter - Prioridade para SKU Match remoto
      if (skuMatchIds.size > 0 && skuMatchIds.has(item.id)) return true;

      const query = searchQuery.trim().toLowerCase();
      if (query) {
        const matchesSearch = (
          item.title?.toLowerCase().includes(query) ||
          item.id?.toLowerCase().includes(query) ||
          (item.sku && item.sku.toLowerCase().includes(query))
        );
        if (!matchesSearch) return false;
      }

      // 2. Multiple Category Filters (AND logic)
      if (activeFilters.length === 0) return true;

      return activeFilters.every(filterId => {
        switch (filterId) {
          case "ativos":
            return item.status === 'active';
          case "pausados":
            return item.status === 'paused' || item.status === 'under_review';
          case "baixo-estoque":
            const threshold = currentAccount?.low_stock_threshold ?? 5;
            return (item.available_quantity || 0) < threshold;
          case "precificados":
            return itemPricingData[item.id]?.cost_price !== undefined;
          case "nao-precificados":
            return itemPricingData[item.id]?.cost_price === undefined;
          case "alertas":
            return (itemScores[item.id] !== undefined && itemScores[item.id] < 60);
          case "full":
            return item.logistic_type === 'fulfillment';
          default:
            return true;
        }
      });
    })
    .sort((a, b) => {
      // Prioridade: Ativos primeiro
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return 0;
    });

  const filterOptions = [
    { id: "ativos", label: "Ativos", icon: Tag },
    { id: "pausados", label: "Pausados", icon: Filter },
    { id: "full", label: "Full", icon: Zap },
    { id: "baixo-estoque", label: `Estoque Baixo (< ${currentAccount?.low_stock_threshold ?? 5})`, icon: Package },
    { id: "alertas", label: "Alertas", icon: AlertTriangle },
    { id: "precificados", label: "Precificados", icon: DollarSign },
    { id: "nao-precificados", label: "Não Precificados", icon: AlertTriangle },
  ];

  const toggleFilter = (filterId: string) => {
    setActiveFilters(prev => {
      if (prev.includes(filterId)) {
        return prev.filter(id => id !== filterId);
      }
      if (prev.length >= 3) {
        toast({
          title: "Limite de filtros",
          description: "Você pode selecionar no máximo 3 filtros simultâneos.",
          variant: "destructive"
        });
        return prev;
      }
      return [...prev, filterId];
    });
  };

  // Scores are handled by useScoresCache hook automatically

  const loadItemPricingData = async () => {
    if (!linkedOwnerId) return;

    try {
      const pricingResponse = await apiGet(`/api/ml/pricing?owner_id=${linkedOwnerId}`);
      const data = pricingResponse.results;

      const pricingMap: Record<string, any> = {};
      data?.forEach((item: any) => {
        pricingMap[item.item_id] = item;
      });
      setItemPricingData(pricingMap);
    } catch (error) {
      console.error("Error loading pricing data:", error);
    }
  };

  const logAction = async (actionType: string, actionDetails: any) => {
    try {
      if (!linkedOwnerId || !roleData) return;

      await apiPost('/api/logs/actions', {
        owner_id: linkedOwnerId,
        user_name: roleData.user_name || 'Usuário',
        action_type: actionType,
        action_details: actionDetails
      });
    } catch (error) {
      console.error('Error logging action:', error);
    }
  };


  const openPricingDialog = async (item: ListingItem) => {
    setSelectedItem(item);
    setPricingCost("");
    setPricingExtraCost("0");
    setPricingFinalPrice("");
    setPricingResult(null);

    // Load saved pricing if exists
    try {
      const pricingResponse = await apiGet(`/api/ml/pricing?owner_id=${linkedOwnerId}&item_id=${item.id}`);
      const data = pricingResponse.results?.[0];

      if (data) {
        setPricingCost(data.cost_price?.toString() || "");
        setPricingExtraCost(data.extra_cost?.toString() || "0");
        setPricingFinalPrice(data.final_price?.toString() || "");
      }
    } catch (error) {
      // No saved pricing found
    }

    setPricingDialogOpen(true);
  };

  const openPerformanceDialog = async (item: ListingItem) => {
    setSelectedItem(item);
    setPerformanceData(null);
    setLoadingPerformance(true);
    setPerformanceDialogOpen(true);

    setPerformanceErrorMsg(null);
    try {
      const data = await apiGet(`/api/ml/listings/performance/${item.id}`, {
        owner_id: linkedOwnerId
      });
      setPerformanceData(data);
    } catch (error: any) {
      console.error("Error fetching performance details:", error);

      const isCatalog = error.status === 400 ||
        error.message?.includes("Product items are not supported") ||
        item.catalog_listing;

      if (isCatalog || item.status !== 'active') {
        setPerformanceErrorMsg("Este anúncio é Catálogo ou está Inativo. O Mercado Livre não disponibiliza dados de performance detalhados para este tipo de anúncio.");
      } else {
        toast({
          title: "Erro ao buscar qualidade",
          description: error.message || "Não foi possível carregar os dados de qualidade",
          variant: "destructive"
        });
      }
    } finally {
      setLoadingPerformance(false);
    }
  };

  // performance fetching logic remains in openPerformanceDialog for details if needed
  // fetchItemScore was replaced by the useScoresCache hook

  const handleCalculatePricing = async () => {
    if (!selectedItem || !pricingCost || !pricingFinalPrice) {
      toast({
        title: "Erro",
        description: "Por favor, preencha o custo e o preço de venda",
        variant: "destructive"
      });
      return;
    }

    setCalculatingPricing(true);
    try {
      const data = await apiPost('/api/ml/prices/calculate', {
        item_id: selectedItem.id,
        owner_id: linkedOwnerId,
        promotional_price: parseFloat(pricingFinalPrice),
        cost_price: parseFloat(pricingCost),
        extra_cost: parseFloat(pricingExtraCost || "0")
      });

      setPricingResult({
        ...data,
        profit: Number(data.profit || 0),
        profit_margin: Number(data.profit_margin || 0),
        ml_fee: Number(data.ml_fee || 0),
        tax_amount: Number(data.tax_amount || 0),
        shipping_cost: Number(data.shipping_cost || 0),
        tax_rate: Number(data.tax_rate || 0)
      });

      toast({
        title: "Cálculo realizado",
        description: "Precificação calculada com sucesso"
      });
    } catch (error: any) {
      console.error("Error calculating pricing:", error);
      toast({
        title: "Erro ao calcular",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setCalculatingPricing(false);
    }
  };

  const handleSavePricing = async () => {
    if (!selectedItem || !pricingResult) return;

    setSavingPricing(true);
    try {
      await apiPost('/api/ml/pricing', {
        owner_id: linkedOwnerId,
        item_id: selectedItem.id,
        title: pricingResult.title,
        category_id: pricingResult.category_id,
        listing_type_id: pricingResult.listing_type_id,
        cost_price: parseFloat(pricingCost),
        extra_cost: parseFloat(pricingExtraCost || "0"),
        final_price: parseFloat(pricingFinalPrice),
        ml_fee: pricingResult.ml_fee,
        tax_amount: pricingResult.tax_amount,
        shipping_cost: pricingResult.shipping_cost,
        profit: pricingResult.profit,
        profit_margin: pricingResult.profit_margin,
        updated_at: new Date().toISOString()
      });

      // Log action
      await logAction('precificacao', {
        item_id: selectedItem.id,
        final_price: parseFloat(pricingFinalPrice),
        cost_price: parseFloat(pricingCost),
        profit: pricingResult.profit,
        profit_margin: pricingResult.profit_margin
      });

      toast({
        title: "Precificação salva",
        description: "Os dados foram salvos com sucesso"
      });

      setPricingDialogOpen(false);
      await loadItemPricingData();
      refetchPricing();
    } catch (error: any) {
      console.error("Error saving pricing:", error);
      toast({
        title: "Erro ao salvar",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setSavingPricing(false);
    }
  };

  const handleQuickUpdatePrice = async (item: ListingItem, newPrice: string) => {
    if (!newPrice || parseFloat(newPrice) <= 0) {
      toast({
        title: "Erro",
        description: "Insira um preço válido",
        variant: "destructive"
      });
      return;
    }

    try {
      const savedData = itemPricingData[item.id];
      if (!savedData?.cost_price) {
        toast({
          title: "Erro",
          description: "Custo não encontrado. Use o diálogo de precificação completo.",
          variant: "destructive"
        });
        return;
      }

      // Update price via API (calculates and saves everything in backend)
      const response = await apiPut(`/api/ml/listings/${item.id}`, {
        owner_id: linkedOwnerId,
        updates: { price: parseFloat(newPrice) }
      });

      const resultData = response.item;

      // Log action
      if (resultData) {
        await logAction('precificacao', {
          item_id: item.id,
          final_price: parseFloat(newPrice),
          cost_price: savedData.cost_price,
          profit: resultData.profit,
          profit_margin: resultData.profit_margin
        });
      }

      await loadItemPricingData();
      refetchPricing();
      setEditingPriceItemId(null);

      toast({
        title: "Sucesso!",
        description: "Preço atualizado e margem recalculada"
      });
    } catch (error: any) {
      console.error("Error updating price:", error);
      toast({
        title: "Erro ao atualizar",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const handleUpdateTaxRate = () => {
    if (!currentAccount) {
      toast({
        title: "Conta não carregada",
        description: "Tente novamente em alguns segundos.",
        variant: "destructive",
      });
      return;
    }

    setTaxInput((currentAccount.tax_rate ?? 0).toString());
    setTaxDialogOpen(true);
  };

  const handleConfirmTaxUpdate = async () => {
    if (!linkedOwnerId) return;

    const taxValue = parseFloat(taxInput.replace(',', '.'));

    if (Number.isNaN(taxValue) || taxValue < 0 || taxValue > 100) {
      toast({
        title: "Valor inválido",
        description: "Informe um percentual de imposto entre 0 e 100.",
        variant: "destructive",
      });
      return;
    }

    try {
      setSavingTax(true);
      const data = await apiPut('/api/auth/update-client', {
        owner_id: linkedOwnerId,
        tax_rate: taxValue,
      });

      if (data.error) throw new Error(data.error);

      await logAction('aliquota_alterada', {
        account_name: currentAccount?.client_name,
        ml_user_id: currentAccount?.ml_user_id,
        old_tax_rate: currentAccount?.tax_rate || 0,
        new_tax_rate: taxValue,
      });

      toast({
        title: "Alíquota salva",
        description: "A nova alíquota foi registrada com sucesso.",
      });
      
      setTaxDialogOpen(false);
      // Abrir o diálogo de recalculo após salvar a alíquota
      setRecalcDialogOpen(true);
      refetchPricing();
    } catch (error: any) {
      console.error("Error updating tax rate:", error);
      toast({
        title: "Erro ao atualizar",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSavingTax(false);
    }
  };

  const handleRecalculateAll = async () => {
    if (!linkedOwnerId) return;
    
    setIsRecalculating(true);
    try {
      const taxValue = parseFloat(taxInput.replace(',', '.'));
      await apiPost('/api/ml/prices/recalculate-all', {
        owner_id: linkedOwnerId,
        tax_rate: taxValue
      });
      
      toast({
        title: "Recalculo finalizado",
        description: "Todos os seus anúncios precificados foram atualizados com a nova alíquota."
      });
      
      setRecalcDialogOpen(false);
      refetchPricing();
    } catch (error: any) {
      console.error("Error recalculating all:", error);
      toast({
        title: "Erro no recalculo",
        description: error.message || "Ocorreu um erro ao recalcular. Tente novamente.",
        variant: "destructive"
      });
    } finally {
      setIsRecalculating(false);
    }
  };

  // Persistent Syncing State UI - APENAS na primeira sincronização (quando não há anúncios)
  if (isCurrentlySyncing && listings.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="relative mb-10">
          <div className="absolute inset-0 bg-blue-100 rounded-full animate-ping opacity-20" />
          <div className="relative h-28 w-28 bg-white rounded-full flex items-center justify-center shadow-2xl border-4 border-blue-50">
            <RefreshCw className="h-14 w-14 text-blue-600 animate-spin" style={{ animationDuration: '3s' }} />
          </div>
        </div>

        <h2 className="text-3xl font-black text-slate-900 mb-4 animate-pulse">Sincronização em Curso</h2>
        <p className="text-slate-500 font-medium max-w-md mb-10 leading-relaxed">
          O Robô MercadoMind está realizando uma varredura completa na sua conta. Isso pode levar alguns minutos dependendo da quantidade de anúncios.
        </p>

        <div className="w-full max-w-sm space-y-4">
          <div className="flex justify-between items-end mb-2">
            <span className="text-xs font-black text-blue-600 uppercase tracking-widest flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
              </span>
              Processando Esteira
            </span>
            <span className="text-sm font-black text-slate-900">{syncStatus?.progress || 0}%</span>
          </div>
          <div className="h-4 w-full bg-blue-100/50 rounded-full border border-blue-100 overflow-hidden p-1">
            <div
              className="h-full bg-primary rounded-full transition-all duration-1000 ease-out shadow-[0_0_15px_rgba(37,99,235,0.4)]"
              style={{ width: `${Math.max(syncStatus?.progress || 0, 5)}%` }}
            />
          </div>
        </div>

        <p className="mt-12 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Você pode navegar para outras abas, a varredura continuará em segundo plano.</p>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={100}>
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        <div className="flex-1 flex flex-col">
          <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
            <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
              <div>
                <h1 className="text-xl md:text-2xl font-bold text-slate-900">Meus Anúncios</h1>
              </div>
              <div className="flex items-center gap-2">
                {(!currentAccount || !currentAccount.ml_user_id || currentAccount.ml_user_id === 'null') && isCliente(role) ? (
                  <Button
                    onClick={() => window.location.href = '/autorizar-ml'}
                    className="font-bold h-9 bg-primary hover:bg-primary-dark text-white px-4 gap-2"
                  >
                    <Link className="h-4 w-4" />
                    CONECTAR CONTA
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleExportListings}
                      disabled={isExporting || pricingLoading || listings.length === 0}
                      className="font-bold h-8 md:h-9 bg-white border-slate-200 text-slate-700 hover:bg-slate-50 px-3 md:px-4 gap-2 transition-all"
                    >
                      {isExporting ? (
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      <span className="hidden sm:inline">{isExporting ? "Exportando..." : "Exportar anúncios"}</span>
                      {isExporting && <span className="sm:hidden">Exportando...</span>}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleManualSync}
                      disabled={isCurrentlySyncing}
                      className="font-bold h-8 md:h-9 bg-white border-slate-200 text-slate-700 hover:bg-slate-50 px-3 md:px-4 gap-2 transition-all"
                    >
                      {isCurrentlySyncing ? (
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      ) : (
                        <RefreshCw className="h-4 w-4" />
                      )}
                      <span className="hidden sm:inline">{isCurrentlySyncing ? "Sincronizando..." : "Sincronizar"}</span>
                      {isCurrentlySyncing && <span className="sm:hidden">Sinc...</span>}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>

          <Dialog open={taxDialogOpen} onOpenChange={setTaxDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Configurações de Imposto</DialogTitle>
                <DialogDescription>Ajuste a alíquota de imposto para atualizar sua precificação.</DialogDescription>
              </DialogHeader>
              <div className="py-4">
                <div className="space-y-2">
                  <Label htmlFor="taxRate">Alíquota de Imposto (%)</Label>
                  <Input
                    id="taxRate"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={taxInput}
                    onChange={(e) => setTaxInput(e.target.value)}
                  />
                  <p className="text-[10px] text-slate-500 font-medium leading-relaxed italic">
                    * Esta alíquota será usada como base para o cálculo de lucro de todos os seus anúncios.
                  </p>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setTaxDialogOpen(false)} disabled={savingTax}>Cancelar</Button>
                <Button onClick={handleConfirmTaxUpdate} disabled={savingTax} className="font-bold">
                  {savingTax ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  SALVAR ALTERAÇÃO
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Diálogo de Recalculo Total */}
          <Dialog open={recalcDialogOpen} onOpenChange={(open) => !isRecalculating && setRecalcDialogOpen(open)}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <RefreshCw className={cn("h-5 w-5 text-blue-600", isRecalculating && "animate-spin")} />
                  Recalcular Margens
                </DialogTitle>
                <DialogDescription>
                  Você alterou a alíquota de imposto. Deseja recalcular o lucro de todos os seus anúncios precificados agora?
                </DialogDescription>
              </DialogHeader>
              
              {isRecalculating ? (
                <div className="py-10 flex flex-col items-center justify-center space-y-4">
                  <div className="relative">
                    <div className="h-16 w-16 border-4 border-blue-100 rounded-full animate-pulse" />
                    <Loader2 className="h-8 w-8 text-blue-600 animate-spin absolute inset-0 m-auto" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-black text-slate-900 uppercase tracking-widest">Recalculando...</p>
                    <p className="text-xs text-slate-500 mt-1">Isso pode levar alguns instantes.</p>
                  </div>
                </div>
              ) : (
                <div className="py-4">
                  <Alert className="bg-blue-50 border-blue-100 text-blue-800">
                    <Info className="h-4 w-4" />
                    <AlertDescription className="text-xs font-medium">
                      O sistema percorrerá todos os anúncios que possuem custo cadastrado e atualizará o lucro líquido com base na nova alíquota de <strong>{taxInput}%</strong>.
                    </AlertDescription>
                  </Alert>
                </div>
              )}
              
              <DialogFooter className="gap-2 sm:gap-0">
                <Button 
                  variant="ghost" 
                  onClick={() => setRecalcDialogOpen(false)} 
                  disabled={isRecalculating}
                  className="text-slate-500 font-bold"
                >
                  MAIS TARDE
                </Button>
                <Button 
                  onClick={handleRecalculateAll} 
                  disabled={isRecalculating}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6"
                >
                  RECALCULAR AGORA
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <div className="flex-1 px-4 py-6 md:px-6 md:py-8 space-y-6">
            {needsReconnect && !authLoading && !accountsLoading && (
              <Alert className="bg-orange-50 border-orange-200 text-orange-800 rounded-2xl animate-in font-bold mb-6">
                <AlertCircle className="h-5 w-5 text-orange-600" />
                <AlertTitle className="font-black text-xs uppercase tracking-widest">Atenção: Integração Expirada</AlertTitle>
                <AlertDescription className="text-sm font-medium">
                  Perdemos o acesso à sua conta do Mercado Livre. Para que o robô continue trabalhando e seus anúncios fiquem atualizados, você precisa reconectar.
                  <Button

                    className="bg-orange-600 hover:bg-orange-700 text-white font-bold whitespace-nowrap"
                    onClick={() => window.location.href = '/autorizar-ml'}
                  >Reconectar Conta
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {neverConnected && !authLoading && !accountsLoading && (
              <Alert className="bg-blue-50 border-blue-200 text-blue-800 rounded-2xl animate-in font-bold mb-6">
                <AlertCircle className="h-5 w-5 text-blue-600" />
                <AlertTitle className="font-black text-xs uppercase tracking-widest">Conecte sua Conta</AlertTitle>
                <AlertDescription className="text-sm font-medium">
                  Parece que você ainda não vinculou seu Mercado Livre. Conecte agora para começar a gerenciar seus anúncios!
                  <Button
                    variant="link"
                    className="text-blue-700 font-bold p-0 ml-2 h-auto"
                    onClick={() => window.location.href = '/autorizar-ml'}
                  >
                    Vincular Mercado Livre
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* High Level Stats */}
            {/* High Level Stats */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className="bg-white border-slate-200 shadow-sm overflow-hidden h-20">
                <CardContent className="p-4 h-full flex items-center">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-blue-50 rounded-lg">
                      <ShoppingBag className="h-5 w-5 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total de Anúncios</p>
                      <p className="text-xl font-black text-slate-900 leading-none">{pricingData?.pagination.total ?? listings.length}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white border-slate-200 shadow-sm overflow-hidden h-20">
                <CardContent className="p-4 h-full flex items-center">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 rounded-lg">
                      <Package className="h-5 w-5 text-emerald-600" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Itens Ativos</p>
                      <p className="text-xl font-black text-slate-900 leading-none">{listings.filter(i => i.status === 'active').length}+</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            {/* Search and Filter */}
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 h-5 w-5 text-slate-400" />
                <Input
                  placeholder="Buscar título ou ID..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-12 h-11 md:h-12 bg-white border-slate-200 shadow-sm rounded-xl focus:ring-blue-600 focus:border-blue-600 transition-all text-sm font-medium"
                />
                {skuLoading && (
                  <div className="absolute right-4 top-1/2 transform -translate-y-1/2">
                    <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className={`h-11 md:h-12 flex-1 md:flex-none px-4 md:px-6 rounded-xl border-slate-200 bg-white shadow-sm flex items-center gap-3 font-bold transition-all ${activeFilters.length > 0 ? "text-blue-600 border-blue-100 bg-blue-50/30" : "text-slate-600 hover:bg-slate-50"}`}>
                      <Filter className="h-4 w-4" />
                      <span className="text-sm">
                        {activeFilters.length === 0
                          ? "Filtros"
                          : `${activeFilters.length} ${activeFilters.length === 1 ? "Filtro" : "Filtros"}`}
                      </span>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-[85vw] md:w-64 rounded-xl shadow-xl border-slate-100 p-2">
                    <div className="p-2 border-b border-slate-50 mb-1">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filtrar por Categoria</p>
                    </div>
                    {filterOptions.map((option) => (
                      <DropdownMenuItem
                        key={option.id}
                        className={cn(
                          "flex items-center justify-between py-3 px-3 rounded-lg cursor-pointer transition-colors mb-0.5",
                          activeFilters.includes(option.id) ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"
                        )}
                        onClick={(e) => {
                          e.preventDefault();
                          toggleFilter(option.id);
                        }}
                      >
                        <div className="flex items-center gap-3">
                          <option.icon className={cn("h-4 w-4", activeFilters.includes(option.id) ? "text-blue-600" : "text-slate-400")} />
                          <span className="text-xs font-bold">{option.label}</span>
                        </div>
                        {activeFilters.includes(option.id) && (
                          <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                        )}
                      </DropdownMenuItem>
                    ))}
                    {activeFilters.length > 0 && (
                      <>
                        <div className="h-px bg-slate-100 my-1" />
                        <DropdownMenuItem
                          className="text-xs font-bold text-red-600 focus:text-red-700 focus:bg-red-50 py-3 px-3 rounded-lg justify-center cursor-pointer"
                          onClick={() => setActiveFilters([])}
                        >
                          Limpar Filtros
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  variant="outline"
                  size="icon"
                  className="h-11 md:h-12 w-11 md:w-12 rounded-xl border-slate-200 bg-white"
                  onClick={handleUpdateTaxRate}
                >
                  <DollarSign className="h-5 w-5 text-slate-600" />
                </Button>
              </div>
            </div>

            {/* Barra de Progresso Discreta (quando já existem anúncios) */}
            {isCurrentlySyncing && listings.length > 0 && (
              <div className="space-y-1 mb-4">
                <div className="flex justify-between items-center px-1">
                  <span className="text-[10px] font-bold text-blue-600 uppercase tracking-tighter flex items-center gap-1.5">
                    <RefreshCw className="h-3 w-3 animate-spin" />
                    Atualizando anúncios ({syncStatus?.progress || 0}%)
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

            {isInitialLoad && (pricingLoading || isSyncing) && listings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-dashed border-slate-300">
                <div className="relative mb-6">
                  <div className="absolute inset-0 bg-blue-100 rounded-full animate-ping opacity-20" />
                  <div className="relative bg-white p-4 rounded-full border border-blue-100 shadow-sm">
                    <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
                  </div>
                </div>
                <h3 className="text-lg font-black text-slate-900 mb-2">Sincronizando com Mercado Livre</h3>
                <p className="text-slate-500 font-medium text-center max-w-xs">Aguarde enquanto carregamos seus anúncios para o painel.</p>
              </div>
            ) : listings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-dashed border-blue-200 bg-blue-50/20">
                <div className="h-16 w-16 bg-blue-100 rounded-full flex items-center justify-center mb-6">
                  <ShoppingBag className="h-8 w-8 text-blue-600" />
                </div>
                <h3 className="text-xl font-black text-slate-900 mb-2">
                  {(!currentAccount || !currentAccount.ml_user_id || currentAccount.ml_user_id === 'null') && isCliente(role) ? "Conecte sua conta" : "Sua conta está vazia"}
                </h3>
                <p className="text-slate-500 font-medium text-center max-w-sm mb-8">
                  {(!currentAccount || !currentAccount.ml_user_id || currentAccount.ml_user_id === 'null') && isCliente(role)
                    ? "Para visualizar seus anúncios e começar a precificar, você precisa conectar sua conta do Mercado Livre."
                    : "Ainda não sincronizamos seus anúncios. Clique no botão abaixo para começar a sincronização completa."}
                </p>
                {(!currentAccount || !currentAccount.ml_user_id || currentAccount.ml_user_id === 'null') && isCliente(role) ? (
                  <Button
                    onClick={() => window.location.href = '/autorizar-ml'}
                    className="bg-primary hover:bg-primary-dark text-white font-black px-10 py-6 rounded-xl shadow-lg shadow-primary/20 transition-all hover:scale-105 active:scale-95 text-base"
                  >
                    <Link className="mr-2 h-5 w-5" />
                    CONECTAR MINHA CONTA
                  </Button>
                ) : (
                  <Button
                    onClick={handleManualSync}
                    disabled={isCurrentlySyncing}
                    className="bg-primary hover:bg-primary-dark text-white font-black px-10 py-6 rounded-xl shadow-lg shadow-primary/20 transition-all hover:scale-105 active:scale-95 text-base"
                  >
                    {isCurrentlySyncing ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <RefreshCw className="mr-2 h-5 w-5" />}
                    {isCurrentlySyncing ? "SINCRONIZANDO..." : "SINCRONIZAR ANÚNCIOS AGORA"}
                  </Button>
                )}
              </div>
            ) : (
              <>
                {/* Active Filters Display */}
                {activeFilters.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-4">
                    {activeFilters.map(filterId => {
                      const label = filterOptions.find(o => o.id === filterId)?.label;
                      return (
                        <Badge key={filterId} className="bg-blue-100 text-blue-700 hover:bg-blue-200 border-none px-3 py-1 text-[10px] font-black uppercase tracking-wider flex items-center gap-2">
                          {label}
                          <button onClick={() => toggleFilter(filterId)} className="p-0.5 hover:bg-blue-200 rounded-full transition-colors">
                            <Loader2 className="h-3 w-3 rotate-45" /> {/* Close icon substitute if missing */}
                          </button>
                        </Badge>
                      );
                    })}
                  </div>
                )}

                {/* Content Area */}
                {pricingLoading ? (
                  <div className="grid grid-cols-1 gap-4">
                    {[1, 2, 3, 4, 5].map(i => (
                      <Skeleton key={i} className="h-32 w-full rounded-2xl" />
                    ))}
                  </div>
                ) : filteredListings.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
                    <div className="h-20 w-20 bg-slate-100 rounded-full flex items-center justify-center">
                      <Package className="h-10 w-10 text-slate-300" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">Nenhum anúncio encontrado</h3>
                      <p className="text-sm text-slate-500">Tente ajustar seus filtros ou busca.</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Mobile View / Desktop Switcher */}
                    {/* Mobile Cards */}
                    <div className="grid grid-cols-1 md:hidden gap-4">
                      {filteredListings.map(item => (
                        <Card key={item.id} className="border-none shadow-md bg-white overflow-hidden rounded-2xl">
                          <CardContent className="p-4">
                            <div className="flex items-start gap-3">
                              <div className="h-16 w-16 rounded-xl border border-slate-100 p-0.5 bg-white shrink-0 overflow-hidden">
                                <img src={item.thumbnail} alt="" className="h-full w-full object-contain" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="font-bold text-slate-900 text-sm line-clamp-2 leading-tight">{item.title}</h3>
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-slate-400">
                                        <MoreVertical className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg border-slate-100">
                                      <DropdownMenuItem className="text-xs font-bold py-2.5" onClick={() => openPricingDialog(item)}>
                                        <DollarSign className="h-3.5 w-3.5 mr-2" /> Precificação
                                      </DropdownMenuItem>
                                      <DropdownMenuItem className="text-xs font-bold py-2.5" onClick={() => window.open(item.permalink, '_blank')}>
                                        <ExternalLink className="h-3.5 w-3.5 mr-2" /> Ver no ML
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                                <div className="flex items-center gap-2 mt-1">
                                  {item.logistic_type === 'fulfillment' && (
                                    <Badge className="bg-emerald-500 text-white border-none text-[8px] font-black h-4 px-1">FULL</Badge>
                                  )}
                                  <span className="text-[9px] font-bold text-slate-400 uppercase">{item.id}</span>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-slate-50">
                              <div className="text-center">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter mb-1">Preço</p>
                                <p className="font-bold text-slate-900 text-xs truncate">
                                  {item.price ? `R$ ${item.price.toLocaleString('pt-BR')}` : '-'}
                                </p>
                              </div>
                              <div className="text-center">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter mb-1">Estoque</p>
                                <p className={cn("font-bold text-xs", (item.available_quantity || 0) < 5 ? "text-red-600" : "text-slate-900")}>
                                  {item.available_quantity || 0}
                                </p>
                              </div>
                              <div className="text-center">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter mb-1">Margem</p>
                                {itemPricingData[item.id]?.profit_margin !== undefined ? (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Badge className={cn("text-[10px] font-black h-5 px-1.5 shadow-none cursor-help", Number(itemPricingData[item.id].profit_margin) > 0 ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600")}>
                                        {Number(itemPricingData[item.id].profit_margin).toFixed(1)}%
                                      </Badge>
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="bg-slate-900 border-slate-800 text-white p-3 shadow-2xl w-56">
                                      <div className="space-y-1.5">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2 border-b border-white/10 pb-1">Composição de Custos</p>
                                        <div className="flex justify-between gap-4 text-[11px]">
                                          <span className="text-slate-400">Custo Produto:</span>
                                          <span className="font-bold">R$ {Number(itemPricingData[item.id].cost_price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        {(itemPricingData[item.id].extra_cost > 0) && (
                                          <div className="flex justify-between gap-4 text-[11px]">
                                            <span className="text-slate-400">Custo Extra:</span>
                                            <span className="font-bold text-orange-400">R$ {Number(itemPricingData[item.id].extra_cost).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                          </div>
                                        )}
                                        <div className="flex justify-between gap-4 text-[11px]">
                                          <span className="text-slate-400">Taxa ML:</span>
                                          <span className="font-bold">R$ {Number(itemPricingData[item.id].ml_fee || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 text-[11px]">
                                          <span className="text-slate-400">Imposto:</span>
                                          <span className="font-bold">R$ {Number(itemPricingData[item.id].tax_amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 text-[11px]">
                                          <span className="text-slate-400">Frete:</span>
                                          <span className="font-bold">R$ {Number(itemPricingData[item.id].shipping_cost || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="border-t border-white/10 mt-2 pt-2 flex justify-between gap-4 text-[11px]">
                                          <span className="font-black text-red-400 uppercase text-[9px]">Total Custos:</span>
                                          <span className="font-black text-red-400">R$ {((Number(itemPricingData[item.id].cost_price || 0)) + (Number(itemPricingData[item.id].extra_cost || 0)) + (Number(itemPricingData[item.id].ml_fee || 0)) + (Number(itemPricingData[item.id].tax_amount || 0)) + (Number(itemPricingData[item.id].shipping_cost || 0))).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="flex justify-between gap-4 text-[11px]">
                                          <span className="font-black text-emerald-400 uppercase text-[9px]">Lucro Líquido:</span>
                                          <span className="font-black text-emerald-400">R$ {Number(itemPricingData[item.id].profit || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                      </div>
                                    </TooltipContent>
                                  </Tooltip>
                                ) : <span className="text-slate-300 text-[10px]">—</span>}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 mt-3">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-9 rounded-xl text-xs font-bold border-blue-100 text-blue-600"
                                onClick={() => {
                                  if (tier === 'free') setShowUpgradeModal(true);
                                  else openPerformanceDialog(item);
                                }}
                              >
                                Qualidade
                              </Button>
                              <Button
                                size="sm"
                                className="h-9 rounded-xl text-xs font-bold bg-primary"
                                onClick={() => openPricingDialog(item)}
                              >
                                Precificar
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>

                    {/* Desktop Table View */}
                    <div className="hidden md:block bg-white rounded-2xl shadow-md border-none overflow-hidden">
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader className="bg-slate-50/50">
                            <TableRow className="hover:bg-transparent border-slate-100">
                              <TableHead className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Anúncio</TableHead>
                              <TableHead className="text-center px-4 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</TableHead>
                              <TableHead className="text-center px-4 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Qualidade</TableHead>
                              <TableHead className="px-4 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Preço ML</TableHead>
                              <TableHead className="px-4 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Qtd Dispo.</TableHead>
                              <TableHead className="px-4 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Margem %</TableHead>
                              <TableHead className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Ações</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredListings.map((item) => (
                              <TableRow key={item.id} className="hover:bg-slate-50/30 transition-colors border-slate-100">
                                <TableCell className="px-6 py-4">
                                  <div className="flex items-center gap-4">
                                    <div className="h-12 w-12 rounded-lg border border-slate-100 p-0.5 bg-white shrink-0 overflow-hidden">
                                      <img src={item.thumbnail} alt="" className="h-full w-full object-contain" />
                                    </div>
                                    <div className="min-w-0 flex flex-col gap-0.5">
                                      <div className="flex items-center gap-2">
                                        <span className="font-bold text-slate-900 text-[13px] line-clamp-1 leading-tight">{item.title}</span>
                                        {item.logistic_type === 'fulfillment' && (
                                          <Badge className="bg-emerald-500 text-white border-none text-[9px] font-black h-4 px-1 shadow-sm flex items-center gap-0.5 shrink-0">
                                            <Zap className="h-2.5 w-2.5 fill-current" /> FULL
                                          </Badge>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        {item.catalog_listing && (
                                          <Badge variant="secondary" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-bold h-5 uppercase">CATÁLOGO</Badge>
                                        )}
                                        <span className="text-[10px] font-bold text-slate-400 uppercase">{item.id}</span>
                                        <span className="text-[10px] font-bold text-slate-400">•</span>
                                        <span className="text-[10px] font-bold text-slate-400 uppercase truncate max-w-[80px]">{item.sku || 'SEM SKU'}</span>
                                      </div>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell className="text-center p-4">
                                  <Badge className={cn("rounded-md px-2 py-0.5 text-[10px] font-black uppercase border-none shadow-none", item.status === 'active' ? "bg-emerald-100 text-emerald-700" : "bg-orange-100 text-orange-700")}>
                                    {item.status === 'active' ? 'Ativo' : 'Pausado'}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-center p-4">
                                  {itemScores[item.id] !== undefined ? (
                                    <Badge className={cn("text-xs font-bold shadow-none", itemScores[item.id] >= 70 ? "bg-emerald-50 text-emerald-600 border-emerald-100" : itemScores[item.id] >= 40 ? "bg-yellow-50 text-yellow-600 border-yellow-100" : "bg-red-50 text-red-600 border-red-100")}>
                                      {itemScores[item.id]}%
                                    </Badge>
                                  ) : (itemScoreStates[item.id] === 'catalog' || itemScoreStates[item.id] === 'inactive') ? (
                                    <div className="flex justify-center"><AlertTriangle className="h-4 w-4 text-orange-400" /></div>
                                  ) : <span className="text-slate-300 text-xs">—</span>}
                                </TableCell>
                                <TableCell className="text-right p-4">
                                  <span className="font-bold text-slate-900 text-sm">
                                    {item.price ? `R$ ${item.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '-'}
                                  </span>
                                </TableCell>
                                <TableCell className="text-right p-4">
                                  <div className="flex flex-col items-end">
                                    <span className={cn("font-bold text-sm", (item.available_quantity || 0) < 5 ? "text-red-600" : "text-slate-900")}>
                                      {item.available_quantity || 0}
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell className="text-right p-4">
                                  {itemPricingData[item.id]?.profit_margin !== undefined ? (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Badge className={cn("text-xs font-bold shadow-none cursor-help", Number(itemPricingData[item.id].profit_margin) > 0 ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-red-50 text-red-600 border-red-100")}>
                                          {Number(itemPricingData[item.id].profit_margin).toFixed(2)}%
                                        </Badge>
                                      </TooltipTrigger>
                                      <TooltipContent side="left" className="bg-slate-900 border-slate-800 text-white p-4 shadow-2xl w-64">
                                        <div className="space-y-2">
                                          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2 border-b border-white/10 pb-1">Composição de Custos</p>
                                          <div className="flex justify-between gap-4 text-xs">
                                            <span className="text-slate-400">Custo Produto:</span>
                                            <span className="font-bold">R$ {Number(itemPricingData[item.id].cost_price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                          </div>
                                          {(itemPricingData[item.id].extra_cost > 0) && (
                                            <div className="flex justify-between gap-4 text-xs">
                                              <span className="text-slate-400">Custo Extra:</span>
                                              <span className="font-bold text-orange-400">R$ {Number(itemPricingData[item.id].extra_cost).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                            </div>
                                          )}
                                          <div className="flex justify-between gap-4 text-xs">
                                            <span className="text-slate-400">Taxa ML:</span>
                                            <span className="font-bold">R$ {Number(itemPricingData[item.id].ml_fee || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                          </div>
                                          <div className="flex justify-between gap-4 text-xs">
                                            <span className="text-slate-400">Imposto:</span>
                                            <span className="font-bold">R$ {Number(itemPricingData[item.id].tax_amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                          </div>
                                          <div className="flex justify-between gap-4 text-xs">
                                            <span className="text-slate-400">Frete:</span>
                                            <span className="font-bold">R$ {Number(itemPricingData[item.id].shipping_cost || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                          </div>
                                          <div className="border-t border-white/10 mt-3 pt-3 flex justify-between gap-4 text-sm font-bold">
                                            <span className="text-red-400 uppercase text-[10px] font-black">Total Custos:</span>
                                            <span className="text-red-400">R$ {((Number(itemPricingData[item.id].cost_price || 0)) + (Number(itemPricingData[item.id].extra_cost || 0)) + (Number(itemPricingData[item.id].ml_fee || 0)) + (Number(itemPricingData[item.id].tax_amount || 0)) + (Number(itemPricingData[item.id].shipping_cost || 0))).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                          </div>
                                          <div className="flex justify-between gap-4 text-sm font-bold">
                                            <span className="text-emerald-400 uppercase text-[10px] font-black">Lucro Líquido:</span>
                                            <span className="text-emerald-400">R$ {Number(itemPricingData[item.id].profit || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                          </div>
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  ) : <span className="text-slate-300 text-xs">—</span>}
                                </TableCell>
                                <TableCell className="text-right px-6 py-4">
                                  <div className="flex items-center justify-end gap-2">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-8 rounded-lg text-xs font-bold text-blue-600 bg-blue-50 border-blue-100 hover:bg-blue-100 px-4"
                                      onClick={() => {
                                        if (tier === 'free') setShowUpgradeModal(true);
                                        else openPerformanceDialog(item);
                                      }}
                                    >
                                      Detalhes
                                    </Button>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-slate-400">
                                          <MoreVertical className="h-4 w-4" />
                                        </Button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg">
                                        <DropdownMenuItem className="text-xs font-bold py-2.5" onClick={() => openPricingDialog(item)}>
                                          <DollarSign className="h-3.5 w-3.5 mr-2 text-emerald-600" /> Precificação
                                        </DropdownMenuItem>
                                        <DropdownMenuItem className="text-xs font-bold py-2.5" onClick={() => window.open(item.permalink, '_blank')}>
                                          <ExternalLink className="h-3.5 w-3.5 mr-2 text-blue-600" /> Ver no ML
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  </div>
                )}

                {pricingData?.pagination && pricingData.pagination.total_pages > 1 && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      Exibindo {((pricingData.pagination.page - 1) * pricingData.pagination.page_size) + 1}–{Math.min(pricingData.pagination.page * pricingData.pagination.page_size, pricingData.pagination.total)} de {pricingData.pagination.total} anúncios
                    </p>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <Button type="button" variant="outline" size="sm" disabled={pricingData.pagination.page <= 1} onClick={() => { setListingsPage(pricingData.pagination.page - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-xl">
                        <ChevronLeft className="mr-1 h-4 w-4" /> Anterior
                      </Button>
                      <span className="min-w-24 text-center text-sm font-bold text-slate-700">
                        Página {pricingData.pagination.page} de {pricingData.pagination.total_pages}
                      </span>
                      <Button type="button" variant="outline" size="sm" disabled={pricingData.pagination.page >= pricingData.pagination.total_pages} onClick={() => { setListingsPage(pricingData.pagination.page + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-xl">
                        Próxima <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Pricing Dialog */}
          <Dialog open={pricingDialogOpen} onOpenChange={setPricingDialogOpen}>
            <DialogContent className="max-w-md p-4 md:p-6">
              <DialogHeader className="pb-2">
                <DialogTitle className="text-base">Precificar Anúncio</DialogTitle>
                <DialogDescription className="text-xs line-clamp-1">
                  {selectedItem?.title}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="cost" className="text-[10px] uppercase font-bold text-slate-500">Custo UN (R$)</Label>
                    <Input
                      id="cost"
                      type="number"
                      step="0.01"
                      value={pricingCost}
                      onChange={(e) => setPricingCost(e.target.value)}
                      placeholder="0.00"
                      className="h-9 font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="extraCost" className="text-[10px] uppercase font-bold text-slate-500">Extra (R$)</Label>
                    <Input
                      id="extraCost"
                      type="number"
                      step="0.01"
                      value={pricingExtraCost}
                      onChange={(e) => setPricingExtraCost(e.target.value)}
                      placeholder="0.00"
                      className="h-9 font-bold border-orange-100 focus:ring-orange-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="price" className="text-[10px] uppercase font-bold text-slate-500">Venda (R$)</Label>
                    <Input
                      id="price"
                      type="number"
                      step="0.01"
                      value={pricingFinalPrice}
                      onChange={(e) => setPricingFinalPrice(e.target.value)}
                      placeholder="0.00"
                      className="h-9 font-bold border-blue-100 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <Button
                  onClick={handleCalculatePricing}
                  disabled={calculatingPricing || !pricingCost || !pricingFinalPrice}
                  className="w-full h-9 text-sm"
                >
                  {calculatingPricing ? (
                    <>
                      <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                      Calculando...
                    </>
                  ) : (
                    "Calcular"
                  )}
                </Button>

                {pricingResult && (
                  <div className="space-y-2">
                    {/* Custos Section */}
                    <div className="space-y-1 p-3 rounded-lg bg-muted/50">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium">Custo do produto</span>
                        <span className="font-bold">R$ {parseFloat(pricingCost).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium">Custo Extra</span>
                        <span className="font-bold text-orange-600">R$ {parseFloat(pricingExtraCost || "0").toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium">Taxa ML</span>
                        <span className="font-bold">R$ {Number(pricingResult.ml_fee || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium">Imposto ({currentAccount?.tax_rate || 0}%)</span>
                        <span className="font-bold">R$ {Number(pricingResult.tax_amount || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium">Frete</span>
                        <span className="font-bold">R$ {Number(pricingResult.shipping_cost || 0).toFixed(2)}</span>
                      </div>
                      <div className="border-t pt-1.5 mt-1.5">
                        <div className="flex justify-between items-center">
                          <span className="text-sm font-semibold text-destructive">Custos totais</span>
                          <span className="font-bold text-destructive">
                            R$ {(parseFloat(pricingCost) + parseFloat(pricingExtraCost || "0") + (pricingResult.ml_fee || 0) + (pricingResult.tax_amount || 0) + (pricingResult.shipping_cost || 0)).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Margem Section */}
                    <div className="space-y-1 p-3 rounded-lg bg-muted/50">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground">Preço de venda</span>
                        <span className="font-medium">R$ {parseFloat(pricingFinalPrice).toFixed(2)}</span>
                      </div>
                      <div className="border-t pt-1.5 mt-1.5">
                        <div className="flex justify-between items-center">
                          <span className="text-sm font-semibold text-green-600">Margem de contribuição</span>
                          <span className="font-bold text-green-600">
                            R$ {Number(pricingResult.profit || 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center mt-1">
                          <span className="text-xs text-muted-foreground">Margem %</span>
                          <span className={`text-sm font-semibold ${(Number(pricingResult.profit_margin || 0)) > 10 ? 'text-green-600' : 'text-orange-600'}`}>
                            {Number(pricingResult.profit_margin || 0).toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter className="pt-2">
                <Button variant="outline" size="sm" onClick={() => setPricingDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  size="sm"
                  onClick={handleSavePricing}
                  disabled={savingPricing || !pricingResult}
                >
                  {savingPricing ? (
                    <>
                      <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    "Salvar Precificação"
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Performance (Quality) Dialog */}
          <Dialog open={performanceDialogOpen} onOpenChange={setPerformanceDialogOpen}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border-none shadow-2xl p-0">
              <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-6 text-white relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-10">
                  <BarChart3 className="h-24 w-24" />
                </div>
                <Badge className="bg-white/20 text-white border-white/30 mb-3 hover:bg-white/30 backdrop-blur-sm shadow-none text-[10px]">
                  Qualidade do Anúncio
                </Badge>
                <DialogTitle className="text-xl font-black mb-2 leading-tight">
                  {selectedItem?.title}
                </DialogTitle>
                <div className="flex items-center gap-4 mt-4">
                  <div className="flex flex-col">
                    <span className="text-blue-100 text-[10px] font-bold uppercase tracking-wider mb-1">Score Atual</span>
                    <div className="flex items-end gap-1">
                      <span className="text-lg font-black">
                        {performanceData?.score !== undefined
                          ? `${performanceData.score}%`
                          : (itemScoreStates[selectedItem?.id || ''] === 'catalog' || itemScoreStates[selectedItem?.id || ''] === 'inactive')
                            ? 'Catálogo / Inativo'
                            : '--'}
                      </span>
                    </div>
                  </div>
                  <div className="w-px h-10 bg-white/20" />
                  <div className="flex flex-col">
                    <span className="text-blue-100 text-[10px] font-bold uppercase tracking-wider mb-1">Nível</span>
                    <span className="text-lg font-black uppercase tracking-tight">
                      {performanceData?.level_wording ||
                        performanceData?.level ||
                        ((itemScoreStates[selectedItem?.id || ''] === 'catalog' || itemScoreStates[selectedItem?.id || ''] === 'inactive') ? 'CATÁLOGO / INATIVO' : '--')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-6">
                {loadingPerformance ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <Loader2 className="h-10 w-10 animate-spin text-blue-600 mb-4" />
                    <p className="text-slate-500 font-bold uppercase text-[11px] tracking-widest">Analisando detalhes...</p>
                  </div>
                ) : performanceData?.pending ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center px-10">
                    <Loader2 className="h-12 w-12 animate-spin text-blue-500 mb-4" />
                    <p className="text-slate-700 font-bold">Atualizando a qualidade deste anÃºncio</p>
                    <p className="text-slate-500 text-sm mt-2">
                      O processamento continua em segundo plano. Abra novamente em alguns instantes.
                    </p>
                  </div>
                ) : performanceData ? (
                  <div className="space-y-8">
                    {/* Objetivos Pendentes */}
                    <div>
                      <h4 className="text-slate-900 font-black text-lg mb-4 flex items-center gap-2">
                        <AlertTriangle className="h-5 w-5 text-orange-500" />
                        O que você precisa melhorar
                      </h4>
                      <div className="grid gap-3">
                        {performanceData.buckets?.map((bucket: any) => (
                          bucket.variables?.filter((v: any) => v.status === 'PENDING').map((variable: any) => (
                            variable.rules?.filter((r: any) => r.status === 'PENDING').map((rule: any) => (
                              <Card key={rule.key} className="border-slate-100 bg-slate-50/50 hover:bg-white hover:border-blue-100 transition-all cursor-default overflow-hidden group">
                                <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                  <div className="flex flex-col gap-1">
                                    <span className="text-[10px] font-black text-blue-600 uppercase tracking-tighter">{bucket.title} — {variable.title}</span>
                                    <p className="text-slate-700 font-bold text-sm leading-snug group-hover:text-slate-900">{rule.wordings?.title}</p>
                                  </div>
                                  <Button
                                    size="sm"
                                    className="h-9 px-4 rounded-xl bg-white text-blue-600 border border-blue-100 hover:bg-primary hover:text-white hover:border-blue-600 transition-all font-bold text-xs shadow-sm"
                                    onClick={() => window.open(rule.wordings?.link, '_blank')}
                                  >
                                    <ExternalLink className="h-3 w-3 mr-2" />
                                    {rule.wordings?.label || 'Resolver agora'}
                                  </Button>
                                </CardContent>
                              </Card>
                            ))
                          ))
                        ))}
                        {(!performanceData.buckets || performanceData.buckets.every((b: any) =>
                          !b.variables?.some((v: any) => v.status === 'PENDING')
                        )) && (
                          <div className="bg-emerald-50 border border-emerald-100 p-6 rounded-2xl flex flex-col items-center text-center">
                            <CheckCircle2 className="h-12 w-12 text-emerald-500 mb-3" />
                            <p className="text-emerald-900 font-black text-lg">Seu anúncio é impecável!</p>
                            <p className="text-emerald-700 text-sm font-medium">Todos os objetivos de qualidade foram atingidos.</p>
                          </div>
                        )}
                      </div>
                    </div>

                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-20 text-center px-10">
                    <Package className="h-12 w-12 text-slate-200 mb-4" />
                    <p className="text-slate-500 font-medium">
                      {performanceErrorMsg || "Nenhum dado detalhado encontrado para este anúncio."}
                    </p>
                  </div>
                )}
              </div>

              <DialogFooter className="p-4 bg-slate-50 border-t border-slate-100 rounded-b-2xl">
                <Button
                  variant="ghost"
                  onClick={() => setPerformanceDialogOpen(false)}
                  className="font-bold text-slate-500 hover:text-slate-900"
                >
                  Fechar Painel
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Modal de Recalculo */}
          <AlertDialog open={recalcDialogOpen} onOpenChange={(open) => !isRecalculating && setRecalcDialogOpen(open)}>
            <AlertDialogContent className="w-[92%] max-w-[440px] p-0 border-none rounded-3xl overflow-hidden shadow-2xl">
              <div className="p-6 bg-gradient-to-br from-indigo-600 via-blue-600 to-slate-900 text-white">
                <div className="flex flex-col items-center text-center gap-4">
                  <div className="p-4 bg-white/20 rounded-2xl backdrop-blur-md">
                    <RefreshCw className={cn("h-8 w-8 text-white", isRecalculating && "animate-spin")} />
                  </div>
                  <div className="space-y-1">
                    <AlertDialogTitle className="text-xl font-black">
                      Recalcular Precificações?
                    </AlertDialogTitle>
                    <AlertDialogDescription className="text-blue-100 font-medium text-sm">
                      Você alterou a alíquota de imposto. Deseja atualizar todos os seus anúncios com o novo valor agora?
                    </AlertDialogDescription>
                  </div>
                </div>
              </div>

              <div className="p-6 bg-white space-y-5">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex items-start gap-3">
                  <Info className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-700 uppercase tracking-tight">O que acontecerá?</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      O sistema irá varrer todos os seus produtos precificados e atualizar a margem de lucro e lucro líquido baseando-se no novo imposto.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <Button 
                    className="h-12 bg-blue-600 hover:bg-blue-700 text-white font-black text-sm rounded-xl shadow-lg shadow-blue-200 transition-all group"
                    onClick={handleRecalculateAll}
                    disabled={isRecalculating}
                  >
                    {isRecalculating ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        RECALCULANDO...
                      </>
                    ) : (
                      "RECALCULAR TUDO AGORA"
                    )}
                  </Button>
                  <Button 
                    variant="ghost" 
                    className="h-12 font-bold text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl"
                    onClick={() => setRecalcDialogOpen(false)}
                    disabled={isRecalculating}
                  >
                    DEIXAR PARA DEPOIS
                  </Button>
                </div>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
      {/* Upgrade Modal */}
      <UpgradeModal
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        feature="Detalhes do Score"
      />
    </TooltipProvider>
  );
}
