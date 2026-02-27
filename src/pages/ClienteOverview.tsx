import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { usePricingCache } from "@/hooks/usePricingCache";
import { useDashboardCache } from "@/hooks/useDashboardCache";
import { apiGet } from "@/lib/api";
import { getMLMetrics } from "@/services/metricsService";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
    Loader2, LogOut, Package, AlertTriangle, CheckCircle2, BarChart3,
    ClipboardList, ShoppingBag, RefreshCw, DollarSign, TrendingUp, FileWarning,
    ExternalLink, Activity
} from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";

interface PendingVariable {
    key: string;
    title: string;
    status: string;
    rules: {
        key: string;
        status: string;
        label: string;
        link: string;
        description: string;
    }[];
}

interface PendingBucket {
    key: string;
    title: string;
    variables: PendingVariable[];
}

interface PendingAction {
    itemId: string;
    title: string;
    thumbnail: string;
    pendingBuckets: PendingBucket[];
    score: number;
}

const bucketLabel = (key: string) => {
    const map: Record<string, string> = {
        CHARACTERISTICS: "Dados do Produto",
        PICTURES: "Fotos",
        TITLE: "Título",
        DESCRIPTION: "Descrição",
        TECHNICAL_SPECIFICATIONS_MAIN: "Ficha Técnica",
        SHIPPING: "Envio",
    };

    // Hide technical tags like USER_PRODUCT, OFFER or MLB IDs
    if (key === "USER_PRODUCT" || key === "OFFER" || key.startsWith("MLB")) {
        return null;
    }

    return map[key] || key;
};

export default function ClienteOverview() {
    const { user, role, loading: authLoading, signOut } = useAuth();
    const navigate = useNavigate();
    const { toast } = useToast();

    // Reuse existing cache hooks
    const { data: pricingData, isLoading: pricingLoading, refetchPricing } = usePricingCache(
        user?.id || null,
        role,
        role === "cliente"
    );

    const { data: dashboardData, isLoading: dashboardLoading } = useDashboardCache(
        user?.id || null,
        role,
        role === "cliente"
    );

    // Today's metrics (ads investment & revenue)
    const [todayCost, setTodayCost] = useState<number | null>(null);
    const [todayRevenue, setTodayRevenue] = useState<number | null>(null);
    const [metricsLoading, setMetricsLoading] = useState(false);

    // Quality alerts — items with pending improvements
    const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);
    const [qualityLoading, setQualityLoading] = useState(false);

    // Robot alerts - From the new DB table
    const [robotAlerts, setRobotAlerts] = useState<any[]>([]);
    const [robotLoading, setRobotLoading] = useState(false);

    // Dialog state for quality detail
    const [selectedItem, setSelectedItem] = useState<PendingAction | null>(null);

    // Only clientes
    useEffect(() => {
        if (!authLoading && role !== "cliente") {
            navigate("/");
        }
    }, [authLoading, role, navigate]);

    // Fetch today's metrics
    useEffect(() => {
        const fetchTodayMetrics = async () => {
            if (!pricingData?.linkedOwnerId) return;
            setMetricsLoading(true);
            try {
                const today = new Date().toISOString().split("T")[0];
                const data = await getMLMetrics(today, today, pricingData.linkedOwnerId);
                setTodayCost(data?.summary?.cost ?? 0);
                setTodayRevenue(data?.summary?.total_amount ?? 0);
            } catch (err) {
                console.error("Erro ao buscar métricas do dia:", err);
                setTodayCost(0);
                setTodayRevenue(0);
            }
            setMetricsLoading(false);
        };

        fetchTodayMetrics();
    }, [pricingData?.linkedOwnerId]);

    // Fetch quality data for items (skip USER_PRODUCT entities)
    useEffect(() => {
        const fetchQualityData = async () => {
            if (!pricingData?.listings || !pricingData.linkedOwnerId) return;
            setQualityLoading(true);
            const pending: PendingAction[] = [];
            const batch = pricingData.listings.filter(l => l.status === "active").slice(0, 20);

            await Promise.allSettled(
                batch.map(async (item) => {
                    try {
                        const data = await apiGet(`/api/ml/listings/performance/${item.id}?owner_id=${pricingData.linkedOwnerId}`);

                        if (data?.buckets) {
                            const pendingBuckets: PendingBucket[] = data.buckets
                                .filter((b: any) => b.status === "PENDING")
                                .map((b: any) => ({
                                    key: b.key,
                                    title: b.title || b.key,
                                    variables: (b.variables || [])
                                        .filter((v: any) => v.status === "PENDING")
                                        .map((v: any) => ({
                                            key: v.key,
                                            title: v.title || v.key,
                                            status: v.status,
                                            rules: (v.rules || [])
                                                .filter((r: any) => r.status === "PENDING")
                                                .map((r: any) => ({
                                                    key: r.key,
                                                    status: r.status,
                                                    label: r.wordings?.label || "Corrigir",
                                                    link: r.wordings?.link || "",
                                                    description: r.wordings?.title || "",
                                                })),
                                        })),
                                }));

                            if (pendingBuckets.length > 0) {
                                pending.push({
                                    itemId: item.id,
                                    title: item.title,
                                    thumbnail: item.thumbnail || "",
                                    pendingBuckets,
                                    score: data.score || 0,
                                });
                            }
                        }
                    } catch {
                        // skip items with errors
                    }
                })
            );

            setPendingActions(pending.sort((a, b) => a.score - b.score));
            setQualityLoading(false);
        };

        fetchQualityData();
    }, [pricingData?.listings?.length, pricingData?.linkedOwnerId]);

    // Fetch Robot Alerts
    useEffect(() => {
        const fetchRobotAlerts = async () => {
            if (!user?.id) return;
            setRobotLoading(true);
            try {
                const data = await apiGet('/api/ml/robot/alerts');
                setRobotAlerts(data || []);
            } catch (err) {
                console.error("Erro ao buscar alertas do robô:", err);
            }
            setRobotLoading(false);
        };

        fetchRobotAlerts();
    }, [user?.id]);

    const handleLogout = async () => {
        await signOut();
        toast({
            title: "Desconectado",
            description: "Você foi desconectado com sucesso",
        });
        navigate("/login");
    };



    // Derived data
    const listings = pricingData?.listings || [];
    const lowStockItems = listings.filter((l) => (l.available_quantity || 0) < 5 && l.status === "active");

    // Task counts from dashboard
    const tasks = dashboardData?.tasks || [];
    const openTasks = tasks.filter((t: any) => {
        const s = t.status?.status?.toLowerCase();
        return s !== "complete" && s !== "closed" && s !== "concluido" && t.status?.type !== "closed" && t.date_done === null;
    });

    const isLoading = pricingLoading || dashboardLoading;

    const formatCurrency = (value: number) => {
        return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    };

    return (
        <>
            <div className="flex-1 flex flex-col overflow-hidden">
                {/* Header */}
                <div className="border-b bg-white/80 backdrop-blur-sm sticky top-0 z-50 shadow-sm">
                    <div className="px-6 py-4 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <SidebarTrigger />
                            <h1 className="text-lg font-bold text-slate-900">Visão Geral</h1>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => { refetchPricing(); }}
                                className="text-xs"
                            >
                                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                                Atualizar
                            </Button>
                            <Button variant="outline" size="sm" onClick={handleLogout} className="hover:bg-destructive hover:text-destructive-foreground transition-colors">
                                <LogOut className="mr-2 h-4 w-4" />
                                Sair
                            </Button>
                        </div>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 p-6 space-y-6 max-w-7xl mx-auto w-full">
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center h-[400px] space-y-4">
                            <Loader2 className="h-12 w-12 animate-spin text-blue-600" />
                            <p className="text-sm text-slate-500">Carregando dados da conta...</p>
                        </div>
                    ) : (
                        <>
                            {/* Overview Cards */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                {/* Today's Ad Investment */}
                                <Card className="border-none shadow-md bg-white hover:shadow-lg transition-shadow">
                                    <CardContent className="p-5">
                                        <div className="flex items-center justify-between mb-3">
                                            <div className="h-10 w-10 rounded-xl bg-violet-50 flex items-center justify-center">
                                                <DollarSign className="h-5 w-5 text-violet-600" />
                                            </div>
                                            <Badge className="bg-violet-50 text-violet-600 border-none text-[10px] font-bold shadow-none">
                                                HOJE
                                            </Badge>
                                        </div>
                                        {metricsLoading ? (
                                            <Loader2 className="h-5 w-5 animate-spin text-slate-300 my-1" />
                                        ) : (
                                            <p className="text-2xl font-black text-slate-900">
                                                {todayCost !== null ? formatCurrency(todayCost) : '—'}
                                            </p>
                                        )}
                                        <p className="text-xs font-medium text-slate-500 mt-0.5">Investimento em Ads</p>
                                    </CardContent>
                                </Card>

                                {/* Today's Revenue */}
                                <Card className="border-none shadow-md bg-white hover:shadow-lg transition-shadow">
                                    <CardContent className="p-5">
                                        <div className="flex items-center justify-between mb-3">
                                            <div className="h-10 w-10 rounded-xl bg-emerald-50 flex items-center justify-center">
                                                <TrendingUp className="h-5 w-5 text-emerald-600" />
                                            </div>
                                            <Badge className="bg-emerald-50 text-emerald-600 border-none text-[10px] font-bold shadow-none">
                                                HOJE
                                            </Badge>
                                        </div>
                                        {metricsLoading ? (
                                            <Loader2 className="h-5 w-5 animate-spin text-slate-300 my-1" />
                                        ) : (
                                            <p className="text-2xl font-black text-emerald-700">
                                                {todayRevenue !== null ? formatCurrency(todayRevenue) : '—'}
                                            </p>
                                        )}
                                        <p className="text-xs font-medium text-slate-500 mt-0.5">Receita em Ads</p>
                                    </CardContent>
                                </Card>

                                {/* Low Stock */}
                                <Card className={`border-none shadow-md hover:shadow-lg transition-shadow ${lowStockItems.length > 0 ? 'bg-red-50/50' : 'bg-white'}`}>
                                    <CardContent className="p-5">
                                        <div className="flex items-center justify-between mb-3">
                                            <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${lowStockItems.length > 0 ? 'bg-red-100' : 'bg-emerald-50'}`}>
                                                <ShoppingBag className={`h-5 w-5 ${lowStockItems.length > 0 ? 'text-red-600' : 'text-emerald-600'}`} />
                                            </div>
                                            {lowStockItems.length > 0 && (
                                                <Badge className="bg-red-100 text-red-700 border-none text-[10px] font-bold shadow-none animate-pulse">
                                                    ATENÇÃO
                                                </Badge>
                                            )}
                                        </div>
                                        <p className={`text-2xl font-black ${lowStockItems.length > 0 ? 'text-red-600' : 'text-slate-900'}`}>
                                            {lowStockItems.length}
                                        </p>
                                        <p className="text-xs font-medium text-slate-500 mt-0.5">Estoque Baixo (&lt; 5)</p>
                                    </CardContent>
                                </Card>

                                {/* Pending Tasks */}
                                <Card className="border-none shadow-md bg-white hover:shadow-lg transition-shadow">
                                    <CardContent className="p-5">
                                        <div className="flex items-center justify-between mb-3">
                                            <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${openTasks.length > 0 ? 'bg-orange-50' : 'bg-emerald-50'
                                                }`}>
                                                <ClipboardList className={`h-5 w-5 ${openTasks.length > 0 ? 'text-orange-600' : 'text-emerald-600'
                                                    }`} />
                                            </div>
                                            <Badge className="bg-slate-50 text-slate-500 border-none text-[10px] font-bold shadow-none">
                                                {tasks.length} total
                                            </Badge>
                                        </div>
                                        <p className={`text-2xl font-black ${openTasks.length > 0 ? 'text-orange-600' : 'text-emerald-600'}`}>
                                            {openTasks.length}
                                        </p>
                                        <p className="text-xs font-medium text-slate-500 mt-0.5">Tarefas Pendentes</p>
                                    </CardContent>
                                </Card>
                            </div>

                            {/* Alerts Section */}
                            <div className="space-y-4">
                                <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Alertas</h2>

                                {lowStockItems.length === 0 && pendingActions.length === 0 ? (
                                    <Card className="border-none shadow-md bg-emerald-50/50">
                                        <CardContent className="p-6 flex items-center gap-4">
                                            <div className="h-12 w-12 rounded-xl bg-emerald-100 flex items-center justify-center flex-shrink-0">
                                                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                                            </div>
                                            <div>
                                                <p className="font-bold text-emerald-800 text-sm">Tudo certo!</p>
                                                <p className="text-xs text-emerald-600 mt-0.5">Nenhum alerta no momento. Seus anúncios estão em bom estado.</p>
                                            </div>
                                        </CardContent>
                                    </Card>
                                ) : (
                                    <div className="grid gap-4 lg:grid-cols-3">
                                        {/* Robot Alerts */}
                                        <Card className="border-none shadow-md bg-white">
                                            <CardHeader className="pb-3">
                                                <CardTitle className="flex items-center gap-2 text-sm font-bold text-blue-700">
                                                    <Activity className="h-4 w-4" />
                                                    Alertas do Robô ({robotAlerts.length})
                                                </CardTitle>
                                            </CardHeader>
                                            <CardContent className="pt-0 space-y-2 max-h-[280px] overflow-y-auto">
                                                {robotLoading ? (
                                                    <div className="flex items-center justify-center py-8">
                                                        <Loader2 className="h-5 w-5 animate-spin text-slate-300" />
                                                    </div>
                                                ) : robotAlerts.length === 0 ? (
                                                    <div className="text-center py-8 text-slate-400">
                                                        <Activity className="h-8 w-8 mx-auto mb-2 opacity-20" />
                                                        <p className="text-[10px]">Nenhum alerta recente</p>
                                                    </div>
                                                ) : (
                                                    robotAlerts.map((alert) => (
                                                        <div
                                                            key={alert.id}
                                                            className="p-3 rounded-lg bg-blue-50/50 border border-blue-100/50 hover:bg-blue-50 transition-colors"
                                                        >
                                                            <p className="text-[11px] font-bold text-blue-900">{alert.title}</p>
                                                            <p className="text-[10px] text-blue-700 mt-1 line-clamp-2">{alert.message}</p>
                                                            <p className="text-[9px] text-blue-400 mt-2">
                                                                {new Date(alert.created_at).toLocaleDateString()} {new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                            </p>
                                                        </div>
                                                    ))
                                                )}
                                            </CardContent>
                                        </Card>
                                        {/* Low Stock Alerts */}
                                        {lowStockItems.length > 0 && (
                                            <Card className="border-none shadow-md bg-white">
                                                <CardHeader className="pb-3">
                                                    <CardTitle className="flex items-center gap-2 text-sm font-bold text-red-700">
                                                        <AlertTriangle className="h-4 w-4" />
                                                        Estoque Baixo ({lowStockItems.length})
                                                    </CardTitle>
                                                </CardHeader>
                                                <CardContent className="pt-0 space-y-2 max-h-[280px] overflow-y-auto">
                                                    {lowStockItems.map((item) => (
                                                        <div
                                                            key={item.id}
                                                            className="flex items-center gap-3 p-2.5 rounded-lg bg-red-50/50 hover:bg-red-50 transition-colors cursor-pointer"
                                                            onClick={() => navigate('/pricing')}
                                                        >
                                                            <div className="h-10 w-10 rounded-lg overflow-hidden bg-white border border-red-100 flex-shrink-0">
                                                                <img
                                                                    src={item.thumbnail?.replace('http://', 'https://') || ''}
                                                                    alt=""
                                                                    className="h-full w-full object-contain"
                                                                />
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-xs font-bold text-slate-800 line-clamp-1">{item.title}</p>
                                                            </div>
                                                            <Badge className="bg-red-100 text-red-700 border-none text-[10px] font-black shadow-none flex-shrink-0">
                                                                {item.available_quantity || 0} un.
                                                            </Badge>
                                                        </div>
                                                    ))}
                                                </CardContent>
                                            </Card>
                                        )}

                                        {/* Quality Pending Actions */}
                                        {qualityLoading ? (
                                            <Card className="border-none shadow-md bg-white">
                                                <CardContent className="p-6 flex items-center justify-center">
                                                    <Loader2 className="h-6 w-6 animate-spin text-slate-300 mr-2" />
                                                    <span className="text-xs text-slate-400">Analisando qualidade...</span>
                                                </CardContent>
                                            </Card>
                                        ) : pendingActions.length > 0 && (
                                            <Card className="border-none shadow-md bg-white">
                                                <CardHeader className="pb-3">
                                                    <CardTitle className="flex items-center gap-2 text-sm font-bold text-orange-700">
                                                        <FileWarning className="h-4 w-4" />
                                                        Qualidade Pendente ({pendingActions.length})
                                                    </CardTitle>
                                                </CardHeader>
                                                <CardContent className="pt-0 space-y-2 max-h-[280px] overflow-y-auto">
                                                    {pendingActions.map((item) => (
                                                        <div
                                                            key={item.itemId}
                                                            className="flex items-center gap-3 p-2.5 rounded-lg bg-orange-50/50 hover:bg-orange-50 transition-colors cursor-pointer"
                                                            onClick={() => setSelectedItem(item)}
                                                        >
                                                            <div className="h-10 w-10 rounded-lg overflow-hidden bg-white border border-orange-100 flex-shrink-0">
                                                                <img
                                                                    src={item.thumbnail?.replace('http://', 'https://') || ''}
                                                                    alt=""
                                                                    className="h-full w-full object-contain"
                                                                />
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-xs font-bold text-slate-800 line-clamp-1">{item.title}</p>
                                                                <div className="flex flex-wrap gap-1 mt-1">
                                                                    {item.pendingBuckets.map((b) => {
                                                                        const label = bucketLabel(b.key);
                                                                        if (!label) return null;
                                                                        return (
                                                                            <span
                                                                                key={b.key}
                                                                                className="text-[9px] bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded font-bold"
                                                                            >
                                                                                {label}
                                                                            </span>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                            <Badge className={`border-none text-[10px] font-black shadow-none flex-shrink-0 ${item.score < 40
                                                                ? 'bg-red-100 text-red-700'
                                                                : item.score < 70
                                                                    ? 'bg-yellow-100 text-yellow-700'
                                                                    : 'bg-emerald-100 text-emerald-700'
                                                                }`}>
                                                                {item.score}%
                                                            </Badge>
                                                        </div>
                                                    ))}
                                                </CardContent>
                                            </Card>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Quick Actions */}
                            <div className="space-y-4">
                                <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Acesso Rápido</h2>
                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                                    <Button
                                        variant="outline"
                                        className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-all shadow-sm"
                                        onClick={() => navigate('/pricing')}
                                    >
                                        <Package className="h-5 w-5" />
                                        <span className="text-xs font-bold">Meus Anúncios</span>
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-purple-50 hover:border-purple-200 hover:text-purple-700 transition-all shadow-sm"
                                        onClick={() => navigate('/metrics')}
                                    >
                                        <BarChart3 className="h-5 w-5" />
                                        <span className="text-xs font-bold">Métricas</span>
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700 transition-all shadow-sm"
                                        onClick={() => navigate('/dashboard')}
                                    >
                                        <ClipboardList className="h-5 w-5" />
                                        <span className="text-xs font-bold">Tarefas</span>
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700 transition-all shadow-sm"
                                        onClick={() => navigate('/planos')}
                                    >
                                        <CheckCircle2 className="h-5 w-5" />
                                        <span className="text-xs font-bold">Plano de Ação</span>
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* Quality Detail Dialog */}
            <Dialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
                <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
                    {selectedItem && (
                        <>
                            <DialogHeader>
                                <div className="flex items-start gap-3">
                                    <div className="h-14 w-14 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex-shrink-0">
                                        <img
                                            src={selectedItem.thumbnail?.replace('http://', 'https://') || ''}
                                            alt=""
                                            className="h-full w-full object-contain"
                                        />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <DialogTitle className="text-sm font-bold text-slate-900 leading-snug">
                                            {selectedItem.title}
                                        </DialogTitle>
                                        <div className="flex items-center gap-2 mt-1.5">
                                            <Badge className={`border-none text-[10px] font-black shadow-none ${selectedItem.score < 40
                                                ? 'bg-red-100 text-red-700'
                                                : selectedItem.score < 70
                                                    ? 'bg-yellow-100 text-yellow-700'
                                                    : 'bg-emerald-100 text-emerald-700'
                                                }`}>
                                                Score: {selectedItem.score}%
                                            </Badge>
                                        </div>
                                    </div>
                                </div>
                            </DialogHeader>

                            <div className="space-y-4 mt-4">
                                <p className="text-xs text-slate-500 font-medium">
                                    {selectedItem.pendingBuckets.length} {selectedItem.pendingBuckets.length === 1 ? 'categoria precisa' : 'categorias precisam'} de atenção:
                                </p>

                                {selectedItem.pendingBuckets.map((bucket) => (
                                    <div key={bucket.key} className="rounded-xl border border-orange-200 bg-orange-50/30 overflow-hidden">
                                        <div className="px-4 py-2.5 bg-orange-100/50 border-b border-orange-200">
                                            {bucketLabel(bucket.key) && (
                                                <p className="text-xs font-bold text-orange-800">{bucketLabel(bucket.key)}</p>
                                            )}
                                        </div>
                                        <div className="p-3 space-y-2">
                                            {bucket.variables.map((variable) => (
                                                <div key={variable.key} className="space-y-1.5">
                                                    {variable.rules.map((rule) => (
                                                        <div
                                                            key={rule.key}
                                                            className="flex items-start gap-3 p-2.5 rounded-lg bg-white border border-slate-100"
                                                        >
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-xs font-semibold text-slate-700">{variable.title}</p>
                                                                {rule.description && (
                                                                    <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{rule.description}</p>
                                                                )}
                                                            </div>
                                                            {rule.link && (
                                                                <a
                                                                    href={rule.link}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700 transition-colors flex-shrink-0 no-underline"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    {rule.label}
                                                                    <ExternalLink className="h-3 w-3" />
                                                                </a>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            ))}
                                            {bucket.variables.length === 0 && (
                                                <p className="text-[11px] text-slate-400 italic px-1">Informações pendentes não detalhadas.</p>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
