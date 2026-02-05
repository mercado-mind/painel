import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/authRoutes";
import mlRoutes from "./routes/mlRoutes";
import clickupRoutes from "./routes/clickupRoutes";
import marketResearchRoutes from "./routes/marketResearchRoutes";
import logsRoutes from "./routes/logsRoutes";
import webhookRoutes from "./routes/webhookRoutes";
import plansActionRoutes from "./routes/plansActionRoutes";

import path from "path";

// Carregar variáveis de ambiente
// 1. Do diretório atual (api/.env)
dotenv.config();
// 2. Do diretório raiz do projeto (painel/.env.local) - sobrescreve ou adiciona se não existir
dotenv.config({ path: path.resolve(__dirname, "../../.env.local") });

const app = express();
const port = process.env.PORT || 3000;

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['DNT', 'User-Agent', 'X-Requested-With', 'If-Modified-Since', 'Cache-Control', 'Content-Type', 'Range', 'Authorization', 'x-client-info', 'apikey'],
    optionsSuccessStatus: 200
}));
app.options('*', cors());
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
