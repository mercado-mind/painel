import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Users,
  DollarSign,
  TrendingUp,
  Plus,
  MoreVertical,
  ClipboardList,
  Mail,
  Lock,
  Loader2,
  Copy,
  UserPlus,
  LayoutDashboard,
  Activity,
  Zap,
  Package,
  ShoppingBag,
  RefreshCw,
  Link,
  User,
  BarChart3,
  Settings,
  Settings2,
  Search,
  CheckCircle2,
  CheckCircle,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Edit,
  Ban,
  Trash2,
  AlertCircle,
  Calendar,
  PieChart,
  Clock,
  ArrowRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import axios from "axios";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { AnunciosPromocoes } from "@/components/AnunciosPromocoes";
import { MetricsTab } from "@/components/MetricsTab";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { apiGet, apiPost, apiPut, apiDelete, apiPostMultipart } from "@/lib/api";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { MLAdCreationDialog } from "@/components/MLAdCreationDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { WhiteLabelTaskDetailsDialog } from "@/components/WhiteLabelTaskDetailsDialog";
import { useWhiteLabelTasks } from "@/hooks/useWhiteLabelTasks";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { useListingsCache } from "@/hooks/useListingsCache";
import { ChevronRight, Info } from "lucide-react";
import { WhiteLabelFormBuilder } from "@/components/WhiteLabelFormBuilder";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from "@/components/ui/alert-dialog";

export default function WhiteLabelAdmin() {
  const { tab: urlTab } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, role } = useAuth();

  // Explicitly determine the section from URL
  const activeSection = urlTab || "dashboard";

  const [licenses, setLicenses] = useState({ total: 10, used: 0 });
  const [loading, setLoading] = useState(true);
  const { tasks: wlTasks, isLoading: wlLoading, updateStatus } = useWhiteLabelTasks();

  // Data for Ads and Metrics
  const { selectedOwnerId, selectedMLUserId, setSelectedAccount } = useAccountSelection();
  const { data: accountsData, isLoading: accountsLoading } = useMLAccounts();
  const [listingsPage, setListingsPage] = useState(1);
  const [listingsSearch, setListingsSearch] = useState("");
  const [debouncedListingsSearch, setDebouncedListingsSearch] = useState("");
  
  // Centralized Hook for Ads and Pricing
  const { 
    data: listingsCache, 
    isLoading: loadingAds, 
    isFetching: isFetchingAds,
    refetchListings 
  } = useListingsCache(
    selectedOwnerId,
    activeSection === "ads",
    listingsPage,
    debouncedListingsSearch
  );

  const listings = listingsCache?.items || [];
  const pricingData = listingsCache?.pricing || {};
  
  const { data: syncStatus } = useSyncStatus(selectedOwnerId, selectedMLUserId, true);
  const isCurrentlySyncing = isFetchingAds || syncStatus?.status === 'syncing';

  useEffect(() => {
    setListingsPage(1);
    setListingsSearch("");
    setDebouncedListingsSearch("");
  }, [selectedOwnerId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setListingsPage(1);
      setDebouncedListingsSearch(listingsSearch);
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [listingsSearch]);

  const [myClients, setMyClients] = useState<any[]>([]);

  // Create Client State
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    contract_value: "",
    format_contrat: "mensal",
    data_inicio: new Date().toISOString().split('T')[0],
    data_conclusao: ""
  });

  // Task filtering states
  const [filterStatus, setFilterStatus] = useState<string>("todos");
  const [filterPriority, setFilterPriority] = useState<string>("todos");
  const [filterClient, setFilterClient] = useState<string>("todos");

  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: 'block' | 'delete', clientId: string, clientName?: string } | null>(null);

  // Date Filtering States
  const [dateFilter, setDateFilter] = useState("30"); // 7, 15, 30, custom, tudo
  const [customRange, setCustomRange] = useState({ start: "", end: "" });

  // Criação de Anúncios Unificada
  const [createAdDialogOpen, setCreateAdDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateItemId, setDuplicateItemId] = useState<string | null>(null);
  const [duplicateItemTitle, setDuplicateItemTitle] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [longTail, setLongTail] = useState("");
  const [customSku, setCustomSku] = useState("");
  const [successDialogOpen, setSuccessDialogOpen] = useState(false);
  const [successData, setSuccessData] = useState<{ mlb: string; permalink: string } | null>(null);
  const [itemToDuplicateId, setItemToDuplicateId] = useState<string | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [duplicatingItem, setDuplicatingItem] = useState<string | null>(null);

  const [missingAttributesDialog, setMissingAttributesDialog] = useState<{
    open: boolean;
    attributes: any[];
    itemId: string;
    newTitle: string;
  }>({ open: false, attributes: [], itemId: "", newTitle: "" });
  const [manualAttributeValues, setManualAttributeValues] = useState<Record<string, string>>({});

  const handleOpenDuplicateDialog = (itemId: string, itemTitle: string, itemSku?: string) => {
    setDuplicateItemId(itemId);
    setDuplicateItemTitle(itemTitle);
    setNewTitle(itemTitle);
    setLongTail("");
    setCustomSku(itemSku || "");
    setDuplicateDialogOpen(true);
  };

  const handleDuplicateItem = async (manualAttributes?: Record<string, string>) => {
    const itemId = manualAttributes ? missingAttributesDialog.itemId : duplicateItemId;
    const titleToUse = manualAttributes ? missingAttributesDialog.newTitle : newTitle.trim();

    if (!user || !selectedOwnerId || !itemId || !titleToUse) {
      toast({
        title: "Erro",
        description: "Título não pode estar vazio",
        variant: "destructive",
      });
      return;
    }

    setDuplicatingItem(itemId);
    try {
      const body: any = {
        owner_id: selectedOwnerId,
        item_id: itemId,
        new_title: titleToUse,
      };
      if (longTail.trim()) body.long_tail = longTail.trim();
      if (customSku.trim()) body.custom_sku = customSku.trim();
      if (manualAttributes) body.manual_attributes = manualAttributes;

      const data = await apiPost("/api/ml/listings/duplicate", body);

      if (data.needs_manual_input && data.missing_attributes) {
        setMissingAttributesDialog({
          open: true,
          attributes: data.missing_attributes,
          itemId: itemId,
          newTitle: titleToUse,
        });
        setManualAttributeValues({});
        setDuplicateDialogOpen(false);
        return;
      }

      if (data.error) {
        toast({
          title: "Erro",
          description: data.error,
          variant: "destructive",
        });
        return;
      }

      setSuccessData({
        mlb: data.new_item_id,
        permalink: data.permalink || `https://produto.mercadolivre.com.br/${data.new_item_id}`
      });
      setSuccessDialogOpen(true);

      setDuplicateDialogOpen(false);
      setDuplicateItemId(null);
      setNewTitle("");
      setLongTail("");
      setCustomSku("");
      setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" });
      await refetchListings();
    } catch (error: any) {
      console.error("Error duplicating item:", error);
      toast({
        title: "Erro",
        description: error.message || "Falha ao duplicar anúncio",
        variant: "destructive",
      });
    } finally {
      setDuplicatingItem(null);
    }
  };

  const handleSubmitManualAttributes = () => {
    const missingFields = missingAttributesDialog.attributes.filter(
      attr => !manualAttributeValues[attr.id]
    );

    if (missingFields.length > 0) {
      toast({
        title: "Erro",
        description: "Por favor, preencha todos os campos obrigatórios",
        variant: "destructive",
      });
      return;
    }

    handleDuplicateItem(manualAttributeValues);
  };

  const handleManualSync = async () => {
    if (!selectedOwnerId) {
        toast({ title: "Atenção", description: "Selecione uma conta no menu lateral.", variant: "destructive" });
        return;
    }
    
    setIsActionLoading(true);
    try {
        await refetchListings(true);
        toast({ title: "Sincronização iniciada", description: "A varredura completa de anúncios começou." });
    } catch (err: any) {
        console.error("Erro ao sincronizar:", err);
        toast({ title: "Erro na sincronização", description: err.message || "Tente novamente.", variant: "destructive" });
    } finally {
        setIsActionLoading(false);
    }
  };

  const handleOpenCreateAd = () => {
    if (!selectedOwnerId) {
        toast({ title: "Atenção", description: "Selecione uma conta no menu lateral.", variant: "destructive" });
        return;
    }
    setItemToDuplicateId(null);
    setCreateAdDialogOpen(true);
  };

  // Helper to check if a date is within selected range
  const isWithinRange = (dateStr: string | null | undefined) => {
    if (dateFilter === "tudo") return true;
    if (!dateStr) return false;
    const date = new Date(dateStr);
    const now = new Date();

    if (dateFilter === "custom") {
      if (!customRange.start || !customRange.end) return true;
      return date >= new Date(customRange.start) && date <= new Date(customRange.end);
    }

    const days = parseInt(dateFilter);
    const limitDate = new Date();
    limitDate.setDate(now.getDate() - days);
    return date >= limitDate && date <= now;
  };

  const filteredClients = useMemo(() =>
    myClients.filter(c => isWithinRange(c.data_inicio || c.created_at)),
    [myClients, dateFilter, customRange]);

  const filteredWlTasks = wlTasks?.filter(task => {
    const matchesStatus = filterStatus === "todos" || task.status === filterStatus;
    const matchesPriority = filterPriority === "todos" || task.priority === filterPriority;
    const matchesClient = filterClient === "todos" || task.client_id === filterClient;
    const matchesDate = isWithinRange(task.created_at || task.due_date);
    return matchesStatus && matchesPriority && matchesClient && matchesDate;
  });


  useEffect(() => {
    loadLicenses();
  }, []);

  const loadLicenses = async () => {
    try {
      setLoading(true);

      // Busca lista de clientes
      const clientsResponse = await apiGet('/api/auth/my-clients');
      setMyClients(clientsResponse);

      // Busca saldo real de licenças
      const statusResponse = await apiGet('/api/licenses/status');
      setLicenses({
        total: statusResponse.total_slots || 0,
        used: statusResponse.used_slots || clientsResponse.length
      });

      setLoading(false);
    } catch (e: any) {
      console.error("Erro ao carregar licenças:", e);
      toast({
        title: "Erro de Conexão",
        description: "Não foi possível carregar a lista de clientes. Tente atualizar a página.",
        variant: "destructive"
      });
      setLoading(false);
    }
  };

  useEffect(() => {
    // Sincronização inicial automática se estiver na aba de anúncios e não houver dados
    if (activeSection === "ads" && selectedOwnerId && listings.length === 0 && !loadingAds) {
      refetchListings();
    }
  }, [activeSection, selectedOwnerId]);

  const openCreateDialog = () => {
    setEditingClientId(null);
    setFormData({
      name: "",
      email: "",
      password: "",
      contract_value: "",
      format_contrat: "mensal",
      data_inicio: new Date().toISOString().split('T')[0],
      data_conclusao: ""
    });
    setShowCreateDialog(true);
  };

  const openEditClient = (client: any) => {
    setEditingClientId(client.id);
    setFormData({
      name: client.name || "",
      email: client.email || "",
      password: "", // Deixe em branco se não quiser alterar a senha (depende da sua lógica de backend, mas geralmente é assim)
      contract_value: client.contract_value !== undefined ? String(client.contract_value) : "",
      format_contrat: client.format_contrat || "mensal",
      data_inicio: client.data_inicio ? new Date(client.data_inicio).toISOString().split('T')[0] : "",
      data_conclusao: client.data_conclusao ? new Date(client.data_conclusao).toISOString().split('T')[0] : ""
    });
    setShowCreateDialog(true);
  };

  const handleDeleteClient = async (clientId: string, clientName: string) => {
    setConfirmAction({ type: 'delete', clientId, clientName });
  };

  const handleBlockClient = async (clientId: string, clientName: string) => {
    setConfirmAction({ type: 'block', clientId, clientName });
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const { type, clientId } = confirmAction;

    try {
      if (type === 'delete') {
        await apiDelete('/api/auth/delete-client', { owner_id: clientId });
        toast({ title: "Excluído", description: "Cliente removido com sucesso." });
      } else {
        await apiPut('/api/auth/update-client', { owner_id: clientId, is_active: false });
        toast({ title: "Bloqueado", description: "Acesso bloqueado com sucesso." });
      }
      setConfirmAction(null);
      loadLicenses();
    } catch (error: any) {
      toast({
        title: "Erro na operação",
        description: error.message || "Tente novamente mais tarde.",
        variant: "destructive"
      });
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClientId && licenses.used >= licenses.total) {
      toast({
        title: "Limite de Licenças",
        description: "Você não possui slots disponíveis. Adquira mais licenças para continuar.",
        variant: "destructive"
      });
      return;
    }

    setCreating(true);
    try {
      if (editingClientId) {
        // Atualiza cliente
        const updatePayload: any = {
          owner_id: editingClientId,
          user_name: formData.name,
          email: formData.email,
          plano: "White Label",
          format_contrat: formData.format_contrat,
          contract_value: Number(formData.contract_value) || 0,
          data_inicio: formData.data_inicio || null,
          data_conclusao: formData.data_conclusao || null
        };
        if (formData.password) {
          // updatePassword backend logic normally handles it or specific endpoint
          // for now we trust backend might use it or we skip if blank
        }
        await apiPut('/api/auth/update-client', updatePayload);
        toast({ title: "Sucesso!", description: "Cliente atualizado com sucesso." });
      } else {
        // Cria cliente novo
        await apiPost('/api/auth/create-employee', {
          name: formData.name,
          email: formData.email,
          password: formData.password,
          role: "cliente_white_label",
          plano: "White Label",
          format_contrat: formData.format_contrat,
          contract_value: Number(formData.contract_value) || 0,
          data_inicio: formData.data_inicio || null,
          data_conclusao: formData.data_conclusao || null
        });
        toast({ title: "Sucesso!", description: "Novo cliente cadastrado com sucesso." });
      }

      setShowCreateDialog(false);
      await loadLicenses();
    } catch (error: any) {
      toast({
        title: editingClientId ? "Erro ao atualizar" : "Erro ao criar",
        description: error.message || "Não foi possível concluir a operação.",
        variant: "destructive"
      });
    } finally {
      setCreating(false);
    }
  };

  const renderContent = () => {
    // Standard internal header for WL Admin sections
    const SectionHeader = ({ title, actions, showAccountSelector, showDateFilter }: { title: string; actions?: React.ReactNode; showAccountSelector?: boolean; showDateFilter?: boolean }) => (
      <div className="border-b bg-white sticky top-0 z-50 shadow-sm px-4 md:px-6 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center justify-between w-full md:w-auto">
          <h1 className="text-lg font-semibold text-slate-900">{title}</h1>

          {/* Seletor de Conta Mobile - Aparece apenas no mobile à direita e APENAS se showAccountSelector for true */}
          {showAccountSelector && (
            <div className="md:hidden min-w-[120px]">
              <Select
                value={selectedOwnerId || "todos"}
                onValueChange={(val) => {
                  if (val === "todos") setSelectedAccount(null);
                  else {
                    const acc = accountsData?.accounts.find(a => a.owner_id === val);
                    setSelectedAccount(val, acc?.ml_user_id);
                  }
                }}
              >
                <SelectTrigger className="h-8 text-[11px] font-bold bg-slate-50 border-slate-200 rounded-lg">
                  <SelectValue placeholder="Conta" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todas</SelectItem>
                  {accountsData?.accounts.map((acc: any) => (
                    <SelectItem key={acc.owner_id} value={acc.owner_id} className="text-xs">
                      {acc.client_name || acc.ml_user_data?.nickname || "Conta"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-2 w-full md:w-auto">
          {/* Date Filter - Responsive */}
          {showDateFilter && (
            <div className="flex flex-wrap items-center gap-2">
              <Select value={dateFilter} onValueChange={setDateFilter}>
                <SelectTrigger className="h-8 md:h-9 w-full md:w-[160px] text-[10px] md:text-xs font-bold bg-slate-50 border-slate-200">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3 md:h-3.5 w-3 md:w-3.5 text-blue-600" />
                    <SelectValue placeholder="Período" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">Últimos 7 dias</SelectItem>
                  <SelectItem value="15">Últimos 15 dias</SelectItem>
                  <SelectItem value="30">Últimos 30 dias</SelectItem>
                  <SelectItem value="custom">Personalizado</SelectItem>
                  <SelectItem value="tudo">Tudo</SelectItem>
                </SelectContent>
              </Select>

              {dateFilter === "custom" && (
                <div className="flex items-center gap-2 animate-in fade-in slide-in-from-top-2 md:slide-in-from-right-2 w-full md:w-auto">
                  <Input
                    type="date"
                    className="h-8 md:h-9 text-[10px] flex-1 md:w-[130px]"
                    value={customRange.start}
                    onChange={(e) => setCustomRange(prev => ({ ...prev, start: e.target.value }))}
                  />
                  <span className="text-[10px] text-slate-400 font-bold uppercase">até</span>
                  <Input
                    type="date"
                    className="h-8 md:h-9 text-[10px] flex-1 md:w-[130px]"
                    value={customRange.end}
                    onChange={(e) => setCustomRange(prev => ({ ...prev, end: e.target.value }))}
                  />
                </div>
              )}
            </div>
          )}
          {actions}
        </div>
      </div>
    );

    switch (activeSection) {
      case "dashboard": {
        // Computed stats
        const mlTokensConnected = myClients.filter(c => c.has_ml_connected).length;

        // TOTAL BASE (For general portfolio view)
        const totalMensal = myClients.filter(c => c.format_contrat !== 'contrato').length;
        const totalContrato = myClients.filter(c => c.format_contrat === 'contrato').length;

        // PERIOD PERFORMANCE (Calculated via outer filteredClients)

        const sixtyDaysFromNow = new Date();
        sixtyDaysFromNow.setDate(sixtyDaysFromNow.getDate() + 60);

        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const expiringContracts = myClients.filter(c => {
          const tipo = (c.format_contrat || '').toLowerCase();
          if (tipo === 'contrato' && c.data_conclusao) {
            const dueDate = new Date(c.data_conclusao);
            // Mostrar: vencidos nos últimos 30 dias OU que vencem nos próximos 60 dias
            return dueDate >= thirtyDaysAgo && dueDate <= sixtyDaysFromNow;
          }
          return false;
        }).sort((a, b) => new Date(a.data_conclusao).getTime() - new Date(b.data_conclusao).getTime());

        const pendingTasks = wlTasks?.filter(t => t.status !== 'concluida' && isWithinRange(t.created_at || t.due_date))
          .sort((a, b) => new Date(a.due_date || a.created_at).getTime() - new Date(b.due_date || b.created_at).getTime())
          .slice(0, 4) || [];

        return (
          <div className="flex-1 flex flex-col bg-slate-50 min-h-screen">
            <SectionHeader title="Visão Geral" showAccountSelector={true} showDateFilter={true} />
            <div className="p-4 md:p-8 space-y-6">

              {/* Alerta de Contas Desconectadas */}
              {myClients.some(c => !c.has_ml_connected) && (
                <Alert className="bg-orange-50 border-orange-200 text-orange-800 rounded-2xl animate-in fade-in slide-in-from-top-2">
                  <AlertCircle className="h-5 w-5 text-orange-600" />
                  <AlertTitle className="font-black text-xs uppercase tracking-widest">Atenção na Integração</AlertTitle>
                  <AlertDescription className="text-sm font-medium">
                    Existem {myClients.filter(c => !c.has_ml_connected).length} clientes com a integração do Mercado Livre pendente ou expirada.
                    <button
                      onClick={() => navigate("/admin/white-label/licenses")}
                      className="ml-2 underline font-bold hover:text-orange-700"
                    >
                      Ver detalhes
                    </button>
                  </AlertDescription>
                </Alert>
              )}

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex items-center gap-4 pb-2">
                      <div className="p-3 bg-blue-50 rounded-2xl">
                        <Users className="h-6 w-6 text-blue-600" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Clientes (Período)</p>
                        <p className="text-2xl font-black text-slate-900 leading-tight">{filteredClients.length}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex items-center gap-4 pb-2">
                      <div className="p-3 bg-amber-50 rounded-2xl">
                        <Package className="h-6 w-6 text-amber-600" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Saldo Licenças</p>
                        <p className="text-2xl font-black text-slate-900 leading-tight">{licenses.total - licenses.used}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex items-center gap-4 pb-2">
                      <div className="p-3 bg-emerald-50 rounded-2xl">
                        <DollarSign className="h-6 w-6 text-emerald-600" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Receita (Período)</p>
                        <p className="text-2xl font-black text-slate-900 leading-tight">
                          {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(filteredClients.reduce((sum, c) => sum + (Number(c.contract_value) || 0), 0))}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex items-center gap-4 pb-2">
                      <div className="p-3 bg-indigo-50 rounded-2xl">
                        <Link className="h-6 w-6 text-indigo-600" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Integrações</p>
                        <div className="flex items-baseline gap-2">
                          <p className="text-2xl font-black text-slate-900 leading-tight">{mlTokensConnected}</p>
                          <span className="text-xs font-bold text-slate-400">/{myClients.length} OK</span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7 h-full items-start">

                {/* Lado Esquerdo - Tarefas (col-span-4) */}
                <Card className="col-span-4 border-none shadow-sm bg-white min-h-[400px]">
                  <CardHeader className="border-b border-slate-50 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-xl font-bold flex items-center gap-2">
                        <ClipboardList className="h-5 w-5 text-blue-600" />
                        Tarefas Recentes
                      </CardTitle>
                      <CardDescription className="font-medium text-slate-500">Próximos passos operacionais pendentes</CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      onClick={() => navigate(`/white-label/tasks`)}
                      className="text-blue-600 font-bold hover:bg-blue-50"
                    >
                      Ver Todas <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </CardHeader>
                  <CardContent className="p-6">
                    {pendingTasks.length === 0 ? (
                      <div className="flex flex-col items-center justify-center p-10 text-center text-slate-400">
                        <CheckCircle2 className="h-12 w-12 mb-3 text-emerald-100" />
                        <p className="font-bold">Nenhuma tarefa pendente!</p>
                        <p className="text-sm">Sua operação está em dia.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {pendingTasks.map((task: any) => {
                          const priorityConfig: Record<string, { color: string; label: string }> = {
                            alta: { color: 'bg-red-500', label: 'Alta' },
                            media: { color: 'bg-amber-500', label: 'Média' },
                            baixa: { color: 'bg-blue-400', label: 'Baixa' },
                          };
                          const statusConfig: Record<string, { bg: string; text: string; label: string }> = {
                            pendente: { bg: 'bg-slate-100', text: 'text-slate-600', label: 'Pendente' },
                            em_progresso: { bg: 'bg-blue-100', text: 'text-blue-700', label: 'Em Progresso' },
                            concluida: { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Concluída' },
                            cancelada: { bg: 'bg-red-100', text: 'text-red-700', label: 'Cancelada' },
                          };
                          const prio = priorityConfig[task.priority] || priorityConfig.baixa;
                          const stat = statusConfig[task.status] || statusConfig.pendente;
                          return (
                            <div key={task.id} className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100/50 hover:bg-blue-50/30 transition-colors cursor-pointer"
                              onClick={() => setSelectedTask(task)}
                            >
                              <div className={cn("mt-1.5 w-2.5 h-2.5 rounded-full shrink-0", prio.color)} />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2 mb-1">
                                  <h4 className="font-bold text-slate-800 text-sm leading-tight">{task.title}</h4>
                                  <span className={cn("shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full", stat.bg, stat.text)}>{stat.label}</span>
                                </div>
                                {task.description && (
                                  <p className="text-xs text-slate-500 line-clamp-1 mb-1.5">{task.description}</p>
                                )}
                                <div className="flex items-center gap-3 flex-wrap">
                                  {task.client_name && (
                                    <span className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                                      <User className="h-3 w-3" /> {task.client_name}
                                    </span>
                                  )}
                                  {task.due_date && (
                                    <span className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                                      <Clock className="h-3 w-3" />
                                      {new Date(task.due_date).toLocaleDateString('pt-BR')}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-bold text-slate-300">Prioridade: {prio.label}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Lado Direito - Sidebar (col-span-3) */}
                <div className="col-span-3 space-y-6">
                  {/* Card Avisos Renovação */}
                  <Card className="border-none shadow-sm bg-white">
                    <CardHeader className="border-b border-slate-50 pb-4">
                      <CardTitle className="text-lg font-bold flex items-center gap-2">
                        <AlertCircle className="h-5 w-5 text-amber-500" />
                        Atenção a Renovações
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 px-6 pt-5">
                      {expiringContracts.length === 0 ? (
                        <p className="text-sm text-slate-500 font-medium text-center py-4">Nenhum contrato vencendo nos próximos 60 dias.</p>
                      ) : (
                        <div className="space-y-3">
                          {expiringContracts.map((client: any) => {
                            const dueDate = new Date(client.data_conclusao);
                            const today = new Date();
                            const isExpired = dueDate < today;
                            const daysLeft = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 3600 * 24));
                            return (
                              <div key={client.id} className={cn(
                                "flex items-center justify-between p-3 rounded-xl border",
                                isExpired ? "bg-red-50/60 border-red-100" : "bg-orange-50/50 border-orange-100"
                              )}>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <p className="font-bold text-slate-800 text-sm truncate">{client.name}</p>
                                    {isExpired && (
                                      <span className="text-[9px] font-black uppercase bg-red-500 text-white px-1.5 py-0.5 rounded-full">Vencido</span>
                                    )}
                                  </div>
                                  <p className="text-[10px] uppercase font-bold text-slate-400">
                                    {dueDate.toLocaleDateString('pt-BR')} {isExpired ? `(há ${Math.abs(daysLeft)} dias)` : `(em ${daysLeft} dias)`}
                                  </p>
                                </div>
                                <Badge className={cn("ml-3 max-w-fit font-bold", isExpired ? 'bg-red-500 text-white' : daysLeft <= 15 ? 'bg-orange-500 text-white' : 'bg-orange-100 text-orange-700')}>
                                  R$ {Number(client.contract_value).toLocaleString('pt-BR')}
                                </Badge>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="border-none shadow-sm bg-white">
                    <CardHeader className="border-b border-slate-50 pb-4">
                      <CardTitle className="text-lg font-bold flex items-center gap-2">
                        <PieChart className="h-5 w-5 text-primary" />
                        Perfil da Carteira
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-6">
                      {myClients.length === 0 ? (
                        <p className="text-sm text-slate-400 text-center py-4">Nenhum cliente cadastrado.</p>
                      ) : (
                        <div className="flex items-center gap-6">
                          {/* SVG Donut Chart */}
                          <div className="relative shrink-0">
                            <svg width="110" height="110" viewBox="0 0 110 110">
                              <circle cx="55" cy="55" r="40" fill="none" stroke="#e2e8f0" strokeWidth="18" />
                              {totalMensal > 0 && (
                                <circle
                                  cx="55" cy="55" r="40"
                                  fill="none"
                                  stroke="#60a5fa"
                                  strokeWidth="18"
                                  strokeDasharray={`${(totalMensal / Math.max(myClients.length, 1)) * 251.2} 251.2`}
                                  strokeDashoffset="62.8"
                                  strokeLinecap="round"
                                  transform="rotate(-90 55 55)"
                                />
                              )}
                              {totalContrato > 0 && (
                                <circle
                                  cx="55" cy="55" r="40"
                                  fill="none"
                                  stroke="hsl(var(--primary))"
                                  strokeWidth="18"
                                  strokeDasharray={`${(totalContrato / Math.max(myClients.length, 1)) * 251.2} 251.2`}
                                  strokeDashoffset={`${62.8 - (totalMensal / Math.max(myClients.length, 1)) * 251.2}`}
                                  strokeLinecap="round"
                                  transform="rotate(-90 55 55)"
                                />
                              )}
                              <text x="55" y="52" textAnchor="middle" className="text-lg" fontSize="16" fontWeight="800" fill="#0f172a">{myClients.length}</text>
                              <text x="55" y="67" textAnchor="middle" fontSize="9" fontWeight="600" fill="#94a3b8">CLIENTES</text>
                            </svg>
                          </div>
                          {/* Legenda */}
                          <div className="space-y-3 flex-1">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-3 h-3 rounded-full bg-blue-400" />
                                <span className="text-sm font-bold text-slate-600">Mensal</span>
                              </div>
                              <span className="font-black text-slate-900">{totalMensal}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-3 h-3 rounded-full bg-primary" />
                                <span className="text-sm font-bold text-slate-600">Contrato</span>
                              </div>
                              <span className="font-black text-slate-900">{totalContrato}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>

              </div>
            </div>
          </div>
        );
      }

      case "ads":
        return (
          <div className="flex-1 flex flex-col bg-slate-50 min-h-screen">
            <SectionHeader
              title="Central de Anúncios"
              actions={
                <div className="flex items-center gap-2">
                  {role === "funcionario" && (
                    <Button
                      className="bg-primary hover:bg-primary-dark text-white font-bold h-9 px-4 gap-2 shadow-sm transition-all active:scale-95"
                      onClick={handleOpenCreateAd}
                      disabled={isActionLoading || isCurrentlySyncing}
                    >
                      <Plus className="h-4 w-4" />
                      <span className="hidden sm:inline">Criar Anúncio</span>
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleManualSync}
                    disabled={isActionLoading || isCurrentlySyncing}
                    className="font-bold h-9 bg-white border-slate-200 text-slate-700 hover:bg-slate-50 px-4 gap-2 transition-all shadow-sm"
                  >
                    {(isActionLoading || isCurrentlySyncing) ? (
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    <span>{(isActionLoading || isCurrentlySyncing) ? "Sincronizando..." : "Sincronizar"}</span>
                  </Button>
                </div>
              }
            />

            <div className="p-4 md:p-8 space-y-6">
              {!selectedOwnerId ? (
                <Card className="p-20 text-center border-dashed border-2 bg-white flex flex-col items-center justify-center space-y-4">
                  <ShoppingBag className="h-12 w-12 text-slate-200" />
                  <h3 className="text-xl font-bold text-slate-800">Selecione uma conta no menu lateral</h3>
                  <p className="text-slate-500 max-w-sm font-medium">Use o seletor de contas na barra lateral esquerda para gerenciar os anúncios de um cliente.</p>
                </Card>
              ) : (
                <AnunciosPromocoes
                  listings={listings as any}
                  pricingData={pricingData}
                  selectedOwnerId={selectedOwnerId}
                  role={role || ""}
                  pagination={listingsCache?.pagination}
                  onPageChange={(page) => {
                    setListingsPage(page);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  searchQuery={listingsSearch}
                  onSearchQueryChange={setListingsSearch}
                  onRefresh={async (sync) => { await refetchListings(sync); }}
                  onDuplicate={(item) => handleOpenDuplicateDialog(item.id, item.title, item.sku)}
                />
              )}
            </div>
          </div>
        );

      case "metrics":
        return (
          <div className="flex-1 flex flex-col bg-slate-50 min-h-screen">
            <SectionHeader title="Análise de Desempenho" />
            <div className="p-4 md:p-8">
              {!selectedOwnerId ? (
                <Card className="p-20 text-center border-dashed border-2 bg-white flex flex-col items-center justify-center space-y-4">
                  <Activity className="h-12 w-12 text-slate-200" />
                  <h3 className="text-xl font-bold text-slate-800">Selecione uma conta</h3>
                  <p className="text-slate-500 max-w-sm font-medium">Use o menu lateral para selecionar o cliente cujas métricas você deseja analisar.</p>
                </Card>
              ) : (
                <MetricsTab ownerId={selectedOwnerId} />
              )}
            </div>
          </div>
        );

      case "licenses":
        return (
          <div className="flex-1 flex flex-col bg-slate-50 min-h-screen">
            <SectionHeader
              title="Licenças & Clientes"
              showDateFilter={true}
              actions={
                <Button
                  onClick={() => setShowCreateDialog(true)}
                  className="bg-primary hover:bg-primary-dark text-primary-foreground shadow-md h-9 px-4 rounded-xl font-bold"
                >
                  <Plus className="mr-2 h-4 w-4" /> NOVO CLIENTE
                </Button>
              }
            />

            <div className="p-4 md:p-8 space-y-6">
              <div className="grid gap-6 md:grid-cols-3">
                <Card className="border-none shadow-sm bg-primary text-primary-foreground overflow-hidden relative min-h-[140px]">
                  <div className="absolute top-0 right-0 p-4 opacity-10">
                    <DollarSign className="h-24 w-24" />
                  </div>
                  <CardContent className="p-8">
                    <p className="text-blue-100 text-[10px] font-bold uppercase tracking-widest mb-2">Total Contratado</p>
                    <div className="text-4xl font-black">{licenses.total} Licenças</div>
                  </CardContent>
                </Card>

                <Card className="border-none shadow-sm bg-white overflow-hidden border border-slate-100 min-h-[140px]">
                  <CardContent className="p-6 text-center flex flex-col items-center justify-center h-full">
                    <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mb-2">Licenças Utilizadas</p>
                    <div className="text-4xl font-black text-slate-900 mb-4">{licenses.used}</div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-2">
                      <div className="bg-primary h-full rounded-full" style={{ width: `${(licenses.used / licenses.total) * 100}%` }} />
                    </div>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tighter">{(licenses.used / licenses.total * 100).toFixed(0)}% ocupado</p>
                  </CardContent>
                </Card>

                <Card className="border-none shadow-sm bg-white border border-slate-100 min-h-[140px]">
                  <CardContent className="p-6 flex flex-col items-center justify-center text-center h-full">
                    <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mb-4">Novo fôlego para sua agência?</p>
                    <Button
                      className="bg-primary text-primary-foreground hover:bg-primary-dark font-black h-10 px-8 rounded-2xl w-full flex items-center gap-2 shadow-sm"
                      onClick={() => navigate("/checkout-licenca")}
                    >
                      COMPRAR MAIS
                    </Button>
                  </CardContent>
                </Card>
              </div>

              <Card className="border-none shadow-sm bg-white overflow-hidden rounded-2xl">
                <CardHeader className="border-b border-slate-50 flex flex-row items-center justify-between pb-4">
                  <div>
                    <CardTitle className="text-xl font-bold text-slate-800">Seus Clientes ({filteredClients.length})</CardTitle>
                    <CardDescription className="text-slate-400 font-medium">Lista de clientes gerenciados dentro do período selecionado.</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/50 border-b border-slate-100">
                          <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Cliente</th>
                          <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Contrato</th>
                          <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Período</th>
                          <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Status</th>
                          <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {loading ? (
                          <tr><td colSpan={5} className="p-20 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-primary/20" /></td></tr>
                        ) : filteredClients.length === 0 ? (
                          <tr><td colSpan={5} className="p-20 text-center text-slate-400 font-medium">Nenhum cliente encontrado no período selecionado.</td></tr>
                        ) : filteredClients.map((client: any) => (
                          <tr key={client.id} className="hover:bg-slate-50/50 transition-colors group">
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                                  {client.name?.charAt(0) || <User className="h-4 w-4" />}
                                </div>
                                <div>
                                  <div className="font-bold text-slate-800 group-hover:text-primary transition-colors">{client.name || "Cliente"}</div>
                                  <div className="text-xs text-slate-400 font-medium">{client.email}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="font-black text-slate-800 text-sm">
                                {client.contract_value ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(client.contract_value) : 'R$ 0,00'}
                              </div>
                              <div className="text-[10px] uppercase tracking-widest font-bold text-primary">
                                {client.format_contrat === 'contrato' ? 'Contrato' : 'Mensal'}
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="text-xs font-bold text-slate-700 whitespace-nowrap">
                                Início: {client.data_inicio ? new Date(client.data_inicio).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'N/A'}
                              </div>
                              <div className="text-[10px] text-slate-400 font-medium whitespace-nowrap">
                                Término: {client.format_contrat === 'contrato' && client.data_conclusao ? new Date(client.data_conclusao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Indeterminado'}
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <Badge className={cn(
                                "font-bold text-[10px] rounded-full px-2.5 py-0.5",
                                client.has_ml_connected ? 'bg-emerald-500 text-white' : 'bg-orange-100 text-orange-600 border-orange-200'
                              )}>
                                {client.has_ml_connected ? 'CONECTADO' : 'PENDENTE ML'}
                              </Badge>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="hover:bg-slate-100 rounded-lg">
                                    <MoreVertical className="h-4 w-4 text-slate-400" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48 font-medium shadow-xl border-slate-100 rounded-2xl p-2 bg-white">
                                  <DropdownMenuItem
                                    className="cursor-pointer gap-2 focus:bg-slate-50 p-2 rounded-xl transition-colors font-bold text-slate-700"
                                    onClick={() => openEditClient(client)}
                                  >
                                    <Edit className="h-4 w-4 text-primary" /> Editar Tudo
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="cursor-pointer gap-2 focus:bg-amber-50 focus:text-amber-700 p-2 rounded-xl text-amber-600 font-bold transition-colors"
                                    onClick={() => handleBlockClient(client.id, client.name)}
                                  >
                                    <Ban className="h-4 w-4" /> Bloquear Acesso
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator className="bg-slate-100 my-1" />
                                  <DropdownMenuItem
                                    className="cursor-pointer gap-2 focus:bg-red-50 focus:text-red-700 p-2 rounded-xl text-red-600 font-bold transition-colors"
                                    onClick={() => handleDeleteClient(client.id, client.name)}
                                  >
                                    <Trash2 className="h-4 w-4" /> Excluir Cliente
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        );

      case "tasks":
        return (
          <div className="flex-1 flex flex-col bg-slate-50 min-h-screen">
            <SectionHeader title="Tarefas Internas Recebidas" showDateFilter={true} />
            <div className="p-8 space-y-8">
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 max-w-5xl mx-auto">
                <Card className="border-none shadow-sm bg-white">
                  <CardContent className="p-4 flex items-center gap-4">
                    <div className="p-2 bg-slate-50 rounded-lg">
                      <ClipboardList className="h-5 w-5 text-slate-500" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Total (Período)</p>
                      <p className="text-xl font-black">{filteredWlTasks?.length || 0}</p>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-none shadow-sm bg-white">
                  <CardContent className="p-4 flex items-center gap-4">
                    <div className="p-2 bg-orange-50 rounded-lg">
                      <Clock className="h-5 w-5 text-orange-500" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Pendentes</p>
                      <p className="text-xl font-black">{filteredWlTasks?.filter(t => t.status === 'pendente').length || 0}</p>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-none shadow-sm bg-white">
                  <CardContent className="p-4 flex items-center gap-4">
                    <div className="p-2 bg-blue-50 rounded-lg">
                      <Activity className="h-5 w-5 text-blue-500" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Em Progresso</p>
                      <p className="text-xl font-black">{filteredWlTasks?.filter(t => t.status === 'em_progresso').length || 0}</p>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-none shadow-sm bg-white">
                  <CardContent className="p-4 flex items-center gap-4">
                    <div className="p-2 bg-emerald-50 rounded-lg">
                      <CheckCircle className="h-5 w-5 text-emerald-500" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Concluídas</p>
                      <p className="text-xl font-black">{filteredWlTasks?.filter(t => t.status === 'concluida').length || 0}</p>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Filters */}
              <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-wrap gap-4 max-w-5xl mx-auto">
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Filtrar por Cliente</Label>
                  <Select value={filterClient} onValueChange={setFilterClient}>
                    <SelectTrigger className="h-10 bg-slate-50 border-none">
                      <SelectValue placeholder="Todos os clientes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos os Clientes</SelectItem>
                      {myClients.map(c => (
                        <SelectItem key={c.id} value={c.id}>{c.name || c.email}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="w-[180px] space-y-1.5">
                  <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Status</Label>
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="h-10 bg-slate-50 border-none">
                      <SelectValue placeholder="Todos" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos os Status</SelectItem>
                      <SelectItem value="pendente">Pendente</SelectItem>
                      <SelectItem value="em_progresso">Em Progresso</SelectItem>
                      <SelectItem value="concluida">Concluída</SelectItem>
                      <SelectItem value="cancelada">Cancelada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="w-[180px] space-y-1.5">
                  <Label className="text-[10px] font-bold uppercase text-slate-400 ml-1">Prioridade</Label>
                  <Select value={filterPriority} onValueChange={setFilterPriority}>
                    <SelectTrigger className="h-10 bg-slate-50 border-none">
                      <SelectValue placeholder="Todas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todas as Prioridades</SelectItem>
                      <SelectItem value="baixa">Baixa</SelectItem>
                      <SelectItem value="media">Média</SelectItem>
                      <SelectItem value="alta">Alta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {wlLoading ? (
                <div className="flex items-center justify-center p-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
              ) : filteredWlTasks && filteredWlTasks.length > 0 ? (
                <div className="space-y-4 max-w-5xl mx-auto">
                  {filteredWlTasks.map((task) => {
                    const client = myClients.find(c => c.id === task.client_id);
                    return (
                      <Card
                        key={task.id}
                        className="overflow-hidden hover:shadow-md transition-shadow cursor-pointer group"
                        onClick={() => setSelectedTask(task)}
                      >
                        <div className="flex">
                          <div className={cn(
                            "w-1.5",
                            task.priority === 'alta' ? 'bg-destructive' :
                              task.priority === 'media' ? 'bg-orange-500' : 'bg-slate-300'
                          )} />
                          <div className="flex-1 p-5">
                            <div className="flex items-start justify-between mb-4">
                              <div>
                                <div className="flex items-center gap-2 mb-1">
                                  <h3 className="text-base font-semibold text-slate-900">{task.title}</h3>
                                  <Badge variant="outline" className="text-[9px] font-black uppercase text-primary border-primary/20 bg-primary/5">
                                    {client?.name || 'Cliente'}
                                  </Badge>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Badge variant="secondary" className="text-[10px] font-bold uppercase">
                                    {task.priority}
                                  </Badge>
                                  <span className="text-[10px] text-slate-400 font-medium uppercase tracking-wider flex items-center">
                                    <Clock className="h-3 w-3 mr-1" />
                                    {new Date(task.created_at).toLocaleDateString('pt-BR')}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Select
                                  defaultValue={task.status}
                                  onValueChange={(val) => updateStatus({ id: task.id, status: val as any })}
                                >
                                  <SelectTrigger className={cn(
                                    "h-8 text-[11px] font-bold uppercase min-w-[130px]",
                                    task.status === 'concluida' ? 'bg-emerald-50 text-emerald-600 border-emerald-200' :
                                      task.status === 'pendente' ? 'bg-orange-50 text-orange-600 border-orange-200' :
                                        'bg-blue-50 text-blue-600 border-blue-200'
                                  )}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="pendente">Pendente</SelectItem>
                                    <SelectItem value="em_progresso">Em Progresso</SelectItem>
                                    <SelectItem value="concluida">Concluída</SelectItem>
                                    <SelectItem value="cancelada">Cancelada</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="bg-slate-50 rounded-lg p-3 text-sm text-slate-600 mb-3">
                              <div className="flex items-start gap-2">
                                <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                                <p className="whitespace-pre-wrap">{task.description || "Sem descrição adicional."}</p>
                              </div>
                            </div>

                            {task.custom_fields && Object.keys(task.custom_fields).length > 2 && (
                              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4 pt-4 border-t border-slate-100">
                                {Object.entries(task.custom_fields).map(([key, value]: [string, any]) => {
                                  if (key === 'form_id' || key === 'form_title') return null;

                                  const renderValue = () => {
                                    const valueArray = Array.isArray(value) ? value : (value ? String(value).split(',') : []);
                                    const hasUrls = valueArray.some(v => typeof v === 'string' && (v.toLowerCase().includes('http') || v.toLowerCase().includes('supabase') || v.toLowerCase().includes('white-label-tasks')));

                                    if (hasUrls) {
                                      return (
                                        <div className="flex items-center gap-1.5 text-primary">
                                          <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                                          <span className="font-black underline underline-offset-2">{valueArray.length} {valueArray.length === 1 ? 'Arquivo' : 'Arquivos'}</span>
                                        </div>
                                      );
                                    }

                                    const valStr = String(value);
                                    return valStr.length > 30 ? valStr.substring(0, 27) + "..." : valStr;
                                  };

                                  return (
                                    <div key={key} className="space-y-0.5">
                                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest truncate">{key}</p>
                                      <div className="text-[11px] font-bold text-slate-700 leading-tight">
                                        {renderValue()}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              ) : (
                <div className="max-w-md mx-auto mt-20">
                  <PlaceholderSection
                    title="Nenhuma tarefa encontrada"
                    icon={ClipboardList}
                  />
                  <p className="text-center text-slate-400 text-sm mt-4">
                    {filterStatus !== "todos" || filterPriority !== "todos" || filterClient !== "todos"
                      ? "Experimente ajustar os filtros para encontrar o que procura."
                      : "As solicitações criadas pelos seus clientes White Label aparecerão aqui."}
                  </p>
                </div>
              )}
            </div>

            <WhiteLabelTaskDetailsDialog
              open={!!selectedTask}
              onOpenChange={(open) => !open && setSelectedTask(null)}
              task={selectedTask}
              clientName={myClients.find(c => c.id === selectedTask?.client_id)?.name}
              isAdmin={true}
              onStatusChange={(val) => {
                updateStatus({ id: selectedTask.id, status: val as any });
                setSelectedTask(null);
              }}
            />
          </div>
        );

      case "settings":
        return (
          <div className="flex-1 flex flex-col bg-slate-50 min-h-screen">
            <SectionHeader title="Configurações do Painel" />
            <div className="p-8 max-w-6xl mx-auto w-full">
              <WhiteLabelFormBuilder />
            </div>
          </div>
        );

      default:
        return (
          <div className="flex-1 flex flex-col bg-slate-50 min-h-screen">
            <SectionHeader title="Seção Independente" />
            <div className="p-20 text-center">
              <LayoutDashboard className="h-16 w-16 text-slate-100 mx-auto mb-4" />
              <h3 className="text-xl font-bold text-slate-800">Conteúdo não mapeado</h3>
              <p className="text-slate-400">Esta seção ainda não foi configurada no roteamento interno.</p>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-slate-50 overflow-hidden">
      {renderContent()}

      <MLAdCreationDialog
        open={createAdDialogOpen}
        onOpenChange={setCreateAdDialogOpen}
        selectedOwnerId={selectedOwnerId}
        onSuccess={() => refetchListings()}
        itemToDuplicateId={itemToDuplicateId}
      />

      <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Duplicar Anúncio</DialogTitle>
            <DialogDescription>
              Altere o título do anúncio duplicado
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="original-title">Título Original</Label>
              <Input id="original-title" value={duplicateItemTitle} disabled className="bg-muted" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-title">Novo Título</Label>
              <Input id="new-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Digite o novo título" maxLength={60} />
              <p className="text-xs text-muted-foreground">{newTitle.length}/60 caracteres</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="long-tail">Calda Longa</Label>
              <Input id="long-tail" value={longTail} onChange={(e) => setLongTail(e.target.value)} placeholder="Digite a calda longa (MODEL ou LINE)" />
              <p className="text-xs text-muted-foreground">Será usado para preencher MODEL ou LINE (prioridade MODEL)</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="custom-sku">SKU Principal</Label>
              <Input id="custom-sku" value={customSku} onChange={(e) => setCustomSku(e.target.value)} placeholder="Digite o SKU principal" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDuplicateDialogOpen(false)} disabled={duplicatingItem !== null}>Cancelar</Button>
            <Button onClick={() => handleDuplicateItem()} disabled={duplicatingItem !== null || !newTitle.trim()}>
              {duplicatingItem ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Duplicando...</> : <><Copy className="mr-2 h-4 w-4" />Duplicar</>}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={missingAttributesDialog.open} onOpenChange={(open) => {
        if (!open) {
          setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" });
          setManualAttributeValues({});
        }
      }}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Atributos Obrigatórios Faltando</DialogTitle>
            <DialogDescription>Este anúncio requer atributos adicionais que não puderam ser copiados automaticamente.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {missingAttributesDialog.attributes.map((attr) => (
              <div key={attr.id} className="space-y-2">
                <Label htmlFor={attr.id}>{attr.name} <span className="text-red-500">*</span></Label>
                {attr.values && attr.values.length > 0 ? (
                  <Select value={manualAttributeValues[attr.id] || ""} onValueChange={(value) => setManualAttributeValues(prev => ({ ...prev, [attr.id]: value }))}>
                    <SelectTrigger id={attr.id}><SelectValue placeholder="Selecione uma opção" /></SelectTrigger>
                    <SelectContent>{attr.values.map((val: any) => <SelectItem key={val.id} value={val.name}>{val.name}</SelectItem>)}</SelectContent>
                  </Select>
                ) : (
                  <Input id={attr.id} value={manualAttributeValues[attr.id] || ""} onChange={(e) => setManualAttributeValues(prev => ({ ...prev, [attr.id]: e.target.value }))} placeholder={`Digite ${attr.name.toLowerCase()}`} />
                )}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setMissingAttributesDialog({ open: false, attributes: [], itemId: "", newTitle: "" }); setManualAttributeValues({}); }} disabled={duplicatingItem !== null}>Cancelar</Button>
            <Button onClick={handleSubmitManualAttributes} disabled={duplicatingItem !== null}>{duplicatingItem ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Duplicando...</> : <><Copy className="mr-2 h-4 w-4" />Duplicar Anúncio</>}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-green-600" />Anúncio Duplicado com Sucesso!</DialogTitle>
            <DialogDescription>O anúncio foi criado e já está disponível no Mercado Livre</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>MLB do Produto</Label>
              <div className="flex gap-2">
                <Input value={successData?.mlb || ""} readOnly className="bg-muted" />
                <Button variant="outline" size="icon" onClick={() => { navigator.clipboard.writeText(successData?.mlb || ""); toast({ title: "MLB copiado!" }); }}><Copy className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Link do Anúncio</Label>
              <div className="flex gap-2">
                <Input value={successData?.permalink || ""} readOnly className="bg-muted" />
                <Button variant="outline" size="icon" onClick={() => { navigator.clipboard.writeText(successData?.permalink || ""); toast({ title: "Link copiado!" }); }}><Copy className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ALERT DIALOG DE CONFIRMAÇÃO (BLOQUEIO/EXCLUSÃO) */}
      <AlertDialog open={!!confirmAction} onOpenChange={() => !creating && setConfirmAction(null)}>
        <AlertDialogContent className="w-[92%] max-w-[400px] border-none rounded-3xl p-0 overflow-hidden shadow-2xl">
          <div className={cn(
            "p-6 text-white bg-gradient-to-br",
            confirmAction?.type === 'delete' ? "from-red-600 to-red-700" : "from-amber-500 to-amber-600"
          )}>
            <div className="flex flex-col items-center text-center gap-4">
              <div className="p-4 bg-white/20 rounded-2xl backdrop-blur-md">
                {confirmAction?.type === 'delete' ? (
                  <Trash2 className="h-8 w-8 text-white" />
                ) : (
                  <Ban className="h-8 w-8 text-white" />
                )}
              </div>
              <div className="space-y-1">
                <AlertDialogTitle className="text-xl font-black">
                  {confirmAction?.type === 'delete' ? "Confirmar Exclusão?" : "Bloquear Acesso?"}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-white/80 font-medium text-xs">
                  Atenção ao realizar esta ação crítica no sistema.
                </AlertDialogDescription>
              </div>
            </div>
          </div>

          <div className="p-6 bg-white space-y-4">
            <p className="text-sm text-slate-600 text-center font-medium leading-relaxed">
              Você está prestes a {confirmAction?.type === 'delete' ? 'excluir permanentemente' : 'bloquear o acesso de'}
              <br />
              <strong className="text-slate-900">"{confirmAction?.clientName}"</strong>.
              {confirmAction?.type === 'delete' && (
                <span className="block mt-2 text-red-600 font-bold text-xs uppercase tracking-widest">Ação Irreversível</span>
              )}
            </p>

            <div className="flex flex-col gap-2 pt-2">
              <Button
                variant="destructive"
                className={cn(
                  "h-12 rounded-xl font-black text-sm shadow-lg transition-all",
                  confirmAction?.type === 'delete'
                    ? "bg-red-600 hover:bg-red-700 shadow-red-200"
                    : "bg-amber-600 hover:bg-amber-700 shadow-amber-200"
                )}
                onClick={handleConfirmAction}
                disabled={creating}
              >
                {confirmAction?.type === 'delete' ? "SIM, EXCLUIR CLIENTE" : "SIM, BLOQUEAR ACESSO"}
              </Button>
              <AlertDialogCancel asChild>
                <Button variant="ghost" className="h-12 font-bold text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl">
                  CANCELAR AÇÃO
                </Button>
              </AlertDialogCancel>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* NOVO CLIENTE DIALOG */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="w-[94%] sm:max-w-[640px] p-0 border-none rounded-3xl shadow-2xl overflow-hidden">
          <div className="bg-[#124675] p-5 md:p-6 text-white shrink-0">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md">
                <UserPlus className="h-7 w-7 text-white" />
              </div>
              <div>
                <DialogTitle className="text-xl font-black">{editingClientId ? "Editar Cliente" : "Novo Cliente"}</DialogTitle>
                <DialogDescription className="text-blue-100/70 font-medium text-sm mt-1">
                  {editingClientId ? "Atualize as informações e detalhes do contrato do cliente." : "Cadastre um novo cliente na sua plataforma."}
                </DialogDescription>
              </div>
            </div>
          </div>

          <form onSubmit={handleCreateClient}>
            <div className="p-5 md:p-6 bg-white overflow-y-auto max-h-[70vh]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-8 items-start">

                {/* Lado Esquerdo - Dados do Usuário */}
                <div className="space-y-5">
                  <div className="space-y-2">
                    <Label htmlFor="create-name" className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Nome Completo</Label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <Input
                        id="create-name"
                        className="pl-9 h-10 bg-slate-50 border-none rounded-xl font-medium text-sm"
                        placeholder="Ex: João Silva"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="create-email" className="text-[10px] font-black uppercase text-slate-400 tracking-wider">E-mail de Acesso</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <Input
                        id="create-email"
                        type="email"
                        className="pl-9 h-10 bg-slate-50 border-none rounded-xl font-medium text-sm"
                        placeholder="email@cliente.com"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                  {!editingClientId && (
                    <div className="space-y-2">
                      <Label htmlFor="create-password" className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Senha Provisória</Label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input
                          id="create-password"
                          type="password"
                          className="pl-9 h-10 bg-slate-50 border-none rounded-xl font-medium text-sm"
                          placeholder="Senha"
                          value={formData.password}
                          onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                          required
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Lado Direito - Contrato */}
                <div className="space-y-5 bg-slate-50/50 p-5 rounded-2xl border border-slate-100">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="p-2 bg-blue-100/50 rounded-lg">
                      <Settings2 className="h-4 w-4 text-blue-600" />
                    </div>
                    <h3 className="text-[11px] font-black text-slate-900 uppercase tracking-widest">
                      Detalhes do Contrato
                    </h3>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-[9px] font-black uppercase text-slate-400">Valor Acordado</Label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">R$</span>
                          <Input
                            type="number"
                            className="pl-9 h-10 bg-white border border-slate-200 rounded-xl text-xs font-bold shadow-sm"
                            placeholder="0,00"
                            value={formData.contract_value}
                            onChange={(e) => setFormData({ ...formData, contract_value: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-[9px] font-black uppercase text-slate-400">Tipo Mínimo</Label>
                        <Select
                          value={formData.format_contrat}
                          onValueChange={(val) => setFormData({ ...formData, format_contrat: val })}
                        >
                          <SelectTrigger className="h-10 bg-white border border-slate-200 rounded-xl text-xs font-bold shadow-sm focus:ring-[#124675]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="mensal">Mensal</SelectItem>
                            <SelectItem value="contrato">Contrato</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-[9px] font-black uppercase text-slate-400">Data de Início</Label>
                        <Input
                          type="date"
                          className="h-10 bg-white border border-slate-200 rounded-xl text-xs font-bold px-3 shadow-sm"
                          value={formData.data_inicio}
                          onChange={(e) => setFormData({ ...formData, data_inicio: e.target.value })}
                        />
                      </div>

                      {formData.format_contrat === 'contrato' ? (
                        <div className="space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
                          <Label className="text-[9px] font-black uppercase text-slate-400">Data de Término</Label>
                          <Input
                            type="date"
                            className="h-10 bg-white border border-slate-200 rounded-xl text-xs font-bold px-3 shadow-sm"
                            value={formData.data_conclusao}
                            onChange={(e) => setFormData({ ...formData, data_conclusao: e.target.value })}
                          />
                        </div>
                      ) : (
                        <div className="space-y-1.5 opacity-50 pointer-events-none">
                          <Label className="text-[9px] font-black uppercase text-slate-400">Data de Término</Label>
                          <Input
                            type="text"
                            disabled
                            className="h-10 bg-white border border-slate-200 rounded-xl text-xs font-bold px-3 shadow-sm"
                            value="Indeterminado"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

              </div>
            </div>

            <div className="p-5 md:p-6 pt-0 bg-white rounded-b-3xl shrink-0">
              <Button
                type="submit"
                className="w-full h-11 bg-[#124675] hover:bg-[#124675]/90 text-white font-black text-sm rounded-xl shadow-lg shadow-[#124675]/20 group transition-all"
                disabled={creating}
              >
                {creating ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>{editingClientId ? "SALVAR ALTERAÇÕES" : "ATIVAR NOVO CLIENTE"}</>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlaceholderSection({ title, icon: Icon }: { title: string, icon: any }) {
  return (
    <Card className="col-span-full border-none shadow-sm bg-white p-20 text-center">
      <Icon className="h-16 w-16 text-slate-200 mx-auto mb-6" />
      <h3 className="text-2xl font-black text-slate-800 mb-2">{title}</h3>
    </Card>
  );
}
