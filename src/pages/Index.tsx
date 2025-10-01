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
import { Loader2, ShoppingBag, CheckCircle, XCircle, AlertCircle, LogOut, Copy, Package, Target, TrendingUp as TrendingUpIcon, Palette, Sparkles } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { User } from "@supabase/supabase-js";
import { OperadorAnuncios } from "@/components/OperadorAnuncios";
import { PlaceholderSection } from "@/components/PlaceholderSection";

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
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [authStatus, setAuthStatus] = useState<"not_connected" | "success" | "failed">("not_connected");
  const [listings, setListings] = useState<ListingItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [campaignsData, setCampaignsData] = useState<CampaignsData | null>(null);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [itemPromotions, setItemPromotions] = useState<Map<string, ItemPromotion[]>>(new Map());
  const [loadingItemPromotions, setLoadingItemPromotions] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [duplicatingItem, setDuplicatingItem] = useState<string | null>(null);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateItemId, setDuplicateItemId] = useState<string | null>(null);
  const [duplicateItemTitle, setDuplicateItemTitle] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newGtin, setNewGtin] = useState("");
  const [missingAttributesDialog, setMissingAttributesDialog] = useState<{
    open: boolean;
    attributes: any[];
    itemId: string;
    newTitle: string;
    newGtin: string;
  }>({ open: false, attributes: [], itemId: "", newTitle: "", newGtin: "" });
  const [manualAttributeValues, setManualAttributeValues] = useState<Record<string, string>>({});
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        
        if (!session?.user) {
          navigate("/auth");
        }
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      
      if (!session?.user) {
        navigate("/auth");
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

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
    await supabase.auth.signOut();
    setDataLoaded(false);
    setListings([]);
    setItemPromotions(new Map());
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
    setNewGtin("");
    setDuplicateDialogOpen(true);
  };

  const handleDuplicateItem = async (manualAttributes?: Record<string, string>) => {
    const itemId = manualAttributes ? missingAttributesDialog.itemId : duplicateItemId;
    const titleToUse = manualAttributes ? missingAttributesDialog.newTitle : newTitle.trim();
    const gtinToUse = manualAttributes ? missingAttributesDialog.newGtin : newGtin.trim();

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
      if (gtinToUse) body.gtin = gtinToUse;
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
          newGtin: gtinToUse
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
      setNewGtin("");
      setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "", newGtin: "" });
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

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50 shadow-soft">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary flex items-center justify-center">
              <Sparkles className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Mercado Livre Manager</h1>
              <p className="text-xs text-muted-foreground">Gerencie seus anúncios com inteligência</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout} className="hover:bg-destructive hover:text-destructive-foreground transition-colors">
            <LogOut className="mr-2 h-4 w-4" />
            Sair
          </Button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        <Card className="overflow-hidden shadow-medium">
          <CardHeader className="bg-gradient-to-r from-primary/5 to-primary/10 border-b">
            <CardTitle className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-primary" />
              Status de Conexão
            </CardTitle>
            <CardDescription>Conecte sua conta do Mercado Livre para começar</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            {authStatus === "not_connected" && (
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
            )}
            
            {authStatus === "success" && (
              <div className="flex items-center gap-3 text-green-600 animate-scale-in">
                <CheckCircle className="h-5 w-5" />
                <span className="font-medium">Conectado com sucesso</span>
              </div>
            )}
            
            {authStatus === "failed" && (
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
            )}
          </CardContent>
        </Card>

        {authStatus === "success" && (
          <Tabs defaultValue="operador" className="space-y-6">
            <TabsList className="grid w-full grid-cols-4 h-auto p-1 bg-muted/50">
              <TabsTrigger value="operador" className="flex items-center gap-2 py-3 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Package className="h-4 w-4" />
                <span className="hidden sm:inline">Operador de Anúncios</span>
                <span className="sm:hidden">Operador</span>
              </TabsTrigger>
              <TabsTrigger value="estrategico" className="flex items-center gap-2 py-3 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Target className="h-4 w-4" />
                <span className="hidden sm:inline">Estratégico</span>
                <span className="sm:hidden">Estratégia</span>
              </TabsTrigger>
              <TabsTrigger value="pesquisa" className="flex items-center gap-2 py-3 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <TrendingUpIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Pesquisa de Mercado</span>
                <span className="sm:hidden">Pesquisa</span>
              </TabsTrigger>
              <TabsTrigger value="designer" className="flex items-center gap-2 py-3 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Palette className="h-4 w-4" />
                <span className="hidden sm:inline">Designer</span>
                <span className="sm:hidden">Design</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="operador" className="mt-6">
              <OperadorAnuncios
                isLoading={isLoading}
                listings={listings}
                itemPromotions={itemPromotions}
                loadingItemPromotions={loadingItemPromotions}
                onOpenDuplicateDialog={handleOpenDuplicateDialog}
                onViewCampaigns={handleViewCampaigns}
              />
            </TabsContent>

            <TabsContent value="estrategico">
              <PlaceholderSection
                title="Estratégico"
                description="Ferramentas estratégicas para otimizar suas vendas e campanhas no Mercado Livre"
                icon={Target}
              />
            </TabsContent>

            <TabsContent value="pesquisa">
              <PlaceholderSection
                title="Pesquisa de Mercado"
                description="Análise de concorrência, tendências e oportunidades de mercado"
                icon={TrendingUpIcon}
              />
            </TabsContent>

            <TabsContent value="designer">
              <PlaceholderSection
                title="Designer"
                description="Crie e edite imagens profissionais para seus anúncios"
                icon={Palette}
              />
            </TabsContent>
          </Tabs>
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
                <Label htmlFor="gtin">GTIN (opcional)</Label>
                <Input
                  id="gtin"
                  value={newGtin}
                  onChange={(e) => setNewGtin(e.target.value)}
                  placeholder="Informe o GTIN, se necessário para a categoria"
                />
                <p className="text-xs text-muted-foreground">
                  Obrigatório para algumas categorias (ex.: MLB268502)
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
            setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "", newGtin: "" });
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
                  setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "", newGtin: "" });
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
  );
};

export default Index;
