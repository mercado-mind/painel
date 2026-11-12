import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { usePricingCache } from "@/hooks/usePricingCache";
import { useDashboardCache } from "@/hooks/useDashboardCache";
import { useQualityCache, PendingAction, PendingBucket, PendingVariable } from "@/hooks/useQualityCache";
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
    ExternalLink, Bell, Bot
} from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { UpgradeOverlay, UpgradeModal } from "@/components/UpgradePrompt";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { OnboardingQualificationModal } from "@/components/OnboardingQualificationModal";
import { useRobotDailyTasks } from "@/hooks/useRobotDailyTasks";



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

    // Quality alerts — items with pending improvements (using cache)
    const { data: pendingActions = [], isLoading: qualityLoading, refetch: refetchQuality } = useQualityCache(
        user?.id || null,
        role,
        pricingData?.listings || [],
        pricingData?.linkedOwnerId || null,
        isConnected && isCliente(role)
    );

    // Publicidade: tarefas diárias do robô (data === null quando a conta não é de Publicidade)
    const { data: robotDaily, isLoading: robotLoading, isError: robotError, refetch: refetchRobot, enabled: robotEnabled } = useRobotDailyTasks();
    // Só para o cliente (a aba Alertas é do cliente); some se a conta não é de Publicidade ou se deu erro.
    const showRobotCard = robotEnabled && isCliente(role) && robotDaily !== null && !robotError;

    // Dialog state for quality detail
    const [selectedItem, setSelectedItem] = useState<PendingAction | null>(null);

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
                ...(robotEnabled ? [refetchRobot()] : [])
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
                            {/* Overview Cards */}
                            <div className={`grid gap-4 grid-cols-1 sm:grid-cols-2 ${({ 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5' } as Record<number, string>)[3 + (tier === 'full' ? 1 : 0) + (showRobotCard ? 1 : 0)]}`}>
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

                                {/* Publicidade: tarefas diárias do robô */}
                                {showRobotCard && (
                                    <Card role="button" tabIndex={0} onClick={() => navigate('/alertas')} onKeyDown={(e) => { if (e.key === 'Enter') navigate('/alertas'); }}
                                        className={`cursor-pointer border-none shadow-md hover:shadow-lg transition-shadow ${(robotDaily?.open ?? 0) > 0 ? 'bg-blue-50/50' : 'bg-white'}`}>
                                        <CardContent className="p-5">
                                            <div className="flex items-center justify-between mb-3">
                                                <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${(robotDaily?.open ?? 0) > 0 ? 'bg-blue-100' : 'bg-emerald-50'}`}>
                                                    <Bot className={`h-5 w-5 ${(robotDaily?.open ?? 0) > 0 ? 'text-blue-700' : 'text-emerald-600'}`} />
                                                </div>
                                                <Badge className="bg-blue-50 text-blue-700 border-none text-[10px] font-bold shadow-none">
                                                    {robotDaily?.robotActive === false ? 'ROBÔ DESLIGADO' : 'ROBÔ'}
                                                </Badge>
                                            </div>
                                            {robotLoading ? (
                                                <Loader2 className="h-5 w-5 animate-spin text-slate-300 my-1" />
                                            ) : (
                                                <p className={`text-2xl font-black ${(robotDaily?.open ?? 0) > 0 ? 'text-blue-800' : 'text-slate-900'}`}>{robotDaily?.open ?? 0}</p>
                                            )}
                                            <p className="text-xs font-medium text-slate-500 mt-0.5">Tarefas diárias</p>
                                        </CardContent>
                                    </Card>
                                )}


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
                                    <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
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
                                <div className={`grid grid-cols-2 ${({ 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' } as Record<number, string>)[2 + ((tier === 'full' || role === 'cliente_white_label') ? 1 : 0) + (showRobotCard ? 1 : 0)]} gap-3`}>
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
                                        <Button
                                            variant="outline"
                                            className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-all shadow-sm"
                                            onClick={() => navigate('/dashboard')}
                                        >
                                            <ClipboardList className="h-5 w-5" />
                                            <span className="text-xs font-bold">Tarefas</span>
                                        </Button>
                                    )}
                                    {showRobotCard && (
                                        <Button
                                            variant="outline"
                                            className="h-auto py-4 flex flex-col items-center gap-2 bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-all shadow-sm"
                                            onClick={() => navigate('/alertas')}
                                        >
                                            <Bell className="h-5 w-5" />
                                            <span className="text-xs font-bold">Alertas</span>
                                        </Button>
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

            <UpgradeModal
                open={showUpgradeModal}
                onClose={() => setShowUpgradeModal(false)}
                feature={upgradeFeature}
            />
        </>
    );
}
