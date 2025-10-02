import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, ShoppingBag, CheckCircle, XCircle, AlertCircle, LogOut, Copy, Package, Target, TrendingUp as TrendingUpIcon, Palette } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { OperadorAnuncios } from "@/components/OperadorAnuncios";
import { PlaceholderSection } from "@/components/PlaceholderSection";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";

interface ListingItem {
  id: string;
  title: string;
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
  const [isLoading, setIsLoading] = useState(false);
  const [authStatus, setAuthStatus] = useState<"not_connected" | "success" | "failed">("not_connected");
  const [listings, setListings] = useState<ListingItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [campaignsData, setCampaignsData] = useState<CampaignsData | null>(null);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [itemPromotions, setItemPromotions] = useState<Map<string, ItemPromotion[]>>(new Map());
  const [loadingItemPromotions, setLoadingItemPromotions] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [joiningCampaigns, setJoiningCampaigns] = useState<Set<string>>(new Set());
  const [duplicatingItem, setDuplicatingItem] = useState<string | null>(null);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateItemId, setDuplicateItemId] = useState<string | null>(null);
  const [duplicateItemTitle, setDuplicateItemTitle] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [missingAttributesDialog, setMissingAttributesDialog] = useState<{
    open: boolean;
    attributes: any[];
    itemId: string;
    newTitle: string;
  }>({ open: false, attributes: [], itemId: "", newTitle: "" });
  const [manualAttributeValues, setManualAttributeValues] = useState<Record<string, string>>({});
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/login");
    } else if (!authLoading && user && !hasAccess(["admin", "funcionario"])) {
      toast({
        title: "Acesso negado",
        description: "Este painel é apenas para funcionários.",
        variant: "destructive",
      });
      signOut();
    }
  }, [user, role, authLoading, navigate, hasAccess, signOut, toast]);

  useEffect(() => {
    if (!user) return;
    if (dataLoaded) return;

    const authResult = searchParams.get("auth");
    if (authResult === "success") {
      setAuthStatus("success");
      fetchListings();
      setSearchParams({});
    } else if (authResult === "failed") {
      setAuthStatus("failed");
      setSearchParams({});
    } else {
      checkExistingSession();
    }
  }, [user, searchParams, setSearchParams, dataLoaded]);

  const checkExistingSession = async () => {
    if (!user || dataLoaded) return;
    
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-listings", {
        body: { owner_id: user.id }
      });
      
      if (error) {
        setAuthStatus("not_connected");
        return;
      }
      
      if (data.items) {
        setAuthStatus("success");
        setListings(data.items);
        setDataLoaded(true);
        fetchItemPromotions(data.items);
      }
    } catch (error: any) {
      console.error("Session check error:", error);
      setAuthStatus("not_connected");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchListings = async () => {
    if (!user) return;
    
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-listings", {
        body: { owner_id: user.id }
      });
      
      if (error) throw error;
      
      if (data.items) {
        setListings(data.items);
        setDataLoaded(true);
        fetchItemPromotions(data.items);
      }
    } catch (error: any) {
      console.error("Error fetching listings:", error);
      toast({
        title: "Erro",
        description: error.message || "Falha ao buscar anúncios",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const fetchItemPromotions = async (items: ListingItem[]) => {
    if (!user || items.length === 0) return;
    
    setLoadingItemPromotions(true);
    const promotionsMap = new Map<string, ItemPromotion[]>();
    
    try {
      const promotionPromises = items.map(item =>
        supabase.functions.invoke("ml-get-item-promotions", {
          body: { owner_id: user.id, item_id: item.id }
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

  const handleLogin = async () => {
    if (!user) return;
    
    try {
      const { data } = await supabase.functions.invoke("ml-verify-auth", {
        body: { owner_id: user.id }
      });
      const callbackUrl = data?.callback_url;
      
      if (callbackUrl) {
        window.location.href = callbackUrl;
      } else {
        toast({
          title: "Erro",
          description: "Falha ao iniciar login",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      console.error("Login error:", error);
      toast({
        title: "Erro",
        description: "Falha ao iniciar login",
        variant: "destructive",
      });
    }
  };

  const handleLogout = async () => {
    setDataLoaded(false);
    setListings([]);
    setItemPromotions(new Map());
    await signOut();
    toast({
      title: "Desconectado",
      description: "Você foi desconectado com sucesso",
    });
  };

  const handleViewCampaigns = async (itemId: string) => {
    if (!user) return;
    
    setSelectedItemId(itemId);
    setLoadingCampaigns(true);
    setCampaignsData(null);

    try {
      const { data, error } = await supabase.functions.invoke("ml-get-campaigns", {
        body: { item_id: itemId, owner_id: user.id }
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
    setDuplicateDialogOpen(true);
  };

  const handleDuplicateItem = async (manualAttributes?: Record<string, string>) => {
    const itemId = manualAttributes ? missingAttributesDialog.itemId : duplicateItemId;
    const titleToUse = manualAttributes ? missingAttributesDialog.newTitle : newTitle.trim();

    if (!user || !itemId || !titleToUse) {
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
        owner_id: user.id,
        item_id: itemId,
        new_title: titleToUse,
      };
      if (manualAttributes) body.manual_attributes = manualAttributes;

      const { data, error } = await supabase.functions.invoke("ml-duplicate-item", {
        body
      });

      if (error) throw error;

      // Check if manual input is needed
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

      toast({
        title: "Sucesso",
        description: `Anúncio duplicado com sucesso! ID: ${data.new_item_id}`,
      });

      setDuplicateDialogOpen(false);
      setDuplicateItemId(null);
      setNewTitle("");
      setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" });
      await fetchListings();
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

  const handleJoinCampaign = async (itemId: string, campaignId: string) => {
    if (!user) return;
    
    const joinKey = `${itemId}-${campaignId}`;
    
    // Prevent joining if already in progress
    if (joiningCampaigns.has(joinKey)) return;
    
    setJoiningCampaigns(prev => new Set(prev).add(joinKey));
    
    try {
      const { data, error } = await supabase.functions.invoke("ml-add-items-to-campaign", {
        body: { 
          campaign_id: campaignId, 
          owner_id: user.id,
          item_ids: [itemId]  // Pass single item as array
        }
      });
      
      if (error) throw error;
      
      toast({
        title: "Sucesso",
        description: data.added_count > 0 
          ? "Item adicionado à campanha com sucesso" 
          : "Item já está na campanha ou não é elegível",
        variant: data.added_count > 0 ? "default" : "destructive"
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
            {authStatus === "not_connected" && (
              <Card className="overflow-hidden shadow-medium">
                <CardHeader className="bg-gradient-to-r from-primary/5 to-primary/10 border-b">
                  <CardTitle className="flex items-center gap-2">
                    <ShoppingBag className="h-5 w-5 text-primary" />
                    Status de Conexão
                  </CardTitle>
                  <CardDescription>Conecte sua conta do Mercado Livre para começar</CardDescription>
                </CardHeader>
                <CardContent className="p-6">
                  <div className="space-y-4 animate-fade-in">
                    <div className="flex items-center gap-3 text-muted-foreground">
                      <AlertCircle className="h-5 w-5" />
                      <span className="font-medium">Ainda não conectado</span>
                    </div>
                    <Button onClick={handleLogin} className="w-full" size="lg">
                      <ShoppingBag className="mr-2 h-5 w-5" />
                      Conectar com Mercado Livre
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
            
            {authStatus === "failed" && (
              <Card className="overflow-hidden shadow-medium">
                <CardHeader className="bg-gradient-to-r from-primary/5 to-primary/10 border-b">
                  <CardTitle className="flex items-center gap-2">
                    <ShoppingBag className="h-5 w-5 text-primary" />
                    Status de Conexão
                  </CardTitle>
                  <CardDescription>Conecte sua conta do Mercado Livre para começar</CardDescription>
                </CardHeader>
                <CardContent className="p-6">
                  <div className="space-y-4 animate-fade-in">
                    <div className="flex items-center gap-3 text-destructive">
                      <XCircle className="h-5 w-5" />
                      <span className="font-medium">Falha na autenticação</span>
                    </div>
                    <Button onClick={handleLogin} className="w-full" size="lg" variant="outline">
                      <ShoppingBag className="mr-2 h-5 w-5" />
                      Tentar Novamente
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {authStatus === "success" && (
              <>
                {currentTab === "operador" && (
                  <OperadorAnuncios
                    isLoading={isLoading}
                    listings={listings}
                    itemPromotions={itemPromotions}
                    loadingItemPromotions={loadingItemPromotions}
                    joiningCampaigns={joiningCampaigns}
                    onOpenDuplicateDialog={handleOpenDuplicateDialog}
                    onViewCampaigns={handleViewCampaigns}
                    onJoinCampaign={handleJoinCampaign}
                  />
                )}

                {currentTab === "estrategico" && (
                  <PlaceholderSection
                    title="Estratégico"
                    description="Ferramentas estratégicas para otimizar suas vendas e campanhas no Mercado Livre"
                    icon={Target}
                  />
                )}

                {currentTab === "pesquisa" && (
                  <PlaceholderSection
                    title="Pesquisa de Mercado"
                    description="Análise de concorrência, tendências e oportunidades de mercado"
                    icon={TrendingUpIcon}
                  />
                )}

                {currentTab === "designer" && (
                  <PlaceholderSection
                    title="Designer"
                    description="Crie e edite imagens profissionais para seus anúncios"
                    icon={Palette}
                  />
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
          </div>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default Index;
