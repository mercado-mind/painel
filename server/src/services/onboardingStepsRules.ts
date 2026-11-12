// Regras puras do onboarding em etapas (testadas em tests/onboardingSteps.test.ts).

/** Depois de enviar o formulário, o link continua aberto para as etapas por este tempo. */
export const ONBOARDING_STEPS_WINDOW_DAYS = 30;

/**
 * O cliente segue para as etapas assim que o acesso dele ao painel existe.
 * O que vem depois (tarefas do ClickUp, planilhas) é do time: se falhar, aparece em "Precisa de atenção" na aba Clientes.
 */
export function clientStepsOpen(link: { status?: string | null; created_user_id?: string | null; panel_created_at?: string | null }) {
    if (!link.created_user_id) return false;
    if (link.status === "completed") return true;
    return (link.status === "failed" || link.status === "processing") && !!link.panel_created_at;
}

/**
 * 1 de N = só o formulário; cada etapa concluída soma uma. Convite enviado conta (o time confirma depois).
 * Etapas extras (criadas na Base de Conhecimento) somam ao total.
 */
export function onboardingProgress(s: { ml: boolean; invited: boolean; cost: boolean; extrasDone?: number; extrasTotal?: number; enabled?: { ml?: boolean; colaborador?: boolean; custo?: boolean } }) {
    // Etapa fixa inativa ou excluída na aba Etapas não conta (nem no feito, nem no total).
    const on = { ml: s.enabled?.ml !== false, colaborador: s.enabled?.colaborador !== false, custo: s.enabled?.custo !== false };
    const extrasTotal = Math.max(0, s.extrasTotal || 0);
    const extrasDone = Math.min(extrasTotal, Math.max(0, s.extrasDone || 0));
    const done = 1 + Number(on.ml && s.ml) + Number(on.colaborador && s.invited) + Number(on.custo && s.cost) + extrasDone;
    const total = 1 + Number(on.ml) + Number(on.colaborador) + Number(on.custo) + extrasTotal;
    return { done, total, complete: done === total };
}

const COST_EXT = /\.(xlsx|xls|csv|ods|pdf)$/i;
/** A Vercel recusa corpos acima de 4,5 MB: o limite real do envio é 4 MB. */
export const COST_MAX_BYTES = 4 * 1024 * 1024;
/** Entre dois envios de planilha do mesmo link (evita abuso de um link vazado e spam na tarefa do ClickUp). */
export const COST_UPLOAD_COOLDOWN_MS = 30_000;
export function costSheetFileError(file: { originalname: string; size: number }): string | null {
    if (!COST_EXT.test(file.originalname || "")) return "Envie a planilha em Excel (.xlsx, .xls), CSV, ODS ou PDF.";
    if (file.size > COST_MAX_BYTES) return "O arquivo pode ter no máximo 4 MB.";
    if (file.size === 0) return "O arquivo está vazio.";
    return null;
}

/**
 * Retorno do Mercado Livre de um onboarding que não está neste banco (iniciado na homologação):
 * repassa code e state para a API configurada em ML_OAUTH_FORWARD_URL. Só states "onb_" do formato gerado aqui.
 */
export function mlOAuthForwardUrl(state: string, code: string, base = process.env.ML_OAUTH_FORWARD_URL): string | null {
    if (!base || !/^onb_[0-9a-f]{36}$/.test(state) || !code || code.length > 200) return null;
    let u: URL;
    try { u = new URL(base); } catch { return null; }
    if (u.protocol !== "https:") return null;
    const api = u.origin + (u.pathname.replace(/\/+$/, "").endsWith("/api") ? u.pathname.replace(/\/+$/, "") : `${u.pathname.replace(/\/+$/, "")}/api`);
    return `${api}/auth/ml/callback?code=${encodeURIComponent(code)}&state=${state}`;
}

/** Status padrão das listas do cliente no ClickUp (iguais aos que o time ajustava à mão). */
export const CLICKUP_LIST_STATUSES = {
    general: [
        { status: "demanda stand by", type: "open", color: "#87909e" },
        { status: "iniciado", type: "custom", color: "#f57c01" },
        { status: "em processo", type: "custom", color: "#ff5251" },
        { status: "revisão", type: "custom", color: "#aa8d80" },
        { status: "solicitações", type: "done", color: "#aa8d80" },
        { status: "concluido", type: "closed", color: "#008844" },
    ],
    advertising: [
        { status: "demanda stand by", type: "open", color: "#87909e" },
        { status: "geração de imagem", type: "custom", color: "#5f55ee" },
        { status: "revisão", type: "custom", color: "#ee5e99" },
        { status: "criação de anúncio", type: "done", color: "#b660e0" },
        { status: "precificação", type: "done", color: "#1090e0" },
        { status: "promoção", type: "done", color: "#b660e0" },
        { status: "publicidade", type: "done", color: "#a18072" },
        { status: "concluido", type: "closed", color: "#008844" },
    ],
} as const;
