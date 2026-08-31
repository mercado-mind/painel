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
      const apiUrl = import.meta.env.VITE_API_URL_TI || import.meta.env.VITE_API_URL || (isLocal ? "https://ungnawn-georgette-nondeprecating.ngrok-free.dev" : "https://painel.mercadomind.com.br");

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
      } else {
        throw new Error("URL de autorização não recebida");
      }
    } catch (error) {
      console.error("Erro ao autorizar:", error);
      toast({
        title: "Erro",
        description: "Não foi possível iniciar a autorização do Mercado Livre.",
        variant: "destructive",
      });
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 p-3 bg-primary/10 rounded-full w-fit">
            <Shield className="h-8 w-8 text-primary" />
          </div>
          <CardTitle>Autorizar Mercado Livre</CardTitle>
          <CardDescription>
            Conecte sua conta do Mercado Livre para continuar usando os recursos da plataforma.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={handleAuthorize}
            disabled={loading}
            className="w-full"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Redirecionando...
              </>
            ) : (
              <>
                <ExternalLink className="mr-2 h-4 w-4" />
                Autorizar com Mercado Livre
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
