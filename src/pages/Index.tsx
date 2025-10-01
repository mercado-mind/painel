import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, ShoppingBag, CheckCircle, XCircle, AlertCircle, TrendingUp, LogOut, Gift, Copy } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { User } from "@supabase/supabase-js";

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
  const [dataLoaded, setDataLoaded] = useState(false); // Track if data has been loaded
  const [addingToCampaign, setAddingToCampaign] = useState<string | null>(null);
  const [duplicatingItem, setDuplicatingItem] = useState<string | null>(null);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateItemId, setDuplicateItemId] = useState<string | null>(null);
  const [duplicateItemTitle, setDuplicateItemTitle] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newGtin, setNewGtin] = useState("");
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        
        if (!session?.user) {
          // User logged out
          navigate("/auth");
        }
      }
    );

    // Check for existing session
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

    // Only check session if we haven't loaded data yet
    if (dataLoaded) return;

    // Check if we're returning from OAuth callback
    const authResult = searchParams.get("auth");
    if (authResult === "success") {
      setAuthStatus("success");
      // Automatically fetch listings after successful auth
      fetchListings();
      // Clean up URL
      setSearchParams({});
    } else if (authResult === "failed") {
      setAuthStatus("failed");
      setSearchParams({});
    } else {
      // Check for existing session on page load
      checkExistingSession();
    }
  }, [user, searchParams, setSearchParams, dataLoaded]);

  const checkExistingSession = async () => {
    if (!user || dataLoaded) return;
    
    console.log("checkExistingSession: Starting session check");
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-listings", {
        body: { owner_id: user.id }
      });
      
      if (error) {
        // No valid session found
        console.log("checkExistingSession: No valid session", error);
        setAuthStatus("not_connected");
        return;
      }
      
      if (data.items) {
        console.log("checkExistingSession: Session valid, items found:", data.items.length);
        setAuthStatus("success");
        setListings(data.items);
        setDataLoaded(true); // Mark data as loaded
        // Fetch promotions for each item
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
        setDataLoaded(true); // Mark data as loaded
        // Fetch promotions for each item
        fetchItemPromotions(data.items);
      }
    } catch (error: any) {
      console.error("Error fetching listings:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to fetch listings",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const fetchItemPromotions = async (items: ListingItem[]) => {
    if (!user || items.length === 0) {
      console.log("fetchItemPromotions: No user or items", { user: !!user, itemsCount: items.length });
      return;
    }
    
    console.log("fetchItemPromotions: Starting fetch for", items.length, "items");
    setLoadingItemPromotions(true);
    const promotionsMap = new Map<string, ItemPromotion[]>();
    
    try {
      // Fetch promotions for all items in parallel
      const promotionPromises = items.map(item => {
        console.log("Fetching promotions for item:", item.id);
        return supabase.functions.invoke("ml-get-item-promotions", {
          body: { owner_id: user.id, item_id: item.id }
        }).then(response => {
          console.log("Promotion response for", item.id, ":", response);
          return { itemId: item.id, response };
        });
      });

      const results = await Promise.all(promotionPromises);

      results.forEach(({ itemId, response }) => {
        if (!response.error && response.data?.promotions) {
          console.log("Setting promotions for", itemId, ":", response.data.promotions);
          // Filter out PRICE_DISCOUNT promotions
          const filteredPromotions = response.data.promotions.filter(
            (promo: ItemPromotion) => promo.type !== 'PRICE_DISCOUNT'
          );
          promotionsMap.set(itemId, filteredPromotions);
        } else {
          console.log("No promotions or error for", itemId, response.error);
          promotionsMap.set(itemId, []);
        }
      });

      console.log("Final promotions map:", promotionsMap);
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
          title: "Error",
          description: "Failed to initiate login",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      console.error("Login error:", error);
      toast({
        title: "Error",
        description: "Failed to initiate login",
        variant: "destructive",
      });
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setDataLoaded(false); // Reset data loaded flag
    setListings([]);
    setItemPromotions(new Map());
    toast({
      title: "Logged out",
      description: "You have been logged out successfully",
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

  const handleAddToCampaign = async (campaignId: string) => {
    if (!user) return;

    setAddingToCampaign(campaignId);
    try {
      const { data, error } = await supabase.functions.invoke("ml-add-items-to-campaign", {
        body: { campaign_id: campaignId, owner_id: user.id }
      });

      if (error) throw error;

      toast({
        title: "Sucesso",
        description: `${data.added_count} itens adicionados à campanha com preço sugerido`,
      });

      // Refresh promotions data
      await fetchItemPromotions(listings);
    } catch (error: any) {
      console.error("Error adding items to campaign:", error);
      toast({
        title: "Erro",
        description: error.message || "Falha ao adicionar itens à campanha",
        variant: "destructive",
      });
    } finally {
      setAddingToCampaign(null);
    }
  };

  const handleOpenDuplicateDialog = (itemId: string, itemTitle: string) => {
    setDuplicateItemId(itemId);
    setDuplicateItemTitle(itemTitle);
    setNewTitle(itemTitle);
    setNewGtin("");
    setDuplicateDialogOpen(true);
  };

  const handleDuplicateItem = async () => {
    if (!user || !duplicateItemId || !newTitle.trim()) {
      toast({
        title: "Erro",
        description: "Título não pode estar vazio",
        variant: "destructive",
      });
      return;
    }

    setDuplicatingItem(duplicateItemId);
    try {
      const body: any = { 
        owner_id: user.id,
        item_id: duplicateItemId,
        new_title: newTitle.trim(),
      };
      if (newGtin.trim()) body.gtin = newGtin.trim();

      const { data, error } = await supabase.functions.invoke("ml-duplicate-item", {
        body
      });

      if (error) throw error;

      toast({
        title: "Sucesso",
        description: `Anúncio duplicado com sucesso! ID: ${data.new_item_id}`,
      });

      // Close dialog and refresh listings
      setDuplicateDialogOpen(false);
      setDuplicateItemId(null);
      setNewTitle("");
      setNewGtin("");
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

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex items-center justify-between">
          <div className="text-center flex-1 space-y-4">
            <h1 className="text-4xl font-bold text-foreground">Mercado Livre Integration</h1>
            <p className="text-muted-foreground">Manage your active listings</p>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut className="mr-2 h-4 w-4" />
            Logout
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Authentication Status</CardTitle>
            <CardDescription>Connect your Mercado Livre account</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {authStatus === "not_connected" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <AlertCircle className="h-5 w-5" />
                  <span className="font-medium">Not connected yet</span>
                </div>
                <Button onClick={handleLogin} className="w-full" size="lg">
                  <ShoppingBag className="mr-2 h-5 w-5" />
                  Login with Mercado Livre
                </Button>
              </div>
            )}
            
            {authStatus === "success" && (
              <div className="flex items-center gap-2 text-green-600">
                <CheckCircle className="h-5 w-5" />
                <span className="font-medium">Authentication successful</span>
              </div>
            )}
            
            {authStatus === "failed" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-destructive">
                  <XCircle className="h-5 w-5" />
                  <span className="font-medium">Authentication failed</span>
                </div>
                <Button onClick={handleLogin} className="w-full" size="lg" variant="outline">
                  <ShoppingBag className="mr-2 h-5 w-5" />
                  Try Again
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {authStatus === "success" && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Active Listings</CardTitle>
                <CardDescription>Your current active items on Mercado Livre</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                ) : listings.length > 0 ? (
                  <div className="space-y-3">
                    {listings.map((item) => {
                      const promotions = itemPromotions.get(item.id) || [];
                      
                      return (
                        <div
                          key={item.id}
                          className="p-4 border rounded-lg hover:bg-muted/50 transition-colors space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <div className="space-y-1 flex-1">
                              <p className="font-medium">{item.title}</p>
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary">{item.id}</Badge>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenDuplicateDialog(item.id, item.title)}
                              >
                                <Copy className="mr-2 h-4 w-4" />
                                Duplicar
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleViewCampaigns(item.id)}
                              >
                                <TrendingUp className="mr-2 h-4 w-4" />
                                Ver campanhas
                              </Button>
                            </div>
                          </div>

                          {/* Item Promotions Section */}
                          <div className="border-t pt-3">
                            <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                              <Gift className="h-4 w-4 text-primary" />
                              Campanhas ativas
                            </h4>
                            {loadingItemPromotions ? (
                              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                Carregando...
                              </div>
                           ) : promotions.length > 0 ? (
                              <div className="space-y-2">
                                {promotions.map((promotion) => (
                                  <div
                                    key={promotion.id}
                                    className="text-sm p-2 bg-muted/30 rounded"
                                  >
                                    <div className="flex items-center justify-between mb-1">
                                      <span className="font-medium">{promotion.name}</span>
                                      <div className="flex items-center gap-2">
                                        <Badge variant="outline" className="text-xs">
                                          {promotion.status}
                                        </Badge>
                                        {promotion.status === 'candidate' && promotion.type === 'SELLER_CAMPAIGN' && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleAddToCampaign(promotion.id)}
                                            disabled={addingToCampaign === promotion.id}
                                          >
                                            {addingToCampaign === promotion.id ? (
                                              <Loader2 className="h-3 w-3 animate-spin" />
                                            ) : (
                                              "Adicionar na campanha"
                                            )}
                                          </Button>
                                        )}
                                      </div>
                                    </div>
                                    <div className="text-xs text-muted-foreground space-y-0.5">
                                      <p>Tipo: {promotion.type}</p>
                                      <p>Período: {promotion.start_date} - {promotion.end_date}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                Nenhuma promoção disponível para este item
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-center py-12 text-muted-foreground">No active listings found</p>
                )}
              </CardContent>
            </Card>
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
                {/* Ads Campaigns */}
                <div>
                  <h3 className="text-lg font-semibold mb-3">Campanhas de Ads</h3>
                  {campaignsData.ads_campaigns.length > 0 ? (
                    <div className="space-y-2">
                      {campaignsData.ads_campaigns.map((campaign) => (
                        <div
                          key={campaign.id}
                          className="p-3 border rounded-lg"
                        >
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

                {/* Promotion Campaigns */}
                <div>
                  <h3 className="text-lg font-semibold mb-3">Campanhas de Promoção</h3>
                  {campaignsData.promotion_campaigns.length > 0 ? (
                    <div className="space-y-2">
                      {campaignsData.promotion_campaigns.map((campaign) => (
                        <div
                          key={campaign.id}
                          className="p-3 border rounded-lg"
                        >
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
          <DialogContent>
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
                onClick={handleDuplicateItem}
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
      </div>
    </div>
  );
};

export default Index;
