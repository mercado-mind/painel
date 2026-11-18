/**
 * Webhook da Hubla → acesso à extensão MindX (tabela mindx_extension_access).
 * Só a extensão: não cria login no painel e não toca em user_roles. Reembolso/estorno/contestação só desativam.
 */
import { supabase } from "../config/supabase";
import {
    DEFAULT_HUBLA_EXTENSION_PRODUCT_IDS,
    applyAgainstExisting,
    decideHublaEvent,
    parseHublaEvent,
    type ExistingAccess,
    type HublaDelivery,
} from "./hublaRules";

export function hublaExtensionProductIds(): string[] {
    const fromEnv = (process.env.HUBLA_EXTENSION_PRODUCT_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
    return fromEnv.length ? fromEnv : DEFAULT_HUBLA_EXTENSION_PRODUCT_IDS;
}

type Outcome = "liberado" | "desativado" | "ignorado" | "erro";

type DeliveryInfo = HublaDelivery & { idempotencyKey: string | null };

async function logEvent(e: ReturnType<typeof parseHublaEvent>, outcome: Outcome, detail: string, payload: unknown, d: DeliveryInfo) {
    const { error } = await supabase.from("hubla_webhook_events").insert({
        idempotency_key: d.idempotencyKey,
        sandbox: d.sandbox,
        event_type: e.type || null,
        invoice_id: e.invoiceId,
        invoice_status: e.status,
        email: e.email,
        product_ids: e.productIds,
        outcome,
        detail,
        payload,
    });
    if (error) console.error("[Hubla] Falha ao registrar evento:", error.message);
}

export const HublaExtensionService = {
    async handleWebhook(body: unknown, delivery: DeliveryInfo): Promise<{ outcome: Outcome; detail: string }> {
        const e = parseHublaEvent(body);
        try {
            let decision = decideHublaEvent(e, hublaExtensionProductIds(), delivery);
            if (decision.action === "ignore") {
                await logEvent(e, "ignorado", decision.reason, body, delivery);
                return { outcome: "ignorado", detail: decision.reason };
            }

            const { data: existing, error: readError } = await supabase
                .from("mindx_extension_access")
                .select("active, hubla_invoice_id, last_event_at")
                .eq("email", e.email!)
                .maybeSingle();
            if (readError) throw readError;

            decision = applyAgainstExisting(decision, e, (existing as ExistingAccess) ?? null);
            if (decision.action === "ignore") {
                await logEvent(e, "ignorado", decision.reason, body, delivery);
                return { outcome: "ignorado", detail: decision.reason };
            }

            const now = new Date().toISOString();
            const common = {
                email: e.email!,
                source: "hubla",
                hubla_invoice_id: e.invoiceId,
                hubla_product_ids: e.productIds,
                last_event_type: decision.reason,
                last_event_at: e.eventAt || now,
                updated_at: now,
            };
            const row: Record<string, unknown> = decision.action === "grant"
                ? { ...common, active: true, granted_at: now, revoked_at: null, ...(e.name ? { name: e.name } : {}), ...(e.phone ? { phone: e.phone } : {}) }
                : { ...common, active: false, revoked_at: now };

            const { error: writeError } = await supabase.from("mindx_extension_access").upsert(row, { onConflict: "email" });
            if (writeError) throw writeError;

            const outcome: Outcome = decision.action === "grant" ? "liberado" : "desativado";
            await logEvent(e, outcome, decision.reason, body, delivery);
            console.log(`[Hubla] Extensão ${outcome} para ${e.email!.split("@")[0]}@... (${decision.reason})`);
            return { outcome, detail: decision.reason };
        } catch (error: any) {
            const detail = error?.message || String(error);
            await logEvent(e, "erro", detail, body, delivery);
            throw error;
        }
    },
};
