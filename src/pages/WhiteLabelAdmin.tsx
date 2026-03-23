import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { 
  Users, 
  DollarSign, 
  TrendingUp, 
  Plus, 
  MoreVertical,
  ClipboardList,
  Mail,
  Lock,
  Loader2,
  UserPlus,
  LayoutDashboard,
  Activity,
  Zap,
  Package,
  ShoppingBag,
  RefreshCw,
  Link,
  User,
  BarChart3,
  Settings
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { AnunciosPromocoes } from "@/components/AnunciosPromocoes";
import { MetricsTab } from "@/components/MetricsTab";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { apiGet, apiPost } from "@/lib/api";
import { useAccountSelection } from "@/hooks/useAccountSelection";

export default function WhiteLabelAdmin() {
  const { tab: urlTab } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, role } = useAuth();
  
  // Explicitly determine the section from URL
  const activeSection = urlTab || "dashboard";
  
  const [licenses, setLicenses] = useState({ total: 10, used: 0 });
  const [loading, setLoading] = useState(true);
  
  // Data for Ads and Metrics
  const { selectedOwnerId } = useAccountSelection();
  const { data: accountsData, isLoading: accountsLoading } = useMLAccounts();
  const [listings, setListings] = useState<any[]>([]);
  const [pricingData, setPricingData] = useState<Record<string, any>>({});
  const [loadingAds, setLoadingAds] = useState(false);

  const [myClients, setMyClients] = useState<any[]>([]);

  // Create Client State (This part still uses mockup as it depends on a specific backend creation endpoint)
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
  });

  useEffect(() => {
    loadLicenses();
  }, []);

  const loadLicenses = async () => {
    try {
      const response = await apiGet('/api/auth/my-clients');
      setMyClients(response);
      setLicenses({ total: 10, used: response.length });
      setLoading(false);
    } catch (e: any) {
      console.error("Erro ao carregar licenças:", e);
      toast({ 
        title: "Erro de Conexão", 
        description: "Não foi possível carregar a lista de clientes. Tente atualizar a página.",
        variant: "destructive" 
      });
      setLoading(false);
    }
  };

  const loadAds = async (sync = false) => {
    if (!user || !selectedOwnerId) {
      setListings([]);
      return;
    }
    
    setLoadingAds(true);
    try {
      const response = await apiGet('/api/ml/listings', { 
        owner_id: selectedOwnerId, 
        sync: sync ? 'true' : 'false'
      });
      setListings(response.items || response.listings || []);
      
      const pricingRes = await apiGet('/api/ml/pricing', { owner_id: selectedOwnerId });
      const pMap: any = {};
      pricingRes.results?.forEach((p: any) => pMap[p.item_id] = p);
      setPricingData(pMap);

    } catch (e) {
      console.error("Erro ao buscar anúncios:", e);
      setListings([]);
    } finally {
      setLoadingAds(false);
    }
  };

  useEffect(() => {
    if (activeSection === "ads" && selectedOwnerId) {
      loadAds();
    }
  }, [activeSection, selectedOwnerId]);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (licenses.used >= licenses.total) {
      toast({ 
        title: "Limite de Licenças", 
        description: "Você não possui slots disponíveis. Adquira mais licenças para continuar.",
        variant: "destructive" 
      });
      return;
    }

    setCreating(true);
    try {
      await apiPost('/api/auth/create-employee', {
        name: formData.name,
        email: formData.email,
        password: formData.password,
        role: "cliente_white_label",
        plano: "White Label",
        format_contrat: "mensal"
      });
      
      toast({ title: "Sucesso!", description: "Novo cliente cadastrado com sucesso." });
      setShowCreateDialog(false);
      setFormData({ name: "", email: "", password: "" });
      // Optionally reload accounts here
      await loadLicenses();
    } catch (error: any) {
      toast({ 
        title: "Erro ao criar", 
        description: "Não foi possível criar o usuário no momento.",
        variant: "destructive" 
      });
    } finally {
      setCreating(false);
    }
  };

  const renderContent = () => {
    switch (activeSection) {
      case "dashboard":
        return (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Card className="border-none shadow-sm bg-white">
                <CardContent className="p-6">
                  <div className="flex items-center gap-4 pb-2">
                    <div className="p-3 bg-blue-50 rounded-2xl">
                      <Users className="h-6 w-6 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Clientes</p>
                      <p className="text-2xl font-black text-slate-900 leading-tight">{myClients.length}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-none shadow-sm bg-white">
                <CardContent className="p-6">
                  <div className="flex items-center gap-4 pb-2">
                    <div className="p-3 bg-amber-50 rounded-2xl">
                      <DollarSign className="h-6 w-6 text-amber-600" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Saldo Licenças</p>
                      <p className="text-2xl font-black text-slate-900 leading-tight">{licenses.total - licenses.used}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
               <Card className="col-span-full border-none shadow-sm bg-[#124675]/5 border-2 border-dashed border-[#124675]/20">
                 <CardContent className="flex flex-col items-center justify-center p-12 text-center">
                   <div className="p-6 bg-white rounded-full shadow-xl mb-6">
                      <TrendingUp className="h-12 w-12 text-[#124675]" />
                   </div>
                   <h3 className="text-2xl font-black text-[#124675] mb-2">Resumo Consolidado</h3>
                   <p className="text-slate-500 max-w-sm mb-8">Em breve você visualizará aqui o faturamento consolidado de todos os seus clientes em tempo real.</p>
                   <Badge className="bg-[#124675] text-white px-4 py-1 text-xs font-bold uppercase tracking-widest">Em Desenvolvimento</Badge>
                 </CardContent>
               </Card>
            </div>
          </div>
        );
      case "ads":
        return (
          <div className="flex-1 flex flex-col -m-8 mt-0 bg-slate-50">
            {/* Header Padrao */}
            <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
              <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
                <div>
                  <h1 className="text-xl md:text-2xl font-bold text-slate-900">Meus Anúncios</h1>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadAds(true)}
                    disabled={loadingAds}
                    className="font-bold h-8 md:h-9 bg-white border-slate-200 text-slate-700 hover:bg-slate-50 px-3 md:px-4 gap-2 transition-all"
                  >
                    {loadingAds ? (
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">{loadingAds ? "Sincronizando..." : "Sincronizar"}</span>
                  </Button>
                </div>
              </div>
            </div>

            <div className="p-4 md:p-8 space-y-6">
              {!selectedOwnerId ? (
                 <Card className="p-20 text-center border-dashed border-2 bg-white flex flex-col items-center justify-center space-y-4">
                    <ShoppingBag className="h-12 w-12 text-slate-200" />
                    <h3 className="text-xl font-bold text-slate-800">Selecione uma conta no menu lateral</h3>
                    <p className="text-slate-500 max-w-sm font-medium">Use o seletor de contas na barra lateral esquerda para gerenciar os anúncios de um cliente.</p>
                 </Card>
              ) : (
                 <>
                    {/* O cabeçalho secundário e estatísticas foram removidos para reduzir a redundância conforme solicitado */}
                    <AnunciosPromocoes 
                      listings={listings} 
                      selectedOwnerId={selectedOwnerId}
                      onRefresh={loadAds}
                      pricingData={pricingData}
                      role="funcionario"
                    />
                 </>
              )}
            </div>
          </div>
        );
      case "metrics":
        return (
          <div className="flex-1 flex flex-col -m-8 mt-0 bg-slate-50">
             {/* Header Padrao */}
             <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
                <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900">Métricas</h1>
                    </div>
                </div>
            </div>

            <div className="p-4 md:p-8">
              {!selectedOwnerId ? (
                 <Card className="p-20 text-center border-dashed border-2 bg-white flex flex-col items-center justify-center space-y-4">
                    <Activity className="h-12 w-12 text-slate-200" />
                    <h3 className="text-xl font-bold text-slate-800">Selecione uma conta</h3>
                    <p className="text-slate-500 max-w-sm font-medium">Use o menu lateral para selecionar o cliente cujas métricas você deseja analisar.</p>
                 </Card>
              ) : (
                 <MetricsTab ownerId={selectedOwnerId} />
              )}
            </div>
          </div>
        );
      case "licenses":
        return (
          <div className="space-y-6">
            <div className="grid gap-6 md:grid-cols-3">
               <Card className="border-none shadow-sm bg-[#124675] text-white overflow-hidden relative">
                 <div className="absolute top-0 right-0 p-4 opacity-10">
                   <DollarSign className="h-24 w-24" />
                 </div>
                 <CardContent className="p-8">
                   <p className="text-blue-100 text-xs font-bold uppercase tracking-widest mb-2">Total Contratado</p>
                   <div className="text-4xl font-black">{licenses.total} Licenças</div>
                 </CardContent>
               </Card>

               <Card className="border-none shadow-sm bg-white overflow-hidden border border-slate-100">
                 <CardContent className="p-8 text-center flex flex-col items-center justify-center">
                   <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-2">Licenças Utilizadas</p>
                   <div className="text-4xl font-black text-slate-900 mb-4">{licenses.used}</div>
                   <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
                      <div className="bg-blue-600 h-full" style={{ width: `${(licenses.used/licenses.total)*100}%` }} />
                   </div>
                   <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tighter">{(licenses.used/licenses.total*100).toFixed(0)}% ocupado</p>
                 </CardContent>
               </Card>

               <Card className="border-none shadow-sm bg-white border border-slate-100">
                 <CardContent className="p-8 flex flex-col items-center justify-center text-center h-full">
                   <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-4">Novo fôlego para sua agência?</p>
                   <Button className="bg-[#124675] text-white hover:bg-[#124675]/90 font-black h-12 px-8 rounded-2xl w-full flex items-center gap-2">
                      <Zap className="h-5 w-5 fill-amber-400 text-amber-400 border-none" /> COMPRAR MAIS
                   </Button>
                 </CardContent>
               </Card>
            </div>

            <Card className="border-none shadow-sm bg-white overflow-hidden">
              <CardHeader className="border-b border-slate-100 flex flex-row items-center justify-between pb-4">
                <div>
                  <CardTitle className="text-xl font-bold text-slate-800">Seus Clientes</CardTitle>
                  <CardDescription>Lista de clientes gerenciados sob sua white label.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                 <div className="overflow-x-auto">
                   <table className="w-full text-left border-collapse">
                     <thead>
                       <tr className="bg-slate-50 border-b border-slate-100">
                         <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest">Cliente</th>
                         <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest">Plano</th>
                         <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest">Status</th>
                         <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-right">Ações</th>
                       </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-50">
                       {loading ? (
                          <tr><td colSpan={6} className="p-20 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-slate-200" /></td></tr>
                       ) : myClients.length === 0 ? (
                          <tr><td colSpan={6} className="p-20 text-center text-slate-400 font-medium">Nenhum cliente cadastrado. Clique em NOVO CLIENTE para começar.</td></tr>
                       ) : myClients.map((client: any) => (
                         <tr key={client.id} className="hover:bg-slate-50/50 transition-colors">
                           <td className="px-6 py-4">
                             <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-500 text-xs">
                                   <User className="h-4 w-4" />
                                </div>
                                <div>
                                  <div className="font-bold text-slate-900">{client.name || "Cliente"}</div>
                                  <div className="text-xs text-slate-500">{client.email}</div>
                                </div>
                             </div>
                           </td>
                           <td className="px-6 py-4">
                             <Badge variant="outline" className="font-bold bg-blue-50 text-blue-700 border-blue-100">White Label</Badge>
                           </td>
                           <td className="px-6 py-4">
                             <Badge className={client.has_ml_connected ? 'bg-emerald-500' : 'bg-orange-500'}>
                               {client.has_ml_connected ? 'Conectado' : 'Pendente ML'}
                             </Badge>
                           </td>
                           <td className="px-6 py-4 text-right">
                             <Button variant="ghost" size="icon" className="hover:bg-slate-200 rounded-xl">
                               <MoreVertical className="h-4 w-4 text-slate-400" />
                               <span className="sr-only">Menu</span>
                             </Button>
                           </td>
                         </tr>
                       ))}
                     </tbody>
                   </table>
                 </div>
              </CardContent>
            </Card>
          </div>
        );
      case "ads":
        return <PlaceholderSection title="Central de Anúncios" icon={Package} />;
      case "metrics":
        return <PlaceholderSection title="Análise de Desempenho" icon={BarChart3} />;
      case "settings":
        return <PlaceholderSection title="Configurações White Label" icon={Settings} />;
      default:
        return <div>Seção não encontrada</div>;
    }
  };

  return (
    <div className="flex-1 p-8 pt-6 space-y-8 bg-slate-50/50 min-h-screen">
      {(activeSection === "dashboard" || activeSection === "licenses" || activeSection === "tasks" || activeSection === "settings" || activeSection === "ads" || activeSection === "metrics") && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-[#124675]">Gestão White Label</h2>
            <p className="text-slate-500">
              {String(activeSection) === 'dashboard' ? 'Visão Geral' : 
               String(activeSection) === 'ads' ? 'Central de Anúncios' : 
               String(activeSection) === 'metrics' ? 'Análise de Desempenho' : 
               String(activeSection) === 'tasks' ? 'Fluxo de Trabalho' :
               String(activeSection) === 'licenses' ? 'Controle de Licenças' : 'Configurações do Painel'}
            </p>
          </div>
          
          {activeSection === "licenses" && (
            <div className="flex items-center space-x-2">
              <Button 
                onClick={() => setShowCreateDialog(true)}
                className="bg-[#124675] hover:bg-[#124675]/90 text-white shadow-lg h-11 px-6 rounded-xl font-bold"
              >
                <Plus className="mr-2 h-5 w-5" /> NOVO CLIENTE
              </Button>
            </div>
          )}
        </div>
      )}

      <div className={activeSection === 'ads' || activeSection === 'metrics' ? "" : "flex-1"}>
        {renderContent()}
      </div>

      {/* NOVO CLIENTE DIALOG */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="sm:max-w-[450px] p-0 overflow-hidden border-none rounded-3xl shadow-2xl">
          <div className="bg-[#124675] p-8 text-white">
             <div className="flex items-center gap-4 mb-4">
                <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md">
                   <UserPlus className="h-8 w-8 text-white" />
                </div>
                <div>
                  <DialogTitle className="text-2xl font-black">Novo Cliente WL</DialogTitle>
                  <DialogDescription className="text-blue-100/70 font-medium">
                    Cadastre um novo cliente na sua plataforma.
                  </DialogDescription>
                </div>
             </div>
          </div>
          
          <form onSubmit={handleCreateClient}>
            <div className="p-8 space-y-5 bg-white">
              <div className="space-y-2">
                <Label htmlFor="create-name" className="text-xs font-black uppercase text-slate-400 tracking-wider">Nome Completo</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                  <Input 
                    id="create-name" 
                    className="pl-10 h-12 bg-slate-50 border-none rounded-xl font-medium"
                    placeholder="Ex: João Silva" 
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="create-email" className="text-xs font-black uppercase text-slate-400 tracking-wider">E-mail de Acesso</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                  <Input 
                    id="create-email" 
                    type="email"
                    className="pl-10 h-12 bg-slate-50 border-none rounded-xl font-medium"
                    placeholder="email@cliente.com" 
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="create-password" className="text-xs font-black uppercase text-slate-400 tracking-wider">Senha Provisória</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                  <Input 
                    id="create-password" 
                    type="password"
                    className="pl-10 h-12 bg-slate-50 border-none rounded-xl font-medium"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    required
                  />
                </div>
              </div>
            </div>
            
            <div className="p-8 pb-10 bg-white">
              <Button 
                type="submit" 
                className="w-full h-14 bg-[#124675] hover:bg-[#124675]/90 text-white font-black text-lg rounded-2xl shadow-xl shadow-[#124675]/20 group transition-all"
                disabled={creating}
              >
                {creating ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <>ATIVAR AGORA <TrendingUp className="ml-2 h-5 w-5 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" /></>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlaceholderSection({ title, icon: Icon }: { title: string, icon: any }) {
  return (
    <Card className="col-span-full border-none shadow-sm bg-white p-20 text-center">
      <Icon className="h-16 w-16 text-slate-200 mx-auto mb-6" />
      <h3 className="text-2xl font-black text-slate-800 mb-2">{title}</h3>
      <p className="text-slate-500 max-w-md mx-auto mb-8 font-medium">Esta funcionalidade está sendo preparada para o ambiente White Label.</p>
    </Card>
  );
}
