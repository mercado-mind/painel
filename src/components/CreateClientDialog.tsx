import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { apiPost } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Eye, EyeOff, Copy, UserCheck, Check } from "lucide-react";

interface CreateClientDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function CreateClientDialog({ open, onOpenChange, onSuccess }: CreateClientDialogProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [folders, setFolders] = useState<Array<{ id: string; name: string }>>([]);
  const [createdCredentials, setCreatedCredentials] = useState<{email:string, password:string}|null>(null);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copiado!", description: "Dado copiado para a área de transferência." });
  };

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    listId: "",
    reunioes: "0",
    anuncios: "0",
    pesquisaMercado: "0",
    plano: "Gestão",
    formatContrat: "mensal",
    dataInicio: "",
    dataConclusao: "",
  });

  useEffect(() => {
    if (open) {
      loadAccounts();
      loadFolders();
    }
  }, [open]);

  const loadAccounts = async () => {
    try {
      const { apiRequest } = await import("@/lib/api");
      const data = await apiRequest("/api/ml/accounts");

      const filteredAccounts = (data?.accounts || []).filter((acc: any) => acc.role === 'cliente');
      setAccounts(filteredAccounts);
    } catch (error) {
      console.error("Error loading accounts:", error);
    }
  };

  const loadFolders = async () => {
    try {
      const { apiGet } = await import("@/lib/api");
      const data = await apiGet('/api/clickup/folders');
      setFolders(data?.folders || []);
    } catch (error) {
      console.error("Error loading ClickUp folders:", error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const emailStr = formData.email?.trim() || "";
    const passwordStr = formData.password?.trim() || "";
    const nameStr = formData.name?.trim() || "";

    if (!emailStr || !passwordStr || !nameStr) {
      toast({
        title: "Erro",
        description: "Preencha todos os campos obrigatórios com informações válidas",
        variant: "destructive",
      });
      return;
    }

    if (passwordStr.length < 6) {
      toast({
        title: "Erro",
        description: "A senha deve ter pelo menos 6 caracteres",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      const requestBody = {
        email: emailStr,
        password: passwordStr,
        role: "cliente",
        user_name: nameStr,
        // linked_owner_id is omitted so the client handles ML connection themselves
        list_id: formData.listId || null,
        reunioes: parseInt(formData.reunioes),
        anuncios: parseInt(formData.anuncios),
        pesquisa_mercado: parseInt(formData.pesquisaMercado),
        plano: formData.plano,
        format_contrat: formData.formatContrat,
        data_inicio: formData.dataInicio || null,
        data_conclusao: formData.formatContrat === 'mensal' ? null : (formData.dataConclusao || null),
      };

      const data = await apiPost('/api/auth/create-employee', requestBody);

      if (data.error) throw new Error(data.error);

      toast({
        title: "Sucesso",
        description: "Cliente cadastrado com sucesso",
      });

      // Do not close immediately. Show the success screen with the keys.
      setCreatedCredentials({ email: emailStr, password: passwordStr });

      // Reset form
      setFormData({
        name: "",
        email: "",
        password: "",
        listId: "",
        reunioes: "0",
        anuncios: "0",
        pesquisaMercado: "0",
        plano: "Gestão",
        formatContrat: "mensal",
        dataInicio: "",
        dataConclusao: "",
      });

      onSuccess();
    } catch (error: any) {
      console.error("Error creating client:", error);
      toast({
        title: "Erro",
        description: error.message || "Erro ao cadastrar cliente",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(val) => {
      if (!val && createdCredentials) setCreatedCredentials(null);
      onOpenChange(val);
    }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        {createdCredentials ? (
          <div className="flex flex-col items-center justify-center p-6 space-y-6">
            <div className="h-16 w-16 bg-emerald-100 rounded-full flex items-center justify-center text-emerald-600 mb-2">
              <UserCheck className="h-8 w-8" />
            </div>
            <div className="text-center">
              <h2 className="text-xl font-bold text-slate-900">Cliente Cadastrado com Sucesso!</h2>
              <p className="text-sm text-slate-500 mt-2">Envie os dados de acesso abaixo para o seu cliente antes de fechar esta tela.</p>
            </div>
            <div className="w-full bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-4">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">E-mail de acesso</p>
                <div className="flex items-center gap-2">
                  <Input readOnly value={createdCredentials.email} className="bg-white font-medium" />
                  <Button type="button" variant="outline" size="icon" onClick={() => copyToClipboard(createdCredentials.email)}>
                    <Copy className="h-4 w-4 text-slate-500" />
                  </Button>
                </div>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Senha de acesso</p>
                <div className="flex items-center gap-2">
                  <Input readOnly value={createdCredentials.password} className="bg-white font-medium" />
                  <Button type="button" variant="outline" size="icon" onClick={() => copyToClipboard(createdCredentials.password)}>
                    <Copy className="h-4 w-4 text-slate-500" />
                  </Button>
                </div>
              </div>
            </div>
            <Button className="w-full h-12 text-md font-bold mt-4" onClick={() => {
              setCreatedCredentials(null);
              onOpenChange(false);
            }}>
              <Check className="h-5 w-5 mr-2" />
              Concluí, pode fechar
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Cadastrar Novo Cliente</DialogTitle>
              <DialogDescription>
                Preencha os dados do cliente e configure os limites de uso
              </DialogDescription>
            </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nome *</Label>
              <Input
                id="name"
                type="text"
                placeholder="Nome completo"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                disabled={loading}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">E-mail *</Label>
              <Input
                id="email"
                type="email"
                placeholder="cliente@empresa.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                disabled={loading}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Senha *</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Mínimo 6 caracteres"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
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

            {/* O campo de Vincular Conta foi removido para delegar essa etapa ao próprio cliente via Painel */}

            <div className="space-y-2">
              <Label htmlFor="listId">Lista do ClickUp</Label>
              <Select
                value={formData.listId}
                onValueChange={(value) => setFormData({ ...formData, listId: value })}
                disabled={loading}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione uma lista" />
                </SelectTrigger>
                <SelectContent>
                  {folders.map((folder) => (
                    <SelectItem key={folder.id} value={folder.id}>
                      {folder.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="reunioes">Gestão (Reuniões)</Label>
              <Input
                id="reunioes"
                type="number"
                min="0"
                placeholder="0"
                value={formData.reunioes}
                onChange={(e) => setFormData({ ...formData, reunioes: e.target.value })}
                disabled={loading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="anuncios">Publicidade (Anúncios)</Label>
              <Input
                id="anuncios"
                type="number"
                min="0"
                placeholder="0"
                value={formData.anuncios}
                onChange={(e) => setFormData({ ...formData, anuncios: e.target.value })}
                disabled={loading}
              />
            </div>

            {formData.plano !== "Publicidade" && (
              <div className="space-y-2">
                <Label htmlFor="pesquisaMercado">Pesquisa de Mercado</Label>
                <Input
                  id="pesquisaMercado"
                  type="number"
                  min="0"
                  placeholder="0"
                  value={formData.pesquisaMercado}
                  onChange={(e) => setFormData({ ...formData, pesquisaMercado: e.target.value })}
                  disabled={loading}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="plano">Plano Escolhido</Label>
              <Select
                value={formData.plano}
                onValueChange={(value) => setFormData({ ...formData, plano: value })}
                disabled={loading}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Gestão">Gestão</SelectItem>
                  <SelectItem value="Publicidade">Publicidade</SelectItem>
                  <SelectItem value="Pesquisa de mercado">Pesquisa de mercado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="formatContrat">Formato do Contrato</Label>
              <Select
                value={formData.formatContrat}
                onValueChange={(value) => setFormData({ ...formData, formatContrat: value })}
                disabled={loading}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mensal">Mensal</SelectItem>
                  <SelectItem value="contrato">Contrato</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="dataInicio">Data de Início</Label>
              <Input
                id="dataInicio"
                type="date"
                value={formData.dataInicio}
                onChange={(e) => setFormData({ ...formData, dataInicio: e.target.value })}
                disabled={loading}
              />
            </div>

            {formData.formatContrat === 'contrato' && (
              <div className="space-y-2">
                <Label htmlFor="dataConclusao">Data de Conclusão</Label>
                <Input
                  id="dataConclusao"
                  type="date"
                  value={formData.dataConclusao}
                  onChange={(e) => setFormData({ ...formData, dataConclusao: e.target.value })}
                  disabled={loading}
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Cadastrar Cliente
            </Button>
          </DialogFooter>
        </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
