import "./config/env";
import { redis } from "./config/redis";
import { ClickUpReconciliationService } from "./services/clickupReconciliationService";
import { isSundayInSaoPaulo } from "./utils/clickupReconciliationSchedule";

async function main(): Promise<void> {
    const fullScan = isSundayInSaoPaulo();
    console.log(`[CLICKUP-RECONCILIATION] Iniciando ${fullScan ? "FULL" : "INCREMENTAL"} em modo APPLY.`);

    const result = await ClickUpReconciliationService.run({
        dryRun: false,
        fullScan,
    });

    console.log("[CLICKUP-RECONCILIATION] Resultado:", JSON.stringify({
        runId: result.runId,
        status: result.status,
        scanMode: result.scanMode,
        totals: result.totals,
        failures: result.reports.filter(report => report.error).map(report => ({
            list_id: report.list_id,
            client_name: report.client_name,
            error: report.error,
        })),
    }));

    if (result.status !== "completed") {
        throw new Error(`Reconciliação finalizada com status ${result.status}.`);
    }
}

main()
    .then(() => {
        redis.disconnect();
        process.exit(0);
    })
    .catch(error => {
        console.error("[CLICKUP-RECONCILIATION] Falha:", error);
        redis.disconnect();
        process.exit(1);
    });
