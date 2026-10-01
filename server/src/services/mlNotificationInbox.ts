export interface MLNotification {
    _id?: string;
    id?: string;
    resource: string;
    user_id: string | number;
    topic: string;
    application_id: string | number;
    received: string;
    sent?: string;
    attempts?: number;
    [key: string]: unknown;
}

const identifier = (value: unknown): boolean =>
    (typeof value === "string" && /^[1-9]\d{0,29}$/.test(value)) ||
    (typeof value === "number" && Number.isSafeInteger(value) && value > 0);

export function isMLNotification(value: unknown): value is MLNotification {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const p = value as Record<string, unknown>;
    const date = (v: unknown) => typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v));
    return identifier(p.user_id) && identifier(p.application_id) &&
        typeof p.topic === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(p.topic) &&
        typeof p.resource === "string" && p.resource.length <= 2048 &&
        /^\/[a-zA-Z0-9]/.test(p.resource) && !/[\\\s#]/.test(p.resource) &&
        date(p.received) && (p.sent === undefined || date(p.sent)) &&
        [p._id, p.id].every(v => v === undefined || (typeof v === "string" && v.length > 0 && v.length <= 200)) &&
        (p.attempts === undefined || (typeof p.attempts === "number" && Number.isSafeInteger(p.attempts) && p.attempts >= 0));
}

import { createHash } from "node:crypto";

export function notificationKey(p: MLNotification): string {
    // Retry timestamps and attempt counters must not create another event.
    const identity = p._id || p.id;
    return createHash("sha256").update(JSON.stringify(identity
        ? [String(p.application_id), String(p.user_id), identity]
        : [String(p.application_id), String(p.user_id), p.topic, p.resource, p.received]
    )).digest("hex");
}

// Dependency injection keeps HTTP tests independent of production credentials.
export function createMLNotificationStore(db: any) {
    return async (payload: MLNotification): Promise<void> => {
        const { error } = await db.from("ml_notification_inbox").upsert({
            dedup_key: notificationKey(payload),
            notification_id: payload._id || payload.id || null,
            application_id: String(payload.application_id),
            seller_id: String(payload.user_id),
            topic: payload.topic,
            resource: payload.resource,
            payload,
        }, { onConflict: "dedup_key", ignoreDuplicates: true }).abortSignal(AbortSignal.timeout(4000));
        if (error) throw new Error("ML notification persistence failed");
    };
}
