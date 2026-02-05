import { useState, useEffect } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import {
    Printer,
    FileText,
    Calendar,
    User,
    Target,
    TrendingUp,
    Package,
    Megaphone,
    Loader2
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

interface Field {
    id: string;
    label: string;
    field_type: string;
}

interface Section {
    id: string;
    title: string;
    fields: Field[];
}

interface PlanData {
    id: string;
    month_year: string;
    status: string;
    client_name?: string;
    plan_data: Record<string, any>;
    structure?: Section[];
}

interface PlanReportDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    planId: string | null;
}

export function PlanReportDialog({ open, onOpenChange, planId }: PlanReportDialogProps) {
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState<PlanData | null>(null);
    const [structure, setStructure] = useState<Section[]>([]);

    useEffect(() => {
        const loadReportData = async () => {
            try {
                setLoading(true);
                const planData = await apiGet(`/api/plans-action/${planId}`);
                setData(planData);
                // Usar a estrutura específica do plano (template) se disponível
                setStructure(planData.structure || []);
            } catch (error) {
                console.error("Error loading report:", error);
            } finally {
                setLoading(false);
            }
        };

        if (open && planId) {
            loadReportData();
        }
    }, [open, planId]);

    const getStatusLabel = (status: string) => {
        const labels: Record<string, string> = {
            rascunho: "Rascunho",
            aguardando_aprovacao: "Aguardando Aprovação",
            aprovado: "Aprovado",
            em_execucao: "Em Execução",
            finalizado: "Finalizado"
        };
        return labels[status] || status;
    };

    const getIconForSection = (title: string) => {
        const t = title.toLowerCase();
        if (t.includes('objetivo')) return <Target className="h-5 w-5" />;
        if (t.includes('meta') || t.includes('financeiro')) return <TrendingUp className="h-5 w-5" />;
        if (t.includes('produto') || t.includes('operação')) return <Package className="h-5 w-5" />;
        if (t.includes('marketing') || t.includes('ads')) return <Megaphone className="h-5 w-5" />;
        return <FileText className="h-5 w-5" />;
    };

    const handlePrint = () => {
        window.print();
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[95vh] overflow-y-auto p-0 border-none bg-slate-100/50 backdrop-blur-sm">
                <DialogHeader className="sr-only">
                    <DialogTitle>Relatório de Plano de Ação</DialogTitle>
                    <DialogDescription>Visualização do documento completo</DialogDescription>
                </DialogHeader>

                {loading ? (
                    <div className="flex flex-col items-center justify-center p-20 space-y-4">
                        <Loader2 className="h-10 w-10 animate-spin text-primary" />
                        <p className="text-slate-500 font-medium">Gerando documento premium...</p>
                    </div>
                ) : data && (
                    <div className="flex flex-col h-full uppercase-titles">
                        {/* Toolbar */}
                        <div className="bg-white border-b p-4 flex justify-between items-center sticky top-0 z-10 shadow-sm print:hidden">
                            <div className="flex items-center gap-2">
                                <FileText className="h-5 w-5 text-primary" />
                                <span className="font-bold text-slate-700">Relatório Estratégico</span>
                            </div>
                            <div className="flex gap-2">
                                <Button variant="outline" size="sm" className="gap-2" onClick={handlePrint}>
                                    <Printer className="h-4 w-4" />
                                    Imprimir / PDF
                                </Button>
                                <Button size="sm" className="gap-2" onClick={() => onOpenChange(false)}>
                                    Fechar
                                </Button>
                            </div>
                        </div>

                        {/* Document Content */}
                        <div className="p-4 md:p-8 flex justify-center bg-slate-100/50 min-h-screen print:bg-white print:p-0">
                            <div className="bg-white w-full max-w-[210mm] shadow-2xl p-8 md:p-12 space-y-8 min-h-[297mm] print:shadow-none print:max-w-none">

                                {/* Header */}
                                <div className="flex justify-between items-start border-b-2 border-primary pb-8">
                                    <div className="space-y-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-12 h-12 bg-primary rounded-xl flex items-center justify-center text-white font-bold text-xl">
                                                MM
                                            </div>
                                            <div>
                                                <h1 className="text-2xl font-black text-slate-900 leading-tight tracking-tighter">
                                                    MERCADO MIND
                                                </h1>
                                                <p className="text-[10px] font-bold text-primary tracking-[0.2em] uppercase">
                                                    Inteligência em E-commerce
                                                </p>
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <h2 className="text-3xl font-bold text-slate-900 tracking-tight">PLANO DE AÇÃO</h2>
                                            <div className="flex items-center gap-2 text-slate-500 font-medium h-6">
                                                <Calendar className="h-4 w-4" />
                                                <span className="text-sm">Competência: {data.month_year}</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-right space-y-4">
                                        <Badge className="px-4 py-1 text-xs font-bold uppercase tracking-wider">
                                            {getStatusLabel(data.status)}
                                        </Badge>
                                        <div className="text-xs text-slate-400 font-medium">
                                            Gerado em: {format(new Date(), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
                                        </div>
                                    </div>
                                </div>

                                {/* Meta Info Grid */}
                                <div className="grid grid-cols-2 gap-8 bg-slate-50 p-6 rounded-2xl border border-slate-100">
                                    <div className="space-y-4">
                                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">CLIENTE</label>
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-white rounded-lg shadow-sm">
                                                <User className="h-5 w-5 text-primary" />
                                            </div>
                                            <span className="text-lg font-bold text-slate-800">{data.client_name || 'Diversos'}</span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">CONSULTOR RESPONSÁVEL</label>
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-white rounded-lg shadow-sm">
                                                <User className="h-5 w-5 text-slate-400" />
                                            </div>
                                            <span className="text-lg font-bold text-slate-800">Equipe Mercado Mind</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Content Sections */}
                                <div className="space-y-12 pb-20">
                                    {structure.map((section) => (
                                        <div key={section.id} className="space-y-6">
                                            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                                                <div className="p-2 bg-primary/5 rounded-lg text-primary">
                                                    {getIconForSection(section.title)}
                                                </div>
                                                <h3 className="text-xl font-bold text-slate-800 uppercase tracking-tight">
                                                    {section.title}
                                                </h3>
                                            </div>

                                            <div className="grid gap-6">
                                                {section.fields.map((field) => (
                                                    <div key={field.id} className="space-y-2">
                                                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                                                            {field.label}
                                                        </label>
                                                        <div className="text-slate-700 bg-white min-h-[2.5rem] flex items-start leading-relaxed whitespace-pre-wrap">
                                                            {data.plan_data?.[field.id] || (
                                                                <span className="text-slate-300 italic">Não preenchido</span>
                                                            )}
                                                        </div>
                                                        {field.field_type !== 'textarea' && <Separator className="bg-slate-50" />}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Footer (Visible in print) */}
                                <div className="mt-auto border-t pt-8 flex justify-between items-center opacity-50 text-[10px] font-bold text-slate-400 print:flex hidden">
                                    <span>© {new Date().getFullYear()} Mercado Mind - Todos os direitos reservados.</span>
                                    <span>Página 1 de 1</span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
