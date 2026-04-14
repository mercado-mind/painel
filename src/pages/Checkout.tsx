import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
    CreditCard,
    QrCode,
    ShieldCheck,
    Zap,
    ChevronLeft,
    Loader2,
    CheckCircle2,
    Copy,
    ExternalLink
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useEffect } from "react";
import { formatCPFCNPJ, formatPhone, formatCardNumber, formatExpiry, formatName } from "@/lib/utils";

export default function Checkout() {
    const navigate = useNavigate();
    const { user, refreshAuth } = useAuth();
    const [loading, setLoading] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<"CREDIT_CARD" | "PIX">("CREDIT_CARD");
    const [successData, setSuccessData] = useState<any>(null);

    // Polling para verificar se o pagamento foi confirmado
    useEffect(() => {
        let interval: any;

        if (successData) {
            interval = setInterval(async () => {
                try {
                    const response = await apiGet("/api/asaas/status");
                    if (response.subscription?.status === 'active' && response.subscription?.tier === 'pro') {
                        toast.success("Pagamento confirmado!");
                        await refreshAuth(); // Atualiza os dados do usuário IMEDIATAMENTE
                        setSuccessData({ ...successData, confirmed: true });
                        clearInterval(interval);
                    }
                } catch (error) {
                    console.error("Erro ao verificar status:", error);
                }
            }, 3000); // Verifica a cada 3 segundos
        }

        return () => {
            if (interval) clearInterval(interval);
        };
    }, [successData, refreshAuth]);

    const [formData, setFormData] = useState({
        name: user?.user_metadata?.full_name || "",
        email: user?.email || "",
        cpfCnpj: "",
        phone: "",
        cardName: "",
        cardNumber: "",
        cardExpiry: "",
        cardCvv: ""
    });


    const handleCheckout = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!formData.cpfCnpj || !formData.phone || !formData.name) {
            return toast.error("Preencha todos os dados pessoais");
        }

        if (paymentMethod === "CREDIT_CARD" && (!formData.cardNumber || !formData.cardExpiry || !formData.cardCvv)) {
            return toast.error("Preencha os dados do cartão");
        }

        setLoading(true);

        try {
            const payload: any = {
                billingType: paymentMethod,
                name: formData.name,
                email: formData.email,
                cpfCnpj: formData.cpfCnpj.replace(/\D/g, ''),
                phone: formData.phone.replace(/\D/g, '')
            };

            if (paymentMethod === "CREDIT_CARD") {
                const [month, year] = formData.cardExpiry.split('/');
                payload.creditCard = {
                    holderName: formData.cardName,
                    number: formData.cardNumber.replace(/\D/g, ''),
                    expiryMonth: month,
                    expiryYear: '20' + year,
                    ccv: formData.cardCvv
                };
                payload.creditCardHolderInfo = {
                    name: formData.name,
                    email: formData.email,
                    cpfCnpj: formData.cpfCnpj.replace(/\D/g, ''),
                    postalCode: "01311000",
                    addressNumber: "1000",
                    phone: formData.phone.replace(/\D/g, '')
                };
            }

            const response = await apiPost("/api/asaas/checkout", payload);
            setSuccessData(response);

            if (paymentMethod === "CREDIT_CARD") {
                toast.success("Assinatura criada com sucesso!");
            } else {
                toast.success("Cobrança PIX gerada!");
            }
        } catch (error: any) {
            console.error("Erro no checkout:", error);
            toast.error(error.message || "Erro ao processar pagamento");
        } finally {
            setLoading(false);
        }
    };

    const copyPixCode = () => {
        if (successData?.pix?.payload) {
            navigator.clipboard.writeText(successData.pix.payload);
            toast.success("Código PIX copiado!");
        }
    };

    if (successData?.confirmed || (successData && paymentMethod === "CREDIT_CARD" && successData.status === 'ACTIVE')) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
                <Card className="w-full max-w-md border-none shadow-2xl text-center">
                    <CardContent className="p-12 space-y-6">
                        <div className="h-20 w-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-6">
                            <CheckCircle2 className="h-10 w-10" />
                        </div>
                        <div className="space-y-2">
                            <h2 className="text-2xl font-black text-slate-900">Tudo pronto!</h2>
                            <p className="text-slate-500">Sua assinatura Pro foi ativada com sucesso. Aproveite todas as ferramentas!</p>
                        </div>
                        <Button className="w-full h-12 font-bold bg-primary hover:bg-primary-dark" onClick={() => navigate("/overview")}>
                            Acessar Painel Agora
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (successData && paymentMethod === "PIX") {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
                <Card className="w-full max-w-md border-none shadow-2xl overflow-hidden">
                    <div className="bg-emerald-500 p-6 text-white text-center">
                        <div className="h-16 w-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4">
                            <QrCode className="h-8 w-8" />
                        </div>
                        <h2 className="text-2xl font-black">Pagamento PIX</h2>
                        <p className="text-emerald-50 opacity-90">Escaneie o código abaixo para ativar o Plano Pro</p>
                    </div>
                    <CardContent className="p-8 space-y-6">
                        <div className="bg-white p-4 rounded-2xl border-2 border-slate-100 flex items-center justify-center">
                            <img
                                src={`data:image/png;base64,${successData.pix.encodedImage}`}
                                alt="QR Code PIX"
                                className="w-64 h-64"
                            />
                        </div>

                        <div className="space-y-2">
                            <Label className="text-xs font-bold text-slate-400 uppercase tracking-widest">Código Copia e Cola</Label>
                            <div className="relative">
                                <Input
                                    readOnly
                                    value={successData.pix.payload}
                                    className="pr-24 bg-slate-50 border-slate-200 text-xs font-mono"
                                />
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    className="absolute right-1 top-1 text-blue-600 hover:text-blue-700"
                                    onClick={copyPixCode}
                                >
                                    <Copy className="h-4 w-4 mr-1.5" />
                                    Copiar
                                </Button>
                            </div>
                        </div>

                        <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-center py-4">
                            <div className="flex items-center justify-center gap-2 mb-1">
                                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                                <span className="text-xs font-bold text-blue-800">Aguardando pagamento...</span>
                            </div>
                            <p className="text-[10px] text-blue-600/80 px-4">
                                Assim que você pagar, esta tela atualizará automaticamente para liberar seu acesso.
                            </p>
                        </div>
                    </CardContent>
                    <CardFooter className="p-6 bg-slate-50 border-t border-slate-100">
                        <Button variant="ghost" className="w-full text-slate-400 text-xs" onClick={() => setSuccessData(null)}>
                            Cancelar e escolher outro método
                        </Button>
                    </CardFooter>
                </Card>
            </div>
        );
    }

    if (successData && paymentMethod === "CREDIT_CARD") {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
                <Card className="w-full max-w-md border-none shadow-2xl text-center">
                    <CardContent className="p-12 space-y-6">
                        <div className="h-20 w-20 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-6">
                            <Loader2 className="h-10 w-10 animate-spin" />
                        </div>
                        <div className="space-y-2">
                            <h2 className="text-2xl font-black text-slate-900">Processando Cartão...</h2>
                            <p className="text-slate-500">Estamos validando os dados com sua operadora. Isso leva apenas alguns segundos.</p>
                        </div>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 pb-20">
            {/* Header Mini */}
            <div className="bg-white border-b border-slate-200 py-4 mb-8">
                <div className="container max-w-5xl mx-auto px-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="rounded-full">
                            <ChevronLeft className="h-5 w-5" />
                        </Button>
                        <h1 className="text-xl font-bold text-slate-900">Finalizar Assinatura</h1>
                    </div>
                    <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-emerald-500" />
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Ambiente Seguro</span>
                    </div>
                </div>
            </div>

            <div className="container max-w-5xl mx-auto px-4">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    {/* Coluna Principal: Formulário */}
                    <div className="lg:col-span-8 space-y-6">
                        <Card className="border-none shadow-sm overflow-hidden">
                            <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 to-indigo-600" />
                            <CardHeader className="pb-4">
                                <CardTitle>Informações Pessoais</CardTitle>
                                <CardDescription>Dados necessários para emissão da sua nota fiscal</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="name">Nome Completo</Label>
                                        <Input
                                            id="name"
                                            placeholder="Ex: João Silva"
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: formatName(e.target.value) })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="email">E-mail</Label>
                                        <Input
                                            id="email"
                                            type="email"
                                            placeholder="joao@email.com"
                                            value={formData.email}
                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="cpf">CPF ou CNPJ</Label>
                                        <Input
                                            id="cpf"
                                            placeholder="000.000.000-00"
                                            value={formData.cpfCnpj}
                                            onChange={(e) => setFormData({ ...formData, cpfCnpj: formatCPFCNPJ(e.target.value) })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="phone">Celular (WhatsApp)</Label>
                                        <Input
                                            id="phone"
                                            placeholder="(11) 99999-9999"
                                            value={formData.phone}
                                            onChange={(e) => setFormData({ ...formData, phone: formatPhone(e.target.value) })}
                                        />
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="border-none shadow-sm overflow-hidden">
                            <CardHeader className="pb-4">
                                <CardTitle>Forma de Pagamento</CardTitle>
                                <CardDescription>Escolha como deseja pagar sua assinatura mensal</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Tabs defaultValue="CREDIT_CARD" onValueChange={(v) => setPaymentMethod(v as any)}>
                                    <TabsList className="grid w-full grid-cols-1 h-14 bg-slate-100 p-1.5">
                                        <TabsTrigger value="CREDIT_CARD" className="rounded-lg data-[state=active]:bg-white data-[state=active]:shadow-sm">
                                            <CreditCard className="h-4 w-4 mr-2" />
                                            Cartão de Crédito
                                        </TabsTrigger>
                                    </TabsList>

                                    <TabsContent value="CREDIT_CARD" className="space-y-4 pt-4">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="md:col-span-2 space-y-2">
                                                <Label htmlFor="cardNumber">Número do Cartão</Label>
                                                <Input
                                                    id="cardNumber"
                                                    placeholder="0000 0000 0000 0000"
                                                    value={formData.cardNumber}
                                                    onChange={(e) => setFormData({ ...formData, cardNumber: formatCardNumber(e.target.value) })}
                                                    autoComplete="off"
                                                    data-lpignore="true"
                                                />
                                            </div>
                                            <div className="md:col-span-2 space-y-2">
                                                <Label htmlFor="cardName">Nome Impresso no Cartão</Label>
                                                <Input
                                                    id="cardName"
                                                    placeholder="JOAO A SILVA"
                                                    value={formData.cardName}
                                                    onChange={(e) => setFormData({ ...formData, cardName: formatName(e.target.value) })}
                                                    autoComplete="cc-name"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="cardExpiry">Validade (MM/AA)</Label>
                                                <Input
                                                    id="cardExpiry"
                                                    placeholder="MM/AA"
                                                    value={formData.cardExpiry}
                                                    onChange={(e) => setFormData({ ...formData, cardExpiry: formatExpiry(e.target.value) })}
                                                    autoComplete="off"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="cardCvv">CVV</Label>
                                                <Input
                                                    id="cardCvv"
                                                    placeholder="000"
                                                    maxLength={4}
                                                    value={formData.cardCvv}
                                                    onChange={(e) => setFormData({ ...formData, cardCvv: e.target.value })}
                                                    autoComplete="off"
                                                />
                                            </div>
                                        </div>
                                    </TabsContent>

                                    {/* PIX desativado temporariamente seguindo a solicitação do usuário
                                    <TabsContent value="PIX" className="pt-6 text-center space-y-4">
                                        ...
                                    </TabsContent> 
                                    */}
                                </Tabs>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Coluna Sidebar: Resumo do Pedido */}
                    <div className="lg:col-span-4">
                        <div className="sticky top-8 space-y-6">
                            <Card className="border-none shadow-sm bg-slate-900 text-white overflow-hidden">
                                <CardHeader className="pb-4">
                                    <div className="flex items-center justify-between mb-4">
                                        <Badge className="bg-blue-500/20 text-blue-400 border-none px-3 py-1">Plano Mensal</Badge>
                                        <Zap className="h-5 w-5 text-amber-400 fill-amber-400" />
                                    </div>
                                    <CardTitle className="text-2xl font-black">Plano Pro</CardTitle>

                                    <CardDescription className="text-slate-400">Assinatura mensal recorrente</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-6">
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-2 text-sm text-slate-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                            Alertas ilimitados
                                        </div>
                                        <div className="flex items-center gap-2 text-sm text-slate-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                            Acompanhamento da qualidade de seus anúncios
                                        </div>
                                        <div className="flex items-center gap-2 text-sm text-slate-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                            Anúncios pausados
                                        </div>
                                        <div className="flex items-center gap-2 text-sm text-slate-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                            Alertas de produtos parados no full
                                        </div>
                                        <div className="flex items-center gap-2 text-sm text-slate-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                            Alertas de produtos elegíveis para catálogo
                                        </div>
                                        <div className="flex items-center gap-2 text-sm text-slate-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                            Alertas de produtos perdendo no catálogo
                                        </div>
                                        <div className="flex items-center gap-2 text-sm text-slate-300">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                            Alertas de produtos com possibilidade de serem pausados
                                        </div>
                                    </div>

                                    <div className="pt-6 border-t border-white/10">
                                        <div className="flex items-end justify-between">
                                            <div className="space-y-1">
                                                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Preço Mensal</span>
                                                <div className="flex items-baseline gap-1">
                                                    <span className="text-3xl font-black text-white">R$ 49,90</span>
                                                    <span className="text-slate-400">/mês</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </CardContent>
                                <CardFooter>
                                    <Button
                                        className="w-full h-14 text-lg font-black bg-white text-slate-900 hover:bg-slate-100 transition-all shadow-xl group"
                                        disabled={loading}
                                        onClick={handleCheckout}
                                    >
                                        {loading ? (
                                            <Loader2 className="h-6 w-6 animate-spin" />
                                        ) : (
                                            <>
                                                CONTRATAR AGORA
                                                <ChevronLeft className="h-5 w-5 ml-2 rotate-180 group-hover:translate-x-1 transition-transform" />
                                            </>
                                        )}
                                    </Button>
                                </CardFooter>
                            </Card>

                            <div className="px-4 text-center space-y-4">
                                <div className="flex items-center justify-center gap-2 text-slate-400">
                                    <ShieldCheck className="h-4 w-4" />
                                    <span className="text-[10px] font-bold uppercase tracking-widest">Pagamento 100% Seguro</span>
                                </div>
                                <p className="text-[11px] text-slate-400 leading-relaxed">
                                    Ao clicar em contratar, você concorda com nossos termos de uso.
                                    A assinatura é recorrente e pode ser cancelada a qualquer momento nas configurações.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
