import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Gauge,
  RefreshCw,
  Search,
  Server,
  Terminal,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SupabaseInfrastructurePanel } from "@/components/admin/SupabaseInfrastructurePanel";

const AREA_LABELS: Record<string, string> = {
  pricing: "Precificação",
  metrics: "Métricas",
  ads: "Mercado Ads",
  robot: "Robô",
  listings: "Anúncios",
  promotions: "Promoções",
  size_grid: "Guia de Tamanhos",
  logistics: "Logística",
  auth: "Auth / Tokens",
  clickup: "ClickUp",
  market_research: "Pesquisa de Mercado",
  billing: "Financeiro",
  webhooks: "Webhooks",
  ai: "IA",
  canva: "Canva",
  plans: "Planos",
  support: "Suporte",
  white_label: "White Label",
  licenses: "Licenças",
  announcements: "Comunicados",
  onboarding: "Onboarding",
  system: "Sistema",
};

const statusTone = (status?: number | null) => {
  if (!status) return "border-slate-200 bg-slate-50 text-slate-600";
  if (status >= 200 && status < 400) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === 429) return "border-amber-200 bg-amber-50 text-amber-700";
  if (status >= 500) return "border-red-200 bg-red-50 text-red-700";
  return "border-orange-200 bg-orange-50 text-orange-700";
};

export default function AdminLogs() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [areaFilter, setAreaFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const { apiGet } = await import("@/lib/api");
      const response = await apiGet('/api/logs?limit=1000&observability=true');
      setLogs(response.logs || []);
      setLastSync(new Date());
    } catch (error) {
      console.error("Erro ao carregar observabilidade:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const normalized = useMemo(() => logs.map((log) => ({
    ...log,
    ctx: log.context || {},
    status: Number(log.context?.status_code) || null,
    duration: Number(log.context?.duration_ms) || 0,
    area: log.context?.area || 'system',
    provider: log.context?.provider || 'system',
  })), [logs]);

  const areas = useMemo(() => Array.from(new Set(normalized.map((log) => log.area))).sort(), [normalized]);
  const providers = useMemo(() => Array.from(new Set(normalized.map((log) => log.provider))).sort(), [normalized]);

  const filteredLogs = useMemo(() => normalized.filter((log) => {
    const haystack = `${log.message} ${log.ctx?.endpoint || ''} ${log.ctx?.owner_id || ''} ${log.ctx?.request_id || ''}`.toLowerCase();
    const matchesSearch = haystack.includes(searchTerm.toLowerCase());
    const matchesArea = areaFilter === 'all' || log.area === areaFilter;
    const matchesProvider = providerFilter === 'all' || log.provider === providerFilter;
    const matchesStatus = statusFilter === 'all' ||
      (statusFilter === 'success' && log.status && log.status < 400) ||
      (statusFilter === '429' && log.status === 429) ||
      (statusFilter === '4xx' && log.status && log.status >= 400 && log.status < 500) ||
      (statusFilter === '5xx' && log.status && log.status >= 500);
    return matchesSearch && matchesArea && matchesProvider && matchesStatus;
  }), [normalized, searchTerm, areaFilter, providerFilter, statusFilter]);

  const stats = useMemo(() => {
    const requests = normalized.filter((log) => ['api_request', 'backend_request'].includes(log.ctx?.event_type));
    const successes = requests.filter((log) => log.status && log.status < 400).length;
    const errors = requests.filter((log) => log.status && log.status >= 400).length;
    const rate429 = requests.filter((log) => log.status === 429).length;
    const avgDuration = requests.length
      ? Math.round(requests.reduce((sum, log) => sum + (log.duration || 0), 0) / requests.length)
      : 0;
    return {
      total: requests.length,
      successRate: requests.length ? (successes / requests.length) * 100 : 100,
      errors,
      rate429,
      avgDuration,
    };
  }, [normalized]);

  const areaStats = useMemo(() => {
    const map = new Map<string, { total: number; errors: number; rate429: number; duration: number }>();
    normalized.forEach((log) => {
      const current = map.get(log.area) || { total: 0, errors: 0, rate429: 0, duration: 0 };
      current.total += 1;
      if (log.status && log.status >= 400) current.errors += 1;
      if (log.status === 429) current.rate429 += 1;
      current.duration += log.duration || 0;
      map.set(log.area, current);
    });
    return Array.from(map.entries())
      .map(([area, value]) => ({
        area,
        ...value,
        average: value.total ? Math.round(value.duration / value.total) : 0,
      }))
      .sort((a, b) => b.errors - a.errors || b.total - a.total);
  }, [normalized]);

  return (
    <main className="flex-1 p-6 overflow-auto bg-slate-50/60 min-h-screen">
      <div className="max-w-[1600px] mx-auto space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#124675] tracking-tight flex items-center gap-3">
              <Terminal className="h-6 w-6" />
              Central de Observabilidade
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Requisições, integrações, erros, latência e capacidade da infraestrutura.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {lastSync && (
              <span className="text-xs text-slate-400">
                Logs atualizados {lastSync.toLocaleTimeString('pt-BR')}
              </span>
            )}
            <Button variant="outline" onClick={loadLogs} disabled={loading} className="bg-white">
              <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              Atualizar logs
            </Button>
          </div>
        </div>

        <SupabaseInfrastructurePanel />

        <div className="pt-2">
          <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#124675]" /> Aplicação · Requests e integrações
          </div>
          <p className="text-xs text-slate-500 mt-1">Saúde das áreas do backend e das integrações externas.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          <MetricCard title="Requests" value={stats.total.toLocaleString('pt-BR')} icon={Activity} subtitle="últimos registros" />
          <MetricCard title="Taxa de sucesso" value={`${stats.successRate.toFixed(1)}%`} icon={CheckCircle2} subtitle="HTTP abaixo de 400" good={stats.successRate >= 98} />
          <MetricCard title="Erros" value={stats.errors.toLocaleString('pt-BR')} icon={XCircle} subtitle="HTTP 4xx + 5xx" danger={stats.errors > 0} />
          <MetricCard title="Rate limit" value={stats.rate429.toLocaleString('pt-BR')} icon={TriangleAlert} subtitle="respostas HTTP 429" danger={stats.rate429 > 0} />
          <MetricCard title="Latência média" value={`${stats.avgDuration} ms`} icon={Gauge} subtitle="entrada + integrações" />
        </div>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm text-slate-700 flex items-center gap-2">
              <Server className="h-4 w-4" /> Saúde por área
            </CardTitle>
          </CardHeader>
          <CardContent>
            {areaStats.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400">Ainda não há telemetria da homologação.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {areaStats.map((item) => {
                  const healthy = item.errors === 0;
                  return (
                    <button
                      key={item.area}
                      onClick={() => setAreaFilter(areaFilter === item.area ? 'all' : item.area)}
                      className={`text-left rounded-xl border p-4 transition-all ${areaFilter === item.area ? 'border-[#124675] ring-1 ring-[#124675]/20 bg-blue-50/40' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-slate-700">{AREA_LABELS[item.area] || item.area}</span>
                        <span className={`h-2.5 w-2.5 rounded-full ${healthy ? 'bg-emerald-500' : item.rate429 > 0 ? 'bg-amber-500' : 'bg-red-500'}`} />
                      </div>
                      <div className="mt-3 flex items-end justify-between gap-2">
                        <div>
                          <div className="text-xl font-black text-slate-800">{item.total}</div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-400">eventos</div>
                        </div>
                        <div className="text-right text-xs">
                          <div className={item.errors ? 'text-red-600 font-bold' : 'text-emerald-600 font-bold'}>{item.errors} erros</div>
                          <div className="text-slate-400 mt-1">{item.average} ms</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm overflow-hidden">
          <CardHeader className="border-b border-slate-100 bg-white pb-4">
            <div className="flex flex-col xl:flex-row xl:items-center gap-3 justify-between">
              <CardTitle className="text-sm text-slate-700">Fluxo de requests</CardTitle>
              <div className="flex flex-wrap gap-2">
                <FilterSelect value={areaFilter} onChange={setAreaFilter} options={[['all', 'Todas as áreas'], ...areas.map((area) => [area, AREA_LABELS[area] || area])]} />
                <FilterSelect value={providerFilter} onChange={setProviderFilter} options={[['all', 'Todos providers'], ...providers.map((provider) => [provider, provider])]} />
                <FilterSelect value={statusFilter} onChange={setStatusFilter} options={[
                  ['all', 'Todos status'],
                  ['success', 'Sucesso'],
                  ['429', '429'],
                  ['4xx', '4xx'],
                  ['5xx', '5xx'],
                ]} />
              </div>
            </div>
            <div className="relative mt-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar endpoint, MLB, owner_id, request_id ou mensagem..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 bg-slate-50/60"
              />
            </div>
          </CardHeader>
          <CardContent className="p-0 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-sm">
                <thead className="bg-slate-50 border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3 text-left w-8"></th>
                    <th className="px-4 py-3 text-left">Horário</th>
                    <th className="px-4 py-3 text-left">Área</th>
                    <th className="px-4 py-3 text-left">Provider</th>
                    <th className="px-4 py-3 text-left">Request</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-right">Tempo</th>
                    <th className="px-4 py-3 text-left">Request ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && filteredLogs.length === 0 ? (
                    <tr><td colSpan={8} className="py-20 text-center text-slate-400">Carregando telemetria...</td></tr>
                  ) : filteredLogs.length === 0 ? (
                    <tr><td colSpan={8} className="py-20 text-center text-slate-400">Nenhum evento encontrado com estes filtros.</td></tr>
                  ) : filteredLogs.map((log) => {
                    const rowId = String(log.id || `${log.created_at}-${log.message}`);
                    const isOpen = expanded === rowId;
                    return (
                      <>
                        <tr key={rowId} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-3">
                            <button onClick={() => setExpanded(isOpen ? null : rowId)} className="text-slate-400 hover:text-slate-700">
                              {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{new Date(log.created_at).toLocaleString('pt-BR')}</td>
                          <td className="px-4 py-3"><Badge variant="outline" className="bg-white text-[10px]">{AREA_LABELS[log.area] || log.area}</Badge></td>
                          <td className="px-4 py-3 text-xs font-semibold text-slate-600 capitalize">{log.provider}</td>
                          <td className="px-4 py-3 max-w-[480px]">
                            <div className="flex items-center gap-2">
                              <span className="font-black text-[10px] text-slate-500">{log.ctx?.method || '-'}</span>
                              <span className="font-mono text-xs text-slate-700 truncate" title={log.ctx?.endpoint || log.message}>{log.ctx?.endpoint || log.message}</span>
                            </div>
                            {log.ctx?.owner_id && <div className="text-[10px] text-slate-400 mt-1">owner: {log.ctx.owner_id}</div>}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className={`font-mono text-[10px] ${statusTone(log.status)}`}>{log.status || log.level}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs text-slate-600">{log.duration ? `${log.duration} ms` : '-'}</td>
                          <td className="px-4 py-3 font-mono text-[10px] text-slate-400 max-w-[150px] truncate" title={log.ctx?.request_id || ''}>{log.ctx?.request_id || '-'}</td>
                        </tr>
                        {isOpen && (
                          <tr key={`${rowId}-detail`} className="bg-slate-950">
                            <td colSpan={8} className="p-0">
                              <div className="grid grid-cols-1 xl:grid-cols-2 gap-0">
                                <div className="p-5 border-b xl:border-b-0 xl:border-r border-white/10">
                                  <div className="text-[10px] uppercase tracking-widest font-bold text-slate-500 mb-3">Evento</div>
                                  <div className="font-mono text-xs text-slate-200 break-all">{log.message}</div>
                                  {log.ctx?.url && <div className="font-mono text-[11px] text-slate-400 break-all mt-3">{log.ctx.url}</div>}
                                </div>
                                <div className="p-5">
                                  <div className="text-[10px] uppercase tracking-widest font-bold text-slate-500 mb-3">Contexto sanitizado</div>
                                  <pre className="font-mono text-[11px] leading-5 text-emerald-300 whitespace-pre-wrap break-all max-h-80 overflow-auto">{JSON.stringify(log.ctx, null, 2)}</pre>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
          <span>Homologação V1: a telemetria estruturada está usando <strong>system_logs</strong>. Tokens, cookies, senhas e secrets são sanitizados antes da persistência.</span>
        </div>
      </div>
    </main>
  );
}

function MetricCard({ title, value, subtitle, icon: Icon, danger, good }: any) {
  return (
    <Card className="border-slate-200 shadow-sm bg-white">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-500">{title}</div>
            <div className={`text-2xl font-black mt-2 ${danger ? 'text-red-600' : good ? 'text-emerald-600' : 'text-slate-800'}`}>{value}</div>
            <div className="text-[10px] text-slate-400 mt-1">{subtitle}</div>
          </div>
          <div className={`rounded-xl p-2.5 ${danger ? 'bg-red-50 text-red-600' : good ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'}`}>
            <Icon className="h-4 w-4" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function FilterSelect({ value, onChange, options }: { value: string; onChange: (value: string) => void; options: string[][] }) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 outline-none focus:ring-2 focus:ring-[#124675]/20"
    >
      {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  );
}
