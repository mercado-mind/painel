import { Request, Response } from "express";
import { createSupabaseAuthClient, supabase } from "../config/supabase";
import { encrypt } from "../utils/crypto";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLPriceService } from "../services/mlPriceService";
import { EmailService } from "../services/emailService";
import { MLTokenService } from "../services/mlTokenService";
import { logSystemEvent } from "../utils/logger";
import { createHash } from "crypto";
import { cleanExtraAccess } from "../middlewares/requireAdmin";

/** Acessos extras do usuário (marketing, comercial, meta). Banco sem a coluna = nenhum. */
async function extraAccessOf(userId: string): Promise<string[]> {
    const { data, error } = await (supabase.from('user_roles') as any).select('extra_access').eq('user_id', userId).maybeSingle();
    return !error && Array.isArray(data?.extra_access) ? data.extra_access : [];
}
import { MLApiClient } from "../services/mlApiClient";
import { dispatchCommerceInitialBackfill } from "../commerceDailyDispatcher";
import { ClientEvolutionService } from "../services/clientEvolutionService";
import { enqueueClientEvolutionSoon } from "../queues/clientEvolutionQueue";
import { mlOAuthForwardUrl } from "../services/onboardingStepsRules";

const AUTH_PROVIDER_TIMEOUT_MS = 30_000;
const REFRESH_RESULT_TTL_MS = 2 * 60_000;

type AuthRefreshResult = Awaited<ReturnType<ReturnType<typeof createSupabaseAuthClient>["auth"]["refreshSession"]>>;
type RefreshOperation = {
    promise: Promise<AuthRefreshResult>;
    result?: AuthRefreshResult;
    completedAt?: number;
};

// Impede que requests concorrentes (componentes, abas ou retries) rotacionem o
// mesmo refresh token várias vezes. A chave é um hash; o token não fica no Map.
const refreshOperations = new Map<string, RefreshOperation>();

const refreshOperationKey = (refreshToken: string) =>
    createHash("sha256").update(refreshToken).digest("hex");

const getOrCreateRefreshOperation = (refreshToken: string): Promise<AuthRefreshResult> => {
    const key = refreshOperationKey(refreshToken);
    const existing = refreshOperations.get(key);

    if (existing?.result && existing.completedAt && Date.now() - existing.completedAt < REFRESH_RESULT_TTL_MS) {
        return Promise.resolve(existing.result);
    }
    if (existing) return existing.promise;

    const operation: RefreshOperation = { promise: Promise.resolve(null as never) };
    operation.promise = createSupabaseAuthClient().auth.refreshSession({ refresh_token: refreshToken })
        .then((result) => {
            operation.result = result;
            operation.completedAt = Date.now();
            setTimeout(() => {
                if (refreshOperations.get(key) === operation) refreshOperations.delete(key);
            }, REFRESH_RESULT_TTL_MS).unref();
            return result;
        })
        .catch((error) => {
            refreshOperations.delete(key);
            throw error;
        });

    refreshOperations.set(key, operation);
    return operation.promise;
};

class AuthProviderTimeoutError extends Error {
    readonly code = "AUTH_PROVIDER_TIMEOUT";

    constructor() {
        super("O provedor de autenticação demorou mais que o esperado");
        this.name = "AuthProviderTimeoutError";
    }
}

const withAuthProviderTimeout = async <T>(operation: Promise<T>): Promise<T> => {
    let timeout: NodeJS.Timeout | undefined;
    try {
        return await Promise.race([
            operation,
            new Promise<never>((_, reject) => {
                timeout = setTimeout(() => reject(new AuthProviderTimeoutError()), AUTH_PROVIDER_TIMEOUT_MS);
            }),
        ]);
    } finally {
        if (timeout) clearTimeout(timeout);
    }
};

export class AuthController {

    // POST /api/auth/refresh
    async refreshSession(req: Request, res: Response) {
        try {
            const { refresh_token } = req.body;
            if (!refresh_token) {
                return res.status(400).json({ error: "Refresh token é obrigatório" });
            }

            console.log("[Auth] Tentando renovar sessão via backend...");
            const { data, error } = await withAuthProviderTimeout(
                getOrCreateRefreshOperation(refresh_token)
            );

            if (error) {
                console.error("[Auth] Erro ao renovar sessão:", error.message);
                return res.status(error.status || 401).json({ error: error.message });
            }

            return res.json(data);
        } catch (error: any) {
            console.error("[Auth] Erro interno no refreshSession:", error);
            const isTimeout = error?.code === "AUTH_PROVIDER_TIMEOUT";
            res.status(isTimeout ? 504 : 500).json({
                error: isTimeout ? error.message : "Erro interno ao renovar sessão",
                code: error?.code,
            });
        }
    }

    // GET /api/auth/ml/init
    async initMLAuth(req: Request, res: Response) {
        try {
            const { owner_id } = req.query; // pode vir na query string

            // Ou gerar um state aleatório se não vier
            const state = owner_id ? String(owner_id) : crypto.randomUUID();

            const clientId = process.env.ML_CLIENT_ID;
            const frontendUrl = process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL || "http://localhost:5173";

            // URL de callback desta API
            const apiUrl = process.env.API_URL || 'https://painel.mercadomind.com.br';
            const apiBase = apiUrl.endsWith('/api') ? apiUrl : `${apiUrl}/api`;
            const redirectUriBackend = `${apiBase}/auth/ml/callback`;

            console.log(`[ML OAuth Init] Redirecting to backend callback: ${redirectUriBackend}`);

            // O frontend estava montando a URL direto.
            // Se formos usar o redirect_uri apontando para o backend, o backend precisa estar acessível publicamente (ngrok ou deploy).
            // Como estamos rodando local (localhost:3000), o ML não vai conseguir chamar o callback se não estiver tunelado.
            // Mas para desenvolvimento local, o user vai rodar a API localmente.

            // IMPORTANTE: O Redirect URI deve estar cadastrado no App do Mercado Livre.
            // O user estava usando: https://cesatohbarlbsfohtedh.supabase.co/functions/v1/ml-oauth-callback
            // Teremos que pedir para ele alterar no painel do ML para a nova URL da API (quando estiver deployada).
            // Por enquanto, vamos manter o fluxo mas assumindo que ele vai ajustar isso.

            const authUrl = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUriBackend)}&state=${state}&scope=offline_access%20read%20write`;

            res.json({ url: authUrl });
        } catch (error: any) {
            console.error("Error init auth:", error);
            res.status(500).json({ error: error.message });
        }
    }

    // GET /api/auth/ml/callback (as duas telas de retorno: painel → /obrigado; link de onboarding → volta ao link)
    async handleMLCallback(req: Request, res: Response) {
        try {
            const { code, state, error } = req.query;

            // Usar estritamente o que está no .env do ambiente
            const frontendUrl = process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL || "https://painel.mercadomind.com.br";
            // Conexão iniciada pelo link de onboarding do cliente: o state é aleatório (onb_…) e volta para o link.
            const fromOnboarding = String(state || "").startsWith("onb_");
            const back = (status: string) => res.redirect(fromOnboarding
                ? `${frontendUrl}/cadastro-cliente-retorno?ml=${status}`
                : `${frontendUrl}/obrigado?auth=${status}`);

            if (error) {
                console.error("[ML OAuth] Erro do Mercado Livre:", error);
                return back("failed");
            }

            if (!code || !state) {
                return back("failed_missing_params");
            }

            let ownerId = String(state);
            if (fromOnboarding) {
                const { data: link } = await supabase.from("client_onboarding_links").select("created_user_id").eq("ml_oauth_state", ownerId).maybeSingle();
                if (!link?.created_user_id) {
                    // O app do ML só volta para a URL de produção. Um onboarding iniciado na homologação
                    // não existe neste banco: repassa o retorno para a API da homologação (ML_OAUTH_FORWARD_URL).
                    const forward = mlOAuthForwardUrl(ownerId, String(code));
                    if (forward) return res.redirect(forward);
                    return back("failed");
                }
                ownerId = String(link.created_user_id);
            }

            // 1. Obter tokens (Usando URLs do .env)
            const clientId = process.env.ML_CLIENT_ID;
            const clientSecret = process.env.ML_CLIENT_SECRET;
            const apiUrl = process.env.API_URL || "https://painel.mercadomind.com.br";
            const apiBase = apiUrl.endsWith('/api') ? apiUrl : `${apiUrl}/api`;
            const redirectUriBackend = `${apiBase}/auth/ml/callback`;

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
                console.error("[ML OAuth] Falha no Token Exchange:", errText);
                return back("failed_exchange");
            }

            const tokenData = await tokenResponse.json();

            // 2. Buscar dados do vendedor
            const userResponse = await MLApiClient.get("/users/me", {
                headers: { Authorization: `Bearer ${tokenData.access_token}` },
            });
            const userData = userResponse.data;
            const mlUserId = userData.id.toString();

            // VERIFICAÇÃO: Checar se o ml_user_id já está vinculado a OUTRO owner_id
            console.log(`[ML OAuth] Verificando duplicidade: mlUserId=${mlUserId}, ownerId=${ownerId}`);
            const { data: duplicateRows, error: dupError } = await supabase
                .from("ml_tokens")
                .select("id, owner_id")
                .eq("ml_user_id", mlUserId)
                .neq("owner_id", ownerId)
                .limit(1);

            if (dupError) {
                console.error("[ML OAuth] Erro ao verificar duplicidade:", dupError);
            }

            const duplicateToken = duplicateRows && duplicateRows.length > 0 ? duplicateRows[0] : null;
            console.log(`[ML OAuth] Resultado duplicidade: ${duplicateToken ? `BLOQUEADO (vinculado a ${duplicateToken.owner_id})` : "LIVRE"}`);

            if (duplicateToken) {
                console.warn(`[ML OAuth] BLOQUEADO: conta ML ${mlUserId} já vinculada a ${duplicateToken.owner_id}, tentativa de vincular a ${ownerId}`);
                return back("duplicate");
            }

            // 3. Preparar e Salvar Tokens
            const encryptedAccess = encrypt(tokenData.access_token);
            const encryptedRefresh = encrypt(tokenData.refresh_token);
            const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

            // Tentar primeiro buscar por owner_id (ID do nosso sistema) 
            // Isso permite que registros pré-criados no cadastro manual (com dados de contrato) sejam atualizados
            const { data: existingToken } = await supabase
                .from("ml_tokens")
                .select("id")
                .eq("owner_id", ownerId)
                .maybeSingle();

            let saveError: any = null;
            if (existingToken) {
                ({ error: saveError } = await supabase.from("ml_tokens").update({
                    owner_id: ownerId,
                    ml_user_id: mlUserId,
                    access_token: encryptedAccess,
                    refresh_token: encryptedRefresh,
                    expires_at: expiresAt.toISOString(),
                    ml_user_data: userData,
                    refresh_fail_count: 0, // Reset manual
                    updated_at: new Date().toISOString()
                }).eq("id", existingToken.id));
            } else {
                ({ error: saveError } = await supabase.from("ml_tokens").insert({
                    owner_id: ownerId,
                    ml_user_id: mlUserId,
                    access_token: encryptedAccess,
                    refresh_token: encryptedRefresh,
                    expires_at: expiresAt.toISOString(),
                    ml_user_data: userData,
                    refresh_fail_count: 0, // Novo registro começa em 0
                    updated_at: new Date().toISOString()
                }));
            }
            if (saveError) {
                console.error(`[ML OAuth] Não foi possível salvar o token de ${ownerId}:`, saveError.message || saveError);
                return back("failed");
            }

            // 4. Vínculo Automático para Clientes (SaaS ou Manual) apenas se não houver gestor vinculado
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', ownerId)
                .maybeSingle();

            if ((roleData?.role === 'cliente' || roleData?.role === 'cliente_saas' || roleData?.role === 'cliente_white_label') && !roleData.linked_owner_id) {
                await supabase
                    .from('user_roles')
                    .update({ linked_owner_id: ownerId })
                    .eq('user_id', ownerId);
            }

            // O backfill é disparado somente depois do vínculo ML existir. Falhas
            // na fila não invalidam um OAuth que já foi concluído com sucesso; o
            // scheduler diário também repara os dias ausentes de forma idempotente.
            try {
                const queuedDays = await dispatchCommerceInitialBackfill(ownerId);
                console.log(`[ML OAuth] Backfill inicial: ${queuedDays} dia(s) enfileirados para ${ownerId}.`);
            } catch (backfillError: any) {
                console.error(`[ML OAuth] Não foi possível enfileirar o backfill inicial de ${ownerId}:`,
                    backfillError?.message || backfillError);
            }

            // Evolução do cliente: a "entrada" é o início do contrato (reconectar o ML não muda nada).
            // O "antes" (30 dias) entra na fila própria 2 h depois, para o backfill inicial já ter
            // preenchido o que der. Sem contrato ainda, entra quando o cliente for aberto na tela. Falha aqui não afeta o OAuth.
            try {
                const baseline = await ClientEvolutionService.ensureBaseline(ownerId);
                if (baseline?.status === 'pending') await enqueueClientEvolutionSoon(ownerId, 'ml_connected', 2 * 60 * 60_000);
            } catch (evolutionError: any) {
                console.error(`[ML OAuth] Evolução do cliente não agendada para ${ownerId}:`, evolutionError?.message || evolutionError);
            }

            logSystemEvent('info', `ML Auth vinculado com sucesso para user ${ownerId}`);

            return back("success");

        } catch (error: any) {
            console.error("[ML OAuth] Erro Crítico:", error);
            const frontendUrl = process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL || "https://painel.mercadomind.com.br";
            const fromOnboarding = String(req.query.state || "").startsWith("onb_");
            return res.redirect(fromOnboarding ? `${frontendUrl}/cadastro-cliente-retorno?ml=error` : `${frontendUrl}/obrigado?auth=error`);
        }
    }

    // GET /api/auth/me
    async getMe(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: "Não autenticado" });
            }

            console.log(`[GetMe] Fetching data for user: ${userId}`);

            const { data: roleData, error } = await (supabase
                .from('user_roles') as any)
                .select('role, user_name, is_active, linked_owner_id')
                .eq('user_id', userId)
                .maybeSingle();

            if (error) {
                console.error("[GetMe] Error fetching user role:", error);
                return res.status(500).json({ error: "Erro ao buscar dados do usuário" });
            }

            if (!roleData) {
                console.warn(`[GetMe] No roleData found in user_roles for user: ${userId}`);
            }

            const { data: onboardingData, error: onboardingError } = await (supabase
                .from('user_roles') as any)
                .select('onboarding_completed, onboarding_answers')
                .eq('user_id', userId)
                .maybeSingle();

            if (onboardingError) {
                console.error("[GetMe] Error fetching onboarding:", onboardingError);
                return res.status(500).json({ error: "Erro ao buscar onboarding do usuário" });
            }

            // Buscar o plano operacional do cliente em ml_tokens.
            // Contas antigas podem estar vinculadas pelo próprio user_id ou por linked_owner_id.
            const planOwnerIds = [userId];
            if (
                roleData?.linked_owner_id &&
                /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roleData.linked_owner_id) &&
                roleData.linked_owner_id !== userId
            ) {
                planOwnerIds.push(roleData.linked_owner_id);
            }

            const { data: planRows, error: planError } = await (supabase
                .from('ml_tokens') as any)
                .select('owner_id, plano, format_contrat')
                .in('owner_id', planOwnerIds);

            if (planError) {
                console.error("[GetMe] Error fetching operational plan:", planError);
            }

            const planData = planRows?.find((row: any) => row.owner_id === userId) || planRows?.[0] || null;
            // Buscar tier da tabela subscriptions
            const { data: subData } = await (supabase as any)
                .from("subscriptions")
                .select("tier, status, current_period_end, billing_failure_date")
                .eq("user_id", userId)
                .maybeSingle();

            let currentTier = "free";

            // White Label clients and Gestão Clients get 'full' tier automatically
            if (roleData?.role === 'cliente_white_label' || roleData?.role === 'cliente') {
                currentTier = 'full';
            } else if (subData?.tier === 'pro' || subData?.tier === 'full') {
                const now = new Date();
                const periodEnd = subData.current_period_end ? new Date(subData.current_period_end) : null;
                const failureDate = subData.billing_failure_date ? new Date(subData.billing_failure_date) : null;

                const isActive = subData.status === 'active' || subData.status === 'trialing';
                const isCanceledButValid = subData.status === 'canceled' && periodEnd && periodEnd > now;

                let isGracePeriod = false;
                if (subData.status === 'past_due' && failureDate) {
                    const diffDays = Math.floor((now.getTime() - (failureDate?.getTime() || 0)) / (1000 * 60 * 60 * 24));
                    isGracePeriod = diffDays <= 5;
                }

                if (isActive || isCanceledButValid || isGracePeriod) {
                    currentTier = subData.tier;
                }
            }

            console.log(`[GetMe] Success. Role: ${roleData?.role || 'null'}, Tier: ${currentTier}`);

            return res.json({
                user: req.user,
                roleData: {
                    role: roleData?.role || null,
                    user_name: roleData?.user_name || null,
                    is_active: roleData?.is_active ?? true,
                    linked_owner_id: roleData?.linked_owner_id || null,
                    extra_access: await extraAccessOf(userId),
                    onboarding_completed: onboardingData?.onboarding_completed ?? true,
                    onboarding_answers: onboardingData?.onboarding_answers || null,
                    plano: planData?.plano || null,
                    format_contrat: planData?.format_contrat || null,
                    tier: currentTier
                }
            });
        } catch (error: any) {
            console.error("[GetMe] Critical Error:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }

    // GET /api/auth/public-stats
    async getPublicStats(_req: Request, res: Response) {
        res.setHeader("Cache-Control", "no-store, max-age=0");
        try {
            const { count, error } = await supabase
                .from('ml_listings')
                .select('id', { count: 'exact', head: true });

            if (error) throw error;

            return res.json({ totalListings: count ?? 0 });
        } catch (error: any) {
            console.error("Public Stats Error:", error);
            return res.status(503).json({ error: "Não foi possível carregar o total de anúncios" });
        }
    }

    // POST /api/auth/register
    async register(req: Request, res: Response) {
        try {
            const { email, password, name, phone } = req.body;

            if (!email || !password || !name) {
                return res.status(400).json({ error: "Email, senha e nome são obrigatórios" });
            }

            console.log("Registering new user:", email);

            // 1. Verificar se o usuário já existe no Auth para dar uma resposta amigável
            const { data: listData } = await supabase.auth.admin.listUsers();
            const allUsers: any[] = listData?.users || [];
            const userExists = allUsers.find(u => u.email === email);

            if (userExists) {
                return res.status(400).json({ 
                    error: "Este e-mail já está cadastrado.",
                    message: "Se você já possui uma conta, tente fazer login ou recuperar sua senha." 
                });
            }

            // 2. Criar usuário no Supabase Auth
            const authClient = createSupabaseAuthClient();
            const { data: authData, error: authError } = await withAuthProviderTimeout(authClient.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        name: name,
                        phone: phone,
                        onboarding_required: true
                    }
                }
            }));

            if (authError) {
                console.error("Auth Register error:", authError);
                return res.status(400).json({ error: authError.message });
            }

            if (!authData.user) {
                return res.status(500).json({ error: "Erro ao criar usuário" });
            }

            const userId = authData.user.id;
            logSystemEvent('info', `Cadastro concluído: ${email}`, { user_id: userId });

            // 3. Criar ou atualizar role de cliente_saas (usando upsert para evitar erros se já existir)
            let { error: roleError } = await supabase
                .from("user_roles")
                .upsert({
                    user_id: userId,
                    role: 'cliente_saas',
                    user_name: name || email.split('@')[0], // Fallback para prefixo do email
                    phone: phone,
                    updated_at: new Date().toISOString(),
                    onboarding_completed: false,
                    onboarding_answers: null
                }, { onConflict: 'user_id' });

            if (roleError) {
                console.error("Register Role error:", roleError);
                if (roleError.code === '42703' || roleError.message?.includes('onboarding_')) {
                    const fallback = await supabase
                        .from("user_roles")
                        .upsert({
                            user_id: userId,
                            role: 'cliente_saas',
                            user_name: name || email.split('@')[0],
                            phone: phone,
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'user_id' });
                    roleError = fallback.error;
                }
                // Compatibilidade temporaria enquanto a migration de onboarding nao foi aplicada.
                if (roleError.code === '42703' || roleError.message?.includes('onboarding_')) {
                    const fallback = await supabase
                        .from("user_roles")
                        .upsert({
                            user_id: userId,
                            role: 'cliente_saas',
                            user_name: name || email.split('@')[0],
                            phone: phone,
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'user_id' });
                    roleError = fallback.error;
                }
                // Note: O erro de FK na tabela 'subscriptions' para a tabela 'users' 
                // sugere que existe uma tabela 'users' no public schema que precisa ser povoada.
                // Se o banco foi migrado e 'user_roles' não é a tabela de BK da 'users',
                // precisamos garantir que o usuário exista onde a FK aponta.
            }

            // O erro reportado pelo usuário: Key (user_id) is not present in table "users".
            // Isso indica que a tabela 'subscriptions' tem uma FK para 'public.users'.
            // Vamos tentar inserir na tabela users se ela existir, ou verificar o schema.
            // Para resolver o erro imediato sem mudar o banco, vamos tentar inserir em 'users' se falhar em 'subscriptions'
            
            try {
                // Tentativa de garantir que a entrada em 'subscriptions' funcione (Upsert para evitar duplicidade)
                const { error: subError } = await supabase
                    .from("subscriptions")
                    .upsert({
                        user_id: userId,
                        tier: 'free',
                        status: 'active',
                        updated_at: new Date().toISOString()
                    }, { onConflict: 'user_id' });

                if (subError) {
                    console.error("Register Subscription error:", subError);
                    // Se o erro for de FK, pode ser que precise de um insert em public.users
                    if (subError.code === '23503') {
                         console.warn("Detected FK error on subscriptions. Potential missing public.users record.");
                    }
                }
            } catch (e) {
                console.error("Unexpected error in subscription insert:", e);
            }

            return res.json({
                success: true,
                message: "Cadastro realizado com sucesso!",
                important: "⚠️ VERIFIQUE SEU E-MAIL: Enviamos um link de confirmação. Você só conseguirá acessar o painel após clicar no link.",
                user: authData.user,
                session: authData.session,
                roleData: {
                    role: 'cliente_saas',
                    user_name: name || email.split('@')[0],
                    is_active: true,
                    linked_owner_id: null,
                    onboarding_completed: false,
                    onboarding_answers: null,
                    tier: 'free'
                }
            });

        } catch (error: any) {
            console.error("Register Error:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }

    // PUT /api/auth/onboarding
    async saveOnboarding(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;
            const answers = req.body?.answers;
            const requiredKeys = ['business', 'monthly_revenue', 'goal', 'experience'];

            if (!userId) {
                return res.status(401).json({ error: "Não autenticado" });
            }

            if (!answers || typeof answers !== 'object' || Array.isArray(answers) ||
                requiredKeys.some((key) => typeof answers[key] !== 'string' || !answers[key].trim())) {
                return res.status(400).json({ error: "Todas as perguntas devem ser respondidas" });
            }

            const { error } = await supabase
                .from('user_roles')
                .update({
                    onboarding_completed: true,
                    onboarding_answers: answers,
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', userId);

            if (error && error.code !== '42703' && !error.message?.includes('onboarding_')) {
                throw error;
            }

            const { error: metadataError } = await supabase.auth.admin.updateUserById(userId, {
                user_metadata: { onboarding_required: false }
            });

            if (metadataError) throw metadataError;

            return res.json({ success: true, onboarding_completed: true });
        } catch (error: any) {
            console.error("Onboarding Error:", error);
            return res.status(500).json({ error: "Não foi possível salvar o onboarding" });
        }
    }

    // POST /api/auth/login
    async login(req: Request, res: Response) {
        try {
            const { email, password } = req.body;

            if (!email || !password) {
                return res.status(400).json({ error: "Email e senha são obrigatórios" });
            }

            const authClient = createSupabaseAuthClient();
            const { data, error } = await withAuthProviderTimeout(authClient.auth.signInWithPassword({
                email,
                password
            }));

            if (error) {
                console.error("Supabase Auth Error:", error.message, error.status);
                return res.status(401).json({ error: error.message });
            }

            if (data.user) {
                console.log(`[Login] auth.signIn successful for: ${email} (ID: ${data.user.id})`);
            } else {
                console.error("[Login] auth.signIn returned success but no user data");
                return res.status(500).json({ error: "Erro interno no provedor de autenticação" });
            }

            // Check role and status
            const { data: roleData, error: roleError } = await (supabase
                .from('user_roles') as any)
                .select('role, is_active, user_name, linked_owner_id')
                .eq('user_id', data.user.id)
                .maybeSingle();

            if (roleError) {
                console.error("[Login] Error fetching user role:", roleError);
                // Continue despite role error to avoid blocking login if it's just a query error
            }

            if (!roleData) {
                console.warn(`[Login] No role record found for user ${email}`);
            }

            const { data: onboardingData, error: onboardingError } = await (supabase
                .from('user_roles') as any)
                .select('onboarding_completed, onboarding_answers')
                .eq('user_id', data.user.id)
                .maybeSingle();

            if (onboardingError) {
                console.error("[Login] Error fetching onboarding:", onboardingError);
            }

            const onboardingCompleted = onboardingData?.onboarding_completed ?? (data.user.user_metadata?.onboarding_required === true ? false : true);

            if (roleData && roleData.is_active === false && roleData.role !== 'admin' && roleData.role !== 'funcionario') {
                console.warn(`❌ [Login] Bloqueando login de usuário inativo: ${email}`);
                await authClient.auth.signOut();
                return res.status(403).json({ error: "Sua conta está inativa. Entre em contato com o suporte." });
            }

            // Buscar tier da tabela subscriptions
            const { data: subData } = await (supabase as any)
                .from("subscriptions")
                .select("tier, status, current_period_end, billing_failure_date")
                .eq("user_id", data.user.id)
                .maybeSingle();

            let currentTier = "free";
            if (subData?.tier === 'pro' || subData?.tier === 'full') {
                const now = new Date();
                const periodEnd = subData.current_period_end ? new Date(subData.current_period_end) : null;
                const failureDate = subData.billing_failure_date ? new Date(subData.billing_failure_date) : null;

                const isActive = subData.status === 'active' || subData.status === 'trialing';
                const isCanceledButValid = subData.status === 'canceled' && periodEnd && periodEnd > now;

                let isGracePeriod = false;
                if (subData.status === 'past_due' && failureDate) {
                    const diffDays = Math.floor((now.getTime() - (failureDate?.getTime() || 0)) / (1000 * 60 * 60 * 24));
                    isGracePeriod = diffDays <= 5;
                }

                if (isActive || isCanceledButValid || isGracePeriod) {
                    currentTier = subData.tier;
                }
            }

            // Ensure we return a structured response even with missing roleData
            const role = roleData?.role || null;
            const userName = roleData?.user_name || null;
            const isActive = roleData?.is_active ?? true;
            const linkedOwnerId = roleData?.linked_owner_id || null;

            const responsePayload = {
                ...data, // includes user and session
                roleData: {
                    role,
                    user_name: userName,
                    is_active: isActive,
                    linked_owner_id: linkedOwnerId,
                    extra_access: await extraAccessOf(data.user.id),
                    onboarding_completed: onboardingCompleted,
                    onboarding_answers: onboardingData?.onboarding_answers || null,
                    tier: currentTier
                }
            };

            console.log(`[Login] Returning response for ${email}. Final Role: ${role || 'OUTRO'}`);
            
            // Final check: if everything is fine, send it. res.json should not fail.
            return res.json(responsePayload);
        } catch (error: any) {
            console.error("[Login] Critical Error in login method:", error);
            if (!res.headersSent) {
                const isTimeout = error?.code === "AUTH_PROVIDER_TIMEOUT";
                return res.status(isTimeout ? 504 : 500).json({
                    error: isTimeout ? error.message : "Erro interno no servidor ao processar login",
                    code: error?.code,
                });
            }
        }
    }

    // POST /api/auth/forgot-password
    async forgotPassword(req: Request, res: Response) {
        try {
            const email = typeof req.body.email === "string"
                ? req.body.email.trim().toLowerCase()
                : "";

            if (!email) {
                return res.status(400).json({ error: "Email é obrigatório" });
            }

            const frontendUrl = (process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL || "https://painel.mercadomind.com.br")
                .replace(/\/$/, "");

            const authClient = createSupabaseAuthClient();
            const { error } = await withAuthProviderTimeout(authClient.auth.resetPasswordForEmail(email, {
                redirectTo: `${frontendUrl}/reset-password`,
            }));

            if (error) {
                console.error("[ForgotPassword] Erro ao solicitar recuperação:", error.message);
                return res.status(400).json({ error: "Não foi possível enviar o email de recuperação" });
            }

            // A resposta é intencionalmente genérica para não revelar quais emails estão cadastrados.
            return res.json({
                message: "Se o email existir, um link de recuperação será enviado",
            });
        } catch (error: any) {
            console.error("[ForgotPassword] Erro interno:", error);
            return res.status(500).json({ error: "Erro interno ao solicitar recuperação de senha" });
        }
    }

    // POST /api/auth/reset-password
    async resetPassword(req: Request, res: Response) {
        try {
            const { password } = req.body;
            const authHeader = req.headers.authorization;

            if (typeof password !== "string" || password.length < 6) {
                return res.status(400).json({ error: "A nova senha deve ter no mínimo 6 caracteres" });
            }

            if (!authHeader?.startsWith("Bearer ")) {
                return res.status(401).json({ error: "Token de autenticação não fornecido" });
            }

            const token = authHeader.slice(7).trim();
            if (!token) {
                return res.status(401).json({ error: "Token de autenticação inválido" });
            }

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
            logSystemEvent('info', `Senha atualizada para o usuário: ${user.email}`, { user_id: user.id });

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

            const user = (users.users as any[]).find(u => u.email === email);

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

            const frontendUrl = process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL || "http://localhost:8080";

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

            // Validate user has admin, funcionario, or aluno_white_label role
            const { data: userRoleData, error: userRoleError } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (userRoleError || !userRoleData || !['admin', 'funcionario', 'aluno_white_label'].includes(userRoleData.role)) {
                console.error("User role validation failed", { userRoleError, userRoleData });
                return res.status(403).json({ error: 'Forbidden: Admin, Funcionário or Aluno White Label role required' });
            }

            // Se for aluno white label, verificar se tem licenças disponíveis
            let licenseData = null;
            if (userRoleData.role === 'aluno_white_label') {
                const { data } = await supabase
                    .from('white_label_licenses')
                    .select('total_slots, used_slots')
                    .eq('owner_id', user.id)
                    .single();
                licenseData = data;

                if (!licenseData || licenseData.used_slots >= licenseData.total_slots) {
                    return res.status(400).json({ error: 'Você excedeu o limite de licenças disponíveis. Adquira mais licenças para adicionar novos clientes.' });
                }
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

            let normalizedRole = rawRole === 'cliente' ? 'cliente' : rawRole === 'admin' ? 'admin' : 'funcionario';
            // Só áreas (sem cargo): vê apenas as áreas marcadas. Só o admin cria.
            if (rawRole === 'acessos' && userRoleData.role === 'admin') normalizedRole = 'acessos';
            if (normalizedRole === 'acessos' && !cleanExtraAccess(requestBody.extra_access).length) return res.status(400).json({ error: "Marque pelo menos uma área (Marketing, Comercial, Meta ou Processos)." });
            let linkedOwnerId = (requestBody.linked_owner_id ?? requestBody.linkedOwnerId ?? requestBody.linkedOwner ?? requestBody.owner_id) || null;

            // Aluno White Label restrictions
            if (userRoleData.role === 'aluno_white_label') {
                normalizedRole = 'cliente_white_label';
                linkedOwnerId = user.id; // Force link to the Aluno creating the account
            }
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
            let authData: any = await supabase.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
            });

            if (authData.error) {
                // Se o usuário já existir, vamos tentar atualizar a senha dele em vez de dar erro
                // Isso resolve o problema de tentativas que falharam no meio do caminho
                if (authData.error.message.includes("already registered") || authData.error.message.includes("already exists")) {
                    console.log("[CreateEmployee] Usuário já registrado, tentando recuperar ID e atualizar senha...");
                    const { data: listUsers } = await supabase.auth.admin.listUsers();
                    const existingUser = listUsers?.users?.find((u: any) => u.email === email);
                    
                    if (existingUser) {
                        console.log(`[CreateEmployee] Usuário encontrado: ${existingUser.id}. Atualizando senha.`);
                        const { data: updateData, error: updateError } = await supabase.auth.admin.updateUserById(
                            existingUser.id,
                            { password }
                        );
                        if (updateError) {
                            return res.status(400).json({ error: "Usuário já existe e não foi possível atualizar sua senha: " + updateError.message });
                        }
                        authData = { data: { user: existingUser }, error: null };
                    } else {
                        return res.status(400).json({ error: authData.error.message });
                    }
                } else {
                    console.error("Auth error:", authData.error);
                    return res.status(400).json({ error: authData.error.message });
                }
            }
            
            const authUser = authData.data?.user;

            if (!authUser) {
                return res.status(500).json({ error: "Erro ao criar ou recuperar usuário" });
            }

            console.log("User ready (new or recovered):", authUser.id);
            logSystemEvent('info', `Cadastro/Recuperação concluído: ${email}`, { user_id: authUser.id });

            // Enviar e-mail de Boas-vindas
            try {
                await EmailService.sendWelcomeEmail(email, userName || email.split('@')[0]);
            } catch (emailErr) {
                console.error("[AuthController] Erro ao enviar boas-vindas para funcionário/cliente:", emailErr);
            }

            // Prepare role data
            const roleInsertData: any = {
                user_id: authUser.id,
                role: normalizedRole,
                user_name: userName || email.split('@')[0], // Fallback para prefixo do email
            };
            // Acessos extras (Marketing, Comercial, Meta): só o admin libera.
            const extraAccess = userRoleData.role === 'admin' ? cleanExtraAccess(requestBody.extra_access) : [];
            if (extraAccess.length) roleInsertData.extra_access = extraAccess;

            if ((normalizedRole === 'cliente' || normalizedRole === 'cliente_white_label') && linkedOwnerId) {
                roleInsertData.linked_owner_id = linkedOwnerId;
                console.log("Linking cliente/cliente_white_label to owner:", linkedOwnerId);
            }

            // Insert role in user_roles table (using upsert with onConflict to prevent unique constraint errors)
            const { data: roleData, error: roleError } = await supabase
                .from("user_roles")
                .upsert(roleInsertData, { onConflict: 'user_id' })
                .select();

            if (roleError) {
                console.error("Role insertion error:", JSON.stringify(roleError));
                // Não deletamos mais o usuário aqui para permitir que o admin tente novamente e o upsert resolva
                return res.status(500).json({
                    error: "Erro ao atribuir função ao usuário",
                    details: roleError.message
                });
            }

            // If cliente, create a blank ml_tokens record with contract information
            if ((normalizedRole === 'cliente' || normalizedRole === 'cliente_white_label')) {
                console.log("Creating initial ml_tokens for new client with contract data...");
                const { error: insertTokenError } = await supabase
                    .from('ml_tokens')
                    .insert({
                        owner_id: authUser.id, // ID do novo cliente
                        reunioes,
                        anuncios,
                        pesquisa_mercado: pesquisaMercado,
                        plano,
                        format_contrat: formatContrat,
                        list_id: listId,
                        data_inicio: dataInicio,
                        data_conclusao: dataConclusao,
                        contract_value: requestBody.contract_value || 0
                    });

                if (insertTokenError) {
                    console.error("Error creating initial ml_tokens:", insertTokenError);
                }
            }

            // Definir tier da subscription conforme o tipo de usuário:
            // - cliente e cliente_white_label (gestão) → full
            // - outros (funcionario, etc.) → free
            const subscriptionTier =
                (normalizedRole === 'cliente' || normalizedRole === 'cliente_white_label')
                    ? 'full'
                    : 'free';

            console.log(`Creating subscription for new user ${authUser.id} with tier: ${subscriptionTier}`);
            try {
                const { error: subInsertError } = await supabase
                    .from('subscriptions' as any)
                    .upsert({
                        user_id: authUser.id,
                        tier: subscriptionTier,
                        status: 'active',
                        updated_at: new Date().toISOString()
                    }, { onConflict: 'user_id' });

                if (subInsertError) {
                    console.error("Error creating subscription for employee/client:", subInsertError);
                } else {
                    console.log(`Subscription criada com sucesso: user=${authUser.id}, tier=${subscriptionTier}`);
                }
            } catch (subErr) {
                console.error("Unexpected error creating subscription:", subErr);
            }

            // Atualizar contagem de licenças se for aluno white label
            if (userRoleData.role === 'aluno_white_label' && licenseData) {
                await supabase
                    .from('white_label_licenses')
                    .update({ used_slots: licenseData.used_slots + 1 })
                    .eq('owner_id', user.id);
            }

            return res.json({
                success: true,
                message: `${normalizedRole === 'cliente' ? 'Cliente' : 'Funcionário'} cadastrado com sucesso`,
                user_id: authUser.id,
                role_assigned: true
            });

        } catch (error: any) {
            console.error("=== ERROR IN CREATE-EMPLOYEE ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }

    // GET /api/auth/users
    async listUsers(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: 'Unauthorized' });

            const { data: adminCheck } = await supabase.from('user_roles').select('role').eq('user_id', user.id).single();
            if (adminCheck?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });

            // Busca usuários, assinaturas, dados de autenticação e contagens globais
            const [usersRes, subsRes, listingsCount, pricingCount, errorsCount, authUsersRes] = await Promise.all([
                supabase.from('user_roles').select('*').order('created_at', { ascending: false }),
                supabase.from('subscriptions' as any).select('*'),
                supabase.from('ml_listings').select('id', { count: 'exact', head: true }),
                supabase.from('item_pricing').select('id', { count: 'exact', head: true }),
                supabase.from('system_logs').select('id', { count: 'exact', head: true }).eq('level', 'error'),
                supabase.auth.admin.listUsers({ perPage: 1000 })
            ]);

            if (usersRes.error) throw usersRes.error;
            if (listingsCount.error) console.error("Error listingCount:", listingsCount.error);
            if (pricingCount.error) console.error("Error pricingCount:", pricingCount.error);

            // Log de depuração para ver se realmente há dados
            const { data: sampleListing } = await supabase.from('ml_listings').select('id').limit(1);
            console.log(`[DashboardStats] Listings Count: ${listingsCount.count}, Sample Item:`, sampleListing?.[0] || 'NONE');

            const subscriptions = subsRes.data || [];
            const authUsers = authUsersRes.data?.users || [];
            
            // Mapeia usuários com seus respectivos tiers e e-mails do Auth
            const usersWithTiers = (usersRes.data || []).map(u => {
                const sub = subscriptions.find((s: any) => s.user_id === u.user_id);
                const authUser = authUsers.find((au: any) => au.id === u.user_id);
                return {
                    ...u,
                    email: authUser?.email || u.email || '---',
                    tier: sub?.tier || 'free',
                    status_pagamento: sub?.status || 'inactive'
                };
            });

            // Gerar estatísticas para o dashboard (Mapeamento solicitado pelo usuário)
            const stats = {
                totalUsers: usersWithTiers.length,
                gestaoClients: usersWithTiers.filter(u => u.role === 'cliente').length,
                alunos: usersWithTiers.filter(u => u.role === 'aluno_white_label').length,
                clienteAluno: usersWithTiers.filter(u => u.role === 'cliente_white_label').length,
                saasClients: usersWithTiers.filter(u => u.role === 'cliente_saas').length,
                staffUsers: usersWithTiers.filter(u => u.role === 'funcionario').length,
                totalListings: listingsCount.count || 0,
                totalPriced: pricingCount.count || 0,
                totalErrors: errorsCount.count || 0
            };

            return res.json({ 
                users: usersWithTiers,
                stats,
                errors: {
                    listings: listingsCount.error,
                    pricing: pricingCount.error
                }
            });
        } catch (error: any) {
            console.error("ListUsers Error:", error);
            res.status(500).json({ error: error.message });
        }
    }

    // GET /api/auth/my-clients
    async listMyClients(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: 'Unauthorized' });

            // Busca os clientes vinculados ao usuário gestor, excluindo o próprio gestor
            const { data: clients, error } = await supabase
                .from('user_roles')
                .select('*')
                .eq('linked_owner_id', user.id)
                .eq('role', 'cliente_white_label')
                .neq('user_id', user.id);

            if (error) throw error;

            if (!clients || clients.length === 0) {
                return res.json([]);
            }

            // Busca detalhes de email nos auth.users (usando admin auth config do supabase)
            const { data: authUsers } = await supabase.auth.admin.listUsers({ perPage: 1000 });
            
            // Verifica os tokens conectados para saber o status
            const clientIds = clients.map(c => c.user_id);
            const { data: mlTokens } = await supabase
                .from('ml_tokens')
                .select('owner_id, ml_user_id, contract_value, format_contrat, data_inicio, data_conclusao, refresh_fail_count')
                .in('owner_id', clientIds);

            const results = (clients || []).map(c => {
                 const currentUsers = (authUsers?.users || []) as any[];
                 const currentTokens = (mlTokens || []) as any[];
                 const authUser = currentUsers.find(u => u.id === c.user_id);
                 const clientToken = currentTokens.find(t => t.owner_id === c.user_id);
                 const failCount = clientToken?.refresh_fail_count || 0;

                 return {
                     id: c.user_id,
                     name: c.user_name || 'Sem nome',
                     email: authUser?.email || '',
                     created_at: c.created_at,
                     has_ml_connected: !!(clientToken?.ml_user_id) && failCount < 3,
                     refresh_fail_count: failCount,
                     ml_user_id: clientToken?.ml_user_id,
                     contract_value: clientToken?.contract_value || 0,
                     format_contrat: clientToken?.format_contrat || 'N/A',
                     data_inicio: clientToken?.data_inicio || null,
                     data_conclusao: clientToken?.data_conclusao || null
                 }
            });

            return res.json(results);
        } catch (error: any) {
             console.error("Error in listMyClients:", error);
             return res.status(500).json({ error: error.message });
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
                market_research_extra_access,
                health_threshold,
                experience_threshold,
                low_stock_threshold,
                is_robot_active,
                extra_cost,
                password,
                contract_value
            } = req.body;

            if (!owner_id) {
                return res.status(400).json({ error: 'owner_id é obrigatório' });
            }


            // Validate user has access to this owner_id
            if (owner_id !== user.id) {
                const { data: userData } = await supabase
                    .from('user_roles')
                    .select('role, linked_owner_id')
                    .eq('user_id', user.id)
                    .single();

                let hasAccess = false;
                const isSysAdmin = userData && (userData.role === 'admin' || userData.role === 'funcionario');
                
                if (isSysAdmin || (userData && userData.linked_owner_id === owner_id)) {
                    hasAccess = true;
                } else {
                    // Check if current user owns the target client
                    const { data: targetClients } = await supabase
                        .from('user_roles')
                        .select('linked_owner_id')
                        .eq('user_id', owner_id);
                        
                    if (targetClients && targetClients.some(t => t.linked_owner_id === user.id)) {
                        hasAccess = true;
                    }
                }

                if (!hasAccess) {
                    return res.status(403).json({ error: 'Forbidden: No access to this owner' });
                }
            }

            // Get the current state for comparison and logging
            const { data: tokenDataArray, error: tokenError } = await supabase
                .from('ml_tokens')
                .select('*')
                .eq('owner_id', owner_id)
                .limit(1);
            
            const tokenData = tokenDataArray?.[0];

            if (tokenError || !tokenData) {
                console.error("[AuthController] Erro ao buscar ml_tokens para updateClient:", tokenError);
                return res.status(404).json({ error: 'Cliente não encontrado', details: tokenError?.message });
            }

            // Find the auth user associated with this owner (the actual client being edited)
            const { data: roleDataArray } = await supabase
                .from('user_roles')
                .select('user_id, user_name')
                .eq('user_id', owner_id)
                .limit(1);
            const roleData = roleDataArray?.[0];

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
            if (contract_value !== undefined) mlTokenUpdates.contract_value = contract_value;
            if (health_threshold !== undefined) mlTokenUpdates.health_threshold = health_threshold;
            if (experience_threshold !== undefined) mlTokenUpdates.experience_threshold = experience_threshold;
            if (low_stock_threshold !== undefined) mlTokenUpdates.low_stock_threshold = low_stock_threshold;
            if (is_robot_active !== undefined) mlTokenUpdates.is_robot_active = is_robot_active;

            if (Object.keys(mlTokenUpdates).length > 0) {
                console.log(`[AuthController] Updating ml_tokens for ${owner_id}:`, JSON.stringify(mlTokenUpdates));
                const { error: mlError } = await supabase
                    .from('ml_tokens')
                    .update(mlTokenUpdates)
                    .eq('owner_id', owner_id);

                if (mlError) {
                    console.error("Error updating ml_tokens:", mlError);
                    throw mlError;
                }

                // Se a taxa de imposto mudou, o frontend agora é responsável por solicitar o recalculo
                // via modal (api/ml/prices/recalculate-all) para garantir transparência ao usuário.
                if (tax_rate !== undefined && tax_rate !== tokenData.tax_rate) {
                    console.log(`[AuthController] Tax rate changed from ${tokenData.tax_rate} to ${tax_rate} for owner ${owner_id}. Waiting for frontend trigger.`);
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

            // Update auth email/password if provided
            if (roleData && (email !== undefined || password !== undefined)) {
                const updates: any = {};
                if (email !== undefined) updates.email = email;
                if (password !== undefined) updates.password = password;

                const { error: authUpdateError } = await supabase.auth.admin.updateUserById(
                    roleData.user_id,
                    updates
                );

                if (authUpdateError) {
                    console.error("Error updating auth user:", authUpdateError);
                    // Não travamos o fluxo por isso, mas logamos
                }
            }

            console.log("Client updated successfully");
            
            // Gera mensagem de log detalhada mostrando o que mudou
            const changes: string[] = [];
            const updatedFields = Object.keys(mlTokenUpdates);
            
            updatedFields.forEach(field => {
                const oldValue = tokenData[field];
                const newValue = mlTokenUpdates[field];
                
                // Só loga se o valor realmente mudou (evita logar undefined ou mesmo valor)
                if (oldValue !== newValue) {
                    let fieldLabel = field;
                    if (field === 'tax_rate') fieldLabel = 'Imposto';
                    if (field === 'health_threshold') fieldLabel = 'Saúde (Threshold)';
                    if (field === 'experience_threshold') fieldLabel = 'Experiência (Threshold)';
                    if (field === 'low_stock_threshold') fieldLabel = 'Estoque Baixo';
                    if (field === 'is_robot_active') fieldLabel = 'Robô Ativo';
                    if (field === 'plano') fieldLabel = 'Plano';
                    
                    changes.push(`${fieldLabel} de: ${oldValue !== undefined ? oldValue : 'nulo'} para ${newValue}`);
                }
            });

            if (changes.length > 0) {
                const logMessage = `Configurações atualizadas para ${owner_id}: ${changes.join(' | ')}`;
                logSystemEvent('info', logMessage, { admin_id: user.id, updates: mlTokenUpdates });
            } else {
                logSystemEvent('info', `Cliente ${owner_id} atualizado (sem mudanças detectadas nos campos principais)`, { admin_id: user.id });
            }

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

            console.log(`[DeleteClient] Iniciando exclusão cascata para owner_id: ${owner_id}`);

            // 1. Validar se o executor tem permissão (admin, funcionario ou dono do cliente)
            const { data: currentRoles } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id);

            let hasAccess = false;
            const isSysAdmin = Array.isArray(currentRoles) && currentRoles.some((r: any) => r.role === 'admin' || r.role === 'funcionario');
            
            if (isSysAdmin) {
                hasAccess = true;
            } else {
                const { data: targetClients } = await supabase
                    .from('user_roles')
                    .select('linked_owner_id')
                    .eq('user_id', owner_id);
                    
                if (targetClients && targetClients.some(t => t.linked_owner_id === user.id)) {
                    hasAccess = true;
                }
            }

            if (!hasAccess) {
                return res.status(403).json({ error: 'Proibido: Sem permissão para excluir este cliente' });
            }

            // 2. Identificar o ID do usuário no Supabase Auth
            let authUserId: string | null = null;

            // Tentar encontrar por linked_owner_id (fluxo antigo ou vinculado)
            const { data: roleByLinkedArray } = await supabase
                .from('user_roles')
                .select('user_id')
                .eq('linked_owner_id', owner_id)
                .in('role', ['cliente', 'cliente_saas'])
                .limit(1);

            const roleByLinked = roleByLinkedArray?.[0];

            if (roleByLinked) {
                authUserId = roleByLinked.user_id;
            } else {
                // Tentar ver se o owner_id é um UUID válido que existe no Auth
                try {
                    const { data: authUser } = await supabase.auth.admin.getUserById(owner_id);
                    if (authUser?.user) {
                        authUserId = owner_id;
                    }
                } catch (e) {
                    // Não é um UUID ou não existe
                }

                if (!authUserId) {
                    // Tentar encontrar por user_id em user_roles diretamente
                    const { data: roleByUserId } = await supabase
                        .from('user_roles')
                        .select('user_id')
                        .eq('user_id', owner_id)
                        .maybeSingle();
                    if (roleByUserId) authUserId = roleByUserId.user_id;
                }
            }

            console.log(`[DeleteClient] ID de autenticação identificado: ${authUserId || 'Nenhum'}`);

            // Contrato ativo em Jurídico › Contratos: não exclui (o faturamento depende dele).
            const { data: activeContracts, error: activeError } = await supabase.from('contracts')
                .select('id, ml_tokens!inner(owner_id)').eq('status', 'ativo').eq('ml_tokens.owner_id', owner_id).limit(1);
            if (activeError) throw activeError;
            if (activeContracts && activeContracts.length) {
                return res.status(409).json({ error: 'Este cliente tem contrato ativo em Jurídico › Contratos. Cancele o contrato (com data e motivo) antes de excluir o cliente.' });
            }

            // 3. Deletar Dados em Cascata (Ordem: Tabelas dependentes primeiro)

            // item_pricing
            await supabase.from('item_pricing').delete().eq('owner_id', owner_id);
            console.log("✓ item_pricing limpo");

            // action_logs
            await supabase.from('action_logs').delete().eq('owner_id', owner_id);
            console.log("✓ action_logs limpos");

            // plans_action
            await supabase.from('plans_action').delete().eq('owner_id', owner_id);
            console.log("✓ plans_action limpos");

            // market_research (se existir coluna owner_id)
            try {
                await supabase.from('market_research').delete().eq('owner_id', owner_id);
                console.log("✓ market_research limpo");
            } catch (e) {
                console.warn("! Erro ao limpar market_research (coluna pode não existir)");
            }

            // subscriptions
            if (authUserId) {
                await supabase.from('subscriptions').delete().eq('user_id', authUserId);
                console.log("✓ subscriptions limpas");
            }

            // ml_tokens: contratos não podem ser apagados (histórico financeiro). O contrato guarda o nome da loja,
            // então o vínculo é solto antes de excluir o cliente. Contrato ativo bloqueia: cancele antes.
            const { data: tokenRows, error: tokenLookupError } = await supabase.from('ml_tokens').select('id').eq('owner_id', owner_id);
            if (tokenLookupError) throw tokenLookupError;
            const tokenIds = (tokenRows || []).map((t: any) => t.id);
            if (tokenIds.length) {
                const { error: unlinkLinksError } = await supabase.from('client_onboarding_links').update({ ml_token_id: null }).in('ml_token_id', tokenIds);
                if (unlinkLinksError) throw unlinkLinksError;
                const { error: unlinkClientLinksError } = await supabase.from('client_links').update({ ml_token_id: null }).in('ml_token_id', tokenIds);
                if (unlinkClientLinksError) throw unlinkClientLinksError;
                const { error: unlinkContractsError } = await supabase.from('contracts').update({ ml_token_id: null }).in('ml_token_id', tokenIds).neq('status', 'ativo');
                if (unlinkContractsError) throw unlinkContractsError;
            }
            const { error: tokenDeleteError } = await supabase.from('ml_tokens').delete().eq('owner_id', owner_id);
            if (tokenDeleteError) throw new Error(`Não foi possível excluir o cliente: ${tokenDeleteError.message}`);
            console.log("✓ ml_tokens excluído");

            // user_roles e auth final
            if (authUserId) {
                // user_roles
                await supabase.from('user_roles').delete().eq('user_id', authUserId);
                console.log("✓ user_roles excluído");

                // Supabase Auth (O usuário real)
                const { error: authError } = await supabase.auth.admin.deleteUser(authUserId);
                if (authError) {
                    console.error("! Erro ao excluir usuário no Auth:", authError);
                } else {
                    console.log("✓ Usuário removido do Supabase Authentication");
                }
            } else {
                // Se não achamos authUserId, ainda tentamos limpar user_roles pelo owner_id caso coincidam
                await supabase.from('user_roles').delete().eq('linked_owner_id', owner_id);
            }

            logSystemEvent('warn', `Cliente/Usuário removido permanentemente: ${owner_id}`, { admin_id: user.id });

            return res.json({
                success: true,
                message: 'Cliente e todos os dados vinculados foram excluídos com sucesso.'
            });

        } catch (error: any) {
            console.error("=== ERRO NA EXCLUSÃO DE CLIENTE ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno ao processar exclusão" });
        }
    }

    // PUT /api/auth/update-user (Generic)
    async updateUser(req: AuthenticatedRequest, res: Response) {
        try {
            const executor = req.user;
            if (!executor) return res.status(401).json({ error: 'Unauthorized' });

            const { data: executorRole } = await supabase.from('user_roles').select('role').eq('user_id', executor.id).single();
            if (executorRole?.role !== 'admin') return res.status(403).json({ error: 'Forbidden: Admin access required' });

            const { user_id, role, is_active, tier, name, extra_access } = req.body;
            if (!user_id) return res.status(400).json({ error: 'user_id é obrigatório' });

            console.log(`[UpdateUser] Updating user ${user_id} by admin ${executor.id}`);

            // 1. Update user_roles
            const roleUpdates: any = {};
            if (role !== undefined) roleUpdates.role = role;
            if (is_active !== undefined) roleUpdates.is_active = is_active;
            if (name !== undefined) roleUpdates.user_name = name;
            if (extra_access !== undefined) roleUpdates.extra_access = cleanExtraAccess(extra_access);
            if (role === 'admin') roleUpdates.extra_access = []; // admin já vê tudo
            if (role === 'acessos' && !(roleUpdates.extra_access || []).length) return res.status(400).json({ error: "Marque pelo menos uma área (Marketing, Comercial, Meta ou Processos)." });

            if (Object.keys(roleUpdates).length > 0) {
                const { error: roleError } = await supabase
                    .from('user_roles')
                    .update(roleUpdates)
                    .eq('user_id', user_id);
                if (roleError) throw roleError;
            }

            // 2. Update tier in subscriptions
            if (tier !== undefined) {
                const { data: existingSub } = await (supabase.from('subscriptions' as any) as any)
                    .select('id')
                    .eq('user_id', user_id)
                    .maybeSingle();

                if (existingSub) {
                    await (supabase.from('subscriptions' as any) as any).update({ tier }).eq('id', existingSub.id);
                } else {
                    await (supabase.from('subscriptions' as any) as any).insert({ user_id, tier, status: 'active' });
                }
            }

            logSystemEvent('info', `Usuário ${user_id} atualizado por admin ${executor.id}`, { updates: req.body });

            return res.json({ success: true, message: 'Usuário atualizado com sucesso' });
        } catch (error: any) {
            console.error("[UpdateUser] Error:", error);
            res.status(500).json({ error: error.message });
        }
    }
}
