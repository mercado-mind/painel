import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, ShoppingBag, CheckCircle, XCircle, AlertCircle, TrendingUp, LogOut, Gift } from "lucide-react";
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

interface Promotion {
  id: string;
  name: string;
  status: string;
  start_date: string;
  end_date: string;
  eligible_items_count: number;
  participating_items_count: number;
}

interface PromotionItem {
  id: string;
  title: string;
  price: number;
  available_quantity: number;
  thumbnail?: string;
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
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loadingPromotions, setLoadingPromotions] = useState(false);
  const [selectedPromotion, setSelectedPromotion] = useState<Promotion | null>(null);
  const [eligibleItems, setEligibleItems] = useState<PromotionItem[]>([]);
  const [participatingItems, setParticipatingItems] = useState<PromotionItem[]>([]);
  const [loadingPromotionDetails, setLoadingPromotionDetails] = useState(false);
  const [itemPromotions, setItemPromotions] = useState<Map<string, ItemPromotion[]>>(new Map());
  const [loadingItemPromotions, setLoadingItemPromotions] = useState(false);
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

    // Check if we're returning from OAuth callback
    const authResult = searchParams.get("auth");
    if (authResult === "success") {
      setAuthStatus("success");
      // Automatically fetch listings and promotions after successful auth
      fetchListings();
      fetchPromotions();
      // Clean up URL
      setSearchParams({});
    } else if (authResult === "failed") {
      setAuthStatus("failed");
      setSearchParams({});
    } else {
      // Check for existing session on page load
      checkExistingSession();
    }
  }, [user, searchParams, setSearchParams]);

  const checkExistingSession = async () => {
    if (!user) return;
    
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-listings", {
        body: { owner_id: user.id }
      });
      
      if (error) {
        // No valid session found
        setAuthStatus("not_connected");
        return;
      }
      
      if (data.items) {
        setAuthStatus("success");
        setListings(data.items);
        // Also fetch promotions if we have a valid session
        fetchPromotions();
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
    if (!user || items.length === 0) return;
    
    setLoadingItemPromotions(true);
    const promotionsMap = new Map<string, ItemPromotion[]>();
    
    try {
      // Fetch promotions for all items in parallel
      const promotionPromises = items.map(item =>
        supabase.functions.invoke("ml-get-item-promotions", {
          body: { owner_id: user.id, item_id: item.id }
        }).then(response => ({ itemId: item.id, response }))
      );

      const results = await Promise.all(promotionPromises);

      results.forEach(({ itemId, response }) => {
        if (!response.error && response.data?.promotions) {
          promotionsMap.set(itemId, response.data.promotions);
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

  const fetchPromotions = async () => {
    if (!user) return;
    
    setLoadingPromotions(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-promotions", {
        body: { owner_id: user.id }
      });
      
      if (error) throw error;
      
      if (data.campaigns) {
        setPromotions(data.campaigns);
      }
    } catch (error: any) {
      console.error("Error fetching promotions:", error);
      toast({
        title: "Erro",
        description: error.message || "Falha ao buscar promoções",
        variant: "destructive",
      });
    } finally {
      setLoadingPromotions(false);
    }
  };

  const handleViewPromotionDetails = async (promotion: Promotion) => {
    if (!user) return;
    
    setSelectedPromotion(promotion);
    setLoadingPromotionDetails(true);
    setEligibleItems([]);
    setParticipatingItems([]);

    try {
      // Fetch eligible and participating items in parallel
      const [eligibleResponse, participatingResponse] = await Promise.all([
        supabase.functions.invoke("ml-get-campaign-eligible", {
          body: { campaign_id: promotion.id, owner_id: user.id }
        }),
        supabase.functions.invoke("ml-get-campaign-participating", {
          body: { campaign_id: promotion.id, owner_id: user.id }
        })
      ]);

      if (eligibleResponse.error) throw eligibleResponse.error;
      if (participatingResponse.error) throw participatingResponse.error;

      setEligibleItems(eligibleResponse.data?.items || []);
      setParticipatingItems(participatingResponse.data?.items || []);
    } catch (error: any) {
      console.error("Error fetching promotion details:", error);
      toast({
        title: "Erro",
        description: error.message || "Falha ao buscar detalhes da promoção",
        variant: "destructive",
      });
      setSelectedPromotion(null);
    } finally {
      setLoadingPromotionDetails(false);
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
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleViewCampaigns(item.id)}
                            >
                              <TrendingUp className="mr-2 h-4 w-4" />
                              Ver campanhas
                            </Button>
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
                                      <Badge variant="outline" className="text-xs">
                                        {promotion.status}
                                      </Badge>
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

            <Card>
              <CardHeader>
                <CardTitle>Promoções</CardTitle>
                <CardDescription>Campanhas disponíveis na sua conta</CardDescription>
              </CardHeader>
              <CardContent>
                {loadingPromotions ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                ) : promotions.length > 0 ? (
                  <div className="space-y-3">
                    {promotions.map((promotion) => (
                      <div
                        key={promotion.id}
                        className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                      >
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-medium">{promotion.name}</p>
                            <Badge variant={promotion.status === "active" ? "default" : "secondary"}>
                              {promotion.status}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-4 text-sm text-muted-foreground">
                            <span>{promotion.start_date} - {promotion.end_date}</span>
                            <span>Elegíveis: {promotion.eligible_items_count}</span>
                            <span>Participantes: {promotion.participating_items_count}</span>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleViewPromotionDetails(promotion)}
                        >
                          <Gift className="mr-2 h-4 w-4" />
                          Ver detalhes
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-center py-12 text-muted-foreground">Nenhuma promoção encontrada</p>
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
                          className="p-3 border rounded-lg bg-muted/30"
                        >
                          <div className="flex items-start justify-between">
                            <div className="space-y-1">
                              <p className="font-medium">{campaign.name}</p>
                              <div className="flex items-center gap-2">
                                <Badge variant="outline">{campaign.id}</Badge>
                                <Badge variant={campaign.status === "active" ? "default" : "secondary"}>
                                  {campaign.status}
                                </Badge>
                              </div>
                              {campaign.budget && (
                                <p className="text-sm text-muted-foreground">
                                  Budget: {campaign.budget}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground py-4">
                      Nenhuma campanha de Ads encontrada
                    </p>
                  )}
                </div>

                {/* Promotion Campaigns */}
                <div>
                  <h3 className="text-lg font-semibold mb-3">Promoções</h3>
                  {campaignsData.promotion_campaigns.length > 0 ? (
                    <div className="space-y-2">
                      {campaignsData.promotion_campaigns.map((campaign) => (
                        <div
                          key={campaign.id}
                          className="p-3 border rounded-lg bg-muted/30"
                        >
                          <div className="flex items-start justify-between">
                            <div className="space-y-1">
                              <p className="font-medium">{campaign.description}</p>
                              <div className="flex items-center gap-2">
                                <Badge variant="outline">{campaign.id}</Badge>
                                <Badge variant={campaign.status === "active" ? "default" : "secondary"}>
                                  {campaign.status}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground py-4">
                      Nenhuma promoção encontrada
                    </p>
                  )}
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>

        <Dialog open={selectedPromotion !== null} onOpenChange={() => setSelectedPromotion(null)}>
          <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{selectedPromotion?.name}</DialogTitle>
              <DialogDescription>
                Detalhes da campanha - {selectedPromotion?.start_date} até {selectedPromotion?.end_date}
              </DialogDescription>
            </DialogHeader>

            {loadingPromotionDetails ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <div className="space-y-6">
                {/* Participating Items */}
                <div>
                  <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                    Anúncios Participantes ({participatingItems.length})
                  </h3>
                  {participatingItems.length > 0 ? (
                    <div className="grid gap-3">
                      {participatingItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 p-3 border rounded-lg bg-muted/30"
                        >
                          {item.thumbnail && (
                            <img 
                              src={item.thumbnail} 
                              alt={item.title}
                              className="w-16 h-16 object-cover rounded"
                            />
                          )}
                          <div className="flex-1">
                            <p className="font-medium">{item.title}</p>
                            <div className="flex items-center gap-3 text-sm text-muted-foreground mt-1">
                              <span>R$ {item.price.toFixed(2)}</span>
                              <span>Qtd: {item.available_quantity}</span>
                              <Badge variant="outline">{item.id}</Badge>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground py-4">
                      Nenhum anúncio participante
                    </p>
                  )}
                </div>

                {/* Eligible Items */}
                <div>
                  <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                    <AlertCircle className="h-5 w-5 text-blue-600" />
                    Anúncios Elegíveis ({eligibleItems.length})
                  </h3>
                  {eligibleItems.length > 0 ? (
                    <div className="grid gap-3">
                      {eligibleItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 p-3 border rounded-lg bg-muted/30"
                        >
                          {item.thumbnail && (
                            <img 
                              src={item.thumbnail} 
                              alt={item.title}
                              className="w-16 h-16 object-cover rounded"
                            />
                          )}
                          <div className="flex-1">
                            <p className="font-medium">{item.title}</p>
                            <div className="flex items-center gap-3 text-sm text-muted-foreground mt-1">
                              <span>R$ {item.price.toFixed(2)}</span>
                              <span>Qtd: {item.available_quantity}</span>
                              <Badge variant="outline">{item.id}</Badge>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground py-4">
                      Nenhum anúncio elegível
                    </p>
                  )}
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default Index;
