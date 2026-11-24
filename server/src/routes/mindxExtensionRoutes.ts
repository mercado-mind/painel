import { Router } from "express";
import { supabase } from "../config/supabase";
import { authLimiter } from "../middlewares/rateLimiter";
import crypto from "node:crypto";
import { MLGlobalTokenService } from "../services/mlGlobalTokenService";
import { allowRequest, createSession, resolveMlPath, verifySession } from "../services/mindxMlProxy";

const router = Router();

// ================================================================
//  Middleware de Autenticação - Extensão Mindx
//  Usa a mesma EXTENSION_API_KEY do extraction-number (centralizado)
// ================================================================
router.use((req, res, next) => {
    const validKey = process.env.EXTENSION_API_KEY;
    if (!validKey) {
        console.error("[MINDX-EXT] EXTENSION_API_KEY não configurada");
        return res.status(503).json({ error: "Serviço indisponível." });
    }
    const apiKey = req.headers["x-extension-api-key"];
    const a = Buffer.from(typeof apiKey === "string" ? apiKey : "");
    const b = Buffer.from(validKey);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        console.warn("[MINDX-EXT] Tentativa de acesso bloqueada (chave inválida).");
        return res.status(401).json({ error: "Acesso não autorizado." });
    }

    next();
});

async function isMindxCustomer(email: string): Promise<boolean> {
    let { data, error } = await supabase.rpc("validate_mindx_login", { email_input: email });
    if (error && (error.code === "PGRST202" || /validate_mindx_login/.test(error.message || ""))) {
        ({ data, error } = await supabase.rpc("validate_user_login", { email_input: email }));
    }
    if (error) throw error;
    return data === true;
}

// ================================================================
//  POST /api/mindx-extension/session
//  Cliente ativo recebe uma sessão assinada (12 h) para usar o proxy do ML.
// ================================================================
router.post("/session", authLimiter, async (req, res) => {
    try {
        const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        if (!email) return res.status(400).json({ error: "email obrigatório" });
        if (!(await isMindxCustomer(email))) return res.status(403).json({ error: "sem acesso" });
        return res.json(createSession(email));
    } catch (err: any) {
        console.error("[MINDX-EXT] Erro ao criar sessão:", err?.message || err);
        return res.status(500).json({ error: "falha ao criar sessão" });
    }
});

// ================================================================
//  POST /api/mindx-extension/ml   { path: "/items/MLB123?..." }
//  Faz a leitura na API do ML com o token global. O token nunca vai para a extensão.
// ================================================================
// Token do ML guardado na memória da instância até 10 min antes de vencer: evita ler o banco a cada consulta
let cachedGlobalToken: { token: string; until: number } | null = null;
async function globalTokenForProxy(): Promise<string> {
    const now = Date.now();
    if (cachedGlobalToken && cachedGlobalToken.until > now) return cachedGlobalToken.token;
    const t = await MLGlobalTokenService.getValidGlobalToken();
    const exp = Date.parse(String(t.expiresAt));
    cachedGlobalToken = { token: t.accessToken, until: Number.isFinite(exp) ? exp - 10 * 60 * 1000 : now + 5 * 60 * 1000 };
    return t.accessToken;
}

router.post("/ml", async (req, res) => {
    const session = verifySession(req.headers["x-mindx-session"]);
    if (!session) return res.status(401).json({ error: "session_invalid" });
    if (!allowRequest(session.email)) return res.status(429).json({ error: "muitas requisições" });

    const target = resolveMlPath(req.body?.path);
    if (target.ok === false) return res.status(400).json({ error: target.reason });

    try {
        const accessToken = await globalTokenForProxy();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        const mlRes = await fetch(target.url, {
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
            signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (mlRes.status === 401) cachedGlobalToken = null;
        const text = await mlRes.text();
        res.status(mlRes.status).type("application/json");
        return res.send(text || "null");
    } catch (err: any) {
        console.error("[MINDX-EXT] Erro no proxy do ML:", err?.message || err);
        return res.status(502).json({ error: "falha ao consultar o Mercado Livre" });
    }
});

// ================================================================
//  POST /api/mindx-extension/refresh-token
//  Retorna um token válido do Mercado Livre (Global para Mindx)
// ================================================================
router.post("/refresh-token", async (req, res) => {
    // Rota antiga (extensão até 1.0.5). Depois que a 1.0.6 estiver publicada, MINDX_EXPOSE_GLOBAL_TOKEN=false desliga.
    if (process.env.MINDX_EXPOSE_GLOBAL_TOKEN === "false") {
        return res.status(410).json({ error: "rota desativada; atualize a extensão" });
    }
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
