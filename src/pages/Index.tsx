import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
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
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { Loader2, ShoppingBag, CheckCircle, XCircle, AlertCircle, LogOut, Copy, Package, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { AccountSwitcher } from "@/components/AccountSwitcher";
import { AnunciosPromocoes } from "@/components/AnunciosPromocoes";
import { Clientes } from "@/components/Clientes";
import { useListingsCache } from "@/hooks/useListingsCache";

interface ListingItem {
  id: string;
  title: string;
  price?: number;
  thumbnail?: string;
  status?: string;
  sku?: string;
  date_created?: string;
  catalog_listing?: boolean;
  permalink?: string;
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

const Index = () => {
  const { user, role, loading: authLoading, signOut, hasAccess } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/login");
    }
  }, [user, authLoading, navigate]);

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
  const [successDialogOpen, setSuccessDialogOpen] = useState(false);
  const [successData, setSuccessData] = useState<{ mlb: string; permalink: string } | null>(null);
  const [missingAttributesDialog, setMissingAttributesDialog] = useState<{
    open: boolean;
    attributes: any[];
    itemId: string;
    newTitle: string;
  }>({ open: false, attributes: [], itemId: "", newTitle: "" });
  const [manualAttributeValues, setManualAttributeValues] = useState<Record<string, string>>({});
  const [selectedOwnerId, setSelectedOwnerId] = useState<string | null>(
    localStorage.getItem("selectedOwnerId")
  );
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  // Use cache hook for listings
  const {
    data: listings = [],
    isLoading: isLoadingListings,
    isError,
    refetchListings,
    invalidateListings
  } = useListingsCache(selectedOwnerId, !!user && !!selectedOwnerId);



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

  // No longer fetching promotions for ALL items on load to avoid performance death
  /*
  useEffect(() => {
    if (listings.length > 0 && selectedOwnerId) {
      fetchItemPromotions(listings);
    }
  }, [listings, selectedOwnerId]);
  */

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Helper function to fetch real prices for items
  const fetchRealPrices = async (items: ListingItem[], ownerId: string): Promise<ListingItem[]> => {
    const itemsWithPrices = await Promise.all(
      items.map(async (item) => {
        try {
          const { data } = await invokeFunction("ml-get-item-price", {
            body: {
              item_id: item.id,
              owner_id: ownerId
            },
          });

          const prices = (data as any)?.full_data?.prices as any[] | undefined;

          // Find the lowest amount from all prices
          let lowestPrice = item.price;

          if (Array.isArray(prices) && prices.length > 0) {
            const amounts = prices
              .map(p => p.amount)
              .filter(amount => typeof amount === 'number' && amount > 0);

            if (amounts.length > 0) {
              lowestPrice = Math.min(...amounts);
            }
          }

          return { ...item, price: lowestPrice ?? item.price };
        } catch (error) {
          console.error(`Error fetching price for ${item.id}:`, error);
        }
        return item;
      })
    );
    return itemsWithPrices;
  };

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
    setSelectedOwnerId(ownerId);
    localStorage.setItem("selectedOwnerId", ownerId);

    // Reset data for new account
    setItemPromotions(new Map());
    setAuthStatus("not_connected");
    // Removed invalidateListings() to keep cache for fast switching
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
      if (manualAttributes) body.manual_attributes = manualAttributes;

      const { data, error } = await invokeFunction("ml-duplicate-item", {
        body
      });

      if (error) {
        // Check if error contains needs_manual_input in the response
        const errorData = (error as any).context?.body;
        if (errorData?.needs_manual_input && errorData?.missing_attributes) {
          setMissingAttributesDialog({
            open: true,
            attributes: errorData.missing_attributes,
            itemId: itemId,
            newTitle: titleToUse,
          });
          setManualAttributeValues({});
          setDuplicateDialogOpen(false);
          return;
        }
        throw error;
      }

      // Check if manual input is needed in successful response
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

      // Show success dialog with MLB and permalink
      setSuccessData({
        mlb: data.new_item_id,
        permalink: data.permalink || `https://produto.mercadolivre.com.br/${data.new_item_id}`
      });
      setSuccessDialogOpen(true);

      setDuplicateDialogOpen(false);
      setDuplicateItemId(null);
      setNewTitle("");
      setLongTail("");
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

  const handleSubmitManualAttributes = () => {
    // Validate all required fields are filled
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

    // Prevent joining if already in progress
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

      if (data?.error) {
        throw new Error(data.error);
      }

      toast({
        title: "Sucesso",
        description: data.message || "Item adicionado à campanha com sucesso"
      });

      // Refresh promotions to show updated status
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

  const currentTab = searchParams.get("tab") || "operador";

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />

        <div className="flex-1 flex flex-col">
          <div className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50 shadow-soft">
            <div className="px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <SidebarTrigger />
                {authStatus === "success" && (
                  <div className="flex items-center gap-2 text-green-600">
                    <CheckCircle className="h-5 w-5" />
                    <span className="font-medium">Conectado com sucesso</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <AccountSwitcher
                  onAccountChange={handleAccountChange}
                  currentOwnerId={selectedOwnerId}
                />
                {role === "admin" && (
                  <Button variant="outline" size="sm" onClick={() => navigate("/admin")}>
                    Painel Admin
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={handleLogout} className="hover:bg-destructive hover:text-destructive-foreground transition-colors">
                  <LogOut className="mr-2 h-4 w-4" />
                  Sair
                </Button>
              </div>
            </div>
          </div>

          <div className="flex-1 px-6 py-8 space-y-8">
            {!selectedOwnerId && (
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
            )}

            {selectedOwnerId && (
              <>
                {currentTab === "operador" && (
                  isLoadingListings ? (
                    <div className="flex flex-col items-center justify-center h-[500px] space-y-4">
                      <Loader2 className="h-12 w-12 animate-spin text-primary" />
                      <div className="text-center space-y-2">
                        <p className="text-lg font-medium">Carregando anúncios...</p>
                        <p className="text-sm text-muted-foreground">Por favor, aguarde enquanto buscamos seus produtos</p>
                      </div>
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
                  ) : listings.length === 0 ? (
                    <Card className="p-8 text-center">
                      <Package className="h-16 w-16 text-muted-foreground/50 mx-auto mb-4" />
                      <h3 className="text-lg font-semibold mb-2">Nenhum anúncio encontrado</h3>
                      <p className="text-sm text-muted-foreground">
                        Esta conta não possui anúncios cadastrados no Mercado Livre.
                      </p>
                    </Card>
                  ) : (
                    <AnunciosPromocoes
                      listings={listings}
                      selectedOwnerId={selectedOwnerId}
                      onRefresh={refetchListings}
                    />
                  )
                )}

                {currentTab === "clientes" && <Clientes />}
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
                    <Input
                      id="original-title"
                      value={duplicateItemTitle}
                      disabled
                      className="bg-muted"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-title">Novo Título</Label>
                    <Input
                      id="new-title"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Digite o novo título"
                      maxLength={60}
                    />
                    <p className="text-xs text-muted-foreground">
                      {newTitle.length}/60 caracteres
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="long-tail">Calda Longa</Label>
                    <Input
                      id="long-tail"
                      value={longTail}
                      onChange={(e) => setLongTail(e.target.value)}
                      placeholder="Digite a calda longa (MODEL ou LINE)"
                    />
                    <p className="text-xs text-muted-foreground">
                      Será usado para preencher MODEL ou LINE (prioridade MODEL)
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setDuplicateDialogOpen(false)}
                    disabled={duplicatingItem !== null}
                  >
                    Cancelar
                  </Button>
                  <Button
                    onClick={() => handleDuplicateItem()}
                    disabled={duplicatingItem !== null || !newTitle.trim()}
                  >
                    {duplicatingItem ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Duplicando...
                      </>
                    ) : (
                      <>
                        <Copy className="mr-2 h-4 w-4" />
                        Duplicar
                      </>
                    )}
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
                  <DialogDescription>
                    Este anúncio requer atributos adicionais que não puderam ser copiados automaticamente.
                    Por favor, preencha os campos abaixo:
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-4">
                  {missingAttributesDialog.attributes.map((attr) => (
                    <div key={attr.id} className="space-y-2">
                      <Label htmlFor={attr.id}>
                        {attr.name} <span className="text-red-500">*</span>
                      </Label>

                      {attr.values && attr.values.length > 0 ? (
                        <Select
                          value={manualAttributeValues[attr.id] || ""}
                          onValueChange={(value) => {
                            setManualAttributeValues(prev => ({
                              ...prev,
                              [attr.id]: value
                            }));
                          }}
                        >
                          <SelectTrigger id={attr.id}>
                            <SelectValue placeholder="Selecione uma opção" />
                          </SelectTrigger>
                          <SelectContent>
                            {attr.values.map((val: any) => (
                              <SelectItem key={val.id} value={val.name}>
                                {val.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          id={attr.id}
                          value={manualAttributeValues[attr.id] || ""}
                          onChange={(e) => {
                            setManualAttributeValues(prev => ({
                              ...prev,
                              [attr.id]: e.target.value
                            }));
                          }}
                          placeholder={`Digite ${attr.name.toLowerCase()}`}
                        />
                      )}

                      {attr.error_message && (
                        <p className="text-sm text-muted-foreground">{attr.error_message}</p>
                      )}
                    </div>
                  ))}
                </div>

                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" });
                      setManualAttributeValues({});
                    }}
                    disabled={duplicatingItem !== null}
                  >
                    Cancelar
                  </Button>
                  <Button
                    onClick={handleSubmitManualAttributes}
                    disabled={duplicatingItem !== null}
                  >
                    {duplicatingItem ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Duplicando...
                      </>
                    ) : (
                      <>
                        <Copy className="mr-2 h-4 w-4" />
                        Duplicar Anúncio
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                    Anúncio Duplicado com Sucesso!
                  </DialogTitle>
                  <DialogDescription>
                    O anúncio foi criado e já está disponível no Mercado Livre
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label>MLB do Produto</Label>
                    <div className="flex gap-2">
                      <Input
                        value={successData?.mlb || ""}
                        readOnly
                        className="bg-muted"
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => {
                          navigator.clipboard.writeText(successData?.mlb || "");
                          toast({ title: "MLB copiado!" });
                        }}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Link do Anúncio</Label>
                    <div className="flex gap-2">
                      <Input
                        value={successData?.permalink || ""}
                        readOnly
                        className="bg-muted"
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => {
                          navigator.clipboard.writeText(successData?.permalink || "");
                          toast({ title: "Link copiado!" });
                        }}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => window.open(successData?.permalink || "", "_blank")}
                  >
                    Ver Anúncio
                  </Button>
                  <Button onClick={() => setSuccessDialogOpen(false)}>
                    Fechar
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default Index;
