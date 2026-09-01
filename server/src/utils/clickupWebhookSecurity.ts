import { createHmac, timingSafeEqual } from "node:crypto";
import { Request } from "express";

type RequestWithRawBody = Request & { rawBody?: Buffer };

export function isValidClickUpWebhook(req: Request): boolean {
    const secret = process.env.CLICKUP_WEBHOOK_SECRET?.trim();
    if (!secret) return true;

    const signature = req.header("x-signature")?.trim();
    const rawBody = (req as RequestWithRawBody).rawBody;
    if (!signature || !rawBody) return false;

    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    const receivedBuffer = Buffer.from(signature, "utf8");
    const expectedBuffer = Buffer.from(expected, "utf8");
    return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}
