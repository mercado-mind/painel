/**
 * Coletor do Agente de Publicidade (cron próprio no Railway, 10h40 de São Paulo, como o item-sales-daily).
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
import { eligibleAccounts } from "../commerceDaily";
import { addDays, collectAdsSnapshot, saoPauloToday, SnapshotDeps, SnapshotResult } from "./agentAdsSnapshot";

export type Janela = "30d" | "15d" | "7d" | "d1";
export const JANELAS: Array<{ janela: Janela; days: number }> = [
    { janela: "30d", days: 30 },
    { janela: "15d", days: 15 },
    { janela: "7d", days: 7 },
    { janela: "d1", days: 1 },
];

export const COLLECTOR_LIMITS = {
    campaignDelayMs: 2_000,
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

/** Sinais para parar a conta na hora: 429 do ML, fila do gateway esgotada/indisponível, prazo estourado. */
export function isRateLimit(error: any): boolean {
    const status = Number(error?.response?.status ?? error?.status);
    const code = String(error?.code || "");
    return status === 429 || code.startsWith("ML_GATEWAY_") || error?.name === "SnapshotTimeoutError"
        || /\b429\b|too many requests|rate.?limit|Tempo esgotado/i.test(String(error?.message || ""));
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
    if (/Tempo esgotado/i.test(String(error?.message || ""))) return "Tempo esgotado ao ler o Mercado Livre.";
    if (String(error?.code || "").startsWith("ML_GATEWAY_")) return "Fila do Mercado Livre no painel ocupada ou indisponível.";
    if (isRateLimit(error)) return "429: limite do Mercado Livre atingido.";
    const msg = String(error?.message || "erro desconhecido");
    if (/desconectada/i.test(msg)) return "Integração do Mercado Livre desconectada.";
    if (/Nenhuma conta/i.test(msg)) return "Nenhuma conta do Mercado Livre vinculada.";
    if (/Tempo esgotado/i.test(msg)) return "Tempo esgotado ao ler o Mercado Livre.";
    return msg.replace(/APP_USR-[\w-]+|TG-[\w-]+|Bearer\s+\S+/g, "[oculto]").slice(0, 300);
}

/** Erros que encerram a conta (tentar as outras janelas só gastaria chamadas): limite, fila, prazo, 401/403. */
export function stopsAccount(error: any): boolean {
    const status = Number(error?.response?.status ?? error?.status);
    return isRateLimit(error) || status === 401 || status === 403;
}

/** Gravação que não derruba a rodada: falha ao gravar uma linha vira log e a conta conta como erro. */
async function safeSave(deps: CollectorDeps, row: InboxRow): Promise<boolean> {
    try { await deps.save(row); return true; } catch (error: any) {
        deps.log(`[ADS-AGENT] Falha ao gravar ${row.owner_id}/${row.janela}: ${String(error?.message || error).slice(0, 200)}`);
        return false;
    }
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
                await safeSave(deps, { owner_id: account.owner_id, janela: w.janela, date_from: w.date_from, date_to: w.date_to, status: "erro", payload: null, warnings: [], error: safeError(error), ml_user_id: null, duration_ms: 0, collected_at: deps.now().toISOString() });
            }
            summary.erros += windows.length;
        }

        if (token) {
            for (const [index, w] of windows.entries()) {
                const started = Date.now();
                try {
                    // Token renovado a cada janela (a conta pode levar minutos e o token vence com margem de 5 min).
                    if (index > 0) token = await deps.token(account.owner_id);
                    const result = await deps.snapshot(token.accessToken, account.owner_id, w.date_from, w.date_to);
                    const status = result.complete ? "completo" : "parcial";
                    await deps.save({ owner_id: account.owner_id, janela: w.janela, date_from: w.date_from, date_to: w.date_to, status, payload: result, warnings: result.warnings, error: null, ml_user_id: token.mlUserId ?? null, duration_ms: Date.now() - started, collected_at: deps.now().toISOString() });
                    if (status === "completo") summary.completas++; else summary.parciais++;
                } catch (error: any) {
                    accountFailed = true;
                    summary.erros++;
                    await safeSave(deps, { owner_id: account.owner_id, janela: w.janela, date_from: w.date_from, date_to: w.date_to, status: "erro", payload: null, warnings: [], error: safeError(error), ml_user_id: token.mlUserId ?? null, duration_ms: Date.now() - started, collected_at: deps.now().toISOString() });
                    if (stopsAccount(error)) {
                        deps.log(`[ADS-AGENT] Conta ${account.owner_id} interrompida (${safeError(error)}).`);
                        // Marca as janelas que faltaram: a caixa nunca fica com linha de ontem parecendo atual.
                        for (const rest of windows.slice(index + 1)) {
                            summary.erros++;
                            await safeSave(deps, { owner_id: account.owner_id, janela: rest.janela, date_from: rest.date_from, date_to: rest.date_to, status: "erro", payload: null, warnings: [], error: "Não coletado nesta rodada (conta interrompida).", ml_user_id: token.mlUserId ?? null, duration_ms: 0, collected_at: deps.now().toISOString() });
                        }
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
            // Contas que ficaram de fora recebem "não coletado" em todas as janelas.
            for (const skipped of accounts.slice(i + 1)) {
                for (const w of windows) {
                    summary.erros++;
                    await safeSave(deps, { owner_id: skipped.owner_id, janela: w.janela, date_from: w.date_from, date_to: w.date_to, status: "erro", payload: null, warnings: [], error: "Não coletado: rodada interrompida pelo disjuntor.", ml_user_id: null, duration_ms: 0, collected_at: deps.now().toISOString() });
                }
            }
            break;
        }
    }
    return summary;
}

/** Conta sem Product Ads (anunciante não existe): resultado vazio, mas explícito. */
export function emptyNoAds(): SnapshotResult {
    const zero = { cost: 0, revenue: 0, units: 0, clicks: 0, impressions: 0 };
    return { campaigns: [], ads: [], totals: { ads: zero, campaigns: zero }, warnings: ["Conta sem Product Ads (anunciante não encontrado no Mercado Livre)."], complete: true };
}

export function productionDeps(): CollectorDeps {
    const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
    return {
        accounts: async () => (await eligibleAccounts()).map(a => ({ owner_id: String(a.owner_id), client_name: a.client_name })),
        token: ownerId => MLTokenService.getValidAccessToken(ownerId, ownerId),
        snapshot: async (accessToken, ownerId, dateFrom, dateTo) => {
            // Caminho estrito: 429/5xx lançam (o caminho antigo devolve [] e gravaria "completo" vazio).
            const advertiser = await MLMetricsService.getAdvertiserStrict(accessToken);
            if (!advertiser) return emptyNoAds();
            const deps: SnapshotDeps = {
                deadlineMs: COLLECTOR_LIMITS.windowDeadlineMs,
                campaignDelayMs: COLLECTOR_LIMITS.campaignDelayMs,
                getCampaigns: () => MLMetricsService.getCampaignsStrict(accessToken, advertiser, dateFrom, dateTo),
                getAds: campaignId => MLMetricsService.getAdsMetricsStrict(accessToken, ownerId, advertiser, dateFrom, dateTo, campaignId),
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
