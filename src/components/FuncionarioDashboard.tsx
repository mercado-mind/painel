import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  DollarSign,
  Package,
  ClipboardList,
  Link,
  AlertCircle,
  PieChart,
  Clock,
  ArrowRight,
  User,
  CheckCircle2
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiGet } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useWhiteLabelTasks } from "@/hooks/useWhiteLabelTasks";
import { cn } from "@/lib/utils";

export function FuncionarioDashboard() {
  const navigate = useNavigate();
  const { toast } = useToast();
  // myClients vêm de /api/ml/accounts — mesma fonte do componente Clientes.tsx
  const [myClients, setMyClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { tasks: wlTasks } = useWhiteLabelTasks();
  const [selectedTask, setSelectedTask] = useState<any>(null);

  useEffect(() => {
    loadClients();
  }, []);

  const loadClients = async () => {
    try {
      // Usar o mesmo endpoint que Clientes.tsx usa — retorna todos os clientes para funcionário
      const { apiRequest } = await import("@/lib/api");
      const data = await apiRequest("/api/ml/accounts");
      // Dashboard exclusivo do funcionário: ver apenas clientes com role === 'cliente'
      const filtered = (data?.accounts || []).filter((acc: any) => acc.role === 'cliente');
      setMyClients(filtered);
    } catch (e: any) {
      toast({
        title: "Erro de Conexão",
        description: "Não foi possível carregar a lista de clientes.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  // Computed stats (apenas clientes ATIVOS)
  const activeClients = myClients.filter(c => c.is_active !== false);
  const mlTokensConnected = activeClients.filter(c => !!c.ml_user_id).length;
  const totalMensal = activeClients.filter(c => c.format_contrat !== 'contrato').length;
  const totalContrato = activeClients.filter(c => c.format_contrat === 'contrato').length;

  const sixtyDaysFromNow = new Date();
  sixtyDaysFromNow.setDate(sixtyDaysFromNow.getDate() + 60);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // Atenção a Renovações: somente clientes ATIVOS com contrato vencendo
  const expiringContracts = activeClients.filter(c => {
    const tipo = (c.format_contrat || '').toLowerCase();
    if (tipo === 'contrato' && c.data_conclusao) {
      const dueDate = new Date(c.data_conclusao);
      return dueDate >= thirtyDaysAgo && dueDate <= sixtyDaysFromNow;
    }
    return false;
  }).sort((a, b) => new Date(a.data_conclusao).getTime() - new Date(b.data_conclusao).getTime());

  const pendingTasks = wlTasks?.filter(t => t.status !== 'concluida')
    .sort((a, b) => new Date(a.due_date || a.created_at).getTime() - new Date(b.due_date || b.created_at).getTime())
    .slice(0, 4) || [];

  return (
    <div className="flex-1 flex flex-col">
      {/* Header padrão — mesmo formato do Métricas */}
      <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
        <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Dashboard</h1>
          </div>
        </div>
      </div>

      <div className="flex-1 bg-slate-50 p-4 md:p-8 space-y-6">
        {/* Stats grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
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

          <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-center gap-4 pb-2">
                <div className="p-3 bg-amber-50 rounded-2xl">
                  <Package className="h-6 w-6 text-amber-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Tarefas Ativas</p>
                  <p className="text-2xl font-black text-slate-900 leading-tight">{pendingTasks.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-center gap-4 pb-2">
                <div className="p-3 bg-emerald-50 rounded-2xl">
                  <DollarSign className="h-6 w-6 text-emerald-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Receita Total</p>
                  <p className="text-2xl font-black text-slate-900 leading-tight">
                    {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                      activeClients.reduce((sum, c) => sum + (Number(c.contract_value) || 0), 0)
                    )}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-white hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-center gap-4 pb-2">
                <div className="p-3 bg-indigo-50 rounded-2xl">
                  <Link className="h-6 w-6 text-indigo-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Integrações</p>
                  <div className="flex items-baseline gap-2">
                    <p className="text-2xl font-black text-slate-900 leading-tight">{mlTokensConnected}</p>
                    <span className="text-xs font-bold text-slate-400">/{activeClients.length} OK</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7 h-full items-start">

          {/* Tarefas Recentes (col-span-4) */}
          <Card className="col-span-4 border-none shadow-sm bg-white min-h-[400px]">
            <CardHeader className="border-b border-slate-50 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xl font-bold flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-blue-600" />
                  Tarefas Recentes
                </CardTitle>
                <CardDescription className="font-medium text-slate-500">Próximos passos operacionais pendentes</CardDescription>
              </div>
              <Button
                variant="ghost"
                onClick={() => navigate(`/dashboard`)}
                className="text-blue-600 font-bold hover:bg-blue-50"
              >
                Ver Todas <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-6">
              {pendingTasks.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-10 text-center text-slate-400">
                  <CheckCircle2 className="h-12 w-12 mb-3 text-emerald-100" />
                  <p className="font-bold">Nenhuma tarefa pendente!</p>
                  <p className="text-sm">Sua operação está em dia.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingTasks.map((task: any) => {
                    const priorityConfig: Record<string, { color: string; label: string }> = {
                      alta:  { color: 'bg-red-500',   label: 'Alta' },
                      media: { color: 'bg-amber-500', label: 'Média' },
                      baixa: { color: 'bg-blue-400',  label: 'Baixa' },
                    };
                    const statusConfig: Record<string, { bg: string; text: string; label: string }> = {
                      pendente:     { bg: 'bg-slate-100', text: 'text-slate-600', label: 'Pendente' },
                      em_progresso: { bg: 'bg-blue-100',  text: 'text-blue-700',  label: 'Em Progresso' },
                      concluida:    { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Concluída' },
                      cancelada:    { bg: 'bg-red-100',   text: 'text-red-700',   label: 'Cancelada' },
                    };
                    const prio = priorityConfig[task.priority] || priorityConfig.baixa;
                    const stat = statusConfig[task.status] || statusConfig.pendente;
                    return (
                      <div
                        key={task.id}
                        className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100/50 hover:bg-blue-50/30 transition-colors cursor-pointer"
                        onClick={() => setSelectedTask(task)}
                      >
                        <div className={cn("mt-1.5 w-2.5 h-2.5 rounded-full shrink-0", prio.color)} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <h4 className="font-bold text-slate-800 text-sm leading-tight">{task.title}</h4>
                            <span className={cn("shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full", stat.bg, stat.text)}>{stat.label}</span>
                          </div>
                          {task.description && (
                            <p className="text-xs text-slate-500 line-clamp-1 mb-1.5">{task.description}</p>
                          )}
                          <div className="flex items-center gap-3 flex-wrap">
                            {task.client_name && (
                              <span className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                                <User className="h-3 w-3" /> {task.client_name}
                              </span>
                            )}
                            {task.due_date && (
                              <span className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                                <Clock className="h-3 w-3" />
                                {new Date(task.due_date).toLocaleDateString('pt-BR')}
                              </span>
                            )}
                            <span className="text-[10px] font-bold text-slate-300">Prioridade: {prio.label}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Sidebar direita (col-span-3) */}
          <div className="col-span-3 space-y-6">
            {/* Avisos Renovação — somente clientes ativos */}
            <Card className="border-none shadow-sm bg-white">
              <CardHeader className="border-b border-slate-50 pb-4">
                <CardTitle className="text-lg font-bold flex items-center gap-2">
                  <AlertCircle className="h-5 w-5 text-amber-500" />
                  Atenção a Renovações
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 px-6 pt-5">
                {expiringContracts.length === 0 ? (
                  <p className="text-sm text-slate-500 font-medium text-center py-4">Nenhum contrato vencendo nos próximos 60 dias.</p>
                ) : (
                  <div className="space-y-3">
                    {expiringContracts.map((client: any) => {
                      const dueDate = new Date(client.data_conclusao);
                      const today = new Date();
                      const isExpired = dueDate < today;
                      const daysLeft = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 3600 * 24));
                      // Nome do cliente: usa client_name ou nickname do ML
                      const displayName = client.client_name || client.ml_user_data?.nickname || 'Sem nome';
                      return (
                        <div key={client.owner_id} className={cn(
                          "flex items-center justify-between p-3 rounded-xl border",
                          isExpired ? "bg-red-50/60 border-red-100" : "bg-orange-50/50 border-orange-100"
                        )}>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-slate-800 text-sm truncate">{displayName}</p>
                              {isExpired && (
                                <span className="text-[9px] font-black uppercase bg-red-500 text-white px-1.5 py-0.5 rounded-full">Vencido</span>
                              )}
                            </div>
                            <p className="text-[10px] uppercase font-bold text-slate-400">
                              {dueDate.toLocaleDateString('pt-BR')} {isExpired ? `(há ${Math.abs(daysLeft)} dias)` : `(em ${daysLeft} dias)`}
                            </p>
                          </div>
                          <Badge className={cn("ml-3 max-w-fit font-bold", isExpired ? 'bg-red-500 text-white' : daysLeft <= 15 ? 'bg-orange-500 text-white' : 'bg-orange-100 text-orange-700')}>
                            R$ {Number(client.contract_value).toLocaleString('pt-BR')}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Perfil da Carteira */}
            <Card className="border-none shadow-sm bg-white">
              <CardHeader className="border-b border-slate-50 pb-4">
                <CardTitle className="text-lg font-bold flex items-center gap-2">
                  <PieChart className="h-5 w-5 text-[#124675]" />
                  Perfil da Carteira
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6">
                {activeClients.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-4">Nenhum cliente ativo cadastrado.</p>
                ) : (
                  <div className="flex items-center gap-6">
                    <div className="relative shrink-0">
                      <svg width="110" height="110" viewBox="0 0 110 110">
                        <circle cx="55" cy="55" r="40" fill="none" stroke="#e2e8f0" strokeWidth="18" />
                        {totalMensal > 0 && (
                          <circle
                            cx="55" cy="55" r="40"
                            fill="none"
                            stroke="#60a5fa"
                            strokeWidth="18"
                            strokeDasharray={`${(totalMensal / activeClients.length) * 251.2} 251.2`}
                            strokeDashoffset="62.8"
                            strokeLinecap="round"
                            transform="rotate(-90 55 55)"
                          />
                        )}
                        {totalContrato > 0 && (
                          <circle
                            cx="55" cy="55" r="40"
                            fill="none"
                            stroke="#124675"
                            strokeWidth="18"
                            strokeDasharray={`${(totalContrato / activeClients.length) * 251.2} 251.2`}
                            strokeDashoffset={`${62.8 - (totalMensal / activeClients.length) * 251.2}`}
                            strokeLinecap="round"
                            transform="rotate(-90 55 55)"
                          />
                        )}
                        <text x="55" y="52" textAnchor="middle" fontSize="16" fontWeight="800" fill="#0f172a">{activeClients.length}</text>
                        <text x="55" y="67" textAnchor="middle" fontSize="9" fontWeight="600" fill="#94a3b8">CLIENTES</text>
                      </svg>
                    </div>
                    <div className="space-y-3 flex-1">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full bg-blue-400" />
                          <span className="text-sm font-bold text-slate-600">Mensal</span>
                        </div>
                        <span className="font-black text-slate-900">{totalMensal}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full bg-[#124675]" />
                          <span className="text-sm font-bold text-slate-600">Contrato</span>
                        </div>
                        <span className="font-black text-slate-900">{totalContrato}</span>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
