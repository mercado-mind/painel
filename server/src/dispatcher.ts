import dotenv from "dotenv";
import fs from "fs";
dotenv.config();

import { MLRobotService } from "./services/mlRobotService";
import { RobotRunService } from "./services/robotRunService";

const setShouldRunOutput = (shouldRun: boolean) => {
    if (process.env.GITHUB_OUTPUT) {
        fs.appendFileSync(process.env.GITHUB_OUTPUT, `should_run=${shouldRun}\n`);
    }
};

async function runDispatcher() {
    let acquired = false;

    try {
        acquired = await RobotRunService.acquireDailyRun();
        setShouldRunOutput(acquired);

        if (!acquired) {
            console.log("✅ [DISPATCHER] Execução diária já processada ou em andamento. Workers não serão iniciados.");
            process.exit(0);
        }

        await MLRobotService.dispatcher();
        await RobotRunService.heartbeat();

        console.log("------------------------------------------");
        console.log("✅ [DISPATCHER] Tarefas distribuídas com sucesso!");
        process.exit(0);
    } catch (error: any) {
        setShouldRunOutput(false);

        if (acquired) {
            await RobotRunService.markFailed(error);
        }

        console.error("❌ [DISPATCHER] Erro crítico na distribuição:");
        console.error(error.message);
        process.exit(1);
    }
}

runDispatcher();
