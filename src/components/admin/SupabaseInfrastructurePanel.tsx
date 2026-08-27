import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Gauge,
  HardDrive,
  RefreshCw,
  Table2,
  XCircle,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface TopTable {
  schema: string;
  table_name: string;
  total_bytes: number;
  total_size: string;
}

interface EnvironmentHealth {
  key: "production" | "development" | string;
  environment: string;
  project: string;
  organization: string;
  projectRef: string;
  plan: string;
  status: "healthy" | "warning" | "critical" | "unavailable";
  error?: string;
  database_limit_bytes?: number;
  database_usage_pct?: number;
  connection_usage_pct?: number;
  snapshot?: {
    db_size_bytes: number;
    db_size: string;
    max_connections: number;
    total_connections: number;
    active_connections: number;
    idle_connections: number;
    long_running_queries: number;
    cache_hit_pct: number;
    xact_commit: number;
    xact_rollback: number;
    top_tables: TopTable[];
    system_logs?: {
      total_rows: number;
      rows_last_hour: number;
      rows_last_24h: number;
      total_bytes: number;
      total_size: string;
    } | null;
    captured_at?: string;
  };
}

interface HealthResponse {
  generated_at: string;
  summary: {
    total: number;
    healthy: number;
    warning: number;
    critical: number;
    unavailable: number;
  };
  environments: EnvironmentHealth[];
}

const statusMeta = {
  healthy: {
    label: "Saudável",
    dot: "bg-emerald-500",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
  warning: {
    label: "Atenção",
    dot: "bg-amber-500",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
    icon: AlertTriangle,
  },
  critical: {
    label: "Crítico",
    dot: "bg-red-500",
    badge: "border-red-200 bg-red-50 text-red-700",
    icon: XCircle,
  },
  unavailable: {
    label: "Indisponível",
    dot: "bg-slate-400",
    badge: "border-slate-200 bg-slate-50 text-slate-600",
    icon: XCircle,
  },
};

const formatNumber = (value?: number) => (Number(value || 0)).toLocaleString("pt-BR");

const formatBytes = (bytes?: number) => {
  const value = Number(bytes || 0);
  if (value <= 0) return "0 MB";
  const mb = value / 1024 / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
};

const progressTone = (pct: number) => {
  if (pct >= 95) return "bg-red-500";
  if (pct >= 70) return "bg-amber-500";
  return "bg-emerald-500";
};

export function SupabaseInfrastructurePanel({ onDataChange }: { onDataChange?: (data: HealthResponse | null) => void }) {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiGet("/api/logs/infrastructure/supabase", { noCache: true } as any);
      setData(response as HealthResponse);
    } catch (err: any) {
      console.error("Erro ao carregar saúde do Supabase:", err?.message || err);
      setError(err?.message || "Não foi possível consultar a infraestrutura Supabase");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    onDataChange?.(data);
  }, [data, onDataChange]);

  const environments = useMemo(() => {
    const list = data?.environments || [];
    return [...list].sort((a, b) => {
      if (a.key === "production") return -1;
      if (b.key === "production") return 1;
      return 0;
    });
  }, [data]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Database className="h-4 w-4 text-[#124675]" />
            Infraestrutura · Supabase
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Capacidade e saúde dos bancos do painel em produção e desenvolvimento.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data?.generated_at && (
            <span className="text-[10px] text-slate-400">
              leitura {new Date(data.generated_at).toLocaleTimeString("pt-BR")}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={loadHealth} disabled={loading} className="bg-white">
            <RefreshCw className={`h-3.5 w-3.5 mr-2 ${loading ? "animate-spin" : ""}`} />
            Atualizar bancos
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex items-start gap-2">
          <XCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <InfraSummary label="Monitorados" value={data?.summary?.total ?? 2} tone="neutral" />
        <InfraSummary label="Saudáveis" value={data?.summary?.healthy ?? 0} tone="good" />
        <InfraSummary label="Atenção" value={data?.summary?.warning ?? 0} tone="warning" />
        <InfraSummary label="Críticos" value={data?.summary?.critical ?? 0} tone="danger" />
        <InfraSummary label="Indisponíveis" value={data?.summary?.unavailable ?? 0} tone="neutral" />
      </div>

      {loading && environments.length === 0 ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[0, 1].map((item) => (
            <Card key={item} className="border-slate-200 shadow-sm animate-pulse">
              <CardContent className="h-80 bg-white rounded-xl" />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {environments.map((environment) => (
            <DatabaseHealthCard key={environment.key} environment={environment} />
          ))}
        </div>
      )}
    </section>
  );
}

function DatabaseHealthCard({ environment }: { environment: EnvironmentHealth }) {
  const status = statusMeta[environment.status] || statusMeta.unavailable;
  const StatusIcon = status.icon;
  const snapshot = environment.snapshot;

  if (!snapshot) {
    return (
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Badge variant="outline" className="text-[10px] mb-2">{environment.environment}</Badge>
              <CardTitle className="text-lg text-slate-800">{environment.project}</CardTitle>
              <div className="text-xs text-slate-400 mt-1">{environment.organization}</div>
            </div>
            <Badge variant="outline" className={`text-[10px] ${status.badge}`}>
              <StatusIcon className="h-3 w-3 mr-1" /> {status.label}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            {environment.error || "Banco indisponível para leitura no momento."}
          </div>
        </CardContent>
      </Card>
    );
  }

  const dbPct = Number(environment.database_usage_pct || 0);
  const connPct = Number(environment.connection_usage_pct || 0);
  const topTables = snapshot.top_tables || [];

  return (
    <Card className="border-slate-200 shadow-sm bg-white overflow-hidden">
      <CardHeader className="pb-4 border-b border-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline" className="text-[10px] bg-white">{environment.environment}</Badge>
              <Badge variant="outline" className="text-[10px] bg-slate-50">Plano {environment.plan}</Badge>
            </div>
            <CardTitle className="text-lg text-slate-800 flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${status.dot}`} />
              {environment.project}
            </CardTitle>
            <div className="text-xs text-slate-400 mt-1">Organização: {environment.organization}</div>
          </div>
          <Badge variant="outline" className={`text-[10px] self-start ${status.badge}`}>
            <StatusIcon className="h-3 w-3 mr-1" /> {status.label}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CapacityBar
            icon={HardDrive}
            label="Banco de dados"
            value={`${snapshot.db_size || formatBytes(snapshot.db_size_bytes)} / ${formatBytes(environment.database_limit_bytes)}`}
            pct={dbPct}
          />
          <CapacityBar
            icon={Activity}
            label="Conexões"
            value={`${formatNumber(snapshot.total_connections)} / ${formatNumber(snapshot.max_connections)}`}
            pct={connPct}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MiniMetric label="Ativas" value={formatNumber(snapshot.active_connections)} />
          <MiniMetric label="Cache hit" value={`${Number(snapshot.cache_hit_pct || 0).toFixed(2)}%`} />
          <MiniMetric label="Queries > 5s" value={formatNumber(snapshot.long_running_queries)} danger={snapshot.long_running_queries > 0} />
          <MiniMetric label="Rollbacks" value={formatNumber(snapshot.xact_rollback)} />
        </div>

        {snapshot.system_logs && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 mb-3">
              <Gauge className="h-3.5 w-3.5" /> Crescimento da observabilidade
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <MiniMetric label="system_logs" value={formatNumber(snapshot.system_logs.total_rows)} />
              <MiniMetric label="Última hora" value={`+${formatNumber(snapshot.system_logs.rows_last_hour)}`} />
              <MiniMetric label="Últimas 24h" value={`+${formatNumber(snapshot.system_logs.rows_last_24h)}`} />
              <MiniMetric label="Tamanho" value={snapshot.system_logs.total_size || formatBytes(snapshot.system_logs.total_bytes)} />
            </div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <Table2 className="h-3.5 w-3.5" /> Maiores tabelas
            </div>
            <span className="text-[10px] text-slate-400">por espaço total</span>
          </div>
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            {topTables.length === 0 ? (
              <div className="p-4 text-xs text-slate-400">Nenhuma tabela disponível.</div>
            ) : topTables.slice(0, 6).map((table, index) => (
              <div
                key={`${table.schema}.${table.table_name}`}
                className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs ${index > 0 ? "border-t border-slate-100" : ""}`}
              >
                <div className="min-w-0">
                  <span className="text-slate-400">{table.schema}.</span>
                  <span className="font-semibold text-slate-700">{table.table_name}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">{table.total_size}</span>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function CapacityBar({ icon: Icon, label, value, pct }: any) {
  const safePct = Math.max(0, Math.min(100, Number(pct || 0)));
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <Icon className="h-3.5 w-3.5 text-slate-400" /> {label}
        </div>
        <span className="font-mono text-[11px] font-bold text-slate-700">{safePct.toFixed(1)}%</span>
      </div>
      <div className="text-sm font-black text-slate-800 mb-2">{value}</div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${progressTone(safePct)}`} style={{ width: `${safePct}%` }} />
      </div>
    </div>
  );
}

function MiniMetric({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-3">
      <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`text-sm font-black mt-1 ${danger ? "text-red-600" : "text-slate-700"}`}>{value}</div>
    </div>
  );
}

function InfraSummary({ label, value, tone }: { label: string; value: number; tone: "neutral" | "good" | "warning" | "danger" }) {
  const toneClass = {
    neutral: "text-slate-700 bg-white",
    good: "text-emerald-700 bg-emerald-50/50",
    warning: "text-amber-700 bg-amber-50/50",
    danger: "text-red-700 bg-red-50/50",
  }[tone];

  return (
    <div className={`rounded-xl border border-slate-200 p-3 ${toneClass}`}>
      <div className="text-[10px] uppercase tracking-wider opacity-60">{label}</div>
      <div className="text-xl font-black mt-1">{value}</div>
    </div>
  );
}
