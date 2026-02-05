import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Activity, Plus, FileText, Calendar, User, Search, Loader2, Settings, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { apiGet, apiPost, apiDelete } from "@/lib/api";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PlanReportDialog } from "@/components/PlanReportDialog";

interface Plan {
    id: string;
    owner_id: string;
    month_year: string;
    status: 'rascunho' | 'aguardando_aprovacao' | 'aprovado' | 'em_execucao' | 'finalizado';
    created_at: string;
    client_name?: string;
}

interface Template {
    id: string;
    name: string;
    description?: string;
    plan_data: any;
}

export default function PlanosAcao() {
    const { user, role } = useAuth();
    const navigate = useNavigate();
    const [plans, setPlans] = useState<Plan[]>([]);
    const [loading, setLoading] = useState(true);
    const [clients, setClients] = useState<{ id: string; owner_id: string; client_name?: string }[]>([]);
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
    const [selectedClient, setSelectedClient] = useState("");
    const [selectedMonth, setSelectedMonth] = useState("");
    const [creating, setCreating] = useState(false);
    const [isReportOpen, setIsReportOpen] = useState(false);
    const [reportPlanId, setReportPlanId] = useState<string | null>(null);
    const [templates, setTemplates] = useState<Template[]>([]);
    const [selectedTemplate, setSelectedTemplate] = useState<string>("");

    const fetchPlans = async () => {
        try {
            setLoading(true);
            const data = await apiGet("/api/plans-action");
            setPlans(data);
        } catch (error) {
            console.error("Error fetching plans:", error);
            toast.error("Erro ao carregar planos de ação");
        } finally {
            setLoading(false);
        }
    };

    const fetchClients = async () => {
        if (role === 'admin' || role === 'funcionario') {
            try {
                const response = await apiGet("/api/ml/accounts");
                if (response && response.accounts) {
                    setClients(response.accounts.filter((c: { client_name?: string }) => c.client_name));
                }
            } catch (error) {
                console.error("Error fetching clients:", error);
            }
        }
    };

    const fetchTemplates = async () => {
        try {
            const data = await apiGet("/api/plans-action/templates");
            setTemplates(data || []);
        } catch (error) {
            console.error("Error fetching templates:", error);
        }
    };

    useEffect(() => {
        fetchPlans();
        fetchClients();
        fetchTemplates();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [role]);

    const handleCreatePlan = async () => {
        if (!selectedClient || !selectedMonth) {
            toast.error("Selecione um cliente e um mês");
            return;
        }

        if (!selectedTemplate) {
            toast.error("Selecione um modelo de formulário");
            return;
        }

        try {
            setCreating(true);
            const template = templates.find(t => t.id === selectedTemplate);

            await apiPost("/api/plans-action", {
                owner_id: selectedClient,
                month_year: selectedMonth,
                status: 'rascunho',
                template_id: selectedTemplate,
                plan_data: template ? template.plan_data : {}
            });
            toast.success("Plano criado com sucesso!");
            setIsCreateDialogOpen(false);
            setSelectedTemplate("");
            fetchPlans();
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro ao criar plano";
            toast.error(msg);
        } finally {
            setCreating(false);
        }
    };

    const handleDeletePlan = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!confirm("Tem certeza que deseja excluir este plano?")) return;

        try {
            await apiDelete(`/api/plans-action/${id}`);
            toast.success("Plano excluído com sucesso");
            fetchPlans();
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro ao excluir plano";
            toast.error(msg);
        }
    };

    const handleOpenReport = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setReportPlanId(id);
        setIsReportOpen(true);
    };

    const getStatusBadge = (status: Plan['status']) => {
        const config = {
            rascunho: { label: "Rascunho", variant: "secondary" as const },
            aguardando_aprovacao: { label: "Aguardando Aprovação", variant: "default" as const },
            aprovado: { label: "Aprovado", variant: "default" as const },
            em_execucao: { label: "Em Execução", variant: "default" as const },
            finalizado: { label: "Finalizado", variant: "outline" as const },
        };

        const s = config[status] || { label: status, variant: "default" };

        // Antigravity check: standard shadcn might not have 'success' or 'warning' in Badge
        // but our project seems to have custom styling. I'll use classNames to be safe or standard variants.
        return (
            <Badge variant={s.variant}>
                {s.label}
            </Badge>
        );
    };

    const months = Array.from({ length: 12 }, (_, i) => {
        const d = new Date();
        d.setMonth(d.getMonth() + i);
        return {
            value: format(d, "MM/yyyy"),
            label: format(d, "MMMM yyyy", { locale: ptBR })
        };
    });

    return (
        <SidebarProvider>
            <div className="flex min-h-screen w-full bg-[#f8fafc]">
                <AppSidebar />
                <main className="flex-1 p-4 md:p-8 overflow-y-auto">
                    <div className="max-w-6xl mx-auto space-y-8">
                        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-1">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-primary/10 rounded-lg">
                                        <Activity className="h-6 w-6 text-primary" />
                                    </div>
                                    <h1 className="text-3xl font-bold tracking-tight text-slate-900">Plano de Ação</h1>
                                </div>
                                <p className="text-slate-500 text-lg">
                                    Gestão estratégica e planejamento mensal de performance.
                                </p>
                            </div>

                            {(role === 'admin' || role === 'funcionario') && (
                                <div className="flex gap-3">
                                    <Button variant="outline" className="h-11 px-6 shadow-sm hover:shadow-md transition-all" onClick={() => navigate("/planos/templates")}>
                                        <Settings className="mr-2 h-5 w-5" />
                                        Modelos de Formulário
                                    </Button>

                                    <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                                        <DialogTrigger asChild>
                                            <Button className="h-11 px-6 shadow-sm hover:shadow-md transition-all" disabled={templates.length === 0}>
                                                <Plus className="mr-2 h-5 w-5" />
                                                Novo Planejamento
                                            </Button>
                                        </DialogTrigger>
                                        <DialogContent className="sm:max-w-[425px]">
                                            <DialogHeader>
                                                <DialogTitle>Criar Novo Plano de Ação</DialogTitle>
                                                <DialogDescription>
                                                    {templates.length === 0 ? (
                                                        <span className="text-amber-600">
                                                            Você precisa criar pelo menos um modelo de formulário antes de criar planos.
                                                            <Button variant="link" className="p-0 h-auto ml-1" onClick={() => navigate("/planos/templates")}>
                                                                Criar modelo agora
                                                            </Button>
                                                        </span>
                                                    ) : (
                                                        "Selecione o cliente, mês e modelo do novo planejamento."
                                                    )}
                                                </DialogDescription>
                                            </DialogHeader>
                                            <div className="grid gap-4 py-4">
                                                <div className="space-y-2">
                                                    <Label htmlFor="client">Cliente</Label>
                                                    <Select value={selectedClient} onValueChange={setSelectedClient}>
                                                        <SelectTrigger id="client">
                                                            <SelectValue placeholder="Selecione o cliente" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {clients.map(client => (
                                                                <SelectItem key={client.id} value={client.owner_id}>
                                                                    {client.client_name || client.ml_user_data?.nickname || client.owner_id}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor="month">Mês de Competência</Label>
                                                    <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                                                        <SelectTrigger id="month">
                                                            <SelectValue placeholder="Selecione o mês" />
                                                        </SelectTrigger>
                                                        <SelectContent className="max-h-[200px]">
                                                            {months.map(m => (
                                                                <SelectItem key={m.value} value={m.value}>
                                                                    {m.label}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor="template">Modelo (Template) *</Label>
                                                    <Select value={selectedTemplate} onValueChange={setSelectedTemplate}>
                                                        <SelectTrigger id="template">
                                                            <SelectValue placeholder="Escolha um modelo" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {templates.map(t => (
                                                                <SelectItem key={t.id} value={t.id}>
                                                                    {t.name}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    {templates.length === 0 && (
                                                        <p className="text-xs text-amber-600">
                                                            Nenhum modelo disponível. Crie um modelo primeiro.
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="flex justify-end gap-3 mt-4">
                                                <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>Cancelar</Button>
                                                <Button onClick={handleCreatePlan} disabled={creating}>
                                                    {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                                    Criar Plano
                                                </Button>
                                            </div>
                                        </DialogContent>
                                    </Dialog>
                                </div>
                            )}
                        </header>

                        {loading ? (
                            <div className="flex h-64 items-center justify-center">
                                <Loader2 className="h-8 w-8 animate-spin text-primary opacity-50" />
                            </div>
                        ) : plans.length === 0 ? (
                            <Card className="border-dashed border-2 bg-transparent">
                                <CardContent className="flex flex-col items-center justify-center h-80 text-center space-y-4">
                                    <div className="p-4 bg-slate-100 rounded-full">
                                        <FileText className="h-10 w-10 text-slate-400" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold text-slate-900">Nenhum plano encontrado</h3>
                                        <p className="text-slate-500 max-w-xs mx-auto">
                                            Ainda não existem planejamentos registrados.
                                        </p>
                                    </div>
                                    {(role === 'admin' || role === 'funcionario') && (
                                        <Button onClick={() => setIsCreateDialogOpen(true)} variant="outline">
                                            Criar Primeiro Plano
                                        </Button>
                                    )}
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                {plans.map((plan) => (
                                    <Card key={plan.id} className="group hover:shadow-lg transition-all duration-300 border-slate-200 overflow-hidden">
                                        <div className="h-1.5 w-full bg-primary/20 group-hover:bg-primary transition-colors" />
                                        <CardHeader className="pb-3">
                                            <div className="flex justify-between items-start mb-2">
                                                {getStatusBadge(plan.status)}
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider tabular-nums">
                                                    {format(new Date(plan.created_at), "dd/MM/yy")}
                                                </span>
                                            </div>
                                            <CardTitle className="text-xl flex items-center gap-2">
                                                <Calendar className="h-5 w-5 text-primary" />
                                                {plan.month_year}
                                            </CardTitle>
                                            <CardDescription className="flex items-center gap-1.5 font-medium text-slate-600">
                                                <User className="h-3.5 w-3.5" />
                                                {plan.client_name || `ID: ${plan.owner_id}`}
                                            </CardDescription>
                                        </CardHeader>
                                        <CardContent className="pt-0">
                                            <div className="flex gap-2 mt-4">
                                                <Button
                                                    className="flex-1 font-semibold"
                                                    variant="default"
                                                    onClick={() => navigate(`/planos/${plan.id}`)}
                                                >
                                                    Abrir Plano
                                                </Button>
                                                <Button
                                                    size="icon"
                                                    variant="outline"
                                                    className="shrink-0"
                                                    onClick={(e) => handleOpenReport(plan.id, e)}
                                                >
                                                    <FileText className="h-4 w-4" />
                                                </Button>
                                                {(role === 'admin' || role === 'funcionario') && (
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="shrink-0 text-slate-400 hover:text-destructive hover:bg-destructive/10"
                                                        onClick={(e) => handleDeletePlan(plan.id, e)}
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                )}
                                            </div>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>
                </main>
            </div>
            <PlanReportDialog
                open={isReportOpen}
                onOpenChange={setIsReportOpen}
                planId={reportPlanId}
            />
        </SidebarProvider>
    );
}
