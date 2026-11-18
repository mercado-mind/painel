import { Router } from "express";
import { supabase } from "../config/supabase";
import { authLimiter } from "../middlewares/rateLimiter";
import { MLGlobalTokenService } from "../services/mlGlobalTokenService";

const router = Router();

// ================================================================
//  Middleware de Autenticação - Extensão Mindx
//  Usa a mesma EXTENSION_API_KEY do extraction-number (centralizado)
// ================================================================
router.use((req, res, next) => {
    const validKey = process.env.EXTENSION_API_KEY || "734051771057339667844205758159";
    const apiKey = req.headers["x-extension-api-key"];

    if (apiKey !== validKey) {
        console.warn("[MINDX-EXT] Tentativa de acesso bloqueada. Chave inválida:", apiKey);
        return res.status(401).json({ error: "Acesso não autorizado." });
    }

    next();
});

// ================================================================
//  POST /api/mindx-extension/refresh-token
//  Retorna um token válido do Mercado Livre (Global para Mindx)
// ================================================================
router.post("/refresh-token", async (req, res) => {
    try {
        // Usa o serviço especializado no Token Global (tabela ml_global_token)
        const tokenData = await MLGlobalTokenService.getValidGlobalToken();
        
        return res.json({
            access_token: tokenData.accessToken,
            expires_at: tokenData.expiresAt,
            ml_user_id: tokenData.mlUserId
        });

    } catch (err: any) {
        console.error("[MINDX-EXT] Erro ao obter token ML Global:", err.message);
        return res.status(500).json({ error: "Falha ao obter token global do Mercado Livre" });
    }
});

// ================================================================
//  GET /api/mindx-extension/check-ip/:ip
//  Verifica se IP está bloqueado por tentativas falhas recentes
//  Usa a mesma tabela login_attempts do extraction-number
// ================================================================
router.get("/check-ip/:ip", async (req, res) => {
    try {
        const { ip } = req.params;

        const oneMinuteAgo = new Date(Date.now() - 60000).toISOString();

        const { data: attempts, error } = await supabase
            .from("login_attempts")
            .select("success, attempted_at")
            .eq("ip_address", ip)
            .gte("attempted_at", oneMinuteAgo)
            .order("attempted_at", { ascending: false });

        if (error) {
            console.error("[MINDX-EXT] Erro ao buscar tentativas:", error);
            return res.json({ blocked: false });
        }

        const recentFailures = (attempts || []).filter(a => !a.success);

        if (recentFailures.length >= 3) {
            return res.json({ blocked: true, minutosRestantes: 1 });
        }

        return res.json({ blocked: false });
    } catch (err) {
        console.error("[MINDX-EXT] Erro check IP:", err);
        return res.json({ blocked: false });
    }
});

// ================================================================
//  POST /api/mindx-extension/record-attempt
//  Registra tentativa de login (compartilha tabela login_attempts)
// ================================================================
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
            console.error("[MINDX-EXT] Erro record attempt:", error);
            return res.status(500).json({ error: "Failed to record" });
        }

        return res.json({ recorded: true });
    } catch (err) {
        console.error("[MINDX-EXT] Erro record attempt catch:", err);
        return res.status(500).json({ error: "Server Error" });
    }
});

// ================================================================
//  POST /api/mindx-extension/validate-login
//  Valida email usando a mesma RPC validate_user_login do Supabase
//  Libera: funcionario | aluno_white_label ativos, ou compra ativa da extensão na Hubla
// ================================================================
router.post("/validate-login", authLimiter, async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json(false);
        }

        // validate_mindx_login = validate_user_login (funcionario / aluno_white_label) OU compra ativa na Hubla.
        // Sem a função no banco (migração ainda não aplicada), cai na regra antiga.
        let { data: isValid, error } = await supabase.rpc("validate_mindx_login", { email_input: email });
        if (error && (error.code === "PGRST202" || /validate_mindx_login/.test(error.message || ""))) {
            ({ data: isValid, error } = await supabase.rpc("validate_user_login", { email_input: email }));
        }

        if (error) {
            console.error("[MINDX-EXT] Erro na RPC validate_user_login:", error);
            return res.status(500).json(false);
        }

        console.log("[MINDX-EXT] Validação para", email.split("@")[0] + "@...:", isValid);
        return res.json(isValid);

    } catch (err) {
        console.error("[MINDX-EXT] Catch erro em validate-login:", err);
        return res.status(500).json(false);
    }
});

export default router;
