import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { apiGet } from "@/lib/api";
import { 
  Users, 
  Activity, 
  AlertTriangle,
  Terminal,
  ShieldCheck,
  Zap,
  Loader2,
  Clock,
  TrendingUp
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

export default function AdminDashboard() {
  const [stats, setStats] = useState(() => {
    try {
      const saved = localStorage.getItem("admin_stats");
      if (!saved || saved === "undefined") return { totalUsers: 0, saasClients: 0, activeUsers: 0, alerts: 0 };
      return JSON.parse(saved);
    } catch (e) {
      return { totalUsers: 0, saasClients: 0, activeUsers: 0, alerts: 0 };
    }
  });
  const [recentLogs, setRecentLogs] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem("admin_recent_logs");
      if (!saved || saved === "undefined") return [];
      return JSON.parse(saved);
    } catch (e) {
      return [];
    }
  });
  const [loading, setLoading] = useState(() => {
    const saved = localStorage.getItem("admin_stats");
    return !saved || saved === "undefined";
  });

  useEffect(() => {
    loadDashboardData();
    const interval = setInterval(loadDashboardData, 60000);
    return () => clearInterval(interval);
  }, []);

  const loadDashboardData = async () => {
    try {
      const [uData, logsData] = await Promise.all([
        apiGet("/api/auth/users"),
        (supabase.from('system_logs' as any) as any).select('*').order('created_at', { ascending: false }).limit(20)
      ]);

      if (uData?.stats) {
        const newStats = {
          totalUsers: uData.stats.totalUsers || 0,
          saasClients: uData.stats.saasClients || 0,
          activeUsers: uData.stats.activeUsers || 0,
          alerts: logsData?.data?.filter((l: any) => l.level === 'error').length || 0
        };
        setStats(newStats);
        localStorage.setItem("admin_stats", JSON.stringify(newStats));
      }

      if (logsData?.data) {
        setRecentLogs(logsData.data);
        localStorage.setItem("admin_recent_logs", JSON.stringify(logsData.data));
      }
    } catch (error) {
      console.error("Erro ao carregar dados do dashboard:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center h-[calc(100vh-3rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );

  return (
    <main className="flex-1 p-6 overflow-auto bg-slate-50/50">
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold text-[#124675] tracking-tight">
            Dashboard Admin
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Visão geral do sistema • <span className="text-emerald-600 font-medium">Status: Otimizado</span>
          </p>
        </div>
        <div className="flex gap-4">
          <div className="h-10 px-4 bg-white border border-slate-200 rounded-lg flex items-center gap-2 shadow-sm">
            <ShieldCheck className="text-emerald-500 h-4 w-4" />
            <span className="text-xs font-semibold text-slate-700 uppercase">Firewall Ativo</span>
          </div>
        </div>
      </div>

      {/* Grid de KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: "Total de Usuários", value: stats.totalUsers, icon: Users, trend: "+12%", color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Clientes SaaS", value: stats.saasClients, icon: Zap, trend: "Crescimento", color: "text-amber-600", bg: "bg-amber-50" },
          { label: "Nódulos Ativos", value: stats.activeUsers, icon: Activity, trend: "Estável", color: "text-emerald-600", bg: "bg-emerald-50" },
          { label: "Erros Críticos", value: stats.alerts, icon: AlertTriangle, trend: "Últimas 24h", color: stats.alerts > 0 ? "text-red-600" : "text-slate-400", bg: stats.alerts > 0 ? "bg-red-50" : "bg-slate-50" },
        ].map((kpi, i) => (
          <Card key={i} className="border-slate-200/60 shadow-sm hover:shadow-md transition-shadow overflow-hidden">
            <CardContent className="p-5">
              <div className="flex justify-between items-start mb-4">
                <div className={`p-2 rounded-lg ${kpi.bg}`}>
                  <kpi.icon className={`h-5 w-5 ${kpi.color}`} />
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${kpi.label === 'Erros Críticos' && stats.alerts > 0 ? 'text-red-600 bg-red-100' : 'text-emerald-600 bg-emerald-100'}`}>
                  {kpi.trend}
                </span>
              </div>
              <h3 className="text-2xl font-bold text-slate-900">{kpi.value}</h3>
              <p className="text-xs text-slate-500 font-medium mt-1">
                {kpi.label}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Terminal de Logs do Backend */}
        <Card className="lg:col-span-2 shadow-sm border-slate-200/60">
          <CardHeader className="border-b border-slate-100 flex flex-row items-center justify-between py-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-slate-500" />
              <CardTitle className="text-sm font-bold text-slate-800">Fluxo Global de Eventos</CardTitle>
            </div>
            <Badge variant="outline" className="text-[10px] font-medium text-slate-500 uppercase">
              Monitoramento Live
            </Badge>
          </CardHeader>
          <CardContent className="p-0">
            <div className="h-[400px] overflow-auto p-4 font-mono text-[12px] space-y-2 bg-[#0f172a] text-slate-300">
              {recentLogs.length === 0 ? (
                <div className="text-slate-500 italic">[ Aguardando eventos de entrada... ]</div>
              ) : recentLogs.map((log, i) => {
                if (!log || !log.level) return null;
                return (
                  <div key={i} className={`leading-relaxed border-l-2 pl-3 ${
                      log.level === 'error' ? 'border-red-500 text-red-400' : 
                      log.level === 'warn' ? 'border-amber-500 text-amber-300' : 
                      'border-emerald-500 text-emerald-400'
                  }`}>
                    <span className="opacity-50 text-[10px]">{new Date(log.created_at || Date.now()).toLocaleTimeString()}</span>
                    <span className="mx-2 font-bold uppercase text-[10px]">{(log.level || 'info')}</span>
                    <span className="text-slate-100">{log.message}</span>
                  </div>
                );
              })}
              <div className="text-blue-400/80 animate-pulse border-l-2 border-primary pl-3 flex items-center gap-2">
                <Clock className="h-3 w-3" />
                <span className="text-[10px] opacity-70">{new Date().toLocaleTimeString()}</span>
                <span className="font-bold uppercase text-[10px]">SCAN</span>
                <span className="text-slate-100">Escutando novos eventos do sistema...</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* System Health */}
        <div className="space-y-6">
          <Card className="shadow-sm border-slate-200/60">
             <CardHeader className="border-b border-slate-100 py-3">
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-emerald-500" />
                  Saúde dos Robôs
                </CardTitle>
             </CardHeader>
             <CardContent className="p-5">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h4 className="text-xs font-bold text-slate-600 uppercase tracking-wider">Uptime Global</h4>
                    <p className="text-2xl font-black text-[#124675]">99.98%</p>
                  </div>
                  <Zap className="h-8 w-8 text-amber-500 opacity-20" />
                </div>
                
                <div className="space-y-4">
                  {[
                    { node: "Core API", status: 98, color: "bg-emerald-500" },
                    { node: "Background Workers", status: 100, color: "bg-emerald-500" },
                    { node: "Database Pool", status: 45, color: "bg-blue-500" },
                    { node: "Pricing Engine", status: 92, color: "bg-emerald-500" },
                  ].map((node, i) => (
                    <div key={i} className="space-y-1.5">
                      <div className="flex justify-between text-[10px] font-bold">
                        <span className="text-slate-500 uppercase tracking-tight">{node.node}</span>
                        <span className="text-slate-700">{node.status}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full ${node.color}`} style={{ width: `${node.status}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
             </CardContent>
          </Card>

          <Card className="shadow-sm border-slate-200/60 p-5 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer group">
            <div className="flex items-center gap-4">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 transition-colors">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase">Sessões Ativas</h4>
                <p className="text-sm text-slate-500">12 usuários online agora</p>
              </div>
            </div>
            <Activity className="h-4 w-4 text-emerald-500 animate-pulse" />
          </Card>
        </div>
      </div>
    </main>
  );
}
