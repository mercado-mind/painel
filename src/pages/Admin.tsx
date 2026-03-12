import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { apiPost, apiRequest, apiGet, apiDelete, apiPut } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { 
  Users, 
  UserPlus, 
  Search, 
  MoreVertical, 
  Shield, 
  UserCheck, 
  UserX, 
  Edit2, 
  Trash2, 
  Loader2,
  Lock,
  Mail,
  Zap,
  Tag
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function Admin() {
  const { role, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  // States
  const [users, setUsers] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem("admin_users_list");
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      // Se for formato antigo (com user_id mas sem id), ignorar cache
      if (parsed.length > 0 && !parsed[0].id && parsed[0].user_id) return [];
      return parsed;
    } catch (e) {
      return [];
    }
  });
  const [loading, setLoading] = useState(!localStorage.getItem("admin_users_list"));
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  
  // Cadastro States
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    name: "",
    role: "funcionario",
    linked_owner_id: ""
  });

  // Load accounts for client linking
  const [accounts, setAccounts] = useState<any[]>([]);

  useEffect(() => {
    if (!authLoading && role !== "admin") {
      navigate("/");
    } else if (role === "admin") {
      loadData();
    }
  }, [authLoading, role]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [accountsData, userData] = await Promise.all([
        apiRequest("/api/ml/accounts"),
        apiGet("/api/auth/users")
      ]);
      
      setAccounts(accountsData?.accounts || []);
      
      if (userData?.users && Array.isArray(userData.users)) {
          const formattedUsers = userData.users.map((u: any) => ({
              id: u.user_id,
              name: u.user_name || u.name || "Sem Nome",
              email: u.email || "---",
              role: u.role,
              is_active: u.is_active !== false,
              created_at: u.created_at,
              tier: u.tier || 'free'
          }));
          setUsers(formattedUsers);
          localStorage.setItem("admin_users_list", JSON.stringify(formattedUsers));
      }
      
    } catch (error) {
      console.error("Erro ao carregar dados do admin:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const data = await apiPost('/api/auth/create-employee', formData);
      if (data.error) throw new Error(data.error);

      toast({ title: "Sucesso", description: "Usuário cadastrado com sucesso!" });
      setShowCreateDialog(false);
      setFormData({ email: "", password: "", name: "", role: "funcionario", linked_owner_id: "" });
      loadData();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const toggleUserStatus = async (user: any) => {
    try {
        toast({ title: "Status alterado", description: `Acesso de ${user.name} foi ${user.is_active ? 'desativado' : 'ativado'}.` });
    } catch (err) {
        toast({ title: "Erro", description: "Falha ao mudar status" });
    }
  };

  const filteredUsers = (users || []).filter(u => {
    if (!u) return false;
    const name = u.name || "";
    const email = u.email || "";
    const matchesSearch = name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesTab = activeTab === "all" || u.role === activeTab;
    return matchesSearch && matchesTab;
  });

  if (authLoading) return <div className="min-h-screen flex items-center justify-center bg-[#0d1525]"><Loader2 className="animate-spin text-primary" /></div>;

  return (
    <div className="admin-theme min-h-screen bg-background p-8 font-sans">
      <div className="max-w-7xl mx-auto">
        {/* Header Gestão */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-black text-foreground tracking-tighter flex items-center gap-3">
              <Users className="text-primary h-8 w-8" />
              GESTÃO DE <span className="text-primary">USUÁRIOS</span>
            </h1>
            <p className="text-muted-foreground text-xs font-mono uppercase tracking-widest mt-1">
              Centro de Controle e Autorização
            </p>
          </div>
          <Button 
            onClick={() => setShowCreateDialog(true)}
            className="bg-primary text-primary-foreground font-bold shadow-[var(--glow-cyan)] hover:brightness-110"
          >
            <UserPlus className="mr-2 h-4 w-4" />
            NOVO OPERADOR
          </Button>
        </div>

        {/* Filtros e Busca */}
        <div className="flex flex-col md:flex-row gap-4 mb-6">
          <div className="relative flex-1 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
            <Input 
              placeholder="Buscar por nome ou e-mail..." 
              className="pl-10 bg-card border-primary/20 focus:border-primary focus:ring-1 focus:ring-primary h-11"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="bg-card w-full md:w-auto p-1 rounded-lg border border-primary/10">
            <TabsList className="bg-transparent border-none">
              <TabsTrigger value="all" className="data-[state=active]:bg-primary/20 data-[state=active]:text-primary font-bold text-[10px] uppercase">Todos</TabsTrigger>
              <TabsTrigger value="funcionario" className="data-[state=active]:bg-primary/20 data-[state=active]:text-primary font-bold text-[10px] uppercase">Funcionários</TabsTrigger>
              <TabsTrigger value="cliente" className="data-[state=active]:bg-primary/20 data-[state=active]:text-primary font-bold text-[10px] uppercase">Clientes</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Tabela de Usuários */}
        <Card className="bg-card/50 border-primary/10 backdrop-blur-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-primary/10 bg-black/20 text-[10px] uppercase font-bold text-muted-foreground tracking-widest">
                  <th className="px-6 py-4">Detalhes do Usuário</th>
                  <th className="px-6 py-4">Cargo / Permissões</th>
                  <th className="px-6 py-4">Plano (Tier)</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-primary/5">
                {loading ? (
                  <tr><td colSpan={5} className="p-20 text-center"><Loader2 className="animate-spin text-primary mx-auto h-8 w-8" /></td></tr>
                ) : filteredUsers.length === 0 ? (
                    <tr><td colSpan={5} className="p-20 text-center text-muted-foreground font-mono uppercase text-xs">Nenhum usuário encontrado.</td></tr>
                ) : filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-primary/5 transition-colors group">
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                          <span className="text-primary font-bold">{(user.name || "S")[0]}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="font-bold text-sm text-foreground">{user.name || "Sem Nome"}</span>
                          <span className="text-xs text-muted-foreground flex items-center gap-1 font-mono uppercase">
                             ID: {(user.id || user.user_id || "---").substring(0,8)}...
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2">
                        {user.role === 'admin' ? (
                            <Badge className="bg-red-500/10 text-red-400 border-red-500/20 font-bold text-[9px] uppercase"><Shield className="h-3 w-3 mr-1" /> Admin</Badge>
                        ) : (
                            <Badge className="bg-primary/10 text-primary border-primary/20 font-bold text-[9px] uppercase"><UserCheck className="h-3 w-3 mr-1" /> {user.role}</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-5">
                       <Badge variant="outline" className="font-mono text-[9px] uppercase border-primary/30 text-primary font-bold">
                         <Zap className="h-3 w-3 mr-1 text-amber-500" /> {user.tier}
                       </Badge>
                    </td>
                    <td className="px-6 py-5">
                        <div className="flex items-center gap-2">
                             <div className={`h-2 w-2 rounded-full animate-pulse ${user.is_active ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-red-500'}`} />
                             <span className={`text-[10px] font-bold uppercase ${user.is_active ? 'text-emerald-500' : 'text-red-500'}`}>
                                {user.is_active ? 'Autorizado' : 'Bloqueado'}
                             </span>
                        </div>
                    </td>
                    <td className="px-6 py-5 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="admin-theme bg-card border-primary/20 min-w-48 shadow-[var(--glow-cyan)]">
                          <DropdownMenuLabel className="text-[10px] uppercase tracking-widest opacity-50">Controle de Identidade</DropdownMenuLabel>
                          <DropdownMenuItem className="focus:bg-primary/20 focus:text-primary cursor-pointer gap-2 font-bold text-xs uppercase">
                            <Edit2 className="h-3.5 w-3.5" /> Editar Perfil
                          </DropdownMenuItem>
                          <DropdownMenuItem className="focus:bg-primary/20 focus:text-primary cursor-pointer gap-2 font-bold text-xs uppercase">
                            <Tag className="h-3.5 w-3.5" /> Mudar Plano
                          </DropdownMenuItem>
                          <DropdownMenuItem 
                            onClick={() => toggleUserStatus(user)}
                            className={`focus:bg-primary/20 cursor-pointer gap-2 font-bold text-xs uppercase ${user.is_active ? 'text-red-400 focus:text-red-400' : 'text-emerald-400 focus:text-emerald-400'}`}
                          >
                            {user.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                            {user.is_active ? 'Revogar Acesso' : 'Conceder Acesso'}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator className="bg-primary/10" />
                          <DropdownMenuItem className="text-red-500 focus:bg-red-500/10 focus:text-red-500 cursor-pointer gap-2 font-bold text-xs uppercase">
                            <Trash2 className="h-3.5 w-3.5" /> Deletar Usuário
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Dialog Cadastro */}
        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogContent className="admin-theme bg-card border-primary/20 sm:max-w-xl shadow-[var(--glow-cyan)] backdrop-blur-xl">
             <DialogHeader>
                <DialogTitle className="text-2xl font-black text-foreground tracking-tighter">
                    NOVO <span className="text-primary">USUÁRIO</span>
                </DialogTitle>
                <DialogDescription className="text-xs uppercase font-mono tracking-widest">
                    Provisionamento manual de acesso
                </DialogDescription>
             </DialogHeader>
             
             <form onSubmit={handleCreateUser} className="space-y-6 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Nome Completo</Label>
                        <Input 
                            value={formData.name}
                            onChange={e => setFormData({...formData, name: e.target.value})}
                            required
                            placeholder="Ex: João Silva"
                            className="bg-primary/5 border-primary/20 h-11 focus:ring-1 focus:ring-primary"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">E-mail Corporativo</Label>
                        <Input 
                            value={formData.email}
                            onChange={e => setFormData({...formData, email: e.target.value})}
                            required
                            type="email"
                            placeholder="joao@mercadomind.com.br"
                            className="bg-primary/5 border-primary/20 h-11 focus:ring-1 focus:ring-primary"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Chave de Segurança (Senha)</Label>
                        <div className="relative">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input 
                                value={formData.password}
                                onChange={e => setFormData({...formData, password: e.target.value})}
                                required
                                type="password"
                                placeholder="••••••••"
                                className="bg-primary/5 border-primary/20 h-11 pl-10 focus:ring-1 focus:ring-primary"
                            />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Função / Role</Label>
                        <select 
                            value={formData.role}
                            onChange={e => setFormData({...formData, role: e.target.value})}
                            className="flex h-11 w-full rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                            <option value="funcionario">Assistente (Funcionário)</option>
                            <option value="cliente">Cliente Externo</option>
                            <option value="admin">Administrador do Sistema</option>
                        </select>
                    </div>
                </div>

                {formData.role === 'cliente' && (
                    <div className="space-y-2 border-t border-primary/10 pt-4">
                        <Label className="text-[10px] font-bold uppercase tracking-widest text-primary flex items-center gap-2">
                            <Zap className="h-3 w-3" /> Vinculação de Conta
                        </Label>
                        <select 
                            value={formData.linked_owner_id}
                            onChange={e => setFormData({...formData, linked_owner_id: e.target.value})}
                            required
                            className="flex h-11 w-full rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                            <option value="">Selecione a conta MLB alvo...</option>
                            {accounts.map(acc => (
                                <option key={acc.owner_id} value={acc.owner_id}>{acc.client_name || acc.owner_id}</option>
                            ))}
                        </select>
                    </div>
                )}

                <DialogFooter className="border-t border-primary/10 pt-6">
                    <Button type="button" variant="outline" onClick={() => setShowCreateDialog(false)} className="font-bold uppercase text-[10px] border-primary/20 hover:bg-primary/10">Abortar</Button>
                    <Button type="submit" disabled={creating} className="bg-primary text-primary-foreground font-bold shadow-[var(--glow-cyan)] px-8">
                        {creating ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : <UserPlus className="h-4 w-4 mr-2" />}
                        PROVISIONAR ACESSO
                    </Button>
                </DialogFooter>
             </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
