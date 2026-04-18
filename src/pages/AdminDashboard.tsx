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
  UserCheck,
  Clock,
  TrendingUp,
  Package,
  CheckCircle2,
  LayoutDashboard

} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function AdminDashboard() {
  const [stats, setStats] = useState(() => {
    try {
      const saved = localStorage.getItem("admin_stats");
      if (!saved || saved === "undefined") return {
        totalUsers: 0,
        saasClients: 0,
        alunos: 0,
        clienteAluno: 0,
        gestaoClients: 0,
        staffUsers: 0,
        totalListings: 0,
        totalPriced: 0,
        alerts: 0
      };
      return JSON.parse(saved);
    } catch (e) {
      return {
        totalUsers: 0,
        saasClients: 0,
        alunos: 0,
        clienteAluno: 0,
        gestaoClients: 0,
        staffUsers: 0,
        totalListings: 0,
        totalPriced: 0,
        alerts: 0
      };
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
          alunos: uData.stats.alunos || 0,
          clienteAluno: uData.stats.clienteAluno || 0,
          gestaoClients: uData.stats.gestaoClients || 0,
          staffUsers: uData.stats.staffUsers || 0,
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
            Gestão Analítica • <span className="text-emerald-600 font-medium">Dados Reais</span>
          </p>
        </div>
        <div className="flex gap-4">
          <div className="h-10 px-4 bg-white border border-slate-200 rounded-lg flex items-center gap-2 shadow-sm">
            <ShieldCheck className="text-emerald-500 h-4 w-4" />
            <span className="text-xs font-semibold text-slate-700 uppercase">Segurança Ativa</span>
          </div>
        </div>
      </div>

      {/* Grid de KPIs - Distribuído em múltiplas linhas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 mb-8">
        {[
          { label: "Total Usuários", value: stats.totalUsers, icon: Users, trend: "Geral", color: "text-slate-600", bg: "bg-slate-50" },
          { label: "Clientes Saas", value: stats.saasClients, icon: Zap, trend: "SaaS", color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Alunos", value: stats.alunos, icon: UserCheck, trend: "White Label", color: "text-purple-600", bg: "bg-purple-50" },
          { label: "Clientes | Aluno", value: stats.clienteAluno, icon: ShieldCheck, trend: "White Label", color: "text-indigo-600", bg: "bg-indigo-50" },
          { label: "Clientes Gestão", value: stats.gestaoClients, icon: Package, trend: "Gestão", color: "text-emerald-600", bg: "bg-emerald-50" },
          { label: "Funcionários", value: stats.staffUsers, icon: Users, trend: "Equipe", color: "text-amber-600", bg: "bg-amber-50" },
          { label: "Anúncios Cadastrados", value: stats.totalListings, icon: LayoutDashboard, trend: "Inventário", color: "text-slate-600", bg: "bg-slate-50" },
          { label: "Anúncios Precificados", value: stats.totalPriced, icon: CheckCircle2, trend: "Operacional", color: "text-emerald-600", bg: "bg-emerald-50" },
          { label: "Erros Críticos", value: stats.alerts, icon: AlertTriangle, trend: "Logs", color: stats.alerts > 0 ? "text-red-600" : "text-slate-400", bg: stats.alerts > 0 ? "bg-red-50" : "bg-slate-50" },
        ].map((kpi, i) => (
          <Card key={i} className="border-slate-200/60 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-5">
              <div className="flex justify-between items-start mb-4">
                <div className={`p-2 rounded-lg ${kpi.bg}`}>
                  <kpi.icon className={`h-5 w-5 ${kpi.color}`} />
                </div>
                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${kpi.label === 'Erros Críticos' && stats.alerts > 0 ? 'text-red-600 bg-red-100' : 'text-slate-500 bg-slate-100'}`}>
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

      {/* Espaço para futuras expansões reais */}
      <div className="flex flex-col items-center justify-center p-20 border-2 border-dashed border-slate-200 rounded-3xl opacity-40">
      </div>
    </main>
  );
}
