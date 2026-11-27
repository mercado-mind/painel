import { Router } from "express";
import crypto from "crypto";
import { MarketResearchController } from "../controllers/marketResearchController";
import { AsaasController } from "../controllers/asaasController";
import { ContractsService } from "../services/contractsService";
import { HotmartWebhookController } from "../controllers/hotmartWebhookController";
import { ClickUpWebhookController } from "../controllers/clickupWebhookController";
import { EmailService } from "../services/emailService";
import { HublaExtensionService } from "../services/hublaExtensionService";
import { sameSecret } from "../services/hublaRules";

const router = Router();
const marketController = new MarketResearchController();
const asaasController = new AsaasController();
const hotmartWebhookController = new HotmartWebhookController();
const clickupWebhookController = new ClickUpWebhookController();

const KIWIFY_SUPABASE_URL =
  process.env.KIWIFY_SUPABASE_URL ||
  "https://xixiqxoxrhgmwarczrfb.supabase.co";

const KIWIFY_SUPABASE_PUBLISHABLE_KEY =
  process.env.KIWIFY_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_-p5oTGFBqJCEqIv7gDzVPQ_8rXQAK84";

// Rotas de Callback Públicas (Sem autenticação - Uso Interno)
router.post("/callback", (req, res) => marketController.receiveMarketResearch(req, res));
router.post("/pricing-callback", (req, res) => marketController.receivePricing(req, res));
router.post("/asaas-checkout", (req, res) => asaasController.handleWebhook(req, res));
// Central · Contratos: cobranças do Asaas (somente grava no painel; nunca escreve no Asaas).
// Configurar no Asaas (Integrações › Webhooks): URL /api/webhooks/asaas-contratos e o mesmo token de ASAAS_CONTRACTS_WEBHOOK_TOKEN.
const sameToken = (received: unknown, expected: string) => {
  const a = Buffer.from(String(received || "")), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
router.post("/asaas-contratos", async (req, res) => {
  const expected = process.env.ASAAS_CONTRACTS_WEBHOOK_TOKEN?.trim();
  if (!expected || !sameToken(req.headers["asaas-access-token"], expected)) return res.status(401).json({ error: "token inválido" });
  try {
    return res.json(await ContractsService.handleAsaasWebhook(req.body));
  } catch (error: any) {
    console.error("[Contracts] Falha no webhook do Asaas:", error?.message || error);
    return res.status(500).json({ error: "falha ao gravar" });
  }
});
// Hubla → extensão MindX. Configurar na Hubla (Integrações › Webhooks) com esta URL e o token do webhook em HUBLA_WEBHOOK_TOKEN.
// Eventos: invoice.payment_succeeded (libera), invoice.refunded e invoice.status_updated (estorno/contestação desativam).
router.post("/hubla-callback", async (req, res) => {
  const expected = process.env.HUBLA_WEBHOOK_TOKEN?.trim();
  if (!expected) {
    console.error("[Hubla] HUBLA_WEBHOOK_TOKEN não configurado; webhook recusado.");
    return res.status(503).json({ error: "webhook não configurado" });
  }
  if (!sameSecret(req.headers["x-hubla-token"], expected, crypto.timingSafeEqual)) {
    return res.status(401).json({ error: "token inválido" });
  }
  try {
    const header = (name: string) => { const v = req.headers[name]; return typeof v === "string" ? v.trim() : null; };
    // Cadência por trilha: compra paga de curso ou comunidade tira o lead da trilha (não muda a resposta do webhook).
    if (String(req.headers["x-hubla-sandbox"] || "").toLowerCase() !== "true") await import("../services/sdrTrilhasRunner").then(async (m) => { const { parseHublaEvent } = await import("../services/hublaRules"); console.log("[SDR-TRILHAS] Hubla:", await m.registrarCompraHubla(parseHublaEvent(req.body))); }).catch((e) => console.error("[SDR-TRILHAS] Hubla:", e?.message || e));
    return res.json(await HublaExtensionService.handleWebhook(req.body, {
      sandbox: header("x-hubla-sandbox")?.toLowerCase() === "true",
      production: process.env.VERCEL_ENV === "production" || (!process.env.VERCEL_ENV && process.env.NODE_ENV === "production"),
      idempotencyKey: header("x-hubla-idempotency"),
    }));
  } catch (error: any) {
    console.error("[Hubla] Falha no webhook:", error?.message || error);
    return res.status(500).json({ error: "falha ao gravar" });
  }
});
router.post("/hotmart-callback", (req, res) => hotmartWebhookController.handleWebhook(req, res));
router.post("/clickup-callback", (req, res) => clickupWebhookController.handleWebhook(req, res));

function getKiwifyWelcomeTemplate(
  name: string,
  planName: string,
  planShort: string,
  accessUrl: string
) {
  const firstName = name?.trim()?.split(" ")[0] || "Minder";

  return `
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin:0;padding:0;background:#f3f6f9;font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#263445;">
        <div style="width:100%;padding:40px 15px;box-sizing:border-box;">
          <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 10px 35px rgba(15,23,42,0.08);border:1px solid #e8edf2;">
            <div style="background:#0b1726;padding:38px 35px;text-align:center;">
              <div style="font-size:12px;font-weight:700;letter-spacing:3px;color:#93a4b8;margin-bottom:10px;">MERCADO MIND</div>
              <div style="font-size:27px;line-height:1.25;font-weight:800;color:#ffffff;">Seu acesso está liberado.</div>
              <div style="margin-top:12px;font-size:15px;color:#cbd5e1;">Bem-vindo ao ${planName}</div>
            </div>

            <div style="padding:42px 38px;">
              <p style="margin:0 0 20px;font-size:17px;line-height:1.65;color:#263445;">Olá, <strong>${firstName}</strong>!</p>
              <p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#475569;">
                Seu pagamento foi confirmado e sua entrada no <strong style="color:#0b1726;">${planName}</strong> está oficialmente liberada.
              </p>
              <p style="margin:0 0 30px;font-size:16px;line-height:1.75;color:#475569;">
                A partir de agora, você passa a fazer parte do ecossistema Mercado Mind e poderá acompanhar conteúdos, encontros, orientações e discussões desenvolvidas para ajudar você a tomar decisões melhores dentro do Mercado Livre.
              </p>

              <div style="background:#f7f9fb;border:1px solid #e3e8ee;border-radius:14px;padding:26px;margin:0 0 30px;">
                <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:1.5px;color:#64748b;margin-bottom:8px;">SEU ACESSO</div>
                <div style="font-size:21px;font-weight:800;color:#0b1726;margin-bottom:10px;">${planName}</div>
                <p style="margin:0;color:#64748b;font-size:14px;line-height:1.6;">Entre pelo WhatsApp utilizando o botão abaixo e comece sua jornada com a Mercado Mind.</p>
                <div style="text-align:center;margin-top:24px;">
                  <a href="${accessUrl}" style="display:block;background:#0b1726;color:#ffffff;padding:16px 24px;border-radius:9px;text-decoration:none;font-size:15px;font-weight:700;letter-spacing:0.2px;">ENTRAR NO ${planShort.toUpperCase()}</a>
                </div>
              </div>

              <div style="border-left:3px solid #0b1726;padding:4px 0 4px 18px;margin-bottom:30px;">
                <div style="font-size:15px;font-weight:700;color:#0b1726;margin-bottom:5px;">O que fazer agora?</div>
                <div style="font-size:14px;line-height:1.65;color:#64748b;">Acesse o WhatsApp pelo botão acima. A partir dali, nossa equipe orientará os próximos passos.</div>
              </div>

              <p style="margin:0;font-size:15px;line-height:1.7;color:#475569;">Nos vemos lá dentro.<br><strong style="color:#0b1726;">Equipe Mercado Mind</strong></p>
            </div>

            <div style="background:#f7f9fb;border-top:1px solid #e8edf2;padding:24px 35px;text-align:center;">
              <div style="font-size:11px;font-weight:700;letter-spacing:2px;color:#94a3b8;margin-bottom:7px;">MERCADO MIND</div>
              <div style="font-size:12px;color:#94a3b8;line-height:1.6;">Este e-mail contém seu acesso oficial ao ${planName}.<br>Guarde-o para consultas futuras.</div>
            </div>
          </div>
        </div>
      </body>
    </html>
  `;
}

async function validateKiwifyEmailRequest(
  orderId: string,
  email: string,
  type: "init" | "club",
  accessUrl: string
) {
  let token = "";

  try {
    const parsed = new URL(accessUrl);
    token = parsed.searchParams.get("token") || "";
  } catch {
    return false;
  }

  if (!token) return false;

  try {
    const response = await fetch(
      `${KIWIFY_SUPABASE_URL}/rest/v1/rpc/validate_kiwify_email_bridge`,
      {
        method: "POST",
        headers: {
          apikey: KIWIFY_SUPABASE_PUBLISHABLE_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_order_id: orderId,
          p_email: email,
          p_access_type: type,
          p_tracking_token: token,
        }),
      }
    );

    if (!response.ok) {
      console.error(
        `[KiwifyEmail] Falha na validação RPC: status=${response.status}`
      );
      return false;
    }

    const valid = await response.json();
    return valid === true;
  } catch (error) {
    console.error("[KiwifyEmail] Erro ao validar solicitação:", error);
    return false;
  }
}

// Kiwify -> EmailService em produção.
// A chamada só é aceita quando order, e-mail, produto e token de acesso
// correspondem a um onboarding que está exatamente no estado "enviando".
router.post("/kiwify-email", async (req, res) => {
  try {
    const { type, email, name, whatsappUrl, orderId } = req.body || {};

    if (type !== "init" && type !== "club") {
      return res.status(400).json({ success: false, error: "type deve ser init ou club" });
    }

    if (typeof email !== "string" || !email.trim() || !email.includes("@")) {
      return res.status(400).json({ success: false, error: "email válido é obrigatório" });
    }

    if (typeof orderId !== "string" || !orderId.trim()) {
      return res.status(400).json({ success: false, error: "orderId é obrigatório" });
    }

    if (typeof whatsappUrl !== "string" || !whatsappUrl.startsWith("https://")) {
      return res.status(400).json({ success: false, error: "whatsappUrl válido é obrigatório" });
    }

    const authorized = await validateKiwifyEmailRequest(
      orderId.trim(),
      email.trim(),
      type,
      whatsappUrl.trim()
    );

    if (!authorized) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const customerName = typeof name === "string" && name.trim()
      ? name.trim()
      : normalizedEmail.split("@")[0];
    const planName = type === "init" ? "Mercado Mind Init" : "Mercado Mind Club";
    const planShort = type === "init" ? "Init" : "Club";

    const result = await EmailService.sendEmail({
      to: normalizedEmail,
      subject: `Seu acesso ao ${planName} está liberado 🚀`,
      html: getKiwifyWelcomeTemplate(customerName, planName, planShort, whatsappUrl.trim()),
    });

    if (!result.success) {
      console.error("[KiwifyEmail] Falha no EmailService:", result.error);
      return res.status(502).json({ success: false, sent: false, error: "Falha ao enviar e-mail", provider: "resend" });
    }

    return res.status(200).json({
      success: true,
      sent: true,
      type,
      orderId: orderId.trim(),
      messageId: result.data?.id || null,
    });
  } catch (error) {
    console.error("[KiwifyEmail] Erro inesperado:", error);
    return res.status(500).json({ success: false, sent: false, error: "Internal Server Error" });
  }
});

function validateKiwifyInternalRequest(req: any) {
  const expectedSecret = process.env.EMAIL_SERVICE_SECRET;
  const receivedSecret = req.headers["x-email-service-secret"];
  const vercelEnv = process.env.VERCEL_ENV;
  const isLocal = process.env.NODE_ENV !== "production" && !vercelEnv;
  const isPreview = vercelEnv === "preview";

  if (expectedSecret) {
    return typeof receivedSecret === "string" && receivedSecret === expectedSecret;
  }

  return isPreview || isLocal;
}

// Consulta o status de entrega no Resend sem expor corpo ou destinatário.
router.post("/kiwify-email-status", async (req, res) => {
  try {
    if (!validateKiwifyInternalRequest(req)) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    const resendApiKey = process.env.RESEND_APIKEY;
    if (!resendApiKey) {
      return res.status(503).json({ success: false, error: "Resend não configurado" });
    }

    const rawIds: unknown[] = Array.isArray(req.body?.messageIds)
      ? req.body.messageIds
      : req.body?.messageId
        ? [req.body.messageId]
        : [];
    const messageIds = [...new Set(
      rawIds
        .filter((value: unknown): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean)
    )].slice(0, 50);

    if (messageIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: "messageId ou messageIds é obrigatório"
      });
    }

    const statuses: Array<{
      messageId: string;
      ok: boolean;
      lastEvent?: string | null;
      createdAt?: string | null;
      status?: number;
    }> = [];

    for (const messageId of messageIds) {
      try {
        const response = await fetch(
          `https://api.resend.com/emails/${encodeURIComponent(messageId)}`,
          { headers: { Authorization: `Bearer ${resendApiKey}` } }
        );
        const data: any = await response.json();

        if (!response.ok) {
          statuses.push({ messageId, ok: false, status: response.status });
          continue;
        }

        statuses.push({
          messageId,
          ok: true,
          lastEvent: typeof data?.last_event === "string" ? data.last_event : null,
          createdAt: typeof data?.created_at === "string" ? data.created_at : null
        });
      } catch (error) {
        console.error(`[KiwifyEmailStatus] Falha messageId=${messageId}`, error);
        statuses.push({ messageId, ok: false });
      }
    }

    return res.status(200).json({ success: true, statuses });
  } catch (error) {
    console.error("[KiwifyEmailStatus] Erro inesperado:", error);
    return res.status(500).json({ success: false, error: "Internal Server Error" });
  }
});

export default router;
