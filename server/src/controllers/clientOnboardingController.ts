import { Request, Response } from "express";
import { supabase } from "../config/supabase";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { ClientOnboardingClickUpService } from "../services/clientOnboardingClickupService";
import {
    ClientPlanType,
    createClientOnboardingToken,
    verifyClientOnboardingToken,
} from "../utils/onboardingToken";

const PLAN_LABELS: Record<ClientPlanType, string> = {
    market_research: "Pesquisa de mercado",
    management: "Gestão",
    advertising: "Publicidade",
};

const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_LOGO_SIZE = 5 * 1024 * 1024;

function errorMessage(error: unknown, fallback: string) {
    return error instanceof Error ? error.message : fallback;
}

function normalizeStoreName(value: string) {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.+|\.+$/g, "")
        .replace(/\.{2,}/g, ".");
}

function passwordStoreName(value: string) {
    return normalizeStoreName(value).replace(/\./g, "");
}

function requiredText(value: unknown, label: string) {
    const normalized = String(value ?? "").trim();
    if (!normalized) throw new Error(`${label} é obrigatório`);
    return normalized;
}

function requiredNumber(value: unknown, label: string) {
    if (value === undefined || value === null || value === "") {
        throw new Error(`${label} é obrigatório`);
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`${label} deve ser um número maior ou igual a zero`);
    }
    return parsed;
}

async function findAuthUserByEmail(email: string) {
    for (let page = 1; page <= 10; page += 1) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        const match = data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
        if (match) return match;
        if (data.users.length < 1000) return null;
    }
    throw new Error("Não foi possível concluir a verificação de e-mail");
}

export class ClientOnboardingController {
    async createForm(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: "Unauthorized" });

            const { data: roleData, error: roleError } = await supabase
                .from("user_roles")
                .select("role")
                .eq("user_id", user.id)
                .single();
            if (roleError || !roleData || !["admin", "funcionario"].includes(roleData.role)) {
                return res.status(403).json({ error: "Apenas administradores e funcionários podem gerar formulários" });
            }

            const planType = String(req.body?.plan_type || "") as ClientPlanType;
            if (!PLAN_LABELS[planType]) {
                return res.status(400).json({ error: "Selecione um plano válido" });
            }

            const { token, payload } = createClientOnboardingToken(planType, user.id);
            const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
            return res.status(201).json({
                success: true,
                plan_type: planType,
                plan_label: PLAN_LABELS[planType],
                expires_at: new Date(payload.expiresAt * 1000).toISOString(),
                form_url: `${frontendUrl}/cadastro-cliente/${encodeURIComponent(token)}`,
            });
        } catch (error: unknown) {
            console.error("[ClientOnboarding] Error generating form:", error);
            return res.status(500).json({ error: errorMessage(error, "Erro ao gerar formulário") });
        }
    }

    async getForm(req: Request, res: Response) {
        try {
            const payload = verifyClientOnboardingToken(req.params.token);
            return res.json({
                valid: true,
                plan_type: payload.planType,
                plan_label: PLAN_LABELS[payload.planType],
                expires_at: new Date(payload.expiresAt * 1000).toISOString(),
            });
        } catch (error: unknown) {
            return res.status(400).json({ error: errorMessage(error, "Link inválido") });
        }
    }

    async submitForm(req: Request, res: Response) {
        let createdAuthUserId: string | null = null;
        try {
            const payload = verifyClientOnboardingToken(req.params.token);
            const logo = req.file;
            if (!logo) return res.status(400).json({ error: "Logo da empresa é obrigatória" });
            if (!ALLOWED_LOGO_TYPES.has(logo.mimetype)) {
                return res.status(400).json({ error: "A logo deve ser PNG, JPG ou WEBP" });
            }
            if (logo.size > MAX_LOGO_SIZE) {
                return res.status(400).json({ error: "A logo deve ter no máximo 5 MB" });
            }

            const storeName = requiredText(req.body.store_name, "Nome da loja");
            const responsibleName = requiredText(req.body.responsible_name, "Nome do responsável");
            const responsiblePhone = requiredText(req.body.responsible_phone, "Telefone do responsável");
            const storeNiche = requiredText(req.body.store_niche, "Nicho da loja");
            const taxRate = requiredNumber(req.body.tax_rate, "Alíquota de imposto");
            const marketResearchQuantity = requiredNumber(req.body.market_research_quantity, "Quantidade de pesquisas");
            const advertisingQuantity = requiredNumber(req.body.advertising_quantity, "Quantidade de anúncios");

            if (taxRate > 100) return res.status(400).json({ error: "Alíquota de imposto deve estar entre 0 e 100" });
            if (payload.planType === "market_research" && marketResearchQuantity <= 0) {
                return res.status(400).json({ error: "O plano Pesquisa de mercado exige ao menos uma pesquisa" });
            }
            if (payload.planType === "advertising" && advertisingQuantity <= 0) {
                return res.status(400).json({ error: "O plano Publicidade exige ao menos um anúncio" });
            }
            if (payload.planType === "management" && (marketResearchQuantity <= 0 || advertisingQuantity <= 0)) {
                return res.status(400).json({ error: "O plano Gestão exige pesquisas e anúncios maiores que zero" });
            }

            const emailPrefix = normalizeStoreName(storeName);
            const passwordPrefix = passwordStoreName(storeName);
            if (!emailPrefix || !passwordPrefix) {
                return res.status(400).json({ error: "Nome da loja não gera credenciais válidas" });
            }
            const email = `${emailPrefix}@mercadomind.com.br`;
            const password = `${passwordPrefix}.Mind996@`;

            if (await findAuthUserByEmail(email)) {
                return res.status(409).json({ error: `Já existe um usuário com o e-mail ${email}` });
            }

            const folder = await ClientOnboardingClickUpService.createFolder(storeName);
            if (!folder?.id) throw new Error("O ClickUp não retornou o ID da pasta criada");

            const [advertisingList, generalList] = await Promise.all([
                ClientOnboardingClickUpService.createList(folder.id, "Demanda Anúncio"),
                ClientOnboardingClickUpService.createList(folder.id, "Demanda Gerais"),
            ]);
            if (!advertisingList?.id || !generalList?.id) {
                throw new Error("O ClickUp não retornou os IDs das listas criadas");
            }

            const taskDescription = [
                `PLANO: ${PLAN_LABELS[payload.planType]}`,
                "",
                "LOJA",
                `Nome: ${storeName}`,
                `Nicho: ${storeNiche}`,
                `Alíquota: ${taxRate}%`,
                "",
                "RESPONSÁVEL",
                `Nome: ${responsibleName}`,
                `Telefone: ${responsiblePhone}`,
                "",
                "CONTRATAÇÃO",
                `Pesquisas: ${marketResearchQuantity}`,
                `Anúncios: ${advertisingQuantity}`,
                "",
                "ACESSO AO PAINEL",
                `E-mail: ${email}`,
                `Senha: ${password}`,
            ].join("\n");

            const task = await ClientOnboardingClickUpService.createTaskWithLogo(
                generalList.id,
                {
                    name: `Onboarding — ${storeName}`,
                    description: taskDescription,
                },
                logo
            );

            const { data: authData, error: authError } = await supabase.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
            });
            if (authError || !authData.user) throw authError || new Error("Erro ao criar usuário");
            createdAuthUserId = authData.user.id;

            const { error: roleInsertError } = await supabase.from("user_roles").upsert({
                user_id: createdAuthUserId,
                role: "cliente",
                user_name: responsibleName,
            }, { onConflict: "user_id" });
            if (roleInsertError) throw roleInsertError;

            const { error: mlTokenError } = await supabase.from("ml_tokens").insert({
                owner_id: createdAuthUserId,
                client_name: storeName,
                tax_rate: taxRate,
                reunioes: 0,
                anuncios: advertisingQuantity,
                pesquisa_mercado: marketResearchQuantity,
                plano: PLAN_LABELS[payload.planType],
                list_id: folder.id,
                format_contrat: "mensal",
            });
            if (mlTokenError) throw mlTokenError;

            const { error: subscriptionError } = await supabase.from("subscriptions").upsert({
                user_id: createdAuthUserId,
                tier: "full",
                status: "active",
                updated_at: new Date().toISOString(),
            }, { onConflict: "user_id" });
            if (subscriptionError) throw subscriptionError;

            return res.status(201).json({
                success: true,
                credentials: { email, password },
                login_url: `${(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "")}/login`,
                clickup: {
                    folder_id: folder.id,
                    advertising_list_id: advertisingList.id,
                    general_list_id: generalList.id,
                    task_id: task.id,
                },
            });
        } catch (error: unknown) {
            console.error("[ClientOnboarding] Provisioning error:", error);
            if (createdAuthUserId) {
                await Promise.all([
                    supabase.from("subscriptions").delete().eq("user_id", createdAuthUserId),
                    supabase.from("ml_tokens").delete().eq("owner_id", createdAuthUserId),
                    supabase.from("user_roles").delete().eq("user_id", createdAuthUserId),
                ]);
                const { error: cleanupError } = await supabase.auth.admin.deleteUser(createdAuthUserId);
                if (cleanupError) console.error("[ClientOnboarding] Auth cleanup error:", cleanupError);
            }
            return res.status(500).json({
                error: errorMessage(error, "Erro ao concluir o cadastro"),
                note: "Se a falha ocorreu após o ClickUp, revise a pasta criada antes de tentar novamente.",
            });
        }
    }
}
