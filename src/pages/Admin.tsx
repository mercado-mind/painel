import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Loader2, Eye, EyeOff, Download, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

function ExportTokensSection() {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);

  const handleExportTokens = async () => {
    setExporting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      const { data, error } = await supabase.functions.invoke('ml-export-tokens', {
        body: {},
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
        },
      });

      if (error) throw error;

      // Create download
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ml-tokens-export-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Exportação concluída",
        description: `${data.successfully_decrypted} tokens descriptografados com sucesso.`,
      });
    } catch (error: any) {
      console.error("Error exporting tokens:", error);
      toast({
        title: "Erro",
        description: error.message || "Erro ao exportar tokens",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Exportação de Tokens para Migração</AlertTitle>
        <AlertDescription className="space-y-2">
          <p className="text-sm">
            Esta função descriptografa TODOS os tokens do Mercado Livre armazenados no sistema. 
            Use apenas para migração de banco de dados.
          </p>
          <p className="text-sm font-semibold">
            ⚠️ Os tokens serão baixados em um arquivo JSON. Guarde-o em local seguro e delete após a migração.
          </p>
        </AlertDescription>
      </Alert>
      
      <Button
        variant="destructive"
        onClick={handleExportTokens}
        disabled={exporting}
        className="w-full"
      >
        {exporting ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Exportando tokens...
          </>
        ) : (
          <>
            <Download className="mr-2 h-4 w-4" />
            Exportar Tokens Descriptografados
          </>
        )}
      </Button>
    </div>
  );
}

export default function Admin() {
  const { role, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [userName, setUserName] = useState("");
  const [loading, setLoading] = useState(false);
  const [userType, setUserType] = useState<"funcionario" | "cliente">("funcionario");
  const [linkedAccount, setLinkedAccount] = useState("");
  const [accounts, setAccounts] = useState<any[]>([]);
  const [showPassword, setShowPassword] = useState(false);

  // Redirect if not admin
  useEffect(() => {
    if (!authLoading && role !== "admin") {
      navigate("/");
    }
  }, [authLoading, role, navigate]);

  // Load accounts for client linking
  useEffect(() => {
    if (role === "admin") {
      loadAccounts();
    }
  }, [role]);

  const loadAccounts = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('ml-get-all-accounts');
      if (error) throw error;
      setAccounts(data?.accounts || []);
    } catch (error) {
      console.error("Error loading accounts:", error);
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!email || !password) {
      toast({
        title: "Erro",
        description: "Preencha todos os campos",
        variant: "destructive",
      });
      return;
    }

    if (password.length < 6) {
      toast({
        title: "Erro",
        description: "A senha deve ter pelo menos 6 caracteres",
        variant: "destructive",
      });
      return;
    }

    if (userType === "cliente" && !linkedAccount) {
      toast({
        title: "Erro",
        description: "Selecione uma conta para vincular ao cliente",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      // Call edge function to create employee/client (uses service role to bypass RLS)
      const { data: { session } } = await supabase.auth.getSession();
      
      const requestBody: any = {
        email,
        password,
        role: userType,
        user_name: userName
      };
      
      if (userType === "cliente") {
        requestBody.linked_owner_id = linkedAccount;
      }
      
      const { data, error } = await supabase.functions.invoke('create-employee', {
        body: requestBody,
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
        },
      });

      if (error) throw error;
      if (data.error) throw new Error(data.error);

      toast({
        title: "Sucesso",
        description: `${userType === "cliente" ? "Cliente" : "Funcionário"} cadastrado com sucesso`,
      });

      // Clear form
      setEmail("");
      setPassword("");
      setUserName("");
      setLinkedAccount("");
      setUserType("funcionario");
    } catch (error: any) {
      console.error("Error creating employee:", error);
      toast({
        title: "Erro",
        description: error.message || "Erro ao cadastrar funcionário",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4">
      <div className="container max-w-2xl mx-auto py-8">
        <Button
          variant="ghost"
          onClick={() => navigate("/")}
          className="mb-6"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Voltar ao Dashboard
        </Button>

        <Card>
          <CardHeader>
            <CardTitle>Painel de Administração</CardTitle>
            <CardDescription>
              Cadastre novos funcionários ou clientes no sistema
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateEmployee} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="funcionario@empresa.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading}
                    required
                    minLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    disabled={loading}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="name">Nome</Label>
                <Input
                  id="name"
                  type="text"
                  placeholder="Nome completo"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Função</Label>
                <select
                  value={userType}
                  onChange={(e) => setUserType(e.target.value as "funcionario" | "cliente")}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  disabled={loading}
                >
                  <option value="funcionario">Colaborador</option>
                  <option value="cliente">Cliente</option>
                </select>
              </div>

              {userType === "cliente" && (
                <div className="space-y-2">
                  <Label>Vincular Conta</Label>
                  <select
                    value={linkedAccount}
                    onChange={(e) => setLinkedAccount(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    disabled={loading}
                    required
                  >
                    <option value="">Selecione uma conta</option>
                    {accounts.map((acc) => (
                      <option key={acc.owner_id} value={acc.owner_id}>
                        {acc.client_name || acc.owner_id}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-muted-foreground">
                    Cliente terá acesso apenas à conta selecionada
                  </p>
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Cadastrando...
                  </>
                ) : (
                  `Cadastrar ${userType === "cliente" ? "Cliente" : "Funcionário"}`
                )}
              </Button>
            </form>

            <div className="mt-6 pt-6 border-t space-y-4">
              <ExportTokensSection />
              <Button
                variant="outline"
                onClick={signOut}
                className="w-full"
              >
                Sair da conta
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
