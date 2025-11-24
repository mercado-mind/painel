import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExternalLink, Shield } from "lucide-react";

export default function AutorizarML() {
  const handleAuthorize = async () => {
    const clientId = "7078539183895729";
    const redirectUri = "https://cesatohbarlbsfohtedh.supabase.co/functions/v1/ml-oauth-callback";
    
    // Use a fixed state that the callback can recognize
    // In production, this should be the logged-in user's owner_id
    const state = "default_owner";
    
    const authUrl = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`;
    
    // Redirect to ML authorization
    window.location.href = authUrl;
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <Shield className="w-16 h-16 text-primary" />
          </div>
          <CardTitle className="text-2xl">Conectar Mercado Livre</CardTitle>
          <CardDescription>
            Autorize o acesso à sua conta do Mercado Livre de forma segura
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-muted/50 p-4 rounded-lg space-y-2">
            <h3 className="font-semibold text-sm">O que acontecerá:</h3>
            <ul className="text-sm text-muted-foreground space-y-1">
              <li>✓ Você será redirecionado para o Mercado Livre</li>
              <li>✓ Faça login na sua conta</li>
              <li>✓ Autorize o acesso aos seus dados</li>
              <li>✓ Retorne automaticamente para nossa plataforma</li>
            </ul>
          </div>

          <Button 
            onClick={handleAuthorize} 
            className="w-full"
            size="lg"
          >
            <ExternalLink className="mr-2 h-4 w-4" />
            Conectar com Mercado Livre
          </Button>

          <p className="text-xs text-muted-foreground text-center">
            Seus dados estão seguros. Utilizamos OAuth 2.0 para garantir a segurança da conexão.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
