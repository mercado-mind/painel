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
import marketResearchRoutes from "./routes/marketResearchRoutes";
import logsRoutes from "./routes/logsRoutes";
import webhookRoutes from "./routes/webhookRoutes";
import plansActionRoutes from "./routes/plansActionRoutes";
import asaasRoutes from "./routes/asaasRoutes";
import announcementRoutes from "./routes/announcementRoutes";
import supportRoutes from "./routes/supportRoutes";
import { globalLimiter } from "./middlewares/rateLimiter";

const app = express();
const port = process.env.PORT || 3000;

// Log de depuração para ver o que chega no Express (visível nos logs da Vercel)
app.use((req, res, next) => {
    console.log(`[EXPRESS] Request: ${req.method} ${req.url} - OriginalUrl: ${req.originalUrl}`);
    next();
});

// Rota de Teste ABSOLUTA (Garante resposta da Ponte)
app.get("/api/health-check", (req, res) => {
    res.json({ 
        status: "Funcionando!", 
        message: "O Express está recebendo chamadas da Vercel", 
        url_recebida: req.url,
        timestamp: new Date().toISOString()
    });
});

// Permite capturar o IP real do cliente se estiver atrás de um proxy (Vercel, Cloudflare, etc)
app.set('trust proxy', 1);

// Apply global rate limiting to all requests
app.use(globalLimiter);

// Diagnostic route at the very top
app.get("/api/health-check", (req, res) => {
    res.json({ 
        status: "ok", 
        message: "Express is alive", 
        timestamp: new Date().toISOString(),
        path: req.path
    });
});

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-client-info', 'apikey', 'DNT', 'User-Agent', 'X-Requested-With', 'If-Modified-Since', 'Cache-Control', 'Range', 'ngrok-skip-browser-warning'],
    optionsSuccessStatus: 200
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Rotas (Suporte a caminhos com e sem prefixo /api)
app.use(["/api/auth", "/auth"], authRoutes);
app.use(["/api/webhooks", "/webhooks"], webhookRoutes);
app.use(["/api/plans-action", "/plans-action"], plansActionRoutes);
app.use(["/api/ml", "/ml"], mlRoutes);
app.use(["/api/clickup", "/clickup"], clickupRoutes);
app.use(["/api/market-research", "/market-research"], marketResearchRoutes);
app.use(["/api/logs", "/logs"], logsRoutes);
app.use(["/api/asaas", "/asaas"], asaasRoutes);
app.use(["/api/announcements", "/announcements"], announcementRoutes);
app.use(["/api/support", "/support"], supportRoutes);

app.get("/", (req, res) => {
    res.send("🚀 Painel API rodando!");
});

// Final catch-all for 404s inside Express
app.use("/api/*", (req, res) => {
    res.status(404).json({ 
        error: "Route not found inside Express", 
        path: req.path,
        method: req.method
    });
});

// Isso permite que o Vercel use o app Express
export default app;

// O listen só roda se não estiver no ambiente da Vercel
if (process.env.NODE_ENV !== 'production') {
    app.listen(port, () => {
        console.log(`🔥 Servidor rodando na porta ${port}`);
    });
}
