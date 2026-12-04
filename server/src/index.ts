import "./config/env";

// 1. Carregar variáveis de ambiente IMEDIATAMENTE no topo
// Padrão de prioridade: .env.local (root) > .env (root) > .env (server)

console.log("[API] Inicializando com CHAVE_CLICKUP:", process.env.CHAVE_CLICKUP ? "CONFIGURADA" : "AUSENTE");
console.log("[API] Inicializando com ASAAS_API_KEY:", process.env.ASAAS_API_KEY ? "CONFIGURADA" : "AUSENTE");

import express from "express";
import cors from "cors";
import authRoutes from "./routes/authRoutes";
import mlRoutes from "./routes/mlRoutes";
import clickupRoutes from "./routes/clickupRoutes";
import evolutionRoutes from "./routes/evolutionRoutes";
import operationalCapacityRoutes from "./routes/operationalCapacityRoutes";
import contractsRoutes from "./routes/contractsRoutes";
import financeRoutes from "./routes/financeRoutes";
import baseHealthRoutes from "./routes/baseHealthRoutes";
import referenceItemRoutes from "./routes/referenceItemRoutes";
import marketingRoutes from "./routes/marketingRoutes";
import centralMarketingRoutes from "./routes/centralMarketingRoutes";
import comercialRoutes from "./routes/comercialRoutes";
import publicidadeRoutes from "./routes/publicidadeRoutes";
import sdrWebhookRoutes from "./routes/sdrWebhook";
import evolutionWebhookRoutes from "./routes/evolutionWebhook";
import goalsRoutes from "./routes/goalsRoutes";
import kbRoutes from "./routes/kbRoutes";
import robotSettingsRoutes from "./routes/robotSettingsRoutes";
import marketResearchRoutes from "./routes/marketResearchRoutes";
import logsRoutes from "./routes/logsRoutes";
import webhookRoutes from "./routes/webhookRoutes";
import plansActionRoutes from "./routes/plansActionRoutes";
import asaasRoutes from "./routes/asaasRoutes";
import announcementRoutes from "./routes/announcementRoutes";
import supportRoutes from "./routes/supportRoutes";
import adDraftRoutes from "./routes/adDraftRoutes";
import whiteLabelTasksRoutes from "./routes/whiteLabelTasksRoutes";
import whiteLabelFormsRoutes from "./routes/whiteLabelFormsRoutes";
import licenseRoutes from "./routes/licenseRoutes";
import extensionRoutes from "./routes/extensionRoutes";
import mindxExtensionRoutes from "./routes/mindxExtensionRoutes";
import iaRoutes from "./routes/iaRoutes";
import canvaRoutes from "./routes/canvaRoutes";
import clientOnboardingRoutes from "./routes/clientOnboardingRoutes";
import whatsappRoutes from "./routes/whatsappRoutes";
import clientGoalsRoutes from "./routes/clientGoalsRoutes";
import whatsappBotRoutes from "./routes/whatsappBotRoutes";
import testAgenteRoutes from "./routes/testAgenteRoutes"; // [TESTE] página homologação Testando Agente
import { globalLimiter } from "./middlewares/rateLimiter";
// Notificações do Mercado Livre pausadas até a próxima etapa.
// import { createMLNotificationRouter } from "./routes/mlNotificationRoutes";
// import { createMLNotificationStore } from "./services/mlNotificationInbox";
// import { supabase } from "./config/supabase";
import { installAxiosObservability, observabilityMiddleware } from "./utils/observability";


const mainRouter = express.Router();

const app = express();
const port = process.env.PORT || 3000;

// Captura chamadas axios diretas usadas pelos serviços legados (ML, ClickUp, Asaas etc.).
// O MLApiClient possui uma instância própria e é instrumentado separadamente.
installAxiosObservability();

// Heartbeat for route changes
app.use((req, res, next) => {
    // Sem query string: tokens que chegam na URL (ex.: bypass da Vercel) não vão para o log.
    console.log(`[EXPRESS] Request: ${req.method} ${req.originalUrl.split("?")[0]}`);
    next();
});

// Rota de Teste UNIVERSAL dentro do roteador
mainRouter.get(["/health-check", "/status"], (req, res) => {
    res.json({ 
        status: "ONLINE", 
        message: "Express detectado e respondendo!", 
        path_recebido: req.path,
        url_recebida: req.url,
        timestamp: new Date().toISOString()
    });
});

// Permite capturar o IP real do cliente se estiver atrás de um proxy (Vercel, Cloudflare, etc)
app.set('trust proxy', 1);

// Notificações do Mercado Livre pausadas: não registrar a rota sem a inbox persistente.
// app.use(["/api/webhooks/mercado-livre", "/webhooks/mercado-livre"],
//     createMLNotificationRouter(createMLNotificationStore(supabase)));

// Apply global rate limiting to all requests
app.use(globalLimiter);

// Reta de Teste Duplicada removida para limpeza

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-client-info', 'apikey', 'DNT', 'User-Agent', 'X-Requested-With', 'If-Modified-Since', 'Cache-Control', 'Range', 'ngrok-skip-browser-warning', 'x-extension-api-key', 'x-mindx-session'],
    optionsSuccessStatus: 200
}));
app.use(express.json({
    limit: '4.5mb',
    verify: (req, _res, buffer) => {
        if (req.url?.includes('/clickup/webhook') || req.url?.includes('/webhooks/clickup-callback')) {
            (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
        }
    },
}));
app.use(express.urlencoded({ limit: '4.5mb', extended: true }));

// Correlaciona a requisição recebida pelo painel com todas as chamadas externas
// disparadas durante a mesma execução e persiste a telemetria em system_logs.
app.use(observabilityMiddleware);

// Registrar todas as rotas no roteador principal (SEM o prefixo /api interno)
mainRouter.use("/auth", authRoutes);
mainRouter.use("/webhooks", webhookRoutes);
mainRouter.use("/plans-action", plansActionRoutes);
mainRouter.use("/ml", mlRoutes);
mainRouter.use("/clickup", clickupRoutes);
mainRouter.use("/evolucao", evolutionRoutes);
mainRouter.use("/operational-capacity", operationalCapacityRoutes);
mainRouter.use("/contracts", contractsRoutes);
mainRouter.use("/finance", financeRoutes);
mainRouter.use("/base-health", baseHealthRoutes);
mainRouter.use("/reference-item", referenceItemRoutes);
mainRouter.use("/central-marketing", centralMarketingRoutes);
mainRouter.use("/marketing", marketingRoutes);
mainRouter.use("/comercial-webhook", sdrWebhookRoutes);
mainRouter.use("/evolution-webhook", evolutionWebhookRoutes);
mainRouter.use("/comercial", comercialRoutes);
mainRouter.use("/publicidade", publicidadeRoutes);
// Mesmo conteúdo com nome neutro: bloqueadores de anúncio barram endereços com "publicidade".
mainRouter.use("/agente-mm", publicidadeRoutes);
mainRouter.use("/goals", goalsRoutes);
mainRouter.use("/kb", kbRoutes);
mainRouter.use("/robot-settings", robotSettingsRoutes);
mainRouter.use("/market-research", marketResearchRoutes);
mainRouter.use("/logs", logsRoutes);
mainRouter.use("/asaas", asaasRoutes);
mainRouter.use("/announcements", announcementRoutes);
mainRouter.use("/support", supportRoutes);
mainRouter.use("/ad-draft", adDraftRoutes);
mainRouter.use("/white-label-tasks", whiteLabelTasksRoutes);
mainRouter.use("/white-label-forms", whiteLabelFormsRoutes);
mainRouter.use("/licenses", licenseRoutes);
mainRouter.use("/extension", extensionRoutes);
mainRouter.use("/mindx-extension", mindxExtensionRoutes);
mainRouter.use("/ia", iaRoutes);
mainRouter.use("/canva", canvaRoutes);
mainRouter.use("/client-onboarding", clientOnboardingRoutes);
mainRouter.use("/whatsapp", whatsappRoutes);
mainRouter.use("/client-goals", clientGoalsRoutes);
mainRouter.use("/whatsapp-bot", whatsappBotRoutes);
mainRouter.use("/test-agente", testAgenteRoutes); // [TESTE] Testando Agente (homologação) — apagar depois


mainRouter.get("/", (req, res) => {
    res.json({ message: "🚀 Painel API rodando!", note: "Se você vê isso, a rota raiz do roteador está funcionando." });
});

// Montar o roteador no Express em ambos os caminhos possíveis
app.use("/api", mainRouter);
app.use("/", mainRouter);

app.get("/", (req, res) => {
    res.json({ message: "🚀 Painel API rodando!", note: "Se você vê isso, a rota raiz está funcionando." });
});

// Final catch-all UNIVERSAL e em JSON
app.use((req, res) => {
    console.log(`[404 Global] ${req.method} ${req.url}`);
    res.status(404).json({ 
        error: "Route not found inside Express (Catch-all)", 
        url: req.url,
        path: req.path,
        method: req.method
    });
});

// Isso permite que o Vercel use o app Express
export default app;

// O listen só roda se não estiver no ambiente da Vercel
if (process.env.NODE_ENV !== 'production') {
    app.listen(port, () => {
        console.log(`🔥 Servidor rodando na porta ${port} `);
    });
}
