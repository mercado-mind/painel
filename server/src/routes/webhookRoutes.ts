import { Router } from "express";
import { MarketResearchController } from "../controllers/marketResearchController";
import { AsaasController } from "../controllers/asaasController";
import { HotmartWebhookController } from "../controllers/hotmartWebhookController";
import { ClickUpWebhookController } from "../controllers/clickupWebhookController";
import { EmailService } from "../services/emailService";

const router = Router();

const marketController =
  new MarketResearchController();

const asaasController =
  new AsaasController();

const hotmartWebhookController =
  new HotmartWebhookController();

const clickupWebhookController =
  new ClickUpWebhookController();


// =====================================================
// ROTAS EXISTENTES
// =====================================================

router.post(
  "/callback",
  (req, res) =>
    marketController.receiveMarketResearch(req, res)
);

router.post(
  "/pricing-callback",
  (req, res) =>
    marketController.receivePricing(req, res)
);

router.post(
  "/asaas-checkout",
  (req, res) =>
    asaasController.handleWebhook(req, res)
);

router.post(
  "/hotmart-callback",
  (req, res) =>
    hotmartWebhookController.handleWebhook(req, res)
);

router.post(
  "/clickup-callback",
  (req, res) =>
    clickupWebhookController.handleWebhook(req, res)
);


// =====================================================
// KIWIFY → EMAIL SERVICE
// =====================================================

router.post(
  "/kiwify-email",
  async (req, res) => {
    try {

      // ---------------------------------------------
      // Segurança da comunicação Supabase → Painel
      // ---------------------------------------------

      const expectedSecret =
        process.env.EMAIL_SERVICE_SECRET;

      const receivedSecret =
        req.headers["x-email-service-secret"];

      if (!expectedSecret) {
        console.error(
          "[KiwifyEmail] EMAIL_SERVICE_SECRET não configurado"
        );

        return res.status(500).json({
          success: false,
          error: "Serviço não configurado"
        });
      }

      if (
        typeof receivedSecret !== "string" ||
        receivedSecret !== expectedSecret
      ) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized"
        });
      }


      // ---------------------------------------------
      // Dados enviados pelo Supabase
      // ---------------------------------------------

      const {
        type,
        email,
        name,
        whatsappUrl,
        orderId
      } = req.body || {};


      // ---------------------------------------------
      // Validações
      // ---------------------------------------------

      if (
        type !== "init" &&
        type !== "club"
      ) {
        return res.status(400).json({
          success: false,
          error: "type deve ser init ou club"
        });
      }

      if (
        !email ||
        typeof email !== "string"
      ) {
        return res.status(400).json({
          success: false,
          error: "email é obrigatório"
        });
      }

      if (
        !whatsappUrl ||
        typeof whatsappUrl !== "string"
      ) {
        return res.status(400).json({
          success: false,
          error: "whatsappUrl é obrigatório"
        });
      }


      const normalizedEmail =
        email.trim().toLowerCase();

      const customerName =
        typeof name === "string" &&
        name.trim()
          ? name.trim()
          : normalizedEmail.split("@")[0];


      // ---------------------------------------------
      // Escolher Init ou Club
      // ---------------------------------------------

      const result =
        type === "init"
          ? await EmailService.sendKiwifyInitWelcome(
              normalizedEmail,
              customerName,
              whatsappUrl
            )
          : await EmailService.sendKiwifyClubWelcome(
              normalizedEmail,
              customerName,
              whatsappUrl
            );


      // ---------------------------------------------
      // Resend recusou / falhou
      // ---------------------------------------------

      if (!result.success) {
        console.error(
          "[KiwifyEmail] Falha ao enviar:",
          result.error
        );

        return res.status(502).json({
          success: false,
          sent: false,
          error: "Falha ao enviar e-mail"
        });
      }


      // ---------------------------------------------
      // Sucesso
      // ---------------------------------------------

      return res.status(200).json({
        success: true,
        sent: true,
        type,
        orderId: orderId || null,
        messageId:
          result.data?.id || null
      });

    } catch (error) {

      console.error(
        "[KiwifyEmail] Erro inesperado:",
        error
      );

      return res.status(500).json({
        success: false,
        sent: false,
        error: "Internal Server Error"
      });
    }
  }
);


export default router;
