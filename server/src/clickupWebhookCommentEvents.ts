/**
 * Inscreve o webhook existente do painel nos eventos de comentário do ClickUp
 * (taskCommentPosted e taskCommentUpdated), preservando os eventos atuais.
 *
 * Uso (precisa de CHAVE_CLICKUP no ambiente; nada é impresso além de ids/eventos):
 *   npx tsx src/clickupWebhookCommentEvents.ts            # só mostra o que faria
 *   npx tsx src/clickupWebhookCommentEvents.ts --apply    # aplica
 * Opcional: CLICKUP_WEBHOOK_ID=<id> para escolher o webhook quando houver mais de um.
 */
import axios from "axios";

const COMMENT_EVENTS = ["taskCommentPosted", "taskCommentUpdated"];
const apply = process.argv.includes("--apply");

async function main() {
    const key = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim();
    if (!key) throw new Error("Defina CHAVE_CLICKUP no ambiente.");
    const headers = { Authorization: key, "Content-Type": "application/json" };
    const teams = (await axios.get("https://api.clickup.com/api/v2/team", { headers })).data?.teams || [];
    const webhooks: any[] = [];
    for (const team of teams) {
        const response = await axios.get(`https://api.clickup.com/api/v2/team/${team.id}/webhook`, { headers });
        webhooks.push(...(response.data?.webhooks || []));
    }
    const wanted = process.env.CLICKUP_WEBHOOK_ID?.trim();
    const candidates = webhooks.filter((webhook) => wanted
        ? String(webhook.id) === wanted
        : String(webhook.endpoint || "").includes("/api/clickup/webhook"));
    if (candidates.length !== 1) {
        console.log("Webhooks encontrados:", webhooks.map((webhook) => ({ id: webhook.id, endpoint: webhook.endpoint, events: webhook.events })));
        throw new Error(`Esperava 1 webhook do painel, encontrei ${candidates.length}. Use CLICKUP_WEBHOOK_ID.`);
    }
    const webhook = candidates[0];
    const current: string[] = Array.isArray(webhook.events) ? webhook.events : [];
    if (current.includes("*")) {
        console.log(`Webhook ${webhook.id} já recebe todos os eventos ("*"). Nada a fazer.`);
        return;
    }
    const events = [...new Set([...current, ...COMMENT_EVENTS])];
    console.log(`Webhook ${webhook.id} (${webhook.endpoint})`);
    console.log("Eventos atuais:", current.join(", "));
    console.log("Eventos novos :", events.join(", "));
    if (events.length === current.length) {
        console.log("Já inscrito nos eventos de comentário.");
        return;
    }
    if (!apply) {
        console.log("Simulação. Rode com --apply para aplicar.");
        return;
    }
    await axios.put(`https://api.clickup.com/api/v2/webhook/${webhook.id}`, {
        endpoint: webhook.endpoint,
        events,
        status: "active",
    }, { headers });
    console.log("Webhook atualizado.");
}

main().catch((error) => {
    console.error("Falha:", error?.response?.status || "", error?.message || error);
    process.exit(1);
});
