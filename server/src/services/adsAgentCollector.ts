/**
 * Coletor do Agente de Publicidade (worker do Railway, 10h40 de São Paulo).
 *
 * Só coleta: lê campanhas e anúncios do Mercado Ads de cada conta, nas janelas 30d, 15d, 7d e D-1
 * (todas fechadas em ontem), e SOBRESCREVE a linha da conta/janela em ads_agent_inbox. Não acumula.
 *
 * Limites:
 * - toda chamada ao ML passa pelo MLGateway (fila global do painel, a mesma do robô);
 * - uma conta por vez, uma janela por vez, pausa entre campanhas e entre contas;
 * - 429 do ML: a conta para na hora e é marcada com erro;
 * - disjuntor: 3 contas seguidas com erro param a rodada inteira;
 * - desligado por padrão: só roda com ADS_AGENT_COLLECTOR_ENABLED=true.
 *
 * Nunca escreve no Mercado Livre.
 */
import { supabase } from "../config/supabase";
import { MLTokenService } from "./mlTokenService";
import { MLMetricsService } from "./mlMetricsService";
import { isCommercePlan } from "../utils/commercePlans";
import { addDays, collectAdsSnapshot, saoPauloToday, SnapshotDeps, SnapshotResult } from "./agentAdsSnapshot";

export type Janela = "30d" | "15d" | "7d" | "d1";
export const JANELAS: Array<{ janela: Janela; days: number }> = [
    { janela: "30d", days: 30 },
    { janela: "15d", days: 15 },
    { janela: "7d", days: 7 },
    { janela: "d1", days: 1 },
];

export const COLLECTOR_LIMITS = {
    campaignDelayMs: 1_000,
    accountDelayMs: 5_000,
    windowDeadlineMs: 120_000,
    breakerConsecutiveFailures: 3,
};

export function collectorEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.ADS_AGENT_COLLECTOR_ENABLED === "true";
}

/** Janelas fechadas em ontem (São Paulo). */
export function windowsFor(now: Date = new Date()) {
    const dateTo = addDays(saoPauloToday(now), -1);
    return JANELAS.map(w => ({ janela: w.janela, date_from: addDays(dateTo, -(w.days - 1)), date_to: dateTo }));
}

export function isRateLimit(error: any): boolean {
    const status = Number(error?.response?.status ?? error?.status);
    return status === 429 || /\b429\b|too many requests|rate.?limit/i.test(String(error?.message || ""));
}

export interface InboxRow {
    owner_id: string;
    janela: Janela;
    date_from: string;
    date_to: string;
    status: "completo" | "parcial" | "erro";
    payload: SnapshotResult | null;
    warnings: string[];
    error: string | null;
    ml_user_id: string | null;
    duration_ms: number;
    collected_at: string;
}

export interface CollectorAccount { owner_id: string; client_name?: string | null }

export interface CollectorDeps {
    accounts: () => Promise<CollectorAccount[]>;
    token: (ownerId: string) => Promise<{ accessToken: string; mlUserId?: string | null }>;
    snapshot: (accessToken: string, ownerId: string, dateFrom: string, dateTo: string) => Promise<SnapshotResult>;
    save: (row: InboxRow) => Promise<void>;
    sleep: (ms: number) => Promise<void>;
    now: () => Date;
    log: (message: string) => void;
}

export interface CollectorSummary {
    accounts: number;
    completas: number;
    parciais: number;
    erros: number;
    interrompida: boolean;
    motivo?: string;
}

/** Mensagem segura para guardar (sem token, sem corpo de resposta do ML). */
function safeError(error: any): string {
    if (isRateLimit(error)) return "429: limite do Mercado Livre atingido.";
    const msg = String(error?.message || "erro desconhecido");
    if (/desconectada/i.test(msg)) return "Integração do Mercado Livre desconectada.";
    if (/Nenhuma conta/i.test(msg)) return "Nenhuma conta do Mercado Livre vinculada.";
    if (/Tempo esgotado/i.test(msg)) return "Tempo esgotado ao ler o Mercado Livre.";
    return msg.replace(/APP_USR-[\w-]+|TG-[\w-]+|Bearer\s+\S+/g, "[oculto]").slice(0, 300);
}

export async function runAdsAgentCollection(deps: CollectorDeps, opts: { ownerId?: string } = {}): Promise<CollectorSummary> {
    const accounts = (await deps.accounts()).filter(a => !opts.ownerId || a.owner_id === opts.ownerId);
    const windows = windowsFor(deps.now());
    const summary: CollectorSummary = { accounts: accounts.length, completas: 0, parciais: 0, erros: 0, interrompida: false };
    let consecutiveFailures = 0;

    for (let i = 0; i < accounts.length; i++) {
        const account = accounts[i];
        if (i > 0) await deps.sleep(COLLECTOR_LIMITS.accountDelayMs);

        let accountFailed = false;
        let token: { accessToken: string; mlUserId?: string | null } | null = null;
        try {
            token = await deps.token(account.owner_id);
        } catch (error: any) {
            accountFailed = true;
            for (const w of windows) {
                await deps.save({ owner_id: account.owner_id, janela: w.janela, date_from: w.date_from, date_to: w.date_to, status: "erro", payload: null, warnings: [], error: safeError(error), ml_user_id: null, duration_ms: 0, collected_at: deps.now().toISOString() });
            }
            summary.erros += windows.length;
        }

        if (token) {
            for (const w of windows) {
                const started = Date.now();
                try {
                    const result = await deps.snapshot(token.accessToken, account.owner_id, w.date_from, w.date_to);
                    const status = result.complete ? "completo" : "parcial";
                    await deps.save({ owner_id: account.owner_id, janela: w.janela, date_from: w.date_from, date_to: w.date_to, status, payload: result, warnings: result.warnings, error: null, ml_user_id: token.mlUserId ?? null, duration_ms: Date.now() - started, collected_at: deps.now().toISOString() });
                    if (status === "completo") summary.completas++; else summary.parciais++;
                } catch (error: any) {
                    accountFailed = true;
                    summary.erros++;
                    await deps.save({ owner_id: account.owner_id, janela: w.janela, date_from: w.date_from, date_to: w.date_to, status: "erro", payload: null, warnings: [], error: safeError(error), ml_user_id: token.mlUserId ?? null, duration_ms: Date.now() - started, collected_at: deps.now().toISOString() });
                    if (isRateLimit(error)) {
                        deps.log(`[ADS-AGENT] 429 na conta ${account.owner_id}: conta interrompida.`);
                        break;
                    }
                }
            }
        }

        consecutiveFailures = accountFailed ? consecutiveFailures + 1 : 0;
        if (consecutiveFailures >= COLLECTOR_LIMITS.breakerConsecutiveFailures) {
            summary.interrompida = true;
            summary.motivo = `${consecutiveFailures} contas seguidas com erro; rodada interrompida.`;
            deps.log(`[ADS-AGENT] Disjuntor: ${summary.motivo}`);
            break;
        }
    }
    return summary;
}

/** Mesmo critério de contas do job diário (commerceDailyDispatcher.eligibleAccounts): cliente ativo, robô ativo, plano Gestão/Publicidade. */
async function eligibleAccounts(): Promise<CollectorAccount[]> {
    const [{ data: tokens, error: tokenError }, { data: roles, error: roleError }] = await Promise.all([
        supabase.from("ml_tokens").select("owner_id,client_name,plano,updated_at")
            .eq("is_robot_active", true).not("ml_user_id", "is", null).order("updated_at", { ascending: false }),
        supabase.from("user_roles").select("linked_owner_id").eq("role", "cliente").eq("is_active", true),
    ]);
    if (tokenError) throw tokenError;
    if (roleError) throw roleError;
    const active = new Set((roles || []).map(r => String(r.linked_owner_id)));
    const accounts = new Map<string, CollectorAccount>();
    for (const t of tokens || []) {
        const ownerId = String(t.owner_id);
        if (active.has(ownerId) && isCommercePlan(t.plano) && !accounts.has(ownerId)) accounts.set(ownerId, { owner_id: ownerId, client_name: t.client_name });
    }
    return [...accounts.values()];
}

export function productionDeps(): CollectorDeps {
    const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
    return {
        accounts: eligibleAccounts,
        token: ownerId => MLTokenService.getValidAccessToken(ownerId, ownerId),
        snapshot: (accessToken, ownerId, dateFrom, dateTo) => {
            const deps: SnapshotDeps = {
                deadlineMs: COLLECTOR_LIMITS.windowDeadlineMs,
                campaignDelayMs: COLLECTOR_LIMITS.campaignDelayMs,
                getCampaigns: () => MLMetricsService.getCampaigns(accessToken, dateFrom, dateTo),
                getAds: campaignId => MLMetricsService.getAdsMetricsExtended(accessToken, ownerId, dateFrom, dateTo, campaignId),
            };
            return collectAdsSnapshot(deps);
        },
        save: async row => {
            const { error } = await supabase.from("ads_agent_inbox").upsert(row, { onConflict: "owner_id,janela" });
            if (error) throw new Error(`Falha ao gravar ads_agent_inbox: ${error.message}`);
        },
        sleep,
        now: () => new Date(),
        log: message => console.log(message),
    };
}
