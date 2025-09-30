import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, ShoppingBag, CheckCircle, XCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface ListingItem {
  id: string;
  title: string;
}

const Index = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [authStatus, setAuthStatus] = useState<"idle" | "success" | "failed">("idle");
  const [listings, setListings] = useState<ListingItem[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    checkAuthStatus();
  }, []);

  const checkAuthStatus = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("ml-verify-auth");
      
      if (error) throw error;
      
      if (data.authenticated) {
        setAuthStatus("success");
        fetchListings();
      } else {
        setAuthStatus("failed");
      }
    } catch (error) {
      console.error("Error checking auth:", error);
      setAuthStatus("idle");
    }
  };

  const fetchListings = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-listings");
      
      if (error) throw error;
      
      if (data.items) {
        setListings(data.items);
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

  const handleLogin = () => {
    const clientId = "5362514263882913";
    const redirectUri = encodeURIComponent("https://n8n.srv1017607.hstgr.cloud/rest/oauth2-credential/callback");
    const authUrl = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${clientId}&redirect_uri=${redirectUri}`;
    
    window.location.href = authUrl;
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="text-center space-y-4">
          <h1 className="text-4xl font-bold text-foreground">Mercado Livre Integration</h1>
          <p className="text-muted-foreground">Manage your active listings</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Authentication Status</CardTitle>
            <CardDescription>Connect your Mercado Livre account</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              {authStatus === "idle" && (
                <Button onClick={handleLogin} className="w-full" size="lg">
                  <ShoppingBag className="mr-2 h-5 w-5" />
                  Login with Mercado Livre
                </Button>
              )}
              
              {authStatus === "success" && (
                <div className="flex items-center gap-2 text-green-600">
                  <CheckCircle className="h-5 w-5" />
                  <span className="font-medium">Authentication successful</span>
                </div>
              )}
              
              {authStatus === "failed" && (
                <div className="flex items-center gap-2 text-destructive">
                  <XCircle className="h-5 w-5" />
                  <span className="font-medium">Authentication failed</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {authStatus === "success" && (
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
                  {listings.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <div className="space-y-1">
                        <p className="font-medium">{item.title}</p>
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">{item.id}</Badge>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center py-12 text-muted-foreground">No active listings found</p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default Index;
