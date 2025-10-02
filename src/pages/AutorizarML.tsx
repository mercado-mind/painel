import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExternalLink } from "lucide-react";

export default function AutorizarML() {
  const [ownerId, setOwnerId] = useState("");

  const generateAuthUrl = () => {
    if (!ownerId) {
      alert("Por favor, insira um Owner ID");
      return;
    }

    const clientId = "7078539183895729";
    const redirectUri = "https://cesatohbarlbsfohtedh.supabase.co/functions/v1/ml-oauth-callback";
    
    const authUrl = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${ownerId}`;
    
    // Redirect to ML authorization
    window.location.href = authUrl;
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Autorizar Mercado Livre</CardTitle>
          <CardDescription>
            Conecte sua conta do Mercado Livre para continuar
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ownerId">Owner ID</Label>
            <Input
              id="ownerId"
              type="text"
              placeholder="Digite seu Owner ID"
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
            />
            <p className="text-sm text-muted-foreground">
              Este ID será usado para identificar sua conta
            </p>
          </div>

          <Button 
            onClick={generateAuthUrl} 
            className="w-full"
            disabled={!ownerId}
          >
            <ExternalLink className="mr-2 h-4 w-4" />
            Autorizar no Mercado Livre
          </Button>

          <div className="pt-4 border-t">
            <p className="text-xs text-muted-foreground text-center">
              Você será redirecionado para o Mercado Livre para autorizar o acesso.
              Após autorizar, retornará automaticamente para nossa plataforma.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
