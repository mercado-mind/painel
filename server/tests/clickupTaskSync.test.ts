import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getMonthlyContractCycle, parseLocalDate } from "../src/utils/contractCycle";

test("date-only contract values remain on the local calendar day", () => {
    const date = parseLocalDate("2026-08-20");
    assert.ok(date);
    assert.equal(date.getFullYear(), 2026);
    assert.equal(date.getMonth(), 7);
    assert.equal(date.getDate(), 20);
});

test("multi-month contracts are always split into monthly accounting cycles", () => {
    const cycle = getMonthlyContractCycle("2026-08-20", new Date(2026, 8, 4, 12));
    assert.ok(cycle);
    assert.deepEqual(
        [cycle.start.getFullYear(), cycle.start.getMonth(), cycle.start.getDate()],
        [2026, 7, 20],
    );
    assert.deepEqual(
        [cycle.end.getFullYear(), cycle.end.getMonth(), cycle.end.getDate()],
        [2026, 8, 20],
    );
});

test("task pagination is parent-based and returns children with their parent", () => {
    const source = readFileSync(new URL("../src/services/clickupTaskStore.ts", import.meta.url), "utf8");
    assert.ok(source.includes('.is("parent_id", null)'));
    assert.ok(source.includes('.in("parent_id", parentIds)'));
    assert.ok(source.includes("getParentTasksForSummary"));
    assert.ok(source.includes(".range(from, from + pageSize - 1)"));
});

test("dashboard summary counts only parent tasks from the exact ad-demand list", () => {
    const service = readFileSync(new URL("../src/services/clickupService.ts", import.meta.url), "utf8");
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    assert.ok(service.includes('return listName === "demanda anuncio"'));
    assert.ok(controller.includes("getParentTasksForSummary"));
});

test("webhooks enqueue reconciliation instead of calling ClickUp on the request path", () => {
    const controller = readFileSync(new URL("../src/controllers/clickupWebhookController.ts", import.meta.url), "utf8");
    assert.ok(controller.includes("ClickUpWebhookJobService.enqueue(payload)"));
    assert.ok(!controller.includes("ClickUpTaskStore.reconcileTask"));
});

test("a client folder missing from cache triggers a catalog refresh", () => {
    const store = readFileSync(new URL("../src/services/clickupFolderStore.ts", import.meta.url), "utf8");
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    assert.ok(store.includes("ensureFolderSeeded"));
    assert.ok(store.includes("await this.refreshFolders()"));
    assert.ok(controller.includes("ensureFolderSeeded(String(clientData.list_id))"));
});

test("task dashboard follows the sidebar account and has no second client selector", () => {
    const dashboard = readFileSync(new URL("../../src/pages/Dashboard.tsx", import.meta.url), "utf8");
    assert.ok(dashboard.includes("useAccountSelection"));
    assert.ok(dashboard.includes("sidebarOwnerId"));
    assert.ok(!dashboard.includes("Selecionar Cliente Sob Gestão"));
    assert.ok(dashboard.includes("As listas de tarefas deste cliente ainda não foram encontradas"));
});

test("employee task reads are scoped by owner and task type in the database", () => {
    const dashboard = readFileSync(new URL("../../src/pages/Dashboard.tsx", import.meta.url), "utf8");
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    assert.ok(dashboard.includes("owner_id: client.owner_id"));
    assert.ok(dashboard.includes('mode: activeTab === "pesquisa" ? "market_research" : "regular"'));
    assert.ok(controller.includes("if (body.owner_id || !listIds.length"));
});

test("creating or duplicating an ad refreshes only the persisted database listing", () => {
    const index = readFileSync(new URL("../../src/pages/Index.tsx", import.meta.url), "utf8");
    const creationHandler = index.slice(
        index.indexOf("const handleCreationSuccess"),
        index.indexOf("const handleSignOut"),
    );
    assert.ok(creationHandler.includes("await refetchListings()"));
    assert.ok(!creationHandler.includes("handleManualSync"));
});

test("manual ClickUp reconciliation always repairs every configured client without prompts", () => {
    const workflow = readFileSync(new URL("../../.github/workflows/clickup-reconcile.yml", import.meta.url), "utf8");
    const service = readFileSync(new URL("../src/services/clickupReconciliationService.ts", import.meta.url), "utf8");
    assert.ok(workflow.includes("workflow_dispatch: {}"));
    assert.ok(workflow.includes('CLICKUP_RECONCILE_APPLY: "true"'));
    assert.ok(!workflow.includes("inputs.apply"));
    assert.ok(!workflow.includes("CLICKUP_RECONCILE_LIST_IDS"));
    assert.ok(service.includes('.from("ml_tokens")'));
    assert.ok(service.includes('.from("clickup_folders")'));
    assert.ok(!service.includes("refreshFolders"));
});

test("daily reconciliation is incremental with a weekly full safety scan and deterministic shutdown", () => {
    const workflow = readFileSync(new URL("../../.github/workflows/clickup-reconcile.yml", import.meta.url), "utf8");
    const runner = readFileSync(new URL("../src/clickupReconcile.ts", import.meta.url), "utf8");
    const service = readFileSync(new URL("../src/services/clickupReconciliationService.ts", import.meta.url), "utf8");
    const clickup = readFileSync(new URL("../src/services/clickupService.ts", import.meta.url), "utf8");
    assert.ok(workflow.includes("35 6 * * 1-6"));
    assert.ok(workflow.includes("35 6 * * 0"));
    assert.ok(workflow.includes("CLICKUP_RECONCILE_FULL"));
    assert.ok(clickup.includes('params.set("date_updated_gt"'));
    assert.ok(service.includes("requestedFullScan || !syncState?.last_reconciled_at"));
    assert.ok(service.includes("isFullScan ?"));
    assert.ok(service.includes('.range(from, from + pageSize - 1)'));
    assert.ok(runner.includes("redis.disconnect()"));
    assert.ok(runner.includes("process.exit(exitCode)"));
});

test("reconciliation persists compact counters instead of task-id arrays", () => {
    const service = readFileSync(new URL("../src/services/clickupReconciliationService.ts", import.meta.url), "utf8");
    assert.ok(service.includes("missing_in_database: missing.length"));
    assert.ok(service.includes("divergent: divergent.length"));
    assert.ok(service.includes("missing_in_clickup: missingInClickUp.length"));
    assert.ok(!service.includes("missing.map((task) => String(task.id))"));
});

test("empty successful API responses do not attempt JSON parsing", () => {
    const api = readFileSync(new URL("../../src/lib/api.ts", import.meta.url), "utf8");
    assert.ok(api.includes("response.status === 204"));
    assert.ok(api.includes("responseText ? JSON.parse(responseText) : null"));
});

test("operational control is employee-only and reads the local ClickUp cache", () => {
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    const service = readFileSync(new URL("../src/services/operationalControlService.ts", import.meta.url), "utf8");
    const routes = readFileSync(new URL("../src/routes/clickupRoutes.ts", import.meta.url), "utf8");
    const app = readFileSync(new URL("../../src/App.tsx", import.meta.url), "utf8");
    assert.ok(controller.includes('req.user?.role !== "funcionario"'));
    assert.ok(service.includes('.from("clickup_tasks")'));
    assert.ok(service.includes('.is("parent_id", null)'));
    assert.ok(!service.includes("ClickUpService"));
    assert.ok(routes.includes('router.get("/operational-summary"'));
    assert.ok(app.includes('allowedRoles={["funcionario"]}'));
});

test("operational rankings are paginated and limited to five clients", () => {
    const service = readFileSync(new URL("../src/services/operationalControlService.ts", import.meta.url), "utf8");
    assert.ok(service.includes('.range(from, from + PAGE_SIZE - 1)'));
    assert.ok(service.includes('.slice(0, 5)'));
    assert.ok(service.includes('task.task_data?.assignees'));
    assert.ok(service.includes('clientByList.has(String(task.list_id))'));
    assert.ok(service.includes('adsDelivered'));
    assert.ok(service.includes('researchDelivered'));
});

test("operational attention lists expose every matching parent task", () => {
    const service = readFileSync(new URL("../src/services/operationalControlService.ts", import.meta.url), "utf8");
    assert.ok(service.includes("overdue: overdue.map(attentionTask)"));
    assert.ok(service.includes("dueToday: dueToday.map(attentionTask)"));
    assert.ok(service.includes("open: currentlyOpen.map(attentionTask)"));
    assert.equal(service.includes("slice(0, 20).map(attentionTask)"), false);
});

test("client delivery analysis uses due dates and monthly contract cycles", () => {
    const service = readFileSync(new URL("../src/services/operationalControlService.ts", import.meta.url), "utf8");
    const store = readFileSync(new URL("../src/services/clickupTaskStore.ts", import.meta.url), "utf8");
    assert.ok(service.includes("getMonthlyContractCycle"));
    assert.ok(service.includes('.gte("due_date", minStart)'));
    assert.ok(service.includes('task.ads_quantity'));
    assert.ok(service.includes('task.research_quantity'));
    assert.ok(service.includes('task.is_completed'));
    assert.ok(service.includes('status: deliveredUtilization >= 1 ? "reached"'));
    assert.ok(store.includes('ads_quantity: !task.parent'));
    assert.ok(store.includes('research_quantity: !task.parent'));
    assert.ok(store.includes('is_completed: taskIsCompleted(task)'));
    assert.ok(store.includes('assignee_ids: (task.assignees || [])'));
    assert.ok(service.includes('query.contains("assignee_ids", [filters.assigneeId])'));
    assert.ok(service.includes('CACHE_TTL_SECONDS = 6 * 60 * 60'));
});

test("task assignment settings replace hardcoded assignees for every panel task type", () => {
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    const settings = readFileSync(new URL("../src/services/clickupAssignmentSettingsService.ts", import.meta.url), "utf8");
    assert.ok(controller.includes('asNumbers(assignments, "ad_parent")'));
    assert.ok(controller.includes('asNumbers(assignments, "ad_image")'));
    assert.ok(controller.includes('asNumbers(assignments, "ad_creation")'));
    assert.ok(controller.includes('asNumbers(assignments, "general")'));
    assert.ok(controller.includes('asNumbers(assignments, "market_research")'));
    assert.ok(settings.includes("getWorkspaceMembers"));
});

test("market research lookup requests only columns available in production", () => {
    const controller = readFileSync(new URL("../src/controllers/marketResearchController.ts", import.meta.url), "utf8");
    const lookup = controller.slice(controller.indexOf("async lookup"), controller.indexOf("async getAll"));
    assert.ok(lookup.includes('research_data'));
    assert.ok(!lookup.includes('market_research_links'));
});

test("onboarding link history is server-paginated and supports authenticated deletion", () => {
    const controller = readFileSync(new URL("../src/controllers/clientOnboardingController.ts", import.meta.url), "utf8");
    const routes = readFileSync(new URL("../src/routes/clientOnboardingRoutes.ts", import.meta.url), "utf8");
    const clients = readFileSync(new URL("../../src/components/Clientes.tsx", import.meta.url), "utf8");
    assert.ok(controller.includes('.range(from, to)'));
    assert.ok(controller.includes('async deleteForm'));
    assert.ok(routes.includes('router.delete("/forms/:id", authenticateUser'));
    assert.ok(clients.includes('onboardingPageSize = 5'));
});
