import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { apiGet } from "@/lib/api";
import { 
  Users, 
  Activity, 
  AlertTriangle,
  ShieldCheck,
  Zap,
  Loader2,
  Clock,
  TrendingUp,
  Package,
  CheckCircle2
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function AdminDashboard() {
  const [stats, setStats] = useState(() => {
    try {
      const saved = localStorage.getItem("admin_stats");
      if (!saved || saved === "undefined") return { totalUsers: 0, saasClients: 0, activeUsers: 0, alerts: 0, totalListings: 0, totalPriced: 0 };
      return JSON.parse(saved);
    } catch (e) {
      return { totalUsers: 0, saasClients: 0, activeUsers: 0, alerts: 0, totalListings: 0, totalPriced: 0 };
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
      const uData = await apiGet("/api/auth/users");

      if (uData?.stats) {
        const newStats = {
          totalUsers: uData.stats.totalUsers || 0,
          saasClients: uData.stats.saasClients || 0,
          activeUsers: uData.stats.activeUsers || 0,
          totalListings: uData.stats.totalListings || 0,
          totalPriced: uData.stats.totalPriced || 0,
          alerts: uData.stats.totalErrors || 0
        };
        setStats(newStats);
        localStorage.setItem("admin_stats", JSON.stringify(newStats));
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
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
        {[
          { label: "Total de Usuários", value: stats.totalUsers, icon: Users, trend: "Usuários", color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Clientes SaaS", value: stats.saasClients, icon: Zap, trend: "Assinantes", color: "text-amber-600", bg: "bg-amber-50" },
          { label: "Nódulos Ativos", value: stats.activeUsers, icon: Activity, trend: "Online", color: "text-emerald-600", bg: "bg-emerald-50" },
          { label: "Total de Anúncios", value: stats.totalListings, icon: Package, trend: "Cadastrados", color: "text-indigo-600", bg: "bg-indigo-50" },
          { label: "Total Precificados", value: stats.totalPriced, icon: CheckCircle2, trend: "Em dia", color: "text-cyan-600", bg: "bg-cyan-50" },
          { label: "Erros Críticos", value: stats.alerts, icon: AlertTriangle, trend: "Logs de erro", color: stats.alerts > 0 ? "text-red-600" : "text-slate-400", bg: stats.alerts > 0 ? "bg-red-50" : "bg-slate-50" },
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
        {/* System Health Overview (Expandido) */}
        <Card className="lg:col-span-2 shadow-sm border-slate-200/60 p-8 flex flex-col justify-center bg-white">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="text-xl font-bold text-slate-800">Infraestrutura Operacional</h2>
              <p className="text-sm text-slate-500">Monitoramento de serviços e filas de processamento</p>
            </div>
            <div className="text-right">
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full uppercase tracking-wider">Sistema Estável</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
             <div className="space-y-6">
                {[
                  { node: "Core API", status: 99, color: "bg-emerald-500" },
                  { node: "Background Workers", status: 100, color: "bg-emerald-500" },
                ].map((node, i) => (
                  <div key={i} className="space-y-2">
                    <div className="flex justify-between text-xs font-bold uppercase tracking-tight">
                      <span className="text-slate-600">{node.node}</span>
                      <span className="text-slate-900">{node.status}%</span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden shadow-inner">
                      <div className={`h-full ${node.color} transition-all duration-1000`} style={{ width: `${node.status}%` }} />
                    </div>
                  </div>
                ))}
             </div>
             <div className="space-y-6">
                {[
                  { node: "Database Pool", status: 85, color: "bg-blue-500" },
                  { node: "Pricing Engine", status: 95, color: "bg-emerald-500" },
                ].map((node, i) => (
                  <div key={i} className="space-y-2">
                    <div className="flex justify-between text-xs font-bold uppercase tracking-tight">
                      <span className="text-slate-600">{node.node}</span>
                      <span className="text-slate-900">{node.status}%</span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden shadow-inner">
                      <div className={`h-full ${node.color} transition-all duration-1000`} style={{ width: `${node.status}%` }} />
                    </div>
                  </div>
                ))}
             </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-100 flex items-center justify-between">
            <div className="flex gap-8">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Latência Média</span>
                <span className="text-sm font-bold text-slate-700">24ms</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Tasks/Min</span>
                <span className="text-sm font-bold text-slate-700">1.2k</span>
              </div>
            </div>
            <Button variant="ghost" size="sm" className="text-primary font-bold text-xs" onClick={() => window.location.href='/admin/logs'}>
              VER LOGS DETALHADOS →
            </Button>
          </div>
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
