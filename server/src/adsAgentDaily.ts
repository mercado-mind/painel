import './config/env';
import { redis } from './config/redis';
import { collectorEnabled, runAdsAgentCollection } from './services/adsAgentCollector';
import { productionDeps, registrarRodada } from './services/adsAgentCollectorDeps';
import { atualizarFotos } from './services/publicidade/fotoDeps';
import { atualizarItens } from './services/publicidade/itensDeps';
import { decisorLigado, rodarDecisor } from './services/publicidade/agenteDeps';
import { aprendizDevido, medirD7, rodarAprendiz } from './services/publicidade/aprendizadoDeps';
import { processarEventos } from './services/publicidade/orquestracao';
import { runWithObservabilityContext } from './utils/observability';

// Coletor do Agente de Publicidade. Roda num cron próprio do Railway (10h40 de São Paulo = 13:40 UTC),
// na fila de menor prioridade do gateway do ML (P4). O ritmo vem de ML_GLOBAL_MIN_INTERVAL_MS no
// serviço do cron (1000 ms = 1 chamada por segundo). Só lê o Mercado Livre e só escreve nas tabelas ads_agent_* (caixa, foto, mudanças e itens).
// ADS_AGENT_ITENS_ENABLED=false desliga a etapa de itens dos grupos.
// ADS_AGENT_OWNER_ID: roda só uma conta (teste). ADS_AGENT_COLLECTOR_ENABLED=true é obrigatório.
// ADS_AGENT_DECISOR_ENABLED=true liga o decisor (simulação) depois da coleta; ADS_AGENT_DECISOR_CONTAS limita a um piloto.
// Com o decisor ligado, roda também o medidor D+7 e, quando há avaliação nova do dono, o Aprendiz.

export async function runAdsAgentDaily(): Promise<number> {
    if (!collectorEnabled()) {
        console.log('[ADS-AGENT] Desligado (ADS_AGENT_COLLECTOR_ENABLED != true). Nada feito.');
        return 0;
    }
    const ownerId = process.env.ADS_AGENT_OWNER_ID || undefined;
    // Só o gasto exato do mês (sem coleta nem decisor): ADS_AGENT_SO_GASTO_MES=true.
    if (process.env.ADS_AGENT_SO_GASTO_MES === 'true') {
        const r = await import('./services/publicidade/gastoMes').then(m => m.atualizarGastoDoMes(new Date(), ownerId));
        console.log('[ADS-AGENT] GASTO-MES', JSON.stringify(r));
        return 0;
    }
    const inicio = new Date();
    const summary = await runAdsAgentCollection(productionDeps(), { ownerId });
    console.log('[ADS-AGENT] RESUMO', JSON.stringify({ ...summary, porConta: undefined }));
    // O registro da rodada não derruba a coleta: se falhar, só fica no log.
    await registrarRodada(inicio, new Date(), summary).catch((e: any) => console.error('[ADS-AGENT] Falha ao registrar a rodada:', String(e?.message || e).slice(0, 200)));
    // Foto diária (estado das campanhas e anúncios) e mudanças desde ontem. Também não derruba a coleta.
    if (!summary.interrompida) {
        await atualizarFotos(new Date(), ownerId)
            .then(r => console.log('[ADS-AGENT] FOTO', JSON.stringify(r)))
            .catch((e: any) => console.error('[ADS-AGENT] Falha na foto diária:', String(e?.message || e).slice(0, 200)));
        // MLBs de cada grupo do Ads (catálogo e User Product), para preço e estoque. Só grupos novos ou com mais de 7 dias.
        if (process.env.ADS_AGENT_ITENS_ENABLED !== 'false') {
            await atualizarItens(new Date(), ownerId)
                .then(r => console.log('[ADS-AGENT] ITENS', JSON.stringify(r)))
                .catch((e: any) => console.error('[ADS-AGENT] Falha nos itens dos grupos:', String(e?.message || e).slice(0, 200)));
        }
        // Gasto exato do mês até ontem (uma leitura das campanhas por conta): base da projeção da meta.
        await import('./services/publicidade/gastoMes').then(m => m.atualizarGastoDoMes(new Date(), ownerId))
            .then(r => console.log('[ADS-AGENT] GASTO-MES', JSON.stringify(r)))
            .catch((e: any) => console.error('[ADS-AGENT] Falha no gasto do mês:', String(e?.message || e).slice(0, 200)));
        // Mensagens dos grupos de WhatsApp de todos os clientes: guardadas todo dia (memória da ficha e aba Fontes do cliente).
        await import('./services/publicidade/whatsappGestor').then(m => m.atualizarGrupos())
            .then(r => console.log('[ADS-AGENT] GRUPOS', JSON.stringify(r)))
            .catch((e: any) => console.error('[ADS-AGENT] Falha ao ler os grupos:', String(e?.message || e).slice(0, 200)));
        // Agente de Publicidade em simulação (fase 1): decide e registra, não executa nada. Liga com ADS_AGENT_DECISOR_ENABLED=true.
        if (decisorLigado()) {
            await rodarDecisor(new Date(), ownerId)
                .then(r => console.log('[ADS-AGENT] DECISOR', JSON.stringify(r)))
                .catch((e: any) => console.error('[ADS-AGENT] Falha no decisor:', String(e?.message || e).slice(0, 200)));
            // Aprendizado: mede as decisões de 7 dias atrás (código) e, se houver avaliação nova, o Aprendiz propõe padrões.
            await medirD7(new Date())
                .then(r => console.log('[ADS-AGENT] D+7', JSON.stringify(r)))
                .catch((e: any) => console.error('[ADS-AGENT] Falha no D+7:', String(e?.message || e).slice(0, 200)));
            if (await aprendizDevido(new Date()).catch(() => false)) {
                await rodarAprendiz(new Date(), 'cron')
                    .then(r => console.log('[ADS-AGENT] APRENDIZ', JSON.stringify(r)))
                    .catch((e: any) => console.error('[ADS-AGENT] Falha no Aprendiz:', String(e?.message || e).slice(0, 200)));
            }
            // Barramento: quem assina os eventos da rodada (relatório semanal das contas analisadas hoje).
            await processarEventos(200)
                .then(r => console.log('[ADS-AGENT] EVENTOS', JSON.stringify(r)))
                .catch((e: any) => console.error('[ADS-AGENT] Falha nos eventos:', String(e?.message || e).slice(0, 200)));
            // Aviso do dia no WhatsApp do dono (só os números de PUB_AVISO_NUMEROS; nunca grupo ou cliente).
            await import('./services/publicidade/avisoDono').then(async m => m.avisarDono(await m.resumoDoDia(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }))))
                .then(r => console.log('[ADS-AGENT] AVISO', JSON.stringify(r)))
                .catch((e: any) => console.error('[ADS-AGENT] Falha no aviso:', String(e?.message || e).slice(0, 200)));
        }
    }
    if (ownerId && summary.accounts === 0) {
        console.error(`[ADS-AGENT] ADS_AGENT_OWNER_ID=${ownerId} não está entre as contas elegíveis. Nada coletado.`);
        return 1;
    }
    // Erro de uma conta isolada fica na caixa (status "erro"); o cron só falha se a rodada foi interrompida.
    return summary.interrompida ? 1 : 0;
}

if (require.main === module) {
    runWithObservabilityContext({
        request_id: `ads-agent-daily:${Date.now()}`,
        route: 'cron:ads-agent-daily',
        method: 'JOB',
        execution_class: 'BACKGROUND_HEAVY',
        priority: 'P4',
    }, runAdsAgentDaily).then(exitCode => { redis.disconnect(); process.exit(exitCode); }).catch(error => {
        console.error('[ADS-AGENT] Falha fatal:', error?.message || error);
        redis.disconnect();
        process.exit(1);
    });
}
