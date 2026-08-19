import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { usePricingCache } from "@/hooks/usePricingCache";
import { useDashboardCache } from "@/hooks/useDashboardCache";
import { useQualityCache, PendingAction, PendingBucket, PendingVariable } from "@/hooks/useQualityCache";
import { useRobotAlertsCache } from "@/hooks/useRobotAlertsCache";
import { useMetricsCache } from "@/hooks/useMetricsCache";
import { apiGet } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
    Loader2, LogOut, Package, AlertTriangle, CheckCircle2, BarChart3,
    ClipboardList, ShoppingBag, RefreshCw, DollarSign, TrendingUp, FileWarning,
    ExternalLink, Activity, Bell
} from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { UpgradeOverlay, UpgradeModal } from "@/components/UpgradePrompt";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { OnboardingQualificationModal } from "@/components/OnboardingQualificationModal";



const bucketLabel = (key: string) => {
    const map: Record<string, string> = {
        CHARACTERISTICS: "Dados do Produto",
        PICTURES: "Fotos",
        TITLE: "Título",
        DESCRIPTION: "Descrição",
        TECHNICAL_SPECIFICATIONS_MAIN: "Ficha Técnica",
        SHIPPING: "Envio",
    };

    if (key === "USER_PRODUCT" || key === "OFFER" || key.startsWith("MLB")) {
        return null;
    }

    return map[key] || key;
};

export default function ClienteOverview() {
    const { user, role, roleData, tier, loading: authLoading, signOut, refreshAuth } = useAuth();
    const [showUpgradeModal, setShowUpgradeModal] = useState(false);
    const [upgradeFeature, setUpgradeFeature] = useState<string | undefined>();
    const navigate = useNavigate();
    const { toast } = useToast();

    // Estado para controlar o atraso de 5 segundos do pop-up de onboarding na Visão Geral
    const [showOnboardingDelayed, setShowOnboardingDelayed] = useState(false);

    const needsOnboarding = isCliente(role) && roleData?.onboarding_completed === false;

    useEffect(() => {
        if (needsOnboarding) {
            const timer = setTimeout(() => {
                setShowOnboardingDelayed(true);
            }, 5000); // Aguarda 5 segundos de navegação livre no painel antes de travar

            return () => clearTimeout(timer);
        } else {
            setShowOnboardingDelayed(false);
        }
    }, [needsOnboarding]);

    const { selectedOwnerId } = useAccountSelection();

    // Determine which owner ID to use based on role
    const effectiveOwnerId = (role === 'admin' || role === 'funcionario')
        ? selectedOwnerId
        : null;

    // Check if account is actually connected
    const { data: accountsData, refetch: refetchAccounts } = useMLAccounts();
    const isConnected = accountsData?.accounts?.some(a => 
        isCliente(role) 
        ? a.owner_id === (role === 'cliente_white_label' ? user?.id : (roleData?.linked_owner_id || user?.id))
        : a.owner_id === effectiveOwnerId
    );

    // Reuse existing cache hooks
    const { data: pricingData, isLoading: pricingLoading, refetchPricing } = usePricingCache(
        user?.id || null,
        roleData,
        isConnected,
        effectiveOwnerId
    );

    const { data: dashboardData, isLoading: dashboardLoading, refetchDashboard } = useDashboardCache(
        user?.id || null,
        roleData,
        isConnected && (isCliente(role) || !!effectiveOwnerId),
        effectiveOwnerId,
        "summary"
    );

    // Today's metrics (ads investment & revenue)
    const { data: metricsData, isLoading: metricsLoading, refetch: refetchMetrics } = useMetricsCache(
        pricingData?.linkedOwnerId || null,
        isConnected && (isCliente(role) || !!effectiveOwnerId)
    );
    const { data: syncStatus } = useSyncStatus(pricingData?.linkedOwnerId || null, null, isConnected && isCliente(role));

    // Quality alerts — items with pending improvements (using cache)
    const { data: pendingActions = [], isLoading: qualityLoading, refetch: refetchQuality } = useQualityCache(
        user?.id || null,
        role,
        pricingData?.listings || [],
        pricingData?.linkedOwnerId || null,
        isConnected && isCliente(role)
    );

    // Robot alerts (using cache)
    const { data: robotAlerts = [], isLoading: robotLoading, refetch: refetchRobot, markAlertAsRead } = useRobotAlertsCache(
        user?.id || null,
        role,
        isConnected && isCliente(role)
    );

    // Dialog state for quality detail
    const [selectedItem, setSelectedItem] = useState<PendingAction | null>(null);

    // Dialog state for robot alert detail
    const [selectedRobotAlert, setSelectedRobotAlert] = useState<any | null>(null);
    const [dismissingAlert, setDismissingAlert] = useState(false);

    // Only clientes
    useEffect(() => {
        if (!authLoading && !isCliente(role) && role !== "admin" && role !== "funcionario") {
            navigate("/anuncios");
        }
    }, [authLoading, role, navigate]);


    const handleLogout = async () => {
        await signOut();
        toast({
            title: "Desconectado",
            description: "Você foi desconectado com sucesso",
        });
        navigate("/login");
    };

    const [isRefreshing, setIsRefreshing] = useState(false);

    const handleRefresh = async () => {
        setIsRefreshing(true);
        try {
            const results = await Promise.all([
                refetchAccounts(),
                refetchPricing(),
                refetchDashboard(),
                refetchMetrics(),
                refetchQuality(),
                refetchRobot()
            ]);
            
            const error429 = results.some(r => (r.error as any)?.status === 429);
            
            if (error429) {
                toast({
                    title: "Aguarde um momento",
                    description: "Muitas solicitações em curto tempo. Por favor, aguarde 1 minuto para atualizar novamente.",
                });
            } else {
                toast({
                    title: "Atualizado",
                    description: "Os dados foram recarregados com sucesso.",
                });
            }
        } catch (error: any) {
            console.error("Erro ao atualizar:", error);
            if (error.status === 429) {
                toast({
                    title: "Aguarde um momento",
                    description: "Muitas solicitações em curto tempo. Por favor, aguarde 1 minuto para atualizar novamente.",
                });
            } else {
                toast({
                    title: "Erro ao atualizar",
                    description: "Não foi possível carregar os dados mais recentes.",
                    variant: "destructive"
                });
            }
        } finally {
            setIsRefreshing(false);
        }
    };



    const listings = pricingData?.listings || [];
    const stockThreshold = pricingData?.currentAccount?.low_stock_threshold ?? 5;
    const healthThreshold = pricingData?.currentAccount?.health_threshold ?? 60;
    const lowStockItems = listings.filter((l) => (Number(l.available_quantity) || 0) < stockThreshold && (l.status === "active" || l.status === "paused"));
    const liveListings = listings.filter((listing) => listing.status === "active");

    // Task counts from dashboard
    const taskSummary = dashboardData?.summary;
    const tasks = dashboardData?.tasks || [];
    const openTasks = taskSummary
        ? Array.from({ length: taskSummary.open })
        : tasks.filter((t: any) => {
            const s = t.status?.status?.toLowerCase();
            return s !== "complete" && s !== "closed" && s !== "concluido" && t.status?.type !== "closed" && t.date_done === null;
        });

    const isLoading = pricingLoading || dashboardLoading;

    const formatCurrency = (value: number) => {
        return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    };

    if (authLoading) {
        return (
            <div className="flex-1 flex items-center justify-center min-h-screen bg-slate-50">
                <RefreshCw className="h-8 w-8 animate-spin text-blue-500" />
            </div>
        );
    }

    return (
        <>
            {/* Pop-up obrigatório de onboarding restrito exclusivamente à Visão Geral com 5s de delay */}
            <OnboardingQualificationModal 
                isOpen={needsOnboarding && showOnboardingDelayed} 
                onComplete={async () => {
                    await refreshAuth();
                    setShowOnboardingDelayed(false);
                }} 
            />

            <div className="flex-1 flex flex-col">
                {/* Header */}
                <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
                    <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Visão Geral</h1>
                        </div>
                        <div className="flex items-center gap-3">
                            <Button
                                variant="outline"
                                size="sm"
                                className="gap-2 h-8 md:h-9 px-3 md:px-4 bg-white border-slate-200 text-slate-700 font-bold hover:bg-slate-50"
                                onClick={handleRefresh}
                                disabled={isRefreshing || isLoading}
                            >
                                {isRefreshing ? (
                                    <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                                ) : (
                                    <RefreshCw className="h-4 w-4" />
                                )}
                                {isRefreshing ? "Atualizando..." : "Atualizar"}
                            </Button>
                        </div>
                    </div>
                </div>

            {/* Content */}
            <div className="flex-1 p-4 md:p-6 space-y-6 bg-slate-50/50">
                    {isLoading ? (
                        <div className="flex-1 flex items-center justify-center h-[400px]">
                            <RefreshCw className="h-8 w-8 animate-spin text-blue-500" />
                        </div>
                    ) : (
                        <>
                            <Card className="overflow-hidden border-none bg-[#0E2C49] text-white shadow-xl">
                                <CardContent className="p-5 md:p-6">
                                    <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                                        <div>
                                            <div className="mb-2 flex items-center gap-2">
                                                <span className={`h-2.5 w-2.5 rounded-full ${syncStatus?.status === 'syncing' ? 'animate-pulse bg-amber-400' : 'bg-emerald-400'}`} />
                                                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-200">Anuncios ao Vivo</span>
                                            </div>
                                            <h2 className="text-xl font-black md:text-2xl">Operacao em tempo real</h2>
                                            <p className="mt-1 text-sm text-blue-100/75">Acompanhe o que ja foi puxado, investido e faturado hoje.</p>
                                        </div>
                                        <Badge className="w-fit border-white/20 bg-white/10 text-white hover:bg-white/10">
                                            {syncStatus?.status === 'syncing' ? 'Sincronizando agora' : 'Dados atualizados'}
                                        </Badge>
                                    </div>
                                    <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                        <div className="border-l-2 border-blue-300/60 pl-4">
                                            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200/70">Anuncios puxados</p>
                                            <p className="mt-1 text-2xl font-black">{liveListings.length}</p>
                                        </div>
                                        <div className="border-l-2 border-amber-300/60 pl-4">
                                            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200/70">Investido hoje</p>
                                            <p className="mt-1 text-2xl font-black">{formatCurrency(metricsData?.cost || 0)}</p>
                                        </div>
                                        <div className="border-l-2 border-emerald-300/60 pl-4">
                                            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200/70">Faturado hoje</p>
                                            <p className="mt-1 text-2xl font-black">{formatCurrency(metricsData?.revenue || 0)}</p>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>

                            {/* Overview Cards */}
                            <div className={`grid gap-4 ${tier === 'full' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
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
                                                {metricsData && typeof metricsData.cost === 'number' ? formatCurrency(metricsData.cost) : 'R$ 0,00'}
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
                                                {metricsData && typeof metricsData.revenue === 'number' ? formatCurrency(metricsData.revenue) : 'R$ 0,00'}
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
                                                    ESTOQUE
                                                </Badge>
                                            )}
                                        </div>
                                        <p className={`text-2xl font-black ${lowStockItems.length > 0 ? 'text-red-600' : 'text-slate-900'}`}>
                                            {lowStockItems.length}
                                        </p>
                                        <p className="text-xs font-medium text-slate-500 mt-0.5 whitespace-nowrap">Estoque Baixo (&lt; {stockThreshold})</p>
                                    </CardContent>
                                </Card>


                                {/* Pending Tasks - Only for Gestão (Full) or shifted if no tasks */}
                                {tier === 'full' && (
                                    <Card className="border-none shadow-md bg-white hover:shadow-lg transition-shadow">
                                        <CardContent className="p-5">
                                            <div className="flex items-center justify-between mb-3">
                                                <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${openTasks.length > 0 ? 'bg-orange-50' : 'bg-emerald-50'
                                                    }`}>
                                                    <ClipboardList className={`h-5 w-5 ${openTasks.length > 0 ? 'text-orange-600' : 'text-emerald-600'
                                                        }`} />
                                                </div>
                                                <Badge className="bg-slate-50 text-slate-500 border-none text-[10px] font-bold shadow-none">
                                                    {taskSummary?.total ?? tasks.length} total
                                                </Badge>
                                            </div>
                                            <p className={`text-2xl font-black ${openTasks.length > 0 ? 'text-orange-600' : 'text-emerald-700'
                                                }`}>
                                                {openTasks.length}
                                            </p>
                                            <p className="text-xs font-medium text-slate-500 mt-0.5">Tarefas Pendentes</p>
                                        </CardContent>
                                    </Card>
                                )}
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
                                    <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
                                        {/* Robot Alerts */}
                                        <Card className="border-none shadow-md bg-white relative overflow-hidden">
                                            {tier === 'free' && (
                                                <UpgradeOverlay
                                                    count={robotAlerts.length}
                                                    message="Veja os alertas do robô"
                                                    onClick={() => { setUpgradeFeature('Alertas do Robô'); setShowUpgradeModal(true); }}
                                                />
                                            )}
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
                                                    robotAlerts.map((alert) => {
                                                        const messageLines = alert.message?.split('\n') || [];
                                                        const quickInfo = messageLines[0];

                                                        const product = pricingData?.listings?.find((l) => l.id === alert.mlb_id);

                                                        return (
                                                            <div
                                                                key={alert.id}
                                                                className="p-3 rounded-lg bg-blue-50/50 border border-blue-100/50 hover:bg-blue-100/80 hover:border-blue-200 transition-all cursor-pointer group"
                                                                onClick={() => setSelectedRobotAlert(alert)}
                                                            >
                                                                <div className="flex items-start gap-3">
                                                                    {product?.thumbnail && (
                                                                        <div className="h-10 w-10 rounded-lg overflow-hidden bg-white border border-blue-100 flex-shrink-0">
                                                                            <img
                                                                                src={product.thumbnail.replace('http://', 'https://')}
                                                                                alt=""
                                                                                className="h-full w-full object-contain"
                                                                            />
                                                                        </div>
                                                                    )}
                                                                    <div className="flex-1 min-w-0">
                                                                        <div className="flex items-center justify-between gap-2">
                                                                            <p className="text-[11px] font-bold text-blue-900 group-hover:text-blue-800 flex-1 truncate">{alert.title}</p>
                                                                            <ExternalLink className="h-3 w-3 text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                                                                        </div>
                                                                        <p className="text-[10px] font-medium text-blue-700 mt-0.5 line-clamp-2">{quickInfo}</p>
                                                                        <div className="flex items-center justify-between mt-2">
                                                                            <p className="text-[9px] text-blue-400 font-medium">
                                                                                {new Date(alert.created_at).toLocaleDateString()} {new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                            </p>
                                                                            {alert.mlb_id && (
                                                                                <span className="text-[9px] bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded font-bold">
                                                                                    {alert.mlb_id}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })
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
                                                            onClick={() => navigate(`/pricing?itemId=${item.id}`)}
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
                                            <Card className="border-none shadow-md bg-white relative overflow-hidden">
                                                {tier === 'free' && (
                                                    <UpgradeOverlay
                                                        count={pendingActions.length}
                                                        message="Veja as melhorias de qualidade"
                                                        onClick={() => { setUpgradeFeature('Alertas de Qualidade'); setShowUpgradeModal(true); }}
                                                    />
                                                )}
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
                                <div className={`grid grid-cols-2 ${tier === 'full' ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-3`}>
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
                                        className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-all shadow-sm"
                                        onClick={() => navigate('/metrics')}
                                    >
                                        <BarChart3 className="h-5 w-5" />
                                        <span className="text-xs font-bold">Métricas</span>
                                    </Button>

                                    {(tier === 'full' || role === 'cliente_white_label') && (
                                        <>
                                            <Button
                                                variant="outline"
                                                className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-all shadow-sm"
                                                onClick={() => navigate('/dashboard')}
                                            >
                                                <ClipboardList className="h-5 w-5" />
                                                <span className="text-xs font-bold">Tarefas</span>
                                            </Button>
                                            {role === 'cliente_white_label' ? (
                                                <Button
                                                    variant="outline"
                                                    className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-all shadow-sm"
                                                    onClick={() => navigate('/alertas')}
                                                >
                                                    <Bell className="h-5 w-5" />
                                                    <span className="text-xs font-bold">Alertas</span>
                                                </Button>
                                            ) : (
                                                tier === 'full' && (
                                                    <Button
                                                        variant="outline"
                                                        className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-all shadow-sm"
                                                        onClick={() => navigate('/planos')}
                                                    >
                                                        <Activity className="h-5 w-5" />
                                                        <span className="text-xs font-bold">Plano de Ação</span>
                                                    </Button>
                                                )
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* Quality Detail Modal */}
            <Dialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
                <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
                    {selectedItem && (
                        <>
                            <DialogHeader>
                                <div className="flex items-start gap-4">
                                    <div className="h-20 w-20 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex-shrink-0">
                                        <img
                                            src={selectedItem.thumbnail?.replace('http://', 'https://') || ''}
                                            alt=""
                                            className="h-full w-full object-contain"
                                        />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <DialogTitle className="text-base font-bold text-slate-900 leading-snug">
                                            {selectedItem.title}
                                        </DialogTitle>
                                        <div className="flex items-center gap-2 mt-2">
                                            <Badge className={`border-none text-[10px] font-black h-5 px-3 uppercase tracking-wider ${selectedItem.score < 40 ? 'bg-red-100 text-red-700' : selectedItem.score < 70 ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'}`}>
                                                Qualidade: {selectedItem.score}%
                                            </Badge>
                                        </div>
                                    </div>
                                </div>
                            </DialogHeader>

                            <div className="space-y-4 py-4">
                                {selectedItem.pendingBuckets.map((bucket: any, idx: number) => (
                                    <div key={idx} className="bg-slate-50 border border-slate-100 rounded-2xl overflow-hidden">
                                        <div className="px-4 py-2 border-b border-slate-100 bg-white">
                                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{bucketLabel(bucket.key)}</span>
                                        </div>
                                        <div className="p-4 space-y-4">
                                            {bucket.variables.map((v: any, vIdx: number) => (
                                                <div key={vIdx} className="space-y-2">
                                                    <div className="flex items-center gap-2">
                                                        <div className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                                                        <p className="text-xs font-bold text-slate-700">{v.title}</p>
                                                    </div>

                                                    {v.rules && v.rules.length > 0 ? (
                                                        <div className="grid gap-2 ml-3">
                                                            {v.rules.map((r: any) => (
                                                                <div key={r.key} className="flex items-start justify-between gap-4 p-2.5 rounded-xl bg-orange-50/50 border border-orange-100">
                                                                    <div className="min-w-0">
                                                                        <p className="text-[11px] font-medium text-orange-800 leading-snug">{r.description || r.label}</p>
                                                                    </div>
                                                                    {r.link && (
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="sm"
                                                                            className="h-7 w-7 hover:bg-orange-100 transition-colors p-0 text-orange-600 shrink-0"
                                                                            onClick={() => window.open(r.link, '_blank')}
                                                                        >
                                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="ml-3 p-2.5 rounded-xl bg-slate-100/50 border border-slate-200/50">
                                                            <p className="text-[11px] text-slate-500 italic">Melhoria sugerida pelo Mercado Livre para aumentar a visibilidade.</p>
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            {/* Robot Alert Detail Modal */}
            <Dialog open={!!selectedRobotAlert} onOpenChange={(open) => !open && setSelectedRobotAlert(null)}>
                <DialogContent className="max-w-lg">
                    {selectedRobotAlert && (() => {
                        const product = pricingData?.listings?.find((l) => l.id === selectedRobotAlert.mlb_id);
                        const messageLines = selectedRobotAlert.message?.split('\n') || [];

                        return (
                            <>
                                <DialogHeader>
                                    <div className="flex items-center gap-3 mb-2">
                                        <div className="bg-blue-100 p-2 rounded-xl">
                                            <Activity className="h-5 w-5 text-blue-600" />
                                        </div>
                                        <div>
                                            <DialogTitle className="text-base font-bold text-slate-900">
                                                {selectedRobotAlert.title}
                                            </DialogTitle>
                                            <p className="text-[11px] text-slate-500 font-medium">
                                                Identificado em {new Date(selectedRobotAlert.created_at).toLocaleDateString()} às {new Date(selectedRobotAlert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </p>
                                        </div>
                                    </div>
                                </DialogHeader>

                                <div className="space-y-4 py-1">
                                    {product && (
                                        <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 border border-slate-100">
                                            <div className="h-12 w-12 rounded-lg overflow-hidden bg-white border border-slate-200 flex-shrink-0">
                                                <img
                                                    src={product.thumbnail?.replace('http://', 'https://') || ''}
                                                    alt=""
                                                    className="h-full w-full object-contain"
                                                />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[11px] font-bold text-slate-800 line-clamp-1 leading-tight">{product.title}</p>
                                                <p className="text-[9px] text-slate-500 mt-0.5 font-mono uppercase tracking-wider">{product.id}</p>
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">Diagnóstico do Robô</h4>
                                        <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-4 space-y-3">
                                            {messageLines.map((line: string, i: number) => {
                                                if (!line.trim()) return null;
                                                const isHeader = i === 0;
                                                const isPriceInfo = line.includes('Preço');
                                                const isAction = line.includes('Atenção') || line.includes('Verifique') || line.includes('Considere');

                                                return (
                                                    <p
                                                        key={i}
                                                        className={`text-xs leading-normal ${isHeader ? 'font-bold text-blue-900 border-b border-blue-100 pb-2' :
                                                            isAction ? 'text-blue-800 font-semibold bg-blue-100/50 -mx-1.5 px-1.5 py-1 rounded-lg' :
                                                                isPriceInfo ? 'text-blue-700 font-medium' :
                                                                    'text-blue-700/80'
                                                            }`}
                                                    >
                                                        {line}
                                                    </p>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <div className="flex flex-col gap-2 pt-1">
                                        <div className="flex gap-3">
                                            <Button
                                                className="flex-1 bg-primary hover:bg-primary-dark text-white font-bold h-10 text-xs"
                                                onClick={() => {
                                                    navigate(`/pricing?itemId=${selectedRobotAlert.mlb_id}`);
                                                    setSelectedRobotAlert(null);
                                                }}
                                            >
                                                Ir para Meus Anúncios
                                            </Button>
                                            <Button
                                                variant="outline"
                                                className="flex-1 font-bold h-10 border-slate-200 text-slate-600 text-xs"
                                                onClick={() => setSelectedRobotAlert(null)}
                                            >
                                                Entendi
                                            </Button>
                                        </div>
                                        <Button
                                            variant="outline"
                                            className="w-full font-bold h-10 border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:border-emerald-300 text-xs gap-2"
                                            disabled={dismissingAlert}
                                            onClick={async () => {
                                                try {
                                                    setDismissingAlert(true);
                                                    await markAlertAsRead(selectedRobotAlert.id);
                                                    toast({
                                                        title: "Alerta concluído",
                                                        description: "O alerta foi marcado como concluído e não aparecerá mais.",
                                                    });
                                                    setSelectedRobotAlert(null);
                                                } catch (err) {
                                                    toast({
                                                        title: "Erro",
                                                        description: "Não foi possível concluir o alerta. Tente novamente.",
                                                        variant: "destructive",
                                                    });
                                                } finally {
                                                    setDismissingAlert(false);
                                                }
                                            }}
                                        >
                                            {dismissingAlert ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <CheckCircle2 className="h-4 w-4" />
                                            )}
                                            {dismissingAlert ? 'Concluindo...' : 'Marcar como Concluído'}
                                        </Button>
                                    </div>
                                </div>
                            </>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            <UpgradeModal
                open={showUpgradeModal}
                onClose={() => setShowUpgradeModal(false)}
                feature={upgradeFeature}
            />
        </>
    );
}