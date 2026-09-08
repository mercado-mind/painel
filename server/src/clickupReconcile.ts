import "dotenv/config";
import { ClickUpReconciliationService } from "./services/clickupReconciliationService";
import { redis } from "./config/redis";

async function main() {
    const apply = process.env.CLICKUP_RECONCILE_APPLY === "true";
    const fullScan = process.env.CLICKUP_RECONCILE_FULL === "true";
    const listIds = process.env.CLICKUP_RECONCILE_LIST_IDS
        ?.split(",")
        .map((value) => value.trim())
        .filter(Boolean);
    console.log(`[CLICKUP-RECONCILE] Iniciando em modo ${apply ? "APPLY" : "DRY-RUN"} (${fullScan ? "FULL" : "INCREMENTAL"}).`);
    const result = await ClickUpReconciliationService.run({ dryRun: !apply, listIds, fullScan });
    const failures = result.reports
        .filter((report) => report.error)
        .map((report) => ({ list_id: report.list_id, client_name: report.client_name, error: report.error }));
    console.log("[CLICKUP-RECONCILE] Resultado:", JSON.stringify({
        runId: result.runId,
        mode: result.mode,
        scanMode: result.scanMode,
        status: result.status,
        totals: result.totals,
        failures,
    }));
    return result.status === "completed_with_errors" ? 1 : 0;
}

main()
    .then((exitCode) => {
        redis.disconnect();
        process.exit(exitCode);
    })
    .catch((error) => {
        console.error("[CLICKUP-RECONCILE] Falha fatal:", error);
        redis.disconnect();
        process.exit(1);
    });
