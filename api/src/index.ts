import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/authRoutes";

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Rotas
app.use("/api/auth", authRoutes);

app.get("/", (req, res) => {
    res.send("🚀 Painel API rodando!");
});

app.listen(port, () => {
    console.log(`🔥 Servidor rodando na porta ${port}`);
});
