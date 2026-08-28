import dotenv from "dotenv";
dotenv.config();

import { MLRobotService } from "./services/mlRobotService";

async function runDispatcher() {
    try {
        await MLRobotService.dispatcher();

        console.log("------------------------------------------");
        console.log("✅ [DISPATCHER] Tarefas distribuídas com sucesso!");

        process.exit(0);
    } catch (error: any) {
        console.error("❌ [DISPATCHER] Erro crítico na distribuição:");
        console.error(error.message);

        process.exit(1);
    }
}

runDispatcher();
