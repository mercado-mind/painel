import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Edit, Loader2, Users } from "lucide-react";

interface Client {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
  client_name: string | null;
  tax_rate: number | null;
}

export function Clientes() {
  const { toast } = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [editName, setEditName] = useState("");
  const [editTaxRate, setEditTaxRate] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadClients();
  }, []);

  const loadClients = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ml-get-all-accounts");

      if (error) throw error;

      if (data?.accounts) {
        setClients(data.accounts);
      }
    } catch (error: any) {
      console.error("Error loading clients:", error);
      toast({
        title: "Erro ao carregar clientes",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (client: Client) => {
    setSelectedClient(client);
    setEditName(client.client_name || client.ml_user_data?.nickname || "");
    setEditTaxRate(client.tax_rate?.toString() || "0");
    setEditDialogOpen(true);
  };

  const handleSave = async () => {
    if (!selectedClient) return;

    const taxRate = parseFloat(editTaxRate);
    if (isNaN(taxRate) || taxRate < 0 || taxRate > 100) {
      toast({
        title: "Erro",
        description: "A alíquota deve ser um número entre 0 e 100",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.functions.invoke("ml-update-client", {
        body: {
          owner_id: selectedClient.owner_id,
          client_name: editName,
          tax_rate: taxRate,
        },
      });

      if (error) throw error;

      toast({
        title: "Sucesso!",
        description: "Cliente atualizado com sucesso",
      });

      setEditDialogOpen(false);
      await loadClients();
      
      // Notify other components that client data was updated
      window.dispatchEvent(new Event('clients-updated'));
    } catch (error: any) {
      console.error("Error updating client:", error);
      toast({
        title: "Erro ao atualizar cliente",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const getDisplayName = (client: Client) => {
    return client.client_name || client.ml_user_data?.nickname || "Sem nome";
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Gerenciamento de Clientes
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>ML User ID</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Alíquota (%)</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients.map((client) => (
                <TableRow key={client.owner_id}>
                  <TableCell className="font-medium">
                    {getDisplayName(client)}
                  </TableCell>
                  <TableCell>{client.ml_user_id}</TableCell>
                  <TableCell>{client.ml_user_data?.email || "N/A"}</TableCell>
                  <TableCell>{client.tax_rate?.toFixed(2) || "0.00"}%</TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleEdit(client)}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Cliente</DialogTitle>
            <DialogDescription>
              Atualize as informações do cliente
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nome do Cliente</Label>
              <Input
                id="name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Digite o nome do cliente"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tax">Alíquota de Imposto (%)</Label>
              <Input
                id="tax"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={editTaxRate}
                onChange={(e) => setEditTaxRate(e.target.value)}
                placeholder="0.00"
              />
              <p className="text-sm text-muted-foreground">
                Valor entre 0 e 100
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditDialogOpen(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
