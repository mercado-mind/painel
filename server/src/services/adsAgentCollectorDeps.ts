/**
 * Dependências reais do coletor (banco, token e Mercado Livre). Ficam separadas da lógica
 * (adsAgentCollector.ts) para os testes não abrirem conexão com Redis/Supabase.
 */
import { supabase } from "../config/supabase";
import { MLTokenService } from "./mlTokenService";
import { MLMetricsService } from "./mlMetricsService";
import { eligibleAccounts } from "../commerceDaily";
import { collectAdsSnapshot, SnapshotDeps } from "./agentAdsSnapshot";
import { COLLECTOR_LIMITS, CollectorDeps, emptyNoAds } from "./adsAgentCollector";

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
