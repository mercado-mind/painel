import axios from "axios";
import { redis } from "../config/redis";
import { QUEUE_NAMESPACE } from "../queues/queueNames";
import { clickUpCommentRateLimiter } from "./clickupCommentRuntime";
import { ensureCommentWebhookEvents, SetupResult, WebhookInfo, WebhookSetupApi } from "./clickupWebhookCommentSetup";

function headers() {
    const key = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim() || "";
    return { Authorization: key, "Content-Type": "application/json" };
}

const api: WebhookSetupApi = {
    async listWebhooks() {
        const teams = (await axios.get("https://api.clickup.com/api/v2/team", { headers: headers(), timeout: 15_000 })).data?.teams || [];
        const webhooks: WebhookInfo[] = [];
        for (const team of teams) {
            const response = await axios.get(`https://api.clickup.com/api/v2/team/${team.id}/webhook`, { headers: headers(), timeout: 15_000 });
            for (const webhook of response.data?.webhooks || []) {
                webhooks.push({
                    id: String(webhook.id),
                    endpoint: String(webhook.endpoint || ""),
                    events: Array.isArray(webhook.events) ? webhook.events.map(String) : [],
                    status: webhook.health?.status ?? null,
                });
            }
        }
        return webhooks;
    },
    async updateWebhook(webhook, events) {
        await axios.put(`https://api.clickup.com/api/v2/webhook/${encodeURIComponent(webhook.id)}`, {
            endpoint: webhook.endpoint,
            events,
            // Mantém o estado atual; o ClickUp exige o campo no PUT.
            status: webhook.status === "suspended" ? "suspended" : "active",
        }, { headers: headers(), timeout: 15_000 });
    },
};

export function runCommentWebhookSetup(options: { forceDryRun?: boolean } = {}): Promise<SetupResult> {
    return ensureCommentWebhookEvents({
        api,
        lock: {
            tryAcquire: async (key, ttl) => (await redis.set(key, "1", "EX", ttl, "NX")) === "OK",
            release: async (key) => { await redis.del(key); },
        },
        limiter: clickUpCommentRateLimiter,
        env: process.env,
        log: (message) => console.log(message),
        namespace: QUEUE_NAMESPACE,
    }, options);
}

/** Dispara no boot sem bloquear nem derrubar o processo. */
export function scheduleCommentWebhookSetupOnBoot(): void {
    setTimeout(() => {
        void runCommentWebhookSetup().catch(() => undefined);
    }, 5_000).unref?.();
}
