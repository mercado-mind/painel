import { useState, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
    Search,
    RefreshCcw,
    ChevronRight,
    Package,
    Megaphone,
    Calendar,
    Loader2,
    AlertCircle,
    Info,
    ExternalLink,
    ArrowRightLeft,
    ArrowRight,
    CheckCircle2,
    XCircle,
    ArrowDown,
    History
} from "lucide-react";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { apiPost } from "@/lib/api";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

interface Promotion {
    id: string;
    name: string;
    type: string;
    status: string;
    start_date?: string;
    deadline_date?: string;
    finish_date?: string;
    benefits?: any;
}

interface PromotionItem {
    id: string;
    status: string;
    price?: number;
    new_price?: number;
    original_price: number;
    offer_id: string;
    source_original_price?: number | null;
    source_promotional_price?: number | null;
    source_discount_percentage?: number | null;
    min_discounted_price?: number | null;
    max_discounted_price?: number | null;
}

export default function PromotionsCenter() {
    const queryClient = useQueryClient();
    const supportedTransferTargetTypes = new Set(['DEAL', 'SELLER_CAMPAIGN', 'SMART', 'PRICE_MATCHING']);
    const { role } = useAuth();
    const { selectedOwnerId } = useAccountSelection();
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedPromo, setSelectedPromo] = useState<Promotion | null>(null);
    const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [historyPage, setHistoryPage] = useState(1);

    // Estados da Transferência
    const [sourcePromoId, setSourcePromoId] = useState<string>("");
    const [targetPromoId, setTargetPromoId] = useState<string>("");
    const [transferLog, setTransferLog] = useState<any[]>([]);
    const [isTransferring, setIsTransferring] = useState(false);
    const [transferProgress, setTransferProgress] = useState(0);
    const [transferStep, setTransferStep] = useState<'selection' | 'review' | 'processing'>('selection');
    const [transferPrices, setTransferPrices] = useState<Record<string, string>>({});
    const [eligibleItems, setEligibleItems] = useState<any[]>([]);
    const [ineligibleCount, setIneligibleCount] = useState(0);
    const [isAnalyzingTransfer, setIsAnalyzingTransfer] = useState(false);
    const [analysisJobId, setAnalysisJobId] = useState<string>('');

    const waitForTransferJob = async (jobId: string) => {
        for (let attempt = 0; attempt < 900; attempt += 1) {
            const job = await apiGet(`/api/ml/promotions/transfer/jobs/${jobId}`);
            setTransferProgress(Number(job.progress || 0));
            if (job.status === 'completed') return job;
            if (job.status === 'failed') throw new Error(job.error_message || 'O processamento da fila falhou.');
            await new Promise(resolve => window.setTimeout(resolve, 2_000));
        }
        throw new Error('O processamento continua em segundo plano. Consulte novamente em alguns instantes.');
    };

    // Busca de Itens para Prévia da Transferência
    const {
        data: previewItemsResponse,
        isLoading: isLoadingPreview
    } = useQuery({
        queryKey: ['ml-promotion-preview', sourcePromoId, selectedOwnerId],
        queryFn: async () => {
            if (!sourcePromoId || !selectedOwnerId) return { results: [] };
            const source = promotions.find((p: any) => p.id === sourcePromoId);
            return await apiGet(`/api/ml/promotions/${sourcePromoId}/items?ownerId=${selectedOwnerId}&type=${source?.type}`);
        },
        enabled: !!sourcePromoId && !!selectedOwnerId && isTransferModalOpen,
    });

    const activePreviewItems = useMemo(() => {
        if (!previewItemsResponse) return [];
        const items = Array.isArray(previewItemsResponse) ? previewItemsResponse : (previewItemsResponse.results || []);
        return items.filter((item: any) => item.status === 'started' || item.status === 'active');
    }, [previewItemsResponse]);

    // Proteção de Acesso
    if (role !== 'funcionario') {
        return (
            <div className="flex h-screen items-center justify-center bg-slate-50 p-6">
                <Card className="max-w-md w-full border-red-100 shadow-xl">
                    <CardHeader className="text-center">
                        <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
                        <CardTitle className="text-2xl font-bold text-slate-900">Acesso Restrito</CardTitle>
                        <CardDescription>
                            Esta página é exclusiva para a equipe interna de gestão.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex justify-center">
                        <Button onClick={() => window.location.href = "/pricing"} variant="outline">
                            Voltar para o Início
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    // Busca de Promoções
    const {
        data: promotions = [],
        isLoading: loadingPromos,
        refetch,
        isRefetching
    } = useQuery({
        queryKey: ['ml-promotions', selectedOwnerId],
        queryFn: async () => {
            if (!selectedOwnerId) return [];
            return await apiGet(`/api/ml/promotions?ownerId=${selectedOwnerId}`);
        },
        enabled: !!selectedOwnerId && role === 'funcionario',
        staleTime: 1000 * 60 * 15, // Cache de 15 minutos
        gcTime: 1000 * 60 * 30,    // Mantém no lixo por 30 minutos
        retry: 1,
        refetchOnWindowFocus: false,
    });

    // Busca de TODOS os Itens de uma Promoção (Backend faz a recursão)
    const {
        data: itemsResponse,
        isLoading: loadingItems
    } = useQuery({
        queryKey: ['ml-promotion-items', selectedPromo?.id, selectedOwnerId],
        queryFn: async () => {
            if (!selectedPromo || !selectedOwnerId) return { results: [], paging: { total: 0 } };
            const response = await apiGet(`/api/ml/promotions/${selectedPromo.id}/items?ownerId=${selectedOwnerId}&type=${selectedPromo.type}`);
            console.log("[PromotionsCenter] Items Response (Full):", response);
            return response;
        },
        enabled: !!selectedPromo && !!selectedOwnerId,
        staleTime: 1000 * 60 * 15,
        gcTime: 1000 * 60 * 30,
    });

    const promoItems = useMemo(() => {
        if (!itemsResponse) return [];
        let items = [];
        if (Array.isArray(itemsResponse)) {
            items = itemsResponse;
        } else if (itemsResponse.results && Array.isArray(itemsResponse.results)) {
            items = itemsResponse.results;
        }

        // Filtra apenas os que estão ativos
        return items.filter((item: PromotionItem) => item.status === 'started' || item.status === 'active');
    }, [itemsResponse]);

    const totalItems = useMemo(() => {
        if (!itemsResponse) return 0;
        if (itemsResponse.paging && typeof itemsResponse.paging.total === 'number') return itemsResponse.paging.total;
        if (Array.isArray(itemsResponse)) return itemsResponse.length;
        return 0;
    }, [itemsResponse]);

    const { data: transferHistory, isLoading: loadingHistory } = useQuery({
        queryKey: ['ml-promotion-transfer-history', selectedOwnerId, historyPage],
        queryFn: () => apiGet(`/api/ml/promotions/transfer/history?ownerId=${selectedOwnerId}&page=${historyPage}&pageSize=20`),
        enabled: isHistoryOpen && !!selectedOwnerId,
        staleTime: 0,
        refetchOnWindowFocus: false,
        refetchInterval: query => {
            const jobs = (query.state.data as any)?.results || [];
            return jobs.some((job: any) => ['queued', 'processing'].includes(job.status)) ? 5_000 : false;
        },
    });

    const transferHistoryByDate = useMemo(() => {
        const groups = new Map<string, { label: string; jobs: any[] }>();
        for (const job of transferHistory?.results || []) {
            const startedAt = new Date(job.started_at || job.created_at);
            const dateKey = [
                startedAt.getFullYear(),
                String(startedAt.getMonth() + 1).padStart(2, '0'),
                String(startedAt.getDate()).padStart(2, '0'),
            ].join('-');
            const current = groups.get(dateKey) || {
                label: startedAt.toLocaleDateString('pt-BR'),
                jobs: [],
            };
            current.jobs.push(job);
            groups.set(dateKey, current);
        }
        return Array.from(groups.entries()).map(([dateKey, group]) => ({ dateKey, ...group }));
    }, [transferHistory?.results]);

    // Filtragem local de campanhas
    const filteredPromotions = useMemo(() => {
        if (!Array.isArray(promotions)) return [];
        return promotions.filter((p: Promotion) => {
            const name = p.name || "";
            const id = p.id || "";
            return name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                id.toLowerCase().includes(searchTerm.toLowerCase());
        });
    }, [promotions, searchTerm]);

    const activePromoItems = useMemo(() => {
        return promoItems.filter((item: PromotionItem) => item.status === 'started' || item.status === 'active');
    }, [promoItems]);

    const formatCurrency = (val: any) => {
        const num = parseFloat(val);
        if (isNaN(num)) return "R$ ---";
        return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(num);
    };
    const getStatusBadge = (status: string) => {
        const colors: any = {
            'active': 'bg-emerald-500',
            'started': 'bg-blue-500',
            'finished': 'bg-slate-400',
            'pending': 'bg-amber-500',
            'candidate': 'bg-slate-500'
        };
        return (
            <Badge className={`${colors[status] || 'bg-slate-500'} text-white font-bold uppercase text-[10px]`}>
                {status}
            </Badge>
        );
    };

    // Lógica de Transferência
    const handleAnalyzeTransfer = async () => {
        if (!sourcePromoId || !targetPromoId || !selectedOwnerId) return;
        const source = promotions.find((promotion: any) => promotion.id === sourcePromoId);
        const target = promotions.find((promotion: any) => promotion.id === targetPromoId);
        if (!source || !target) return;
        setIsAnalyzingTransfer(true);
        try {
            const queued = await apiPost('/api/ml/promotions/transfer/analyze', {
                ownerId: selectedOwnerId, sourceId: source.id, sourceName: source.name, sourceType: source.type,
                targetId: target.id, targetName: target.name, targetType: target.type,
            });
            const jobId = queued.job?.id;
            if (!jobId) throw new Error('A fila não retornou o identificador da análise.');
            setAnalysisJobId(jobId);
            const completed = await waitForTransferJob(jobId);
            const analysis = completed.result || {};
            const eligible = analysis.eligible || [];
            setEligibleItems(eligible);
            setIneligibleCount(Number(analysis.ineligible_count || 0));
            setTransferPrices(Object.fromEntries(eligible.map((item: PromotionItem) => [
                item.id, String(item.source_promotional_price || item.price || item.new_price || ''),
            ])));
            setTransferStep('review');
            if (!eligible.length) toast.error('Nenhum anúncio elegível para a campanha de destino.');
        } catch (error: any) {
            toast.error(error.message || 'Não foi possível analisar a elegibilidade.');
        } finally {
            setIsAnalyzingTransfer(false);
        }
    };

    const handleTransfer = async () => {
        if (!sourcePromoId || !targetPromoId || !selectedOwnerId) return;

        const source = promotions.find((p: any) => p.id === sourcePromoId);
        const target = promotions.find((p: any) => p.id === targetPromoId);

        if (!source || !target) return;

        setIsTransferring(true);
        setTransferLog([]);

        try {
            // Chamada para o backend processar a transferência
            // O backend vai retornar um stream ou o resultado final
            const queued = await apiPost('/api/ml/promotions/transfer', {
                analysisJobId,
                prices: Object.fromEntries(eligibleItems.map((item: PromotionItem) => [
                    item.id,
                    Number(transferPrices[item.id] ?? item.price ?? item.new_price ?? 0),
                ]))
            });

            const jobId = queued.job?.id;
            if (!jobId) throw new Error('A fila não retornou o identificador da transferência.');
            await queryClient.invalidateQueries({ queryKey: ['ml-promotion-transfer-history', selectedOwnerId] });
            toast.success('Transferência iniciada em segundo plano. Você pode continuar trabalhando e acompanhar o resultado no histórico.');
            setIsTransferModalOpen(false);
            setTransferStep('selection');
            setTransferPrices({});
            setEligibleItems([]);
            setAnalysisJobId('');
            setSourcePromoId('');
            setTargetPromoId('');
        } catch (error: any) {
            console.error("Erro na transferência:", error);
            toast.error("Erro ao processar transferência: " + (error.response?.data?.message || error.message));
        } finally {
            setIsTransferring(false);
        }
    };

    const sourcePromo = useMemo(() => promotions.find((p: any) => p.id === sourcePromoId), [promotions, sourcePromoId]);
    const targetPromo = useMemo(() => promotions.find((p: any) => p.id === targetPromoId), [promotions, targetPromoId]);

    return (
        <div className="flex-1 flex flex-col min-h-screen bg-slate-50/50">
            {/* Header Padronizado */}
            <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
                <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between max-w-7xl mx-auto w-full">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900">Central de Promoções</h1>
                    </div>

                    <div className="flex items-center gap-3">
                        <Button
                            onClick={() => { setHistoryPage(1); setIsHistoryOpen(true); }}
                            variant="outline"
                            className="h-10 px-3 font-bold rounded-lg"
                            title="Histórico de transferências"
                        >
                            <History className="h-4 w-4" />
                        </Button>
                        <Button
                            onClick={() => setIsTransferModalOpen(true)}
                            variant="default"
                            className="bg-blue-600 hover:bg-blue-700 h-10 px-4 font-bold rounded-lg shadow-sm"
                        >
                            <ArrowRightLeft className="h-4 w-4 mr-2" />
                            Transferir Itens
                        </Button>

                        <Button
                            onClick={() => refetch()}
                            disabled={loadingPromos || isRefetching}
                            variant="outline"
                            className="h-10 px-4 font-bold"
                        >
                            {loadingPromos || isRefetching ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                            ) : (
                                <RefreshCcw className="h-4 w-4 mr-2" />
                            )}
                            Verificar Promoções
                        </Button>
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="max-w-7xl mx-auto w-full p-4 md:p-8 pb-32">
                {!selectedOwnerId ? (
                    <Card className="border-dashed border-2 bg-white/50">
                        <CardContent className="flex flex-col items-center justify-center py-20 text-center">
                            <div className="h-16 w-16 bg-slate-200 rounded-full flex items-center justify-center mb-4">
                                <Package className="h-8 w-8 text-slate-400" />
                            </div>
                            <h3 className="text-lg font-bold text-slate-900">Nenhuma Conta Selecionada</h3>
                            <p className="text-slate-500 max-w-sm mt-2 font-medium">
                                Selecione um cliente no menu lateral para visualizar as promoções disponíveis.
                            </p>
                        </CardContent>
                    </Card>
                ) : (
                    <div className="space-y-6">
                        {/* Filters & Summary */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <Card className="md:col-span-2 shadow-sm border-none overflow-hidden group">
                                <CardContent className="p-4 flex items-center gap-4">
                                    <div className="relative flex-1">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input
                                            placeholder="Filtrar por nome da campanha ou ID..."
                                            className="pl-10 h-10 bg-white border-slate-200 rounded-lg focus-visible:ring-2 focus-visible:ring-blue-500"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                        />
                                    </div>
                                </CardContent>
                            </Card>

                            <Card className="shadow-sm border-none bg-white">
                                <CardContent className="p-4 flex items-center justify-between">
                                    <div>
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Encontrado</p>
                                        <h4 className="text-xl font-bold text-slate-900">{filteredPromotions.length} Campanhas</h4>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        {/* Table */}
                        <Card className="border-none shadow-sm overflow-hidden">
                            <Table>
                                <TableHeader className="bg-white">
                                    <TableRow className="hover:bg-transparent border-slate-100">
                                        <TableHead className="font-bold text-slate-900 py-5">Campanha / ID</TableHead>
                                        <TableHead className="font-bold text-slate-900">Tipo</TableHead>
                                        <TableHead className="font-bold text-slate-900">Status</TableHead>
                                        <TableHead className="font-bold text-slate-900">Vigência</TableHead>
                                        <TableHead className="text-right"></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loadingPromos ? (
                                        Array.from({ length: 5 }).map((_, i) => (
                                            <TableRow key={i}>
                                                <TableCell colSpan={5} className="py-8">
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-10 w-10 bg-slate-100 rounded animate-pulse" />
                                                        <div className="space-y-2">
                                                            <div className="h-4 w-48 bg-slate-100 rounded animate-pulse" />
                                                            <div className="h-3 w-24 bg-slate-50 rounded animate-pulse" />
                                                        </div>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : filteredPromotions.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={5} className="py-20 text-center">
                                                <div className="flex flex-col items-center">
                                                    <Info className="h-8 w-8 text-slate-300 mb-2" />
                                                    <p className="text-slate-500 font-medium">Nenhuma promoção encontrada.</p>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        filteredPromotions.map((promo: Promotion) => (
                                            <TableRow key={promo.id} className="hover:bg-slate-50 transition-colors border-slate-50 group">
                                                <TableCell className="py-4">
                                                    <div className="flex flex-col">
                                                        <span className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                                                            {promo.name}
                                                        </span>
                                                        <span className="text-[11px] font-medium text-slate-400 tracking-tight">#{promo.id}</span>
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant="outline" className="text-[10px] font-bold border-slate-200">
                                                        {promo.type.replace(/_/g, ' ')}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell>
                                                    {getStatusBadge(promo.status)}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="flex items-center gap-2 text-slate-500 text-[12px] font-medium">
                                                        <Calendar className="h-3 w-3" />
                                                        {promo.start_date ? new Date(promo.start_date).toLocaleDateString('pt-BR') : '-'}
                                                        <span>até</span>
                                                        {(promo.deadline_date || promo.finish_date) ? new Date(promo.deadline_date || promo.finish_date || '').toLocaleDateString('pt-BR') : '-'}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="hover:bg-blue-50 hover:text-blue-600 rounded-lg"
                                                        onClick={() => setSelectedPromo(promo)}
                                                    >
                                                        Ver Itens
                                                        <ChevronRight className="h-4 w-4 ml-1" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </Card>
                    </div>
                )}
            </div>

            {/* Modal de Itens */}
            <Dialog open={!!selectedPromo} onOpenChange={() => setSelectedPromo(null)}>
                <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-none shadow-2xl">
                    <DialogHeader className="p-6 bg-[#0E2C49] text-white">
                        <div className="flex items-center justify-between mb-2">
                            <Badge className="bg-blue-500 text-white border-none">{selectedPromo?.type}</Badge>
                            {!loadingItems && (
                                <div className="flex items-center gap-4">
                                    <div className="text-right">
                                        <p className="text-[10px] uppercase font-bold text-slate-400 tracking-widest">Total na Campanha</p>
                                        <p className="text-sm font-black">{totalItems}</p>
                                    </div>
                                    <div className="text-right border-l border-white/10 pl-4">
                                        <p className="text-[10px] uppercase font-bold text-emerald-400 tracking-widest">Anúncios Ativos</p>
                                        <p className="text-sm font-black text-emerald-400">{activePromoItems.length}</p>
                                    </div>
                                </div>
                            )}
                        </div>
                        <DialogTitle className="text-2xl font-black tracking-tight">{selectedPromo?.name}</DialogTitle>
                        <DialogDescription className="text-slate-400 font-medium">
                            Listagem completa dos itens participando desta campanha.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto p-6 bg-slate-50">
                        {loadingItems ? (
                            <div className="flex flex-col items-center justify-center py-20 gap-4">
                                <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
                                <p className="text-slate-500 font-bold animate-pulse text-center">
                                    Coletando itens do Mercado Livre...<br />
                                    <span className="text-xs font-medium text-slate-400 italic">(Isso pode levar alguns segundos para campanhas grandes)</span>
                                </p>
                            </div>
                        ) : promoItems.length === 0 ? (
                            <div className="text-center py-20 bg-white rounded-2xl border-2 border-dashed">
                                <Package className="h-12 w-12 text-slate-200 mx-auto mb-4" />
                                <p className="text-slate-500 font-bold">Nenhum item participando desta promoção.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-4">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="border-slate-200">
                                            <TableHead className="font-bold">Item ID</TableHead>
                                            <TableHead className="font-bold">Preço Original</TableHead>
                                            <TableHead className="font-bold text-blue-600">Preço Promo</TableHead>
                                            <TableHead className="font-bold text-center">Desconto</TableHead>
                                            <TableHead className="text-right"></TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {promoItems.map((item: PromotionItem) => {
                                            const price = item.price || item.new_price;
                                            const discount = price ? ((item.original_price - price) / item.original_price) * 100 : 0;
                                            return (
                                                <TableRow key={item.id} className="bg-white hover:bg-white/80 border-slate-100 transition-colors">
                                                    <TableCell className="font-bold text-slate-700">
                                                        <div className="flex items-center gap-2">
                                                            {item.id}
                                                            <a href={`https://www.mercadolivre.com.br/p/${item.id}`} target="_blank" rel="noreferrer">
                                                                <ExternalLink className="h-3 w-3 text-slate-400 hover:text-blue-500" />
                                                            </a>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-slate-400 line-through text-[12px]">
                                                        {formatCurrency(item.original_price)}
                                                    </TableCell>
                                                    <TableCell className="font-black text-blue-600">
                                                        {price ? formatCurrency(price) : "---"}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        {discount > 0 ? (
                                                            <Badge className="bg-emerald-100 text-emerald-700 border-none font-black">
                                                                -{discount.toFixed(0)}%
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-slate-300">-</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        {getStatusBadge(item.status)}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </div>

                    <div className="p-4 bg-white border-t flex justify-end">
                        <Button onClick={() => setSelectedPromo(null)} className="font-bold px-8">Fechar</Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isHistoryOpen} onOpenChange={setIsHistoryOpen}>
                <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2"><History className="h-5 w-5" /> Histórico de transferências</DialogTitle>
                        <DialogDescription>Inclusões solicitadas para a conta selecionada. A campanha de origem é preservada.</DialogDescription>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                        {loadingHistory ? <div className="py-16 flex justify-center"><Loader2 className="h-7 w-7 animate-spin" /></div> :
                            !transferHistory?.results?.length ? <div className="py-16 text-center text-sm text-slate-500">Nenhuma transferência registrada.</div> :
                                transferHistoryByDate.map(group => <section key={group.dateKey} className="space-y-2">
                                    <div className="sticky top-0 z-10 rounded-lg bg-slate-100 px-4 py-2 text-sm font-black text-slate-800 shadow-sm">
                                        {group.label}
                                    </div>
                                    <div className="ml-3 space-y-2 border-l-2 border-slate-200 pl-4">
                                        {group.jobs.map((job: any) => {
                                            const rows = job.result?.results || [];
                                            const succeeded = rows.filter((row: any) => row.success === true).length;
                                            const accepted = rows.filter((row: any) => row.outcome === 'accepted_pending_confirmation').length;
                                            const inconclusive = rows.filter((row: any) => row.outcome === 'inconclusive_pending_reconciliation').length;
                                            const failed = rows.filter((row: any) => row.success === false).length;
                                            const startedAt = new Date(job.started_at || job.created_at);
                                            return <details key={job.id} className="group rounded-xl border bg-white shadow-sm">
                                                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
                                                    <div className="flex min-w-0 items-center gap-3">
                                                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90" />
                                                        <div className="min-w-0">
                                                            <div className="font-black text-slate-900">{startedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                                                            <div className="truncate text-xs text-slate-500">{job.source_name || job.source_id} → {job.target_name || job.target_id}</div>
                                                        </div>
                                                    </div>
                                                    <Badge variant="outline">{job.status === 'completed' ? `${succeeded} confirmado · ${accepted} aceito/aguardando · ${inconclusive} inconclusivo · ${failed} falha` : `${job.status} · ${job.progress || 0}%`}</Badge>
                                                </summary>
                                                <div className="space-y-3 border-t px-4 pb-4 pt-3">
                                                    <div>
                                                        <div className="font-bold text-slate-900">{job.source_name || job.source_id} <ArrowRight className="inline h-4 w-4 mx-1" /> {job.target_name || job.target_id}</div>
                                                        <div className="text-xs text-slate-500">{job.source_type} · {job.source_id} → {job.target_type} · {job.target_id}</div>
                                                    </div>
                                                    {job.error_message && <div className="text-sm text-red-600">{job.error_message}</div>}
                                                    {rows.length > 0 && <div className="overflow-x-auto rounded-lg border">
                                                        <Table><TableHeader><TableRow>
                                                            <TableHead>Anúncio</TableHead><TableHead>Resultado</TableHead><TableHead className="text-right">Valor na origem</TableHead><TableHead className="text-right">Valor no destino</TableHead><TableHead>Detalhe</TableHead>
                                                        </TableRow></TableHeader><TableBody>
                                                            {rows.map((row: any) => <TableRow key={row.item_id}>
                                                                <TableCell className="font-medium">{row.item_id}</TableCell>
                                                                <TableCell>{row.outcome === 'accepted_pending_confirmation' ? 'Aceito / aguardando' : row.outcome === 'inconclusive_pending_reconciliation' ? 'Inconclusivo' : row.success === true ? 'Confirmado' : 'Falha'}</TableCell>
                                                                <TableCell className="text-right">{row.source_price ? formatCurrency(row.source_price) : '—'}</TableCell>
                                                                <TableCell className="text-right">{row.destination_price ? formatCurrency(row.destination_price) : row.requested_destination_price ? formatCurrency(row.requested_destination_price) : 'Definido pelo ML'}</TableCell>
                                                                <TableCell className="max-w-[320px] text-xs text-slate-500">{row.message}</TableCell>
                                                            </TableRow>)}
                                                        </TableBody></Table>
                                                    </div>}
                                                </div>
                                            </details>;
                                        })}
                                    </div>
                                </section>)}
                    </div>
                    <div className="flex items-center justify-between border-t pt-4">
                        <span className="text-xs text-slate-500">{transferHistory?.paging?.total || 0} registro(s)</span>
                        <div className="flex gap-2">
                            <Button variant="outline" size="sm" disabled={historyPage <= 1} onClick={() => setHistoryPage(page => page - 1)}>Anterior</Button>
                            <Button variant="outline" size="sm" disabled={historyPage * 20 >= Number(transferHistory?.paging?.total || 0)} onClick={() => setHistoryPage(page => page + 1)}>Próxima</Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
            {/* Modal de Transferência */}
            <Dialog
                open={isTransferModalOpen}
                onOpenChange={(open) => {
                    if (!isTransferring) {
                        setIsTransferModalOpen(open);
                        if (!open) {
                            setTransferStep('selection');
                            setSourcePromoId("");
                            setTargetPromoId("");
                            setTransferLog([]);
                            setTransferPrices({});
                            setAnalysisJobId('');
                        }
                    }
                }}
            >
                <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-none shadow-2xl bg-white">
                    <DialogHeader className="p-6 bg-slate-900 text-white">
                        <div className="flex items-center gap-3 mb-1">
                            <div className="h-8 w-8 bg-blue-500 rounded-lg flex items-center justify-center">
                                <ArrowRightLeft className="h-5 w-5 text-white" />
                            </div>
                            <DialogTitle className="text-xl font-bold">Transferência de Campanha</DialogTitle>
                        </div>
                        <DialogDescription className="text-slate-400">
                            Adicione anúncios à campanha de destino sem removê-los da campanha de origem.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto p-6 space-y-6">
                        {transferStep === 'selection' ? (
                            <>
                                {/* Seleção de Campanhas */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                                    <div className="space-y-3">
                                        <label className="text-xs font-black uppercase text-slate-400 tracking-widest">Campanha de Origem</label>
                                        <Select value={sourcePromoId} onValueChange={(value) => {
                                            setSourcePromoId(value);
                                            setTransferStep('selection');
                                            setEligibleItems([]);
                                            setTransferPrices({});
                                            setAnalysisJobId('');
                                        }} disabled={isTransferring}>
                                            <SelectTrigger className="h-12 bg-white border-slate-200">
                                                <SelectValue placeholder="Selecione a origem..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {promotions.filter((p: any) => p.status === 'started' || p.status === 'active').map((promo: any) => (
                                                    <SelectItem key={promo.id} value={promo.id}>
                                                        {promo.name} ({promo.type})
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-3">
                                        <label className="text-xs font-black uppercase text-slate-400 tracking-widest">Campanha de Destino</label>
                                        <Select value={targetPromoId} onValueChange={(value) => {
                                            setTargetPromoId(value);
                                            setTransferStep('selection');
                                            setEligibleItems([]);
                                            setTransferPrices({});
                                            setAnalysisJobId('');
                                        }} disabled={isTransferring}>
                                            <SelectTrigger className="h-12 bg-white border-slate-200">
                                                <SelectValue placeholder="Selecione o destino..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {promotions.filter((p: any) =>
                                                    p.id !== sourcePromoId && supportedTransferTargetTypes.has(String(p.type || ''))
                                                ).map((promo: any) => (
                                                    <SelectItem key={promo.id} value={promo.id}>
                                                        {promo.name} ({promo.type})
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                {/* Preview de Itens */}
                                {sourcePromoId && (
                                    <div className="space-y-4 animate-in fade-in slide-in-from-top-4 duration-500">
                                        <div className="flex items-center justify-between border-b pb-2">
                                            <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                                <Package className="h-4 w-4 text-blue-500" />
                                                Anúncios Ativos para Migração
                                            </h4>
                                            <Badge variant="secondary" className="bg-blue-50 text-blue-700 font-bold">
                                                {activePreviewItems.length} Itens Identificados
                                            </Badge>
                                        </div>

                                        {isLoadingPreview ? (
                                            <div className="py-12 flex flex-col items-center justify-center gap-3">
                                                <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
                                                <p className="text-xs font-bold text-slate-400 uppercase tracking-tighter">Carregando itens ativos...</p>
                                            </div>
                                        ) : activePreviewItems.length === 0 ? (
                                            <div className="py-12 text-center bg-slate-50 rounded-xl border-2 border-dashed">
                                                <Info className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                                                <p className="text-sm font-bold text-slate-500">Nenhum anúncio ativo encontrado nesta campanha.</p>
                                            </div>
                                        ) : (
                                            <div className="border rounded-xl overflow-hidden bg-white shadow-sm max-h-[300px] overflow-y-auto">
                                                <Table>
                                                    <TableHeader className="bg-slate-50 sticky top-0 z-10">
                                                        <TableRow className="hover:bg-transparent">
                                                            <TableHead className="text-[10px] font-black uppercase text-slate-500">Item ID</TableHead>
                                                            <TableHead className="text-[10px] font-black uppercase text-slate-500 text-right">Preço Orig.</TableHead>
                                                            <TableHead className="text-[10px] font-black uppercase text-blue-600 text-right">Preço Promo</TableHead>
                                                            <TableHead className="text-[10px] font-black uppercase text-emerald-600 text-center">Desconto</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {activePreviewItems.map((item: any) => {
                                                            const price = Number(item.price ?? item.new_price ?? 0);
                                                            const discount = price ? ((item.original_price - price) / item.original_price) * 100 : 0;
                                                            return (
                                                                <TableRow key={item.id} className="hover:bg-slate-50/50">
                                                                    <TableCell className="py-2 font-bold text-slate-700 text-xs">{item.id}</TableCell>
                                                                    <TableCell className="py-2 text-right text-slate-400 line-through text-[11px]">
                                                                        {formatCurrency(item.original_price)}
                                                                    </TableCell>
                                                                    <TableCell className="py-2 text-right font-black text-blue-600 text-xs">{formatCurrency(price)}</TableCell>
                                                                    <TableCell className="py-2 text-center">
                                                                        <Badge className="bg-emerald-50 text-emerald-700 border-none text-[10px] font-black">
                                                                            -{discount.toFixed(0)}%
                                                                        </Badge>
                                                                    </TableCell>
                                                                </TableRow>
                                                            );
                                                        })}
                                                    </TableBody>
                                                </Table>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </>
                        ) : transferStep === 'review' ? (
                            <div className="space-y-5">
                                <div className="rounded-xl border bg-slate-50 p-4">
                                    <h4 className="font-bold text-slate-900">Anúncios elegíveis para o destino</h4>
                                    <p className="mt-1 text-sm text-slate-600">{eligibleItems.length} elegível(is). {ineligibleCount} anúncio(s) foram descartados por não estarem disponíveis no destino.</p>
                                </div>
                                {eligibleItems.length > 0 ? <div className="max-h-[420px] overflow-y-auto rounded-xl border bg-white">
                                    <Table>
                                        <TableHeader className="sticky top-0 bg-slate-50">
                                            <TableRow>
                                                <TableHead>Anúncio</TableHead>
                                                <TableHead className="text-right">Preço original</TableHead>
                                                <TableHead className="text-right">Preço na origem</TableHead>
                                                <TableHead className="text-center">Desconto atual</TableHead>
                                                <TableHead className="text-right">Preço no destino</TableHead>
                                                <TableHead className="text-right">Faixa permitida</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>{eligibleItems.map(item => {
                                            const originalPrice = Number(item.source_original_price ?? item.original_price ?? 0);
                                            const promotionalPrice = Number(item.source_promotional_price ?? item.price ?? item.new_price ?? 0);
                                            const hasReportedDiscount = item.source_discount_percentage !== null && item.source_discount_percentage !== undefined;
                                            const discount = hasReportedDiscount && Number.isFinite(Number(item.source_discount_percentage))
                                                ? Number(item.source_discount_percentage)
                                                : originalPrice > 0 && promotionalPrice > 0
                                                    ? ((originalPrice - promotionalPrice) / originalPrice) * 100
                                                    : 0;
                                            return <TableRow key={item.id}>
                                            <TableCell className="font-medium">{item.id}</TableCell>
                                            <TableCell className="text-right text-slate-400 line-through">{formatCurrency(originalPrice)}</TableCell>
                                            <TableCell className="text-right font-semibold">{formatCurrency(promotionalPrice)}</TableCell>
                                            <TableCell className="text-center">
                                                <Badge variant="secondary" className="font-semibold">-{Math.max(0, discount).toFixed(1)}%</Badge>
                                            </TableCell>
                                            <TableCell className="text-right"><Input
                                                type="number" min="0.01" step="0.01"
                                                className="ml-auto h-9 w-36 text-right"
                                                value={transferPrices[item.id] ?? ''}
                                                disabled={!['DEAL', 'SELLER_CAMPAIGN'].includes(String(targetPromo?.type || ''))}
                                                title={['DEAL', 'SELLER_CAMPAIGN'].includes(String(targetPromo?.type || '')) ? 'Valor enviado ao destino' : 'Valor definido pelo Mercado Livre'}
                                                onChange={event => setTransferPrices(current => ({ ...current, [item.id]: event.target.value }))}
                                            /></TableCell>
                                            <TableCell className="text-right text-xs text-slate-500">{item.min_discounted_price || item.max_discounted_price ? `${item.min_discounted_price ? formatCurrency(Number(item.min_discounted_price)) : '—'} a ${item.max_discounted_price ? formatCurrency(Number(item.max_discounted_price)) : '—'}` : 'Não informada'}</TableCell>
                                        </TableRow>})}</TableBody>
                                    </Table>
                                </div> : <div className="rounded-xl border border-dashed py-12 text-center text-sm text-slate-500">Nenhum anúncio poderá ser adicionado a esta campanha.</div>}
                            </div>
                        ) : (
                            /* Etapa de Processamento (Log) */
                            <div className="space-y-6 animate-in fade-in zoom-in-95">
                                <div className="p-6 bg-slate-900 rounded-2xl text-white relative overflow-hidden">
                                    <div className="relative z-10">
                                        <div className="flex items-center justify-between mb-4">
                                            <div>
                                                <p className="text-[10px] font-black uppercase text-blue-400 tracking-widest">Processando Transferência</p>
                                                <h4 className="text-2xl font-black">{sourcePromo?.name} <ArrowRight className="inline h-5 w-5 mx-2 text-slate-500" /> {targetPromo?.name}</h4>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-3xl font-black text-blue-500">{transferProgress}%</p>
                                            </div>
                                        </div>
                                        <Progress value={transferProgress} className="h-3 bg-white/10" indicatorClassName="bg-blue-500" />
                                    </div>
                                    <div className="absolute top-0 right-0 p-4 opacity-10">
                                        <ArrowRightLeft className="h-24 w-24" />
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <h5 className="text-xs font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
                                        <Info className="h-3 w-3" />
                                        Log de Operações
                                    </h5>
                                    <div className="border rounded-2xl overflow-hidden bg-slate-50 max-h-80 overflow-y-auto shadow-inner">
                                        <Table>
                                            <TableBody>
                                                {transferLog.length === 0 ? (
                                                    <TableRow>
                                                        <TableCell className="text-center py-16">
                                                            <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-500 mb-3" />
                                                            <p className="text-sm font-bold text-slate-500">Iniciando migração segura...</p>
                                                            <p className="text-[11px] text-slate-400 mt-1">Verificando tokens e permissões do Mercado Livre</p>
                                                        </TableCell>
                                                    </TableRow>
                                                ) : (
                                                    transferLog.map((log, idx) => (
                                                        <TableRow key={idx} className="border-slate-100 hover:bg-white transition-colors">
                                                            <TableCell className="py-3 pl-6">
                                                                <span className="font-mono text-[12px] font-bold text-slate-600">{log.item_id}</span>
                                                            </TableCell>
                                                            <TableCell className="py-3">
                                                                {log.success ? (
                                                                    <div className="flex items-center text-emerald-600 gap-1.5 bg-emerald-50 px-2 py-1 rounded-md w-fit">
                                                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                                                        <span className="text-[10px] font-black uppercase">Sucesso</span>
                                                                    </div>
                                                                ) : (
                                                                    <div className="flex items-center text-red-500 gap-1.5 bg-red-50 px-2 py-1 rounded-md w-fit">
                                                                        <XCircle className="h-3.5 w-3.5" />
                                                                        <span className="text-[10px] font-black uppercase">Falha</span>
                                                                    </div>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="py-3 pr-6 text-right">
                                                                <div className="flex flex-col items-end gap-0.5">
                                                                    <span className="text-[11px] font-bold text-slate-600">{log.message}</span>
                                                                    {!log.success && (log.status || log.code) && <span className="text-[10px] text-slate-400">
                                                                        {[log.status && `HTTP ${log.status}`, log.code].filter(Boolean).join(' • ')}
                                                                    </span>}
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                    ))
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="p-6 bg-slate-50 border-t flex items-center justify-between">
                        <Button
                            variant="ghost"
                            onClick={() => {
                                setIsTransferModalOpen(false);
                                setTransferStep('selection');
                                setTransferLog([]);
                                setTransferPrices({});
                                setAnalysisJobId('');
                                setSourcePromoId("");
                                setTargetPromoId("");
                            }}
                            disabled={isTransferring}
                            className="font-bold text-slate-500"
                        >
                            {transferStep === 'processing' ? "Fechar" : "Cancelar"}
                        </Button>

                        {transferStep === 'selection' && (
                            <Button
                                onClick={handleAnalyzeTransfer}
                                disabled={!sourcePromoId || !targetPromoId || isAnalyzingTransfer || activePreviewItems.length === 0}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-8 h-11 rounded-xl shadow-lg shadow-blue-900/20"
                            >
                                {isAnalyzingTransfer ? (
                                    <>
                                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                        Analisando elegibilidade...
                                    </>
                                ) : (
                                    <>
                                        Confirmar Transferência
                                        <ArrowRight className="h-4 w-4 ml-2" />
                                    </>
                                )}
                            </Button>
                        )}
                        {transferStep === 'review' && <div className="flex gap-2">
                            <Button variant="outline" onClick={() => setTransferStep('selection')}>Voltar</Button>
                            <Button
                                onClick={handleTransfer}
                                disabled={!eligibleItems.length || isTransferring || eligibleItems.some(item => ['DEAL', 'SELLER_CAMPAIGN'].includes(String(targetPromo?.type || '')) && Number(transferPrices[item.id]) <= 0)}
                            >
                                Confirmar adição ao destino
                            </Button>
                        </div>}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
