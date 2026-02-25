import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { usePricingCache } from "@/hooks/usePricingCache";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Loader2, LogOut, DollarSign, Package, Search, AlertTriangle, RefreshCw, MoreVertical, CheckCircle2, ShoppingBag, Layers, ExternalLink, BarChart3 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarTrigger } from "@/components/ui/sidebar";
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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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
  performance?: {
    score: number;
    level: string;
  };
}

export default function ClientePricing() {
  const { user, role, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  // Use pricing cache
  const { data: pricingData, isLoading: pricingLoading, refetchPricing } = usePricingCache(
    user?.id || null,
    role,
    role === "cliente"
  );

  const [listings, setListings] = useState<ListingItem[]>([]);
  const [linkedOwnerId, setLinkedOwnerId] = useState<string | null>(null);
  const [currentAccount, setCurrentAccount] = useState<any>(null);
  const [isInitialLoad, setIsInitialLoad] = useState(true);

  // Pricing dialog states
  const [pricingDialogOpen, setPricingDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ListingItem | null>(null);
  const [pricingCost, setPricingCost] = useState("");
  const [pricingFinalPrice, setPricingFinalPrice] = useState("");
  const [pricingResult, setPricingResult] = useState<any>(null);
  const [calculatingPricing, setCalculatingPricing] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);

  // Tax rate dialog state
  const [taxDialogOpen, setTaxDialogOpen] = useState(false);
  const [taxInput, setTaxInput] = useState("");
  const [savingTax, setSavingTax] = useState(false);

  // Search states (SKU, title, item_id)
  const [searchQuery, setSearchQuery] = useState("");
  const [skuMatchIds, setSkuMatchIds] = useState<Set<string>>(new Set());
  const [skuLoading, setSkuLoading] = useState(false);

  // Saved pricing data from DB
  const [itemPricingData, setItemPricingData] = useState<Record<string, any>>({});

  // Inline price editing
  const [editingPriceItemId, setEditingPriceItemId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState("");

  // Performance (Quality) dialog states
  const [performanceDialogOpen, setPerformanceDialogOpen] = useState(false);
  const [performanceData, setPerformanceData] = useState<any>(null);
  const [loadingPerformance, setLoadingPerformance] = useState(false);
  const [itemScores, setItemScores] = useState<Record<string, number>>({});

  // Only clientes can access pricing
  useEffect(() => {
    if (!authLoading && role !== "cliente") {
      navigate("/");
    }
  }, [authLoading, role, navigate]);

  // Load data from cache
  useEffect(() => {
    if (role === "cliente" && pricingData) {
      setListings(pricingData.listings);
      setLinkedOwnerId(pricingData.linkedOwnerId);
      setCurrentAccount(pricingData.currentAccount);
      setItemPricingData(pricingData.itemPricingData);
      setIsInitialLoad(false);
    }
  }, [pricingData, role]);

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

  // Local filter by title or item_id
  const filteredListings = listings.filter(item => {
    if (!searchQuery.trim()) return true;

    const query = searchQuery.toLowerCase();

    // Check if it matches SKU (from remote search)
    if (skuMatchIds.has(item.id)) return true;

    // Check if it matches title
    if (item.title?.toLowerCase().includes(query)) return true;

    // Check if it matches item_id (MLB code)
    if (item.id?.toLowerCase().includes(query)) return true;

    return false;
  });

  // Load scores for items (sample the first few to avoid heavy load, or fetch all if not too many)
  useEffect(() => {
    if (filteredListings.length > 0 && linkedOwnerId) {
      // Fetch scores for current page items (limit to first 20 for performance)
      const itemsToFetch = filteredListings.slice(0, 20);
      itemsToFetch.forEach(item => {
        if (itemScores[item.id] === undefined) {
          fetchItemScore(item.id);
        }
      });
    }
  }, [filteredListings.length, linkedOwnerId]);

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
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !linkedOwnerId) return;

      const { data: userData } = await supabase
        .from('user_roles')
        .select('user_name')
        .eq('user_id', session.user.id)
        .single();

      await supabase.from('action_logs').insert({
        owner_id: linkedOwnerId,
        user_id: session.user.id,
        user_name: userData?.user_name || session.user.email || 'Usuário',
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
    setPricingFinalPrice("");
    setPricingResult(null);

    // Load saved pricing if exists
    try {
      const pricingResponse = await apiGet(`/api/ml/pricing?owner_id=${linkedOwnerId}&item_id=${item.id}`);
      const data = pricingResponse.results?.[0];

      if (data) {
        setPricingCost(data.cost_price?.toString() || "");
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

    try {
      const data = await apiGet(`/api/ml/listings/performance/${item.id}`, {
        owner_id: linkedOwnerId
      });
      setPerformanceData(data);
      // Update score in itemScores if available
      if (data.score !== undefined) {
        setItemScores(prev => ({ ...prev, [item.id]: data.score }));
      }
    } catch (error: any) {
      console.error("Error fetching performance:", error);
      toast({
        title: "Erro ao buscar qualidade",
        description: error.message || "Não foi possível carregar os dados de qualidade",
        variant: "destructive"
      });
    } finally {
      setLoadingPerformance(false);
    }
  };

  const fetchItemScore = async (itemId: string) => {
    if (itemScores[itemId] !== undefined) return;
    try {
      const data = await apiGet(`/api/ml/listings/performance/${itemId}`, {
        owner_id: linkedOwnerId
      });
      if (data.score !== undefined) {
        setItemScores(prev => ({ ...prev, [itemId]: data.score }));
      }
    } catch (e) {
      // Silently fail for individual row scores
    }
  };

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
        cost_price: parseFloat(pricingCost)
      });

      setPricingResult(data);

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
        cost_price: parseFloat(pricingCost),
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
    if (!linkedOwnerId) {
      toast({
        title: "Conta não vinculada",
        description: "Não foi possível identificar a conta vinculada.",
        variant: "destructive",
      });
      return;
    }

    const value = parseFloat(taxInput.replace(',', '.'));
    if (Number.isNaN(value) || value < 0 || value > 100) {
      toast({
        title: "Valor inválido",
        description: "Informe um percentual entre 0 e 100.",
        variant: "destructive",
      });
      return;
    }

    try {
      setSavingTax(true);
      const data = await apiPut('/api/auth/update-client', {
        owner_id: linkedOwnerId,
        tax_rate: value,
      });
      if (data.error) throw new Error(data.error);

      await logAction('aliquota_alterada', {
        account_name: currentAccount.client_name,
        ml_user_id: currentAccount.ml_user_id,
        old_tax_rate: currentAccount.tax_rate || 0,
        new_tax_rate: value,
      });

      toast({
        title: "Alíquota atualizada",
        description: `Nova alíquota: ${value}%`,
      });

      setTaxDialogOpen(false);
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

  return (
    <>
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        <div className="flex-1 flex flex-col">
          <div className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50 shadow-soft">
            <div className="px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <SidebarTrigger />
                <div>
                  <h1 className="text-xl font-semibold">Meus Anúncios</h1>
                  {currentAccount && (
                    <p className="text-sm text-muted-foreground">
                      Conta: {currentAccount.client_name || 'Sem nome'}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    refetchPricing();
                    toast({
                      title: "Anúncios recarregados",
                      description: "Os dados foram atualizados com sucesso"
                    });
                  }}
                >
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Recarregar
                </Button>
                <Button variant="outline" size="sm" onClick={handleUpdateTaxRate}>
                  Alterar Imposto
                </Button>
                <Button variant="outline" size="sm" onClick={signOut} className="hover:bg-destructive hover:text-destructive-foreground transition-colors">
                  <LogOut className="mr-2 h-4 w-4" />
                  Sair
                </Button>
              </div>
            </div>
          </div>

          <Dialog open={taxDialogOpen} onOpenChange={setTaxDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Alterar Imposto</DialogTitle>
                <DialogDescription>Defina a alíquota de imposto (0 a 100%).</DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="taxRate">Alíquota (%)</Label>
                <Input
                  id="taxRate"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={taxInput}
                  onChange={(e) => setTaxInput(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setTaxDialogOpen(false)} disabled={savingTax}>Cancelar</Button>
                <Button onClick={handleConfirmTaxUpdate} disabled={savingTax}>
                  {savingTax ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Salvar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <div className="flex-1 px-6 py-8 space-y-6">
            {/* High Level Stats */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-blue-50 rounded-xl">
                      <ShoppingBag className="h-6 w-6 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total de Anúncios</p>
                      <p className="text-3xl font-black text-slate-900">{listings.length}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-emerald-50 rounded-xl">
                      <Package className="h-6 w-6 text-emerald-600" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Itens Ativos</p>
                      <p className="text-3xl font-black text-slate-900">{listings.filter(i => i.status === 'active').length}+</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-purple-50 rounded-xl">
                      <Layers className="h-6 w-6 text-purple-600" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Variações</p>
                      <p className="text-3xl font-black text-slate-900">
                        {listings.reduce((acc, item: any) => acc + (item.variations?.length || 0), 0) || '-'}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Pesquisar por SKU, nome ou MLB..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-14 bg-white border-slate-200 shadow-sm rounded-xl focus:ring-blue-500"
              />
              {skuLoading && (
                <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                  <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                </div>
              )}
            </div>

            {isInitialLoad && pricingLoading ? (
              <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-dashed border-slate-300">
                <Loader2 className="h-10 w-10 animate-spin text-blue-600 mb-4" />
                <p className="text-slate-500 font-medium">Carregando anúncios do Mercado Livre...</p>
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-dashed border-slate-300">
                <Package className="h-12 w-12 text-slate-300 mb-4" />
                <p className="text-slate-500 font-medium">Nenhum anúncio encontrado</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <Table className="w-full">
                    <TableHeader className="bg-slate-50/50">
                      <TableRow className="hover:bg-transparent border-slate-100">
                        <TableHead className="py-4 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">Produto</TableHead>
                        <TableHead className="text-center text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status</TableHead>
                        <TableHead className="text-center text-[11px] font-bold text-slate-500 uppercase tracking-wider">Score</TableHead>
                        <TableHead className="text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Preço</TableHead>
                        <TableHead className="text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Estoque</TableHead>
                        <TableHead className="text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Margem</TableHead>
                        <TableHead className="text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredListings.map((item) => (
                        <TableRow key={item.id} className="hover:bg-slate-50/50 transition-colors border-slate-100">
                          <TableCell className="py-4 px-6">
                            <div className="flex items-center gap-4">
                              <div className="h-12 w-12 rounded-lg border border-slate-100 p-0.5 bg-white shrink-0 overflow-hidden">
                                <img
                                  src={item.thumbnail}
                                  alt=""
                                  className="h-full w-full object-contain"
                                />
                              </div>
                              <div className="min-w-0 flex flex-col gap-0.5">
                                <span className="font-bold text-slate-900 text-[13px] line-clamp-1 leading-tight">{item.title}</span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-bold text-slate-400 uppercase">{item.id}</span>
                                  <span className="text-[10px] font-bold text-slate-400">•</span>
                                  <span className="text-[10px] font-bold text-slate-400 uppercase">{item.sku || 'SEM SKU'}</span>
                                  <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded uppercase tracking-tight">GOLD SPECIAL</span>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase border-none shadow-none ${item.status === 'active'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-orange-100 text-orange-700'
                                }`}
                            >
                              {item.status === 'active' ? 'Ativo' : 'Pausado'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            {itemScores[item.id] !== undefined ? (
                              <Badge className={`text-xs font-bold shadow-none ${itemScores[item.id] >= 70
                                ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
                                : itemScores[item.id] >= 40
                                  ? 'bg-yellow-50 text-yellow-600 border-yellow-100'
                                  : 'bg-red-50 text-red-600 border-red-100'
                                }`}>
                                {itemScores[item.id]}%
                              </Badge>
                            ) : (
                              <span className="text-slate-300 text-xs">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <span className="font-bold text-slate-900 text-sm">
                              {item.price ? `R$ ${item.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '-'}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end">
                              <span className={`font-bold text-sm ${(item.available_quantity || 0) < 5
                                ? 'text-red-600'
                                : 'text-slate-900'
                                }`}>{item.available_quantity || 0}</span>
                              {(item.available_quantity || 0) < 5 && (
                                <span className="text-[9px] font-black text-red-600 uppercase tracking-tighter">Baixo</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            {itemPricingData[item.id]?.profit_margin !== undefined ? (
                              <Badge className={`text-xs font-bold shadow-none ${itemPricingData[item.id].profit_margin > 0
                                ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
                                : 'bg-red-50 text-red-600 border-red-100'
                                }`}>
                                {itemPricingData[item.id].profit_margin.toFixed(2)}%
                              </Badge>
                            ) : (
                              <span className="text-slate-300 text-xs">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right px-6">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 rounded-lg text-xs font-bold text-blue-600 bg-blue-50 border-blue-100 hover:bg-blue-100 hover:text-blue-700 transition-all border shadow-none px-4"
                                onClick={() => openPerformanceDialog(item)}
                              >
                                Detalhes
                              </Button>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-slate-400 hover:text-slate-600">
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg border-slate-100">
                                  <DropdownMenuItem
                                    className="text-xs font-bold text-slate-600 focus:bg-slate-50 focus:text-blue-600 cursor-pointer py-2.5 px-3"
                                    onClick={() => openPricingDialog(item)}
                                  >
                                    <DollarSign className="h-3.5 w-3.5 mr-2" />
                                    Precificação
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-xs font-bold text-slate-600 focus:bg-slate-50 focus:text-blue-600 cursor-pointer py-2.5 px-3"
                                    onClick={() => window.open(item.permalink, '_blank')}
                                  >
                                    <ExternalLink className="h-3.5 w-3.5 mr-2" />
                                    Ver no Mercado Livre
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
            )}
          </div>

          {/* Pricing Dialog */}
          <Dialog open={pricingDialogOpen} onOpenChange={setPricingDialogOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader className="pb-2">
                <DialogTitle className="text-base">Precificar Anúncio</DialogTitle>
                <DialogDescription className="text-xs line-clamp-1">
                  {selectedItem?.title}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="cost" className="text-xs">Custo (R$)</Label>
                    <Input
                      id="cost"
                      type="number"
                      step="0.01"
                      value={pricingCost}
                      onChange={(e) => setPricingCost(e.target.value)}
                      placeholder="0.00"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="price" className="text-xs">Preço de Venda (R$)</Label>
                    <Input
                      id="price"
                      type="number"
                      step="0.01"
                      value={pricingFinalPrice}
                      onChange={(e) => setPricingFinalPrice(e.target.value)}
                      placeholder="0.00"
                      className="h-9"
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
                        <span className="text-muted-foreground">Custo do produto</span>
                        <span className="font-medium">R$ {parseFloat(pricingCost).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground">Taxa ML</span>
                        <span className="font-medium">R$ {pricingResult.ml_fee?.toFixed(2) || '0.00'}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground">Imposto ({currentAccount?.tax_rate || 0}%)</span>
                        <span className="font-medium">R$ {pricingResult.tax_amount?.toFixed(2) || '0.00'}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground">Frete</span>
                        <span className="font-medium">R$ {pricingResult.shipping_cost?.toFixed(2) || '0.00'}</span>
                      </div>
                      <div className="border-t pt-1.5 mt-1.5">
                        <div className="flex justify-between items-center">
                          <span className="text-sm font-semibold text-destructive">Custos totais</span>
                          <span className="font-bold text-destructive">
                            R$ {(parseFloat(pricingCost) + (pricingResult.ml_fee || 0) + (pricingResult.tax_amount || 0) + (pricingResult.shipping_cost || 0)).toFixed(2)}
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
                            R$ {pricingResult.profit?.toFixed(2) || '0.00'}
                          </span>
                        </div>
                        <div className="flex justify-between items-center mt-1">
                          <span className="text-xs text-muted-foreground">Margem %</span>
                          <span className={`text-sm font-semibold ${(pricingResult.profit_margin || 0) > 10 ? 'text-green-600' : 'text-orange-600'}`}>
                            {pricingResult.profit_margin?.toFixed(1) || '0.0'}%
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
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border-none shadow-2xl p-0">
              <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-8 text-white relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-10">
                  <BarChart3 className="h-24 w-24" />
                </div>
                <Badge className="bg-white/20 text-white border-white/30 mb-4 hover:bg-white/30 backdrop-blur-sm shadow-none">
                  Qualidade do Anúncio
                </Badge>
                <DialogTitle className="text-3xl font-black mb-2 leading-tight">
                  {selectedItem?.title}
                </DialogTitle>
                <div className="flex items-center gap-4 mt-6">
                  <div className="flex flex-col">
                    <span className="text-blue-100 text-[10px] font-bold uppercase tracking-wider mb-1">Score Atual</span>
                    <div className="flex items-end gap-1">
                      <span className="text-4xl font-black">{performanceData?.score ?? '--'}</span>
                      <span className="text-xl font-bold mb-1">%</span>
                    </div>
                  </div>
                  <div className="w-px h-10 bg-white/20" />
                  <div className="flex flex-col">
                    <span className="text-blue-100 text-[10px] font-bold uppercase tracking-wider mb-1">Nível</span>
                    <span className="text-xl font-black uppercase tracking-tight">{performanceData?.level_wording ?? performanceData?.level ?? '--'}</span>
                  </div>
                </div>
              </div>

              <div className="p-8">
                {loadingPerformance ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <Loader2 className="h-10 w-10 animate-spin text-blue-600 mb-4" />
                    <p className="text-slate-500 font-bold uppercase text-[11px] tracking-widest">Analisando detalhes...</p>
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
                                    className="h-9 px-4 rounded-xl bg-white text-blue-600 border border-blue-100 hover:bg-blue-600 hover:text-white hover:border-blue-600 transition-all font-bold text-xs shadow-sm"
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
                        {(!performanceData.buckets || performanceData.buckets.every((b: any) => b.status === 'COMPLETED')) && (
                          <div className="bg-emerald-50 border border-emerald-100 p-6 rounded-2xl flex flex-col items-center text-center">
                            <CheckCircle2 className="h-12 w-12 text-emerald-500 mb-3" />
                            <p className="text-emerald-900 font-black text-lg">Seu anúncio é impecável!</p>
                            <p className="text-emerald-700 text-sm font-medium">Todos os objetivos de qualidade foram atingidos.</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Objetivos Concluídos (Resumo) */}
                    <div className="pt-6 border-t border-slate-100">
                      <h4 className="text-slate-400 font-black text-[11px] uppercase tracking-widest mb-4">Objetivos Concluídos</h4>
                      <div className="flex flex-wrap gap-2">
                        {performanceData.buckets?.map((bucket: any) => (
                          bucket.variables?.filter((v: any) => v.status === 'COMPLETED').map((variable: any) => (
                            <Badge key={variable.key} className="bg-slate-100 text-slate-500 border-none shadow-none font-bold py-1 px-3">
                              <CheckCircle2 className="h-3 w-3 mr-2 text-emerald-500" />
                              {variable.title}
                            </Badge>
                          ))
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <p className="text-slate-400 font-bold">Nenhum dado detalhado encontrado para este anúncio.</p>
                  </div>
                )}
              </div>

              <DialogFooter className="p-6 bg-slate-50 border-t border-slate-100 rounded-b-2xl">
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
        </div>
      </div>
    </>
  );
}
