import dotenv from "dotenv";
import path from "path";

// 1. Carregar variáveis de ambiente IMEDIATAMENTE no topo
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import express from "express";
import cors from "cors";
import authRoutes from "./routes/authRoutes";
import mlRoutes from "./routes/mlRoutes";
import clickupRoutes from "./routes/clickupRoutes";
import marketResearchRoutes from "./routes/marketResearchRoutes";
import logsRoutes from "./routes/logsRoutes";
import webhookRoutes from "./routes/webhookRoutes";
import plansActionRoutes from "./routes/plansActionRoutes";

const app = express();
const port = process.env.PORT || 3000;

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-client-info', 'apikey', 'DNT', 'User-Agent', 'X-Requested-With', 'If-Modified-Since', 'Cache-Control', 'Range'],
    optionsSuccessStatus: 200
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Rotas
app.use("/api/auth", authRoutes);
app.use("/api/webhooks", webhookRoutes);
app.use("/api/plans-action", plansActionRoutes);
app.use("/api/ml", mlRoutes);
app.use("/api/clickup", clickupRoutes);
app.use("/api/market-research", marketResearchRoutes);
app.use("/api/logs", logsRoutes);

app.get("/", (req, res) => {
    res.send("🚀 Painel API rodando!");
});

// Isso permite que o Vercel use o app Express
export default app;

// O listen só roda se não estiver no ambiente da Vercel
if (process.env.NODE_ENV !== 'production') {
    app.listen(port, () => {
        console.log(`🔥 Servidor rodando na porta ${port}`);
    });
}
