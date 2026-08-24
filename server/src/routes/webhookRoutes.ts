import { Router } from "express";
import { MarketResearchController } from "../controllers/marketResearchController";
import { AsaasController } from "../controllers/asaasController";
import { HotmartWebhookController } from "../controllers/hotmartWebhookController";
import { ClickUpWebhookController } from "../controllers/clickupWebhookController";
import { EmailService } from "../services/emailService";

const router = Router();

const marketController = new MarketResearchController();
const asaasController = new AsaasController();
const hotmartWebhookController = new HotmartWebhookController();
const clickupWebhookController = new ClickUpWebhookController();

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

router.post("/callback", (req, res) =>
  marketController.receiveMarketResearch(req, res)
);

router.post("/pricing-callback", (req, res) =>
  marketController.receivePricing(req, res)
);

router.post("/asaas-checkout", (req, res) =>
  asaasController.handleWebhook(req, res)
);

router.post("/hotmart-callback", (req, res) =>
  hotmartWebhookController.handleWebhook(req, res)
);

router.post("/clickup-callback", (req, res) =>
  clickupWebhookController.handleWebhook(req, res)
);

// =====================================================
// KIWIFY -> EMAIL SERVICE
// =====================================================

router.post("/kiwify-email", async (req, res) => {
  try {
    if (!validateKiwifyInternalRequest(req)) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized"
      });
    }

    const {
      type,
      email,
      name,
      whatsappUrl,
      orderId
    } = req.body || {};

    if (type !== "init" && type !== "club") {
      return res.status(400).json({
        success: false,
        error: "type deve ser init ou club"
      });
    }

    if (typeof email !== "string" || !email.trim() || !email.includes("@")) {
      return res.status(400).json({
        success: false,
        error: "email valido e obrigatorio"
      });
    }

    if (
      typeof whatsappUrl !== "string" ||
      !whatsappUrl.trim().startsWith("https://")
    ) {
      return res.status(400).json({
        success: false,
        error: "whatsappUrl valido e obrigatorio"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const customerName =
      typeof name === "string" && name.trim()
        ? name.trim()
        : normalizedEmail.split("@")[0];

    console.log(
      `[KiwifyEmail] Processando ${type} | order=${orderId || "sem-order"}`
    );

    const result =
      type === "init"
        ? await EmailService.sendKiwifyInitWelcome(
            normalizedEmail,
            customerName,
            whatsappUrl.trim()
          )
        : await EmailService.sendKiwifyClubWelcome(
            normalizedEmail,
            customerName,
            whatsappUrl.trim()
          );

    if (!result.success) {
      console.error("[KiwifyEmail] Falha no EmailService:", result.error);

      return res.status(502).json({
        success: false,
        sent: false,
        error: "Falha ao enviar e-mail",
        provider: "resend"
      });
    }

    console.log(
      `[KiwifyEmail] Enviado com sucesso | type=${type} | order=${orderId || "sem-order"}`
    );

    return res.status(200).json({
      success: true,
      sent: true,
      type,
      orderId: orderId || null,
      messageId: result.data?.id || null
    });
  } catch (error) {
    console.error("[KiwifyEmail] Erro inesperado:", error);

    return res.status(500).json({
      success: false,
      sent: false,
      error: "Internal Server Error"
    });
  }
});

// =====================================================
// KIWIFY -> RESEND DELIVERY STATUS
// Usa a mesma RESEND_APIKEY do EmailService.
// Retorna apenas metadados de status; não expõe corpo/destinatário.
// =====================================================

router.post("/kiwify-email-status", async (req, res) => {
  try {
    if (!validateKiwifyInternalRequest(req)) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized"
      });
    }

    const resendApiKey = process.env.RESEND_APIKEY;

    if (!resendApiKey) {
      return res.status(503).json({
        success: false,
        error: "Resend nao configurado"
      });
    }

    const rawIds: unknown[] = Array.isArray(req.body?.messageIds)
      ? req.body.messageIds
      : req.body?.messageId
        ? [req.body.messageId]
        : [];

    const messageIds: string[] = [
      ...new Set(
        rawIds
          .filter((value: unknown): value is string => typeof value === "string")
          .map((value) => value.trim())
          .filter(Boolean)
      )
    ].slice(0, 50);

    if (messageIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: "messageId ou messageIds e obrigatorio"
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
          {
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
            },
          }
        );

        const data: any = await response.json();

        if (!response.ok) {
          statuses.push({
            messageId,
            ok: false,
            status: response.status,
          });
          continue;
        }

        statuses.push({
          messageId,
          ok: true,
          lastEvent:
            typeof data?.last_event === "string"
              ? data.last_event
              : null,
          createdAt:
            typeof data?.created_at === "string"
              ? data.created_at
              : null,
        });
      } catch (error) {
        console.error(
          `[KiwifyEmailStatus] Falha messageId=${messageId}`,
          error
        );

        statuses.push({
          messageId,
          ok: false,
        });
      }
    }

    return res.status(200).json({
      success: true,
      statuses,
    });
  } catch (error) {
    console.error("[KiwifyEmailStatus] Erro inesperado:", error);

    return res.status(500).json({
      success: false,
      error: "Internal Server Error"
    });
  }
});

export default router;
