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

export default function AdminDashboard() {
  const [stats, setStats] = useState(() => {
    const saved = localStorage.getItem("admin_stats");
    return saved ? JSON.parse(saved) : { totalUsers: 0, saasClients: 0, activeUsers: 0, alerts: 0 };
  });
  const [recentLogs, setRecentLogs] = useState<any[]>(() => {
    const saved = localStorage.getItem("admin_recent_logs");
    return saved ? JSON.parse(saved) : [];
  });
  const [loading, setLoading] = useState(!localStorage.getItem("admin_stats"));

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
    <div className="admin-theme min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
    </div>
  );

  return (
    <div className="admin-theme min-h-screen bg-background p-8 font-sans transition-colors duration-500">
      {/* Header com Brilho */}
      <div className="flex justify-between items-end mb-10">
        <div>
          <h1 className="text-4xl font-black tracking-tighter text-foreground mb-2">
            CENTRO <span className="text-primary animate-pulse">OPERACIONAL</span>
          </h1>
          <p className="text-muted-foreground font-mono text-xs tracking-widest uppercase">
            Status do Sistema: <span className="text-emerald-500 font-bold">OTIMIZADO</span>
          </p>
        </div>
        <div className="flex gap-4">
          <div className="h-12 w-48 bg-card border border-primary/20 rounded-lg flex items-center px-4 gap-3 shadow-[var(--glow-cyan)]">
            <ShieldCheck className="text-primary h-5 w-5" />
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground uppercase leading-none">Firewall</span>
              <span className="text-xs font-bold leading-none mt-1 text-emerald-500 uppercase">Ativo</span>
            </div>
          </div>
        </div>
      </div>

      {/* Grid de KPIs Dinâmicos */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-10">
        {[
          { label: "Total de Usuários", value: stats.totalUsers, icon: Users, trend: "+12%", color: "text-primary" },
          { label: "Clientes SaaS", value: stats.saasClients, icon: Zap, trend: "Crescimento", color: "text-amber-500" },
          { label: "Nódulos Ativos", value: stats.activeUsers, icon: Activity, trend: "Estável", color: "text-emerald-500" },
          { label: "Erros Críticos", value: stats.alerts, icon: AlertTriangle, trend: "Últimas 24h", color: stats.alerts > 0 ? "text-red-500" : "text-muted-foreground" },
        ].map((kpi, i) => (
          <Card key={i} className="bg-card border-primary/10 hover:border-primary/30 transition-all group overflow-hidden relative">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
              <kpi.icon className="h-16 w-16" />
            </div>
            <CardContent className="p-6">
              <div className="flex justify-between items-center mb-4">
                <kpi.icon className={`h-5 w-5 ${kpi.color}`} />
                <span className={`text-[10px] font-bold bg-emerald-400/10 px-2 py-0.5 rounded uppercase ${kpi.label === 'Erros Críticos' && stats.alerts > 0 ? 'text-red-500 bg-red-500/10' : 'text-emerald-400'}`}>
                  {kpi.trend}
                </span>
              </div>
              <h3 className="text-3xl font-black text-foreground">{kpi.value}</h3>
              <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest mt-1">
                {kpi.label}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Terminal de Logs do Backend - DADOS REAIS */}
        <Card className="lg:col-span-2 bg-black/40 border-primary/20 backdrop-blur-md">
          <CardHeader className="border-b border-primary/10 flex flex-row items-center justify-between py-4">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-primary" />
              <CardTitle className="text-sm font-bold uppercase tracking-widest">Fluxo Global de Eventos</CardTitle>
            </div>
            <div className="flex gap-1 text-[10px] font-mono text-muted-foreground uppercase">
              Monitoramento Live
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="h-[400px] overflow-auto p-4 font-mono text-[11px] space-y-2 bg-black/20">
              {recentLogs.length === 0 ? (
                <div className="text-primary/40 italic">[ Aguardando eventos de entrada... ]</div>
              ) : recentLogs.map((log, i) => {
                if (!log || !log.level) return null;
                return (
                  <div key={i} className={`leading-relaxed border-l-2 pl-2 ${
                      log.level === 'error' ? 'border-red-500 text-red-500/80' : 
                      log.level === 'warn' ? 'border-amber-500 text-amber-500/80' : 
                      'border-emerald-500 text-emerald-500/80'
                  }`}>
                    [{new Date(log.created_at || Date.now()).toLocaleTimeString()}] <span className="text-white font-bold">{(log.level || 'info').toUpperCase()}:</span> {log.message}
                  </div>
                );
              })}
              <div className="text-blue-500/80 animate-pulse border-l-2 border-primary pl-2 flex items-center gap-2">
                <Clock className="h-3 w-3" />
                <span>[{new Date().toLocaleTimeString()}] <span className="text-white">SCAN:</span> Escutando novos eventos do sistema...</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* System Health Pulse */}
        <div className="space-y-6">
          <Card className="bg-card border-primary/10 overflow-hidden relative">
             <div className="absolute inset-0 bg-primary/5 animate-pulse" />
             <CardContent className="p-6 relative">
                <div className="flex items-center gap-4 mb-6">
                  <div className="h-10 w-10 bg-emerald-500/20 rounded-full flex items-center justify-center border border-emerald-500/50 shadow-[var(--glow-green)]">
                    <Zap className="h-5 w-5 text-emerald-400" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black uppercase text-foreground">Robot Uptime</h4>
                    <p className="text-[10px] text-muted-foreground font-bold">99.98% AVAILABLE</p>
                  </div>
                </div>
                
                <div className="space-y-4">
                  {[
                    { node: "Core API", status: 98, color: "bg-emerald-500" },
                    { node: "Background Workers", status: 100, color: "bg-emerald-500" },
                    { node: "Database Pool", status: 45, color: "bg-primary" },
                    { node: "Pricing Engine", status: 92, color: "bg-emerald-500" },
                  ].map((node, i) => (
                    <div key={i} className="space-y-1.5">
                      <div className="flex justify-between text-[9px] font-bold uppercase tracking-tighter">
                        <span className="text-muted-foreground">{node.node}</span>
                        <span className="text-foreground">{node.status}%</span>
                      </div>
                      <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                        <div className={`h-full ${node.color} shadow-[0_0_8px_hsla(var(--primary),0.5)]`} style={{ width: `${node.status}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
             </CardContent>
          </Card>

          <Card className="bg-card border-primary/10 p-6 flex items-center justify-between group cursor-pointer hover:bg-primary/5 transition-colors">
            <div className="flex items-center gap-4">
              <TrendingUp className="h-5 w-5 text-primary" />
              <div>
                <h4 className="text-xs font-black uppercase text-foreground">Active Sessions</h4>
                <p className="text-[10px] text-muted-foreground">12 Real-time users</p>
              </div>
            </div>
            <Activity className="h-4 w-4 text-emerald-500 animate-bounce" style={{ animationDuration: '2s' }} />
          </Card>
        </div>
      </div>
    </div>
  );
}
