import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FileText, Plus, Loader2, Edit, Trash2, Copy, ArrowLeft } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { apiGet, apiDelete } from "@/lib/api";
import { toast } from "sonner";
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

interface Template {
    id: string;
    name: string;
    description?: string;
    plan_data: Record<string, unknown>;
    created_at: string;
}

export default function Templates() {
    const { role } = useAuth();
    const navigate = useNavigate();
    const [templates, setTemplates] = useState<Template[]>([]);
    const [loading, setLoading] = useState(true);
    const [deleteId, setDeleteId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    const fetchTemplates = async () => {
        try {
            setLoading(true);
            const data = await apiGet("/api/plans-action/templates");
            setTemplates(data || []);
        } catch (error) {
            console.error("Error fetching templates:", error);
            toast.error("Erro ao carregar modelos");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchTemplates();
    }, []);

    const handleDelete = async () => {
        if (!deleteId) return;

        try {
            setDeleting(true);
            await apiDelete(`/api/plans-action/templates/${deleteId}`);
            toast.success("Modelo excluído com sucesso!");
            setDeleteId(null);
            fetchTemplates();
        } catch (error) {
            toast.error("Erro ao excluir modelo");
        } finally {
            setDeleting(false);
        }
    };

    if (role !== 'admin' && role !== 'funcionario') {
        return (
            <div className="flex h-screen items-center justify-center">
                <p className="text-slate-500">Acesso negado</p>
            </div>
        );
    }

    return (
        <SidebarProvider>
            <div className="flex min-h-screen w-full bg-[#f8fafc]">
                <AppSidebar />
                <main className="flex-1 p-4 md:p-8 overflow-y-auto">
                    <div className="max-w-6xl mx-auto space-y-8">
                        <div className="flex items-center justify-between">
                            <Button variant="ghost" onClick={() => navigate("/planos")} className="gap-2">
                                <ArrowLeft className="h-4 w-4" />
                                Voltar para Planos
                            </Button>
                        </div>

                        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-1">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-primary/10 rounded-lg">
                                        <Copy className="h-6 w-6 text-primary" />
                                    </div>
                                    <h1 className="text-3xl font-bold tracking-tight text-slate-900">Modelos de Formulário</h1>
                                </div>
                                <p className="text-slate-500 text-lg">
                                    Crie e gerencie templates reutilizáveis para seus planos de ação.
                                </p>
                            </div>

                            <Button className="h-11 px-6 shadow-sm hover:shadow-md transition-all" onClick={() => navigate("/planos/templates/novo")}>
                                <Plus className="mr-2 h-5 w-5" />
                                Novo Formulário
                            </Button>
                        </header>

                        {loading ? (
                            <div className="flex h-64 items-center justify-center">
                                <Loader2 className="h-8 w-8 animate-spin text-primary opacity-50" />
                            </div>
                        ) : templates.length === 0 ? (
                            <Card className="border-dashed border-2 bg-transparent">
                                <CardContent className="flex flex-col items-center justify-center h-80 text-center space-y-4">
                                    <div className="p-4 bg-slate-100 rounded-full">
                                        <FileText className="h-10 w-10 text-slate-400" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold text-slate-900">Nenhum modelo encontrado</h3>
                                        <p className="text-slate-500 max-w-xs mx-auto">
                                            Crie seu primeiro modelo para agilizar a criação de planos de ação.
                                        </p>
                                    </div>
                                    <Button onClick={() => navigate("/planos/templates/novo")}>
                                        <Plus className="mr-2 h-4 w-4" />
                                        Criar Primeiro Modelo
                                    </Button>
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                                {templates.map((template) => (
                                    <Card key={template.id} className="group hover:shadow-lg transition-all duration-200 border-slate-200">
                                        <CardHeader className="pb-3">
                                            <div className="flex items-start justify-between">
                                                <div className="flex-1">
                                                    <CardTitle className="text-lg font-semibold text-slate-900 line-clamp-1">
                                                        {template.name}
                                                    </CardTitle>
                                                    <CardDescription className="mt-1.5 line-clamp-2">
                                                        {template.description || "Sem descrição"}
                                                    </CardDescription>
                                                </div>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="space-y-3">
                                            <div className="flex items-center gap-2 text-xs text-slate-500">
                                                <FileText className="h-3.5 w-3.5" />
                                                <span>{Object.keys(template.plan_data || {}).length} campos preenchidos</span>
                                            </div>

                                            <div className="flex gap-2 pt-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="flex-1"
                                                    onClick={() => navigate(`/planos/templates/${template.id}`)}
                                                >
                                                    <Edit className="mr-1.5 h-3.5 w-3.5" />
                                                    Editar
                                                </Button>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                                    onClick={() => setDeleteId(template.id)}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>
                </main>
            </div>

            <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Excluir modelo?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Esta ação não pode ser desfeita. O modelo será permanentemente excluído.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} disabled={deleting} className="bg-red-600 hover:bg-red-700">
                            {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Excluir
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </SidebarProvider>
    );
}
