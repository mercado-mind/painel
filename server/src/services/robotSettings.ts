/**
 * Configuração do robô (o que ele consulta e se cria tarefa no ClickUp), lida da tabela robot_check_settings.
 * Sem a tabela (ex.: banco ainda sem a migração), vale o comportamento antigo: tudo ligado e criando tarefa.
 */
import { supabase } from "../config/supabase";

export type RobotCheckSetting = { key: string; enabled: boolean; creates_task: boolean; threshold: Record<string, number> | null };
/** Tipos de tarefa antigos → chave da configuração. */
const ALIASES: Record<string, string> = { PRICE_DIVERGENCE: "PRICE_PANEL_VS_ML" };
const CACHE_MS = 5 * 60_000;
let cache: { at: number; rows: Map<string, RobotCheckSetting> | null } | null = null;

export async function loadRobotSettings(force = false): Promise<Map<string, RobotCheckSetting> | null> {
    if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
    try {
        const { data, error } = await supabase.from("robot_check_settings").select("key, enabled, creates_task, threshold");
        const rows = error || !data ? null : new Map(data.map((r: any) => [String(r.key), { key: String(r.key), enabled: !!r.enabled, creates_task: !!r.creates_task, threshold: r.threshold || null }]));
        cache = { at: Date.now(), rows: rows && rows.size ? rows : null };
    } catch { cache = { at: Date.now(), rows: null }; }
    return cache.rows;
}

export const RobotSettings = {
    async on(key: string) { const rows = await loadRobotSettings(); const r = rows?.get(ALIASES[key] || key); return rows ? !!r?.enabled : true; },
    async createsTask(key: string) { const rows = await loadRobotSettings(); const r = rows?.get(ALIASES[key] || key); return rows ? !!r?.enabled && !!r?.creates_task : true; },
    async num(key: string, field: string, fallback: number) {
        const v = (await loadRobotSettings())?.get(key)?.threshold?.[field];
        return typeof v === "number" && Number.isFinite(v) ? v : fallback;
    },
    /** Botão geral "Robô ativo". Sem a tabela/linha, vale o comportamento antigo (ligado). */
    async masterOn() { const rows = await loadRobotSettings(true); const r = rows?.get("ROBOT_MASTER"); return r ? r.enabled : true; },
    /** Algum destes ligado? (para decidir se vale chamar a API). */
    async any(...keys: string[]) { for (const k of keys) if (await this.on(k)) return true; return false; },
    resetCache() { cache = null; },
};

/**
 * Configuração por conta (cliente de Publicidade escolhe na tela dele, tabela robot_account_settings).
 * Só desliga: sem linha da conta vale a configuração geral; a geral desligada continua desligada para todos.
 */
let accountCache: { at: number; off: Set<string> } | null = null;
const accountKey = (ownerId: string, key: string) => `${ownerId}|${ALIASES[key] || key}`;

export const AccountRobotSettings = {
    async off(): Promise<Set<string>> {
        if (accountCache && Date.now() - accountCache.at < CACHE_MS) return accountCache.off;
        const off = new Set<string>();
        try {
            const { data, error } = await supabase.from("robot_account_settings").select("owner_id, key, enabled").eq("enabled", false);
            if (!error) for (const r of data || []) off.add(`${r.owner_id}|${r.key}`);
        } catch { /* sem a tabela: nada desligado por conta */ }
        accountCache = { at: Date.now(), off };
        return off;
    },
    /** A conta deixou esta consulta ligada? (não olha a configuração geral). */
    async on(ownerId: string, key: string) { return !(await this.off()).has(accountKey(ownerId, key)); },
    resetCache() { accountCache = null; },
};
