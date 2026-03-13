import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { apiPost, apiRequest, apiGet } from "@/lib/api";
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

  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    name: "",
    role: "funcionario",
    linked_owner_id: ""
  });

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

  const getRoleBadge = (role: string) => {
    if (role === 'admin') return <Badge variant="destructive" className="text-xs">Admin</Badge>;
    if (role === 'funcionario') return <Badge variant="secondary" className="text-xs">Funcionário</Badge>;
    return <Badge variant="outline" className="text-xs">Cliente</Badge>;
  };

  const getTierBadge = (tier: string) => {
    if (tier === 'pro') return <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/30 text-xs">{tier.toUpperCase()}</Badge>;
    if (tier === 'full') return <Badge className="bg-purple-500/10 text-purple-600 border-purple-500/30 text-xs">{tier.toUpperCase()}</Badge>;
    return <Badge variant="outline" className="text-xs text-muted-foreground">Free</Badge>;
  };

  if (authLoading) return (
    <div className="flex items-center justify-center h-[calc(100vh-3rem)]">
      <Loader2 className="animate-spin h-8 w-8 text-primary" />
    </div>
  );

  return (
    <main className="flex-1 p-6 overflow-auto">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Users className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-bold">Gestão de Usuários</h1>
        </div>
        <Button onClick={() => setShowCreateDialog(true)} size="sm">
          <UserPlus className="mr-2 h-4 w-4" />
          Novo Usuário
        </Button>
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome ou e-mail..."
            className="pl-9"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="all">Todos</TabsTrigger>
            <TabsTrigger value="funcionario">Funcionários</TabsTrigger>
            <TabsTrigger value="cliente">Clientes</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-muted-foreground text-xs uppercase tracking-wide">
                  <th className="px-4 py-3 text-left font-medium">Usuário</th>
                  <th className="px-4 py-3 text-left font-medium">Cargo</th>
                  <th className="px-4 py-3 text-left font-medium">Plano</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center">
                      <Loader2 className="animate-spin h-6 w-6 text-primary mx-auto" />
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-muted-foreground text-sm">
                      Nenhum usuário encontrado.
                    </td>
                  </tr>
                ) : filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <span className="text-primary font-semibold text-xs">{(user.name || "S")[0].toUpperCase()}</span>
                        </div>
                        <div>
                          <p className="font-medium text-sm">{user.name || "Sem Nome"}</p>
                          <p className="text-xs text-muted-foreground">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{getRoleBadge(user.role)}</td>
                    <td className="px-4 py-3">{getTierBadge(user.tier)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className={`h-2 w-2 rounded-full ${user.is_active ? 'bg-emerald-500' : 'bg-red-500'}`} />
                        <span className={`text-xs font-medium ${user.is_active ? 'text-emerald-600' : 'text-red-500'}`}>
                          {user.is_active ? 'Ativo' : 'Bloqueado'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel className="text-xs text-muted-foreground">Ações</DropdownMenuLabel>
                          <DropdownMenuItem
                            onClick={() => toggleUserStatus(user)}
                            className={user.is_active ? 'text-red-500 focus:text-red-500' : 'text-emerald-600 focus:text-emerald-600'}
                          >
                            {user.is_active
                              ? <><UserX className="h-4 w-4 mr-2" /> Revogar Acesso</>
                              : <><UserCheck className="h-4 w-4 mr-2" /> Conceder Acesso</>
                            }
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-500 focus:text-red-500">
                            <Trash2 className="h-4 w-4 mr-2" /> Deletar Usuário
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
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="sm:max-w-lg">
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
            </div>

            {formData.role === 'cliente' && (
              <div className="space-y-2 border-t pt-4">
                <Label className="flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-primary" /> Conta ML vinculada
                </Label>
                <select
                  value={formData.linked_owner_id}
                  onChange={e => setFormData({ ...formData, linked_owner_id: e.target.value })}
                  required
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Selecione a conta MLB...</option>
                  {accounts.map(acc => (
                    <option key={acc.owner_id} value={acc.owner_id}>{acc.client_name || acc.owner_id}</option>
                  ))}
                </select>
              </div>
            )}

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
        </DialogContent>
      </Dialog>
    </main>
  );
}
