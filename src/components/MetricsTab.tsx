import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Legend,
    AreaChart,
    Area
} from "recharts";
import { getMLMetrics, MLMetricsData, MLAd, getMLAdsMetrics } from "@/services/metricsService";
import { useRangeMetricsCache, useAdsMetricsCache, usePlanKpisCache } from "@/hooks/useMetricsCache";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { useAuth } from "@/hooks/useAuth";
import { apiGet } from "@/lib/api";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
    DollarSign,
    TrendingUp,
    MousePointer2,
    Eye,
    BarChart3,
    ArrowUpRight,
    Loader2,
    Calendar,
    Target,
    ShoppingBag,
    Check,
    ChevronLeft,
    ExternalLink,
    HelpCircle,
    ChevronDown,
    MoreVertical,
    AlertTriangle,
    CheckCircle2,
    FileText,
    AlertCircle
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";

interface PlanKpis {
    has_plan: boolean;
    plan_id?: string;
    month_year?: string;
    status?: string;
    kpis: {
        investimento_ads: number | null;
        roas_desejado: number | null;
        meta_faturamento: number | null;
    };
}

interface MetricsTabProps {
    ownerId?: string;
}

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";

const formatSaoPauloDate = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: SAO_PAULO_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(date);

const getRollingDateRange = (days: number) => {
    const end = new Date();
    end.setDate(end.getDate() - 1);
    const start = new Date(end);
    start.setDate(start.getDate() - Math.max(days - 1, 0));

    return {
        start: formatSaoPauloDate(start),
        end: formatSaoPauloDate(end)
    };
};

export function MetricsTab({ ownerId }: MetricsTabProps) {
    const { role } = useAuth();
    const canOpenCampaign = role === "funcionario";
    const lastConsolidatedDate = getRollingDateRange(1).end;
    const [selectedPeriod, setSelectedPeriod] = useState("30");
    const [dateRange, setDateRange] = useState(() => getRollingDateRange(30));

    const [selectedCampaign, setSelectedCampaign] = useState<string | null>(null);

    useEffect(() => {
        if (!canOpenCampaign) setSelectedCampaign(null);
    }, [canOpenCampaign]);

    // Check if account is actually connected
    const { data: accountsData } = useMLAccounts();
    const currentAccount = accountsData?.accounts?.find(a => a.owner_id === ownerId);
    const isConnected = !!(currentAccount?.ml_user_id) && (currentAccount?.refresh_fail_count || 0) < 3;
    const needsReconnect = !!(currentAccount?.ml_user_id) && (currentAccount?.refresh_fail_count || 0) >= 3;
    const neverConnected = !currentAccount?.ml_user_id;
    const isSaasClient = currentAccount?.role === 'cliente_saas';

    // Using new Cache Hooks
    const { data, isLoading, isFetching, refetch: refetchMetrics } = useRangeMetricsCache(
        dateRange.start,
        dateRange.end,
        ownerId || null,
        !!ownerId && ownerId !== "todos" && isConnected
    );
    const loading = isLoading || (isFetching && !data);

    const { data: ads = [], isLoading: loadingAds } = useAdsMetricsCache(
        dateRange.start,
        dateRange.end,
        ownerId || null,
        selectedCampaign,
        canOpenCampaign && !!ownerId && !!selectedCampaign && isConnected
    );

    const { data: planKpis = null } = usePlanKpisCache(
        ownerId || null,
        !!ownerId && ownerId !== "todos" && isConnected && !isSaasClient
    );

    // Removed manual fetchMetrics, React Query handles it via keys

    const handlePeriodChange = (days: string) => {
        setSelectedPeriod(days);
        if (days !== 'custom') {
            const daysNum = parseInt(days);
            setDateRange(getRollingDateRange(daysNum));
            // fetchMetrics will trigger via React Query Key change
        }
    };

    const getPeriodDatesLabel = (days: number) => {
        const end = new Date();
        end.setDate(end.getDate() - 1); // Último dia consolidado (D-1)
        const start = new Date(end);
        start.setDate(start.getDate() - Math.max(days - 1, 0));

        const format = (d: Date) => d.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        }).replace('.', '');

        return `${format(start)} - ${format(end)}`;
    };

    const handleCustomDateChange = (type: 'start' | 'end', value: string) => {
        if (value > lastConsolidatedDate) {
            toast.error("Selecione no máximo o dia de ontem.");
            return;
        }
        const newRange = { ...dateRange, [type]: value };

        // Validate max 90 days
        if (newRange.start && newRange.end) {
            const start = new Date(newRange.start);
            const end = new Date(newRange.end);
            const diffTime = Math.abs(end.getTime() - start.getTime());
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            if (diffDays > 90) {
                toast.error("O período máximo para filtro personalizado é de 90 dias.");
                return;
            }
            if (newRange.start > newRange.end) {
                toast.error("A data inicial deve ser anterior à data final.");
                return;
            }
        }

        setDateRange(newRange);
    };

    const handleCampaignClick = (campaignId: string) => {
        if (!canOpenCampaign) return;
        setSelectedCampaign(campaignId);
        // Ads will be fetched automatically by hook when campaignId changes
    };

    const calculateTACOS = (ad: MLAd) => {
        const cost = ad.metrics.cost;
        const organicRevenue = ad.metrics.organic_units_amount || 0;
        const adsRevenue = ad.metrics.total_amount || 0;
        const totalRevenue = organicRevenue + adsRevenue;

        if (totalRevenue <= 0) return 0;
        return (cost / totalRevenue) * 100;
    };


    // Removed redundant useEffects as React Query handles the fetching logic based on inputs

    // Função para calcular KPIs proporcionais ao período selecionado
    const getScaledKpis = () => {
        if (!planKpis?.has_plan || !planKpis.month_year) return null;

        const start = new Date(dateRange.start + 'T00:00:00');
        const end = new Date(dateRange.end + 'T23:59:59');

        // 1. Verificar se start e end estão no mesmo mês e ano
        const startMonth = start.getMonth() + 1;
        const startYear = start.getFullYear();
        const endMonth = end.getMonth() + 1;
        const endYear = end.getFullYear();

        if (startMonth !== endMonth || startYear !== endYear) {
            return null; // Período cruza meses ou anos
        }

        // 2. Verificar se o mês do filtro coincide com o mês do plano
        const filterMonthYear = `${String(startMonth).padStart(2, '0')}/${startYear}`;
        if (filterMonthYear !== planKpis.month_year) {
            return null; // Mês diferente do plano atual carregado
        }

        // 3. Calcular dias totais no mês e dias selecionados
        const totalDaysInMonth = new Date(startYear, startMonth, 0).getDate();
        const diffTime = Math.abs(end.getTime() - start.getTime());
        const selectedDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        // 4. Escalar KPIs lineares (Faturamento e Investimento)
        // ROAS é uma taxa, não escala por tempo
        const scaleFactor = selectedDays / totalDaysInMonth;

        return {
            is_scaled: selectedDays < totalDaysInMonth,
            days: selectedDays,
            total_days: totalDaysInMonth,
            kpis: {
                meta_faturamento: planKpis.kpis.meta_faturamento ? planKpis.kpis.meta_faturamento * scaleFactor : null,
                investimento_ads: planKpis.kpis.investimento_ads ? planKpis.kpis.investimento_ads * scaleFactor : null,
                roas_desejado: planKpis.kpis.roas_desejado // ROAS mantém o alvo fixo
            }
        };
    };

    const scaledPlan = getScaledKpis();

    const formatCurrency = (value: number) => {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        }).format(value);
    };

    const formatPercent = (value: number) => {
        return `${value.toFixed(2)}%`;
    };

    // Helper para calcular indicador visual de progresso do plano
    const getPlanIndicator = (actual: number, planned: number | null, type: 'cost' | 'roas' | 'faturamento') => {
        if (planned === null || planned === 0) return null;
        const percent = (actual / planned) * 100;

        if (type === 'cost') {
            // Para investimento: >100% = alerta (gastou demais), 85-100% = atenção, <85% = ok
            let color = 'bg-emerald-500';
            let textColor = 'text-emerald-600';
            let icon = <CheckCircle2 className="h-3 w-3" />;
            let label = 'Dentro do plano';

            if (percent >= 100) {
                color = 'bg-red-500';
                textColor = 'text-red-600';
                icon = <AlertTriangle className="h-3 w-3" />;
                label = 'Acima do planejado';
            } else if (percent >= 85) {
                color = 'bg-amber-500';
                textColor = 'text-amber-600';
                icon = <AlertTriangle className="h-3 w-3" />;
                label = 'Próximo do limite';
            }

            return { percent: Math.min(percent, 100), color, textColor, icon, label };
        } else {
            // Para ROAS e Faturamento: >100% = ótimo (superou meta), 70-100% = atenção, <70% = alerta
            let color = 'bg-red-500';
            let textColor = 'text-red-600';
            let icon = <AlertTriangle className="h-3 w-3" />;
            let label = type === 'roas' ? 'Abaixo da meta' : 'Abaixo do faturamento';

            if (percent >= 100) {
                color = 'bg-emerald-500';
                textColor = 'text-emerald-600';
                icon = <CheckCircle2 className="h-3 w-3" />;
                label = type === 'roas' ? 'Meta atingida' : 'Faturamento atingido';
            } else if (percent >= 70) {
                color = 'bg-amber-500';
                textColor = 'text-amber-600';
                icon = <AlertTriangle className="h-3 w-3" />;
                label = type === 'roas' ? 'Próximo da meta' : 'Próximo do faturamento';
            }

            return { percent: Math.min(percent, 100), color, textColor, icon, label };
        }
    };

    if (!ownerId || ownerId === "" || ownerId === "todos") {
        return (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
                <BarChart3 className="h-16 w-16 text-muted-foreground/20" />
                <div className="space-y-2">
                    <h3 className="text-xl font-semibold">Seleção Necessária</h3>
                    <p className="text-muted-foreground max-w-xs">
                        Por favor, selecione um cliente específico no topo da página para visualizar as métricas do Mercado Livre.
                    </p>
                </div>
            </div>
        );
    }



    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            {needsReconnect && (
                <div className="bg-orange-50 border-orange-200 text-orange-800 p-4 rounded-2xl border mb-6 flex flex-col md:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <AlertCircle className="h-6 w-6 text-orange-600" />
                        <div>
                            <h3 className="font-black text-xs uppercase tracking-widest">Atenção: Integração Expirada</h3>
                            <p className="text-sm font-medium mt-1">Perdemos o acesso à sua conta do Mercado Livre. As métricas não poderão ser carregadas até que você reconecte sua conta.</p>
                        </div>
                    </div>
                    <Button
                        onClick={() => window.location.href = '/autorizar-ml'}
                        className="bg-orange-600 hover:bg-orange-700 text-white font-bold whitespace-nowrap"
                    >
                        Reconectar Conta
                    </Button>
                </div>
            )}

            {neverConnected && (
                <div className="bg-blue-50 border-blue-200 text-blue-800 p-4 rounded-2xl border mb-6 flex flex-col md:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <AlertCircle className="h-6 w-6 text-blue-600" />
                        <div>
                            <h3 className="font-black text-xs uppercase tracking-widest">Conecte sua Conta</h3>
                            <p className="text-sm font-medium mt-1">Parece que você ainda não vinculou seu Mercado Livre. Conecte agora para visualizar suas métricas!</p>
                        </div>
                    </div>
                    <Button
                        onClick={() => window.location.href = '/autorizar-ml'}
                        className="bg-primary hover:bg-primary-dark text-white font-bold whitespace-nowrap"
                    >
                        Vincular Mercado Livre
                    </Button>
                </div>
            )}

            {/* Header / Date Filter */}
            <div className="rounded-xl border bg-card text-card-foreground shadow-sm p-4">
                <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                        <Calendar className="h-5 w-5 text-primary" />
                        <h2 className="text-lg font-semibold">Período de Análise</h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" className="justify-start text-left font-normal w-[280px] h-12">
                                    <div className="flex flex-col items-start overflow-hidden">
                                        <span className="text-xs text-muted-foreground">Período selecionado</span>
                                        <span className="font-medium truncate">
                                            {selectedPeriod === 'custom' ? 'Personalizado' : `Últimos ${selectedPeriod} dias`}
                                        </span>
                                    </div>
                                    <ChevronDown className="ml-auto h-4 w-4 opacity-50" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-[300px] p-0" align="end">
                                <div className="flex flex-col">
                                    {[90, 60, 30, 15, 7].map((days) => (
                                        <button
                                            key={days}
                                            onClick={() => handlePeriodChange(days.toString())}
                                            className={`flex flex-col items-start px-4 py-3 hover:bg-accent transition-colors border-l-4 text-left ${selectedPeriod === days.toString() ? "border-primary bg-primary/5" : "border-transparent"
                                                }`}
                                        >
                                            <div className="flex items-center justify-between w-full">
                                                <span className={`text-base font-medium ${selectedPeriod === days.toString() ? "text-primary" : ""}`}>
                                                    últimos {days} dias
                                                </span>
                                                {selectedPeriod === days.toString() && <Check className="h-4 w-4 text-primary" />}
                                            </div>
                                            <span className="text-sm text-muted-foreground mt-0.5">
                                                {getPeriodDatesLabel(days)}
                                            </span>
                                        </button>
                                    ))}
                                    <button
                                        onClick={() => setSelectedPeriod('custom')}
                                        className={`flex flex-col items-start px-4 py-3 hover:bg-accent transition-colors border-l-4 text-left ${selectedPeriod === 'custom' ? "border-primary bg-primary/5" : "border-transparent"
                                            }`}
                                    >
                                        <div className="flex items-center justify-between w-full">
                                            <span className={`text-base font-medium ${selectedPeriod === 'custom' ? "text-primary" : ""}`}>
                                                Personalizado
                                            </span>
                                            {selectedPeriod === 'custom' && <Check className="h-4 w-4 text-primary" />}
                                        </div>
                                        <span className="text-sm text-muted-foreground mt-0.5">
                                            Escolha o intervalo de datas
                                        </span>
                                    </button>
                                </div>
                            </PopoverContent>
                        </Popover>

                        {selectedPeriod === 'custom' && (
                            <div className="flex items-center gap-2 animate-in fade-in slide-in-from-right-4">
                                <Input
                                    type="date"
                                    className="w-[140px]"
                                    max={lastConsolidatedDate}
                                    value={dateRange.start}
                                    onChange={(e) => handleCustomDateChange('start', e.target.value)}
                                />
                                <span className="text-muted-foreground">até</span>
                                <Input
                                    type="date"
                                    className="w-[140px]"
                                    max={lastConsolidatedDate}
                                    value={dateRange.end}
                                    onChange={(e) => handleCustomDateChange('end', e.target.value)}
                                />
                                <Button onClick={() => refetchMetrics()} disabled={loading} size="sm">
                                    <ArrowUpRight className="h-4 w-4" />
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Global Summary Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                        <Card key={i} className="bg-card shadow-sm">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <Skeleton className="h-4 w-24" />
                                <Skeleton className="h-4 w-4 rounded-full" />
                            </CardHeader>
                            <CardContent>
                                <Skeleton className="h-8 w-32 mb-2" />
                                <Skeleton className="h-3 w-48" />
                            </CardContent>
                        </Card>
                    ))
                ) : data && (
                    <>
                        <Card className="bg-gradient-to-br from-white to-blue-50/50 border-blue-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">Vendas Totais (Ads)</CardTitle>
                                <DollarSign className="h-4 w-4 text-blue-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-blue-900">{formatCurrency(data.summary.total_amount)}</div>
                                <div className="flex items-center mt-1 text-xs text-blue-600">
                                    <ShoppingBag className="h-3 w-3 mr-1" />
                                    <span>{data.summary.units_quantity} unidades vendidas</span>
                                </div>
                                {scaledPlan && scaledPlan.kpis.meta_faturamento !== null && (() => {
                                    const indicator = getPlanIndicator(data.summary.total_amount, scaledPlan.kpis.meta_faturamento, 'faturamento');
                                    if (!indicator) return null;
                                    return (
                                        <div className="mt-3 pt-2 border-t border-blue-100/50 space-y-1.5">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className={`flex items-center gap-1 font-medium ${indicator.textColor}`}>
                                                    {indicator.icon}
                                                    {indicator.label}
                                                </span>
                                                <span className="text-muted-foreground">
                                                    {formatCurrency(data.summary.total_amount)} / {formatCurrency(scaledPlan.kpis.meta_faturamento!)}
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full bg-blue-100 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-500 ${indicator.color}`}
                                                    style={{ width: `${indicator.percent}%` }}
                                                />
                                            </div>
                                            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                                <p className="flex items-center gap-1">
                                                    <FileText className="h-2.5 w-2.5" />
                                                    Meta {planKpis!.month_year}
                                                </p>
                                                {scaledPlan.is_scaled && (
                                                    <span className="bg-blue-50 px-1 rounded border border-blue-100 italic">
                                                        Meta {scaledPlan.days}d proporcional
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </CardContent>
                        </Card>

                        <Card className="bg-gradient-to-br from-white to-orange-50/50 border-orange-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">Investimento</CardTitle>
                                <TrendingUp className="h-4 w-4 text-orange-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-orange-900">{formatCurrency(data.summary.cost)}</div>
                                <div className="flex items-center mt-1 text-xs text-orange-600">
                                    <Target className="h-3 w-3 mr-1" />
                                    <span>ACOS: {Number(data.summary.cost > 0 ? (data.summary.cost / data.summary.total_amount) * 100 : 0).toFixed(2)}%</span>
                                </div>
                                {scaledPlan && scaledPlan.kpis.investimento_ads !== null && (() => {
                                    const indicator = getPlanIndicator(data.summary.cost, scaledPlan.kpis.investimento_ads, 'cost');
                                    if (!indicator) return null;
                                    return (
                                        <div className="mt-3 pt-2 border-t border-orange-100/50 space-y-1.5">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className={`flex items-center gap-1 font-medium ${indicator.textColor}`}>
                                                    {indicator.icon}
                                                    {indicator.label}
                                                </span>
                                                <span className="text-muted-foreground">
                                                    {formatCurrency(data.summary.cost)} / {formatCurrency(scaledPlan.kpis.investimento_ads!)}
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full bg-orange-100 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-500 ${indicator.color}`}
                                                    style={{ width: `${indicator.percent}%` }}
                                                />
                                            </div>
                                            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                                <p className="flex items-center gap-1">
                                                    <FileText className="h-2.5 w-2.5" />
                                                    Plano {planKpis!.month_year}
                                                </p>
                                                {scaledPlan.is_scaled && (
                                                    <span className="bg-orange-50 px-1 rounded border border-orange-100 italic">
                                                        Meta {scaledPlan.days}d proporcional
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </CardContent>
                        </Card>

                        <Card className="bg-gradient-to-br from-white to-purple-50/50 border-purple-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">ROAS</CardTitle>
                                <BarChart3 className="h-4 w-4 text-purple-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-purple-900">{Number(data.summary.roas).toFixed(2)}x</div>
                                <div className="flex items-center mt-1 text-xs text-purple-600">
                                    <span>Retorno sobre Ads</span>
                                </div>
                                {scaledPlan && scaledPlan.kpis.roas_desejado !== null && (() => {
                                    const actualRoas = Number(data.summary.roas);
                                    const indicator = getPlanIndicator(actualRoas, scaledPlan.kpis.roas_desejado, 'roas');
                                    if (!indicator) return null;
                                    return (
                                        <div className="mt-3 pt-2 border-t border-purple-100/50 space-y-1.5">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className={`flex items-center gap-1 font-medium ${indicator.textColor}`}>
                                                    {indicator.icon}
                                                    {indicator.label}
                                                </span>
                                                <span className="text-muted-foreground">
                                                    {actualRoas.toFixed(2)}x / {scaledPlan.kpis.roas_desejado!.toFixed(2)}x
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full bg-purple-100 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-500 ${indicator.color}`}
                                                    style={{ width: `${indicator.percent}%` }}
                                                />
                                            </div>
                                            <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                                                <FileText className="h-2.5 w-2.5" />
                                                Alvo {planKpis!.month_year}
                                            </p>
                                        </div>
                                    );
                                })()}
                            </CardContent>
                        </Card>

                        <Card className="bg-gradient-to-br from-white to-emerald-50/50 border-emerald-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">Alcance & Cliques</CardTitle>
                                <Eye className="h-4 w-4 text-emerald-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-emerald-900">{data.summary.clicks.toLocaleString()}</div>
                                <div className="flex items-center mt-1 text-xs text-emerald-600">
                                    <MousePointer2 className="h-3 w-3 mr-1" />
                                    <span>{data.summary.prints.toLocaleString()} impressões (CTR {Number(data.summary.ctr).toFixed(2)}%)</span>
                                </div>
                            </CardContent>
                        </Card>
                    </>
                )}
            </div>

            {/* Account Summary Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                        <Card key={i} className="bg-card shadow-sm">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <Skeleton className="h-4 w-28" />
                                <Skeleton className="h-4 w-4 rounded-full" />
                            </CardHeader>
                            <CardContent>
                                <Skeleton className="h-8 w-36 mb-2" />
                                <Skeleton className="h-3 w-40" />
                            </CardContent>
                        </Card>
                    ))
                ) : data && (
                    <>
                        <Card className="bg-gradient-to-br from-white to-sky-50/50 border-sky-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">Faturamento Total</CardTitle>
                                <DollarSign className="h-4 w-4 text-sky-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-sky-900">{formatCurrency(data.commerce_summary?.revenue ?? 0)}</div>
                                <div className="flex items-center mt-1 text-xs text-sky-600">
                                    <ShoppingBag className="h-3 w-3 mr-1" />
                                    <span>{(data.commerce_summary?.orders ?? 0).toLocaleString('pt-BR')} pedidos no período</span>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="bg-gradient-to-br from-white to-teal-50/50 border-teal-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">Conversão</CardTitle>
                                <Target className="h-4 w-4 text-teal-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-teal-900">{Number(data.commerce_summary?.conversion_rate ?? 0).toFixed(2)}%</div>
                                <div className="flex items-center mt-1 text-xs text-teal-600">
                                    <span>Pedidos ÷ visitas</span>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="bg-gradient-to-br from-white to-cyan-50/50 border-cyan-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">Visitas</CardTitle>
                                <Eye className="h-4 w-4 text-cyan-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-cyan-900">{(data.commerce_summary?.visits ?? 0).toLocaleString('pt-BR')}</div>
                                <div className="flex items-center mt-1 text-xs text-cyan-600">
                                    <span>Visitas totais no período</span>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="bg-gradient-to-br from-white to-rose-50/50 border-rose-100 shadow-sm hover:shadow-md transition-all">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">Vendas Canceladas</CardTitle>
                                <AlertTriangle className="h-4 w-4 text-rose-600" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-rose-900">
                                    {(data.commerce_summary?.cancelled_orders ?? 0).toLocaleString('pt-BR')}
                                </div>
                                <div className="flex items-center mt-1 text-xs text-rose-600">
                                    <span>{formatCurrency(data.commerce_summary?.cancelled_revenue ?? 0)} em vendas canceladas</span>
                                </div>
                            </CardContent>
                        </Card>
                    </>
                )}
            </div>

            {/* Net Amount Highlight */}
            {loading ? (
                <Card className="overflow-hidden border-emerald-100 bg-gradient-to-r from-emerald-50 via-white to-teal-50 shadow-sm">
                    <CardContent className="flex items-center justify-between gap-4 p-6">
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-64" />
                            <Skeleton className="h-9 w-44" />
                            <Skeleton className="h-3 w-80 max-w-full" />
                        </div>
                        <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
                    </CardContent>
                </Card>
            ) : data && (
                <Card className="overflow-hidden border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-teal-50 shadow-sm">
                    <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
                        <div>
                            <p className="text-sm font-semibold text-emerald-700">
                                Você recebeu:
                            </p>
                            <div className="mt-1 text-3xl font-black tracking-tight text-emerald-950">
                                {formatCurrency(data.commerce_summary?.net_receivable ?? 0)}
                            </div>
                            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                                Valor líquido recebido após as tarifas e os investimentos do período selecionado.
                            </p>
                        </div>
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                            <DollarSign className="h-6 w-6" />
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Chart Section */}
            <Card className="shadow-sm">
                <CardHeader>
                    <CardTitle>Desempenho Diário</CardTitle>
                    <CardDescription>Comparativo de Vendas vs Investimento no período</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="h-[400px] w-full">
                        {loading ? (
                            <div className="w-full h-full flex flex-col gap-4 p-4">
                                <div className="flex justify-between items-end h-full gap-2">
                                    {Array.from({ length: 12 }).map((_, i) => (
                                        <Skeleton
                                            key={i}
                                            className="w-full bg-muted/40 rounded-t-sm"
                                            style={{ height: `${Math.random() * 60 + 20}%` }}
                                        />
                                    ))}
                                </div>
                                <div className="flex justify-between">
                                    {Array.from({ length: 12 }).map((_, i) => (
                                        <Skeleton key={i} className="h-3 w-8" />
                                    ))}
                                </div>
                            </div>
                        ) : data && data.daily_data && data.daily_data.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={data.daily_data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.1} />
                                            <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                                        </linearGradient>
                                        <linearGradient id="colorCost" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#f97316" stopOpacity={0.1} />
                                            <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                                    <XAxis
                                        dataKey="date"
                                        fontSize={12}
                                        tickLine={false}
                                        axisLine={false}
                                        tickFormatter={(value) => {
                                            const date = new Date(value + 'T12:00:00'); // Fix TZ
                                            return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                                        }}
                                    />
                                    <YAxis fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `R$${value}`} />
                                    <Tooltip
                                        formatter={(value: number) => formatCurrency(value)}
                                        labelFormatter={(label) => new Date(label + 'T12:00:00').toLocaleDateString('pt-BR')}
                                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                                    />
                                    <Legend verticalAlign="top" height={36} />
                                    <Area
                                        type="monotone"
                                        dataKey="total_amount"
                                        name="Vendas (Ads)"
                                        stroke="#10b981"
                                        fillOpacity={1}
                                        fill="url(#colorSales)"
                                        strokeWidth={2}
                                    />
                                    <Area
                                        type="monotone"
                                        dataKey="cost"
                                        name="Investimento"
                                        stroke="#f97316"
                                        fillOpacity={1}
                                        fill="url(#colorCost)"
                                        strokeWidth={2}
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-muted-foreground bg-slate-50 rounded-lg border-2 border-dashed">
                                <BarChart3 className="h-8 w-8 mb-2 opacity-50" />
                                <p>Dados gráficos indisponíveis para este período</p>
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Campaigns or Ads List */}
            <div>
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold flex items-center gap-2">
                        {selectedCampaign ? (
                            <>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setSelectedCampaign(null)}
                                    className="mr-2"
                                >
                                    <ChevronLeft className="h-4 w-4 mr-1" />
                                    Voltar
                                </Button>
                                Anúncios da Campanha
                            </>
                        ) : (
                            <>
                                <Target className="h-5 w-5 text-primary" />
                                Campanhas Ativas
                            </>
                        )}
                        {!loading && !loadingAds && data && (
                            <Badge variant="secondary" className="ml-2">
                                {selectedCampaign ? ads.length : data.campaigns.length}
                            </Badge>
                        )}
                        {(loading || loadingAds) && <Skeleton className="h-6 w-12 ml-2 rounded-full" />}
                    </h3>
                </div>

                {selectedCampaign ? (
                    <Card className="overflow-hidden border-none shadow-none bg-transparent">
                        {loadingAds ? (
                            <div className="space-y-4">
                                {Array.from({ length: 5 }).map((_, i) => (
                                    <Skeleton key={i} className="h-24 w-full rounded-lg" />
                                ))}
                            </div>
                        ) : ads.length > 0 ? (
                            <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                                <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
                                    <Table className="border-collapse min-w-[1200px]">
                                        <TableHeader className="bg-slate-50/80 border-b">
                                            <TableRow className="hover:bg-transparent">
                                                <TableHead className="w-[400px] text-slate-700 font-semibold border-r px-4 py-3">Produto</TableHead>
                                                <TableHead className="w-[120px] text-right text-slate-700 font-semibold border-r px-4 py-3">Impressões</TableHead>
                                                <TableHead className="w-[100px] text-right text-slate-700 font-semibold border-r px-4 py-3">ROAS</TableHead>
                                                <TableHead className="w-[100px] text-right text-slate-700 font-semibold border-r px-4 py-3">Cliques</TableHead>
                                                <TableHead className="w-[120px] text-right text-slate-700 font-semibold border-r px-4 py-3">CPC</TableHead>
                                                <TableHead className="w-[120px] text-right text-slate-700 font-semibold border-r px-4 py-3">Vendas</TableHead>
                                                <TableHead className="w-[150px] text-right text-slate-700 font-semibold border-r px-4 py-3">Receita Ads</TableHead>
                                                <TableHead className="w-[150px] text-right text-slate-700 font-semibold border-r px-4 py-3">Investimento</TableHead>
                                                <TableHead className="w-[120px] text-right text-slate-700 font-semibold border-r px-4 py-3 text-orange-600">ACOS</TableHead>
                                                <TableHead className="w-[120px] text-right text-slate-700 font-semibold px-4 py-3 text-emerald-600">TACOS</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {ads.map((ad) => (
                                                <TableRow key={ad.item_id} className="hover:bg-blue-50/30 transition-colors border-b last:border-0 group h-16">
                                                    <TableCell className="py-2 border-r px-4">
                                                        <div className="flex items-center gap-3">
                                                            {ad.thumbnail && (
                                                                <div className="shrink-0">
                                                                    <img
                                                                        src={ad.thumbnail}
                                                                        alt=""
                                                                        className="h-[48px] w-[48px] rounded border bg-white object-contain p-0.5"
                                                                    />
                                                                </div>
                                                            )}
                                                            <div className="flex flex-col min-w-0">
                                                                <span className="text-[10px] font-bold text-slate-400 mb-0.5">#{ad.item_id}</span>
                                                                <a
                                                                    href={ad.permalink}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="text-[13px] font-semibold text-slate-700 hover:text-blue-600 transition-colors leading-tight"
                                                                    title={ad.title}
                                                                >
                                                                    {ad.title}
                                                                </a>
                                                            </div>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 text-slate-600 font-medium whitespace-nowrap">
                                                        {ad.metrics.prints.toLocaleString()}
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 font-bold text-slate-900 whitespace-nowrap">
                                                        {ad.metrics.roas > 0 ? `${Number(ad.metrics.roas).toFixed(2)}x` : "-"}
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 font-medium text-blue-600 whitespace-nowrap">
                                                        {ad.metrics.clicks}
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 text-slate-600 font-medium whitespace-nowrap">
                                                        {formatCurrency(ad.metrics.cpc)}
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 whitespace-nowrap">
                                                        <div className="flex flex-col items-end">
                                                            <span className="font-bold text-slate-900">{ad.metrics.units_quantity}</span>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 font-bold text-slate-900 whitespace-nowrap">
                                                        <div className="flex flex-col items-end">
                                                            <span>{formatCurrency(ad.metrics.total_amount)}</span>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 font-bold text-slate-900 whitespace-nowrap">
                                                        {formatCurrency(ad.metrics.cost)}
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 text-orange-600 font-bold whitespace-nowrap">
                                                        {Number(ad.metrics.acos ?? (ad.metrics.total_amount > 0 ? (ad.metrics.cost / ad.metrics.total_amount) * 100 : 0)).toFixed(2)}%
                                                    </TableCell>
                                                    <TableCell className="text-right px-4 text-emerald-600 font-bold whitespace-nowrap">
                                                        {Number(ad.metrics.tacos ?? calculateTACOS(ad)).toFixed(2)}%
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>
                        ) : (
                            <div className="text-center py-12 bg-muted/30 rounded-lg border-2 border-dashed">
                                <p className="text-muted-foreground font-medium">Nenhum anúncio encontrado para esta campanha.</p>
                            </div>
                        )}
                    </Card>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {loading ? (
                            Array.from({ length: 6 }).map((_, i) => (
                                <Card key={i} className="overflow-hidden">
                                    <div className="h-1 bg-muted" />
                                    <CardHeader className="pb-2">
                                        <div className="flex justify-between items-start">
                                            <Skeleton className="h-5 w-32" />
                                            <Skeleton className="h-5 w-16 rounded-full" />
                                        </div>
                                        <Skeleton className="h-3 w-20 mt-1" />
                                    </CardHeader>
                                    <CardContent>
                                        <div className="grid grid-cols-2 gap-y-4 gap-x-2">
                                            {Array.from({ length: 4 }).map((_, j) => (
                                                <div key={j}>
                                                    <Skeleton className="h-3 w-16 mb-1" />
                                                    <Skeleton className="h-4 w-20" />
                                                </div>
                                            ))}
                                        </div>
                                        <div className="mt-4 pt-3 border-t flex justify-between">
                                            <Skeleton className="h-3 w-20" />
                                            <Skeleton className="h-3 w-24" />
                                        </div>
                                    </CardContent>
                                </Card>
                            ))
                        ) : data && data.campaigns.length > 0 ? (
                            data.campaigns.map((campaign) => (
                                <Card
                                    key={campaign.id}
                                    role={canOpenCampaign ? "button" : undefined}
                                    tabIndex={canOpenCampaign ? 0 : undefined}
                                    onClick={canOpenCampaign ? () => handleCampaignClick(campaign.id) : undefined}
                                    onKeyDown={canOpenCampaign ? (event) => {
                                        if (event.key === 'Enter' || event.key === ' ') {
                                            event.preventDefault();
                                            handleCampaignClick(campaign.id);
                                        }
                                    } : undefined}
                                    className={`overflow-hidden transition-all ${canOpenCampaign ? "hover:shadow-md hover:border-primary/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" : ""}`}
                                >
                                    <div className="h-1 bg-gradient-to-r from-blue-500 to-purple-500" />
                                    <CardHeader className="pb-2">
                                        <div className="flex justify-between items-start">
                                            <CardTitle className="text-base font-medium line-clamp-1" title={campaign.name}>
                                                {campaign.name}
                                            </CardTitle>
                                            <Badge variant={campaign.status === 'active' ? 'default' : 'secondary'} className="capitalize">
                                                {campaign.status}
                                            </Badge>
                                        </div>
                                        <CardDescription className="text-xs">
                                            ID: {campaign.id}
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <div className="grid grid-cols-2 gap-y-4 gap-x-2 text-sm">
                                            <div>
                                                <p className="text-muted-foreground text-xs mb-1">Investimento</p>
                                                <p className="font-semibold">{formatCurrency(campaign.metrics.cost)}</p>
                                            </div>
                                            <div>
                                                <p className="text-muted-foreground text-xs mb-1">Vendas</p>
                                                <p className="font-semibold">{formatCurrency(campaign.metrics.total_amount)}</p>
                                            </div>
                                            <div>
                                                <p className="text-muted-foreground text-xs mb-1">ROAS</p>
                                                <p className="font-semibold text-purple-600">
                                                    {Number(campaign.metrics.cost > 0 ? (campaign.metrics.total_amount / campaign.metrics.cost) : 0).toFixed(2)}x
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-muted-foreground text-xs mb-1">ACOS</p>
                                                <p className="font-semibold text-orange-600">
                                                    {Number(campaign.metrics.total_amount > 0 ? (campaign.metrics.cost / campaign.metrics.total_amount) * 100 : 0).toFixed(2)}%
                                                </p>
                                            </div>
                                        </div>

                                        <div className="mt-4 pt-3 border-t flex justify-between items-center text-xs text-muted-foreground">
                                            <span>{campaign.metrics.clicks} cliques</span>
                                            {canOpenCampaign && (
                                                <span className="flex items-center gap-1 text-primary font-medium">
                                                    Ver anúncios
                                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                                </span>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            ))
                        ) : (
                            <div className="col-span-full text-center py-12 bg-muted/30 rounded-lg">
                                <p className="text-muted-foreground">Nenhuma campanha ativa encontrada para o período selecionado.</p>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
