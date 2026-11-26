import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BaseHealthCards, BaseHealthLoader } from "@/components/BaseHealth";
import { ClientMetricsDashboard } from "@/pages/OperationalControl";
import { Card, CardContent } from "@/components/ui/card";
import { apiGet } from "@/lib/api";
import {
  Users,
    ShieldCheck,
  Zap,
  Loader2,
  UserCheck,
    Package,
  CheckCircle2,
  LayoutDashboard

} from "lucide-react";

const brl = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
const currentMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()).slice(0, 7);

function Section({ title, link, linkLabel, children }: { title: string; link?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-primary">{title}</h2>
        {link && <Link to={link} className="text-sm font-semibold text-[#124675] hover:underline">{linkLabel || "Ver completo"}</Link>}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className={`mt-1 whitespace-nowrap text-[1.5rem] font-bold leading-tight text-slate-900 ${tone || ""}`}>{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      </CardContent>
    </Card>
  );
}

type FinanceCentral = { kpis: { mrr: number; ticket: number; activeMensal: number; totalCost: number; profit: number; margin: number | null; receivedThisMonth?: number; openCostsThisMonth?: number } };
function FinanceSummary() {
  const month = currentMonth();
  const q = useQuery<FinanceCentral>({ queryKey: ["dashboard-finance", month], queryFn: () => apiGet(`/api/finance/central?month=${month}`) as Promise<FinanceCentral>, staleTime: 5 * 60_000 });
  if (q.isLoading) return <div className="flex min-h-[90px] items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;
  if (q.isError || !q.data) return <p className="text-sm text-amber-700">Não foi possível carregar o financeiro.</p>;
  const k = q.data.kpis;
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
      <Kpi label="Faturamento do mês" value={brl(k.receivedThisMonth ?? 0)} hint={`Recebido · MRR contratado ${brl(k.mrr)}`} />
      <Kpi label="Custo do mês" value={brl(k.totalCost)} hint={`Pago · em aberto ${brl(k.openCostsThisMonth ?? 0)}`} />
      <Kpi label="Lucro líquido" value={brl(k.profit)} tone={k.profit < 0 ? "text-red-600" : "text-emerald-700"} hint="Recebido − impostos − custos pagos" />
      <Kpi label="Margem" value={k.margin === null ? "—" : `${String(k.margin).replace(".", ",")}%`} hint="Lucro ÷ faturamento" />
      <Kpi label="Ticket médio" value={brl(k.ticket)} hint={`${k.activeMensal} contratos mensais`} />
    </div>
  );
}

type ContractsScreen = { active: Array<{ id: number; storeName: string; endDate: string; daysRemaining: number; renewalOutcome: string | null }> };
function ExpiringContracts() {
  const q = useQuery<ContractsScreen>({ queryKey: ["dashboard-expiring"], queryFn: () => apiGet("/api/contracts/screen") as Promise<ContractsScreen>, staleTime: 5 * 60_000 });
  if (q.isLoading) return <div className="flex min-h-[90px] items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;
  if (q.isError || !q.data) return <p className="text-sm text-amber-700">Não foi possível carregar os contratos.</p>;
  const list = q.data.active.filter((c) => c.daysRemaining <= 30).sort((a, b) => a.daysRemaining - b.daysRemaining);
  if (!list.length) return <Card className="border-slate-200"><CardContent className="p-4 text-sm text-slate-500">Nenhum contrato vence nos próximos 30 dias.</CardContent></Card>;
  const fmt = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="border-b text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2.5">Cliente</th><th className="px-4 py-2.5">Vence</th><th className="px-4 py-2.5">Situação</th></tr></thead>
          <tbody>
            {list.map((c) => {
              const late = c.daysRemaining < 0;
              const label = c.renewalOutcome === "em_negociacao" ? "Em negociação" : c.renewalOutcome === "nao_renovado" ? "Não renova" : late ? "Vencido sem renovação" : "Sem negociação";
              const tone = c.renewalOutcome === "em_negociacao" ? "bg-blue-50 text-[#124675]" : c.renewalOutcome === "nao_renovado" || late ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600";
              return (
                <tr key={c.id} className="border-b last:border-0">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{c.storeName}</td>
                  <td className="px-4 py-2.5 text-slate-600">{fmt(c.endDate)} · {late ? `há ${-c.daysRemaining} dias` : c.daysRemaining === 0 ? "hoje" : `em ${c.daysRemaining} dias`}</td>
                  <td className="px-4 py-2.5"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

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
        totalPriced: 0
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
        totalPriced: 0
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
          totalPriced: uData.stats.totalPriced || 0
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
            Dashboard
          </h1>
        </div>
        <div className="flex gap-4">
          <div className="h-10 px-4 bg-white border border-slate-200 rounded-lg flex items-center gap-2 shadow-sm">
            <ShieldCheck className="text-emerald-500 h-4 w-4" />
            <span className="text-xs font-semibold text-slate-700 uppercase">Segurança Ativa</span>
          </div>
        </div>
      </div>

      <div className="space-y-8">
      <Section title="Saúde da base" link="/gestao-operacional/saude-base">
        <BaseHealthLoader>{(data) => <BaseHealthCards data={data} />}</BaseHealthLoader>
      </Section>

      <Section title="Financeiro do mês" link="/financeiro/central">
        <FinanceSummary />
      </Section>

      <Section title="Contratos que vencem nos próximos 30 dias" link="/juridico/renovacoes" linkLabel="Ver renovações">
        <ExpiringContracts />
      </Section>

      <Section title="Métricas dos clientes">
        <ClientMetricsDashboard />
      </Section>

      <Section title="Plataforma">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {[
          { label: "Total Usuários", value: stats.totalUsers, icon: Users, trend: "Geral", color: "text-slate-600", bg: "bg-slate-50" },
          { label: "Clientes Saas", value: stats.saasClients, icon: Zap, trend: "SaaS", color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Alunos", value: stats.alunos, icon: UserCheck, trend: "White Label", color: "text-purple-600", bg: "bg-purple-50" },
          { label: "Clientes | Aluno", value: stats.clienteAluno, icon: ShieldCheck, trend: "White Label", color: "text-indigo-600", bg: "bg-indigo-50" },
          { label: "Clientes Gestão", value: stats.gestaoClients, icon: Package, trend: "Gestão", color: "text-emerald-600", bg: "bg-emerald-50" },
          { label: "Funcionários", value: stats.staffUsers, icon: Users, trend: "Equipe", color: "text-amber-600", bg: "bg-amber-50" },
          { label: "Anúncios Cadastrados", value: stats.totalListings, icon: LayoutDashboard, trend: "Inventário", color: "text-slate-600", bg: "bg-slate-50" },
          { label: "Anúncios Precificados", value: stats.totalPriced, icon: CheckCircle2, trend: "Operacional", color: "text-emerald-600", bg: "bg-emerald-50" },
        ].map((kpi, i) => (
          <Card key={i} className="border-slate-200/60 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-5">
              <div className="flex justify-between items-start mb-4">
                <div className={`p-2 rounded-lg ${kpi.bg}`}>
                  <kpi.icon className={`h-5 w-5 ${kpi.color}`} />
                </div>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase text-slate-500 bg-slate-100">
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

      </Section>
      </div>
    </main>
  );
}
