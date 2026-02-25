import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
    Plus,
    Save,
    ArrowLeft,
    Loader2,
    Copy,
    Trash2,
    GripVertical,
    Edit2
} from "lucide-react";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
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

interface Field {
    id: string;
    label: string;
    field_type: 'text' | 'number' | 'select' | 'textarea' | 'checkbox';
    options: string[];
    display_order: number;
    is_required: boolean;
    placeholder?: string;
}

interface Section {
    id: string;
    title: string;
    display_order: number;
    fields: Field[];
}

interface Template {
    id?: string;
    name: string;
    description?: string;
    structure: Section[];
    plan_data: Record<string, unknown>;
}

export default function TemplateEditor() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { role } = useAuth();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [templateName, setTemplateName] = useState("");
    const [templateDescription, setTemplateDescription] = useState("");
    const [sections, setSections] = useState<Section[]>([]);

    // Dialog states
    const [isSectionDialogOpen, setIsSectionDialogOpen] = useState(false);
    const [isFieldDialogOpen, setIsFieldDialogOpen] = useState(false);
    const [editingSection, setEditingSection] = useState<Section | null>(null);
    const [editingField, setEditingField] = useState<{ sectionId: string; field: Field | null } | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<{ type: 'section' | 'field'; id: string; sectionId?: string } | null>(null);

    // Form states
    const [sectionTitle, setSectionTitle] = useState("");
    const [fieldLabel, setFieldLabel] = useState("");
    const [fieldType, setFieldType] = useState<Field['field_type']>('text');
    const [fieldOptions, setFieldOptions] = useState("");
    const [fieldPlaceholder, setFieldPlaceholder] = useState("");
    const [fieldRequired, setFieldRequired] = useState(false);

    useEffect(() => {
        const loadData = async () => {
            try {
                setLoading(true);
                if (id) {
                    const templates = await apiGet("/api/plans-action/templates");
                    const template = templates.find((t: Template) => t.id === id);
                    if (template) {
                        setTemplateName(template.name);
                        setTemplateDescription(template.description || "");
                        setSections(template.structure || []);
                    }
                }
            } catch (error) {
                console.error("Error loading template:", error);
                toast.error("Erro ao carregar template");
                navigate("/planos/templates");
            } finally {
                setLoading(false);
            }
        };

        loadData();
    }, [id, navigate]);

    const handleSave = async () => {
        if (!templateName.trim()) {
            toast.error("Digite um nome para o template");
            return;
        }

        if (sections.length === 0) {
            toast.error("Adicione pelo menos uma seção");
            return;
        }

        try {
            setSaving(true);
            const payload: Template = {
                name: templateName,
                description: templateDescription,
                structure: sections,
                plan_data: {}
            };

            if (id) {
                await apiPut(`/api/plans-action/templates/${id}`, { ...payload, id });
                toast.success("Template atualizado com sucesso!");
            } else {
                await apiPost("/api/plans-action/templates", payload);
                toast.success("Template criado com sucesso!");
            }

            navigate("/planos/templates");
        } catch (error) {
            toast.error("Erro ao salvar template");
        } finally {
            setSaving(false);
        }
    };

    const openSectionDialog = (section?: Section) => {
        if (section) {
            setEditingSection(section);
            setSectionTitle(section.title);
        } else {
            setEditingSection(null);
            setSectionTitle("");
        }
        setIsSectionDialogOpen(true);
    };

    const saveSectionDialog = () => {
        if (!sectionTitle.trim()) {
            toast.error("Digite um título para a seção");
            return;
        }

        if (editingSection) {
            setSections(prev => prev.map(s =>
                s.id === editingSection.id ? { ...s, title: sectionTitle } : s
            ));
        } else {
            const newSection: Section = {
                id: crypto.randomUUID(),
                title: sectionTitle,
                display_order: sections.length + 1,
                fields: []
            };
            setSections(prev => [...prev, newSection]);
        }

        setIsSectionDialogOpen(false);
        setSectionTitle("");
        setEditingSection(null);
    };

    const openFieldDialog = (sectionId: string, field?: Field) => {
        if (field) {
            setEditingField({ sectionId, field });
            setFieldLabel(field.label);
            setFieldType(field.field_type);
            setFieldOptions(field.options?.join('\n') || "");
            setFieldPlaceholder(field.placeholder || "");
            setFieldRequired(field.is_required);
        } else {
            setEditingField({ sectionId, field: null });
            setFieldLabel("");
            setFieldType('text');
            setFieldOptions("");
            setFieldPlaceholder("");
            setFieldRequired(false);
        }
        setIsFieldDialogOpen(true);
    };

    const saveFieldDialog = () => {
        if (!fieldLabel.trim()) {
            toast.error("Digite um rótulo para o campo");
            return;
        }

        if (!editingField) return;

        const options = (fieldType === 'select' || fieldType === 'checkbox')
            ? fieldOptions.split('\n').filter(o => o.trim())
            : [];

        const newField: Field = {
            id: editingField.field?.id || crypto.randomUUID(),
            label: fieldLabel,
            field_type: fieldType,
            options,
            placeholder: fieldPlaceholder,
            is_required: fieldRequired,
            display_order: editingField.field?.display_order || 1
        };

        setSections(prev => prev.map(section => {
            if (section.id === editingField.sectionId) {
                if (editingField.field) {
                    return {
                        ...section,
                        fields: section.fields.map(f => f.id === editingField.field!.id ? newField : f)
                    };
                } else {
                    return {
                        ...section,
                        fields: [...section.fields, { ...newField, display_order: section.fields.length + 1 }]
                    };
                }
            }
            return section;
        }));

        setIsFieldDialogOpen(false);
        setEditingField(null);
        resetFieldForm();
    };

    const resetFieldForm = () => {
        setFieldLabel("");
        setFieldType('text');
        setFieldOptions("");
        setFieldPlaceholder("");
        setFieldRequired(false);
    };

    const handleDelete = () => {
        if (!deleteTarget) return;

        if (deleteTarget.type === 'section') {
            setSections(prev => prev.filter(s => s.id !== deleteTarget.id));
            toast.success("Seção excluída");
        } else if (deleteTarget.type === 'field' && deleteTarget.sectionId) {
            setSections(prev => prev.map(section => {
                if (section.id === deleteTarget.sectionId) {
                    return {
                        ...section,
                        fields: section.fields.filter(f => f.id !== deleteTarget.id)
                    };
                }
                return section;
            }));
            toast.success("Campo excluído");
        }

        setDeleteTarget(null);
    };

    if (role !== 'admin' && role !== 'funcionario') {
        return (
            <div className="flex h-screen items-center justify-center">
                <p className="text-slate-500">Acesso negado</p>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-slate-50">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <>
            <div className="flex min-h-screen w-full bg-gradient-to-br from-slate-50 to-slate-100">
                <div className="flex-1 p-4 md:p-8 overflow-y-auto">
                    <div className="max-w-5xl mx-auto space-y-6">
                        <div className="flex items-center justify-between">
                            <Button variant="ghost" onClick={() => navigate("/planos/templates")} className="gap-2">
                                <ArrowLeft className="h-4 w-4" />
                                Voltar para Templates
                            </Button>
                            <Badge variant="outline" className="text-sm">
                                {id ? "Editando Template" : "Novo Template"}
                            </Badge>
                        </div>

                        {/* Template Info */}
                        <Card className="border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Copy className="h-5 w-5 text-primary" />
                                    Informações do Template
                                </CardTitle>
                                <CardDescription>
                                    Defina o nome e descrição deste template
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="template-name">Nome do Template *</Label>
                                    <Input
                                        id="template-name"
                                        value={templateName}
                                        onChange={(e) => setTemplateName(e.target.value)}
                                        placeholder="Ex: Estratégia Liquidação Verão"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="template-desc">Descrição (Opcional)</Label>
                                    <Textarea
                                        id="template-desc"
                                        value={templateDescription}
                                        onChange={(e) => setTemplateDescription(e.target.value)}
                                        placeholder="Para que serve este template?"
                                        rows={2}
                                    />
                                </div>
                            </CardContent>
                        </Card>

                        {/* Structure Builder */}
                        <Card className="border-slate-200 shadow-sm">
                            <CardHeader>
                                <div className="flex items-center justify-between">
                                    <div>
                                        <CardTitle>Estrutura do Formulário</CardTitle>
                                        <CardDescription>
                                            Crie seções e campos personalizados para este template
                                        </CardDescription>
                                    </div>
                                    <Button onClick={() => openSectionDialog()}>
                                        <Plus className="mr-2 h-4 w-4" />
                                        Nova Seção
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {sections.length === 0 ? (
                                    <div className="text-center py-12 text-slate-500">
                                        <p>Nenhuma seção criada ainda.</p>
                                        <p className="text-sm">Clique em "Nova Seção" para começar.</p>
                                    </div>
                                ) : (
                                    sections.map((section, sectionIndex) => (
                                        <Card key={section.id} className="border-slate-300">
                                            <CardHeader className="pb-3">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        <GripVertical className="h-4 w-4 text-slate-400" />
                                                        <CardTitle className="text-lg">{section.title}</CardTitle>
                                                        <Badge variant="secondary" className="text-xs">
                                                            {section.fields.length} campos
                                                        </Badge>
                                                    </div>
                                                    <div className="flex gap-2">
                                                        <Button variant="ghost" size="sm" onClick={() => openSectionDialog(section)}>
                                                            <Edit2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-red-600 hover:text-red-700"
                                                            onClick={() => setDeleteTarget({ type: 'section', id: section.id })}
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            </CardHeader>
                                            <Separator />
                                            <CardContent className="pt-4">
                                                <div className="space-y-2">
                                                    {section.fields.map((field) => (
                                                        <div key={field.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200">
                                                            <div className="flex-1">
                                                                <div className="flex items-center gap-2">
                                                                    <span className="font-medium text-sm">{field.label}</span>
                                                                    <Badge variant="outline" className="text-xs">
                                                                        {field.field_type}
                                                                    </Badge>
                                                                    {field.is_required && (
                                                                        <Badge variant="destructive" className="text-xs">
                                                                            obrigatório
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                {field.placeholder && (
                                                                    <p className="text-xs text-slate-500 mt-1">
                                                                        Placeholder: {field.placeholder}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <div className="flex gap-1">
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    onClick={() => openFieldDialog(section.id, field)}
                                                                >
                                                                    <Edit2 className="h-3 w-3" />
                                                                </Button>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="text-red-600 hover:text-red-700"
                                                                    onClick={() => setDeleteTarget({ type: 'field', id: field.id, sectionId: section.id })}
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="w-full mt-2"
                                                        onClick={() => openFieldDialog(section.id)}
                                                    >
                                                        <Plus className="mr-2 h-3.5 w-3.5" />
                                                        Adicionar Campo
                                                    </Button>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    ))
                                )}
                            </CardContent>
                        </Card>

                        {/* Save Button */}
                        <div className="flex justify-end gap-3">
                            <Button variant="outline" onClick={() => navigate("/planos/templates")}>
                                Cancelar
                            </Button>
                            <Button onClick={handleSave} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
                                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                Salvar Template
                            </Button>
                        </div>
                    </div>

                    {/* Section Dialog */}
                    <Dialog open={isSectionDialogOpen} onOpenChange={setIsSectionDialogOpen}>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>{editingSection ? "Editar Seção" : "Nova Seção"}</DialogTitle>
                                <DialogDescription>
                                    Defina o título da seção do formulário
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-4">
                                <div className="space-y-2">
                                    <Label>Título da Seção *</Label>
                                    <Input
                                        value={sectionTitle}
                                        onChange={(e) => setSectionTitle(e.target.value)}
                                        placeholder="Ex: Objetivos Estratégicos"
                                    />
                                </div>
                            </div>
                            <DialogFooter>
                                <Button variant="outline" onClick={() => setIsSectionDialogOpen(false)}>Cancelar</Button>
                                <Button onClick={saveSectionDialog}>Salvar</Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    {/* Field Dialog */}
                    <Dialog open={isFieldDialogOpen} onOpenChange={setIsFieldDialogOpen}>
                        <DialogContent className="max-w-2xl">
                            <DialogHeader>
                                <DialogTitle>{editingField?.field ? "Editar Campo" : "Novo Campo"}</DialogTitle>
                                <DialogDescription>
                                    Configure as propriedades do campo
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label>Rótulo do Campo *</Label>
                                        <Input
                                            value={fieldLabel}
                                            onChange={(e) => setFieldLabel(e.target.value)}
                                            placeholder="Ex: Meta de Faturamento"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Tipo de Campo *</Label>
                                        <Select value={fieldType} onValueChange={(v) => setFieldType(v as Field['field_type'])}>
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="text">Texto</SelectItem>
                                                <SelectItem value="number">Número</SelectItem>
                                                <SelectItem value="textarea">Área de Texto</SelectItem>
                                                <SelectItem value="select">Seleção</SelectItem>
                                                <SelectItem value="checkbox">Checkbox</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label>Placeholder (Opcional)</Label>
                                    <Input
                                        value={fieldPlaceholder}
                                        onChange={(e) => setFieldPlaceholder(e.target.value)}
                                        placeholder="Texto de ajuda no campo"
                                    />
                                </div>

                                {(fieldType === 'select' || fieldType === 'checkbox') && (
                                    <div className="space-y-2">
                                        <Label>Opções (uma por linha) *</Label>
                                        <Textarea
                                            value={fieldOptions}
                                            onChange={(e) => setFieldOptions(e.target.value)}
                                            placeholder="Opção 1&#10;Opção 2&#10;Opção 3"
                                            rows={5}
                                        />
                                    </div>
                                )}

                                <div className="flex items-center space-x-2">
                                    <input
                                        type="checkbox"
                                        id="field-required"
                                        checked={fieldRequired}
                                        onChange={(e) => setFieldRequired(e.target.checked)}
                                        className="rounded"
                                    />
                                    <Label htmlFor="field-required" className="cursor-pointer">
                                        Campo obrigatório
                                    </Label>
                                </div>
                            </div>
                            <DialogFooter>
                                <Button variant="outline" onClick={() => setIsFieldDialogOpen(false)}>Cancelar</Button>
                                <Button onClick={saveFieldDialog}>Salvar Campo</Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    {/* Delete Confirmation */}
                    <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
                                <AlertDialogDescription>
                                    {deleteTarget?.type === 'section'
                                        ? "Esta ação excluirá a seção e todos os seus campos. Deseja continuar?"
                                        : "Esta ação excluirá este campo. Deseja continuar?"}
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">
                                    Excluir
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </div >
            </div >
        </>
    );
}
