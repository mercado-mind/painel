import { supabase } from './config/supabase';
import { MLRobotService } from './services/mlRobotService';

async function simulateSingleClientScan() {
    try {
        console.log("🤖 Iniciando SIMULAÇÃO de scan para um único cliente...");

        // 1. Buscar todos os clientes com list_id
        const { data: accounts, error } = await supabase
            .from('ml_tokens')
            .select('owner_id, client_name')
            .not('list_id', 'is', null);

        if (error || !accounts || accounts.length === 0) {
            console.error("❌ Nenhum cliente configurado encontrado para o teste.");
            return;
        }

        console.log(`📋 Clientes disponíveis:`);
        accounts.forEach((a, i) => console.log(`   ${i + 1}. ${a.client_name || a.owner_id}`));

        // Pegar o segundo cliente (índice 1), ou o primeiro se só tiver 1
        const account = accounts.length > 1 ? accounts[1] : accounts[0];
        console.log(`\n👤 Testando com: ${account.client_name || account.owner_id}`);

        // 2. Executar o scan do robô
        const result = await MLRobotService.scanSingleClient(account.owner_id);

        console.log("\n✅ SCAN CONCLUÍDO!");
        console.log("------------------------------------------");
        console.log(`📊 Itens Elegíveis para Catálogo: ${result.catalog.data?.total || 0}`);
        console.log(`⚠️ Moderações/Pausados Encontrados: ${result.moderations.data?.details?.length || 0}`);
        console.log(`📉 Itens Perdendo no Catálogo: ${result.competition.data?.results?.length || 0}`);

        const qualityIssuesCount = result.quality.data?.length || 0;
        console.log(`✨ Itens com pendência de Qualidade: ${qualityIssuesCount}`);

        if (qualityIssuesCount > 0) {
            console.log("\nDetalhamento de Qualidade (Primeiros 3):");
            result.quality.data.slice(0, 3).forEach((item: any) => {
                console.log(` - Item ${item.itemId}: ${item.pendingVariables.map((v: any) => v.key).join(', ')}`);
            });
        }
        console.log("------------------------------------------");
        console.log("🚀 Verifique o ClickUp e a Visão Geral do cliente no painel para ver as tarefas e alertas criados.");

    } catch (err: any) {
        console.error("❌ Falha na simulação:", err.message);
    }
}

simulateSingleClientScan();
