import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { apiPut, apiDelete, apiPost, apiGet } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Edit, Loader2, Users, Download, Upload, UserPlus, AlertCircle, Trash2, Info, RefreshCw, Link2, Search, CalendarClock, Clock3, ChevronLeft, ChevronRight, ArrowUp, ArrowDown, ChevronsUpDown } from "lucide-react";
import { BulkPricingUpload } from "./BulkPricingUpload";
import { CreateClientDialog } from "./CreateClientDialog";
import { GenerateClientOnboardingDialog } from "./GenerateClientOnboardingDialog";
import { UpcomingExpirations } from "./contracts/UpcomingExpirations";

interface Client {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
  auth_email: string | null;
  client_name: string | null;
  tax_rate: number | null;
  data_inicio: string | null;
  data_conclusao: string | null;
  anuncios: number | null;
  pesquisa_mercado: number | null;
  reunioes: number | null;
  plano: string | null;
  format_contrat: string | null;
  list_id: string | null;
  whatsapp_group_jid?: string | null;
  whatsapp_group_name?: string | null;
  is_active?: boolean;
  market_research_extra_access?: boolean;
  role?: string;
}

interface OnboardingLinkStatus {
  id: string;
  plan_type: string;
  contract_type: string;
  status: "pending" | "processing" | "completed" | "failed" | "expired" | "cancelled";
  expires_at: string;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  last_error?: string | null;
  client_name?: string | null;
  clickup_folder_id?: string | null;
  clickup_advertising_list_id?: string | null;
  clickup_general_list_id?: string | null;
  created_user_id?: string | null;
  panel_created_at?: string | null;
  clickup_tasks_created_at?: string | null;
  sheets_synced_at?: string | null;
  sheets_clients_synced_at?: string | null;
  ml_connected?: boolean;
  ml_synced?: boolean;
  ml_sync_error?: boolean;
  collaborator_invited_at?: string | null;
  collaborator_confirmed_at?: string | null;
  cost_sheet_at?: string | null;
  cost_sheet_later_at?: string | null;
  extra_steps?: Array<{ title: string; done: boolean }>;
  sheets_access_synced_at?: string | null;
}

type ColKey = "cliente" | "plano" | "gestao" | "anuncios" | "pesquisa" | "contrato" | "vigencia" | "aliquota" | "grupo" | "status";
/** Cabeçalhos clicáveis: 1º clique, 2º clique e o 3º volta ao normal. Ordenação ("sort") ou filtro ("filter"). */
const COLS: Record<ColKey, { label: string; kind: "sort" | "filter"; steps: [string, string] }> = {
  cliente: { label: "Cliente", kind: "sort", steps: ["A → Z", "Z → A"] },
  plano: { label: "Plano", kind: "sort", steps: ["A → Z", "Z → A"] },
  gestao: { label: "Gestão", kind: "sort", steps: ["Maior primeiro", "Menor primeiro"] },
  anuncios: { label: "Anúncios", kind: "sort", steps: ["Maior primeiro", "Menor primeiro"] },
  pesquisa: { label: "Pesquisa", kind: "sort", steps: ["Maior primeiro", "Menor primeiro"] },
  contrato: { label: "Contrato", kind: "filter", steps: ["Contrato", "Mensal"] },
  vigencia: { label: "Vigência", kind: "sort", steps: ["Vence antes", "Vence depois"] },
  aliquota: { label: "Alíquota", kind: "sort", steps: ["Maior primeiro", "Menor primeiro"] },
  grupo: { label: "Grupo WhatsApp", kind: "filter", steps: ["Com grupo", "Sem grupo"] },
  status: { label: "Status", kind: "filter", steps: ["Ativos", "Inativos"] },
};

export function Clientes() {
  const { toast } = useToast();
  const { hasAccess, role, loading: authLoading } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editTaxRate, setEditTaxRate] = useState("");
  const [editReuniones, setEditReuniones] = useState("");
  const [editAnuncios, setEditAnuncios] = useState("");
  const [editPesquisaMercado, setEditPesquisaMercado] = useState("");
  const [editPlano, setEditPlano] = useState("Gestão");
  const [editFormatContrat, setEditFormatContrat] = useState("mensal");
  const [editDataInicio, setEditDataInicio] = useState("");
  const [editDataConclusao, setEditDataConclusao] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [waGroups, setWaGroups] = useState<{ jid: string; name: string | null; size: number | null; clients: string[] }[]>([]);
  const [waConfigured, setWaConfigured] = useState(true);
  const [waLoading, setWaLoading] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [editWaGroup, setEditWaGroup] = useState<string>("none");
  const [editExtraAccess, setEditExtraAccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [selectedClientOwnerId, setSelectedClientOwnerId] = useState<string | null>(null);
  const [selectedClientName, setSelectedClientName] = useState<string | null>(null);
  const [createClientDialogOpen, setCreateClientDialogOpen] = useState(false);
  const [generateFormDialogOpen, setGenerateFormDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [recalcDialogOpen, setRecalcDialogOpen] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [lastUpdatedTax, setLastUpdatedTax] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [colState, setColState] = useState<{ key: ColKey; step: 1 | 2 } | null>(null);
  const [contractFilter, setContractFilter] = useState<"all" | "active" | "next30" | "expired">("all");
  const [onboardingLinks, setOnboardingLinks] = useState<OnboardingLinkStatus[]>([]);
  const [loadingOnboardingLinks, setLoadingOnboardingLinks] = useState(false);
  const [onboardingPage, setOnboardingPage] = useState(1);
  const [onboardingTotalPages, setOnboardingTotalPages] = useState(1);
  const [deletingOnboardingLinkId, setDeletingOnboardingLinkId] = useState<string | null>(null);
  const onboardingPageSize = 5;
  const itemsPerPage = 20;

  useEffect(() => {
    if (role && !authLoading) {
      loadClients();
      loadOnboardingLinks();
    }
  }, [role, authLoading]);

  const [onboardingActionId, setOnboardingActionId] = useState<string | null>(null);
  const confirmCollaborator = async (link: OnboardingLinkStatus, confirmed: boolean) => {
    setOnboardingActionId(link.id);
    try {
      await apiPost(`/api/client-onboarding/forms/${link.id}/colaborador-confirmado`, { confirmed });
      await loadOnboardingLinks();
    } catch (error) {
      toast({ title: "Não foi possível salvar", description: error instanceof Error ? error.message : "Tente de novo.", variant: "destructive" });
    } finally {
      setOnboardingActionId(null);
    }
  };
  const openCostSheet = async (link: OnboardingLinkStatus) => {
    setOnboardingActionId(link.id);
    // Abre a aba no clique (o Safari bloqueia window.open depois de um await) e só depois coloca o endereço.
    const tab = window.open("", "_blank");
    try {
      const result = await apiGet(`/api/client-onboarding/forms/${link.id}/planilha-custo`, undefined);
      if (result?.url && tab) { tab.opener = null; tab.location.href = result.url; }
      else if (result?.url) window.open(result.url, "_blank", "noopener");
      else tab?.close();
    } catch (error) {
      tab?.close();
      toast({ title: "Não foi possível abrir a planilha", description: error instanceof Error ? error.message : "Tente de novo.", variant: "destructive" });
    } finally {
      setOnboardingActionId(null);
    }
  };

  const loadOnboardingLinks = async (page = onboardingPage) => {
    if (!role || !["admin", "funcionario"].includes(role)) return;
    setLoadingOnboardingLinks(true);
    try {
      const result = await apiGet(`/api/client-onboarding/forms?page=${page}&page_size=${onboardingPageSize}`, undefined);
      setOnboardingLinks(Array.isArray(result?.forms) ? result.forms : []);
      setOnboardingPage(Number(result?.pagination?.page || page));
      setOnboardingTotalPages(Number(result?.pagination?.total_pages || 1));
    } catch (error) {
      console.error("Error loading onboarding form statuses:", error);
    } finally {
      setLoadingOnboardingLinks(false);
    }
  };

  const deleteOnboardingLink = async (link: OnboardingLinkStatus) => {
    if (!window.confirm("Excluir este link e seu histórico? O formulário deixará de funcionar.")) return;
    setDeletingOnboardingLinkId(link.id);
    try {
      await apiDelete(`/api/client-onboarding/forms/${link.id}`);
      const targetPage = onboardingLinks.length === 1 && onboardingPage > 1 ? onboardingPage - 1 : onboardingPage;
      await loadOnboardingLinks(targetPage);
      toast({ title: "Link excluído", description: "O formulário não poderá mais ser utilizado." });
    } catch (error: any) {
      toast({ title: "Erro ao excluir link", description: error?.message || "Tente novamente.", variant: "destructive" });
    } finally {
      setDeletingOnboardingLinkId(null);
    }
  };

  useEffect(() => {
    if (!role || !["admin", "funcionario"].includes(role)) return;
    try {
      const storedSession = JSON.parse(localStorage.getItem("mm_session") || "null");
      if (storedSession?.access_token) void supabase.realtime.setAuth(storedSession.access_token);
    } catch (error) {
      console.warn("Não foi possível autenticar o canal de onboarding", error);
    }

    const channel = supabase
      .channel("client-onboarding-link-statuses")
      .on("postgres_changes", { event: "*", schema: "public", table: "client_onboarding_links" }, () => {
        void loadOnboardingLinks();
      })
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [role, onboardingPage]);

  const loadClients = async () => {
    setLoading(true);
    try {
      const { apiRequest } = await import("@/lib/api");
      const data = await apiRequest("/api/ml/accounts");

      if (data?.accounts && Array.isArray(data.accounts)) {
        // Se for funcionário, filtramos estritamente para aparecer apenas role 'cliente' 
        // E também removemos qualquer um que tenha o plano 'White Label'
        const filtered = role === 'funcionario'
          ? data.accounts.filter((acc: any) => 
              acc.role?.toLowerCase() === 'cliente' && 
              acc.plano !== 'White Label'
            )
          : data.accounts;
        setClients(filtered);
      } else {
        setClients([]);
      }
    } catch (error: any) {
      console.error("Error loading clients:", error);
      toast({
        title: "Erro ao carregar clientes",
        description: error.message || "Erro desconhecido ao carregar clientes",
        variant: "destructive",
      });
      setClients([]);
    } finally {
      setLoading(false);
      setCurrentPage(1);
    }
  };

  const loadWaGroups = async (fresh = false) => {
    setWaLoading(true);
    setWaError(null);
    try {
      const data = await apiGet(`/api/whatsapp/groups${fresh ? "?fresh=1" : ""}`, undefined);
      setWaConfigured(data?.configured !== false);
      setWaGroups(Array.isArray(data?.groups) ? data.groups : []);
    } catch (error: any) {
      setWaError(error?.message || "Não foi possível carregar os grupos do WhatsApp.");
    } finally {
      setWaLoading(false);
    }
  };

  const handleEdit = (client: Client) => {
    setSelectedClient(client);
    setEditName(client.client_name || client.ml_user_data?.nickname || "");
    setEditEmail(client.auth_email || client.ml_user_data?.email || "");
    setEditTaxRate(client.tax_rate?.toString() || "0");
    setEditReuniones(client.reunioes?.toString() || "0");
    setEditAnuncios(client.anuncios?.toString() || "0");
    setEditPesquisaMercado(client.pesquisa_mercado?.toString() || "0");
    setEditPlano(client.plano || "Gestão");
    setEditFormatContrat(client.format_contrat || "mensal");
    setEditDataInicio(client.data_inicio || "");
    setEditDataConclusao(client.data_conclusao || "");
    setEditIsActive(client.is_active !== false);
    setEditExtraAccess(client.market_research_extra_access === true);
    setEditWaGroup(client.whatsapp_group_jid || "none");
    void loadWaGroups();
    setEditDialogOpen(true);
  };

  const handleSave = async () => {
    if (!selectedClient) return;

    const trimmedName = editName?.trim() || "";
    const trimmedEmail = editEmail?.trim() || "";

    if (!trimmedName || !trimmedEmail) {
      toast({
        title: "Erro",
        description: "Preencha o nome e e-mail com informações válidas.",
        variant: "destructive",
      });
      return;
    }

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
      const data = await apiPut('/api/auth/update-client', {
        owner_id: selectedClient.owner_id,
        client_name: trimmedName,
        email: trimmedEmail,
        tax_rate: taxRate,
        reunioes: parseInt(editReuniones) || 0,
        anuncios: parseInt(editAnuncios) || 0,
        pesquisa_mercado: parseInt(editPesquisaMercado) || 0,
        plano: editPlano,
        format_contrat: editFormatContrat,
        data_inicio: editDataInicio || null,
        data_conclusao: editFormatContrat === 'mensal' ? null : (editDataConclusao || null),
        is_active: editIsActive,
        market_research_extra_access: editExtraAccess
      });

      if (data.error) throw new Error(data.error);

      const newWaGroup = editWaGroup === "none" ? null : editWaGroup;
      if (newWaGroup !== (selectedClient.whatsapp_group_jid || null)) {
        const wa = await apiPut('/api/whatsapp/client-group', { owner_id: selectedClient.owner_id, jid: newWaGroup });
        if (wa?.error) throw new Error(wa.error);
      }

      toast({
        title: "Sucesso!",
        description: "Cliente atualizado com sucesso",
      });

      // Se a alíquota mudou, abrir modal de recalculo
      if (taxRate !== selectedClient.tax_rate) {
        setLastUpdatedTax(taxRate);
        setRecalcDialogOpen(true);
      }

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

  const handleDelete = async () => {
    if (!clientToDelete) return;

    setDeleting(true);
    try {
      const data = await apiDelete('/api/auth/delete-client', {
        owner_id: clientToDelete.owner_id,
      });

      if (data.error) throw new Error(data.error);

      toast({
        title: "Sucesso!",
        description: "Cliente excluído com sucesso",
      });

      setDeleteDialogOpen(false);
      setClientToDelete(null);
      await loadClients();

      // Notify other components that client data was updated
      window.dispatchEvent(new Event('clients-updated'));
    } catch (error: any) {
      console.error("Error deleting client:", error);
      toast({
        title: "Erro ao excluir cliente",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleRecalculateAll = async () => {
    if (!selectedClient || lastUpdatedTax === null) return;

    try {
      setIsRecalculating(true);

      await apiPost('/api/ml/prices/recalculate-all', {
        owner_id: selectedClient.owner_id,
        tax_rate: lastUpdatedTax
      });

      toast({
        title: "Recalculo Concluído",
        description: "Todos os anúncios foram atualizados com a nova alíquota.",
      });
      setRecalcDialogOpen(false);
    } catch (error: any) {
      console.error("Error recalculating:", error);
      toast({
        title: "Erro no Recalculo",
        description: error.message || "Não foi possível recalcular os itens.",
        variant: "destructive",
      });
    } finally {
      setIsRecalculating(false);
    }
  };

  const getDisplayName = (client: Client) => {
    return client.client_name || client.ml_user_data?.nickname || "Sem nome";
  };

  const planOptions = useMemo(() => Array.from(new Set(
    clients.map((client) => client.plano).filter((plan): plan is string => Boolean(plan))
  )).sort((a, b) => a.localeCompare(b, 'pt-BR')), [clients]);

  const filteredClients = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLocaleLowerCase('pt-BR');
    return clients.filter((client) => {
      if (planFilter !== 'all' && client.plano !== planFilter) return false;
      if (contractFilter === 'active' && client.is_active === false) return false;
      if (contractFilter === 'next30' || contractFilter === 'expired') {
        if (client.is_active === false || !client.data_conclusao) return false;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const endDate = new Date(`${client.data_conclusao}T00:00:00`);
        const daysRemaining = Math.ceil((endDate.getTime() - today.getTime()) / 86400000);
        if (Number.isNaN(daysRemaining)) return false;
        if (contractFilter === 'next30' && (daysRemaining < 0 || daysRemaining > 30)) return false;
        if (contractFilter === 'expired' && daysRemaining >= 0) return false;
      }
      if (!normalizedSearch) return true;
      return [getDisplayName(client), client.auth_email, client.ml_user_data?.email]
        .some((value) => String(value || '').toLocaleLowerCase('pt-BR').includes(normalizedSearch));
    });
  }, [clients, contractFilter, planFilter, searchTerm]);

  const viewClients = useMemo(() => {
    if (!colState) return filteredClients;
    const { key, step } = colState;
    if (key === "status") return filteredClients.filter((c) => step === 1 ? c.is_active !== false : c.is_active === false);
    if (key === "grupo") return filteredClients.filter((c) => step === 1 ? !!c.whatsapp_group_jid : !c.whatsapp_group_jid);
    if (key === "contrato") return filteredClients.filter((c) => (c.format_contrat || "").toLowerCase() === (step === 1 ? "contrato" : "mensal"));
    const dir = step === 1 ? 1 : -1;
    const text = (c: Client) => key === "cliente" ? getDisplayName(c) : (c.plano || "");
    const num = (c: Client) => key === "gestao" ? c.reunioes : key === "anuncios" ? c.anuncios : key === "pesquisa" ? c.pesquisa_mercado : c.tax_rate;
    const end = (c: Client) => (c.data_conclusao ? new Date(`${c.data_conclusao}T00:00:00`).getTime() : NaN);
    return [...filteredClients].sort((a, b) => {
      if (key === "cliente" || key === "plano") return dir * text(a).localeCompare(text(b), "pt-BR");
      if (key === "vigencia") {
        const ea = end(a), eb = end(b);
        if (Number.isNaN(ea) && Number.isNaN(eb)) return 0;
        if (Number.isNaN(ea)) return 1; // sem data de fim fica sempre por último
        if (Number.isNaN(eb)) return -1;
        return dir * (ea - eb);
      }
      return -dir * ((num(a) ?? 0) - (num(b) ?? 0)); // passo 1: maior primeiro
    });
  }, [filteredClients, colState]);

  const clickCol = (key: ColKey) => setColState((cur) => !cur || cur.key !== key ? { key, step: 1 } : cur.step === 1 ? { key, step: 2 } : null);

  const ColHead = ({ k, className }: { k: ColKey; className?: string }) => {
    const col = COLS[k];
    const active = colState?.key === k ? colState.step : 0;
    const Icon = !active ? ChevronsUpDown : col.kind === "sort" ? (active === 1 ? ArrowUp : ArrowDown) : null;
    return (
      <TableHead className={className} aria-sort={active && col.kind === "sort" ? (active === 1 ? "ascending" : "descending") : undefined}>
        <button
          type="button"
          onClick={() => clickCol(k)}
          className={cn("inline-flex items-center gap-1 rounded-md -ml-1 px-1 py-0.5 text-left hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active ? "text-foreground font-semibold" : "")}
          title={active ? `${col.steps[active - 1]} · clique para ${active === 1 ? col.steps[1].toLowerCase() : "voltar ao normal"}` : `Clique para ${col.kind === "sort" ? "ordenar" : "filtrar"}: ${col.steps[0].toLowerCase()}`}
        >
          <span>{col.label}</span>
          {Icon && <Icon className="h-3.5 w-3.5 opacity-60" />}
        </button>
        {active ? <span className="block text-[11px] font-normal text-primary leading-tight">{col.steps[active - 1]}</span> : null}
      </TableHead>
    );
  };

  const contractOverview = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const contracts = clients
      .filter((client) => client.is_active !== false && client.data_conclusao)
      .map((client) => {
        const endDate = new Date(`${client.data_conclusao}T00:00:00`);
        const daysRemaining = Math.ceil((endDate.getTime() - startOfToday.getTime()) / 86400000);
        return { client, endDate, daysRemaining };
      })
      .filter(({ endDate }) => !Number.isNaN(endDate.getTime()))
      .sort((a, b) => a.endDate.getTime() - b.endDate.getTime());

    return {
      expired: contracts.filter(({ daysRemaining }) => daysRemaining < 0),
      next30Days: contracts.filter(({ daysRemaining }) => daysRemaining >= 0 && daysRemaining <= 30),
      upcoming: contracts.filter(({ daysRemaining }) => daysRemaining >= 0).slice(0, 5),
    };
  }, [clients]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, planFilter, contractFilter, colState]);

  const handleExportPricing = async (client: Client) => {
    setExporting(true);
    try {
      // Buscar dados de precificação do cliente
      const { data: pricingData, error } = await supabase
        .from('item_pricing')
        .select('*')
        .eq('owner_id', client.owner_id);

      if (error) throw error;

      if (!pricingData || pricingData.length === 0) {
        toast({
          title: "Sem dados",
          description: "Este cliente não possui dados de precificação",
          variant: "destructive",
        });
        return;
      }

      // Preparar dados no formato de matriz bidimensional para Google Sheets
      const headers = [
        'MLB',
        'Custo do Produto (R$)',
        'Preço Final (R$)',
        'Taxa ML (R$)',
        'Frete (R$)',
        'Imposto (R$)',
        'Lucro (R$)',
        'Margem (%)',
        'Data de Criação'
      ];

      const rows = pricingData.map(item => [
        item.item_id,
        item.cost_price?.toFixed(2) || '0.00',
        item.final_price?.toFixed(2) || '0.00',
        item.ml_fee?.toFixed(2) || '0.00',
        item.shipping_cost?.toFixed(2) || '0.00',
        item.tax_amount?.toFixed(2) || '0.00',
        item.profit?.toFixed(2) || '0.00',
        item.profit_margin?.toFixed(2) || '0.00',
        new Date(item.created_at).toLocaleDateString('pt-BR')
      ]);

      // Matriz bidimensional com headers + dados
      const sheetData = [headers, ...rows];

      // Chamar edge function para criar planilha no Google Sheets
      const { data: result, error: exportError } = await invokeFunction('export-google-sheets', {
        body: { data: sheetData }
      });

      if (exportError) throw exportError;

      if (result?.success && result?.spreadsheet_link) {
        toast({
          title: "Planilha criada com sucesso!",
          description: "Abrindo planilha no Google Sheets...",
        });

        // Abrir planilha em nova aba
        window.open(result.spreadsheet_link, '_blank');
      } else {
        throw new Error(result?.error || 'Erro ao criar planilha');
      }
    } catch (error: any) {
      console.error("Error exporting pricing:", error);
      toast({
        title: "Erro ao exportar",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  // Verificar permissão de acesso
  if (authLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[500px] space-y-4">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <div className="text-center space-y-2">
          <p className="text-lg font-medium">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!hasAccess(['admin', 'funcionario'])) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center h-[500px] space-y-4">
          <AlertCircle className="h-16 w-16 text-destructive" />
          <div className="text-center space-y-2">
            <p className="text-lg font-medium">Acesso Negado</p>
            <p className="text-sm text-muted-foreground">
              Você não tem permissão para acessar esta seção
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // We only show the full-page loader if it's the very first time loading (empty clients)
  if (loading && clients.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[500px] space-y-4">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <div className="text-center space-y-2">
          <p className="text-lg font-medium">Carregando clientes...</p>
          <p className="text-sm text-muted-foreground">Por favor, aguarde</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card
          role="button"
          tabIndex={0}
          aria-pressed={contractFilter === 'active'}
          onClick={() => setContractFilter((current) => current === 'active' ? 'all' : 'active')}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setContractFilter((current) => current === 'active' ? 'all' : 'active'); }}
          className={cn("cursor-pointer transition-colors hover:bg-muted/50", contractFilter === 'active' && "border-primary ring-1 ring-primary")}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Contratos ativos</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{clients.filter((client) => client.is_active !== false).length}</div>
            <p className="text-xs text-muted-foreground">clientes atualmente ativos</p>
          </CardContent>
        </Card>
        <Card
          role="button"
          tabIndex={0}
          aria-pressed={contractFilter === 'next30'}
          onClick={() => setContractFilter((current) => current === 'next30' ? 'all' : 'next30')}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setContractFilter((current) => current === 'next30' ? 'all' : 'next30'); }}
          className={cn("cursor-pointer transition-colors hover:bg-muted/50", contractFilter === 'next30' && "border-amber-500 ring-1 ring-amber-500")}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Vencem em até 30 dias</CardTitle>
            <CalendarClock className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">{contractOverview.next30Days.length}</div>
            <p className="text-xs text-muted-foreground">contratos que precisam de atenção</p>
          </CardContent>
        </Card>
        <Card
          role="button"
          tabIndex={0}
          aria-pressed={contractFilter === 'expired'}
          onClick={() => setContractFilter((current) => current === 'expired' ? 'all' : 'expired')}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setContractFilter((current) => current === 'expired' ? 'all' : 'expired'); }}
          className={cn("cursor-pointer transition-colors hover:bg-muted/50", contractFilter === 'expired' && "border-destructive ring-1 ring-destructive")}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Contratos vencidos</CardTitle>
            <AlertCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{contractOverview.expired.length}</div>
            <p className="text-xs text-muted-foreground">clientes ativos com data expirada</p>
          </CardContent>
        </Card>
      </div>

      <UpcomingExpirations
        items={contractOverview.upcoming.map(({ client, endDate, daysRemaining }) => ({ key: client.owner_id, name: getDisplayName(client), endDate, daysRemaining }))}
        onSelect={(ownerId) => {
          const client = contractOverview.upcoming.find((item) => item.client.owner_id === ownerId)?.client;
          if (!client) return;
          setSelectedClientOwnerId(client.owner_id);
          setSelectedClientName(getDisplayName(client));
        }}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Link2 className="h-4 w-4" />
              Formulários de onboarding
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">Status dos links gerados e do provisionamento do cliente.</p>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={() => void loadOnboardingLinks()} disabled={loadingOnboardingLinks} aria-label="Atualizar status dos formulários">
            <RefreshCw className={cn("h-4 w-4", loadingOnboardingLinks && "animate-spin")} />
          </Button>
        </CardHeader>
        <CardContent>
          {onboardingLinks.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum formulário gerado neste ambiente.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Gerado em</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Plano</TableHead>
                    <TableHead>Expira em</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Detalhe</TableHead>
                    <TableHead className="w-12"><span className="sr-only">Ações</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {onboardingLinks.map((link) => {
                    const statusLabels: Record<OnboardingLinkStatus["status"], string> = {
                      pending: "Aguardando preenchimento",
                      processing: "Processando",
                      completed: "Concluído",
                      failed: "Precisa de atenção",
                      expired: "Expirado",
                      cancelled: "Cancelado",
                    };
                    const statusVariant = link.status === "completed" ? "default" : link.status === "failed" || link.status === "expired" ? "destructive" : "secondary";
                    const steps = [
                      ["ClickUp", Boolean(link.clickup_folder_id && link.clickup_advertising_list_id && link.clickup_general_list_id)],
                      ["Painel", Boolean(link.panel_created_at && link.created_user_id)],
                      ["Tarefas", Boolean(link.clickup_tasks_created_at)],
                      ["Clientes", Boolean(link.sheets_clients_synced_at || link.sheets_synced_at)],
                      ["Acessos", Boolean(link.sheets_access_synced_at || link.sheets_synced_at)],
                    ] as const;
                    return (
                      <TableRow key={link.id}>
                        <TableCell className="whitespace-nowrap">{new Date(link.created_at).toLocaleString("pt-BR")}</TableCell>
                        <TableCell>{link.client_name || (link.status === "pending" ? "Ainda não identificado" : "-")}</TableCell>
                        <TableCell>{link.plan_type === "management" ? "Gestão" : link.plan_type === "advertising" ? "Publicidade" : "Pesquisa de mercado"}</TableCell>
                        <TableCell className="whitespace-nowrap">{new Date(link.expires_at).toLocaleString("pt-BR")}</TableCell>
                        <TableCell><Badge variant={statusVariant}>{statusLabels[link.status]}</Badge></TableCell>
                        <TableCell className="min-w-[280px]">
                          <div className="flex flex-wrap gap-1">
                            {steps.map(([label, done]) => (
                              <span key={label} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", done ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
                                {done ? "✓" : "○"} {label}
                              </span>
                            ))}
                          </div>
                          {link.status !== "cancelled" && link.status !== "expired" ? (
                            <div className="mt-2 flex flex-wrap items-center gap-1 border-t pt-2">
                              <span className="mr-1 text-[11px] font-semibold text-muted-foreground">Cliente:</span>
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", link.ml_connected && link.ml_synced ? "bg-emerald-50 text-emerald-700" : link.ml_connected ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500")}>
                                {link.ml_connected && link.ml_synced ? "✓ Mercado Livre" : link.ml_connected ? "◐ Mercado Livre: falta sincronizar" : "○ Mercado Livre"}
                              </span>
                              {link.ml_sync_error ? (
                                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">⚠ Sincronização com erro</span>
                              ) : null}
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", link.collaborator_confirmed_at ? "bg-emerald-50 text-emerald-700" : link.collaborator_invited_at ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500")}>
                                {link.collaborator_confirmed_at ? "✓ Colaborador" : link.collaborator_invited_at ? "◐ Colaborador: convite enviado" : "○ Colaborador"}
                              </span>
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", link.cost_sheet_at ? "bg-emerald-50 text-emerald-700" : link.cost_sheet_later_at ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500")}>
                                {link.cost_sheet_at ? "✓ Planilha de custo" : link.cost_sheet_later_at ? "◐ Planilha: envia depois" : "○ Planilha de custo"}
                              </span>
                              {(link.extra_steps || []).map((step) => (
                                <span key={step.title} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", step.done ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
                                  {step.done ? "✓" : "○"} {step.title}
                                </span>
                              ))}
                              {link.collaborator_invited_at && !link.collaborator_confirmed_at ? (
                                <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[11px]" disabled={onboardingActionId === link.id} onClick={() => void confirmCollaborator(link, true)}>
                                  Confirmar acesso
                                </Button>
                              ) : null}
                              {link.collaborator_confirmed_at ? (
                                <button type="button" className="text-[11px] text-muted-foreground underline" disabled={onboardingActionId === link.id} onClick={() => void confirmCollaborator(link, false)}>desfazer</button>
                              ) : null}
                              {link.cost_sheet_at ? (
                                <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[11px]" disabled={onboardingActionId === link.id} onClick={() => void openCostSheet(link)}>
                                  Ver planilha
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                          {link.last_error ? <p className="mt-1 max-w-md truncate text-xs text-red-600" title={link.last_error}>{link.last_error}</p> : null}
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => void deleteOnboardingLink(link)}
                            disabled={deletingOnboardingLinkId === link.id}
                            aria-label="Excluir link de onboarding"
                          >
                            {deletingOnboardingLinkId === link.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <div className="flex items-center justify-between border-t px-2 pt-3">
                <p className="text-xs text-muted-foreground">Página {onboardingPage} de {onboardingTotalPages}</p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => void loadOnboardingLinks(onboardingPage - 1)} disabled={loadingOnboardingLinks || onboardingPage <= 1}>
                    <ChevronLeft className="mr-1 h-4 w-4" /> Anterior
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => void loadOnboardingLinks(onboardingPage + 1)} disabled={loadingOnboardingLinks || onboardingPage >= onboardingTotalPages}>
                    Próxima <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1 sm:max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Pesquisar cliente por nome ou e-mail"
                  className="pl-9"
                  aria-label="Pesquisar clientes"
                />
              </div>
              <Select value={planFilter} onValueChange={setPlanFilter}>
                <SelectTrigger className="w-full sm:w-56" aria-label="Filtrar clientes por plano">
                  <SelectValue placeholder="Todos os planos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os planos</SelectItem>
                  {planOptions.map((plan) => <SelectItem key={plan} value={plan}>{plan}</SelectItem>)}
                </SelectContent>
              </Select>
              {selectedClientName && (
                <p className="self-center text-sm text-muted-foreground">
                  Cliente selecionado: {selectedClientName}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => setGenerateFormDialogOpen(true)}
                className="gap-2"
                variant="outline"
              >
                <Link2 className="h-4 w-4" />
                Gerar formulário
              </Button>
              <Button
                onClick={() => setCreateClientDialogOpen(true)}
                className="gap-2"
                variant="default"
              >
                <UserPlus className="h-4 w-4" />
                Cadastrar Cliente
              </Button>
              <Button
                onClick={() => {
                  if (!selectedClientOwnerId) {
                    toast({
                      title: "Selecione um cliente",
                      description: "Clique em uma linha da tabela para selecionar o cliente",
                      variant: "destructive",
                    });
                    return;
                  }
                  setUploadDialogOpen(true);
                }}
                className="gap-2"
                variant="outline"
                disabled={clients.length === 0}
              >
                <Upload className="h-4 w-4" />
                Upload de Planilha
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {clients.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-[300px] space-y-4 border-2 border-dashed rounded-lg">
              <Users className="h-16 w-16 text-muted-foreground/50" />
              <div className="text-center space-y-2">
                <p className="text-lg font-medium">Nenhum cliente encontrado</p>
                <p className="text-sm text-muted-foreground">
                  Não há clientes cadastrados no momento
                </p>
              </div>
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="flex h-[220px] flex-col items-center justify-center space-y-3 rounded-lg border-2 border-dashed">
              <Search className="h-10 w-10 text-muted-foreground/50" />
              <p className="font-medium">Nenhum cliente corresponde aos filtros</p>
              <Button variant="outline" size="sm" onClick={() => { setSearchTerm(''); setPlanFilter('all'); setContractFilter('all'); }}>
                Limpar filtros
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <ColHead k="cliente" />
                    <ColHead k="plano" />
                    <ColHead k="gestao" />
                    <ColHead k="anuncios" />
                    <ColHead k="pesquisa" />
                    <ColHead k="contrato" />
                    <ColHead k="vigencia" />
                    <ColHead k="aliquota" />
                    <ColHead k="grupo" />
                    <ColHead k="status" />
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {viewClients.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={11} className="py-10 text-center text-sm text-muted-foreground">
                        Nenhum cliente neste filtro. Clique no título da coluna de novo para trocar ou voltar ao normal.
                      </TableCell>
                    </TableRow>
                  )}
                  {viewClients.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((client) => (
                    <TableRow
                      key={client.owner_id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => {
                        setSelectedClientOwnerId(client.owner_id);
                        setSelectedClientName(getDisplayName(client));
                      }}
                    >
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">
                            {getDisplayName(client)}
                            {selectedClientOwnerId === client.owner_id && (
                              <span className="ml-2 text-xs text-primary font-normal">(Selecionado)</span>
                            )}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {client.auth_email || client.ml_user_data?.email || "N/A"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-normal">
                          {client.plano || "N/A"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          {client.reunioes || 0} reuniões
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          {client.anuncios || 0} An
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          {client.pesquisa_mercado || 0} un.
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="capitalize text-sm">{client.format_contrat || "N/A"}</span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col text-xs">
                          <span>{client.data_inicio ? new Date(client.data_inicio).toLocaleDateString('pt-BR') : "N/A"}</span>
                          {client.format_contrat === 'contrato' && client.data_conclusao && (
                            <span className="text-muted-foreground italic">
                              até {new Date(client.data_conclusao).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm font-mono">{client.tax_rate?.toFixed(2) || "0.00"}%</span>
                      </TableCell>
                      <TableCell>
                        {client.whatsapp_group_jid ? (
                          <span className="text-xs max-w-[180px] inline-block truncate align-middle" title={client.whatsapp_group_name || client.whatsapp_group_jid}>
                            {client.whatsapp_group_name || "Grupo ligado"}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Sem grupo</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge className={client.is_active !== false ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-100" : "bg-red-100 text-red-700 hover:bg-red-100"}>
                          {client.is_active !== false ? "Ativo" : "Inativo"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleExportPricing(client);
                            }}
                            disabled={exporting}
                            title="Exportar Precificação"
                          >
                            {exporting ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEdit(client);
                            }}
                            title="Editar Cliente"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setClientToDelete(client);
                              setDeleteDialogOpen(true);
                            }}
                            title="Excluir Cliente"
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {Math.ceil(viewClients.length / itemsPerPage) > 1 && (
                <div className="flex items-center justify-center gap-2 mt-4 pt-4 border-t border-muted/50">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                  >
                    Anterior
                  </Button>
                  <span className="text-sm font-medium text-muted-foreground flex items-center justify-center px-4">
                    Página {currentPage} de {Math.ceil(viewClients.length / itemsPerPage)}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, Math.ceil(viewClients.length / itemsPerPage)))}
                    disabled={currentPage === Math.ceil(viewClients.length / itemsPerPage)}
                  >
                    Próxima
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar Cliente</DialogTitle>
            <DialogDescription>
              Atualize as informações do cliente
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nome do Cliente</Label>
              <Input
                id="name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Digite o nome do cliente"
                disabled={saving}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                placeholder="cliente@empresa.com"
                disabled={saving}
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
                disabled={saving}
              />
              <p className="text-sm text-muted-foreground">
                Valor entre 0 e 100
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="reunioes">Gestão (Reuniões)</Label>
              <Input
                id="reunioes"
                type="number"
                min="0"
                value={editReuniones}
                onChange={(e) => setEditReuniones(e.target.value)}
                placeholder="0"
                disabled={saving}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="anuncios">Anúncios</Label>
              <Input
                id="anuncios"
                type="number"
                min="0"
                value={editAnuncios}
                onChange={(e) => setEditAnuncios(e.target.value)}
                placeholder="0"
                disabled={saving}
              />
            </div>

            {editPlano !== "Publicidade" && (
              <div className="space-y-2">
                <Label htmlFor="pesquisaMercado">Pesquisa de Mercado</Label>
                <Input
                  id="pesquisaMercado"
                  type="number"
                  min="0"
                  value={editPesquisaMercado}
                  onChange={(e) => setEditPesquisaMercado(e.target.value)}
                  placeholder="0"
                  disabled={saving}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="plano">Plano Escolhido</Label>
              <select
                id="plano"
                value={editPlano}
                onChange={(e) => setEditPlano(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                disabled={saving}
              >
                <option value="Gestão">Gestão</option>
                <option value="Publicidade">Publicidade</option>
                <option value="Pesquisa de mercado">Pesquisa de mercado</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="formatContrat">Formato do Contrato</Label>
              <select
                id="formatContrat"
                value={editFormatContrat}
                onChange={(e) => setEditFormatContrat(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                disabled={saving}
              >
                <option value="mensal">Mensal</option>
                <option value="contrato">Contrato</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="dataInicio">Data de Início</Label>
              <Input
                id="dataInicio"
                type="date"
                value={editDataInicio}
                onChange={(e) => setEditDataInicio(e.target.value)}
                disabled={saving}
              />
            </div>

            {editFormatContrat === 'contrato' && (
              <div className="space-y-2">
                <Label htmlFor="dataConclusao">Data de Conclusão</Label>
                <Input
                  id="dataConclusao"
                  type="date"
                  value={editDataConclusao}
                  onChange={(e) => setEditDataConclusao(e.target.value)}
                  disabled={saving}
                />
              </div>
            )}

            <div className="md:col-span-2 space-y-2 pt-6 border-t mt-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="wa-group">Grupo do WhatsApp</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => loadWaGroups(true)} disabled={waLoading || saving}>
                  {waLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  <span className="ml-1.5 text-xs">Atualizar lista</span>
                </Button>
              </div>
              <Select value={editWaGroup} onValueChange={setEditWaGroup} disabled={saving || (!waConfigured && editWaGroup === "none")}>
                <SelectTrigger id="wa-group">
                  <SelectValue placeholder="Escolha o grupo do cliente" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="none">Sem grupo</SelectItem>
                  {editWaGroup !== "none" && !waGroups.some((g) => g.jid === editWaGroup) && (
                    <SelectItem value={editWaGroup}>{selectedClient?.whatsapp_group_name || editWaGroup} (atual)</SelectItem>
                  )}
                  {waGroups.map((g) => {
                    const others = g.clients.filter((c) => c !== (selectedClient?.client_name || ""));
                    return (
                      <SelectItem key={g.jid} value={g.jid}>
                        {g.name || g.jid}{others.length ? ` · já ligado a ${others.join(", ")}` : ""}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {waError
                  ? waError
                  : !waConfigured
                    ? "O WhatsApp ainda não está configurado no servidor do painel."
                    : "É para este grupo que o relatório semanal do cliente é enviado. A lista mostra só os grupos em que o número da Mercado Mind está."}
              </p>
            </div>

            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t mt-4">
              <div className="flex items-center justify-between space-x-4 border p-4 rounded-xl bg-slate-50/50">
                <div className="space-y-1">
                  <Label htmlFor="is-active" className="text-sm font-bold text-slate-800">Conta Ativa</Label>
                  <p className="text-xs text-muted-foreground leading-relaxed">O cliente poderá realizar login normalmente no sistema.</p>
                </div>
                <Switch
                  id="is-active"
                  checked={editIsActive}
                  onCheckedChange={setEditIsActive}
                  disabled={saving}
                />
              </div>

              <div className="flex items-center justify-between space-x-4 border p-4 rounded-xl bg-slate-50/50">
                <div className="space-y-1">
                  <Label htmlFor="extra-access" className="text-sm font-bold text-slate-800">Forçar Pesquisa</Label>
                  <p className="text-xs text-muted-foreground leading-relaxed">Liberação manual ignorando as regras de dia e horário.</p>
                </div>
                <Switch
                  id="extra-access"
                  checked={editExtraAccess}
                  onCheckedChange={setEditExtraAccess}
                  disabled={saving}
                />
              </div>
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

      {selectedClientOwnerId && (
        <BulkPricingUpload
          open={uploadDialogOpen}
          onOpenChange={setUploadDialogOpen}
          clientOwnerId={selectedClientOwnerId}
          clientName={selectedClientName || ""}
        />
      )}

      <CreateClientDialog
        open={createClientDialogOpen}
        onOpenChange={setCreateClientDialogOpen}
        onSuccess={loadClients}
      />

      <GenerateClientOnboardingDialog
        open={generateFormDialogOpen}
        onOpenChange={setGenerateFormDialogOpen}
        onGenerated={loadOnboardingLinks}
      />

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir o cliente{" "}
              <strong>{clientToDelete ? getDisplayName(clientToDelete) : ""}</strong>?
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 space-y-2">
              <p className="text-sm font-semibold text-destructive">⚠️ Atenção: Esta ação não pode ser desfeita!</p>
              <p className="text-sm text-muted-foreground">
                Todos os dados relacionados a este cliente serão excluídos permanentemente, incluindo:
              </p>
              <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1 ml-2">
                <li>Dados de precificação</li>
                <li>Logs de ação</li>
                <li>Tokens do Mercado Livre</li>
                <li>Conta de usuário</li>
              </ul>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeleteDialogOpen(false);
                setClientToDelete(null);
              }}
              disabled={deleting}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Excluir Cliente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Recalculo */}
      <AlertDialog open={recalcDialogOpen} onOpenChange={(open) => !isRecalculating && setRecalcDialogOpen(open)}>
        <AlertDialogContent className="w-[92%] max-w-[440px] p-0 border-none rounded-3xl overflow-hidden shadow-2xl">
          <div className="p-6 bg-gradient-to-br from-indigo-600 via-blue-600 to-slate-900 text-white">
            <div className="flex flex-col items-center text-center gap-4">
              <div className="p-4 bg-white/20 rounded-2xl backdrop-blur-md">
                <RefreshCw className={cn("h-8 w-8 text-white", isRecalculating && "animate-spin")} />
              </div>
              <div className="space-y-1">
                <AlertDialogTitle className="text-xl font-black">
                  Recalcular Precificações?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-blue-100 font-medium text-sm">
                  A alíquota de imposto de <strong>{selectedClient ? getDisplayName(selectedClient) : ''}</strong> foi alterada. Deseja atualizar todos os anúncios agora?
                </AlertDialogDescription>
              </div>
            </div>
          </div>

          <div className="p-6 bg-white space-y-5">
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex items-start gap-3">
              <Info className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-700 uppercase tracking-tight">O que acontecerá?</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  O sistema irá atualizar a margem de lucro de todos os produtos precificados deste cliente usando a nova taxa de {lastUpdatedTax}%.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                className="h-12 bg-blue-600 hover:bg-blue-700 text-white font-black text-sm rounded-xl shadow-lg shadow-blue-200 transition-all group"
                onClick={handleRecalculateAll}
                disabled={isRecalculating}
              >
                {isRecalculating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    RECALCULANDO...
                  </>
                ) : (
                  "RECALCULAR TUDO AGORA"
                )}
              </Button>
              <Button
                variant="ghost"
                className="h-12 font-bold text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl"
                onClick={() => setRecalcDialogOpen(false)}
                disabled={isRecalculating}
              >
                DEIXAR PARA DEPOIS
              </Button>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
