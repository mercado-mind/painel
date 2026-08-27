import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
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
  const [activeView, setActiveView] = useState<"supabase" | "requests">("supabase");
  const [supabaseHealth, setSupabaseHealth] = useState<any | null>(null);
  const [exporting, setExporting] = useState(false);
  const [periodFilter, setPeriodFilter] = useState<"7" | "15" | "30" | "custom">("7");
  const [customStart, setCustomStart] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 7);
    return date.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const selectedRange = useMemo(() => {
    const until = new Date();
    let since: Date;

    if (periodFilter === "custom") {
      since = new Date(`${customStart}T00:00:00`);
      const customUntil = new Date(`${customEnd}T23:59:59.999`);
      return {
        since: Number.isNaN(since.getTime()) ? new Date(0) : since,
        until: Number.isNaN(customUntil.getTime()) ? until : customUntil,
        label: "Período personalizado",
      };
    }

    const days = Number(periodFilter);
    since = new Date(until.getTime() - days * 24 * 60 * 60 * 1000);
    return { since, until, label: `Últimos ${days} dias` };
  }, [periodFilter, customStart, customEnd]);

  const loadLogs = useCallback(async () => {
    if (selectedRange.since > selectedRange.until) {
      setLogs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { apiGet } = await import("@/lib/api");
      const response = await apiGet(
        `/api/logs?limit=10000&observability=true&since=${encodeURIComponent(selectedRange.since.toISOString())}&until=${encodeURIComponent(selectedRange.until.toISOString())}`
      );
      setLogs(response.logs || []);
      setLastSync(new Date());
    } catch (error) {
      console.error("Erro ao carregar observabilidade:", error);
    } finally {
      setLoading(false);
    }
  }, [selectedRange]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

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

  const exportFilteredData = async () => {
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const { apiGet } = await import("@/lib/api");
      const generatedAt = new Date();
      const cutoff = selectedRange.since;
      const periodEnd = selectedRange.until;
      const weeklyResponse = await apiGet(
        `/api/logs?limit=10000&observability=true&since=${encodeURIComponent(cutoff.toISOString())}&until=${encodeURIComponent(periodEnd.toISOString())}`
      );
      const weeklyLogs = (weeklyResponse.logs || []).map((log: any) => ({
        ...log,
        ctx: log.context || {},
        status: Number(log.context?.status_code) || null,
        duration: Number(log.context?.duration_ms) || 0,
        area: log.context?.area || "system",
        provider: log.context?.provider || "system",
      }));

      const weeklyRequests = weeklyLogs.filter((log: any) =>
        ["api_request", "backend_request"].includes(log.ctx?.event_type)
      );
      const successfulRequests = weeklyRequests.filter((log: any) => log.status && log.status < 400);
      const failedRequests = weeklyRequests.filter((log: any) => log.status && log.status >= 400);
      const averageDuration = weeklyRequests.length
        ? Math.round(weeklyRequests.reduce((sum: number, log: any) => sum + (log.duration || 0), 0) / weeklyRequests.length)
        : 0;

      const summaryRows = [
        { Indicador: "Período inicial", Valor: cutoff.toLocaleString("pt-BR") },
        { Indicador: "Período final", Valor: periodEnd.toLocaleString("pt-BR") },
        { Indicador: "Requests", Valor: weeklyRequests.length },
        { Indicador: "Requests com sucesso", Valor: successfulRequests.length },
        { Indicador: "Erros HTTP", Valor: failedRequests.length },
        { Indicador: "Respostas HTTP 429", Valor: weeklyRequests.filter((log: any) => log.status === 429).length },
        {
          Indicador: "Taxa de sucesso",
          Valor: weeklyRequests.length ? `${((successfulRequests.length / weeklyRequests.length) * 100).toFixed(2)}%` : "100%",
        },
        { Indicador: "Latência média (ms)", Valor: averageDuration },
      ];

      const supabaseRows = (supabaseHealth?.environments || []).map((environment: any) => ({
        Ambiente: environment.environment,
        Projeto: environment.project,
        Organização: environment.organization,
        Plano: environment.plan,
        Status: environment.status,
        "Uso do banco (%)": Number(environment.database_usage_pct || 0),
        "Tamanho do banco": environment.snapshot?.db_size || "",
        "Conexões totais": Number(environment.snapshot?.total_connections || 0),
        "Conexões ativas": Number(environment.snapshot?.active_connections || 0),
        "Uso de conexões (%)": Number(environment.connection_usage_pct || 0),
        "Cache hit (%)": Number(environment.snapshot?.cache_hit_pct || 0),
        "Queries acima de 5s": Number(environment.snapshot?.long_running_queries || 0),
        Rollbacks: Number(environment.snapshot?.xact_rollback || 0),
        "Logs na última hora": Number(environment.snapshot?.system_logs?.rows_last_hour || 0),
        "Logs nas últimas 24h": Number(environment.snapshot?.system_logs?.rows_last_24h || 0),
        "Total de logs": Number(environment.snapshot?.system_logs?.total_rows || 0),
        "Capturado em": environment.snapshot?.captured_at
          ? new Date(environment.snapshot.captured_at).toLocaleString("pt-BR")
          : supabaseHealth?.generated_at
            ? new Date(supabaseHealth.generated_at).toLocaleString("pt-BR")
            : "",
      }));

      const requestRows = weeklyLogs.map((log: any) => ({
        Data: new Date(log.created_at).toLocaleString("pt-BR"),
        Área: AREA_LABELS[log.area] || log.area,
        Provider: log.provider,
        Método: log.ctx?.method || "",
        Endpoint: log.ctx?.endpoint || "",
        Status: log.status || log.level,
        "Duração (ms)": log.duration || 0,
        "Request ID": log.ctx?.request_id || "",
        "Owner ID": log.ctx?.owner_id || "",
        Evento: log.ctx?.event_type || "",
        Mensagem: log.message || "",
      }));

      const areaMap = new Map<string, { total: number; errors: number; rate429: number; duration: number }>();
      weeklyLogs.forEach((log: any) => {
        const current = areaMap.get(log.area) || { total: 0, errors: 0, rate429: 0, duration: 0 };
        current.total += 1;
        if (log.status && log.status >= 400) current.errors += 1;
        if (log.status === 429) current.rate429 += 1;
        current.duration += log.duration || 0;
        areaMap.set(log.area, current);
      });
      const areaRows = Array.from(areaMap.entries()).map(([area, value]) => ({
        Área: AREA_LABELS[area] || area,
        Eventos: value.total,
        Erros: value.errors,
        "HTTP 429": value.rate429,
        "Latência média (ms)": value.total ? Math.round(value.duration / value.total) : 0,
      }));

      const workbook = XLSX.utils.book_new();
      const sheets = [
        ["Resumo do período", summaryRows],
        ["Supabase", supabaseRows.length ? supabaseRows : [{ Informação: "Dados do Supabase indisponíveis no momento da exportação" }]],
        ["Requests e integrações", requestRows.length ? requestRows : [{ Informação: "Nenhum evento registrado no período selecionado" }]],
        ["Saúde por área", areaRows.length ? areaRows : [{ Informação: "Nenhuma área registrada no período selecionado" }]],
      ] as const;

      sheets.forEach(([name, rows]) => {
        const worksheet = XLSX.utils.json_to_sheet(rows as any[]);
        const columns = rows.length ? Object.keys(rows[0]) : [];
        worksheet["!cols"] = columns.map((column) => ({
          wch: Math.min(60, Math.max(column.length + 2, ...rows.map((row: any) => String(row[column] ?? "").length + 2))),
        }));
        XLSX.utils.book_append_sheet(workbook, worksheet, name);
      });

      const dateLabel = generatedAt.toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `observabilidade-${periodFilter}-${dateLabel}.xlsx`);
    } catch (error) {
      console.error("Erro ao exportar observabilidade:", error);
    } finally {
      setExporting(false);
    }
  };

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
            <Button variant="outline" onClick={exportFilteredData} disabled={exporting} className="bg-white">
              <Download className={`h-4 w-4 mr-2 ${exporting ? "animate-pulse" : ""}`} />
              {exporting ? "Gerando planilha..." : "Exportar período"}
            </Button>
            <Button variant="outline" onClick={loadLogs} disabled={loading} className="bg-white">
              <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              Atualizar logs
            </Button>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <Button
            variant={activeView === "supabase" ? "default" : "ghost"}
            onClick={() => setActiveView("supabase")}
            className={activeView === "supabase" ? "bg-[#124675] hover:bg-[#0d3458]" : "text-slate-600"}
          >
            <Server className="h-4 w-4 mr-2" />
            Supabase
          </Button>
          <Button
            variant={activeView === "requests" ? "default" : "ghost"}
            onClick={() => setActiveView("requests")}
            className={activeView === "requests" ? "bg-[#124675] hover:bg-[#0d3458]" : "text-slate-600"}
          >
            <Activity className="h-4 w-4 mr-2" />
            Requests e integrações
          </Button>
        </div>

        {activeView === "supabase" && (
          <SupabaseInfrastructurePanel onDataChange={setSupabaseHealth} />
        )}

        {activeView === "requests" && (
          <>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-4">
            <div className="flex flex-col lg:flex-row lg:items-end gap-3">
              <div className="flex-1">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Período da observabilidade</div>
                <div className="flex flex-wrap gap-2">
                  {[
                    ["7", "7 dias"],
                    ["15", "15 dias"],
                    ["30", "1 mês"],
                    ["custom", "Personalizado"],
                  ].map(([value, label]) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={periodFilter === value ? "default" : "outline"}
                      onClick={() => setPeriodFilter(value as "7" | "15" | "30" | "custom")}
                      className={periodFilter === value ? "bg-[#124675] hover:bg-[#0d3458]" : "bg-white"}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
              {periodFilter === "custom" && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="text-xs font-semibold text-slate-500">
                    De
                    <Input
                      type="date"
                      value={customStart}
                      max={customEnd}
                      onChange={(event) => setCustomStart(event.target.value)}
                      className="mt-1 bg-white"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-500">
                    Até
                    <Input
                      type="date"
                      value={customEnd}
                      min={customStart}
                      onChange={(event) => setCustomEnd(event.target.value)}
                      className="mt-1 bg-white"
                    />
                  </label>
                </div>
              )}
              <div className="text-xs text-slate-500 lg:text-right">
                <div className="font-bold text-slate-700">{selectedRange.label}</div>
                <div>{selectedRange.since.toLocaleDateString("pt-BR")} até {selectedRange.until.toLocaleDateString("pt-BR")}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="pt-2">
          <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#124675]" /> Aplicação · Requests e integrações
          </div>
          <p className="text-xs text-slate-500 mt-1">Saúde das áreas do backend e das integrações externas.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          <MetricCard title="Requests" value={stats.total.toLocaleString('pt-BR')} icon={Activity} subtitle={selectedRange.label.toLowerCase()} />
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
          </>
        )}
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
