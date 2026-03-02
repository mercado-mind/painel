import dotenv from "dotenv";
import path from "path";

// Carregar variáveis de ambiente (Local para teste, no Git Actions virão do Secret)
dotenv.config();

import { MLRobotService } from "./services/mlRobotService";

async function runWorker() {
    console.log("🤖 [WORKER] Iniciando processamento do robô via GitHub Actions...");
    const startTime = Date.now();

    try {
        const results = await MLRobotService.scanAllClients();

        const endTime = Date.now();
        const durationSeconds = (endTime - startTime) / 1000;

        console.log("------------------------------------------");
        console.log(`✅ [WORKER] Robô finalizou todas as tarefas!`);
        console.log(`📊 Clientes Processados: ${results.length}`);
        console.log(`⏱️ Tempo total: ${durationSeconds.toFixed(2)} segundos`);

    } catch (error: any) {
        console.error("❌ [WORKER] Erro crítico na execução:");
        console.error(error.message);
        process.exit(1); // Garante que o GitHub marque como falha se houver erro
    }
}

runWorker();
