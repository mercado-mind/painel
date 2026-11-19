import crypto from "node:crypto";
import { Router } from "express";
import { supabase } from "../config/supabase";
import { authLimiter } from "../middlewares/rateLimiter";

const router = Router();

// Middleware de Autenticação da Extensão
router.use((req, res, next) => {
    const validKey = process.env.EXTENSION_API_KEY;
    if (!validKey) {
        console.error("[EXT] EXTENSION_API_KEY não configurada");
        return res.status(503).json({ error: "Serviço indisponível." });
    }
    const apiKey = req.headers["x-extension-api-key"];
    const a = Buffer.from(typeof apiKey === "string" ? apiKey : "");
    const b = Buffer.from(validKey);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        console.warn("[EXT] Tentativa de acesso bloqueada (chave inválida).");
        return res.status(401).json({ error: "Acesso não autorizado." });
    }

    next();
});

// Rota GET /check-ip/:ip
router.get("/check-ip/:ip", async (req, res) => {
    try {
        const { ip } = req.params;
        
        // Conta tentativas falhadas nos últimos 1 minuto
        const oneMinuteAgo = new Date(Date.now() - 60000).toISOString();
        
        const { data: attempts, error } = await supabase
            .from("login_attempts")
            .select("success, attempted_at")
            .eq("ip_address", ip)
            .gte("attempted_at", oneMinuteAgo)
            .order("attempted_at", { ascending: false });
            
        if (error) {
            console.error("[EXT] Erro ao buscar tentativas:", error);
            return res.json({ blocked: false });
        }
        
        const recentFailures = attempts.filter(a => !a.success);
        
        if (recentFailures.length >= 3) {
            return res.json({ blocked: true, minutosRestantes: 1 });
        }
        
        return res.json({ blocked: false });
    } catch (err) {
        console.error("[EXT] Erro check IP:", err);
        return res.json({ blocked: false });
    }
});

// Rota POST /record-attempt
router.post("/record-attempt", async (req, res) => {
    try {
        const { ip_address, email, success } = req.body;
        
        const { error } = await supabase
            .from("login_attempts")
            .insert({
                ip_address,
                email,
                success,
                attempted_at: new Date().toISOString()
            });
            
        if (error) {
            console.error("[EXT] Erro record attempt:", error);
            return res.status(500).json({ error: "Failed to record" });
        }
        
        return res.json({ recorded: true });
    } catch (err) {
        console.error("[EXT] Erro record attempt catch:", err);
        return res.status(500).json({ error: "Server Error" });
    }
});

// Rota POST /validate-login
router.post("/validate-login", authLimiter, async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json(false);
        }

        // Chama a RPC criada no banco de dados
        const { data: isValid, error } = await supabase.rpc("validate_user_login", {
            email_input: email
        });

        if (error) {
            console.error("[EXT] Erro na RPC validate_user_login:", error);
            return res.status(500).json(false);
        }

        return res.json(isValid);

    } catch (err) {
        console.error("[EXT] Catch erro em validate-login:", err);
        return res.status(500).json(false);
    }
});

export default router;
