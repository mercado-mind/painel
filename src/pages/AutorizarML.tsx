import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExternalLink, Shield, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";

export default function AutorizarML() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  const handleAuthorize = async () => {
    setLoading(true);
    try {
      // Usar variável de ambiente ou detectar automaticamente se é ambiente local
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const apiUrl = import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || (isLocal ? "https://ungnawn-georgette-nondeprecating.ngrok-free.dev" : "https://painel.mercadomind.com.br");

      const url = new URL(`${apiUrl}/api/auth/ml/init`);
      if (user?.id) {
        url.searchParams.append("owner_id", user.id);
      }

      const response = await fetch(url.toString(), {
        headers: {
          'ngrok-skip-browser-warning': 'true',
          'Accept': 'application/json'
        }
      });
      
      if (!response.ok) {
        const text = await response.text();
        console.error("Erro na resposta da API:", text);
        throw new Error("Falha ao iniciar autenticação");
      }

      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (error: any) {
      console.error("Erro ao conectar:", error);
      
      if (error.status === 429) {
        toast({
          title: "Aguarde um momento",
          description: "Muitas tentativas de conexão. Por favor, aguarde 1 minuto para tentar novamente.",
        });
      } else {
        toast({
          title: "Erro ao conectar",
          description: "Não foi possível iniciar a conexão com o Mercado Livre. Tente novamente mais tarde.",
          variant: "destructive",
        });
      }
    } finally {
      // No setLoading(false) here because if it succeeds it redirects. 
      // If it fails, we re-enable it.
      setLoading(false);
    }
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
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="mr-2 h-4 w-4" />
            )}
            {loading ? "Iniciando Conexão..." : "Conectar com Mercado Livre"}
          </Button>

          <p className="text-xs text-muted-foreground text-center">
            Seus dados estão seguros. Utilizamos OAuth 2.0 para garantir a segurança da conexão.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
