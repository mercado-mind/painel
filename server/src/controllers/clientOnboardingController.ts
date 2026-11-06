import { Request, Response } from "express";
import { supabase } from "../config/supabase";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { ClientOnboardingClickUpService, ClickUpTaskPayload } from "../services/clientOnboardingClickupService";
import { ClientOnboardingGoogleSheetsService } from "../services/clientOnboardingGoogleSheetsService";
import { isTransientError, withRetry } from "../utils/retry";
import {
    ClientContractType,
    ClientPlanType,
    hashClientOnboardingToken,
    verifyClientOnboardingToken,
    type ClientOnboardingTokenPayload,
} from "../utils/onboardingToken";
import { contractTypeOf, isShortLinkCode, parseOnboardingContract, shortLinkCode } from "../services/onboardingContractRules";
import { ContractsService } from "../services/contractsService";
import { OnboardingStepsService } from "../services/onboardingStepsService";
import { clientStepsOpen } from "../services/onboardingStepsRules";

const LINK_LIFETIME_MS = 24 * 60 * 60 * 1000;

/**
 * Link novo: código curto (só letras e números), com plano, quantidades e contrato guardados na linha do link.
 * Link antigo (token longo assinado): continua valendo até expirar.
 */
async function resolveLinkToken(token: string): Promise<{ payload: ClientOnboardingTokenPayload; tokenHash: string }> {
    const tokenHash = hashClientOnboardingToken(token);
    if (!isShortLinkCode(token)) return { payload: verifyClientOnboardingToken(token), tokenHash };
    const { data: link, error } = await supabase.from("client_onboarding_links")
        .select("plan_type, contract_type, generated_by, created_at, expires_at, market_research_quantity, advertising_quantity")
        .eq("token_hash", tokenHash).maybeSingle();
    if (error) throw error;
    if (!link) throw new Error("Link de cadastro inválido");
    const expiresAt = Math.floor(new Date(link.expires_at).getTime() / 1000);
    if (expiresAt <= Math.floor(Date.now() / 1000)) throw new Error("Este link expirou. Solicite um novo formulário à Mercado Mind.");
    return {
        tokenHash,
        payload: {
            planType: link.plan_type as ClientPlanType, contractType: link.contract_type as ClientContractType,
            issuedBy: String(link.generated_by || ""), issuedAt: Math.floor(new Date(link.created_at).getTime() / 1000), expiresAt, nonce: "",
            marketResearchQuantity: Number(link.market_research_quantity || 0), advertisingQuantity: Number(link.advertising_quantity || 0),
        },
    };
}

const PLAN_LABELS: Record<ClientPlanType, string> = {
    market_research: "Pesquisa de mercado",
    management: "Gestão",
    advertising: "Publicidade",
};
const CONTRACT_LABELS: Record<ClientContractType, string> = { d0: "D0", monthly: "Mensal" };
const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_LOGO_SIZE = 5 * 1024 * 1024;
const INTERNAL_ASSIGNEE = 118123786;
const OPERATIONS_ASSIGNEE = 118082437;
const ALIGNMENT_ASSIGNEE = 106049124;

type ProvisioningState = Record<string, string | boolean>;
type OnboardingAuthUser = {
    id: string;
    email?: string;
    app_metadata?: Record<string, unknown>;
};

function errorMessage(error: unknown, fallback: string) {
    return error instanceof Error ? error.message : fallback;
}
function normalizeStoreName(value: string) {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").replace(/\.{2,}/g, ".");
}
function passwordStoreName(value: string) { return normalizeStoreName(value).replace(/\./g, ""); }
function requiredText(value: unknown, label: string) {
    const normalized = String(value ?? "").trim();
    if (!normalized) throw new Error(`${label} é obrigatório`);
    return normalized;
}
function requiredInteger(value: unknown, label: string) {
    if (value === undefined || value === null || value === "") throw new Error(`${label} é obrigatório`);
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${label} deve ser um número inteiro maior ou igual a zero`);
    return parsed;
}
function requiredNumber(value: unknown, label: string) {
    if (value === undefined || value === null || value === "") throw new Error(`${label} é obrigatório`);
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${label} deve ser um número maior ou igual a zero`);
    return parsed;
}
function validatePlanQuantities(planType: ClientPlanType, research: number, ads: number) {
    if (planType === "market_research" && research <= 0) throw new Error("Pesquisa de mercado exige ao menos uma pesquisa");
    if (planType === "advertising" && ads <= 0) throw new Error("Publicidade exige ao menos um anúncio");
    if (planType === "management" && (research <= 0 || ads <= 0)) throw new Error("Gestão exige pesquisas e anúncios maiores que zero");
}
function toDateOnly(date: Date) { return date.toISOString().slice(0, 10); }
function addMonths(date: Date, months: number) { const result = new Date(date); result.setUTCMonth(result.getUTCMonth() + months); return result; }

async function findAuthUserByEmail(email: string) {
    return withRetry(async () => {
        for (let page = 1; page <= 10; page += 1) {
            const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
            if (error) throw error;
            const users = data.users as OnboardingAuthUser[];
            const match = users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
            if (match) return match;
            if (users.length < 1000) return null;
        }
        throw new Error("Não foi possível concluir a verificação de e-mail");
    }, { label: "Supabase find auth user" });
}

async function withSupabaseRetry<T extends { error: unknown }>(operation: () => PromiseLike<T>, label: string) {
    return withRetry(async () => {
        const result = await operation();
        if (result.error) throw result.error;
        return result;
    }, { label });
}

async function updateLink(tokenHash: string, values: Record<string, unknown>) {
    const { error } = await withSupabaseRetry(
        () => supabase.from("client_onboarding_links").update({ ...values, updated_at: new Date().toISOString() }).eq("token_hash", tokenHash),
        "Supabase update onboarding checkpoint"
    );
    if (error) throw error;
}

async function ensureClickUpTasks(args: {
    listId: string; linkId: string; state: ProvisioningState; tokenHash: string;
    storeName: string; responsibleName: string; responsiblePhone: string; storeNiche: string;
    taxRate: number; researchQuantity: number; adsQuantity: number; planLabel: string;
    contractLabel: string; email: string; password: string; logo: Express.Multer.File;
}) {
    const { listId, linkId, tokenHash } = args;
    const state = { ...args.state };
    // Uma única leitura substitui o antigo GET da lista antes de cada uma das
    // tarefas. Além de reduzir o fan-out, permite retomar por checkpoint sem
    // duplicar recursos que já existem no ClickUp.
    const knownTasks = await ClientOnboardingClickUpService.listTasks(listId);
    const ensure = async (key: string, payload: ClickUpTaskPayload) => {
        const marker = `[onboarding:${linkId}:${key}]`;
        let task;
        try {
            task = await ClientOnboardingClickUpService.ensureTask(
                listId, marker, payload, knownTasks,
                typeof state[key] === "string" ? String(state[key]) : undefined,
            );
        } catch (error) {
            if (error instanceof Error) error.message = `ClickUp onboarding ${key}: ${error.message}`;
            throw error;
        }
        state[key] = task.id;
        await updateLink(tokenHash, { provisioning_state: state });
        return task;
    };

    const clientData = [
        `PLANO: ${args.planLabel}`, `FORMATO: ${args.contractLabel}`, "", "LOJA",
        `Nome: ${args.storeName}`, `Nicho: ${args.storeNiche}`, `Alíquota: ${args.taxRate}%`, "",
        "RESPONSÁVEL", `Nome: ${args.responsibleName}`, `Telefone: ${args.responsiblePhone}`, "",
        "CONTRATAÇÃO", `Pesquisas: ${args.researchQuantity}`, `Anúncios: ${args.adsQuantity}`, "",
        "ACESSO AO PAINEL", `E-mail: ${args.email}`, `Senha: ${args.password}`,
    ].join("\n");

    const dataTask = await ensure("task_client_data", { name: "Dados do cliente", description: clientData, assignees: [INTERNAL_ASSIGNEE] });
    if (!state.logo_attached) {
        await ClientOnboardingClickUpService.attachLogo(dataTask.id, args.logo);
        state.logo_attached = true;
        await updateLink(tokenHash, { provisioning_state: state, clickup_task_id: dataTask.id });
    }

    const internalTask = await ensure("task_internal_structure", { name: "Estrutura interna", assignees: [INTERNAL_ASSIGNEE] });
    const henriqueWelcomeMessage = [
        `Olá, ${args.responsibleName}! Seja muito bem-vindo à Mercado Mind!`,
        "A partir de agora vamos iniciar seu processo de onboarding para deixar toda a estrutura preparada e começarmos o trabalho na sua conta.",
        "O primeiro passo é preencher este formulário:",
        "[LINK DO FORMULÁRIO]",
        "É muito importante preencher todas as informações solicitadas, porque é através dele que vamos configurar seu acesso ao nosso painel e reunir tudo que precisamos para iniciar a operação.",
        "A partir de agora, vou adicionar nosso time operacional no grupo, que irá acompanhar o preenchimento, revisar os acessos e orientar você caso exista alguma pendência durante essa etapa.",
        "Você também será adicionado à nossa comunidade e ao grupo de avisos da Mercado Mind, onde compartilhamos informações e comunicados importantes durante o período de gestão.",
        "Assim que o formulário estiver preenchido, nosso time dará continuidade às validações por aqui.",
        "Seja muito bem-vindo à Mercado Mind! Vamos pra cima.",
    ].join("\n\n");
    await ensure("subtask_henrique_welcome", {
        name: "Mensagens de boas-vindas",
        description: henriqueWelcomeMessage,
        assignees: [INTERNAL_ASSIGNEE],
        parent: internalTask.id,
    });
    await ensure("subtask_create_email", { name: "Criar e-mail do cliente", assignees: [INTERNAL_ASSIGNEE], parent: internalTask.id });
    await ensure("subtask_add_email_sheet", { name: "Adicionar e-mail do cliente na planilha", assignees: [INTERNAL_ASSIGNEE], parent: internalTask.id });

    const communicationTask = await ensure("task_communication_access", { name: "Comunicação e acessos", assignees: [INTERNAL_ASSIGNEE] });
    await ensure("subtask_create_group", { name: `Criar grupo do cliente com nome da empresa — ${args.storeName}`, assignees: [INTERNAL_ASSIGNEE], parent: communicationTask.id });
    await ensure("subtask_add_client_group", { name: "Adicionar cliente no grupo", assignees: [INTERNAL_ASSIGNEE], parent: communicationTask.id });
    await ensure("subtask_add_announcements", { name: "Adicionar cliente na comunidade de avisos", assignees: [INTERNAL_ASSIGNEE], parent: communicationTask.id });
    await ensure("subtask_add_learning", { name: "Adicionar cliente na comunidade de aprendizado", assignees: [INTERNAL_ASSIGNEE], parent: communicationTask.id });

    const validationTask = await ensure("task_operational_validation", { name: "Validação operacional", assignees: [OPERATIONS_ASSIGNEE] });
    const vitorAccessValidationMessage = [
        `Olá, ${args.responsibleName}! Tudo bem?`,
        "Sou o Vitor, faço parte do time operacional da Mercado Mind e vou continuar com você nesta etapa do onboarding.",
        "Agora vou conferir se toda a estrutura necessária para começarmos a gestão está funcionando corretamente.",
        "Vou validar:",
        "✅ Acesso ao painel da Mercado Mind",
        "✅ Conta do Mercado Livre sincronizada com o painel",
        "✅ Alíquota de imposto preenchida corretamente",
        "✅ Acesso de colaborador à conta do Mercado Livre",
        "✅ Demais acessos necessários para conseguirmos trabalhar na operação",
        "Caso apareça alguma pendência, vou orientando você aqui pelo grupo até deixarmos tudo certo.",
        "Assim que eu confirmar todos esses pontos, seguimos para a próxima etapa.",
    ].join("\n");
    await ensure("subtask_welcome", {
        name: "Validação dos acessos",
        description: vitorAccessValidationMessage,
        assignees: [OPERATIONS_ASSIGNEE],
        parent: validationTask.id,
    });
    for (const [key, name] of [
        ["subtask_confirm_panel", "Confirmar acesso ao painel"],
        ["subtask_confirm_ml", "Confirmar conta Mercado Livre sincronizada"],
        ["subtask_confirm_tax", "Confirmar alíquota preenchida"],
        ["subtask_validate_access", "Validar acessos"],
        ["subtask_enter_account", "Entrar na conta do cliente"],
        ["subtask_request_cost_sheet", "Solicitar planilha de custos do cliente"],
    ]) await ensure(key, { name, assignees: [OPERATIONS_ASSIGNEE], parent: validationTask.id });

    const postValidationMessage = [
        `${args.responsibleName}, acessos validados por aqui. ✅`,
        "Agora precisamos de mais duas coisas para finalizar seu onboarding.",
        "Primeiro, envie aqui para nós a sua planilha de custos dos produtos. Esses dados são fundamentais para conseguirmos analisar preço, margem e tomar decisões sem trabalhar somente em cima de faturamento.",
        "Depois disso, vamos agendar sua reunião de onboarding com o Cauã.",
        "Nessa reunião ele vai:",
        "• apresentar o painel da Mercado Mind;",
        "• mostrar como acompanhar o trabalho da equipe;",
        "• explicar como solicitar pesquisas de mercado e criação de anúncios;",
        "• mostrar a dinâmica das tarefas;",
        "• analisar sua conta junto com você;",
        "• definir os primeiros produtos que vamos trabalhar.",
        "Você pode escolher o melhor horário através deste link:",
        "https://calendar.app.google/iFz1LxaWyW2o9aLYA",
        "Depois que agendar, avise aqui no grupo para confirmarmos.",
    ].join("\n");
    await ensure("subtask_post_validation", {
        name: "Custos + agendamento",
        description: postValidationMessage,
        assignees: [OPERATIONS_ASSIGNEE],
        parent: validationTask.id,
    });

    const alignmentTask = await ensure("task_alignment_meeting", { name: "Reunião de alinhamento", assignees: [ALIGNMENT_ASSIGNEE] });
    for (const [key, name] of [
        ["subtask_first_steps", "Primeiros passos painel"],
        ["subtask_client_start", "Preencher começo do cliente conosco"],
        ["subtask_next_steps", "Próximos passos da conta"],
    ]) await ensure(key, { name, assignees: [ALIGNMENT_ASSIGNEE], parent: alignmentTask.id });

    await updateLink(tokenHash, { provisioning_state: state, clickup_tasks_created_at: new Date().toISOString() });
    return state;
}

export class ClientOnboardingController {
    async listForms(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: "Unauthorized" });
            const { data: roleData, error: roleError } = await supabase
                .from("user_roles")
                .select("role")
                .eq("user_id", user.id)
                .single();
            if (roleError || !roleData || !["admin", "funcionario"].includes(roleData.role)) {
                return res.status(403).json({ error: "Acesso não autorizado" });
            }

            const requestedPage = Number.parseInt(String(req.query.page || "1"), 10);
            const requestedPageSize = Number.parseInt(String(req.query.page_size || "5"), 10);
            const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
            const pageSize = Number.isFinite(requestedPageSize) ? Math.min(20, Math.max(1, requestedPageSize)) : 5;
            const from = (page - 1) * pageSize;
            const to = from + pageSize - 1;

            const { data, error, count } = await supabase
                .from("client_onboarding_links")
                .select("id, plan_type, contract_type, status, expires_at, processing_started_at, completed_at, failed_at, attempt_count, last_error, clickup_folder_id, clickup_advertising_list_id, clickup_general_list_id, created_user_id, panel_created_at, clickup_tasks_created_at, sheets_synced_at, sheets_clients_synced_at, sheets_access_synced_at, submitted_client_name, submitted_responsible_name, submitted_responsible_phone, created_at, updated_at, collaborator_invited_at, collaborator_confirmed_at, cost_sheet_at, cost_sheet_later_at", { count: "exact" })
                .order("created_at", { ascending: false })
                .range(from, to);
            if (error) throw error;

            const ownerIds = (data || []).map((row: any) => row.created_user_id).filter(Boolean);
            const { data: clients } = ownerIds.length
                ? await supabase.from("ml_tokens").select("owner_id, client_name").in("owner_id", ownerIds)
                : { data: [] as any[] };
            const names = new Map((clients || []).map((client: any) => [client.owner_id, client.client_name]));
            const stepStatus = await OnboardingStepsService.statusForLinks((data || []) as any[]);

            return res.json({
                forms: (data || []).map((row: any) => ({
                    ...row,
                    ...(stepStatus.get(row.id) || {}),
                    client_name: (row.created_user_id ? names.get(row.created_user_id) : null) || row.submitted_client_name || null,
                })),
                pagination: {
                    page,
                    page_size: pageSize,
                    total: count || 0,
                    total_pages: Math.max(1, Math.ceil((count || 0) / pageSize)),
                },
            });
        } catch (error) {
            console.error("[ClientOnboarding] Error listing forms:", error);
            return res.status(500).json({ error: "Erro ao buscar status dos formulários" });
        }
    }

    async deleteForm(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: "Unauthorized" });
            const { data: roleData, error: roleError } = await supabase
                .from("user_roles")
                .select("role")
                .eq("user_id", user.id)
                .single();
            if (roleError || !roleData || !["admin", "funcionario"].includes(roleData.role)) {
                return res.status(403).json({ error: "Acesso não autorizado" });
            }

            const { data, error } = await supabase
                .from("client_onboarding_links")
                .delete()
                .eq("id", req.params.id)
                .select("id")
                .maybeSingle();
            if (error) throw error;
            if (!data) return res.status(404).json({ error: "Link não encontrado" });
            return res.status(204).send();
        } catch (error) {
            console.error("[ClientOnboarding] Error deleting form:", error);
            return res.status(500).json({ error: "Erro ao excluir link de formulário" });
        }
    }

    async createForm(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: "Unauthorized" });
            const { data: roleData, error: roleError } = await supabase.from("user_roles").select("role").eq("user_id", user.id).single();
            if (roleError || !roleData || !["admin", "funcionario"].includes(roleData.role)) {
                return res.status(403).json({ error: "Apenas administradores e funcionários podem gerar formulários" });
            }
            const planType = String(req.body?.plan_type || "") as ClientPlanType;
            if (!PLAN_LABELS[planType]) return res.status(400).json({ error: "Selecione um plano válido" });
            const parsed = parseOnboardingContract(req.body);
            if (!parsed.contract) return res.status(400).json({ error: parsed.error });
            const contract = parsed.contract;
            const contractType = contractTypeOf(contract.format);
            const researchQuantity = requiredInteger(req.body?.market_research_quantity, "Quantidade de pesquisas");
            const adsQuantity = requiredInteger(req.body?.advertising_quantity, "Quantidade de anúncios");
            validatePlanQuantities(planType, researchQuantity, adsQuantity);

            const token = shortLinkCode();
            const expiresAtIso = new Date(Date.now() + LINK_LIFETIME_MS).toISOString();
            const { error: linkError } = await supabase.from("client_onboarding_links").insert({
                token_hash: hashClientOnboardingToken(token), plan_type: planType, contract_type: contractType,
                market_research_quantity: researchQuantity, advertising_quantity: adsQuantity,
                generated_by: user.id, expires_at: expiresAtIso,
                contract_format: contract.format, contract_value: contract.value,
                contract_start: contract.startDate, contract_end: contract.endDate,
            });
            if (linkError) throw linkError;
            const frontendUrl = (process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
            return res.status(201).json({
                success: true, plan_type: planType, plan_label: PLAN_LABELS[planType],
                contract_type: contractType, contract_label: CONTRACT_LABELS[contractType],
                market_research_quantity: researchQuantity, advertising_quantity: adsQuantity,
                contract_format: contract.format, contract_value: contract.value,
                contract_start: contract.startDate, contract_end: contract.endDate,
                expires_at: expiresAtIso,
                form_url: `${frontendUrl}/cadastro-cliente/${token}`,
            });
        } catch (error) {
            console.error("[ClientOnboarding] Error generating form:", error);
            return res.status(500).json({ error: errorMessage(error, "Erro ao gerar formulário") });
        }
    }

    async getForm(req: Request, res: Response) {
        try {
            // Formulário já enviado (link novo): o link vira a página das próximas etapas.
            if (isShortLinkCode(req.params.token)) {
                const { data: done } = await supabase.from("client_onboarding_links").select("status, created_user_id, panel_created_at")
                    .eq("token_hash", hashClientOnboardingToken(req.params.token)).maybeSingle();
                if (done && clientStepsOpen(done as any)) return res.json({ valid: true, completed: true });
            }
            const { payload, tokenHash } = await resolveLinkToken(req.params.token);
            const { data: link, error } = await supabase.from("client_onboarding_links")
                .select("status, expires_at, market_research_quantity, advertising_quantity")
                .eq("token_hash", tokenHash).maybeSingle();
            if (error) throw error;
            if (!link) return res.status(400).json({ error: "Link de cadastro inválido" });
            if (link.status === "completed" || link.status === "cancelled") return res.status(409).json({ error: "Este formulário já foi utilizado ou não está mais disponível" });
            if (new Date(link.expires_at).getTime() <= Date.now()) {
                await updateLink(tokenHash, { status: "expired" });
                return res.status(400).json({ error: "Este link expirou. Solicite um novo formulário à Mercado Mind." });
            }
            return res.json({
                valid: true, plan_type: payload.planType, plan_label: PLAN_LABELS[payload.planType],
                contract_type: payload.contractType, contract_label: CONTRACT_LABELS[payload.contractType],
                market_research_quantity: link.market_research_quantity,
                advertising_quantity: link.advertising_quantity,
                expires_at: new Date(payload.expiresAt * 1000).toISOString(),
            });
        } catch (error) {
            return res.status(400).json({ error: errorMessage(error, "Link inválido") });
        }
    }

    async submitForm(req: Request, res: Response) {
        let tokenHash: string | null = null;
        let submissionAccepted = false;
        try {
            const resolved = await resolveLinkToken(req.params.token);
            const payload = resolved.payload;
            tokenHash = resolved.tokenHash;
            const logo = req.file;
            if (!logo) return res.status(400).json({ error: "Logo da empresa é obrigatória" });
            if (!ALLOWED_LOGO_TYPES.has(logo.mimetype)) return res.status(400).json({ error: "A logo deve ser PNG, JPG ou WEBP" });
            if (logo.size > MAX_LOGO_SIZE) return res.status(400).json({ error: "A logo deve ter no máximo 5 MB" });

            const storeName = requiredText(req.body.store_name, "Nome da loja");
            const responsibleName = requiredText(req.body.responsible_name, "Nome do responsável");
            const responsiblePhone = requiredText(req.body.responsible_phone, "Telefone do responsável").replace(/\D/g, "");
            if (!/^\d{10,13}$/.test(responsiblePhone)) return res.status(400).json({ error: "Telefone do responsável: informe só números, com DDD (ex.: 16992253558)." });
            const storeNiche = requiredText(req.body.store_niche, "Nicho da loja");
            const taxRate = requiredNumber(req.body.tax_rate, "Alíquota de imposto");
            const researchQuantity = payload.marketResearchQuantity;
            const adsQuantity = payload.advertisingQuantity;
            if (taxRate > 100) return res.status(400).json({ error: "Alíquota de imposto deve estar entre 0 e 100" });
            validatePlanQuantities(payload.planType, researchQuantity, adsQuantity);

            const emailPrefix = normalizeStoreName(storeName);
            const passwordPrefix = passwordStoreName(storeName);
            if (!emailPrefix || !passwordPrefix) return res.status(400).json({ error: "Nome da loja não gera credenciais válidas" });
            const email = `${emailPrefix}@mercadomind.com.br`;
            const password = `${passwordPrefix}.Mind996@`;
            const now = new Date();

            const { data: currentLink, error: currentError } = await supabase.from("client_onboarding_links").select("*").eq("token_hash", tokenHash).maybeSingle();
            if (currentError) throw currentError;
            if (!currentLink) return res.status(400).json({ error: "Link de cadastro inválido" });
            if (currentLink.status === "completed") return res.status(409).json({ error: "Este formulário já foi concluído" });
            if (new Date(currentLink.expires_at).getTime() <= Date.now()) return res.status(400).json({ error: "Este link expirou" });
            if (currentLink.status === "processing" && new Date(currentLink.processing_started_at || 0).getTime() > Date.now() - 2 * 60 * 1000) {
                return res.status(409).json({ error: "Este formulário está sendo processado. Aguarde alguns instantes." });
            }
            if (currentLink.status === "processing") await updateLink(tokenHash, { status: "failed", last_error: "Processamento anterior interrompido" });

            const { data: claimedLink, error: claimError } = await supabase.from("client_onboarding_links").update({
                status: "processing", processing_started_at: now.toISOString(), updated_at: now.toISOString(),
                attempt_count: Number(currentLink.attempt_count || 0) + 1, last_error: null,
                submitted_client_name: storeName,
                submitted_responsible_name: responsibleName,
                submitted_responsible_phone: responsiblePhone,
            }).eq("token_hash", tokenHash).in("status", ["pending", "failed"]).gt("expires_at", now.toISOString()).select("*").maybeSingle();
            if (claimError) throw claimError;
            if (!claimedLink) return res.status(409).json({ error: "Este formulário já foi utilizado, expirou ou está sendo processado" });
            submissionAccepted = true;

            let state = (claimedLink.provisioning_state || {}) as ProvisioningState;
            let folderId = claimedLink.clickup_folder_id as string | null;
            if (!folderId) {
                const folder = await ClientOnboardingClickUpService.createFolder(storeName);
                if (!folder?.id) throw new Error("O ClickUp não retornou o ID da pasta criada");
                folderId = folder.id;
                await updateLink(tokenHash, { clickup_folder_id: folderId });
            }
            let advertisingListId = claimedLink.clickup_advertising_list_id as string | null;
            if (!advertisingListId) {
                const list = await ClientOnboardingClickUpService.createList(folderId, "Demanda Anúncio");
                if (!list?.id) throw new Error("O ClickUp não retornou o ID da lista de anúncios");
                advertisingListId = list.id;
                await updateLink(tokenHash, { clickup_advertising_list_id: advertisingListId });
            }
            let generalListId = claimedLink.clickup_general_list_id as string | null;
            if (!generalListId) {
                const list = await ClientOnboardingClickUpService.createList(folderId, "Demandas Gerais");
                if (!list?.id) throw new Error("O ClickUp não retornou o ID da lista geral");
                generalListId = list.id;
                await updateLink(tokenHash, { clickup_general_list_id: generalListId });
            }

            let authUserId = claimedLink.created_user_id as string | null;
            if (!authUserId) {
                const existingUser = await findAuthUserByEmail(email);
                if (existingUser) {
                    if (existingUser.app_metadata?.onboarding_link_id !== claimedLink.id) {
                        throw new Error(`Já existe um usuário com o e-mail ${email}`);
                    }
                    authUserId = existingUser.id;
                } else {
                    const { data, error } = await withSupabaseRetry(() => supabase.auth.admin.createUser({
                        email, password, email_confirm: true,
                        app_metadata: { onboarding_link_id: claimedLink.id },
                    }), "Supabase create panel user");
                    if (error || !data.user) throw error || new Error("Erro ao criar usuário");
                    authUserId = data.user.id;
                }
                await updateLink(tokenHash, { created_user_id: authUserId });
            }

            const { error: roleError } = await withSupabaseRetry(() => supabase.from("user_roles").upsert({
                user_id: authUserId, role: "cliente", user_name: responsibleName,
            }, { onConflict: "user_id" }), "Supabase upsert client role");
            if (roleError) throw roleError;

            const { data: existingMlToken, error: mlLookupError } = await withSupabaseRetry(
                () => supabase.from("ml_tokens").select("id").eq("owner_id", authUserId).limit(1).maybeSingle(),
                "Supabase find client record"
            );
            if (mlLookupError) throw mlLookupError;
            let mlTokenId = (existingMlToken?.id as string | undefined) || null;
            if (!existingMlToken) {
                const startDay = claimedLink.contract_start || toDateOnly(now);
                const contractEndAt = payload.contractType === "d0"
                    ? (claimedLink.contract_end || toDateOnly(addMonths(now, 3)))
                    : null;
                const { data: createdMl, error: mlError } = await withSupabaseRetry(() => supabase.from("ml_tokens").insert({
                    owner_id: authUserId, client_name: storeName, tax_rate: taxRate, reunioes: 0,
                    anuncios: adsQuantity, pesquisa_mercado: researchQuantity, plano: PLAN_LABELS[payload.planType],
                    list_id: folderId, format_contrat: payload.contractType === "d0" ? "contrato" : "mensal",
                    data_inicio: startDay, data_conclusao: contractEndAt,
                }).select("id").single(), "Supabase create client record");
                if (mlError) throw mlError;
                mlTokenId = createdMl?.id || null;
            }

            // Depois do cliente criado: o contrato em Jurídico › Contratos (uma vez só, mesmo se o envio for repetido).
            if (claimedLink.contract_format && !claimedLink.contract_id && mlTokenId) {
                const saved = await ContractsService.save({
                    format: claimedLink.contract_format, value: Number(claimedLink.contract_value),
                    startDate: claimedLink.contract_start, endDate: claimedLink.contract_end,
                    mlTokenId, storeName, kind: "novo",
                    notes: "Criado pelo formulário de cadastro do cliente.",
                }, claimedLink.generated_by || null);
                if ("errors" in saved && saved.errors) throw new Error(`Contrato não criado: ${saved.errors.join(" ")}`);
                await updateLink(tokenHash, { contract_id: (saved as any).id, ml_token_id: mlTokenId });
            }
            const { error: subscriptionError } = await withSupabaseRetry(() => supabase.from("subscriptions").upsert({
                user_id: authUserId, tier: "full", status: "active", updated_at: new Date().toISOString(),
            }, { onConflict: "user_id" }), "Supabase upsert subscription");
            if (subscriptionError) throw subscriptionError;
            await updateLink(tokenHash, { panel_created_at: new Date().toISOString() });

            state = await ensureClickUpTasks({
                listId: generalListId, linkId: claimedLink.id, state, tokenHash, storeName, responsibleName,
                responsiblePhone, storeNiche, taxRate, researchQuantity, adsQuantity,
                planLabel: PLAN_LABELS[payload.planType], contractLabel: CONTRACT_LABELS[payload.contractType],
                email, password, logo,
            });

            const sheetRecord = {
                    responsibleName, storeName, storeNiche, email, password,
                    contractType: payload.contractType, completedAt: now,
            };
            if (!claimedLink.sheets_clients_synced_at) {
                await ClientOnboardingGoogleSheetsService.syncClientRecord(sheetRecord);
                await updateLink(tokenHash, { sheets_clients_synced_at: new Date().toISOString() });
            }
            if (!claimedLink.sheets_access_synced_at) {
                await ClientOnboardingGoogleSheetsService.syncAccessRecord(sheetRecord);
                await updateLink(tokenHash, { sheets_access_synced_at: new Date().toISOString() });
            }
            if (!claimedLink.sheets_synced_at) {
                await updateLink(tokenHash, { sheets_synced_at: new Date().toISOString() });
            }

            const completedAt = new Date().toISOString();
            const { data: completedLink, error: completedError } = await supabase.from("client_onboarding_links").update({
                status: "completed", completed_at: completedAt, updated_at: completedAt, last_error: null,
                provisioning_state: state,
            }).eq("token_hash", tokenHash).eq("status", "processing").select("id").maybeSingle();
            if (completedError) throw completedError;
            if (!completedLink) throw new Error("Não foi possível concluir o controle do formulário");

            return res.status(201).json({
                success: true,
                accepted: true,
                processing: false,
                message: "Seus dados foram recebidos. Nossa equipe acompanhará a configuração.",
            });
        } catch (error) {
            console.error("[ClientOnboarding] Provisioning error:", {
                message: errorMessage(error, "Erro ao concluir o cadastro"),
                status: (error as any)?.response?.status || (error as any)?.status,
                code: (error as any)?.code,
            });
            if (tokenHash) {
                const failedAt = new Date().toISOString();
                try {
                    await updateLink(tokenHash, {
                        status: "failed", failed_at: failedAt,
                        last_error: errorMessage(error, "Erro ao concluir o cadastro").slice(0, 2000),
                    });
                } catch (checkpointError) {
                    console.error("[ClientOnboarding] Link status update error:", checkpointError);
                }
            }
            if (submissionAccepted) {
                return res.status(202).json({
                    success: true,
                    accepted: true,
                    processing: true,
                    message: "Seus dados foram recebidos. Nossa equipe acompanhará a configuração.",
                });
            }
            return res.status(isTransientError(error) ? 503 : 500).json({
                error: errorMessage(error, "Erro ao concluir o cadastro"),
                retryable: isTransientError(error),
                note: "O progresso foi preservado. Tente novamente para continuar da etapa pendente.",
            });
        }
    }
}
