import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle, XCircle } from "lucide-react";

export default function Obrigado() {
  const [searchParams] = useSearchParams();
  const [authStatus, setAuthStatus] = useState<"success" | "failed" | null>(null);

  useEffect(() => {
    const status = searchParams.get("auth");
    if (status === "success") {
      setAuthStatus("success");
    } else if (status === "failed") {
      setAuthStatus("failed");
    }
  }, [searchParams]);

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
                Seus dados do Mercado Livre foram conectados com sucesso.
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
          ) : (
            <>
              <CardTitle className="text-2xl">Obrigado!</CardTitle>
              <CardDescription>
                Processando sua autorização...
              </CardDescription>
            </>
          )}
        </CardHeader>
        <CardContent className="text-center text-sm text-muted-foreground">
          <p>
            {authStatus === "success"
              ? "Você pode fechar esta página agora. Em breve entraremos em contato."
              : authStatus === "failed"
              ? "Entre em contato com nosso suporte se o problema persistir."
              : "Aguarde um momento..."}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
