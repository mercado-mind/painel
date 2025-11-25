import { useState, useEffect } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Loader2, LogOut, DollarSign, Package, Search, AlertTriangle, LayoutDashboard } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
}

export default function ClientePricing() {
  const { user, role, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  
  const [listings, setListings] = useState<ListingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [linkedOwnerId, setLinkedOwnerId] = useState<string | null>(null);
  const [currentAccount, setCurrentAccount] = useState<any>(null);
  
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

  // Redirect if not cliente
  useEffect(() => {
    if (!authLoading && role !== "cliente") {
      navigate("/");
    }
  }, [authLoading, role, navigate]);

  // Load linked account and listings
  useEffect(() => {
    if (user && role === "cliente") {
      loadLinkedAccount();
    }
  }, [user, role]);

  useEffect(() => {
    if (linkedOwnerId) {
      loadListings();
      loadCurrentAccount();
      loadItemPricingData();
    }
  }, [linkedOwnerId]);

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
        const { data, error } = await invokeFunction('ml-search-sku', {
          body: { owner_id: linkedOwnerId, sku: q }
        });
        if (!error && Array.isArray(data?.item_ids)) {
          setSkuMatchIds(new Set<string>(data.item_ids));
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

  const loadLinkedAccount = async () => {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .select('linked_owner_id')
        .eq('user_id', user?.id)
        .eq('role', 'cliente')
        .single();

      if (error) throw error;

      if (data?.linked_owner_id) {
        setLinkedOwnerId(data.linked_owner_id);
      } else {
        toast({
          title: "Erro",
          description: "Nenhuma conta vinculada encontrada",
          variant: "destructive"
        });
      }
    } catch (error: any) {
      console.error("Error loading linked account:", error);
      toast({
        title: "Erro ao carregar conta",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const loadCurrentAccount = async () => {
    if (!linkedOwnerId) return;
    
    try {
      const { data, error } = await invokeFunction('ml-get-all-accounts');

      if (error) throw error;

      const account = data?.accounts?.find((a: any) => a.owner_id === linkedOwnerId) || null;
      setCurrentAccount(account);
    } catch (error: any) {
      console.error("Error loading account:", error);
    }
  };

  const loadItemPricingData = async () => {
    if (!linkedOwnerId) return;
    
    try {
      const { data, error } = await supabase
        .from('item_pricing')
        .select('*')
        .eq('owner_id', linkedOwnerId);

      if (error) throw error;

      const pricingMap: Record<string, any> = {};
      data?.forEach((item) => {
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

  const loadListings = async () => {
    if (!linkedOwnerId) return;
    
    setLoading(true);
    try {
      const { data, error } = await invokeFunction("ml-get-listings", {
        body: { owner_id: linkedOwnerId }
      });

      if (error) throw error;

      const baseItems = data.items || [];
      // Fetch real (lowest) price per item using the same endpoint used in Anúncios
      const itemsWithPrices = await Promise.all(
        baseItems.map(async (item: any) => {
          try {
            const { data: priceData } = await invokeFunction('ml-get-item-price', {
              body: { item_id: item.id, owner_id: linkedOwnerId }
            });
            if (priceData?.promotional_price) {
              return { ...item, price: priceData.promotional_price };
            }
          } catch (e) {
            console.error(`Error fetching price for ${item.id}:`, e);
          }
          return item;
        })
      );

      setListings(itemsWithPrices);
    } catch (error: any) {
      console.error("Error loading listings:", error);
      toast({
        title: "Erro ao carregar anúncios",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const openPricingDialog = async (item: ListingItem) => {
    setSelectedItem(item);
    setPricingCost("");
    setPricingFinalPrice("");
    setPricingResult(null);
    
    // Load saved pricing if exists
    try {
      const { data, error } = await supabase
        .from('item_pricing')
        .select('*')
        .eq('owner_id', linkedOwnerId)
        .eq('item_id', item.id)
        .single();

      if (data && !error) {
        setPricingCost(data.cost_price?.toString() || "");
        setPricingFinalPrice(data.final_price?.toString() || "");
      }
    } catch (error) {
      // No saved pricing found
    }
    
    setPricingDialogOpen(true);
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
      const { data, error } = await invokeFunction('ml-calculate-pricing', {
        body: {
          item_id: selectedItem.id,
          owner_id: linkedOwnerId,
          promotional_price: parseFloat(pricingFinalPrice),
          cost_price: parseFloat(pricingCost)
        }
      });

      if (error) throw error;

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
      const { error } = await supabase
        .from('item_pricing')
        .upsert({
          owner_id: linkedOwnerId,
          item_id: selectedItem.id,
          cost_price: parseFloat(pricingCost),
          final_price: parseFloat(pricingFinalPrice),
          ml_fee: pricingResult.ml_fee,
          tax_amount: pricingResult.tax_amount,
          shipping_cost: pricingResult.shipping_cost,
          profit: pricingResult.profit,
          profit_margin: pricingResult.profit_margin
        }, {
          onConflict: 'owner_id,item_id'
        });

      if (error) throw error;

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

      // Recalculate with new price
      const { data: calcData, error: calcError } = await invokeFunction('ml-calculate-pricing', {
        body: {
          item_id: item.id,
          owner_id: linkedOwnerId,
          promotional_price: parseFloat(newPrice),
          cost_price: savedData.cost_price
        }
      });

      if (calcError) throw calcError;

      // Save updated pricing with calculated values
      const { error } = await supabase
        .from('item_pricing')
        .upsert({
          owner_id: linkedOwnerId,
          item_id: item.id,
          cost_price: savedData.cost_price,
          final_price: parseFloat(newPrice),
          ml_fee: calcData.ml_fee,
          tax_amount: calcData.tax_amount,
          shipping_cost: calcData.shipping_cost,
          profit: calcData.profit,
          profit_margin: calcData.profit_margin
        }, {
          onConflict: 'owner_id,item_id'
        });

      if (error) throw error;

      // Log action
      await logAction('precificacao', {
        item_id: item.id,
        final_price: parseFloat(newPrice),
        cost_price: savedData.cost_price,
        profit: calcData.profit,
        profit_margin: calcData.profit_margin
      });

      await loadItemPricingData();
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
      const { error } = await supabase.functions.invoke('ml-update-client', {
        body: {
          owner_id: linkedOwnerId,
          tax_rate: value,
        },
      });
      if (error) throw error;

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
      await loadCurrentAccount();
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

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b bg-card">
        <div className="container mx-auto px-4 py-4">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h1 className="text-2xl font-bold">Cliente</h1>
              {currentAccount && (
                <p className="text-sm text-muted-foreground">
                  Conta: {currentAccount.client_name || 'Sem nome'}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={handleUpdateTaxRate}>
                Alterar Imposto
              </Button>
              <Button variant="outline" onClick={signOut}>
                <LogOut className="h-4 w-4 mr-2" />
                Sair
              </Button>
            </div>
          </div>
          <div className="flex gap-2 border-t pt-4">
            <Link to="/cliente-pricing">
              <Button variant={location.pathname === '/cliente-pricing' ? 'default' : 'ghost'}>
                <DollarSign className="h-4 w-4 mr-2" />
                Precificação
              </Button>
            </Link>
            <Link to="/dashboard">
              <Button variant={location.pathname === '/dashboard' ? 'default' : 'ghost'}>
                <LayoutDashboard className="h-4 w-4 mr-2" />
                Dashboard
              </Button>
            </Link>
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

      <div className="container mx-auto px-4 py-8">
        {currentAccount && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Informações da Conta
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Alíquota de Imposto</p>
                  <p className="text-2xl font-bold">{currentAccount.tax_rate || 0}%</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Total de Anúncios</p>
                  <p className="text-2xl font-bold">{listings.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Search by SKU */}
        <Card className="mb-6">
          <CardContent className="pt-6">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Pesquisar por SKU, nome ou MLB..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
              {skuLoading && (
                <Loader2 className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
              )}
            </div>
            {searchQuery && filteredListings.length > 0 && (
              <p className="text-sm text-muted-foreground mt-2">
                {filteredListings.length} anúncio(s) encontrado(s)
              </p>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredListings.map((item) => (
            <Card key={item.id} className="overflow-hidden relative">
              {/* Status color bar */}
              <div className={`absolute left-0 top-0 bottom-0 w-1 ${
                item.status === 'active' ? 'bg-green-500' :
                item.status === 'paused' ? 'bg-yellow-500' :
                item.status === 'closed' ? 'bg-red-500' :
                'bg-gray-300'
              }`} />
              
              <CardContent className="p-4 pl-5">
                <div className="flex gap-3">
                  {item.thumbnail && (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-20 h-20 object-cover rounded"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      {item.permalink ? (
                        <a 
                          href={item.permalink} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="font-medium text-sm line-clamp-2 hover:text-primary underline"
                        >
                          {item.title}
                        </a>
                      ) : (
                        <h3 className="font-medium text-sm line-clamp-2">{item.title}</h3>
                      )}
                      <Badge 
                        variant={item.status === 'active' ? 'default' : 'secondary'}
                        className={
                          item.status === 'active' ? 'bg-green-600 hover:bg-green-700' :
                          item.status === 'paused' ? 'bg-yellow-600 hover:bg-yellow-700' :
                          ''
                        }
                      >
                        {item.status === 'active' ? 'Ativo' : 
                         item.status === 'paused' ? 'Pausado' : 
                         item.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">SKU: {item.sku || 'N/A'}</p>
                    <p className="text-xs text-muted-foreground">MLB: {item.id}</p>
                    
                    <div className="flex flex-wrap gap-3 items-center mt-2">
                      {(item.price ?? item.original_price) && (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-muted-foreground">Preço:</span>
                          <span className="text-sm font-medium">R$ {((item.price ?? item.original_price)!).toFixed(2)}</span>
                        </div>
                      )}
                      
                      {itemPricingData[item.id] && (
                        <>
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted-foreground">Preço Final:</span>
                            {editingPriceItemId === item.id ? (
                              <div className="flex items-center gap-1">
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={editingPriceValue}
                                  onChange={(e) => setEditingPriceValue(e.target.value)}
                                  className="h-6 w-20 text-xs"
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      handleQuickUpdatePrice(item, editingPriceValue);
                                    } else if (e.key === 'Escape') {
                                      setEditingPriceItemId(null);
                                    }
                                  }}
                                />
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 w-6 p-0"
                                  onClick={() => handleQuickUpdatePrice(item, editingPriceValue)}
                                >
                                  ✓
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 w-6 p-0"
                                  onClick={() => setEditingPriceItemId(null)}
                                >
                                  ✕
                                </Button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <span 
                                  className={`text-sm font-bold cursor-pointer hover:text-primary transition-colors ${
                                    (item.price ?? item.original_price) && 
                                    Math.abs(itemPricingData[item.id].final_price - ((item.price ?? item.original_price) as number)) > 0.01
                                      ? 'text-yellow-600'
                                      : 'text-green-600'
                                  }`}
                                  onClick={() => {
                                    setEditingPriceItemId(item.id);
                                    setEditingPriceValue(itemPricingData[item.id].final_price?.toString() || "");
                                  }}
                                  title="Clique para editar"
                                >
                                  R$ {itemPricingData[item.id].final_price?.toFixed(2)}
                                </span>
                                {(item.price ?? item.original_price) && 
                                 Math.abs(itemPricingData[item.id].final_price - ((item.price ?? item.original_price) as number)) > 0.01 && (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <AlertTriangle className="w-3 h-3 text-yellow-600" />
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p>Preço diferente do atual: R$ {((item.price ?? item.original_price) as number).toFixed(2)}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                            )}
                          </div>
                          
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted-foreground">Custo:</span>
                            <span className="text-sm font-medium">
                              R$ {itemPricingData[item.id].cost_price?.toFixed(2) || '0.00'}
                            </span>
                          </div>
                          
                          {itemPricingData[item.id].shipping_cost !== null && itemPricingData[item.id].shipping_cost !== undefined && (
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-muted-foreground">Frete:</span>
                              <span className="text-sm font-medium">
                                R$ {itemPricingData[item.id].shipping_cost?.toFixed(2) || '0.00'}
                              </span>
                            </div>
                          )}
                          
                          {itemPricingData[item.id].profit !== null && itemPricingData[item.id].profit !== undefined && (
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-muted-foreground">Margem R$:</span>
                              <span className={`text-sm font-semibold ${
                                itemPricingData[item.id].profit > 0 ? 'text-green-600' : 'text-orange-600'
                              }`}>
                                R$ {itemPricingData[item.id].profit.toFixed(2)}
                              </span>
                            </div>
                          )}
                          
                          {itemPricingData[item.id].profit_margin !== null && itemPricingData[item.id].profit_margin !== undefined && (
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-muted-foreground">Margem %:</span>
                              <span className={`text-sm font-semibold ${
                                itemPricingData[item.id].profit_margin > 10 ? 'text-green-600' : 'text-orange-600'
                              }`}>
                                {itemPricingData[item.id].profit_margin.toFixed(1)}%
                              </span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <Button
                  onClick={() => openPricingDialog(item)}
                  className="w-full mt-4"
                  size="sm"
                >
                  <Package className="h-4 w-4 mr-2" />
                  Precificar
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        {filteredListings.length === 0 && listings.length === 0 && (
          <div className="text-center py-12">
            <Package className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground">Nenhum anúncio encontrado</p>
          </div>
        )}
        
        {filteredListings.length === 0 && listings.length > 0 && (
          <div className="text-center py-12">
            <Search className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground">Nenhum resultado para "{searchQuery}"</p>
          </div>
        )}
      </div>

      {/* Pricing Dialog */}
      <Dialog open={pricingDialogOpen} onOpenChange={setPricingDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Precificar Anúncio</DialogTitle>
            <DialogDescription>
              {selectedItem?.title}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="cost">Custo (R$)</Label>
                <Input
                  id="cost"
                  type="number"
                  step="0.01"
                  value={pricingCost}
                  onChange={(e) => setPricingCost(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="price">Preço de Venda (R$)</Label>
                <Input
                  id="price"
                  type="number"
                  step="0.01"
                  value={pricingFinalPrice}
                  onChange={(e) => setPricingFinalPrice(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <Button
              onClick={handleCalculatePricing}
              disabled={calculatingPricing || !pricingCost || !pricingFinalPrice}
              className="w-full"
            >
              {calculatingPricing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Calculando...
                </>
              ) : (
                "Calcular"
              )}
            </Button>

            {pricingResult && (
              <div className="space-y-3">
                {/* Custos Section */}
                <div className="space-y-2 p-4 rounded-lg bg-muted/50">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground">Custo do produto</span>
                    <span className="font-medium">R$ {parseFloat(pricingCost).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground">Taxa ML</span>
                    <span className="font-medium">R$ {pricingResult.ml_fee?.toFixed(2) || '0.00'}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground">Imposto ({currentAccount?.tax_rate || 0}%)</span>
                    <span className="font-medium">R$ {pricingResult.tax_amount?.toFixed(2) || '0.00'}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground">Frete</span>
                    <span className="font-medium">R$ {pricingResult.shipping_cost?.toFixed(2) || '0.00'}</span>
                  </div>
                  <div className="border-t pt-2 mt-2">
                    <div className="flex justify-between items-center">
                      <span className="text-base font-semibold text-destructive">Custos totais</span>
                      <span className="font-bold text-destructive text-lg">
                        R$ {(parseFloat(pricingCost) + (pricingResult.ml_fee || 0) + (pricingResult.tax_amount || 0) + (pricingResult.shipping_cost || 0)).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Margem Section */}
                <div className="space-y-2 p-4 rounded-lg bg-muted/50">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground">Preço de venda</span>
                    <span className="font-medium">R$ {parseFloat(pricingFinalPrice).toFixed(2)}</span>
                  </div>
                  <div className="border-t pt-2 mt-2">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-base font-semibold text-green-600">Margem de contribuição</span>
                      <span className="font-bold text-green-600 text-lg">
                        R$ {pricingResult.profit?.toFixed(2) || '0.00'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-muted-foreground">Margem %</span>
                      <span className={`text-base font-semibold ${(pricingResult.profit_margin || 0) > 10 ? 'text-green-600' : 'text-orange-600'}`}>
                        {pricingResult.profit_margin?.toFixed(1) || '0.0'}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPricingDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handleSavePricing}
              disabled={savingPricing || !pricingResult}
            >
              {savingPricing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar Precificação"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
