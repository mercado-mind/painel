/**
 * Onboarding do cliente, depois do formulário, no mesmo link:
 * 2) conectar o Mercado Livre, 3) liberar acesso de colaborador, 4) enviar a planilha de custo.
 * O passo a passo de cada etapa vem da Base de Conhecimento (processo ligado à etapa).
 */
import crypto from "crypto";
import { supabase } from "../config/supabase";
import { hashClientOnboardingToken } from "../utils/onboardingToken";
import { isShortLinkCode } from "./onboardingContractRules";
import { KbService } from "./kbService";
import { ListingSyncJobService } from "./listingSyncJobService";
import { listingSyncView } from "./listingSyncStatus";
import { DEFAULT_FIXED_STEPS, DEFAULT_SETTINGS, withFixedSteps } from "./kbOnboardingRules";
import { ClientOnboardingClickUpService } from "./clientOnboardingClickupService";
import { clientStepsOpen, onboardingProgress, ONBOARDING_STEPS_WINDOW_DAYS, costSheetFileError, COST_UPLOAD_COOLDOWN_MS } from "./onboardingStepsRules";

export const COST_BUCKET = "onboarding-custos";

const LINK_FIELDS = "id, status, completed_at, panel_created_at, created_user_id, submitted_client_name, submitted_responsible_name, collaborator_invited_at, collaborator_confirmed_at, cost_sheet_path, cost_sheet_name, cost_sheet_url, cost_sheet_at, cost_sheet_later_at, clickup_task_id, extra_steps_done, ml_sync_requested_at";

export class OnboardingStepsError extends Error {
    constructor(message: string, public status = 400) { super(message); }
}

/** Link concluído (formulário enviado) e ainda dentro da janela das etapas. Só links curtos (os novos). */
async function linkForSteps(token: string) {
    if (!isShortLinkCode(token)) throw new OnboardingStepsError("Este link é antigo. Peça um novo link à Mercado Mind.", 404);
    const { data, error } = await supabase.from("client_onboarding_links").select(LINK_FIELDS).eq("token_hash", hashClientOnboardingToken(token)).maybeSingle();
    if (error) throw error;
    const link: any = data;
    if (!link) throw new OnboardingStepsError("Link inválido", 404);
    if (!clientStepsOpen(link)) throw new OnboardingStepsError("Recebemos os seus dados e estamos finalizando o seu acesso. Abra este link de novo em alguns minutos.", 409);
    const age = Date.now() - new Date(link.completed_at || link.panel_created_at || 0).getTime();
    if (age > ONBOARDING_STEPS_WINDOW_DAYS * 86_400_000) throw new OnboardingStepsError("Este link já foi encerrado. Fale com o nosso time no WhatsApp.", 410);
    return link;
}

/** Já tem anúncios no painel: a conta foi sincronizada antes (clientes que conectaram antes do botão Sincronizar existir). */
async function hasListings(ownerId: string) {
    const { count, error } = await supabase.from("ml_listings").select("id", { count: "exact", head: true }).eq("owner_id", ownerId);
    return !error && (count || 0) > 0;
}

/** Mesma leitura do painel (GET /api/ml/sync-status): conta + último job de sincronização. */
async function syncView(ownerId: string, token: any) {
    const { data: job } = await supabase.from("ml_listing_sync_jobs").select("id, status, created_at, updated_at, error_message")
        .eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    return listingSyncView(token, (job as any) || null);
}

async function mlStatus(ownerId: string) {
    const { data } = await supabase.from("ml_tokens").select("ml_user_id, ml_user_data, client_name, sync_status, sync_progress").eq("owner_id", ownerId).maybeSingle();
    const row: any = data;
    const view = row?.ml_user_id ? await syncView(ownerId, row) : null;
    return {
        connected: Boolean(row?.ml_user_id),
        syncStatus: view?.status || null,
        syncProgress: view ? Number(view.progress || 0) : null,
        syncMessage: view?.message || null,
        nickname: row?.ml_user_data?.nickname ? String(row.ml_user_data.nickname) : null,
        storeName: row?.client_name || null,
    };
}

/** Leva a planilha para a tarefa "Dados do cliente" (1 requisição). Se o ClickUp falhar, a planilha já está salva no painel. */
async function toClickUp(link: any, send: (taskId: string) => Promise<unknown>) {
    if (!link.clickup_task_id) return;
    try { await send(String(link.clickup_task_id)); }
    catch (error: any) { console.error(`[Onboarding etapas] Planilha de custo no ClickUp (link ${link.id}):`, error?.response?.status || "", error?.message || error); }
}

/**
 * Etapas da aba Etapas (Base de Conhecimento), na ordem, só as ativas. As 3 fixas entram com o texto padrão
 * se ainda não existirem; inativas ou excluídas na aba ficam fora do link e da contagem.
 */
async function clientFlow() {
    const rows = await KbService.onboardingFlow().catch(() => [] as Awaited<ReturnType<typeof KbService.onboardingFlow>>);
    return withFixedSteps(rows.map(({ id, kind, title, description, steps, videoEmbed, settings, resourceHref, active, deleted }) => ({ id, kind, title, description, steps, videoEmbed, settings, resourceHref, active, deleted })),
        (kind) => ({ id: kind, kind, ...DEFAULT_FIXED_STEPS[kind], videoEmbed: null, settings: DEFAULT_SETTINGS[kind], resourceHref: null as string | null, active: true, deleted: false }))
        .filter((f) => f.active && !f.deleted)
        .map(({ active, deleted, ...f }) => f);
}

export class OnboardingStepsService {
    static async status(token: string) {
        const link = await linkForSteps(token);
        const [ml, auth, flowRows] = await Promise.all([
            mlStatus(link.created_user_id),
            supabase.auth.admin.getUserById(link.created_user_id),
            clientFlow(),
        ]);
        const synced = !!link.ml_sync_requested_at || (ml.connected && await hasListings(String(link.created_user_id)));
        const syncRequestedAt = link.ml_sync_requested_at || (synced ? link.completed_at || link.panel_created_at : null);
        const doneMap = (link.extra_steps_done || {}) as Record<string, string>;
        const flow = flowRows.map((f) => ({ ...f, doneAt: f.kind === "extra" ? doneMap[f.id] || null : null }));
        const extras = flow.filter((f) => f.kind === "extra");
        const steps = {
            ml: { done: ml.connected && synced, connected: ml.connected, nickname: ml.nickname, syncRequestedAt, syncStatus: ml.syncStatus, syncProgress: ml.syncProgress, syncMessage: ml.syncMessage },
            colaborador: { invitedAt: link.collaborator_invited_at, confirmedAt: link.collaborator_confirmed_at },
            custo: { sentAt: link.cost_sheet_at, fileName: link.cost_sheet_name, url: link.cost_sheet_url, laterAt: link.cost_sheet_later_at },
        };
        return {
            storeName: ml.storeName || link.submitted_client_name,
            responsibleName: link.submitted_responsible_name,
            panelEmail: auth.data?.user?.email || null,
            steps,
            flow,
            // Compatibilidade com a página antiga ainda aberta no navegador do cliente (remover na próxima versão).
            guides: {},
            extras: [],
            progress: onboardingProgress({
                ml: ml.connected && synced, invited: !!link.collaborator_invited_at, cost: !!(link.cost_sheet_at || link.cost_sheet_later_at),
                extrasDone: extras.filter((e) => e.doneAt).length, extrasTotal: extras.length,
                enabled: { ml: flow.some((f) => f.kind === "ml"), colaborador: flow.some((f) => f.kind === "colaborador"), custo: flow.some((f) => f.kind === "custo") },
            }),
        };
    }

    /** Começa o login no Mercado Livre: state aleatório guardado no link; o retorno volta para o link. */
    static async mlConnectUrl(token: string) {
        const link = await linkForSteps(token);
        const clientId = process.env.ML_CLIENT_ID;
        if (!clientId) throw new OnboardingStepsError("Conexão com o Mercado Livre indisponível no momento.", 503);
        const state = `onb_${crypto.randomBytes(18).toString("hex")}`;
        const { error } = await supabase.from("client_onboarding_links").update({ ml_oauth_state: state, updated_at: new Date().toISOString() }).eq("id", link.id);
        if (error) throw error;
        const apiUrl = process.env.API_URL || "https://painel.mercadomind.com.br";
        const apiBase = apiUrl.endsWith("/api") ? apiUrl : `${apiUrl}/api`;
        const redirect = `${apiBase}/auth/ml/callback`;
        return { url: `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirect)}&state=${state}&scope=offline_access%20read%20write` };
    }

    /**
     * Depois de conectar: sincroniza os anúncios em segundo plano (mesma fila do botão "Sincronizar" do painel)
     * e o cliente já segue para a próxima etapa.
     */
    static async startSync(token: string) {
        const link = await linkForSteps(token);
        const ml = await mlStatus(link.created_user_id);
        if (!ml.connected) throw new OnboardingStepsError("Conecte primeiro a sua conta do Mercado Livre.", 409);
        // Uma vez só: o botão some depois do clique; um segundo pedido (clique duplo) não entra na fila de novo.
        if (!link.ml_sync_requested_at) {
            await ListingSyncJobService.enqueue(String(link.created_user_id), String(link.created_user_id));
            const now = new Date().toISOString();
            const { error } = await supabase.from("client_onboarding_links").update({ ml_sync_requested_at: now, updated_at: now }).eq("id", link.id);
            if (error) throw error;
        }
        return { ok: true };
    }

    static async collaboratorInvited(token: string) {
        const link = await linkForSteps(token);
        if (!link.collaborator_invited_at) {
            const { error } = await supabase.from("client_onboarding_links").update({ collaborator_invited_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", link.id);
            if (error) throw error;
        }
        return { ok: true };
    }

    /** Etapa criada na aba Etapas da Base de Conhecimento: o cliente marca que já fez. */
    static async extraDone(token: string, processId: string) {
        const link = await linkForSteps(token);
        const extras = (await clientFlow()).filter((f) => f.kind === "extra");
        if (!extras.some((e) => e.id === processId)) throw new OnboardingStepsError("Etapa não encontrada.", 404);
        const done = { ...(link.extra_steps_done || {}) } as Record<string, string>;
        if (!done[processId]) {
            done[processId] = new Date().toISOString();
            const { error } = await supabase.from("client_onboarding_links").update({ extra_steps_done: done, updated_at: new Date().toISOString() }).eq("id", link.id);
            if (error) throw error;
        }
        return { ok: true };
    }

    /** Planilha de custo: arquivo, link do Google Planilhas ou "envio depois". */
    static async costSheet(token: string, input: { file?: { buffer: Buffer; originalname: string; mimetype: string; size: number }; url?: string; later?: boolean }) {
        const link = await linkForSteps(token);
        const now = new Date().toISOString();
        // O que a etapa permite (aba Etapas › planilha de custo).
        const rules = (await clientFlow()).find((f) => f.kind === "custo")?.settings || DEFAULT_SETTINGS.custo;
        if (input.later && !rules.allowLater) throw new OnboardingStepsError("Envie a planilha para concluir esta etapa.");
        if (input.later) {
            const { error } = await supabase.from("client_onboarding_links").update({ cost_sheet_later_at: now, updated_at: now }).eq("id", link.id);
            if (error) throw error;
            return { ok: true };
        }
        if (!input.later && input.file && !rules.allowUpload) throw new OnboardingStepsError("Envie a planilha pelo link do Google Planilhas.");
        if (!input.later && !input.file && !rules.allowLink) throw new OnboardingStepsError("Envie a planilha como arquivo.");
        if (link.cost_sheet_at && Date.now() - new Date(link.cost_sheet_at).getTime() < COST_UPLOAD_COOLDOWN_MS) {
            throw new OnboardingStepsError("Recebemos a sua planilha agora há pouco. Aguarde alguns segundos para enviar outra.", 429);
        }
        if (input.file) {
            const problem = costSheetFileError(input.file);
            if (problem) throw new OnboardingStepsError(problem);
            const ext = (input.file.originalname.match(/\.([a-z0-9]{2,5})$/i)?.[1] || "bin").toLowerCase();
            const path = `${link.id}/${Date.now()}.${ext}`;
            const { error: upError } = await supabase.storage.from(COST_BUCKET).upload(path, input.file.buffer, { contentType: input.file.mimetype || "application/octet-stream", upsert: false });
            if (upError) throw upError;
            const { error } = await supabase.from("client_onboarding_links").update({
                cost_sheet_path: path, cost_sheet_name: input.file.originalname.slice(0, 200), cost_sheet_url: null, cost_sheet_at: now, cost_sheet_later_at: null, updated_at: now,
            }).eq("id", link.id);
            if (error) throw error;
            // A planilha nova substitui a anterior: o arquivo antigo sai do armazenamento.
            if (link.cost_sheet_path && link.cost_sheet_path !== path) await supabase.storage.from(COST_BUCKET).remove([link.cost_sheet_path]).catch(() => undefined);
            await toClickUp(link, (taskId) => ClientOnboardingClickUpService.attachFile(taskId, input.file!));
            return { ok: true };
        }
        const url = String(input.url || "").trim();
        if (!/^https:\/\/(docs|drive)\.google\.com\//.test(url)) throw new OnboardingStepsError("Envie o arquivo ou cole um link do Google Planilhas (docs.google.com).");
        const { error } = await supabase.from("client_onboarding_links").update({
            cost_sheet_url: url.slice(0, 500), cost_sheet_path: null, cost_sheet_name: null, cost_sheet_at: now, cost_sheet_later_at: null, updated_at: now,
        }).eq("id", link.id);
        if (error) throw error;
        await toClickUp(link, (taskId) => ClientOnboardingClickUpService.comment(taskId, `Planilha de custo enviada pelo cliente: ${url.slice(0, 500)}`));
        return { ok: true };
    }

    // ---------- Time (aba Clientes) ----------

    static async confirmCollaborator(linkId: string, confirmedBy: string, confirmed: boolean) {
        const now = new Date().toISOString();
        const { error } = await supabase.from("client_onboarding_links").update(confirmed
            ? { collaborator_confirmed_at: now, collaborator_confirmed_by: confirmedBy, updated_at: now }
            : { collaborator_confirmed_at: null, collaborator_confirmed_by: null, updated_at: now }).eq("id", linkId);
        if (error) throw error;
        return { ok: true };
    }

    static async costSheetLink(linkId: string) {
        const { data, error } = await supabase.from("client_onboarding_links").select("cost_sheet_path, cost_sheet_url").eq("id", linkId).maybeSingle();
        if (error) throw error;
        const row: any = data;
        if (row?.cost_sheet_url) return { url: row.cost_sheet_url };
        if (!row?.cost_sheet_path) throw new OnboardingStepsError("O cliente ainda não enviou a planilha.", 404);
        const { data: signed, error: signError } = await supabase.storage.from(COST_BUCKET).createSignedUrl(row.cost_sheet_path, 600, { download: true });
        if (signError) throw signError;
        return { url: signed.signedUrl };
    }

    /** Situação das etapas para a lista de formulários (aba Clientes). */
    static async statusForLinks(rows: Array<{ id: string; created_user_id?: string | null; extra_steps_done?: Record<string, string> | null; ml_sync_requested_at?: string | null }>) {
        const owners = rows.map((r) => r.created_user_id).filter(Boolean) as string[];
        const [{ data }, extras] = await Promise.all([
            owners.length ? supabase.from("ml_tokens").select("owner_id, ml_user_id").in("owner_id", owners) : Promise.resolve({ data: [] as any[] }),
            clientFlow().then((f) => f.filter((e) => e.kind === "extra")).catch(() => [] as Array<{ id: string; title: string }>),
        ]);
        const connected = new Set((data || []).filter((r: any) => r.ml_user_id).map((r: any) => String(r.owner_id)));
        const withListings = new Set<string>();
        await Promise.all(rows.filter((r) => r.created_user_id && !r.ml_sync_requested_at && connected.has(String(r.created_user_id)))
            .map(async (r) => { if (await hasListings(String(r.created_user_id))) withListings.add(String(r.created_user_id)); }));
        // Sincronização com erro (mesma regra do painel), para o time ser avisado na aba Clientes.
        const syncErrors = new Set<string>();
        await Promise.all(rows.filter((r) => r.created_user_id && r.ml_sync_requested_at && connected.has(String(r.created_user_id))).map(async (r) => {
            const owner = String(r.created_user_id);
            const { data: token } = await supabase.from("ml_tokens").select("sync_status, sync_progress").eq("owner_id", owner).maybeSingle();
            if ((await syncView(owner, token)).status === "error") syncErrors.add(owner);
        }));
        return new Map(rows.map((r) => [r.id, {
            ml_sync_error: !!r.created_user_id && syncErrors.has(String(r.created_user_id)),
            ml_connected: !!r.created_user_id && connected.has(String(r.created_user_id)),
            ml_synced: !!r.ml_sync_requested_at || (!!r.created_user_id && withListings.has(String(r.created_user_id))),
            extra_steps: extras.map((e) => ({ title: e.title, done: !!r.extra_steps_done?.[e.id] })),
        }]));
    }
}
