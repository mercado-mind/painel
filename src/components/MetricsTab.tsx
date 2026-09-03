import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useMemo } from "react";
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
import { getMLMetrics, MLMetricsData, MLAd, getMLAdsMetrics, getABCReport } from "@/services/metricsService";
import type { MLCampaign } from "@/services/metricsService";
import { useRangeMetricsCache, useCampaignsCache, useAdsMetricsCache, usePlanKpisCache } from "@/hooks/useMetricsCache";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { useAuth } from "@/hooks/useAuth";
import { apiDelete, apiGet, apiPut } from "@/lib/api";
import { Checkbox } from "@/components/ui/checkbox";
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
    , Download
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { CampaignActionsDialog } from "@/components/CampaignActionsDialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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
    const start = new Date(end);
    start.setDate(start.getDate() - Math.max(days - 1, 0));

    return {
        start: formatSaoPauloDate(start),
        end: formatSaoPauloDate(end)
    };
};

const getLastClosedMonth = () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: formatSaoPauloDate(start), end: formatSaoPauloDate(end) };
};

export function MetricsTab({ ownerId }: MetricsTabProps) {
    const { role } = useAuth();
    const canOpenCampaign = role === "funcionario" || role === "admin";
    const currentDate = getRollingDateRange(1).end;
    const [selectedPeriod, setSelectedPeriod] = useState("30");
    const [dateRange, setDateRange] = useState(() => getRollingDateRange(30));

    const [selectedCampaign, setSelectedCampaign] = useState<string | null>(null);
    const [managedCampaign, setManagedCampaign] = useState<MLCampaign | null>(null);
    const [campaignDialogOpen, setCampaignDialogOpen] = useState(false);
    const [campaignDialogMode, setCampaignDialogMode] = useState<'create' | 'edit' | 'add'>('create');
    const [selectedAdGroups, setSelectedAdGroups] = useState<Set<string>>(new Set());
    const [transferCampaignId, setTransferCampaignId] = useState('');
    const [savingAds, setSavingAds] = useState(false);
    const [campaignsOpen, setCampaignsOpen] = useState(false);
    const [managementView, setManagementView] = useState<'ads' | 'campaigns'>('ads');
    const [adsSort, setAdsSort] = useState<{ key: 'prints' | 'roas' | 'clicks' | 'cpc' | 'units' | 'revenue' | 'cost' | 'acos' | 'tacos'; direction: 'desc' | 'asc' } | null>(null);
    const [selectionMode, setSelectionMode] = useState(false);
    const [abcOpen, setAbcOpen] = useState(false);
    const [abcPeriod, setAbcPeriod] = useState('closed-month');
    const [abcRange, setAbcRange] = useState(getLastClosedMonth);
    const [exportingABC, setExportingABC] = useState(false);

    useEffect(() => {
        if (!canOpenCampaign) setSelectedCampaign(null);
    }, [canOpenCampaign]);

    useEffect(() => {
        setSelectedCampaign(null);
        setCampaignsOpen(false);
        setSelectedAdGroups(new Set());
        setSelectionMode(false);
    }, [ownerId]);

    // Check if account is actually connected
    const { data: accountsData } = useMLAccounts();
    const currentAccount = accountsData?.accounts?.find(a => a.owner_id === ownerId);
    const isConnected = !!(currentAccount?.ml_user_id) && (currentAccount?.refresh_fail_count || 0) < 3;
    const needsReconnect = !!(currentAccount?.ml_user_id) && (currentAccount?.refresh_fail_count || 0) >= 3;
    const neverConnected = !currentAccount?.ml_user_id;
    const isSaasClient = currentAccount?.role === 'cliente_saas';

    useEffect(() => {
        if (ownerId && ownerId !== 'todos' && isConnected) {
            setCampaignsOpen(true);
            setManagementView('ads');
            setSelectedCampaign(null);
        }
    }, [canOpenCampaign, ownerId, isConnected]);

    // Using new Cache Hooks
    const { data, isLoading, isFetching, refetch: refetchMetrics } = useRangeMetricsCache(
        dateRange.start,
        dateRange.end,
        ownerId || null,
        !!ownerId && ownerId !== "todos" && isConnected
    );
    const loading = isLoading || (isFetching && !data);

    const { data: campaigns = [], isLoading: loadingCampaigns, refetch: refetchCampaigns } = useCampaignsCache(
        dateRange.start,
        dateRange.end,
        ownerId || null,
        campaignsOpen && isConnected,
    );

    const { data: ads = [], isLoading: loadingAds, refetch: refetchAds } = useAdsMetricsCache(
        dateRange.start,
        dateRange.end,
        ownerId || null,
        selectedCampaign,
        campaignsOpen && managementView === 'ads' && canOpenCampaign && !!ownerId && isConnected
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
        if (value > currentDate) {
            toast.error("Selecione no máximo a data de hoje.");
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
        setManagementView('ads');
        setSelectedCampaign(campaignId);
        // Ads will be fetched automatically by hook when campaignId changes
    };

    useEffect(() => {
        setSelectedAdGroups(new Set());
        setTransferCampaignId('');
    }, [selectedCampaign, ads]);

    const toggleAdGroup = (id: string) => setSelectedAdGroups(current => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    const updateSelectedAds = async (action: 'active' | 'paused' | 'remove' | 'transfer') => {
        if (!selectedAdGroups.size) return;
        const selectedAds = ads.filter(ad => selectedAdGroups.has(ad.ad_group_id));
        if (action === 'transfer' && !transferCampaignId) return toast.error('Selecione a campanha de destino.');
        setSavingAds(true);
        try {
            if (action === 'transfer') {
                await apiPut(`/api/ml/metrics/campaigns/${transferCampaignId}/ad-groups`, {
                    owner_id: ownerId,
                    ad_groups: [...selectedAdGroups],
                    status: 'active',
                });
            } else {
                const byCampaign = new Map<string, string[]>();
                selectedAds.forEach(ad => {
                    const campaignId = String(ad.campaign_id || selectedCampaign || '');
                    if (!campaignId) return;
                    byCampaign.set(campaignId, [...(byCampaign.get(campaignId) || []), ad.ad_group_id]);
                });
                await Promise.all([...byCampaign.entries()].map(([campaignId, adGroups]) => {
                    const body = { owner_id: ownerId, ad_groups: adGroups };
                    return action === 'remove'
                        ? apiDelete(`/api/ml/metrics/campaigns/${campaignId}/ad-groups`, body)
                        : apiPut(`/api/ml/metrics/campaigns/${campaignId}/ad-groups`, { ...body, status: action });
                }));
            }
            toast.success(action === 'remove' ? 'Anúncios removidos da campanha.' : action === 'transfer' ? 'Anúncios transferidos.' : action === 'paused' ? 'Anúncios pausados.' : 'Anúncios ativados.');
            setSelectedAdGroups(new Set());
            await Promise.all([refetchMetrics(), refetchCampaigns(), refetchAds()]);
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível atualizar os anúncios.');
        } finally {
            setSavingAds(false);
        }
    };

    const calculateTACOS = (ad: MLAd) => {
        const cost = ad.metrics.cost;
        const organicRevenue = ad.metrics.organic_units_amount || 0;
        const adsRevenue = ad.metrics.total_amount || 0;
        const totalRevenue = organicRevenue + adsRevenue;

        if (totalRevenue <= 0) return 0;
        return (cost / totalRevenue) * 100;
    };

    const toggleAdsSort = (key: NonNullable<typeof adsSort>['key']) => {
        setAdsSort(current => {
            if (!current || current.key !== key) return { key, direction: 'desc' };
            if (current.direction === 'desc') return { key, direction: 'asc' };
            return null;
        });
    };

    const sortedAds = useMemo(() => {
        if (!adsSort) return ads;
        const value = (ad: MLAd) => {
            switch (adsSort.key) {
                case 'prints': return Number(ad.metrics.prints || 0);
                case 'roas': return Number(ad.metrics.roas || 0);
                case 'clicks': return Number(ad.metrics.clicks || 0);
                case 'cpc': return Number(ad.metrics.cpc || 0);
                case 'units': return Number(ad.metrics.units_quantity || 0);
                case 'revenue': return Number(ad.metrics.total_amount || 0);
                case 'cost': return Number(ad.metrics.cost || 0);
                case 'acos': return Number(ad.metrics.acos ?? (ad.metrics.total_amount > 0 ? (ad.metrics.cost / ad.metrics.total_amount) * 100 : 0));
                case 'tacos': return Number(ad.metrics.tacos ?? calculateTACOS(ad));
            }
        };
        return [...ads].sort((a, b) => (value(a) - value(b)) * (adsSort.direction === 'asc' ? 1 : -1));
    }, [ads, adsSort]);

    const sortIndicator = (key: NonNullable<typeof adsSort>['key']) =>
        adsSort?.key === key ? (adsSort.direction === 'desc' ? ' ↓' : ' ↑') : ' ↕';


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

    const summaryAcos = data ? Number(data.summary.acos ?? (
        data.summary.total_amount > 0 ? (data.summary.cost / data.summary.total_amount) * 100 : 0
    )) : 0;
    const summaryTacos = data ? Number(data.summary.tacos ?? (
        data.summary.total_amount + Number(data.summary.organic_units_amount || 0) > 0
            ? (data.summary.cost / (data.summary.total_amount + Number(data.summary.organic_units_amount || 0))) * 100
            : 0
    )) : 0;
    const thresholdDifference = (actual: number, target: number, higherIsBetter = false) => {
        const difference = ((actual - target) / target) * 100;
        const favorable = higherIsBetter ? difference >= 0 : difference <= 0;
        return {
            favorable,
            label: `${Math.abs(difference).toFixed(1)}% ${difference >= 0 ? 'acima' : 'abaixo'}`,
        };
    };

    const changeABCPeriod = (period: string) => {
        setAbcPeriod(period);
        if (period === 'closed-month') setAbcRange(getLastClosedMonth());
        else if (period === 'current-month') {
            const now = new Date();
            setAbcRange({ start: formatSaoPauloDate(new Date(now.getFullYear(), now.getMonth(), 1)), end: formatSaoPauloDate(now) });
        } else if (period !== 'custom') setAbcRange(getRollingDateRange(Number(period)));
    };

    const exportABC = async () => {
        if (!ownerId || ownerId === 'todos') return;
        setExportingABC(true);
        try {
            const report = await getABCReport(abcRange.start, abcRange.end, ownerId);
            if (!report.rows.length) throw new Error('Nenhuma venda paga encontrada neste período.');
            const XLSX = await import('xlsx');
            const curves = ['A', 'B', 'C'].map(curve => {
                const rows = report.rows.filter(row => row.curve === curve);
                const revenue = rows.reduce((sum, row) => sum + row.revenue, 0);
                return { Curva: curve, Anúncios: rows.length, 'Faturamento (R$)': revenue, 'Participação (%)': report.total_revenue ? revenue / report.total_revenue * 100 : 0 };
            });
            const details = report.rows.map(row => ({
                Curva: row.curve, Ranking: row.ranking, MLB: row.item_id, Produto: row.title,
                'Faturamento (R$)': row.revenue, 'Participação (%)': row.revenue_share,
                'Acumulado (%)': row.cumulative_share, Pedidos: row.orders, Unidades: row.units,
            }));
            const workbook = XLSX.utils.book_new();
            const summarySheet = XLSX.utils.json_to_sheet([
                { Curva: 'TOTAL', Anúncios: report.analyzed_items, 'Faturamento (R$)': report.total_revenue, 'Participação (%)': 100 },
                ...curves,
            ]);
            const detailSheet = XLSX.utils.json_to_sheet(details);
            summarySheet['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 22 }, { wch: 20 }];
            detailSheet['!cols'] = [{ wch: 8 }, { wch: 10 }, { wch: 18 }, { wch: 60 }, { wch: 20 }, { wch: 18 }, { wch: 16 }, { wch: 12 }, { wch: 12 }];
            if (detailSheet['!ref']) detailSheet['!autofilter'] = { ref: detailSheet['!ref'] };
            XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumo ABC');
            XLSX.utils.book_append_sheet(workbook, detailSheet, 'Anúncios');
            XLSX.writeFile(workbook, `curva-abc-${abcRange.start}-a-${abcRange.end}.xlsx`);
            setAbcOpen(false);
            toast.success(`Curva ABC exportada com ${report.analyzed_items} anúncios.`);
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível exportar a Curva ABC.');
        } finally {
            setExportingABC(false);
        }
    };
    const acosIndicator = thresholdDifference(summaryAcos, 10);
    const tacosIndicator = thresholdDifference(summaryTacos, 5);
    const roasIndicator = thresholdDifference(Number(data?.summary.roas || 0), 10, true);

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
                        <Button type="button" variant="outline" className="h-12 gap-2" onClick={() => setAbcOpen(true)} disabled={!isConnected}>
                            <Download className="h-4 w-4" />
                            Exportar Curva ABC
                        </Button>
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
                                    max={currentDate}
                                    value={dateRange.start}
                                    onChange={(e) => handleCustomDateChange('start', e.target.value)}
                                />
                                <span className="text-muted-foreground">até</span>
                                <Input
                                    type="date"
                                    className="w-[140px]"
                                    max={currentDate}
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
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
                {loading ? (
                    Array.from({ length: 6 }).map((_, i) => (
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
                        <Card className="rounded-md border border-t-[3px] border-t-violet-500 bg-white shadow-sm">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-slate-950">Vendas Totais (Ads)</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-slate-950">{formatCurrency(data.summary.total_amount)}</div>
                                <div className="mt-1 text-xs text-slate-950">
                                    <span>{data.summary.units_quantity} unidades vendidas</span>
                                </div>
                                {false && scaledPlan && scaledPlan.kpis.meta_faturamento !== null && (() => {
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

                        <Card className="rounded-md border border-t-[3px] border-t-blue-600 bg-white shadow-sm">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-slate-950">Investimento</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-slate-950">{formatCurrency(data.summary.cost)}</div>
                                {false && scaledPlan && scaledPlan.kpis.investimento_ads !== null && (() => {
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

                        <Card className="rounded-md border border-t-[3px] border-t-amber-600 bg-white shadow-sm">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-slate-950">ACOS</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="flex items-center gap-2 text-2xl font-bold text-slate-900">
                                    {summaryAcos.toFixed(2)}%
                                    <Badge className={acosIndicator.favorable ? "bg-emerald-100 text-slate-950 hover:bg-emerald-100" : "bg-red-100 text-slate-950 hover:bg-red-100"}>
                                        {acosIndicator.label}
                                    </Badge>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="rounded-md border border-t-[3px] border-t-emerald-600 bg-white shadow-sm">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-slate-950">TACOS</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="flex items-center gap-2 text-2xl font-bold text-slate-900">
                                    {summaryTacos.toFixed(2)}%
                                    <Badge className={tacosIndicator.favorable ? "bg-emerald-100 text-slate-950 hover:bg-emerald-100" : "bg-red-100 text-slate-950 hover:bg-red-100"}>
                                        {tacosIndicator.label}
                                    </Badge>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="rounded-md border border-t-[3px] border-t-fuchsia-500 bg-white shadow-sm">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-slate-950">ROAS</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="flex items-center gap-2 text-2xl font-bold text-slate-900">
                                    {Number(data.summary.roas).toFixed(2)}x
                                    <Badge className={roasIndicator.favorable ? "bg-emerald-100 text-slate-950 hover:bg-emerald-100" : "bg-red-100 text-slate-950 hover:bg-red-100"}>
                                        {roasIndicator.label}
                                    </Badge>
                                </div>
                                {false && scaledPlan && scaledPlan.kpis.roas_desejado !== null && (() => {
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

                        <Card className="rounded-md border border-t-[3px] border-t-slate-300 bg-white shadow-sm">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-slate-950">Alcance &amp; Cliques</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-slate-950">{data.summary.clicks.toLocaleString()}</div>
                                <div className="mt-1 text-xs text-slate-950">
                                    {data.summary.prints.toLocaleString()} impressões (CTR {formatPercent(data.summary.ctr)})
                                </div>
                            </CardContent>
                        </Card>
                    </>
                )}
            </div>

            {(
                <section className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold text-slate-950">Campanhas <Badge variant="secondary">{campaigns.length}</Badge></h3>
                        {canOpenCampaign && <Button type="button" onClick={() => {
                            setManagedCampaign(null);
                            setCampaignDialogMode('create');
                            setCampaignDialogOpen(true);
                        }}>Criar campanha</Button>}
                    </div>
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {loadingCampaigns ? Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-48 rounded-lg" />) : campaigns.length ? campaigns.map(campaign => {
                            const acos = Number(campaign.metrics.acos ?? (campaign.metrics.total_amount > 0 ? campaign.metrics.cost / campaign.metrics.total_amount * 100 : 0));
                            const tacos = Number(campaign.metrics.tacos ?? 0);
                            const roas = Number(campaign.metrics.roas ?? (campaign.metrics.cost > 0 ? campaign.metrics.total_amount / campaign.metrics.cost : 0));
                            const campaignAcosIndicator = thresholdDifference(acos, 10);
                            const campaignTacosIndicator = thresholdDifference(tacos, 5);
                            const campaignRoasIndicator = thresholdDifference(roas, 10, true);
                            return <Card key={campaign.id} className="overflow-hidden shadow-sm">
                                <CardHeader className="pb-3">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0"><CardTitle className="truncate text-base text-slate-950" title={campaign.name}>{campaign.name}</CardTitle><CardDescription>ID: {campaign.id}</CardDescription></div>
                                        <Badge variant="outline" className="capitalize text-slate-950">{campaign.status}</Badge>
                                    </div>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="grid grid-cols-3 gap-3 text-sm text-slate-950">
                                        <div><p className="text-xs">ACOS</p><p className="flex items-center gap-1 font-semibold">{acos.toFixed(2)}% <span title={campaignAcosIndicator.label} className={campaignAcosIndicator.favorable ? 'text-emerald-600' : 'text-red-600'}>{acos <= 10 ? '↓' : '↑'}</span></p></div>
                                        <div><p className="text-xs">TACOS</p><p className="flex items-center gap-1 font-semibold">{tacos.toFixed(2)}% <span title={campaignTacosIndicator.label} className={campaignTacosIndicator.favorable ? 'text-emerald-600' : 'text-red-600'}>{tacos <= 5 ? '↓' : '↑'}</span></p></div>
                                        <div><p className="text-xs">ROAS</p><p className="flex items-center gap-1 font-semibold">{roas.toFixed(2)}x <span title={campaignRoasIndicator.label} className={campaignRoasIndicator.favorable ? 'text-emerald-600' : 'text-red-600'}>{roas >= 10 ? '↑' : '↓'}</span></p></div>
                                    </div>
                                    <div className="grid grid-cols-3 gap-3 border-t pt-3 text-xs text-slate-950">
                                        <div><p>Investimento</p><p className="font-semibold">{formatCurrency(campaign.metrics.cost)}</p></div>
                                        <div><p>Receita Ads</p><p className="font-semibold">{formatCurrency(campaign.metrics.total_amount)}</p></div>
                                        <div><p>Cliques</p><p className="font-semibold">{campaign.metrics.clicks.toLocaleString()}</p></div>
                                    </div>
                                    {canOpenCampaign && <Button type="button" variant="outline" size="sm" className="w-full text-slate-950" onClick={() => {
                                        setManagedCampaign(campaign);
                                        setCampaignDialogMode('edit');
                                        setCampaignDialogOpen(true);
                                    }}>Gerenciar campanha</Button>}
                                </CardContent>
                            </Card>;
                        }) : <div className="col-span-full rounded-lg border border-dashed py-10 text-center text-sm text-slate-950">Nenhuma campanha encontrada para o período.</div>}
                    </div>
                </section>
            )}

            {/* Chart Section — mantido somente para clientes */}
            {false && <Card className="shadow-sm">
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
            </Card>}

            {/* Campaigns or Ads List */}
            {canOpenCampaign && <div>
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold flex items-center gap-2">
                        <Target className="h-5 w-5 text-slate-950" />
                        Anúncios das campanhas
                        {!loading && !loadingAds && data && (
                            <Badge variant="secondary" className="ml-2">
                                {ads.length}
                            </Badge>
                        )}
                        {(loading || loadingAds) && <Skeleton className="h-6 w-12 ml-2 rounded-full" />}
                    </h3>
                </div>

                {!campaignsOpen ? (
                    <div className="rounded-lg border border-dashed bg-muted/20 py-10 text-center">
                        <Target className="mx-auto mb-3 h-7 w-7 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">As campanhas e seus anúncios são carregados somente quando você solicitar.</p>
                    </div>
                ) : selectedCampaign || managementView === 'ads' ? (
                    <Card className="overflow-hidden border-none shadow-none bg-transparent">
                        {loadingAds ? (
                            <div className="space-y-4">
                                {Array.from({ length: 5 }).map((_, i) => (
                                    <Skeleton key={i} className="h-24 w-full rounded-lg" />
                                ))}
                            </div>
                        ) : ads.length > 0 ? (
                            <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                                <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50/80 p-3">
                                    <Button type="button" size="sm" variant={selectionMode ? 'secondary' : 'outline'} onClick={() => {
                                        setSelectionMode(current => !current);
                                        setSelectedAdGroups(new Set());
                                    }}>{selectionMode ? 'Cancelar seleção' : 'Selecionar'}</Button>
                                    <span className="mr-auto text-sm font-medium">{selectionMode ? `${selectedAdGroups.size} selecionado(s)` : ''}</span>
                                    {selectedCampaign && <Button type="button" size="sm" variant="outline" onClick={() => {
                                        const campaign = campaigns.find(item => String(item.id) === selectedCampaign) || null;
                                        setManagedCampaign(campaign);
                                        setCampaignDialogMode('add');
                                        setCampaignDialogOpen(true);
                                    }}>Adicionar anúncios</Button>}
                                    {selectionMode && <>
                                    <Button type="button" size="sm" variant="outline" disabled={!selectedAdGroups.size || savingAds} onClick={() => updateSelectedAds('paused')}>Pausar</Button>
                                    <Button type="button" size="sm" variant="outline" disabled={!selectedAdGroups.size || savingAds} onClick={() => updateSelectedAds('active')}>Ativar</Button>
                                    <Button type="button" size="sm" variant="destructive" disabled={!selectedAdGroups.size || savingAds} onClick={() => updateSelectedAds('remove')}>Remover</Button>
                                    <Select value={transferCampaignId} onValueChange={setTransferCampaignId}>
                                        <SelectTrigger className="h-9 w-[220px]"><SelectValue placeholder="Campanha de destino" /></SelectTrigger>
                                        <SelectContent>
                                            {campaigns.filter(campaign => campaign.status.toLowerCase() === 'active' && String(campaign.id) !== selectedCampaign).map(campaign => <SelectItem key={campaign.id} value={String(campaign.id)}>{campaign.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                    <Button type="button" size="sm" disabled={!selectedAdGroups.size || !transferCampaignId || savingAds} onClick={() => updateSelectedAds('transfer')}>Transferir</Button>
                                    </>}
                                </div>
                                <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
                                    <Table className="border-collapse min-w-[1300px]">
                                        <TableHeader className="bg-slate-50/80 border-b">
                                            <TableRow className="hover:bg-transparent">
                                                {selectionMode && <TableHead className="w-[48px] px-4"><Checkbox aria-label="Selecionar todos os anúncios" checked={ads.length > 0 && selectedAdGroups.size === ads.length} onCheckedChange={(checked) => setSelectedAdGroups(checked ? new Set(ads.map(ad => ad.ad_group_id)) : new Set())} /></TableHead>}
                                                <TableHead className="w-[400px] text-slate-700 font-semibold border-r px-4 py-3">Produto</TableHead>
                                                <TableHead className="w-[180px] text-slate-700 font-semibold border-r px-4 py-3">Campanha</TableHead>
                                                <TableHead className="w-[100px] px-4 py-3">Status</TableHead>
                                                <TableHead className="w-[120px] text-right border-r px-4 py-3"><button className="font-semibold" onClick={() => toggleAdsSort('prints')}>Impressões{sortIndicator('prints')}</button></TableHead>
                                                <TableHead className="w-[100px] text-right border-r px-4 py-3"><button className="font-semibold" onClick={() => toggleAdsSort('roas')}>ROAS{sortIndicator('roas')}</button></TableHead>
                                                <TableHead className="w-[100px] text-right border-r px-4 py-3"><button className="font-semibold" onClick={() => toggleAdsSort('clicks')}>Cliques{sortIndicator('clicks')}</button></TableHead>
                                                <TableHead className="w-[120px] text-right border-r px-4 py-3"><button className="font-semibold" onClick={() => toggleAdsSort('cpc')}>CPC{sortIndicator('cpc')}</button></TableHead>
                                                <TableHead className="w-[120px] text-right border-r px-4 py-3"><button className="font-semibold" onClick={() => toggleAdsSort('units')}>Vendas{sortIndicator('units')}</button></TableHead>
                                                <TableHead className="w-[150px] text-right border-r px-4 py-3"><button className="font-semibold" onClick={() => toggleAdsSort('revenue')}>Receita Ads{sortIndicator('revenue')}</button></TableHead>
                                                <TableHead className="w-[150px] text-right border-r px-4 py-3"><button className="font-semibold" onClick={() => toggleAdsSort('cost')}>Investimento{sortIndicator('cost')}</button></TableHead>
                                                <TableHead className="w-[120px] text-right border-r px-4 py-3"><button className="font-semibold text-slate-950" onClick={() => toggleAdsSort('acos')}>ACOS{sortIndicator('acos')}</button></TableHead>
                                                <TableHead className="w-[120px] text-right px-4 py-3"><button className="font-semibold text-slate-950" onClick={() => toggleAdsSort('tacos')}>TACOS{sortIndicator('tacos')}</button></TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {sortedAds.map((ad) => (
                                                <TableRow key={ad.ad_group_id} className="hover:bg-blue-50/30 transition-colors border-b last:border-0 group h-16">
                                                    {selectionMode && <TableCell className="px-4"><Checkbox aria-label={`Selecionar ${ad.title}`} checked={selectedAdGroups.has(ad.ad_group_id)} onCheckedChange={() => toggleAdGroup(ad.ad_group_id)} /></TableCell>}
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
                                                                <span className="text-[10px] font-bold text-slate-400 mb-0.5">#{ad.ad_group_external_id}</span>
                                                                {ad.permalink ? <a
                                                                    href={ad.permalink}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="inline-flex items-center gap-1 text-[13px] font-semibold text-slate-700 underline-offset-2 hover:text-blue-600 hover:underline transition-colors leading-tight"
                                                                    title={ad.title}
                                                                >{ad.title}<ExternalLink className="h-3 w-3 shrink-0" /></a> : <span className="text-[13px] font-semibold text-slate-700 leading-tight">{ad.title}</span>}
                                                            </div>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="border-r px-4 text-sm font-medium text-slate-700">
                                                        {campaigns.find(campaign => String(campaign.id) === String(ad.campaign_id))?.name || `#${ad.campaign_id}`}
                                                    </TableCell>
                                                    <TableCell className="px-4"><Badge variant={ad.status.toLowerCase() === 'active' ? 'default' : 'secondary'}>{ad.status.toLowerCase() === 'active' ? 'Ativo' : 'Pausado'}</Badge></TableCell>
                                                    <TableCell className="text-right border-r px-4 text-slate-600 font-medium whitespace-nowrap">
                                                        {ad.metrics.prints.toLocaleString()}
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 font-bold text-slate-900 whitespace-nowrap">
                                                        {ad.metrics.roas > 0 ? `${Number(ad.metrics.roas).toFixed(2)}x` : "-"}
                                                    </TableCell>
                                                    <TableCell className="text-right border-r px-4 font-medium text-slate-950 whitespace-nowrap">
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
                                                    <TableCell className="text-right border-r px-4 text-slate-950 font-bold whitespace-nowrap">
                                                        {Number(ad.metrics.acos ?? (ad.metrics.total_amount > 0 ? (ad.metrics.cost / ad.metrics.total_amount) * 100 : 0)).toFixed(2)}%
                                                    </TableCell>
                                                    <TableCell className="text-right px-4 text-slate-950 font-bold whitespace-nowrap">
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
                                <p className="text-muted-foreground font-medium">Nenhum anúncio encontrado nas campanhas deste período.</p>
                            </div>
                        )}
                    </Card>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {loadingCampaigns ? (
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
                        ) : campaigns.length > 0 ? (
                            campaigns.map((campaign) => (
                                <Card
                                    key={campaign.id}
                                    className="overflow-hidden transition-all hover:shadow-md hover:border-primary/40"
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
                                                <div className="flex items-center gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-7"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            setManagedCampaign(campaign);
                                                            setCampaignDialogMode('edit');
                                                            setCampaignDialogOpen(true);
                                                        }}
                                                    >
                                                        Gerenciar
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-7 gap-1 text-primary"
                                                        onClick={() => handleCampaignClick(campaign.id)}
                                                    >
                                                        Ver anúncios
                                                        <ArrowUpRight className="h-3.5 w-3.5" />
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            ))
                        ) : (
                            <div className="col-span-full text-center py-12 bg-muted/30 rounded-lg">
                                <p className="text-muted-foreground">Nenhuma campanha encontrada para o período selecionado.</p>
                            </div>
                        )}
                    </div>
                )}
            </div>}
            <Dialog open={abcOpen} onOpenChange={setAbcOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Exportar Curva ABC</DialogTitle>
                        <DialogDescription>Selecione o período das vendas pagas que serão classificadas.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-2">
                            <Label>Período</Label>
                            <Select value={abcPeriod} onValueChange={changeABCPeriod}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="closed-month">Último mês fechado</SelectItem>
                                    <SelectItem value="current-month">Mês atual</SelectItem>
                                    <SelectItem value="7">Últimos 7 dias</SelectItem>
                                    <SelectItem value="15">Últimos 15 dias</SelectItem>
                                    <SelectItem value="30">Últimos 30 dias</SelectItem>
                                    <SelectItem value="custom">Personalizado</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2"><Label>De</Label><Input type="date" value={abcRange.start} max={currentDate} disabled={abcPeriod !== 'custom'} onChange={event => setAbcRange(current => ({ ...current, start: event.target.value }))} /></div>
                            <div className="space-y-2"><Label>Até</Label><Input type="date" value={abcRange.end} max={currentDate} disabled={abcPeriod !== 'custom'} onChange={event => setAbcRange(current => ({ ...current, end: event.target.value }))} /></div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setAbcOpen(false)} disabled={exportingABC}>Cancelar</Button>
                        <Button type="button" onClick={exportABC} disabled={exportingABC || !abcRange.start || !abcRange.end || abcRange.start > abcRange.end}>
                            {exportingABC && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Gerar planilha
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            {canOpenCampaign && ownerId && ownerId !== "todos" && (
                <CampaignActionsDialog
                    ownerId={ownerId}
                    campaign={managedCampaign}
                    mode={campaignDialogMode}
                    open={campaignDialogOpen}
                    onOpenChange={setCampaignDialogOpen}
                    onSuccess={() => void Promise.all([refetchMetrics(), refetchCampaigns(), refetchAds()])}
                />
            )}
        </div>
    );
}
