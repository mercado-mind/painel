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
import { Loader2, Eye, EyeOff } from "lucide-react";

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

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    linkedAccount: "",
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

    if (!formData.email || !formData.password || !formData.name) {
      toast({
        title: "Erro",
        description: "Preencha todos os campos obrigatórios",
        variant: "destructive",
      });
      return;
    }

    if (formData.password.length < 6) {
      toast({
        title: "Erro",
        description: "A senha deve ter pelo menos 6 caracteres",
        variant: "destructive",
      });
      return;
    }

    if (!formData.linkedAccount) {
      toast({
        title: "Erro",
        description: "Selecione uma conta para vincular ao cliente",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      const requestBody = {
        email: formData.email,
        password: formData.password,
        role: "cliente",
        user_name: formData.name,
        linked_owner_id: formData.linkedAccount,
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

      // Reset form
      setFormData({
        name: "",
        email: "",
        password: "",
        linkedAccount: "",
        listId: "",
        reunioes: "0",
        anuncios: "0",
        pesquisaMercado: "0",
        plano: "Gestão",
        formatContrat: "mensal",
        dataInicio: "",
        dataConclusao: "",
      });

      onOpenChange(false);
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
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

            <div className="space-y-2">
              <Label htmlFor="linkedAccount">Vincular Conta *</Label>
              <Select
                value={formData.linkedAccount}
                onValueChange={(value) => setFormData({ ...formData, linkedAccount: value })}
                disabled={loading}
                required
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione uma conta" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((acc) => (
                    <SelectItem key={acc.owner_id} value={acc.owner_id}>
                      {acc.client_name || acc.ml_user_data?.nickname || acc.owner_id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Cliente terá acesso apenas à conta selecionada
              </p>
            </div>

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
      </DialogContent>
    </Dialog>
  );
}
