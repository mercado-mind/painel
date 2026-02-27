import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import {
    Loader2,
    RefreshCw,
    CheckCircle2,
    XCircle,
    AlertTriangle,
    Trophy,
    TrendingUp,
    ShoppingBag,
    PackageSearch,
    Info
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { toast } from "sonner";

interface RobotScanResult {
    ownerId: string;
    mlUserId: string;
    catalog: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    moderations: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    competition: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
}

const RobotTest = () => {
    const [results, setResults] = useState<RobotScanResult[]>([]);
    const [loading, setLoading] = useState(false);

    const runScan = async () => {
        setLoading(true);
        try {
            const data = await apiGet("/api/ml/robot/scan");
            setResults(data.results);
            toast.success("Varredura concluída com sucesso!");
        } catch (error: any) {
            console.error("Erro ao executar varredura:", error);
            toast.error("Erro ao executar varredura do robô.");
        } finally {
            setLoading(false);
        }
    };

    const renderModerations = (moderations: any) => {
        if (!moderations || !moderations.details) return <p className="text-muted-foreground text-sm">Nenhuma moderação detalhada.</p>;

        return (
            <div className="space-y-4">
                <div className="flex gap-4">
                    <Badge variant="outline" className="text-orange-600 border-orange-200 bg-orange-50">
                        {moderations.total_paused_found} Pausados
                    </Badge>
                    <Badge variant="outline" className="text-blue-600 border-blue-200 bg-blue-50">
                        {moderations.total_active_with_issues_found} Ativos c/ Problemas
                    </Badge>
                </div>
                {moderations.details.map((item: any, idx: number) => (
                    <div key={idx} className="border rounded-md p-3 bg-white/50 space-y-2">
                        <div className="flex justify-between items-start">
                            <span className="font-mono text-xs font-bold">{item.itemId}</span>
                            <Badge variant="destructive" className="text-[10px] h-4">MODERADO</Badge>
                        </div>
                        {item.moderation.map((mod: any, mIdx: number) => (
                            <div key={mIdx} className="space-y-1">
                                <p className="text-sm font-semibold text-red-700 flex items-center gap-1">
                                    <AlertTriangle className="h-3 w-3" /> {mod.wordings.find((w: any) => w.type === 'REASON')?.value}
                                </p>
                                <p className="text-xs text-muted-foreground leading-relaxed italic">
                                    {mod.wordings.find((w: any) => w.type === 'REMEDY')?.value}
                                </p>
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        );
    };

    const renderCompetition = (competition: any) => {
        if (!competition || !competition.results) return <p className="text-muted-foreground text-sm">Sem dados de competição.</p>;

        return (
            <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 mb-4">
                    <Card className="bg-green-50/50 border-green-100">
                        <CardContent className="p-3 text-center">
                            <p className="text-xs text-green-700 font-medium">No Catálogo</p>
                            <p className="text-xl font-bold text-green-800">{competition.total_in_catalog}</p>
                        </CardContent>
                    </Card>
                    <Card className="bg-blue-50/50 border-blue-100">
                        <CardContent className="p-3 text-center">
                            <p className="text-xs text-blue-700 font-medium">Analisados</p>
                            <p className="text-xl font-bold text-blue-800">{competition.analyzed}</p>
                        </CardContent>
                    </Card>
                </div>

                <div className="space-y-2">
                    {competition.results.map((comp: any, idx: number) => (
                        <div key={idx} className="border rounded-md p-3 bg-white/50 border-l-4 border-l-primary/30">
                            <div className="flex justify-between items-center mb-2">
                                <span className="font-mono text-xs font-bold text-muted-foreground">{comp.itemId}</span>
                                {comp.data.status === 'winning' ? (
                                    <Badge className="bg-green-500 hover:bg-green-600 gap-1">
                                        <Trophy className="h-3 w-3" /> Ganhando
                                    </Badge>
                                ) : (
                                    <Badge variant="outline" className="text-orange-600 border-orange-200 gap-1">
                                        <TrendingUp className="h-3 w-3" /> Perdendo
                                    </Badge>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="text-[10px]">
                                    <p className="text-muted-foreground">Preço Atual</p>
                                    <p className="font-bold">R$ {comp.data.current_price}</p>
                                </div>
                                <div className="text-[10px]">
                                    <p className="text-muted-foreground">Preço p/ Ganhar</p>
                                    <p className="font-bold text-green-600 italic">R$ {comp.data.price_to_win}</p>
                                </div>
                            </div>

                            <div className="mt-2 flex flex-wrap gap-1">
                                {comp.data.boosts?.filter((b: any) => b.status === 'opportunity').map((opp: any, oIdx: number) => (
                                    <Badge key={oIdx} variant="outline" className="text-[9px] h-4 border-orange-200 bg-orange-50 text-orange-700">
                                        + {opp.description}
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div className="container mx-auto p-6 space-y-6 max-w-5xl">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-xl shadow-sm border">
                <div>
                    <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Dashboard do Robô</h1>
                    <p className="text-slate-500 mt-1">Ambiente de teste e monitoramento das coletas.</p>
                </div>
                <Button onClick={runScan} disabled={loading} size="lg" className="shadow-md hover:shadow-lg transition-all gap-2">
                    {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
                    {loading ? "Sincronizando..." : "Disparar Varredura Global"}
                </Button>
            </div>

            <div className="grid grid-cols-1 gap-6">
                {results.length === 0 && !loading && (
                    <Card className="border-dashed border-2">
                        <CardContent className="py-20 text-center">
                            <PackageSearch className="h-12 w-12 text-slate-300 mx-auto mb-4" />
                            <p className="text-slate-500 font-medium">Nenhum dado coletado ainda.</p>
                            <p className="text-sm text-slate-400">Clique no botão acima para iniciar a varredura em todas as contas.</p>
                        </CardContent>
                    </Card>
                )}

                {results.map((result) => (
                    <div key={result.ownerId} className="space-y-4">
                        <div className="flex items-center gap-3 px-1">
                            <Badge className="bg-slate-800">Conta: {result.ownerId}</Badge>
                            <span className="text-xs text-slate-400 font-mono">ML-ID: {result.mlUserId}</span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {/* Card de Catálogo */}
                            <Card className="shadow-sm border-slate-200">
                                <CardHeader className="pb-3 border-b bg-slate-50/50">
                                    <CardTitle className="text-md flex items-center gap-2">
                                        <ShoppingBag className="h-4 w-4 text-primary" /> Elegíveis Catálogo
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-4">
                                    <div className="flex justify-between items-end">
                                        <div>
                                            <p className="text-3xl font-bold">{result.catalog.data?.total || 0}</p>
                                            <p className="text-xs text-muted-foreground">Itens prontos p/ entrar</p>
                                        </div>
                                        <Badge variant="outline" className="text-green-600 bg-green-50 mb-1">
                                            Elegível
                                        </Badge>
                                    </div>
                                    <Accordion type="single" collapsible className="mt-4">
                                        <AccordionItem value="ids" className="border-none">
                                            <AccordionTrigger className="py-2 text-xs font-semibold hover:no-underline">Ver Lista de IDs</AccordionTrigger>
                                            <AccordionContent>
                                                <div className="max-h-32 overflow-y-auto font-mono text-[10px] grid grid-cols-2 gap-1 p-2 bg-slate-50 rounded">
                                                    {result.catalog.data?.items?.map((id: string) => <div key={id}>{id}</div>)}
                                                </div>
                                            </AccordionContent>
                                        </AccordionItem>
                                    </Accordion>
                                </CardContent>
                            </Card>

                            {/* Card de Moderações */}
                            <Card className={`shadow-sm border-slate-200 ${result.moderations.data?.total_verified > 0 ? 'ring-1 ring-orange-200' : ''}`}>
                                <CardHeader className="pb-3 border-b bg-slate-50/50">
                                    <CardTitle className="text-md flex items-center gap-2">
                                        <AlertTriangle className={`h-4 w-4 ${result.moderations.data?.total_verified > 0 ? 'text-orange-500' : 'text-slate-400'}`} />
                                        Moderações
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-4">
                                    {renderModerations(result.moderations.data)}
                                </CardContent>
                            </Card>

                            {/* Card de Competição */}
                            <Card className="shadow-sm border-slate-200">
                                <CardHeader className="pb-3 border-b bg-slate-50/50">
                                    <CardTitle className="text-md flex items-center gap-2">
                                        <Trophy className="h-4 w-4 text-amber-500" /> Competição Catálogo
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-4">
                                    {renderCompetition(result.competition.data)}
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default RobotTest;
