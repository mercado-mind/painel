/**
 * Dependências reais do coletor (banco, token e Mercado Livre). Ficam separadas da lógica
 * (adsAgentCollector.ts) para os testes não abrirem conexão com Redis/Supabase.
 */
import { supabase } from "../config/supabase";
import { MLTokenService } from "./mlTokenService";
import { MLMetricsService } from "./mlMetricsService";
import { eligibleAccounts } from "../commerceDaily";
import { collectAdsSnapshot, SnapshotDeps } from "./agentAdsSnapshot";
import { COLLECTOR_LIMITS, CollectorDeps, CollectorSummary, emptyNoAds } from "./adsAgentCollector";

const RODADAS_KEY = "ads_agent_rodadas";

/** Guarda o resumo da rodada em crm_config (últimas 60), para a aba Publicidade mostrar se rodou e quais contas. */
export async function registrarRodada(inicio: Date, fim: Date, s: CollectorSummary): Promise<void> {
    const { data, error } = await supabase.from("crm_config").select("value").eq("key", RODADAS_KEY).maybeSingle();
    if (error) throw error;
    const atual = Array.isArray(data?.value) ? data!.value : [];
    const rodada = { inicio: inicio.toISOString(), fim: fim.toISOString(), contas: s.accounts, completas: s.completas, parciais: s.parciais, erros: s.erros, interrompida: s.interrompida, motivo: s.motivo, porConta: s.porConta };
    const { error: e2 } = await supabase.from("crm_config").upsert({ key: RODADAS_KEY, value: [rodada, ...atual].slice(0, 60), updated_at: fim.toISOString() }, { onConflict: "key" });
    if (e2) throw e2;
}

export function productionDeps(): CollectorDeps {
    const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
    return {
        accounts: async () => (await eligibleAccounts()).map(a => ({ owner_id: String(a.owner_id), client_name: a.client_name })),
        token: ownerId => MLTokenService.getValidAccessToken(ownerId, ownerId),
        snapshot: async (accessToken, ownerId, dateFrom, dateTo) => {
            // Caminho estrito: 429/5xx lançam (o caminho antigo devolve [] e gravaria "completo" vazio).
            // Cada etapa marca o erro com o nome dela, para a caixa dizer onde o ML falhou.
            const step = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
                try { return await work(); } catch (error: any) { if (error && typeof error === "object" && !error.step) error.step = name; throw error; }
            };
            const advertiser = await step("anunciante", () => MLMetricsService.getAdvertiserStrict(accessToken));
            if (!advertiser) return emptyNoAds();
            const deps: SnapshotDeps = {
                deadlineMs: COLLECTOR_LIMITS.windowDeadlineMs,
                // Uma leitura só, com todos os status (ativos, pausados, em espera): menos chamadas e nada fica de fora.
                perCampaign: false,
                getCampaigns: () => step("campanhas", () => MLMetricsService.getCampaignsStrict(accessToken, advertiser, dateFrom, dateTo)),
                getAds: () => step("anuncios", () => MLMetricsService.getAdsMetricsStrict(accessToken, ownerId, advertiser, dateFrom, dateTo, undefined, true)),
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
