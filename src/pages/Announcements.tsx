import { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { invokeFunction } from "@/lib/supabaseClient";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Loader2, ShoppingBag, CheckCircle, XCircle, AlertCircle, LogOut, Copy, Package, User, RefreshCw, Plus, FileText } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AccountSwitcher } from "@/components/AccountSwitcher";
import { AnunciosPromocoes } from "@/components/AnunciosPromocoes";
import { Clientes } from "@/components/Clientes";
import { useListingsCache } from "@/hooks/useListingsCache";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { MLDraftsDialog } from "@/components/MLDraftsDialog";
import { MLAdCreationDialog } from "@/components/MLAdCreationDialog";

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
}

interface Campaign {
  id: string;
  name?: string;
  description?: string;
  status: string;
  budget?: string | null;
  type: "ads" | "promotion";
}

interface CampaignsData {
  item_id: string;
  ads_campaigns: Campaign[];
  promotion_campaigns: Campaign[];
}

interface ItemPromotion {
  id: string;
  name: string;
  type: string;
  status: string;
  start_date: string;
  end_date: string;
}

const Announcements = () => {
  const { user, role, roleData, loading: authLoading, signOut, hasAccess } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!authLoading && user) {
      const destination = 
        role === "admin" ? "/admin-dashboard" : 
        role === "aluno_white_label" ? "/white-label" :
        (isCliente(role) ? "/pricing" : null);
      const currentPath = location.pathname;

      if (destination && currentPath !== destination && currentPath === "/") {
        if (isCliente(role)) {
          // Se for cliente, garante que tenha uma conta selecionada (a dele mesmo)
          const ownerIdValue = localStorage.getItem('selected_owner_id');
          if (!ownerIdValue) {
            const ownerId = roleData?.linked_owner_id || user.id;
            localStorage.setItem('selected_owner_id', ownerId);
            window.dispatchEvent(new CustomEvent('account-change', { detail: ownerId }));
          }
        }
        navigate(destination, { replace: true });
      }
    } else if (!authLoading && !user) {
      const hasLocalSession = !!localStorage.getItem('mm_session');
      if (!hasLocalSession) {
        navigate("/login", { replace: true });
      }
    }
  }, [user, role, roleData, authLoading, navigate, location.pathname]);

  const [authStatus, setAuthStatus] = useState<"not_connected" | "success" | "failed">("not_connected");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [campaignsData, setCampaignsData] = useState<CampaignsData | null>(null);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [itemPromotions, setItemPromotions] = useState<Map<string, ItemPromotion[]>>(new Map());
  const [loadingItemPromotions, setLoadingItemPromotions] = useState(false);
  const [joiningCampaigns, setJoiningCampaigns] = useState<Set<string>>(new Set());
  const [duplicatingItem, setDuplicatingItem] = useState<string | null>(null);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateItemId, setDuplicateItemId] = useState<string | null>(null);
  const [duplicateItemTitle, setDuplicateItemTitle] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [longTail, setLongTail] = useState("");
  const [customSku, setCustomSku] = useState("");
  const [successDialogOpen, setSuccessDialogOpen] = useState(false);
  const [successData, setSuccessData] = useState<{ mlb: string; permalink: string } | null>(null);
  const [draftsDialogOpen, setDraftsDialogOpen] = useState(false);
  const [adCreationOpen, setAdCreationOpen] = useState(false);
  const [draftInitialData, setDraftInitialData] = useState<any>(null);
  const [pendingDraftId, setPendingDraftId] = useState<string | null>(null);
  const [averageProfitMargin, setAverageProfitMargin] = useState<number | null>(null);
  const [listingsPage, setListingsPage] = useState(1);
  const [listingsSearch, setListingsSearch] = useState("");
  const [debouncedListingsSearch, setDebouncedListingsSearch] = useState("");
  const [missingAttributesDialog, setMissingAttributesDialog] = useState<{
    open: boolean;
    attributes: any[];
    itemId: string;
    newTitle: string;
  }>({ open: false, attributes: [], itemId: "", newTitle: "" });
  const [manualAttributeValues, setManualAttributeValues] = useState<Record<string, string>>({});
  const { selectedOwnerId, setSelectedAccount } = useAccountSelection();

  // Auto-selecionar primeira conta se nenhuma estiver selecionada e existirem contas vinculadas
  const { data: accountsData } = useMLAccounts(!!user);
  const accounts = accountsData?.accounts || [];
  const isMLConnected = accounts.some(a => a.owner_id === selectedOwnerId && a.ml_user_id && a.ml_user_id !== 'null');

  useEffect(() => {
    if (user && !selectedOwnerId && accounts.length > 0 && setSelectedAccount) {
      setSelectedAccount(accounts[0].owner_id, accounts[0].ml_user_id);
    }
  }, [accounts, selectedOwnerId, user, setSelectedAccount]);
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get("tab") || "operador";

  const {
    data,
    isLoading: isLoadingListings,
    isError,
    refetchListings,
    invalidateListings
  } = useListingsCache(
    selectedOwnerId,
    !!user && !!selectedOwnerId && isMLConnected,
    listingsPage,
    debouncedListingsSearch
  );

  const listings = (data?.items as any) || [];
  const pricingData = data?.pricing || {};
  const listingsPagination = data?.pagination;

  useEffect(() => {
    setListingsPage(1);
    setListingsSearch("");
    setDebouncedListingsSearch("");
  }, [selectedOwnerId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setListingsPage(1);
      setDebouncedListingsSearch(listingsSearch);
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [listingsSearch]);
  const pricingSummaryAverage = Number(data?.pricingSummary?.average_profit_margin);
  const cachedAverageProfitMargin = useMemo(() => {
    const margins = Object.values(pricingData)
      .map((item: any) => Number(item?.profit_margin))
      .filter((margin: number) => Number.isFinite(margin));

    return margins.length > 0
      ? margins.reduce((total: number, margin: number) => total + margin, 0) / margins.length
      : null;
  }, [pricingData]);

  useEffect(() => {
    if (role !== "funcionario" || !selectedOwnerId) {
      setAverageProfitMargin(null);
      return;
    }

    setAverageProfitMargin(null);
    let cancelled = false;

    const loadAverageProfitMargin = async () => {
      try {
        const response = await apiGet("/api/ml/pricing", { owner_id: selectedOwnerId });
        if (cancelled) return;

        const summaryAverage = Number(response.summary?.average_profit_margin);
        if (Number.isFinite(summaryAverage)) {
          setAverageProfitMargin(summaryAverage);
          return;
        }

        const margins = (response.results || [])
          .map((item: any) => Number(item?.profit_margin))
          .filter((margin: number) => Number.isFinite(margin));

        setAverageProfitMargin(
          margins.length > 0
            ? margins.reduce((total: number, margin: number) => total + margin, 0) / margins.length
            : null
        );
      } catch (error) {
        if (!cancelled) {
          console.error("Erro ao carregar margem média:", error);
          setAverageProfitMargin(null);
        }
      }
    };

    loadAverageProfitMargin();

    return () => {
      cancelled = true;
    };
  }, [role, selectedOwnerId]);
  const displayedAverageProfitMargin = role === "funcionario"
    ? Number.isFinite(pricingSummaryAverage)
      ? pricingSummaryAverage
      : averageProfitMargin ?? cachedAverageProfitMargin
    : null;

  // Set authStatus to success when listings are loaded successfully
  useEffect(() => {
    if (selectedOwnerId && listings.length > 0 && !isLoadingListings && !isError) {
      setAuthStatus("success");
    } else if (selectedOwnerId && isError) {
      setAuthStatus("failed");
    } else if (!selectedOwnerId) {
      setAuthStatus("not_connected");
    }
  }, [selectedOwnerId, listings, isLoadingListings, isError]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const fetchItemPromotions = async (items: ListingItem[]) => {
    if (!user || !selectedOwnerId || items.length === 0) return;

    setLoadingItemPromotions(true);
    const promotionsMap = new Map<string, ItemPromotion[]>();

    try {
      const promotionPromises = items.map(item =>
        invokeFunction("ml-get-item-promotions", {
          body: { owner_id: selectedOwnerId, item_id: item.id }
        }).then(response => ({ itemId: item.id, response }))
      );

      const results = await Promise.all(promotionPromises);

      results.forEach(({ itemId, response }) => {
        if (!response.error && response.data?.promotions) {
          const filteredPromotions = response.data.promotions.filter(
            (promo: ItemPromotion) => promo.type !== 'PRICE_DISCOUNT'
          );
          promotionsMap.set(itemId, filteredPromotions);
        } else {
          promotionsMap.set(itemId, []);
        }
      });

      setItemPromotions(promotionsMap);
    } catch (error: any) {
      console.error("Error fetching item promotions:", error);
    } finally {
      setLoadingItemPromotions(false);
    }
  };

  const handleAccountChange = (ownerId: string) => {
    setListingsPage(1);
    setSelectedAccount(ownerId);
    setItemPromotions(new Map());
    setAuthStatus("not_connected");
  };

  const handleLogout = async () => {
    setItemPromotions(new Map());
    invalidateListings();
    await signOut();
    toast({
      title: "Desconectado",
      description: "Você foi desconectado com sucesso",
    });
  };

  const handleViewCampaigns = async (itemId: string) => {
    if (!user || !selectedOwnerId) return;

    setSelectedItemId(itemId);
    setLoadingCampaigns(true);
    setCampaignsData(null);

    try {
      const { data, error } = await invokeFunction("ml-get-campaigns", {
        body: { item_id: itemId, owner_id: selectedOwnerId }
      });

      if (error) throw error;
      setCampaignsData(data);
    } catch (error: any) {
      console.error("Error fetching campaigns:", error);
      toast({
        title: "Erro",
        description: error.message || "Falha ao buscar campanhas",
        variant: "destructive",
      });
      setSelectedItemId(null);
    } finally {
      setLoadingCampaigns(false);
    }
  };

  const handleOpenDuplicateDialog = (itemId: string, itemTitle: string) => {
    setDuplicateItemId(itemId);
    setDuplicateItemTitle(itemTitle);
    setNewTitle(itemTitle);
    setLongTail("");
    setCustomSku("");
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
      if (data.local_persistence !== 'persisted') {
        toast({
          title: "Anúncio publicado",
          description: data.local_persistence === 'queued'
            ? "A confirmação no painel está sendo concluída automaticamente."
            : "A gravação no painel ainda não foi confirmada. Não publique novamente; use Sincronizar.",
        });
      }
      setSuccessDialogOpen(true);

      setDuplicateDialogOpen(false);
      setDuplicateItemId(null);
      setNewTitle("");
      setLongTail("");
      setCustomSku("");
      setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" });
      await refetchListings();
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

  const handleUseDraft = (payload: any, draftId: string) => {
    setDraftInitialData(payload);
    setPendingDraftId(draftId);
    setDraftsDialogOpen(false);
    setAdCreationOpen(true);
  };

  const handleCreationSuccess = async () => {
    if (pendingDraftId) {
      // Marcar rascunho como usado via API
      await apiPut(`/api/ml/drafts/${pendingDraftId}`, { status: 'used' });
      setPendingDraftId(null);
    }
    setAdCreationOpen(false);
    await refetchListings();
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

  const handleJoinCampaign = async (itemId: string, campaignId: string, promotionType: string, price: number) => {
    if (!user || !selectedOwnerId) return;
    const joinKey = `${itemId}-${campaignId}`;
    if (joiningCampaigns.has(joinKey)) return;

    setJoiningCampaigns(prev => new Set(prev).add(joinKey));

    try {
      const { data, error } = await invokeFunction("ml-add-items-to-campaign", {
        body: {
          campaign_id: campaignId,
          owner_id: selectedOwnerId,
          promotion_type: promotionType,
          item_id: itemId,
          price: price
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({
        title: "Sucesso",
        description: data.message || "Item adicionado à campanha com sucesso"
      });
      await fetchItemPromotions(listings);
    } catch (error: any) {
      console.error("Error joining campaign:", error);
      toast({
        title: "Erro",
        description: error.message || "Falha ao participar da campanha",
        variant: "destructive",
      });
    } finally {
      setJoiningCampaigns(prev => {
        const newSet = new Set(prev);
        newSet.delete(joinKey);
        return newSet;
      });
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
                <h1 className="text-lg font-semibold">Anúncios</h1>
                {authStatus === "success" && (
                  <div className="flex items-center gap-2 text-green-600 ml-2">
                    <CheckCircle className="h-5 w-5" />
                    <span className="font-medium">Conectado</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {role === "admin" && (
                  <Button variant="outline" size="sm" onClick={() => navigate("/admin")}>
                    Painel Admin
                  </Button>
                )}
                {role === "funcionario" && (
                  <div className="flex items-center gap-2">
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => {
                        setDraftInitialData(null);
                        setPendingDraftId(null);
                        setAdCreationOpen(true);
                      }}
                      className="bg-primary hover:bg-primary-dark text-white font-bold h-8 md:h-9 px-4 gap-2 shadow-sm transition-all active:scale-95 border-none"
                    >
                      <Plus className="h-4 w-4" />
                      <span className="hidden sm:inline">Criar Anúncio</span>
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setDraftsDialogOpen(true)}
                      className="bg-primary/5 border-primary/20 text-primary hover:bg-primary/10 gap-2"
                    >
                      <FileText className="h-4 w-4" />
                      Rascunhos
                    </Button>
                  </div>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => { await refetchListings(true); }}
                  disabled={isLoadingListings}
                  className="font-bold h-8 md:h-9 bg-white border-slate-200 text-slate-700 hover:bg-slate-50 px-3 md:px-4 gap-2 transition-all"
                >
                  {isLoadingListings ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">{isLoadingListings ? "Sincronizando..." : "Sincronizar"}</span>
                </Button>
              </div>
            </div>
          </div>

          <div className="flex-1 px-6 py-8 space-y-8">
            {currentTab === "clientes" && <Clientes />}
            {currentTab === "operador" && (
              <>
                {!selectedOwnerId ? (
                  <Card className="overflow-hidden shadow-medium">
                    <CardHeader className="bg-gradient-to-r from-primary/5 to-primary/10 border-b">
                      <CardTitle className="flex items-center gap-2">
                        <User className="h-5 w-5 text-primary" />
                        Selecione uma Conta
                      </CardTitle>
                      <CardDescription>Selecione uma conta de cliente para gerenciar</CardDescription>
                    </CardHeader>
                    <CardContent className="p-6">
                      <div className="space-y-4 animate-fade-in">
                        <div className="flex items-center gap-3 text-muted-foreground">
                          <AlertCircle className="h-5 w-5" />
                          <span className="font-medium">Nenhuma conta selecionada</span>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Use o seletor de contas no topo para escolher qual cliente gerenciar.
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  isLoadingListings ? (
                    <div className="space-y-4 animate-in fade-in duration-300">
                      {/* Stats bar skeleton */}
                      <div className="flex gap-3 mb-6 items-center flex-wrap bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
                        <div className="px-5 py-2 flex flex-col justify-center min-w-[130px] border-r border-slate-100 gap-2">
                          <div className="h-2.5 w-16 bg-slate-100 rounded-full animate-pulse" />
                          <div className="h-6 w-8 bg-slate-200 rounded-lg animate-pulse" />
                        </div>
                        <div className="h-11 w-28 bg-slate-100 rounded-xl animate-pulse" />
                        <div className="flex-1 h-11 bg-slate-100 rounded-xl animate-pulse" />
                        <div className="h-11 w-36 bg-slate-100 rounded-xl animate-pulse" />
                        <div className="h-11 w-28 bg-slate-100 rounded-xl animate-pulse" />
                      </div>

                      {/* Table header skeleton */}
                      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                        <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr] gap-4 px-6 py-3 border-b border-slate-100 bg-slate-50/80">
                          {["Anúncio", "Status", "Qualidade", "Preço ML", "Qtd Disp.", "Margem %"].map((h) => (
                            <div key={h} className="h-2.5 w-20 bg-slate-200 rounded-full animate-pulse" />
                          ))}
                        </div>

                        {/* Item skeletons */}
                        {Array.from({ length: 8 }).map((_, i) => (
                          <div
                            key={i}
                            className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr] gap-4 items-center px-6 py-4 border-b border-slate-50 last:border-0"
                            style={{ opacity: 1 - i * 0.08 }}
                          >
                            {/* Thumbnail + title */}
                            <div className="flex items-center gap-3">
                              <div className="h-12 w-12 rounded-xl bg-slate-100 animate-pulse shrink-0" />
                              <div className="space-y-2 flex-1">
                                <div className="h-3 bg-slate-200 rounded-full animate-pulse w-3/4" />
                                <div className="h-2.5 bg-slate-100 rounded-full animate-pulse w-1/2" />
                              </div>
                            </div>
                            {/* Status */}
                            <div className="h-6 w-16 bg-emerald-50 rounded-full animate-pulse" />
                            {/* Qualidade */}
                            <div className="h-3 w-12 bg-slate-100 rounded-full animate-pulse" />
                            {/* Preço */}
                            <div className="h-4 w-16 bg-slate-200 rounded-full animate-pulse" />
                            {/* Qtd */}
                            <div className="h-4 w-8 bg-slate-100 rounded-full animate-pulse mx-auto" />
                            {/* Margem */}
                            <div className="h-6 w-14 bg-slate-100 rounded-full animate-pulse" />
                          </div>
                        ))}
                      </div>

                      <p className="text-center text-xs text-slate-400 font-medium animate-pulse pt-2">
                        Carregando seus anúncios...
                      </p>
                    </div>
                  ) : isError ? (
                    <Card className="p-8 text-center">
                      <XCircle className="h-16 w-16 text-destructive mx-auto mb-4" />
                      <h3 className="text-lg font-semibold mb-2">Erro ao carregar anúncios</h3>
                      <p className="text-sm text-muted-foreground mb-4">
                        Não foi possível carregar os anúncios. Verifique sua conexão e tente novamente.
                      </p>
                      <Button onClick={() => refetchListings()}>
                        Tentar Novamente
                      </Button>
                    </Card>
                  ) : (
                    <AnunciosPromocoes
                      listings={listings as any}
                      pricingData={pricingData}
                      averageProfitMargin={displayedAverageProfitMargin}
                      selectedOwnerId={selectedOwnerId}
                      role={role || ""}
                      pagination={listingsPagination}
                      onPageChange={(page) => {
                        setListingsPage(page);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      searchQuery={listingsSearch}
                      onSearchQueryChange={setListingsSearch}
                      onRefresh={async (sync) => { await refetchListings(sync); }}
                      onDuplicate={(itemId) => {
                        const item = (listings as any[]).find(i => i.id === itemId);
                        if (item) handleOpenDuplicateDialog(itemId, item.title);
                      }}
                    />
                  )
                )}
              </>
            )}

            <Dialog open={selectedItemId !== null} onOpenChange={() => setSelectedItemId(null)}>
              <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Campanhas do Anúncio</DialogTitle>
                  <DialogDescription>
                    Campanhas de Ads e Promoções associadas ao anúncio {selectedItemId}
                  </DialogDescription>
                </DialogHeader>
                {loadingCampaigns ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                ) : campaignsData ? (
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-lg font-semibold mb-3">Campanhas de Ads</h3>
                      {campaignsData.ads_campaigns.length > 0 ? (
                        <div className="space-y-2">
                          {campaignsData.ads_campaigns.map((campaign) => (
                            <div key={campaign.id} className="p-3 border rounded-lg">
                              <div className="flex items-center justify-between">
                                <div>
                                  <p className="font-medium">{campaign.name || campaign.id}</p>
                                  {campaign.description && (
                                    <p className="text-sm text-muted-foreground">{campaign.description}</p>
                                  )}
                                </div>
                                <Badge>{campaign.status}</Badge>
                              </div>
                              {campaign.budget && (
                                <p className="text-sm text-muted-foreground mt-2">
                                  Budget: {campaign.budget}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Nenhuma campanha de Ads encontrada</p>
                      )}
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold mb-3">Campanhas de Promoção</h3>
                      {campaignsData.promotion_campaigns.length > 0 ? (
                        <div className="space-y-2">
                          {campaignsData.promotion_campaigns.map((campaign) => (
                            <div key={campaign.id} className="p-3 border rounded-lg">
                              <div className="flex items-center justify-between">
                                <div>
                                  <p className="font-medium">{campaign.name || campaign.id}</p>
                                  {campaign.description && (
                                    <p className="text-sm text-muted-foreground">{campaign.description}</p>
                                  )}
                                </div>
                                <Badge>{campaign.status}</Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Nenhuma campanha de promoção encontrada</p>
                      )}
                    </div>
                  </div>
                ) : null}
              </DialogContent>
            </Dialog>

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

            <MLDraftsDialog 
              open={draftsDialogOpen} 
              onOpenChange={setDraftsDialogOpen}
              selectedOwnerId={selectedOwnerId || ""}
              onUseDraft={handleUseDraft}
            />

            <MLAdCreationDialog 
              open={adCreationOpen}
              onOpenChange={setAdCreationOpen}
              selectedOwnerId={selectedOwnerId || ""}
              initialData={draftInitialData}
              onSuccess={handleCreationSuccess}
            />
          </div>
        </div>
      </div>
    </>
  );
};

export default Announcements;
