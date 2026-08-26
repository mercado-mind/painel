import { createClient } from '@supabase/supabase-js';

const DATABASE_LIMIT_BYTES = 500 * 1024 * 1024;

const PROD_SUPABASE_URL = process.env.SUPABASE_PROD_URL || 'https://dhgvskszxuhtbjldbkel.supabase.co';
const PROD_SUPABASE_PUBLISHABLE_KEY =
    process.env.SUPABASE_PROD_PUBLISHABLE_KEY || 'sb_publishable_SF3dBs6Qmpv7n_HvZXU3Uw_c0iLqL6O';

const DEV_SUPABASE_URL = process.env.SUPABASE_DEV_URL || 'https://xixiqxoxrhgmwarczrfb.supabase.co';
const DEV_SUPABASE_PUBLISHABLE_KEY =
    process.env.SUPABASE_DEV_PUBLISHABLE_KEY || 'sb_publishable_-p5oTGFBqJCEqIv7gDzVPQ_8rXQAK84';

const createHealthClient = (url: string, key: string) => createClient(url, key, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
    }
});

const prodSupabase = createHealthClient(PROD_SUPABASE_URL, PROD_SUPABASE_PUBLISHABLE_KEY);
const devSupabase = createHealthClient(DEV_SUPABASE_URL, DEV_SUPABASE_PUBLISHABLE_KEY);

type HealthStatus = 'healthy' | 'warning' | 'critical' | 'unavailable';

interface DatabaseSnapshot {
    db_size_bytes?: number;
    db_size?: string;
    max_connections?: number;
    total_connections?: number;
    active_connections?: number;
    idle_connections?: number;
    long_running_queries?: number;
    cache_hit_pct?: number;
    xact_commit?: number;
    xact_rollback?: number;
    top_tables?: Array<{
        schema: string;
        table_name: string;
        total_bytes: number;
        total_size: string;
    }>;
    system_logs?: {
        total_rows: number;
        rows_last_hour: number;
        rows_last_24h: number;
        total_bytes: number;
        total_size: string;
    } | null;
    captured_at?: string;
}

const toNumber = (value: unknown, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const classifyStatus = (snapshot: DatabaseSnapshot): HealthStatus => {
    const dbUsage = (toNumber(snapshot.db_size_bytes) / DATABASE_LIMIT_BYTES) * 100;
    const maxConnections = Math.max(toNumber(snapshot.max_connections), 1);
    const connectionUsage = (toNumber(snapshot.total_connections) / maxConnections) * 100;
    const cacheHit = toNumber(snapshot.cache_hit_pct, 100);
    const slowQueries = toNumber(snapshot.long_running_queries);

    if (dbUsage >= 95 || connectionUsage >= 90 || cacheHit < 90 || slowQueries >= 5) {
        return 'critical';
    }

    if (dbUsage >= 70 || connectionUsage >= 60 || cacheHit < 95 || slowQueries > 0) {
        return 'warning';
    }

    return 'healthy';
};

const decorateSnapshot = (
    snapshot: DatabaseSnapshot,
    metadata: {
        key: string;
        environment: string;
        project: string;
        organization: string;
        projectRef: string;
    }
) => {
    const dbSizeBytes = toNumber(snapshot.db_size_bytes);
    const maxConnections = Math.max(toNumber(snapshot.max_connections), 1);
    const totalConnections = toNumber(snapshot.total_connections);

    return {
        ...metadata,
        plan: 'Free',
        status: classifyStatus(snapshot),
        database_limit_bytes: DATABASE_LIMIT_BYTES,
        database_usage_pct: Number(((dbSizeBytes / DATABASE_LIMIT_BYTES) * 100).toFixed(2)),
        connection_usage_pct: Number(((totalConnections / maxConnections) * 100).toFixed(2)),
        snapshot: {
            ...snapshot,
            db_size_bytes: dbSizeBytes,
            max_connections: maxConnections,
            total_connections: totalConnections,
            active_connections: toNumber(snapshot.active_connections),
            idle_connections: toNumber(snapshot.idle_connections),
            long_running_queries: toNumber(snapshot.long_running_queries),
            cache_hit_pct: toNumber(snapshot.cache_hit_pct, 100),
            xact_commit: toNumber(snapshot.xact_commit),
            xact_rollback: toNumber(snapshot.xact_rollback),
            top_tables: Array.isArray(snapshot.top_tables) ? snapshot.top_tables : [],
            system_logs: snapshot.system_logs || null
        }
    };
};

const getMonitorToken = () => {
    const monitorToken = process.env.CRON_SECRET;
    if (!monitorToken) {
        throw new Error('Token interno de monitoramento não configurado');
    }
    return monitorToken;
};

const fetchTokenGatedSnapshot = async (client: ReturnType<typeof createHealthClient>) => {
    const { data, error } = await client.rpc('get_database_health_snapshot_with_token', {
        p_monitor_token: getMonitorToken()
    });

    if (error) throw error;
    return (data || {}) as DatabaseSnapshot;
};

export class SupabaseHealthService {
    private static async getDevelopmentHealth() {
        const snapshot = await fetchTokenGatedSnapshot(devSupabase);

        return decorateSnapshot(snapshot, {
            key: 'development',
            environment: 'Desenvolvimento',
            project: 'PAINEL MIND - DEV',
            organization: 'Banco de dados DEV',
            projectRef: 'xixiqxoxrhgmwarczrfb'
        });
    }

    private static async getProductionHealth() {
        const snapshot = await fetchTokenGatedSnapshot(prodSupabase);

        return decorateSnapshot(snapshot, {
            key: 'production',
            environment: 'Produção',
            project: 'client-painel',
            organization: 'painel-client',
            projectRef: 'dhgvskszxuhtbjldbkel'
        });
    }

    static async getDashboard() {
        const [productionResult, developmentResult] = await Promise.allSettled([
            this.getProductionHealth(),
            this.getDevelopmentHealth()
        ]);

        const environments: any[] = [];

        if (productionResult.status === 'fulfilled') {
            environments.push(productionResult.value);
        } else {
            environments.push({
                key: 'production',
                environment: 'Produção',
                project: 'client-painel',
                organization: 'painel-client',
                projectRef: 'dhgvskszxuhtbjldbkel',
                plan: 'Free',
                status: 'unavailable' as HealthStatus,
                error: productionResult.reason?.message || 'Falha ao consultar produção'
            });
        }

        if (developmentResult.status === 'fulfilled') {
            environments.push(developmentResult.value);
        } else {
            environments.push({
                key: 'development',
                environment: 'Desenvolvimento',
                project: 'PAINEL MIND - DEV',
                organization: 'Banco de dados DEV',
                projectRef: 'xixiqxoxrhgmwarczrfb',
                plan: 'Free',
                status: 'unavailable' as HealthStatus,
                error: developmentResult.reason?.message || 'Falha ao consultar desenvolvimento'
            });
        }

        const summary = environments.reduce(
            (acc, item) => {
                acc.total += 1;
                if (item.status === 'healthy') acc.healthy += 1;
                if (item.status === 'warning') acc.warning += 1;
                if (item.status === 'critical') acc.critical += 1;
                if (item.status === 'unavailable') acc.unavailable += 1;
                return acc;
            },
            { total: 0, healthy: 0, warning: 0, critical: 0, unavailable: 0 }
        );

        return {
            generated_at: new Date().toISOString(),
            summary,
            environments
        };
    }
}
