import { Router } from "express";
import { createClient } from "@supabase/supabase-js";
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
    const expectedSecret = process.env.EMAIL_SERVICE_SECRET;
    const receivedSecret = req.headers["x-email-service-secret"];
    const vercelEnv = process.env.VERCEL_ENV;
    const isLocal = process.env.NODE_ENV !== "production" && !vercelEnv;
    const isPreview = vercelEnv === "preview";

    if (expectedSecret) {
      if (
        typeof receivedSecret !== "string" ||
        receivedSecret !== expectedSecret
      ) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized"
        });
      }
    } else if (!isPreview && !isLocal) {
      console.error(
        "[KiwifyEmail] EMAIL_SERVICE_SECRET ausente fora de Preview"
      );

      return res.status(503).json({
        success: false,
        error: "Servico de email nao configurado"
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
// ONE-TIME SETUP: RESEND DELIVERY WEBHOOK
// Preview only. Remove after configuration.
// =====================================================

router.get("/kiwify-resend-webhook-setup", async (_req, res) => {
  try {
    if (process.env.VERCEL_ENV !== "preview") {
      return res.status(404).json({ success: false });
    }

    const resendApiKey = process.env.RESEND_APIKEY;
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!resendApiKey || !supabaseUrl || !serviceRole) {
      return res.status(500).json({
        success: false,
        error: "Variaveis necessarias ausentes"
      });
    }

    const endpoint =
      "https://xixiqxoxrhgmwarczrfb.supabase.co/functions/v1/resend-status-webhook";

    const listResponse = await fetch("https://api.resend.com/webhooks", {
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
      },
    });

    const listData: any = await listResponse.json();

    if (!listResponse.ok) {
      return res.status(502).json({
        success: false,
        error: "Falha ao listar webhooks Resend"
      });
    }

    const existing = Array.isArray(listData?.data)
      ? listData.data.find((item: any) => item.endpoint === endpoint)
      : null;

    let webhook: any = null;

    if (existing?.id) {
      const getResponse = await fetch(
        `https://api.resend.com/webhooks/${existing.id}`,
        {
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
          },
        }
      );

      webhook = await getResponse.json();

      if (!getResponse.ok) {
        return res.status(502).json({
          success: false,
          error: "Falha ao consultar webhook Resend"
        });
      }
    } else {
      const createResponse = await fetch("https://api.resend.com/webhooks", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          endpoint,
          events: [
            "email.sent",
            "email.delivered",
            "email.bounced",
            "email.complained"
          ],
        }),
      });

      webhook = await createResponse.json();

      if (!createResponse.ok) {
        console.error("[ResendWebhookSetup]", webhook);
        return res.status(502).json({
          success: false,
          error: "Falha ao criar webhook Resend"
        });
      }
    }

    if (!webhook?.id || !webhook?.signing_secret) {
      return res.status(502).json({
        success: false,
        error: "Resend nao retornou signing_secret"
      });
    }

    const supabase = createClient(supabaseUrl, serviceRole, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { error: settingsError } = await supabase
      .from("kiwify_integration_settings")
      .upsert([
        {
          key: "resend_webhook_id",
          value: webhook.id,
          atualizado_em: new Date().toISOString(),
        },
        {
          key: "resend_webhook_secret",
          value: webhook.signing_secret,
          atualizado_em: new Date().toISOString(),
        },
      ], { onConflict: "key" });

    if (settingsError) {
      throw settingsError;
    }

    return res.status(200).json({
      success: true,
      configured: true,
      webhookId: webhook.id,
      endpoint,
    });
  } catch (error) {
    console.error("[ResendWebhookSetup]", error);

    return res.status(500).json({
      success: false,
      error: "Internal Server Error"
    });
  }
});

export default router;
