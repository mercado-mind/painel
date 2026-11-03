import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { apiPost, apiRequest, apiGet, apiPut, apiDelete } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import {
  Users,
  UserPlus,
  Search,
  MoreVertical,
  Shield,
  UserCheck,
  UserX,
  Trash2,
  Loader2,
  Lock,
  Zap,
  Check,
  Copy,
} from "lucide-react";
import { EXTRA_SECTIONS } from "@/lib/routeAccess";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function Admin() {
  const { role, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [users, setUsers] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem("admin_users_list");
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      if (parsed.length > 0 && !parsed[0].id && parsed[0].user_id) return [];
      return parsed;
    } catch (e) {
      return [];
    }
  });
  const [loading, setLoading] = useState(!localStorage.getItem("admin_users_list"));
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  const [createdCredentials, setCreatedCredentials] = useState<{email:string, password:string}|null>(null);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copiado!", description: "Informação copiada para a área de transferência." });
  };

  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    name: "",
    role: "funcionario",
    linked_owner_id: "",
    extra_access: [] as string[]
  });

  const [accounts, setAccounts] = useState<any[]>([]);

  useEffect(() => {
    if (!authLoading && role !== "admin") {
      navigate("/anuncios");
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
          phone: u.phone || u.whatsapp || "---",
          is_active: u.is_active !== false,
          extra_access: Array.isArray(u.extra_access) ? u.extra_access : [],
          created_at: u.created_at,
          tier: u.tier || 'free',
          onboarding_answers: u.onboarding_answers || null
        }));
        setUsers(formattedUsers);
        localStorage.setItem("admin_users_list", JSON.stringify(formattedUsers));
      }
    } catch (error) {
      console.error("Erro ao carregar dados do admin:", error);
      toast({ title: "Erro", description: "Não foi possível carregar os usuários.", variant: "destructive" });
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
      setCreatedCredentials({ email: formData.email, password: formData.password });
      setFormData({ email: "", password: "", name: "", role: "funcionario", linked_owner_id: "", extra_access: [] });
      loadData();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (user: any, updates: any) => {
    try {
      const data = await apiPut('/api/auth/update-user', {
        user_id: user.id || user.user_id,
        ...updates
      });
      if (data.error) throw new Error(data.error);
      toast({ title: "Sucesso", description: "Usuário atualizado com sucesso!" });
      loadData();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    }
  };

  const handleDeleteUser = async (user: any) => {
    if (!confirm(`Tem certeza que deseja excluir permanentemente o usuário ${user.name}? Esta ação não pode ser desfeita.`)) return;
    try {
      const data = await apiDelete('/api/auth/delete-client', { owner_id: user.id || user.user_id });
      if (data.error) throw new Error(data.error);
      toast({ title: "Excluído", description: "Usuário removido com sucesso." });
      loadData();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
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

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'admin':
        return <Badge variant="destructive" className="text-[10px] font-bold uppercase">Admin</Badge>;
      case 'funcionario':
        return <Badge variant="secondary" className="text-[10px] font-bold uppercase">Funcionários</Badge>;
      case 'aluno_white_label':
        return <Badge className="text-[10px] font-bold uppercase bg-purple-100 text-purple-700 border-purple-200">Alunos</Badge>;
      case 'cliente_white_label':
        return <Badge className="text-[10px] font-bold uppercase bg-indigo-100 text-indigo-700 border-indigo-200">Clientes | Aluno</Badge>;
      case 'cliente_saas':
        return <Badge className="text-[10px] font-bold uppercase bg-blue-100 text-blue-700 border-blue-200">Clientes SaaS</Badge>;
      case 'cliente':
        return <Badge className="text-[10px] font-bold uppercase bg-emerald-100 text-emerald-700 border-emerald-200">Clientes Gestão</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px] font-bold uppercase border-slate-200 text-slate-500 bg-slate-50">{role}</Badge>;
    }
  };

  const getTierBadge = (tier: string) => {
    if (tier === 'pro') return <Badge className="bg-amber-100 text-amber-700 border-amber-200 text-[10px] font-bold uppercase">{tier}</Badge>;
    if (tier === 'full') return <Badge className="bg-purple-100 text-purple-700 border-purple-200 text-[10px] font-bold uppercase">{tier}</Badge>;
    return <Badge variant="outline" className="text-[10px] font-bold uppercase text-slate-400 bg-slate-50">Free</Badge>;
  };

  if (authLoading) return (
    <div className="flex items-center justify-center h-[calc(100vh-3rem)]">
      <Loader2 className="animate-spin h-8 w-8 text-primary" />
    </div>
  );

  return (
    <main className="flex-1 p-6 overflow-auto bg-slate-50/50">
      {/* Header */}
      <div className="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#124675] tracking-tight flex items-center gap-3">
            <Users className="h-6 w-6 text-primary" />
            Gestão de Usuários
          </h1>
          <p className="text-sm text-slate-500 mt-1">Administre acessos e permissões do sistema</p>
        </div>
        <Button onClick={() => setShowCreateDialog(true)} className="bg-[#124675] hover:bg-[#0d3458]">
          <UserPlus className="mr-2 h-4 w-4" />
          Novo Usuário
        </Button>
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Buscar por nome ou e-mail..."
            className="pl-9 bg-white border-slate-200"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="bg-slate-100 p-1 rounded-lg border border-slate-200 flex flex-wrap gap-1">
          {[
            { id: "all", label: "Todos" },
            { id: "funcionario", label: "Equipe" },
            { id: "aluno_white_label", label: "Alunos" },
            { id: "cliente_white_label", label: "Clie | Aluno" },
            { id: "cliente_saas", label: "SaaS" },
            { id: "cliente", label: "Gestão" }
          ].map((tab) => (
            <Button
              key={tab.id}
              variant={activeTab === tab.id ? "default" : "ghost"}
              size="sm"
              onClick={() => setActiveTab(tab.id)}
              className={`text-[11px] uppercase font-bold h-8 px-4 ${activeTab === tab.id ? "bg-white text-[#124675] shadow-sm hover:bg-white" : "text-slate-500 hover:bg-slate-200"
                }`}
            >
              {tab.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Tabela */}
      <Card className="shadow-sm border-slate-200/60 overflow-hidden">
        <CardContent className="p-0 bg-white">
          <div className="overflow-x-auto text-[13px]">
            <table className="w-full min-w-[1650px]">
              <thead>
                <tr className="border-b bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wider">
                  <th className="px-6 py-4 text-left font-bold">Usuário</th>
                  <th className="px-6 py-4 text-left font-bold">Cargo</th>
                  <th className="px-6 py-4 text-left font-bold">Plano</th>
                  <th className="px-6 py-4 text-left font-bold">Nicho</th>
                  <th className="px-6 py-4 text-left font-bold">Faturamento</th>
                  <th className="px-6 py-4 text-left font-bold">Objetivo</th>
                  <th className="px-6 py-4 text-left font-bold">Tráfego Pago</th>
                  <th className="px-6 py-4 text-left font-bold">Status</th>
                  <th className="px-6 py-4 text-right font-bold w-20">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="p-20 text-center">
                      <div className="flex flex-col items-center gap-3 opacity-30">
                        <Loader2 className="animate-spin h-8 w-8 text-primary" />
                        <span className="text-xs font-bold uppercase">Carregando Usuários...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-20 text-center text-slate-400 italic">
                      Nenhum usuário encontrado na base de dados.
                    </td>
                  </tr>
                ) : filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                          <span className="text-blue-600 font-bold text-xs">{(user.name || "S")[0].toUpperCase()}</span>
                        </div>
                        <div>
                          <p className="font-bold text-slate-800">{user.name || "Sem Nome"}</p>
                          <div className="flex flex-col gap-0.5 mt-0.5">
                            <p className="text-[11px] text-slate-400 font-medium">{user.email}</p>
                            <p className="text-[11px] text-[#124675] font-bold">{user.phone}</p>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap items-center gap-1">
                        {getRoleBadge(user.role)}
                        {user.role !== 'admin' && EXTRA_SECTIONS.filter((s) => (user.extra_access || []).includes(s.key)).map((s) => (
                          <Badge key={s.key} className="text-[10px] font-bold uppercase bg-teal-50 text-teal-700 border-teal-200">+ {s.label}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-4">{getTierBadge(user.tier)}</td>
                    <td className="px-6 py-4 max-w-[190px] text-xs text-slate-600 whitespace-normal break-words">
                      {user.onboarding_answers?.business || '--'}
                    </td>
                    <td className="px-6 py-4 max-w-[190px] text-xs text-slate-600 whitespace-normal">
                      {user.onboarding_answers?.monthly_revenue || user.onboarding_answers?.monthly_ads || '--'}
                    </td>
                    <td className="px-6 py-4 max-w-[230px] text-xs text-slate-600 whitespace-normal break-words">
                      {user.onboarding_answers?.goal || '--'}
                    </td>
                    <td className="px-6 py-4 max-w-[170px] text-xs text-slate-600 whitespace-normal">
                      {user.onboarding_answers?.experience || '--'}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className={`h-2 w-2 rounded-full ${user.is_active ? 'bg-emerald-500 animate-pulse' : 'bg-red-400'}`} />
                        <span className={`text-[11px] font-bold uppercase tracking-tight ${user.is_active ? 'text-emerald-600' : 'text-red-500'}`}>
                          {user.is_active ? 'Ativo' : 'Bloqueado'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-slate-100">
                            <MoreVertical className="h-4 w-4 text-slate-400" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuLabel className="text-[10px] font-bold uppercase text-slate-400 px-3 py-2">Administrar</DropdownMenuLabel>

                          <DropdownMenuItem onClick={() => handleUpdateUser(user, { is_active: !user.is_active })} className="text-xs font-medium cursor-pointer">
                            {user.is_active ? <UserX className="h-3.5 w-3.5 mr-2 text-red-500" /> : <UserCheck className="h-3.5 w-3.5 mr-2 text-emerald-500" />}
                            {user.is_active ? 'Bloquear Acesso' : 'Ativar Acesso'}
                          </DropdownMenuItem>

                          <DropdownMenuSeparator />

                          <DropdownMenuLabel className="text-[10px] font-bold uppercase text-slate-400 px-3 py-2">Alterar Cargo</DropdownMenuLabel>
                          {['admin', 'funcionario', 'cliente'].map((r) => (
                            <DropdownMenuItem
                              key={r}
                              disabled={user.role === r}
                              onClick={() => handleUpdateUser(user, { role: r })}
                              className="text-xs font-medium cursor-pointer"
                            >
                              <Shield className={`h-3.5 w-3.5 mr-2 ${user.role === r ? 'text-blue-500' : 'text-slate-400'}`} />
                              {r.charAt(0).toUpperCase() + r.slice(1)}
                            </DropdownMenuItem>
                          ))}

                          {user.role !== 'admin' && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuLabel className="text-[10px] font-bold uppercase text-slate-400 px-3 py-2">Acessos extras</DropdownMenuLabel>
                              {EXTRA_SECTIONS.map((s) => {
                                const on = (user.extra_access || []).includes(s.key);
                                return (
                                  <DropdownMenuCheckboxItem
                                    key={s.key}
                                    checked={on}
                                    onSelect={(e) => e.preventDefault()}
                                    onCheckedChange={() => handleUpdateUser(user, { extra_access: on ? user.extra_access.filter((k: string) => k !== s.key) : [...(user.extra_access || []), s.key] })}
                                    className="text-xs font-medium cursor-pointer"
                                  >
                                    {s.label}
                                  </DropdownMenuCheckboxItem>
                                );
                              })}
                            </>
                          )}

                          <DropdownMenuSeparator />

                          <DropdownMenuLabel className="text-[10px] font-bold uppercase text-slate-400 px-3 py-2">Alterar Plano</DropdownMenuLabel>
                          {['free', 'pro', 'full'].map((t) => (
                            <DropdownMenuItem
                              key={t}
                              disabled={user.tier === t}
                              onClick={() => handleUpdateUser(user, { tier: t })}
                              className="text-xs font-medium cursor-pointer"
                            >
                              <Zap className={`h-3.5 w-3.5 mr-2 ${user.tier === t ? 'text-amber-500' : 'text-slate-400'}`} />
                              Plano {t.toUpperCase()}
                            </DropdownMenuItem>
                          ))}

                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleDeleteUser(user)} className="text-xs font-medium text-red-600 focus:text-red-600 cursor-pointer">
                            <Trash2 className="h-3.5 w-3.5 mr-2" /> Deletar Usuário
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Dialog Cadastro */}
      <Dialog open={showCreateDialog} onOpenChange={(val) => {
        if (!val && createdCredentials) setCreatedCredentials(null);
        setShowCreateDialog(val);
      }}>
        <DialogContent className="sm:max-w-lg">
          {createdCredentials ? (
            <div className="flex flex-col items-center justify-center p-6 space-y-6">
              <div className="h-16 w-16 bg-emerald-100 rounded-full flex items-center justify-center text-emerald-600 mb-2">
                <UserCheck className="h-8 w-8" />
              </div>
              <div className="text-center">
                <h2 className="text-xl font-bold text-slate-900">Usuário Cadastrado com Sucesso!</h2>
                <p className="text-sm text-slate-500 mt-2">Envie os dados de acesso abaixo para o novo usuário antes de fechar esta tela.</p>
              </div>
              <div className="w-full bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-4">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">E-mail de acesso</p>
                  <div className="flex items-center gap-2">
                    <Input readOnly value={createdCredentials.email} className="bg-white font-medium" />
                    <Button type="button" variant="outline" size="icon" onClick={() => copyToClipboard(createdCredentials.email)}>
                      <Copy className="h-4 w-4 text-slate-500" />
                    </Button>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Senha de acesso</p>
                  <div className="flex items-center gap-2">
                    <Input readOnly value={createdCredentials.password} className="bg-white font-medium" />
                    <Button type="button" variant="outline" size="icon" onClick={() => copyToClipboard(createdCredentials.password)}>
                      <Copy className="h-4 w-4 text-slate-500" />
                    </Button>
                  </div>
                </div>
              </div>
              <Button className="w-full h-12 text-md font-bold mt-4" onClick={() => {
                setCreatedCredentials(null);
                setShowCreateDialog(false);
              }}>
                <Check className="h-5 w-5 mr-2" />
                Concluí, pode fechar
              </Button>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Novo Usuário</DialogTitle>
                <DialogDescription>
                  Preencha os dados para criar um novo acesso ao sistema.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreateUser} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Nome Completo</Label>
                <Input
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  required
                  placeholder="Ex: João Silva"
                />
              </div>
              <div className="space-y-2">
                <Label>E-mail</Label>
                <Input
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  required
                  type="email"
                  placeholder="joao@email.com"
                />
              </div>
              <div className="space-y-2">
                <Label>Senha</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={formData.password}
                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                    required
                    type="password"
                    placeholder="••••••••"
                    className="pl-9"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Cargo</Label>
                <select
                  value={formData.role}
                  onChange={e => setFormData({ ...formData, role: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="funcionario">Funcionário</option>
                  <option value="cliente">Cliente</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
              {formData.role !== "admin" && (
                <div className="space-y-2 sm:col-span-2">
                  <Label>Acessos extras</Label>
                  <p className="text-[11px] text-slate-500">Somam às abas do cargo. O usuário passa a ver estas abas também.</p>
                  <div className="flex flex-wrap gap-4">
                    {EXTRA_SECTIONS.map((s) => (
                      <label key={s.key} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="h-4 w-4 accent-[#124675]" checked={formData.extra_access.includes(s.key)}
                          onChange={(e) => setFormData({ ...formData, extra_access: e.target.checked ? [...formData.extra_access, s.key] : formData.extra_access.filter((k) => k !== s.key) })} />
                        {s.label}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* O campo de 'Vincular Conta ML' foi removido permanentemente. 
                Agora, clientes recém-criados farão a integração na sua própria dashboard. */}

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setShowCreateDialog(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : <UserPlus className="h-4 w-4 mr-2" />}
                Criar Usuário
              </Button>
            </DialogFooter>
          </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
