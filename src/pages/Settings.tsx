import React, { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { RobotAccountSettings } from "@/components/RobotAccountSettings";
import { Bot } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiGet, apiPut, apiPost } from "@/lib/api";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAccountSelection } from "@/hooks/useAccountSelection";
import { formatCPFCNPJ, formatPhone, formatCardNumber, formatExpiry, formatName, cn } from "@/lib/utils";
import {
    User,
    Settings as SettingsIcon,
    Link,
    Percent,
    CheckCircle2,
    AlertCircle,
    RefreshCw,
    ShieldCheck,
    Receipt,
    Wallet,
    Calendar,
    Download,
    CreditCard as CardIcon,
    Package,
    Info,
    Loader2
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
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
import { Zap, Rocket, BarChart3, Clock, XCircle } from "lucide-react";

interface MLAccount {
    owner_id: string;
    ml_user_id: string;
    ml_user_data: any;
    client_name?: string | null;
    tax_rate?: number | null;
    health_threshold?: number | null;
    experience_threshold?: number | null;
    low_stock_threshold?: number | null;
    is_robot_active?: boolean;
}

export default function Settings() {
    const { user, roleData, tier, loading: authLoading } = useAuth();
    const { selectedOwnerId, setSelectedAccount } = useAccountSelection();
    const queryClient = useQueryClient();
    const { toast } = useToast();
    const isMarketResearchOnly =
        roleData?.plano?.trim().toLowerCase() === "pesquisa de mercado";
    const [accounts, setAccounts] = useState<MLAccount[]>([]);
    const [taxRates, setTaxRates] = useState<Record<string, string>>({});
    const [billingInfo, setBillingInfo] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [savingTax, setSavingTax] = useState<string | null>(null);
    const [loadingBilling, setLoadingBilling] = useState(false);
    const [isUpdatingCard, setIsUpdatingCard] = useState(false);
    const [isCancellationModalOpen, setIsCancellationModalOpen] = useState(false);
    const [savingConfig, setSavingConfig] = useState<string | null>(null);
    const [accountConfigs, setAccountConfigs] = useState<Record<string, any>>({});
    const isPublicidade = roleData?.plano?.trim().toLowerCase() === "publicidade";
    // ?tab=robo abre direto na aba do robô (link da tela de Alertas).
    const [activeTab, setActiveTab] = useState(() => (new URLSearchParams(window.location.search).get("tab") === "robo" ? "robo" : "geral"));
    const [isDisconnectModalOpen, setIsDisconnectModalOpen] = useState(false);
    const [accountToDisconnect, setAccountToDisconnect] = useState<MLAccount | null>(null);
    const [isDisconnecting, setIsDisconnecting] = useState(false);
    const [recalcDialogOpen, setRecalcDialogOpen] = useState(false);
    const [isRecalculating, setIsRecalculating] = useState(false);
    const [lastUpdatedOwnerId, setLastUpdatedOwnerId] = useState<string | null>(null);
    const [cardFormData, setCardFormData] = useState({
        name: "",
        cpfCnpj: "",
        phone: "",
        cardNumber: "",
        cardExpiry: "",
        cardCvv: ""
    });


    useEffect(() => {
        if (!authLoading) {
            fetchAccounts();
        }
    }, [authLoading, tier]);


    useEffect(() => {
        if (!authLoading && activeTab === 'faturamento') {
            fetchBillingInfo();
        }
    }, [authLoading, activeTab]);

    const fetchBillingInfo = async () => {
        // Permitimos buscar mesmo no free para que o backend faça o sync com Asaas
        // se houver uma assinatura em aberto
        try {
            setLoadingBilling(true);
            const data = await apiGet("/api/asaas/billing");
            setBillingInfo(data);

            // Pré-preencher dados do formulário se disponíveis
            if (data?.subscription) {
                setCardFormData(prev => ({
                    ...prev,
                    name: data.subscription.customer_name || user?.user_metadata?.full_name || "",
                    phone: data.subscription.customer_phone || "",
                }));
            }
        } catch (error) {
            console.error("Error fetching billing:", error);
        } finally {
            setLoadingBilling(false);
        }
    };

    const fetchAccounts = async () => {
        try {
            setLoading(true);
            const data = await apiGet("/api/ml/accounts");
            const accountsList = data?.accounts || [];
            setAccounts(accountsList);

            // Initialize tax rates and configs state
            const rates: Record<string, string> = {};
            const configs: Record<string, any> = {};
            accountsList.forEach((acc: any) => {
                rates[acc.owner_id] = (acc.tax_rate ?? 0).toString();
                configs[acc.owner_id] = {
                    health_threshold: acc.health_threshold ?? 60,
                    experience_threshold: acc.experience_threshold ?? 100,
                    low_stock_threshold: acc.low_stock_threshold ?? 5,
                    is_robot_active: acc.is_robot_active ?? true
                };
            });
            setTaxRates(rates);
            setAccountConfigs(configs);
        } catch (error) {
            console.error("Error fetching accounts:", error);
            toast({
                title: "Erro",
                description: "Não foi possível carregar suas configurações",
                variant: "destructive",
             });
        } finally {
            setLoading(false);
        }
    };


    const handleUpdateTaxRate = async (ownerId: string, silent = false) => {
        const value = parseFloat(taxRates[ownerId]?.replace(',', '.') || '0');

        if (Number.isNaN(value) || value < 0 || value > 100) {
            toast({
                title: "Valor inválido",
                description: "Informe um percentual entre 0 e 100",
                variant: "destructive",
            });
            return;
        }

        try {
            setSavingTax(ownerId);
            await apiPut('/api/auth/update-client', {
                owner_id: ownerId,
                tax_rate: value,
            });

            toast({
                title: "Sucesso",
                description: "Alíquota de imposto atualizada",
            });

            if (!silent) {
                // Abrir modal de recalculo
                setLastUpdatedOwnerId(ownerId);
                setRecalcDialogOpen(true);
            }
        } catch (error: any) {
            toast({
                title: "Erro ao atualizar",
                description: error.message,
                variant: "destructive",
            });
        } finally {
            setSavingTax(null);
        }
    };

    const handleUpdateAccountConfig = async (ownerId: string) => {
        const config = accountConfigs[ownerId];
        try {
            setSavingConfig(ownerId);
            await apiPut('/api/auth/update-client', {
                owner_id: ownerId,
                ...config
            });

            toast({
                title: "Configuração Salva",
                description: "As preferências da conta foram atualizadas",
            });
        } catch (error: any) {
            toast({
                title: "Erro ao salvar",
                description: error.message,
                variant: "destructive",
            });
        } finally {
            setSavingConfig(null);
        }
    };

    const handleDisconnect = async () => {
        if (!accountToDisconnect) return;
        setIsDisconnecting(true);
        try {
            await apiPost('/api/ml/disconnect', { owner_id: accountToDisconnect.owner_id });
            
            // Limpa o cache local
            if (user) {
                localStorage.removeItem(`pricing_cache_${user.id}_${accountToDisconnect.owner_id}`);
                localStorage.removeItem(`dashboard_cache_${user.id}`);
            }

            // Remove os itens do React Query cache
            queryClient.removeQueries({ queryKey: ["listings", accountToDisconnect.owner_id] });
            queryClient.removeQueries({ queryKey: ["pricing"] });
            queryClient.removeQueries({ queryKey: ["dashboard"] });
            queryClient.removeQueries({ queryKey: ["ml-accounts"] });
            queryClient.invalidateQueries({ queryKey: ["ml-accounts"] });
            // O hook useMLAccounts (seletor/AccountSwitcher) usa a chave ["mlAccounts"];
            // sem invalidar essa, o seletor segue mostrando a conta desconectada (cache).
            queryClient.invalidateQueries({ queryKey: ["mlAccounts"] });

            if (selectedOwnerId === accountToDisconnect.owner_id) {
                setSelectedAccount(null);
            }

            toast({ title: "Sucesso", description: "Conta desconectada e dados limpos" });
            fetchAccounts();
            setIsDisconnectModalOpen(false);
            setAccountToDisconnect(null);
        } catch (error: any) {
            toast({ title: "Erro ao desconectar", description: error.message, variant: "destructive" });
        } finally {
            setIsDisconnecting(false);
        }
    };

    const handleUpdateCard = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!cardFormData.cardNumber || !cardFormData.cardExpiry || !cardFormData.cardCvv) {
            toast({ title: "Erro", description: "Preencha todos os dados do cartão", variant: "destructive" });
            return;
        }

        try {
            setLoadingBilling(true);
            const [month, year] = cardFormData.cardExpiry.split('/');
            const expiryYear = year ? (year.length === 2 ? '20' + year : year) : '';

            await apiPost("/api/asaas/update-card", {
                creditCard: {
                    holderName: cardFormData.name,
                    number: cardFormData.cardNumber.replace(/\D/g, ''),
                    expiryMonth: month,
                    expiryYear: expiryYear,
                    ccv: cardFormData.cardCvv
                },
                creditCardHolderInfo: {
                    name: cardFormData.name,
                    email: user?.email,
                    cpfCnpj: cardFormData.cpfCnpj.replace(/\D/g, ''),
                    postalCode: "00000000",
                    addressNumber: "1",
                    phone: cardFormData.phone.replace(/\D/g, '')
                }
            });

            toast({ title: "Sucesso", description: "Cartão atualizado com sucesso!" });
            setIsUpdatingCard(false);
            fetchBillingInfo();
        } catch (error: any) {
            toast({ title: "Erro ao atualizar", description: error.message, variant: "destructive" });
        } finally {
            setLoadingBilling(false);
        }
    };

    const handleCancelSubscription = async () => {
        try {
            setLoadingBilling(true);
            await apiPost("/api/asaas/cancel-subscription", {});
            toast({
                title: "Cancelamento solicitado",
                description: "Sua renovação foi interrompida. O acesso continuará ativo até o fim do período pago."
            });
            setIsCancellationModalOpen(false);
            fetchBillingInfo();
        } catch (error: any) {
            toast({ title: "Erro ao cancelar", description: error.message, variant: "destructive" });
        } finally {
            setLoadingBilling(false);
        }
    };

    const handleRecalculateAll = async () => {
        if (!lastUpdatedOwnerId) return;

        try {
            setIsRecalculating(true);
            const currentTax = parseFloat(taxRates[lastUpdatedOwnerId]?.replace(',', '.') || '0');
            
            await apiPost('/api/ml/prices/recalculate-all', {
                owner_id: lastUpdatedOwnerId,
                tax_rate: currentTax
            });

            toast({
                title: "Recalculo Concluído",
                description: "Todos os seus anúncios foram atualizados com a nova alíquota.",
            });
            setRecalcDialogOpen(false);
            queryClient.invalidateQueries({ queryKey: ["listings", lastUpdatedOwnerId] });
        } catch (error: any) {
            console.error("Error recalculating:", error);
            toast({
                title: "Erro no Recalculo",
                description: error.message || "Não foi possível recalcular todos os itens.",
                variant: "destructive",
            });
        } finally {
            setIsRecalculating(false);
        }
    };

    const getAccountName = (account: MLAccount) => {
        if (!account) return "Conta Desconhecida";
        return account.client_name || account.ml_user_data?.nickname || `Conta ${account.ml_user_id}`;
    };

    if (authLoading) {
        return (
            <div className="flex-1 flex items-center justify-center min-h-screen bg-slate-50">
                <RefreshCw className="h-8 w-8 animate-spin text-blue-500" />
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col">
            {/* Header */}
            <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
                <div className="px-6 py-4 flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900">Configurações</h1>
                    </div>
                </div>
            </div>
            <div className="flex-1 p-6 space-y-8 bg-slate-50/50">

                {/* Banner de Aviso de Pagamento Atrasado (CTO: Grace Period) */}
                {billingInfo?.subscription?.status === 'past_due' && (
                    <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-r-xl flex items-center justify-between animate-in fade-in slide-in-from-top-4 duration-500">
                        <div className="flex items-center gap-3">
                            <AlertCircle className="h-5 w-5 text-red-600" />
                            <div>
                                <p className="text-red-800 font-bold">Problema no faturamento detectado!</p>
                                <p className="text-red-700 text-sm">
                                    Tivemos um erro na sua última cobrança. Você tem <span className="font-bold underline">5 dias de carência</span> para regularizar antes do bloqueio total.
                                </p>
                            </div>
                        </div>
                        <Button
                            variant="destructive"
                            size="sm"
                            className="font-bold"
                            onClick={() => setIsUpdatingCard(true)}
                        >
                            Atualizar Cartão
                        </Button>
                    </div>
                )}

                <Tabs value={activeTab === "robo" && !isPublicidade ? "geral" : activeTab} onValueChange={setActiveTab} className="space-y-6">
                    <TabsList className="bg-white border p-1 rounded-xl w-fit">
                        <TabsTrigger value="geral" className="rounded-lg px-6 py-2.5 data-[state=active]:bg-slate-900 data-[state=active]:text-white transition-all">
                            <SettingsIcon className="h-4 w-4 mr-2" />
                            Geral
                        </TabsTrigger>
                        {isPublicidade && (
                            <TabsTrigger value="robo" className="rounded-lg px-6 py-2.5 data-[state=active]:bg-slate-900 data-[state=active]:text-white transition-all">
                                <Bot className="h-4 w-4 mr-2" />
                                Robô
                            </TabsTrigger>
                        )}
                        {tier !== 'full' && (
                            <TabsTrigger value="faturamento" className="rounded-lg px-6 py-2.5 data-[state=active]:bg-slate-900 data-[state=active]:text-white transition-all">
                                <Receipt className="h-4 w-4 mr-2" />
                                Faturamento
                            </TabsTrigger>
                        )}
                    </TabsList>

                    {isPublicidade && (
                        <TabsContent value="robo" className="max-w-3xl outline-none">
                            <RobotAccountSettings />
                        </TabsContent>
                    )}

                    <TabsContent value="geral" className="space-y-8 max-w-5xl outline-none">
                        {/* Perfil do Usuário */}
                        <Card className="border-none shadow-sm overflow-hidden">
                            <CardHeader className="bg-white border-b pb-4">
                                <div className="flex items-center gap-2">
                                    <div className="p-2 bg-blue-50 rounded-lg">
                                        <User className="h-5 w-5 text-blue-600" />
                                    </div>
                                    <div>
                                        <CardTitle className="text-lg">Perfil do Usuário</CardTitle>
                                        <CardDescription>Suas informações de acesso</CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="p-6 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label className="text-slate-500 text-xs font-bold uppercase">E-mail</Label>
                                        <Input value={user?.email || ""} disabled className="bg-slate-50 border-slate-200" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-slate-500 text-xs font-bold uppercase">ID do Usuário</Label>
                                        <Input value={user?.id || ""} disabled className="bg-slate-50 border-slate-200" />
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Integração Canva - REMOVIDO */}


                        {/* Resumo do Plano */}
                        <Card className="border-none shadow-sm overflow-hidden">
                            <CardHeader className="bg-white border-b pb-4">
                                <div className="flex items-center gap-2">
                                    <div className="p-2 bg-purple-50 rounded-lg">
                                        <CardIcon className="h-5 w-5 text-purple-600" />
                                    </div>
                                    <div>
                                        <CardTitle className="text-lg">Resumo do Plano</CardTitle>
                                        <CardDescription>Detalhes da sua assinatura atual</CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="p-6">
                                <div className="flex items-center justify-between p-6 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 text-white shadow-xl">
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <ShieldCheck className="h-5 w-5 text-blue-400" />
                                            <span className="text-sm font-bold uppercase tracking-widest text-slate-400">Plano Atual</span>
                                        </div>
                                        <h3 className="text-3xl font-black">
                                            {isMarketResearchOnly ? 'Plano Pesquisa de Mercado' : tier === 'free' ? 'Plano Free' : tier === 'full' ? 'Plano Gestão' : 'Plano Pro'}
                                        </h3>
                                        <p className="text-slate-400 text-sm max-w-md">
                                            {isMarketResearchOnly
                                                ? 'Seu plano inclui Meus Anúncios, tarefas de Pesquisa de Mercado e Configurações.'
                                                : tier === 'free'
                                                    ? 'Você está no plano gratuito com limites de acesso a tarefas e planos de ação.'
                                                    : tier === 'full'
                                                        ? 'Você é um cliente da nossa gestão e tem acesso total as ferramentas.'
                                                        : 'Você tem acesso ilimitado a todas as ferramentas de gestão e automação.'}
                                        </p>
                                    </div>
                                    <Badge className={`px-4 py-2 text-sm font-black uppercase tracking-tighter shadow-lg ${isMarketResearchOnly || tier !== 'free' ? 'bg-emerald-500 text-white border-none' : 'bg-slate-700 text-slate-100'}`}>
                                        {isMarketResearchOnly || tier !== 'free' ? 'ATIVO' : 'LIMITADO'}
                                    </Badge>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Status da Integração e Alíquota */}
                        <Card className="border-none shadow-sm overflow-hidden">
                            <CardHeader className="bg-white border-b pb-4">
                                <div className="flex items-center gap-2">
                                    <div className="p-2 bg-orange-50 rounded-lg">
                                        <Link className="h-5 w-5 text-orange-600" />
                                    </div>
                                    <div>
                                        <CardTitle className="text-lg">Integração Mercado Livre</CardTitle>
                                        <CardDescription>Gerencie suas contas e taxas fiscais</CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="p-6">
                                {loading ? (
                                    <div className="flex items-center justify-center py-12">
                                        <RefreshCw className="h-8 w-8 animate-spin text-slate-300" />
                                    </div>
                                ) : accounts.length === 0 ? (
                                    <div className="text-center py-12 border-2 border-dashed rounded-2xl border-slate-100">
                                        <AlertCircle className="h-12 w-12 text-slate-200 mx-auto mb-4" />
                                        <p className="text-slate-500 font-medium">Nenhuma conta conectada</p>
                                        <Button variant="outline" className="mt-4" onClick={() => window.open('/autorizar-ml', '_blank')}>
                                            Conectar Conta do ML
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="space-y-6">
                                        {accounts.map((account) => (
                                            <div key={account?.owner_id || Math.random().toString()} className="p-5 rounded-2xl border border-slate-100 bg-white hover:shadow-md transition-all space-y-4">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-12 w-12 rounded-full bg-slate-50 flex items-center justify-center border border-slate-200">
                                                            <span className="text-lg font-black text-slate-400">
                                                                {getAccountName(account).charAt(0).toUpperCase()}
                                                            </span>
                                                        </div>
                                                        <div>
                                                            <p className="font-bold text-slate-900">{getAccountName(account)}</p>
                                                            <div className="flex items-center gap-2">
                                                                {account?.ml_user_id ? (
                                                                    <>
                                                                        <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                                                        <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">Conectado</span>
                                                                        <span className="text-[10px] text-slate-400 font-medium ml-2">ID: {account.ml_user_id}</span>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <AlertCircle className="h-3 w-3 text-slate-400" />
                                                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Desconectado</span>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {account?.ml_user_id ? (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-slate-400 hover:text-red-600"
                                                            title="Remover conta"
                                                            onClick={() => {
                                                                setAccountToDisconnect(account);
                                                                setIsDisconnectModalOpen(true);
                                                            }}
                                                        >
                                                            Desconectar
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="text-orange-600 border-orange-200 hover:bg-orange-50"
                                                            title="Conectar conta do Mercado Livre"
                                                            onClick={() => window.open('/autorizar-ml', '_blank')}
                                                        >
                                                            Conectar
                                                        </Button>
                                                    )}
                                                </div>

                                                <div className="pt-4 border-t border-slate-50 space-y-6">
                                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                                        {/* Alíquota de Imposto */}
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center gap-2">
                                                                <Percent className="h-3.5 w-3.5 text-slate-400" />
                                                                <Label className="text-slate-500 text-[11px] font-black uppercase tracking-wider">Imposto (%)</Label>
                                                            </div>
                                                            <Input
                                                                value={account?.owner_id ? (taxRates[account.owner_id] || "") : ""}
                                                                onChange={(e) => account?.owner_id && setTaxRates(prev => ({ ...prev, [account.owner_id]: e.target.value }))}
                                                                className="font-bold"
                                                                placeholder="Ex: 12.5"
                                                            />
                                                        </div>

                                                        {/* Limite de Estoque */}
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center gap-2">
                                                                <Package className="h-3.5 w-3.5 text-slate-400" />
                                                                <Label className="text-slate-500 text-[11px] font-black uppercase tracking-wider">Estoque Baixo (&lt;)</Label>
                                                            </div>
                                                            <Input
                                                                type="number"
                                                                value={accountConfigs[account.owner_id]?.low_stock_threshold || ""}
                                                                onChange={(e) => setAccountConfigs(prev => ({
                                                                    ...prev,
                                                                    [account.owner_id]: { ...prev[account.owner_id], low_stock_threshold: parseInt(e.target.value) }
                                                                }))}
                                                                className="font-bold"
                                                                placeholder="Ex: 5"
                                                            />
                                                        </div>

                                                        {/* Robô: Qualidade */}
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center gap-2">
                                                                <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                                                                <Label className="text-slate-500 text-[11px] font-black uppercase tracking-wider">Robô Qualidade (&lt;%)</Label>
                                                            </div>
                                                            <Input
                                                                type="number"
                                                                value={accountConfigs[account.owner_id]?.health_threshold || ""}
                                                                onChange={(e) => setAccountConfigs(prev => ({
                                                                    ...prev,
                                                                    [account.owner_id]: { ...prev[account.owner_id], health_threshold: parseInt(e.target.value) }
                                                                }))}
                                                                className="font-bold"
                                                                placeholder="Ex: 60"
                                                            />
                                                        </div>

                                                        {/* Robô: Experiência */}
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center gap-2">
                                                                <Zap className="h-3.5 w-3.5 text-slate-400" />
                                                                <Label className="text-slate-500 text-[11px] font-black uppercase tracking-wider">Robô Exp. (&lt;%)</Label>
                                                            </div>
                                                            <Input
                                                                type="number"
                                                                value={accountConfigs[account.owner_id]?.experience_threshold || ""}
                                                                onChange={(e) => setAccountConfigs(prev => ({
                                                                    ...prev,
                                                                    [account.owner_id]: { ...prev[account.owner_id], experience_threshold: parseInt(e.target.value) }
                                                                }))}
                                                                className="font-bold"
                                                                placeholder="Ex: 100"
                                                            />
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between gap-4 pt-2">
                                                        <div className="flex items-center gap-3">
                                                            <div className="flex items-center space-x-2">
                                                                <input
                                                                    type="checkbox"
                                                                    id={`robot-active-${account.owner_id}`}
                                                                    checked={accountConfigs[account.owner_id]?.is_robot_active}
                                                                    onChange={(e) => setAccountConfigs(prev => ({
                                                                        ...prev,
                                                                        [account.owner_id]: { ...prev[account.owner_id], is_robot_active: e.target.checked }
                                                                    }))}
                                                                    className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                                                                />
                                                                <Label htmlFor={`robot-active-${account.owner_id}`} className="text-xs font-bold text-slate-700 cursor-pointer">
                                                                    Robô ML Ativado
                                                                </Label>
                                                            </div>
                                                        </div>

                                                        <div className="flex gap-2">
                                                            <Button
                                                                className="bg-slate-900 hover:bg-slate-800 h-9 px-6 font-bold text-xs"
                                                                onClick={async () => {
                                                                    const currentAcc = accounts.find(a => a.owner_id === account.owner_id);
                                                                    const newTax = parseFloat(taxRates[account.owner_id]?.replace(',', '.') || '0');
                                                                    const oldTax = currentAcc?.tax_rate ?? 0;
                                                                    
                                                                    // Só chama update de taxa e abre popup se mudou
                                                                    if (newTax !== oldTax) {
                                                                        await handleUpdateTaxRate(account.owner_id);
                                                                    }
                                                                    
                                                                    await handleUpdateAccountConfig(account.owner_id);
                                                                }}
                                                                disabled={savingTax === account.owner_id || savingConfig === account.owner_id}
                                                            >
                                                                {(savingTax === account.owner_id || savingConfig === account.owner_id) ? (
                                                                    <RefreshCw className="h-3 w-3 animate-spin mr-2" />
                                                                ) : null}
                                                                Salvar Configurações
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="faturamento" className="space-y-8 max-w-5xl outline-none">
                        {(tier === 'free' && !billingInfo?.subscription?.asaas_subscription_id) ? (
                            <Card className="border-dashed border-2 py-12">
                                <CardContent className="flex flex-col items-center justify-center text-center space-y-4">
                                    <div className="h-16 w-16 bg-slate-50 rounded-full flex items-center justify-center">
                                        <Receipt className="h-8 w-8 text-slate-300" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <h3 className="text-lg font-bold">Nenhum faturamento ativo</h3>
                                        <p className="text-slate-500 max-w-xs mx-auto">
                                            Assine o Plano Pro para gerenciar seu faturamento e ver suas notas fiscais aqui.
                                        </p>
                                    </div>
                                    <Button className="bg-primary font-bold" onClick={() => window.location.href = '/checkout'}>
                                        Assinar Agora
                                    </Button>
                                </CardContent>
                            </Card>
                        ) : (
                            <>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                    {/* Método de Pagamento */}
                                    <Card className="md:col-span-2 border-none shadow-sm h-fit">
                                        <CardHeader className="pb-4">
                                            <CardTitle className="text-lg flex items-center gap-2">
                                                <Wallet className="h-5 w-5 text-blue-500" />
                                                Cartão Cadastrado
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="space-y-6">
                                            <div className="flex items-center justify-between p-6 rounded-2xl bg-slate-50 border border-slate-200">
                                                <div className="flex items-center gap-4">
                                                    <div className="h-12 w-20 bg-white border rounded-lg flex items-center justify-center shadow-sm">
                                                        <CardIcon className="h-8 w-8 text-slate-400" />
                                                    </div>
                                                    <div>
                                                        <p className="font-bold text-slate-900">
                                                            {billingInfo?.subscription?.card_brand?.toUpperCase() || "CARTÃO"} •••• {billingInfo?.subscription?.card_last_digits || "****"}
                                                        </p>
                                                        <p className="text-xs text-slate-500">Usado para cobranças automáticas mensais</p>
                                                    </div>
                                                </div>
                                                <Button variant="outline" size="sm" onClick={() => setIsUpdatingCard(!isUpdatingCard)}>
                                                    {isUpdatingCard ? "Cancelar" : "Alterar Cartão"}
                                                </Button>
                                            </div>

                                            {isUpdatingCard && (
                                                <form onSubmit={handleUpdateCard} className="p-6 rounded-2xl border-2 border-blue-100 bg-blue-50/30 space-y-6 animate-in slide-in-from-top-2 duration-300">
                                                    <h4 className="font-bold text-blue-900 text-sm uppercase tracking-wider">Novos Dados de Pagamento</h4>

                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        <div className="md:col-span-2 space-y-2">
                                                            <Label className="text-xs font-bold uppercase text-blue-700/70">Nome no Cartão</Label>
                                                            <Input
                                                                placeholder="Como está no cartão"
                                                                className="bg-white"
                                                                value={cardFormData.name || ""}
                                                                onChange={(e) => setCardFormData({ ...cardFormData, name: formatName(e.target.value) })}
                                                            />
                                                        </div>

                                                        <div className="space-y-2">
                                                            <Label className="text-xs font-bold uppercase text-blue-700/70">CPF do Titular</Label>
                                                            <Input
                                                                placeholder="000.000.000-00"
                                                                className="bg-white"
                                                                value={cardFormData.cpfCnpj || ""}
                                                                onChange={(e) => setCardFormData({ ...cardFormData, cpfCnpj: formatCPFCNPJ(e.target.value) })}
                                                            />
                                                        </div>

                                                        <div className="space-y-2">
                                                            <Label className="text-xs font-bold uppercase text-blue-700/70">Celular</Label>
                                                            <Input
                                                                placeholder="(00) 00000-0000"
                                                                className="bg-white"
                                                                value={cardFormData.phone || ""}
                                                                onChange={(e) => setCardFormData({ ...cardFormData, phone: formatPhone(e.target.value) })}
                                                            />
                                                        </div>

                                                        <div className="md:col-span-2 space-y-2">
                                                            <Label className="text-xs font-bold uppercase text-blue-700/70">Número do Cartão</Label>
                                                            <Input
                                                                placeholder="0000 0000 0000 0000"
                                                                className="bg-white"
                                                                value={cardFormData.cardNumber || ""}
                                                                onChange={(e) => setCardFormData({ ...cardFormData, cardNumber: formatCardNumber(e.target.value) })}
                                                                maxLength={19}
                                                            />
                                                        </div>

                                                        <div className="space-y-2">
                                                            <Label className="text-xs font-bold uppercase text-blue-700/70">Validade</Label>
                                                            <Input
                                                                placeholder="MM/AA"
                                                                className="bg-white"
                                                                value={cardFormData.cardExpiry || ""}
                                                                onChange={(e) => setCardFormData({ ...cardFormData, cardExpiry: formatExpiry(e.target.value) })}
                                                                maxLength={5}
                                                            />
                                                        </div>

                                                        <div className="space-y-2">
                                                            <Label className="text-xs font-bold uppercase text-blue-700/70">CVV</Label>
                                                            <Input
                                                                placeholder="000"
                                                                className="bg-white"
                                                                type="password"
                                                                value={cardFormData.cardCvv || ""}
                                                                onChange={(e) => setCardFormData({ ...cardFormData, cardCvv: e.target.value })}
                                                                maxLength={4}
                                                            />
                                                        </div>
                                                    </div>

                                                    <Button
                                                        type="submit"
                                                        className="w-full bg-primary hover:bg-primary-dark font-bold py-6 shadow-lg shadow-primary/20"
                                                        disabled={loadingBilling}
                                                    >
                                                        {loadingBilling ? <RefreshCw className="h-4 w-4 animate-spin" /> : "Confirmar Alteração"}
                                                    </Button>

                                                    <p className="text-[10px] text-center text-slate-400 italic">
                                                        * Seus dados são processados de forma segura e criptografada via Asaas.
                                                    </p>
                                                </form>
                                            )}
                                        </CardContent>
                                    </Card>

                                    {/* Próximo Vencimento */}
                                    <Card className="border-none shadow-sm">
                                        <CardHeader className="pb-4">
                                            <CardTitle className="text-lg flex items-center gap-2">
                                                <Calendar className="h-5 w-5 text-emerald-500" />
                                                Status
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="space-y-1">
                                                {!(billingInfo?.subscription?.status === 'canceled' && billingInfo?.subscription?.current_period_end && new Date(billingInfo.subscription.current_period_end) < new Date()) ? (
                                                    <>
                                                        <p className="text-xs font-bold uppercase text-slate-400">
                                                            {billingInfo?.subscription?.status === 'canceled'
                                                                ? "Acesso garantido até"
                                                                : "Próxima cobrança"}
                                                        </p>
                                                        <p className="text-2xl font-black text-slate-900">
                                                            {billingInfo?.subscription?.current_period_end
                                                                ? new Date(billingInfo.subscription.current_period_end).toLocaleDateString('pt-BR')
                                                                : "---"}
                                                        </p>
                                                    </>
                                                ) : (
                                                    <>
                                                        <p className="text-xs font-bold uppercase text-red-500 flex items-center gap-1">
                                                            <XCircle className="h-3 w-3" />
                                                            Acesso PRO Encerrado
                                                        </p>
                                                        <p className="text-sm text-slate-500 font-medium leading-relaxed mt-1">
                                                            Seu período de acesso completo finalizou. Suas ferramentas estão no modo limitado.
                                                        </p>
                                                    </>
                                                )}
                                            </div>

                                            <div className="space-y-3">
                                                {billingInfo?.subscription?.status === 'active' && (
                                                    <div className="p-3 rounded-lg flex items-center gap-2 bg-emerald-50 text-emerald-600">
                                                        <CheckCircle2 className="h-4 w-4" />
                                                        <span className="text-xs font-bold uppercase">Assinatura Ativa</span>
                                                    </div>
                                                )}

                                                {billingInfo?.subscription?.status === 'past_due' && (
                                                    <div className="p-3 rounded-lg flex items-center gap-2 bg-red-50 text-red-600">
                                                        <AlertCircle className="h-4 w-4" />
                                                        <span className="text-xs font-bold uppercase">Pagamento Pendente</span>
                                                    </div>
                                                )}

                                                {billingInfo?.subscription?.status === 'canceled' && (
                                                    <div className={`p-3 rounded-lg flex items-center gap-2 ${billingInfo?.subscription?.current_period_end && new Date(billingInfo.subscription.current_period_end) < new Date() ? 'bg-slate-100 text-slate-600' : 'bg-orange-50 text-orange-600'}`}>
                                                        {billingInfo?.subscription?.current_period_end && new Date(billingInfo.subscription.current_period_end) < new Date() ? (
                                                            <>
                                                                <XCircle className="h-4 w-4" />
                                                                <span className="text-xs font-bold uppercase">Assinatura Encerrada</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Calendar className="h-4 w-4" />
                                                                <span className="text-xs font-bold uppercase">Cancelamento Agendado</span>
                                                            </>
                                                        )}
                                                    </div>
                                                )}

                                                {billingInfo?.subscription?.status === 'canceled' && billingInfo?.subscription?.current_period_end && new Date(billingInfo.subscription.current_period_end) < new Date() && (
                                                    <Button
                                                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-6 rounded-xl shadow-lg transition-all hover:scale-[1.02] active:scale-[0.98]"
                                                        onClick={() => window.location.href = '/checkout'}
                                                    >
                                                        REATIVAR PLANO PRO
                                                    </Button>
                                                )}

                                                {billingInfo?.subscription?.status === 'active' && (
                                                    <Button
                                                        variant="ghost"
                                                        className="w-full text-slate-400 hover:text-red-500 text-xs font-medium"
                                                        onClick={() => setIsCancellationModalOpen(true)}
                                                        disabled={loadingBilling}
                                                    >
                                                        {loadingBilling ? "Processando..." : "Cancelar Renovação Automática"}
                                                    </Button>
                                                )}
                                            </div>
                                        </CardContent>
                                    </Card>
                                </div>

                                {/* Modal de Cancelamento (Retenção - CTO Strategy) */}
                                <AlertDialog open={isCancellationModalOpen} onOpenChange={setIsCancellationModalOpen}>
                                    <AlertDialogContent className="max-w-md p-0 overflow-hidden border-none shadow-2xl rounded-2xl">
                                        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-6 text-white relative">
                                            <div className="absolute top-4 right-4 opacity-10">
                                                <XCircle className="h-16 w-16" />
                                            </div>

                                            <AlertDialogHeader className="space-y-3">
                                                <div className="h-10 w-10 bg-red-500/20 rounded-xl flex items-center justify-center border border-red-500/30">
                                                    <AlertCircle className="h-5 w-5 text-red-400" />
                                                </div>
                                                <div>
                                                    <AlertDialogTitle className="text-xl font-black text-white leading-tight">
                                                        Deseja perder suas vantagens?
                                                    </AlertDialogTitle>
                                                    <AlertDialogDescription className="text-slate-400 mt-1 text-xs font-medium">
                                                        Ao cancelar, você perderá ferramentas essenciais para seu lucro.
                                                    </AlertDialogDescription>
                                                </div>
                                            </AlertDialogHeader>

                                            <div className="mt-5 space-y-3">
                                                <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-500">Benefícios Pro que serão perdidos:</p>

                                                <div className="grid grid-cols-2 gap-2">
                                                    <div className="flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors">
                                                        <BarChart3 className="h-3.5 w-3.5 text-blue-400" />
                                                        <span className="text-[11px] font-bold text-slate-200">Ads Ilimitados</span>
                                                    </div>
                                                    <div className="flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors">
                                                        <Zap className="h-3.5 w-3.5 text-emerald-400" />
                                                        <span className="text-[11px] font-bold text-slate-200">Tempo Real</span>
                                                    </div>
                                                    <div className="flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors">
                                                        <Rocket className="h-3.5 w-3.5 text-purple-400" />
                                                        <span className="text-[11px] font-bold text-slate-200">Estratégias</span>
                                                    </div>
                                                    <div className="flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors">
                                                        <Clock className="h-3.5 w-3.5 text-orange-400" />
                                                        <span className="text-[11px] font-bold text-slate-200">Previsões</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <AlertDialogFooter className="p-4 bg-white flex-col sm:flex-col gap-2">
                                            <AlertDialogAction
                                                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-5 rounded-lg shadow-lg"
                                                onClick={() => setIsCancellationModalOpen(false)}
                                            >
                                                CONTINUAR SENDO PRO
                                            </AlertDialogAction>
                                            <AlertDialogCancel
                                                className="w-full border-none text-slate-400 hover:text-red-500 font-bold py-1 bg-transparent transition-colors text-[11px]"
                                                onClick={handleCancelSubscription}
                                                disabled={loadingBilling}
                                            >
                                                {loadingBilling ? "Processando..." : "Sim, desejo cancelar mesmo assim"}
                                            </AlertDialogCancel>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>

                                {/* Histórico de Faturas */}
                                <Card className="border-none shadow-sm">
                                    <CardHeader className="pb-4">
                                        <CardTitle className="text-lg flex items-center gap-2">
                                            <Receipt className="h-5 w-5 text-purple-500" />
                                            Histórico de Faturas
                                        </CardTitle>
                                        <CardDescription>Visualize e baixe seus comprovantes de pagamento</CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <Table>
                                            <TableHeader>
                                                <TableRow className="bg-slate-50">
                                                    <TableHead className="font-bold">Data</TableHead>
                                                    <TableHead className="font-bold">Valor</TableHead>
                                                    <TableHead className="font-bold">Método</TableHead>
                                                    <TableHead className="font-bold">Status</TableHead>
                                                    <TableHead className="text-right font-bold">Ações</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {loadingBilling ? (
                                                    <TableRow>
                                                        <TableCell colSpan={5} className="text-center py-8">Carregando...</TableCell>
                                                    </TableRow>
                                                ) : (billingInfo?.invoices || [])
                                                    .filter((invoice: any) => {
                                                        // Mostrar apenas se estiver Pago (RECEIVED/CONFIRMED) ou Vencido (OVERDUE)
                                                        // Omitir PENDING (pendentes dentro do prazo)
                                                        const status = invoice?.status;
                                                        return status === 'RECEIVED' || status === 'CONFIRMED' || status === 'OVERDUE';
                                                    }).length > 0 ? (
                                                    billingInfo.invoices
                                                        .filter((invoice: any) => {
                                                            const status = invoice?.status;
                                                            return status === 'RECEIVED' || status === 'CONFIRMED' || status === 'OVERDUE';
                                                        })
                                                        .map((invoice: any) => (
                                                            <TableRow key={invoice?.id || Math.random().toString()}>
                                                                <TableCell>{(invoice?.paymentDate || invoice?.dueDate) ? new Date(invoice.paymentDate || invoice.dueDate).toLocaleDateString('pt-BR') : "---"}</TableCell>
                                                                <TableCell className="font-medium">R$ {(Number(invoice?.value) || 0).toFixed(2).replace('.', ',')}</TableCell>
                                                                <TableCell className="text-xs font-bold uppercase text-slate-500">{invoice?.billingType || "---"}</TableCell>
                                                                <TableCell>
                                                                    <Badge variant="outline" className={invoice?.status === 'RECEIVED' || invoice?.status === 'CONFIRMED' ? 'bg-emerald-50 text-emerald-600 border-none' : 'bg-red-50 text-red-600 border-none'}>
                                                                        {(invoice?.status === 'RECEIVED' || invoice?.status === 'CONFIRMED') ? 'Pago' : 'Vencido'}
                                                                    </Badge>
                                                                </TableCell>
                                                                <TableCell className="text-right">
                                                                    {invoice?.invoiceUrl && (
                                                                        <Button variant="ghost" size="sm" asChild>
                                                                            <a href={invoice.invoiceUrl} target="_blank" rel="noreferrer">
                                                                                <Download className="h-4 w-4" />
                                                                            </a>
                                                                        </Button>
                                                                    )}
                                                                </TableCell>
                                                            </TableRow>
                                                        ))
                                                ) : (
                                                    <TableRow>
                                                        <TableCell colSpan={5} className="text-center py-8 text-slate-400">Nenhuma fatura encontrada.</TableCell>
                                                    </TableRow>
                                                )}
                                            </TableBody>
                                        </Table>
                    </CardContent>
                </Card>
            </>
        )}
                    </TabsContent>
                </Tabs>
            </div>

            {/* Modal de Confirmação de Desconexão */}
            <AlertDialog open={isDisconnectModalOpen} onOpenChange={setIsDisconnectModalOpen}>
                <AlertDialogContent className="max-w-md p-0 overflow-hidden border-none shadow-2xl rounded-2xl">
                    <div className="bg-gradient-to-br from-red-950 via-red-900 to-slate-900 p-6 text-white">
                        <AlertDialogHeader className="space-y-3">
                            <div className="h-10 w-10 bg-red-500/20 rounded-xl flex items-center justify-center border border-red-500/30">
                                <AlertCircle className="h-5 w-5 text-red-400" />
                            </div>
                            <div>
                                <AlertDialogTitle className="text-xl font-black text-white leading-tight">
                                    Desconectar conta?
                                </AlertDialogTitle>
                                <AlertDialogDescription className="text-red-200 mt-1 text-sm font-medium">
                                    Esta ação <strong>não pode ser desfeita</strong>. Os seguintes dados serão removidos permanentemente:
                                </AlertDialogDescription>
                            </div>
                        </AlertDialogHeader>

                        <ul className="mt-4 space-y-2 text-sm text-red-100/80">
                            {[
                                "Tokens de acesso ao Mercado Livre",
                                "Todos os anúncios sincronizados",
                                "Cache de saúde dos anúncios",
                                "Histórico de precificação",
                                "Alertas do robô de auditoria",
                            ].map((item, i) => (
                                <li key={i} className="flex items-center gap-2">
                                    <span className="h-1.5 w-1.5 rounded-full bg-red-400 shrink-0" />
                                    {item}
                                </li>
                            ))}
                        </ul>

                        {accountToDisconnect && (
                            <div className="mt-5 p-3 rounded-xl bg-white/5 border border-white/10 text-sm">
                                <span className="text-slate-400 font-medium">Conta: </span>
                                <span className="font-bold text-white">{getAccountName(accountToDisconnect)}</span>
                            </div>
                        )}
                    </div>

                    <AlertDialogFooter className="p-4 bg-white flex gap-2">
                        <AlertDialogCancel
                            onClick={() => { setIsDisconnectModalOpen(false); setAccountToDisconnect(null); }}
                            disabled={isDisconnecting}
                            className="flex-1"
                        >
                            Cancelar
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDisconnect}
                            disabled={isDisconnecting}
                            className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold"
                        >
                            {isDisconnecting ? <RefreshCw className="h-4 w-4 animate-spin mr-2" /> : null}
                            {isDisconnecting ? "Removendo..." : "Sim, desconectar"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            {/* Modal de Recalculo */}
            <AlertDialog open={recalcDialogOpen} onOpenChange={(open) => !isRecalculating && setRecalcDialogOpen(open)}>
                <AlertDialogContent className="w-[92%] max-w-[440px] p-0 border-none rounded-3xl overflow-hidden shadow-2xl">
                    <div className="p-6 bg-gradient-to-br from-indigo-600 via-blue-600 to-slate-900 text-white">
                        <div className="flex flex-col items-center text-center gap-4">
                            <div className="p-4 bg-white/20 rounded-2xl backdrop-blur-md">
                                <RefreshCw className={cn("h-8 w-8 text-white", isRecalculating && "animate-spin")} />
                            </div>
                            <div className="space-y-1">
                                <AlertDialogTitle className="text-xl font-black">
                                    Recalcular Precificações?
                                </AlertDialogTitle>
                                <AlertDialogDescription className="text-blue-100 font-medium text-sm">
                                    Você alterou a alíquota de imposto. Deseja atualizar todos os seus anúncios com o novo valor agora?
                                </AlertDialogDescription>
                            </div>
                        </div>
                    </div>

                    <div className="p-6 bg-white space-y-5">
                        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex items-start gap-3">
                            <Info className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                                <p className="text-xs font-bold text-slate-700 uppercase tracking-tight">O que acontecerá?</p>
                                <p className="text-[11px] text-slate-500 leading-relaxed">
                                    O sistema irá varrer todos os seus produtos precificados e atualizar a margem de lucro e lucro líquido baseando-se no novo imposto.
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2">
                            <Button 
                                className="h-12 bg-blue-600 hover:bg-blue-700 text-white font-black text-sm rounded-xl shadow-lg shadow-blue-200 transition-all group"
                                onClick={handleRecalculateAll}
                                disabled={isRecalculating}
                            >
                                {isRecalculating ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        RECALCULANDO...
                                    </>
                                ) : (
                                    "RECALCULAR TUDO AGORA"
                                )}
                            </Button>
                            <Button 
                                variant="ghost" 
                                className="h-12 font-bold text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl"
                                onClick={() => setRecalcDialogOpen(false)}
                                disabled={isRecalculating}
                            >
                                DEIXAR PARA DEPOIS
                            </Button>
                        </div>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
