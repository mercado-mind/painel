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

// =====================================================
// ROTAS EXISTENTES
// =====================================================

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
//
// Homologacao / Preview:
// - o deployment ja e protegido pela Vercel;
// - o Supabase entra usando Protection Bypass for Automation;
// - EMAIL_SERVICE_SECRET e opcional enquanto testamos.
//
// Producao:
// - EMAIL_SERVICE_SECRET passa a ser obrigatorio.
// =====================================================

router.post("/kiwify-email", async (req, res) => {
  try {
    const expectedSecret = process.env.EMAIL_SERVICE_SECRET;
    const receivedSecret = req.headers["x-email-service-secret"];
    const vercelEnv = process.env.VERCEL_ENV;
    const isLocal = process.env.NODE_ENV !== "production" && !vercelEnv;
    const isPreview = vercelEnv === "preview";

    // Se o secret estiver configurado, sempre validamos.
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
      // Nunca deixa essa rota aberta em producao.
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

export default router;
