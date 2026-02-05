import { useState, useEffect } from "react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    Plus,
    Trash2,
    Settings,
    ArrowLeft,
    GripVertical,
    Save,
    Loader2,
    ChevronDown,
    ChevronUp
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { apiGet, apiPost, apiDelete } from "@/lib/api";
import { toast } from "sonner";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";

interface Field {
    id?: string;
    section_id: string;
    label: string;
    field_type: 'text' | 'number' | 'select' | 'textarea' | 'checkbox';
    options: string[];
    visibility: 'publicidade' | 'gestao' | 'both';
    placeholder?: string;
    is_required: boolean;
    display_order: number;
}

interface Section {
    id: string;
    title: string;
    display_order: number;
    is_active: boolean;
    fields: Field[];
}

export default function PlanStructure() {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [sections, setSections] = useState<Section[]>([]);
    const [saving, setSaving] = useState(false);

    const fetchStructure = async () => {
        try {
            setLoading(true);
            const data = await apiGet("/api/plans-action/structure");
            setSections(data);
        } catch (error) {
            console.error("Error fetching structure:", error);
            toast.error("Erro ao carregar estrutura");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStructure();
    }, []);

    const handleAddSection = async () => {
        const newOrder = sections.length > 0 ? Math.max(...sections.map(s => s.display_order)) + 1 : 1;
        try {
            await apiPost("/api/plans-action/sections", {
                title: "Nova Seção",
                display_order: newOrder,
                is_active: true
            });
            fetchStructure();
            toast.success("Seção criada!");
        } catch (error) {
            toast.error("Erro ao criar seção");
        }
    };

    const handleAddField = async (sectionId: string) => {
        const section = sections.find(s => s.id === sectionId);
        const newOrder = section && section.fields.length > 0
            ? Math.max(...section.fields.map(f => f.display_order)) + 1
            : 1;

        try {
            await apiPost("/api/plans-action/fields", {
                section_id: sectionId,
                label: "Nova Pergunta",
                field_type: "text",
                display_order: newOrder,
                visibility: "both",
                is_required: false
            });
            fetchStructure();
            toast.success("Pergunta adicionada!");
        } catch (error) {
            toast.error("Erro ao adicionar pergunta");
        }
    };

    const handleSaveSection = async (section: Section) => {
        try {
            setSaving(true);
            await apiPost("/api/plans-action/sections", {
                id: section.id,
                title: section.title,
                display_order: section.display_order,
                is_active: section.is_active
            });
            toast.success("Seção salva!");
        } catch (error) {
            toast.error("Erro ao salvar seção");
        } finally {
            setSaving(false);
        }
    };

    const handleSaveField = async (field: Field) => {
        try {
            setSaving(true);
            await apiPost("/api/plans-action/fields", field);
            toast.success("Pergunta salva!");
        } catch (error) {
            toast.error("Erro ao salvar pergunta");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteSection = async (id: string) => {
        if (!confirm("Tem certeza? Todos os campos desta seção serão excluídos.")) return;
        try {
            await apiDelete(`/api/plans-action/sections/${id}`);
            fetchStructure();
            toast.success("Seção excluída");
        } catch (error) {
            toast.error("Erro ao excluir seção");
        }
    };

    const handleDeleteField = async (id: string) => {
        try {
            await apiDelete(`/api/plans-action/fields/${id}`);
            fetchStructure();
            toast.success("Pergunta excluída");
        } catch (error) {
            toast.error("Erro ao excluir pergunta");
        }
    };

    const updateSectionLocal = (id: string, updates: Partial<Section>) => {
        setSections(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
    };

    const updateFieldLocal = (sectionId: string, fieldId: string, updates: Partial<Field>) => {
        setSections(prev => prev.map(s => s.id === sectionId ? {
            ...s,
            fields: s.fields.map(f => f.id === fieldId ? { ...f, ...updates } : f)
        } : s));
    };

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-slate-50">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <SidebarProvider>
            <div className="flex min-h-screen w-full bg-[#f8fafc]">
                <AppSidebar />
                <main className="flex-1 p-4 md:p-8">
                    <div className="max-w-5xl mx-auto space-y-8">
                        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-1">
                                <Button variant="ghost" onClick={() => navigate("/planos")} className="pl-0 text-slate-500 hover:text-slate-900 mb-2">
                                    <ArrowLeft className="mr-2 h-4 w-4" />
                                    Voltar para Planos
                                </Button>
                                <h1 className="text-3xl font-bold tracking-tight text-slate-900">Configurar Formulário</h1>
                                <p className="text-slate-500">Crie seções e perguntas para o Plano de Ação.</p>
                            </div>
                            <Button onClick={handleAddSection} className="h-11 shadow-sm">
                                <Plus className="mr-2 h-5 w-5" />
                                Nova Seção
                            </Button>
                        </header>

                        <div className="space-y-6">
                            {sections.map((section) => (
                                <Card key={section.id} className="border-slate-200 shadow-sm overflow-hidden group">
                                    <CardHeader className="bg-slate-50/50 border-b border-slate-100 p-4">
                                        <div className="flex items-center justify-between gap-4">
                                            <div className="flex items-center gap-3 flex-1">
                                                <GripVertical className="h-5 w-5 text-slate-300 cursor-move" />
                                                <Input
                                                    value={section.title}
                                                    onChange={(e) => updateSectionLocal(section.id, { title: e.target.value })}
                                                    className="bg-white border-transparent hover:border-slate-200 focus:border-primary font-bold text-lg h-10 transition-all"
                                                    placeholder="Nome da Seção"
                                                />
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <div className="flex items-center gap-2 mr-4">
                                                    <Label className="text-xs uppercase font-bold text-slate-400">Ativa</Label>
                                                    <Switch
                                                        checked={section.is_active}
                                                        onCheckedChange={(val) => {
                                                            updateSectionLocal(section.id, { is_active: val });
                                                            handleSaveSection({ ...section, is_active: val });
                                                        }}
                                                    />
                                                </div>
                                                <Button variant="outline" size="sm" onClick={() => handleSaveSection(section)} disabled={saving}>
                                                    <Save className="h-4 w-4 mr-2" /> Salvar
                                                </Button>
                                                <Button variant="outline" size="icon" className="text-destructive hover:bg-destructive/10 border-destructive/20" onClick={() => handleDeleteSection(section.id)}>
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="p-0">
                                        <div className="divide-y divide-slate-100">
                                            {section.fields.map((field) => (
                                                <div key={field.id} className="p-4 bg-white hover:bg-slate-50/50 transition-colors">
                                                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                                                        <div className="md:col-span-5 space-y-2">
                                                            <Label className="text-xs font-bold text-slate-400 uppercase">Pergunta</Label>
                                                            <Input
                                                                value={field.label}
                                                                onChange={(e) => updateFieldLocal(section.id, field.id!, { label: e.target.value })}
                                                                placeholder="Descreva a pergunta"
                                                                className="bg-white"
                                                            />
                                                        </div>
                                                        <div className="md:col-span-3 space-y-2">
                                                            <Label className="text-xs font-bold text-slate-400 uppercase">Tipo</Label>
                                                            <Select
                                                                value={field.field_type}
                                                                onValueChange={(val: any) => updateFieldLocal(section.id, field.id!, { field_type: val })}
                                                            >
                                                                <SelectTrigger>
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    <SelectItem value="text">Texto Curto</SelectItem>
                                                                    <SelectItem value="textarea">Texto Longo</SelectItem>
                                                                    <SelectItem value="number">Número</SelectItem>
                                                                    <SelectItem value="select">Seleção (Dropdown)</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </div>
                                                        <div className="md:col-span-2 space-y-2">
                                                            <Label className="text-xs font-bold text-slate-400 uppercase">Acesso</Label>
                                                            <Select
                                                                value={field.visibility}
                                                                onValueChange={(val: any) => updateFieldLocal(section.id, field.id!, { visibility: val })}
                                                            >
                                                                <SelectTrigger>
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    <SelectItem value="both">Ambos</SelectItem>
                                                                    <SelectItem value="publicidade">Publicidade</SelectItem>
                                                                    <SelectItem value="gestao">Gestão</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </div>
                                                        <div className="md:col-span-2 flex items-center justify-end h-full pt-6 gap-2">
                                                            <Button size="icon" variant="ghost" onClick={() => handleSaveField(field)} disabled={saving}>
                                                                <Save className="h-4 w-4 text-primary" />
                                                            </Button>
                                                            <Button size="icon" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => handleDeleteField(field.id!)}>
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </div>
                                                    </div>

                                                    {field.field_type === 'select' && (
                                                        <div className="mt-3 bg-slate-100 p-3 rounded-lg border border-slate-200">
                                                            <Label className="text-xs font-bold text-slate-500 uppercase block mb-2">Opções (separadas por vírgula)</Label>
                                                            <Textarea
                                                                value={field.options?.join(", ")}
                                                                onChange={(e) => updateFieldLocal(section.id, field.id!, { options: e.target.value.split(",").map(o => o.trim()).filter(o => o) })}
                                                                placeholder="Opção 1, Opção 2, Opção 3"
                                                                className="bg-white min-h-[60px]"
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </CardContent>
                                    <CardFooter className="bg-slate-50/30 p-4 border-t border-slate-100">
                                        <Button variant="ghost" size="sm" className="text-primary hover:bg-primary/5 font-bold" onClick={() => handleAddField(section.id)}>
                                            <Plus className="h-4 w-4 mr-2" /> Adicionar Pergunta nesta Seção
                                        </Button>
                                    </CardFooter>
                                </Card>
                            ))}
                        </div>

                        {sections.length === 0 && (
                            <div className="text-center py-20 bg-white rounded-xl border-2 border-dashed border-slate-200">
                                <Settings className="h-12 w-12 text-slate-300 mx-auto mb-4" />
                                <h3 className="text-lg font-bold text-slate-800">Nenhuma seção configurada</h3>
                                <p className="text-slate-500 mb-6">Comece criando uma seção para agrupar suas perguntas.</p>
                                <Button onClick={handleAddSection}>Criar Minha Primeira Seção</Button>
                            </div>
                        )}
                    </div>
                </main>
            </div>
        </SidebarProvider>
    );
}
