import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Loader2, Trash2, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

interface ActionLog {
  id: string;
  owner_id: string;
  user_id: string;
  user_name: string;
  action_type: string;
  action_details: any;
  created_at: string;
}

export default function Log() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  useEffect(() => {
    checkAuthAndLoadLogs();
  }, []);

  const checkAuthAndLoadLogs = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        navigate("/login");
        return;
      }

      const { data: roleData } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .single();

      if (!roleData || (roleData.role !== "admin" && roleData.role !== "funcionario")) {
        toast({
          title: "Acesso negado",
          description: "Você não tem permissão para acessar esta página",
          variant: "destructive",
        });
        navigate("/");
        return;
      }

      setUserRole(roleData.role);
      await loadLogs();
    } catch (error) {
      console.error("Error checking auth:", error);
      navigate("/login");
    }
  };

  const loadLogs = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("action_logs")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;

      setLogs(data || []);
    } catch (error: any) {
      console.error("Error loading logs:", error);
      toast({
        title: "Erro ao carregar logs",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAllLogs = async () => {
    if (userRole !== "admin") {
      toast({
        title: "Acesso negado",
        description: "Apenas administradores podem deletar logs",
        variant: "destructive",
      });
      return;
    }

    try {
      setDeletingAll(true);
      const { error } = await supabase
        .from("action_logs")
        .delete()
        .neq("id", "00000000-0000-0000-0000-000000000000"); // Delete all

      if (error) throw error;

      toast({
        title: "Logs deletados",
        description: "Todos os logs foram removidos com sucesso",
      });

      setLogs([]);
      setDeleteDialogOpen(false);
    } catch (error: any) {
      console.error("Error deleting logs:", error);
      toast({
        title: "Erro ao deletar logs",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setDeletingAll(false);
    }
  };

  const getActionBadge = (actionType: string) => {
    const badges: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
      "precificacao": { label: "Precificação", variant: "default" },
      "anuncio_duplicado": { label: "Anúncio Duplicado", variant: "secondary" },
      "item_campanha_adicionado": { label: "Item Adicionado", variant: "outline" },
      "aliquota_alterada": { label: "Alíquota Alterada", variant: "destructive" },
    };

    const config = badges[actionType] || { label: actionType, variant: "outline" };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  const formatActionDetails = (actionType: string, details: any) => {
    if (!details) return null;

    switch (actionType) {
      case "precificacao":
        return (
          <div className="text-sm text-muted-foreground mt-1">
            <p>Item: {details.item_id}</p>
            <p>Preço Final: R$ {details.final_price?.toFixed(2)}</p>
            <p>Custo: R$ {details.cost_price?.toFixed(2)}</p>
            <p>Margem: {details.profit_margin?.toFixed(1)}%</p>
          </div>
        );
      case "anuncio_duplicado":
        return (
          <div className="text-sm text-muted-foreground mt-1">
            <p>Item Original: {details.original_item_id}</p>
            <p>Novo Item: {details.new_item_id}</p>
            <p>SKU: {details.sku}</p>
          </div>
        );
      case "item_campanha_adicionado":
        return (
          <div className="text-sm text-muted-foreground mt-1">
            <p>Item: {details.item_id}</p>
            <p>Campanha: {details.campaign_name || details.campaign_id}</p>
            {details.price && <p>Preço: R$ {details.price.toFixed(2)}</p>}
          </div>
        );
      case "aliquota_alterada":
        return (
          <div className="text-sm text-muted-foreground mt-1">
            <p>Conta: {details.account_name || details.ml_user_id}</p>
            <p>Alíquota Anterior: {details.old_tax_rate}%</p>
            <p>Nova Alíquota: {details.new_tax_rate}%</p>
          </div>
        );
      default:
        return <pre className="text-xs mt-1">{JSON.stringify(details, null, 2)}</pre>;
    }
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />
        <main className="flex-1 p-6 overflow-auto">
          <div className="flex items-center gap-4 mb-6">
            <SidebarTrigger />
            <div className="flex-1">
              <h1 className="text-3xl font-bold">Logs de Ações</h1>
              <p className="text-muted-foreground">
                Acompanhe todas as ações realizadas no sistema
              </p>
            </div>
            {userRole === "admin" && logs.length > 0 && (
              <Button
                variant="destructive"
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Limpar Todos os Logs
              </Button>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : logs.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-lg font-medium">Nenhum log registrado</p>
                <p className="text-sm text-muted-foreground">
                  As ações realizadas aparecerão aqui
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {logs.map((log) => (
                <Card key={log.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          {getActionBadge(log.action_type)}
                          <span className="text-sm text-muted-foreground">
                            {format(new Date(log.created_at), "dd 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: ptBR })}
                          </span>
                        </div>
                        <CardTitle className="text-base">
                          Ação realizada por: {log.user_name}
                        </CardTitle>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {formatActionDetails(log.action_type, log.action_details)}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </main>
      </div>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja deletar TODOS os logs? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAllLogs}
              disabled={deletingAll}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingAll ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Deletando...</>
              ) : (
                "Deletar Todos"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarProvider>
  );
}
