import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { CheckCircle, XCircle, Loader2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";

export default function Obrigado() {
  const [searchParams] = useSearchParams();
  const [authStatus, setAuthStatus] = useState<"success" | "failed" | "processing" | "duplicate">("processing");
  const [cacheInvalidated, setCacheInvalidated] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    const status = searchParams.get("auth");
    if (status === "success") {
      setAuthStatus("success");
    } else if (status === "duplicate") {
      setAuthStatus("duplicate");
    } else if (status === "failed" || status?.includes('failed')) {
      setAuthStatus("failed");
    } else {
      const timeout = setTimeout(() => {
        if (authStatus === "processing" && !searchParams.get("auth")) {
          setAuthStatus("processing");
        }
      }, 5000);
      return () => clearTimeout(timeout);
    }
  }, [searchParams, authStatus]);

  // Ao conectar com sucesso: apenas invalida o cache para que ao voltar ao painel
  // o botão "CONECTAR CONTA" já não apareça mais (sem sync automático)
  useEffect(() => {
    if (authStatus !== "success" || cacheInvalidated) return;
    setCacheInvalidated(true);

    queryClient.invalidateQueries({ queryKey: ["mlAccounts"] });
    queryClient.invalidateQueries({ queryKey: ["pricingCache"] });
    queryClient.invalidateQueries({ queryKey: ["listings"] });

    console.log("[Obrigado] Cache de contas ML invalidado após conexão bem-sucedida.");
  }, [authStatus, cacheInvalidated, queryClient]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          {authStatus === "success" ? (
            <>
              <div className="flex justify-center mb-4">
                <CheckCircle className="w-16 h-16 text-green-500" />
              </div>
              <CardTitle className="text-2xl">Autorização Concluída!</CardTitle>
              <CardDescription>
                Sua conta do Mercado Livre foi conectada com sucesso.
              </CardDescription>
            </>
          ) : authStatus === "failed" ? (
            <>
              <div className="flex justify-center mb-4">
                <XCircle className="w-16 h-16 text-destructive" />
              </div>
              <CardTitle className="text-2xl">Falha na Autorização</CardTitle>
              <CardDescription>
                Não foi possível conectar sua conta do Mercado Livre. Por favor, tente novamente.
              </CardDescription>
            </>
          ) : authStatus === "duplicate" ? (
            <>
              <div className="flex justify-center mb-4">
                <XCircle className="w-16 h-16 text-amber-500" />
              </div>
              <CardTitle className="text-2xl">Conta já vinculada</CardTitle>
              <CardDescription>
                Esta conta do Mercado Livre já está associada a outro cadastro em nosso sistema.
              </CardDescription>
            </>
          ) : (
            <>
              <div className="flex justify-center mb-4">
                <Loader2 className="w-16 h-16 text-primary animate-spin" />
              </div>
              <CardTitle className="text-2xl">Processando Autorização</CardTitle>
              <CardDescription>
                Aguarde enquanto validamos seus dados do Mercado Livre...
              </CardDescription>
            </>
          )}
        </CardHeader>
        <CardContent className="text-center text-sm text-muted-foreground">
          <p>
            {authStatus === "success"
              ? "Volte ao painel e clique em Sincronizar para importar seus anúncios."
              : authStatus === "duplicate"
                ? "Se houver algum erro, entre em contato com nosso suporte."
                : authStatus === "failed"
                  ? "Entre em contato com nosso suporte se o problema persistir."
                  : "Aguarde um momento..."}
          </p>
        </CardContent>
        {authStatus !== "processing" && (
          <CardFooter className="flex justify-center pb-8 pt-2">
            <Button
              onClick={() => window.location.href = '/'}
              className="font-bold bg-slate-900 text-white hover:bg-slate-800 rounded-xl"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Voltar ao Painel
            </Button>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}

