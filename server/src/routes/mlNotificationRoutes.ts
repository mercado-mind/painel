import express, { Router } from "express";
import { isMLNotification, MLNotification } from "../services/mlNotificationInbox";

export function createMLNotificationRouter(
    persist: (payload: MLNotification) => Promise<void>,
    getApplicationIds = () => process.env.ML_NOTIFICATION_APP_IDS || process.env.ML_CLIENT_ID || "",
) {
    const router = Router();
    router.get("/", (_req, res) => res.json({ status: "online", method: "POST" }));
    router.post("/", express.json({ limit: "32kb" }), async (req, res) => {
        const applicationIds = getApplicationIds().split(",").map(id => id.trim()).filter(Boolean);
        if (!applicationIds.length) {
            return res.status(503).json({ error: "Notification application IDs not configured" });
        }
        if (!isMLNotification(req.body)) {
            return res.status(400).json({ error: "Invalid Mercado Livre notification" });
        }
        if (!applicationIds.includes(String(req.body.application_id))) {
            return res.status(403).json({ error: "Unexpected application_id" });
        }
        try {
            // Acknowledge only after durable storage, including duplicate deliveries.
            await persist(req.body);
            return res.status(200).json({ received: true });
        } catch {
            console.error("[MLNotifications] Could not persist notification");
            return res.status(503).json({ error: "Notification storage unavailable" });
        }
    });
    router.use((error: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
        if (error.type === "entity.too.large") return res.status(413).json({ error: "Payload too large" });
        if (error.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
        next(error);
    });
    return router;
}
