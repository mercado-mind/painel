import { Request, Response } from "express";
import { supabase, supabaseAnon } from "../config/supabase";
import { encrypt } from "../utils/crypto";

export class AuthController {

    // GET /api/auth/ml/init
    async initMLAuth(req: Request, res: Response) {
        try {
            const { owner_id } = req.query; // pode vir na query string

            // Ou gerar um state aleatório se não vier
            const state = owner_id ? String(owner_id) : crypto.randomUUID();

            const clientId = process.env.ML_CLIENT_ID;
            const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

            // URL de callback desta API
            const redirectUriBackend = `${process.env.API_URL || 'http://localhost:3000'}/api/auth/ml/callback`;

            // O frontend estava montando a URL direto.
            // Se formos usar o redirect_uri apontando para o backend, o backend precisa estar acessível publicamente (ngrok ou deploy).
            // Como estamos rodando local (localhost:3000), o ML não vai conseguir chamar o callback se não estiver tunelado.
            // Mas para desenvolvimento local, o user vai rodar a API localmente.

            // IMPORTANTE: O Redirect URI deve estar cadastrado no App do Mercado Livre.
            // O user estava usando: https://cesatohbarlbsfohtedh.supabase.co/functions/v1/ml-oauth-callback
            // Teremos que pedir para ele alterar no painel do ML para a nova URL da API (quando estiver deployada).
            // Por enquanto, vamos manter o fluxo mas assumindo que ele vai ajustar isso.

            const authUrl = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUriBackend)}&state=${state}`;

            res.json({ url: authUrl });
        } catch (error: any) {
            console.error("Error init auth:", error);
            res.status(500).json({ error: error.message });
        }
    }

    // GET /api/auth/ml/callback
    async handleMLCallback(req: Request, res: Response) {
        try {
            const { code, state, error } = req.query;
            const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

            if (error) {
                console.error("OAuth error:", error);
                return res.redirect(`${frontendUrl}/obrigado?auth=failed`);
            }

            if (!code || !state) {
                return res.redirect(`${frontendUrl}/obrigado?auth=failed_missing_params`);
            }

            const ownerId = String(state);

            // Trocar code por token
            const clientId = process.env.ML_CLIENT_ID;
            const clientSecret = process.env.ML_CLIENT_SECRET;
            const redirectUriBackend = `${process.env.API_URL || 'http://localhost:3000'}/api/auth/ml/callback`;

            const tokenResponse = await fetch("https://api.mercadolibre.com/oauth/token", {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({
                    grant_type: "authorization_code",
                    client_id: clientId || "",
                    client_secret: clientSecret || "",
                    code: String(code),
                    redirect_uri: redirectUriBackend,
                }),
            });

            if (!tokenResponse.ok) {
                const errText = await tokenResponse.text();
                console.error("Token exchange failed:", errText);
                return res.redirect(`${frontendUrl}/obrigado?auth=failed_exchange`);
            }

            const tokenData = await tokenResponse.json();

            // Pegar info do usuário
            const userResponse = await fetch("https://api.mercadolibre.com/users/me", {
                headers: { Authorization: `Bearer ${tokenData.access_token}` },
            });

            if (!userResponse.ok) {
                return res.redirect(`${frontendUrl}/obrigado?auth=failed_user_info`);
            }

            const userData = await userResponse.json();

            // Encriptar tokens
            // Como estamos no Node, usamos nossa lib crypto, não RPC
            const encryptedAccess = encrypt(tokenData.access_token);
            const encryptedRefresh = encrypt(tokenData.refresh_token);

            const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

            // Salvar no Banco
            // Precisamos ver se o registro já existe para preservar o owner_id se o state for genérico
            // mas aqui o state É o owner_id enviado no init.

            const { error: dbError } = await supabase
                .from("ml_tokens")
                .upsert({
                    owner_id: ownerId,
                    ml_user_id: userData.id.toString(),
                    access_token: encryptedAccess,
                    refresh_token: encryptedRefresh,
                    expires_at: expiresAt.toISOString(),
                    ml_user_data: userData,
                    updated_at: new Date().toISOString()
                }, {
                    onConflict: 'ml_user_id'
                });

            if (dbError) {
                console.error("DB Error:", dbError);
                return res.redirect(`${frontendUrl}/obrigado?auth=failed_db`);
            }

            // Sucesso
            res.redirect(`${frontendUrl}/obrigado?auth=success`);

        } catch (error) {
            console.error("Callback error:", error);
            const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
            res.redirect(`${frontendUrl}/obrigado?auth=error`);
        }
    }
    // POST /api/auth/login
    async login(req: Request, res: Response) {
        try {
            const { email, password } = req.body;

            if (!email || !password) {
                return res.status(400).json({ error: "Email e senha são obrigatórios" });
            }

            const { data, error } = await supabaseAnon.auth.signInWithPassword({
                email,
                password
            });

            if (error) {
                console.error("Supabase Auth Error:", error.message, error.status);
                return res.status(401).json({ error: error.message });
            }

            console.log("Login success for:", email);
            return res.json(data);
        } catch (error: any) {
            console.error("Login Error:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }

    // POST /api/auth/forgot-password
    async forgotPassword(req: Request, res: Response) {
        try {
            const { email } = req.body;

            if (!email) {
                return res.status(400).json({ error: "Email é obrigatório" });
            }

            console.log("🔍 Verificando se o email existe:", email);

            // Primeiro, verificar se o usuário existe
            const { data: users, error: listError } = await supabase.auth.admin.listUsers();

            if (listError) {
                console.error("❌ Erro ao listar usuários:", listError);
                return res.status(500).json({ error: "Erro ao verificar email" });
            }

            const userExists = users.users.find(u => u.email === email);

            if (!userExists) {
                console.log("⚠️ Email não encontrado no banco:", email);
                // Por segurança, não informar ao usuário que o email não existe
                return res.json({ message: "Se o email existir, um link de recuperação será enviado" });
            }

            console.log("✅ Email encontrado, enviando link de recuperação...");

            const frontendUrl = process.env.FRONTEND_URL || "http://localhost:8080";

            const { data, error } = await supabaseAnon.auth.resetPasswordForEmail(email, {
                redirectTo: `${frontendUrl}/reset-password`,
            });

            if (error) {
                console.error("❌ Erro ao enviar email de recuperação:", error.message, error);
                return res.status(400).json({ error: error.message });
            }

            console.log("📧 Resposta do Supabase:", data);
            console.log("✅ Email de recuperação processado com sucesso");

            return res.json({
                message: "Email de recuperação enviado com sucesso",
                debug: process.env.NODE_ENV === 'development' ? {
                    note: "Em desenvolvimento, verifique o painel do Supabase > Authentication > Email Templates",
                    email: email
                } : undefined
            });
        } catch (error: any) {
            console.error("❌ Erro no forgot password:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }

    // POST /api/auth/reset-password
    async resetPassword(req: Request, res: Response) {
        try {
            const { password } = req.body;
            const authHeader = req.headers.authorization;

            if (!password) {
                return res.status(400).json({ error: "Nova senha é obrigatória" });
            }

            if (!authHeader) {
                return res.status(401).json({ error: "Token de autenticação não fornecido" });
            }

            const token = authHeader.replace('Bearer ', '');

            console.log('🔐 Resetando senha usando token de sessão...');

            // 1. Validar o token e pegar o usuário
            const { data: { user }, error: userError } = await supabase.auth.getUser(token);

            if (userError || !user) {
                console.error("❌ Token inválido:", userError?.message);
                return res.status(401).json({ error: "Token de sessão inválido ou expirado" });
            }

            console.log("✅ Token válido para usuário:", user.email);

            // 2. Atualizar senha usando ADMIN client (Service Role)
            // Isso garante que funcione sem depender da sessão do cliente anon
            const { error: updateError } = await supabase.auth.admin.updateUserById(
                user.id,
                { password: password }
            );

            if (updateError) {
                console.error("❌ Erro ao atualizar senha (Admin):", updateError.message);
                return res.status(400).json({ error: updateError.message });
            }

            console.log("✅ Senha atualizada com sucesso (Admin) para:", user.email);

            return res.json({ message: "Senha atualizada com sucesso" });
        } catch (error: any) {
            console.error("❌ Reset Password Error:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }

    // POST /api/auth/debug/generate-reset-link (APENAS DESENVOLVIMENTO)
    async generateResetLink(req: Request, res: Response) {
        if (process.env.NODE_ENV === 'production') {
            return res.status(403).json({ error: "Endpoint disponível apenas em desenvolvimento" });
        }

        try {
            const { email } = req.body;

            if (!email) {
                return res.status(400).json({ error: "Email é obrigatório" });
            }

            console.log("🔧 [DEBUG] Gerando link de reset para:", email);

            // Verificar se o usuário existe
            const { data: users, error: listError } = await supabase.auth.admin.listUsers();

            if (listError) {
                return res.status(500).json({ error: "Erro ao verificar email" });
            }

            const user = users.users.find(u => u.email === email);

            if (!user) {
                return res.status(404).json({ error: "Usuário não encontrado" });
            }

            // Gerar token de recuperação manualmente
            const { data, error } = await supabase.auth.admin.generateLink({
                type: 'recovery',
                email: email,
            });

            if (error) {
                console.error("❌ Erro ao gerar link:", error);
                return res.status(500).json({ error: error.message });
            }

            const frontendUrl = process.env.FRONTEND_URL || "http://localhost:8080";

            // Extrair o token da URL gerada
            const actionLink = data.properties.action_link;
            const url = new URL(actionLink);
            const token = url.searchParams.get('token');
            const type = url.searchParams.get('type');

            // Construir URL do frontend
            const resetUrl = `${frontendUrl}/reset-password?token=${token}&type=${type}`;

            console.log("✅ [DEBUG] Link gerado com sucesso!");
            console.log("🔗 Link de reset:", resetUrl);

            return res.json({
                message: "Link de reset gerado com sucesso (DEBUG MODE)",
                resetUrl: resetUrl,
                expiresIn: "1 hora",
                instructions: "Copie este link e cole no navegador para testar o fluxo de reset de senha"
            });
        } catch (error: any) {
            console.error("❌ Erro ao gerar link de debug:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }
}
