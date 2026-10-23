/**
 * Diagnóstico (somente leitura) dos eventos de comentário no webhook do ClickUp.
 * A configuração real é automática no boot dos workers
 * (ver services/clickupWebhookCommentSetup.ts e docs/arquitetura-v1/clickup-comentarios.md).
 *
 *   npx tsx src/clickupWebhookCommentEvents.ts
 */
import "./config/env";
import { runCommentWebhookSetup } from "./services/clickupWebhookCommentSetupRuntime";
import { redis } from "./config/redis";

runCommentWebhookSetup({ forceDryRun: true })
    .then((result) => console.log("Resultado:", result.outcome))
    .finally(() => redis.quit().catch(() => undefined));
