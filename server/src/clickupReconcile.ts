import "dotenv/config";
import { ClickUpReconciliationService } from "./services/clickupReconciliationService";

async function main() {
    const apply = process.env.CLICKUP_RECONCILE_APPLY === "true";
    const listIds = process.env.CLICKUP_RECONCILE_LIST_IDS
        ?.split(",")
        .map((value) => value.trim())
        .filter(Boolean);
    console.log(`[CLICKUP-RECONCILE] Iniciando em modo ${apply ? "APPLY" : "DRY-RUN"}.`);
    const result = await ClickUpReconciliationService.run({ dryRun: !apply, listIds });
    console.log("[CLICKUP-RECONCILE] Resultado:", JSON.stringify(result, null, 2));
    if (result.status === "completed_with_errors") process.exitCode = 1;
}

main().catch((error) => {
    console.error("[CLICKUP-RECONCILE] Falha fatal:", error);
    process.exitCode = 1;
});
