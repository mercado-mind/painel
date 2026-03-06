import { Request, Response } from "express";
import { supabase, supabaseAnon } from "../config/supabase";
import { encrypt } from "../utils/crypto";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLPriceService } from "../services/mlPriceService";
import { EmailService } from "../services/emailService";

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
            const apiUrl = process.env.API_URL || 'https://painel.mercadomind.com.br/api';
            const redirectUriBackend = `${apiUrl}/auth/ml/callback`;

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
            const apiUrl = process.env.API_URL || 'https://painel.mercadomind.com.br/api';
            const redirectUriBackend = `${apiUrl}/auth/ml/callback`;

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
            const encryptedAccess = encrypt(tokenData.access_token);
            const encryptedRefresh = encrypt(tokenData.refresh_token);

            const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
            const mlUserId = userData.id.toString();

            console.log("=== ML OAuth Callback - Saving to DB ===");
            console.log("ownerId (from state):", ownerId);
            console.log("mlUserId:", mlUserId);
            console.log("userData.nickname:", userData.nickname);

            // Verificar se já existe um registro com este ml_user_id
            const { data: existingRecord, error: lookupError } = await supabase
                .from("ml_tokens")
                .select("id, owner_id, ml_user_id")
                .eq("ml_user_id", mlUserId)
                .maybeSingle();

            if (lookupError) {
                console.error("DB Lookup Error:", lookupError);
                return res.redirect(`${frontendUrl}/obrigado?auth=failed_db`);
            }

            let dbError: any = null;

            if (existingRecord) {
                // Registro já existe — atualizar preservando o owner_id original
                console.log("Existing record found, updating:", existingRecord.id, "owner_id:", existingRecord.owner_id);
                const { error } = await supabase
                    .from("ml_tokens")
                    .update({
                        access_token: encryptedAccess,
                        refresh_token: encryptedRefresh,
                        expires_at: expiresAt.toISOString(),
                        ml_user_data: userData,
                        updated_at: new Date().toISOString()
                    })
                    .eq("id", existingRecord.id);
                dbError = error;
            } else {
                // Registro não existe — inserir novo
                console.log("No existing record, inserting new with owner_id:", ownerId);
                const { error } = await supabase
                    .from("ml_tokens")
                    .insert({
                        owner_id: ownerId,
                        ml_user_id: mlUserId,
                        access_token: encryptedAccess,
                        refresh_token: encryptedRefresh,
                        expires_at: expiresAt.toISOString(),
                        ml_user_data: userData,
                        updated_at: new Date().toISOString()
                    });
                dbError = error;
            }

            if (dbError) {
                console.error("DB Error:", JSON.stringify(dbError));
                return res.redirect(`${frontendUrl}/obrigado?auth=failed_db`);
            }

            console.log("=== ML OAuth - Token saved successfully ===");

            // Enviar e-mail de Conta ML Conectada
            try {
                const { data: authUser } = await supabase.auth.admin.getUserById(ownerId);
                if (authUser?.user?.email) {
                    const name = authUser.user.user_metadata?.name || authUser.user.email.split('@')[0];
                    await EmailService.sendMLAccountConnected(authUser.user.email, name, userData.nickname);
                }
            } catch (emailErr) {
                console.error("[AuthController] Erro ao enviar e-mail de conta conectada:", emailErr);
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

            // Check if user is active
            const { data: roleData } = await (supabase
                .from('user_roles') as any)
                .select('role, is_active')
                .eq('user_id', data.user!.id)
                .maybeSingle();

            if (roleData && roleData.is_active === false && roleData.role !== 'admin') {
                console.warn(`❌ Bloqueando login de usuário inativo: ${email}`);
                // Sign out immediately from Supabase to invalidate the session just created
                await supabaseAnon.auth.signOut();
                return res.status(403).json({ error: "Sua conta está inativa. Entre em contato com o suporte." });
            }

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

    // POST /api/auth/create-employee
    async createEmployee(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            // Validate user has admin or funcionario role
            const { data: userRoleData, error: userRoleError } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (userRoleError || !userRoleData || !['admin', 'funcionario'].includes(userRoleData.role)) {
                console.error("User role validation failed", { userRoleError, userRoleData });
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            console.log("=== CREATE EMPLOYEE REQUEST ===");
            const requestBody = req.body;
            console.log("Full request body:", JSON.stringify(requestBody));

            const { email, password } = requestBody;
            const userName = (requestBody.user_name ?? requestBody.userName ?? requestBody.name ?? "").toString().trim();
            const rawRole = (requestBody.role ?? requestBody.userType ?? requestBody.user_type ?? requestBody.type)
                ?.toString()
                .trim()
                .toLowerCase();

            const normalizedRole = rawRole === 'cliente' ? 'cliente' : rawRole === 'admin' ? 'admin' : 'funcionario';
            const linkedOwnerId = (requestBody.linked_owner_id ?? requestBody.linkedOwnerId ?? requestBody.linkedOwner ?? requestBody.owner_id) || null;
            const listId = requestBody.list_id || null;
            const reunioes = requestBody.reunioes ?? 0;
            const anuncios = requestBody.anuncios ?? 0;
            const pesquisaMercado = requestBody.pesquisa_mercado ?? 0;
            const plano = requestBody.plano ?? 'Gestão';
            const formatContrat = requestBody.format_contrat ?? 'mensal';
            const dataInicio = requestBody.data_inicio || null;
            const dataConclusao = requestBody.data_conclusao || null;

            if (!email || !password) {
                return res.status(400).json({ error: "Email e senha são obrigatórios" });
            }

            if (password.length < 6) {
                return res.status(400).json({ error: "A senha deve ter pelo menos 6 caracteres" });
            }

            console.log("Creating employee user:", email);

            // Create user in Supabase Auth
            const { data: authData, error: authError } = await supabase.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
            });

            if (authError) {
                console.error("Auth error:", authError);
                return res.status(400).json({ error: authError.message });
            }

            if (!authData.user) {
                return res.status(500).json({ error: "Erro ao criar usuário" });
            }

            console.log("User created successfully:", authData.user.id);

            // Enviar e-mail de Boas-vindas
            try {
                await EmailService.sendWelcomeEmail(email, userName || email.split('@')[0]);
            } catch (emailErr) {
                console.error("[AuthController] Erro ao enviar boas-vindas para funcionário/cliente:", emailErr);
            }

            // Prepare role data
            const roleInsertData: any = {
                user_id: authData.user.id,
                role: normalizedRole,
                user_name: userName || null,
            };

            if (normalizedRole === 'cliente' && linkedOwnerId) {
                roleInsertData.linked_owner_id = linkedOwnerId;
                console.log("Linking cliente to owner:", linkedOwnerId);
            }

            // Insert role in user_roles table
            const { data: roleData, error: roleError } = await supabase
                .from("user_roles")
                .insert(roleInsertData)
                .select();

            if (roleError) {
                console.error("Role insertion error:", JSON.stringify(roleError));
                await supabase.auth.admin.deleteUser(authData.user.id);
                return res.status(500).json({
                    error: "Erro ao atribuir função ao usuário",
                    details: roleError.message
                });
            }

            // If cliente, update ml_tokens with additional information
            if (normalizedRole === 'cliente' && linkedOwnerId) {
                console.log("Updating ml_tokens with client limits...");
                const { error: updateError } = await supabase
                    .from('ml_tokens')
                    .update({
                        reunioes,
                        anuncios,
                        pesquisa_mercado: pesquisaMercado,
                        plano,
                        format_contrat: formatContrat,
                        list_id: listId,
                        data_inicio: dataInicio,
                        data_conclusao: dataConclusao
                    })
                    .eq('owner_id', linkedOwnerId);

                if (updateError) {
                    console.error("Error updating ml_tokens:", updateError);
                }
            }

            return res.json({
                success: true,
                message: `${normalizedRole === 'cliente' ? 'Cliente' : 'Funcionário'} cadastrado com sucesso`,
                user_id: authData.user.id,
                role_assigned: true
            });

        } catch (error: any) {
            console.error("=== ERROR IN CREATE-EMPLOYEE ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }

    // PUT /api/auth/update-client
    async updateClient(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            const {
                owner_id,
                client_name,
                tax_rate,
                email,
                user_name,
                reunioes,
                anuncios,
                pesquisa_mercado,
                plano,
                format_contrat,
                list_id,
                data_inicio,
                data_conclusao,
                is_active,
                market_research_extra_access
            } = req.body;

            if (!owner_id) {
                return res.status(400).json({ error: 'owner_id é obrigatório' });
            }

            console.log(`[AuthController] updateClient: owner_id=${owner_id}, tax_rate=${tax_rate}`);

            // Validate user has access to this owner_id
            if (owner_id !== user.id) {
                const { data: roles } = await supabase
                    .from('user_roles')
                    .select('role, linked_owner_id')
                    .eq('user_id', user.id);

                const hasAccess = Array.isArray(roles) && roles.some((r: any) =>
                    r.role === 'admin' ||
                    r.role === 'funcionario' ||
                    (r.role === 'cliente' && r.linked_owner_id === owner_id)
                );

                if (!hasAccess) {
                    return res.status(403).json({ error: 'Forbidden: No access to this owner' });
                }
            }

            // Get the user_id associated with this owner_id
            const { data: tokenData } = await supabase
                .from('ml_tokens')
                .select('owner_id, tax_rate')
                .eq('owner_id', owner_id)
                .single();

            if (!tokenData) {
                return res.status(404).json({ error: 'Cliente não encontrado' });
            }

            // Find the auth user associated with this owner
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('user_id, user_name')
                .eq('linked_owner_id', owner_id)
                .eq('role', 'cliente')
                .maybeSingle();

            // Update ml_tokens table
            const mlTokenUpdates: any = {};
            if (client_name !== undefined) mlTokenUpdates.client_name = client_name;
            if (tax_rate !== undefined) mlTokenUpdates.tax_rate = tax_rate;
            if (reunioes !== undefined) mlTokenUpdates.reunioes = reunioes;
            if (anuncios !== undefined) mlTokenUpdates.anuncios = anuncios;
            if (pesquisa_mercado !== undefined) mlTokenUpdates.pesquisa_mercado = pesquisa_mercado;
            if (plano !== undefined) mlTokenUpdates.plano = plano;
            if (format_contrat !== undefined) mlTokenUpdates.format_contrat = format_contrat;
            if (list_id !== undefined) mlTokenUpdates.list_id = list_id;
            if (data_inicio !== undefined) mlTokenUpdates.data_inicio = data_inicio;
            if (data_conclusao !== undefined) mlTokenUpdates.data_conclusao = data_conclusao;

            if (Object.keys(mlTokenUpdates).length > 0) {
                const { error: mlError } = await supabase
                    .from('ml_tokens')
                    .update(mlTokenUpdates)
                    .eq('owner_id', owner_id);

                if (mlError) {
                    console.error("Error updating ml_tokens:", mlError);
                    throw mlError;
                }

                // Se a taxa de imposto mudou (valor enviado é diferente do atual), recalcular
                if (tax_rate !== undefined && tax_rate !== tokenData.tax_rate) {
                    try {
                        console.log(`[AuthController] Tax rate changed from ${tokenData.tax_rate} to ${tax_rate}. Triggering recalculation for owner ${owner_id}`);
                        await (MLPriceService as any).recalculateAllForOwner(owner_id, tax_rate);
                    } catch (recalcError) {
                        console.error("[AuthController] Erro ao recalcular precificações após mudar taxa:", recalcError);
                        // Não travamos a resposta principal se o recalculo falhar, mas logamos
                    }
                }
            }

            // Update user_roles table if user_name, is_active, or market_research_extra_access is provided
            if (roleData) {
                const roleUpdates: any = {};
                if (user_name !== undefined) roleUpdates.user_name = user_name;
                if (is_active !== undefined) roleUpdates.is_active = is_active;
                if (market_research_extra_access !== undefined) roleUpdates.market_research_extra_access = market_research_extra_access;

                if (Object.keys(roleUpdates).length > 0) {
                    const { error: roleError } = await supabase
                        .from('user_roles')
                        .update(roleUpdates)
                        .eq('user_id', roleData.user_id);

                    if (roleError) {
                        console.error("Error updating user_roles:", roleError);
                    }
                }
            }

            // Update auth email if provided
            if (roleData && email !== undefined) {
                const { error: emailError } = await supabase.auth.admin.updateUserById(
                    roleData.user_id,
                    { email }
                );

                if (emailError) {
                    console.error("Error updating email:", emailError);
                    throw emailError;
                }
            }

            console.log("Client updated successfully");

            return res.json({
                success: true,
                message: 'Cliente atualizado com sucesso'
            });

        } catch (error: any) {
            console.error("=== ERROR IN UPDATE-CLIENT ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }

    // DELETE /api/auth/delete-client
    async deleteClient(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            const { owner_id } = req.body;

            if (!owner_id) {
                return res.status(400).json({ error: 'owner_id é obrigatório' });
            }

            console.log(`Deleting client ${owner_id}`);

            // Validate user has admin or funcionario role
            const { data: userRoleData, error: userRoleError } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (userRoleError || !userRoleData || !['admin', 'funcionario'].includes(userRoleData.role)) {
                console.error("User role validation failed", { userRoleError, userRoleData });
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            // Get the auth user associated with this owner_id (cliente)
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('user_id')
                .eq('linked_owner_id', owner_id)
                .eq('role', 'cliente')
                .maybeSingle();

            // Start cascade deletion
            console.log("Starting cascade deletion...");

            // 1. Delete from item_pricing
            const { error: pricingError } = await supabase
                .from('item_pricing')
                .delete()
                .eq('owner_id', owner_id);

            if (pricingError) {
                console.error("Error deleting item_pricing:", pricingError);
            } else {
                console.log("✓ Deleted from item_pricing");
            }

            // 2. Delete from action_logs
            const { error: logsError } = await supabase
                .from('action_logs')
                .delete()
                .eq('owner_id', owner_id);

            if (logsError) {
                console.error("Error deleting action_logs:", logsError);
            } else {
                console.log("✓ Deleted from action_logs");
            }

            // 3. Delete from ml_tokens
            const { error: tokensError } = await supabase
                .from('ml_tokens')
                .delete()
                .eq('owner_id', owner_id);

            if (tokensError) {
                console.error("Error deleting ml_tokens:", tokensError);
                throw tokensError;
            } else {
                console.log("✓ Deleted from ml_tokens");
            }

            // 4. Delete from user_roles (cliente)
            if (roleData) {
                const { error: roleError } = await supabase
                    .from('user_roles')
                    .delete()
                    .eq('user_id', roleData.user_id);

                if (roleError) {
                    console.error("Error deleting user_roles:", roleError);
                } else {
                    console.log("✓ Deleted from user_roles");
                }

                // 5. Delete auth user
                const { error: authError } = await supabase.auth.admin.deleteUser(roleData.user_id);

                if (authError) {
                    console.error("Error deleting auth user:", authError);
                } else {
                    console.log("✓ Deleted auth user");
                }
            }

            console.log("Cascade deletion completed successfully");

            return res.json({
                success: true,
                message: 'Cliente excluído com sucesso'
            });

        } catch (error: any) {
            console.error("=== ERROR IN DELETE-CLIENT ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }
}
