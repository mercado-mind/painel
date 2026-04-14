import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
    ChevronLeft,
    ChevronRight,
    Save,
    CheckCircle2,
    Layout,
    Target,
    TrendingUp,
    Package,
    Megaphone,
    Loader2,
    ArrowLeft
} from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

interface Field {
    id: string;
    label: string;
    field_type: 'text' | 'number' | 'select' | 'textarea' | 'checkbox';
    options: string[];
    visibility: 'publicidade' | 'gestao' | 'both';
    placeholder?: string;
    is_required: boolean;
}

interface Section {
    id: string;
    title: string;
    fields: Field[];
}

interface Plan {
    id: string;
    owner_id: string;
    month_year: string;
    status: string;
    plan_data: Record<string, any>;
}

export default function PlanEditor() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { role } = useAuth();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [structure, setStructure] = useState<Section[]>([]);
    const [plan, setPlan] = useState<Plan | null>(null);
    const [currentStep, setCurrentStep] = useState(0);
    const [formData, setFormData] = useState<Record<string, any>>({});

    useEffect(() => {
        if (role && !['admin', 'funcionario', 'cliente', 'cliente_saas'].includes(role)) {
            navigate("/overview");
        }
    }, [role, navigate]);

    useEffect(() => {
        const loadData = async () => {
            try {
                setLoading(true);
                const planData = await apiGet(`/api/plans-action/${id}`);

                // A estrutura agora vem do template do plano
                setStructure(planData.structure || []);
                setPlan(planData);
                setFormData(planData.plan_data || {});
            } catch (error) {
                console.error("Error loading plan editor:", error);
                toast.error("Erro ao carregar o editor de planejamento");
                navigate("/planos");
            } finally {
                setLoading(false);
            }
        };

        if (id && role) loadData();
    }, [id, navigate, role]);

    const handleInputChange = (fieldId: string, value: any) => {
        setFormData(prev => ({ ...prev, [fieldId]: value }));
    };

    const handleSave = async (isFinal = false) => {
        try {
            setSaving(true);
            const updatePayload: any = {
                plan_data: formData
            };

            if (isFinal) {
                // Removido 'aguardando_aprovacao'. Agora o plano é aprovado direto ao finalizar.
                updatePayload.status = 'aprovado';
            }

            await apiPut(`/api/plans-action/${id}`, updatePayload);
            toast.success(isFinal ? "Plano finalizado com sucesso!" : "Progresso salvo!");

            if (isFinal) {
                navigate("/planos");
            }
        } catch (error: any) {
            toast.error(error.message || "Erro ao salvar planejamento");
        } finally {
            setSaving(false);
        }
    };



    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-slate-50">
                <div className="text-center space-y-4">
                    <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto" />
                    <p className="text-slate-500 font-medium">Carregando inteligência estratégica...</p>
                </div>
            </div>
        );
    }

    const currentSection = structure[currentStep];
    const progress = structure.length > 0 ? ((currentStep + 1) / structure.length) * 100 : 0;

    const handleSeed = async () => {
        try {
            setLoading(true);
            const { apiPost } = await import("@/lib/api");
            await apiPost("/api/plans-action/seed");
            window.location.reload();
        } catch (error) {
            toast.error("Erro ao configurar estrutura padrão");
        } finally {
            setLoading(false);
        }
    };

    if (structure.length === 0) {
        return (
            <>
                <div className="flex min-h-screen w-full bg-[#f8fafc]">
                    <div className="flex-1 p-4 md:p-8 flex items-center justify-center">
                        <Card className="max-w-md w-full text-center p-8 space-y-6">
                            <div className="p-4 bg-primary/10 rounded-full w-fit mx-auto">
                                <Layout className="h-10 w-10 text-primary" />
                            </div>
                            <div className="space-y-2">
                                <CardTitle className="text-2xl">Configuração Necessária</CardTitle>
                                <CardDescription>
                                    Não encontramos as seções do formulário de estratégia. Clique no botão abaixo para carregar a estrutura padrão (Objetivos, Metas, Operação e Marketing).
                                </CardDescription>
                            </div>
                            <Button onClick={handleSeed} className="w-full h-12 text-lg">
                                Configurar Estratégia Padrão
                            </Button>
                        </Card>
                    </div>
                </div>
            </>
        );
    }

    const renderField = (field: Field) => {
        const value = formData[field.id] || "";

        switch (field.field_type) {
            case 'textarea':
                return (
                    <div className="space-y-2" key={field.id}>
                        <Label className="text-sm font-semibold text-slate-700">{field.label}</Label>
                        <Textarea
                            placeholder={field.placeholder}
                            value={value}
                            onChange={(e) => handleInputChange(field.id, e.target.value)}
                            className="min-h-[120px] resize-none focus-visible:ring-primary/30"
                        />
                    </div>
                );
            case 'select':
                return (
                    <div key={field.id} className="space-y-2">
                        <Label htmlFor={field.id}>{field.label}</Label>
                        <Select value={(value as string) || ""} onValueChange={(val) => handleInputChange(field.id, val)}>
                            <SelectTrigger id={field.id}>
                                <SelectValue placeholder="Selecione uma opção" />
                            </SelectTrigger>
                            <SelectContent>
                                {field.options?.map((option) => (
                                    <SelectItem key={option} value={option}>
                                        {option}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                );
            case 'number':
                return (
                    <div className="space-y-2" key={field.id}>
                        <Label className="text-sm font-semibold text-slate-700">{field.label}</Label>
                        <Input
                            type="number"
                            placeholder={field.placeholder}
                            value={value}
                            onChange={(e) => handleInputChange(field.id, e.target.value)}
                            className="focus-visible:ring-primary/30"
                        />
                    </div>
                );
            case 'checkbox':
                return (
                    <div key={field.id} className="space-y-3">
                        <Label>{field.label}</Label>
                        <div className="space-y-2">
                            {field.options?.map((option) => {
                                const checked = Array.isArray(value) && value.includes(option);
                                return (
                                    <div key={option} className="flex items-center space-x-2">
                                        <Checkbox
                                            id={`${field.id}-${option}`}
                                            checked={checked}
                                            onCheckedChange={(isChecked) => {
                                                const currentValues = Array.isArray(value) ? value : [];
                                                const newValues = isChecked
                                                    ? [...currentValues, option]
                                                    : currentValues.filter((v: string) => v !== option);
                                                handleInputChange(field.id, newValues);
                                            }}
                                        />
                                        <label
                                            htmlFor={`${field.id}-${option}`}
                                            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                                        >
                                            {option}
                                        </label>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                );
            default:
                return (
                    <div className="space-y-2" key={field.id}>
                        <Label className="text-sm font-semibold text-slate-700">{field.label}</Label>
                        <Input
                            type="text"
                            placeholder={field.placeholder}
                            value={value}
                            onChange={(e) => handleInputChange(field.id, e.target.value)}
                            className="focus-visible:ring-primary/30"
                        />
                    </div>
                );
        }
    };

    return (
        <>
            <div className="flex min-h-screen w-full bg-[#f8fafc]">
                <div className="flex-1 p-4 md:p-8">
                    <div className="max-w-4xl mx-auto space-y-6">
                        <header className="flex items-center justify-between">
                            <Button variant="ghost" onClick={() => navigate("/planos")} className="text-slate-500 hover:text-slate-900">
                                <ArrowLeft className="mr-2 h-4 w-4" />
                                Voltar
                            </Button>
                            <div className="text-right">
                                <Badge variant="outline" className="mb-1">{plan?.status?.toUpperCase() || "CARREGANDO"}</Badge>
                                <h1 className="text-2xl font-bold text-slate-900">Planejamento {plan?.month_year}</h1>
                            </div>
                        </header>

                        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                            {/* Sidebar do Wizard */}
                            <div className="lg:col-span-1 space-y-4">
                                <Card className="border-none shadow-sm bg-white/50 backdrop-blur-sm">
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-sm font-bold text-slate-400 uppercase tracking-widest">Etapas</CardTitle>
                                    </CardHeader>
                                    <CardContent className="space-y-1 p-2">
                                        {structure.map((section, idx) => (
                                            <button
                                                key={section.id}
                                                onClick={() => setCurrentStep(idx)}
                                                className={`w-full text-left px-4 py-3 rounded-lg text-sm font-medium transition-all ${currentStep === idx
                                                    ? "bg-primary text-white shadow-md shadow-primary/20 scale-[1.02]"
                                                    : "text-slate-600 hover:bg-slate-100"
                                                    }`}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] border ${currentStep === idx ? "border-white/40 bg-white/20" : "border-slate-300 bg-slate-50"
                                                        }`}>
                                                        {idx + 1}
                                                    </span>
                                                    {section.title}
                                                </div>
                                            </button>
                                        ))}
                                    </CardContent>
                                </Card>

                                <div className="px-2 space-y-2">
                                    <div className="flex justify-between text-xs font-bold text-slate-500">
                                        <span>PROGRESSO</span>
                                        <span>{Math.round(progress)}%</span>
                                    </div>
                                    <Progress value={progress} className="h-2 bg-slate-200" />
                                </div>
                            </div>

                            {/* Área do Formulário */}
                            <div className="lg:col-span-3">
                                <Card className="border-none shadow-xl shadow-slate-200/50 bg-white min-h-[500px] flex flex-col">
                                    <CardHeader className="pb-4">
                                        <div className="flex items-center gap-3 mb-2">
                                            <div className="p-2 bg-primary/10 rounded-lg text-primary">
                                                {currentStep === 0 && <Target className="h-5 w-5" />}
                                                {currentStep === 1 && <TrendingUp className="h-5 w-5" />}
                                                {currentStep === 2 && <Package className="h-5 w-5" />}
                                                {currentStep >= 3 && <Megaphone className="h-5 w-5" />}
                                            </div>
                                            <CardTitle className="text-2xl">{currentSection?.title}</CardTitle>
                                        </div>
                                        <Separator className="bg-slate-100" />
                                    </CardHeader>
                                    <CardContent className="space-y-6 flex-1">
                                        <div className="grid gap-6">
                                            {currentSection?.fields.map(field => renderField(field))}
                                        </div>
                                    </CardContent>
                                    <CardFooter className="bg-slate-50/50 border-t border-slate-100 p-6 flex justify-between">
                                        <Button
                                            variant="outline"
                                            disabled={currentStep === 0}
                                            onClick={() => setCurrentStep(prev => prev - 1)}
                                            className="border-slate-300"
                                        >
                                            <ChevronLeft className="mr-2 h-4 w-4" />
                                            Anterior
                                        </Button>

                                        <div className="flex gap-3">
                                            <Button variant="ghost" className="text-slate-500" onClick={() => handleSave(false)} disabled={saving}>
                                                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                                Salvar Rascunho
                                            </Button>

                                            {currentStep < structure.length - 1 ? (
                                                <Button onClick={() => setCurrentStep(prev => prev + 1)}>
                                                    Próximo
                                                    <ChevronRight className="ml-2 h-4 w-4" />
                                                </Button>
                                            ) : (
                                                <Button
                                                    className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-200"
                                                    onClick={() => handleSave(true)}
                                                    disabled={saving}
                                                >
                                                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                                                    Finalizar Plano
                                                </Button>
                                            )}
                                        </div>
                                    </CardFooter>
                                </Card>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
