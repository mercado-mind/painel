// Etapas do onboarding (Base de Conhecimento › Etapas): regras puras, testadas em tests/kbOnboarding.test.ts.
import { videoEmbedUrl } from "./kbRules";

export type OnboardingStepKind = "ml" | "colaborador" | "custo" | "extra";
export const FIXED_STEP_KINDS: OnboardingStepKind[] = ["ml", "colaborador", "custo"];
export const ONBOARDING_LIMITS = { title: 120, description: 500, steps: 30, stepText: 500 };

export interface OnboardingStepInput { title: string; description: string; steps: string[]; videoUrl: string | null }

const text = (v: unknown, max: number) => String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);

/** Título, descrição, passo a passo (uma linha por passo) e link de vídeo (YouTube, Loom, Vimeo ou Drive). */
export function sanitizeOnboardingStep(raw: any): { value: OnboardingStepInput; errors: string[] } {
    const errors: string[] = [];
    const title = text(raw?.title, ONBOARDING_LIMITS.title);
    const description = text(raw?.description, ONBOARDING_LIMITS.description);
    const steps = (Array.isArray(raw?.steps) ? raw.steps : []).map((s: unknown) => text(s, ONBOARDING_LIMITS.stepText)).filter(Boolean).slice(0, ONBOARDING_LIMITS.steps);
    const url = text(raw?.videoUrl, 500);
    if (!title) errors.push("Dê um título à etapa.");
    if (!steps.length) errors.push("Escreva pelo menos um passo.");
    if (url && !videoEmbedUrl(url)) errors.push("O link do vídeo precisa ser do YouTube, Loom, Vimeo ou Google Drive.");
    return { value: { title, description, steps, videoUrl: url || null }, errors };
}

/** Texto padrão das etapas fixas, se a aba Etapas ainda não tiver a etapa (mesmo texto da migração). */
export const DEFAULT_FIXED_STEPS: Record<Exclude<OnboardingStepKind, "extra">, { title: string; description: string; steps: string[] }> = {
    ml: { title: "Conectar o Mercado Livre", description: "Liga a sua conta ao painel para acompanharmos vendas, anúncios e estoque.", steps: ["Toque no botão abaixo.", "Entre na conta do Mercado Livre da sua loja (a conta principal, não a de um colaborador).", "Autorize a Mercado Mind. Você volta para cá sozinho.", "Toque em Sincronizar meus anúncios. A sincronização roda sozinha e você já segue para a próxima etapa."] },
    colaborador: { title: "Liberar acesso de colaborador", description: "Convide o nosso time como colaborador na sua conta do Mercado Livre.", steps: ["No Mercado Livre, abra Minha conta › Configurações › Colaboradores.", "Toque em Convidar colaborador e use o e-mail que o nosso time passou no WhatsApp.", "Marque todas as permissões e envie.", "Volte aqui e toque em Já enviei o convite."] },
    custo: { title: "Enviar a planilha de custo", description: "O custo de cada produto, para calcularmos a margem real.", steps: ["Baixe o modelo abaixo (ou use a sua planilha).", "Preencha uma linha por produto, com SKU e custo.", "Envie o arquivo aqui ou cole o link do Google Planilhas."] },
};

/** Garante as 3 etapas fixas na lista (as que faltarem entram no fim, com o texto padrão). */
export function withFixedSteps<T extends { kind: OnboardingStepKind }>(rows: T[], make: (kind: Exclude<OnboardingStepKind, "extra">) => T): T[] {
    const out = [...rows];
    for (const kind of FIXED_STEP_KINDS as Array<Exclude<OnboardingStepKind, "extra">>) if (!out.some((r) => r.kind === kind)) out.push(make(kind));
    return out;
}

/** Nova ordem: só aceita uma permutação exata dos ids existentes. */
export function orderIsValid(current: string[], next: unknown): next is string[] {
    if (!Array.isArray(next) || next.length !== current.length) return false;
    const a = [...current].sort().join(","), b = [...next].map(String).sort().join(",");
    return a === b;
}

// ---------- Botões de cada etapa (editáveis na aba Etapas) ----------

export type ResourceMode = "padrao" | "arquivo" | "link" | "nenhum";
/** Botão de apoio da etapa: o modelo padrão (só na planilha de custo), um arquivo enviado, um link ou nada. */
export interface StepResource { mode: ResourceMode; label: string; url: string | null; filePath: string | null; fileName: string | null }
export interface StepSettings {
    /** Texto do botão principal (Conectar, Já enviei o convite, Enviar a planilha, Já fiz esta etapa). */
    buttonLabel: string;
    resource: StepResource;
    /** Só na planilha de custo: o que o cliente pode usar para enviar. */
    allowUpload: boolean;
    allowLink: boolean;
    allowLater: boolean;
}

const NO_RESOURCE: StepResource = { mode: "nenhum", label: "", url: null, filePath: null, fileName: null };
export const DEFAULT_SETTINGS: Record<OnboardingStepKind, StepSettings> = {
    ml: { buttonLabel: "Conectar minha conta do Mercado Livre", resource: NO_RESOURCE, allowUpload: true, allowLink: true, allowLater: true },
    colaborador: { buttonLabel: "Já enviei o convite", resource: NO_RESOURCE, allowUpload: true, allowLink: true, allowLater: true },
    custo: { buttonLabel: "Enviar a planilha", resource: { ...NO_RESOURCE, mode: "padrao", label: "Baixar o modelo da planilha" }, allowUpload: true, allowLink: true, allowLater: true },
    extra: { buttonLabel: "Já fiz esta etapa", resource: NO_RESOURCE, allowUpload: true, allowLink: true, allowLater: true },
};

export const STEP_FILE_PATH = /^kb\/arquivos\/[0-9a-f-]{36}\.(pdf|xlsx|xls|csv|ods|doc|docx|png|jpe?g|zip|txt)$/;
export const STEP_FILE_MAX_BYTES = 4 * 1024 * 1024;

/** Junta o que foi salvo com o padrão da etapa; o que vier inválido volta ao padrão. */
export function stepSettings(kind: OnboardingStepKind, raw: any): StepSettings {
    const base = DEFAULT_SETTINGS[kind];
    const r = raw && typeof raw === "object" ? raw : {};
    const label = (v: unknown, fallback: string) => text(v, 60) || fallback;
    const res = r.resource && typeof r.resource === "object" ? r.resource : null;
    let resource: StepResource = base.resource;
    if (res) {
        const mode: ResourceMode = ["padrao", "arquivo", "link", "nenhum"].includes(res.mode) ? res.mode : base.resource.mode;
        const url = text(res.url, 500);
        const filePath = typeof res.filePath === "string" && STEP_FILE_PATH.test(res.filePath) ? res.filePath : null;
        if (mode === "nenhum" || (mode === "padrao" && kind !== "custo")) resource = { ...NO_RESOURCE };
        else if (mode === "padrao") resource = { ...NO_RESOURCE, mode, label: label(res.label, "Baixar o modelo da planilha") };
        else if (mode === "link" && /^https:\/\/\S+$/.test(url)) resource = { ...NO_RESOURCE, mode, label: label(res.label, "Abrir link"), url };
        else if (mode === "arquivo" && filePath) resource = { ...NO_RESOURCE, mode, label: label(res.label, "Baixar arquivo"), filePath, fileName: text(res.fileName, 120) || "arquivo" };
    }
    const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
    const out: StepSettings = {
        buttonLabel: label(r.buttonLabel, base.buttonLabel),
        resource,
        allowUpload: flag(r.allowUpload, base.allowUpload),
        allowLink: flag(r.allowLink, base.allowLink),
        allowLater: flag(r.allowLater, base.allowLater),
    };
    if (kind === "custo" && !out.allowUpload && !out.allowLink) out.allowUpload = true;
    return out;
}

/** Erros para mostrar no editor (o que stepSettings descartaria em silêncio). */
export function stepSettingsErrors(kind: OnboardingStepKind, raw: any): string[] {
    const errors: string[] = [];
    const res = raw?.resource;
    if (res?.mode === "link" && !/^https:\/\/\S+$/.test(String(res.url || "").trim())) errors.push("O link do botão de apoio precisa começar com https://.");
    if (res?.mode === "arquivo" && !(typeof res.filePath === "string" && STEP_FILE_PATH.test(res.filePath))) errors.push("Envie o arquivo do botão de apoio.");
    if (kind === "custo" && raw?.allowUpload === false && raw?.allowLink === false) errors.push("Deixe o cliente enviar a planilha por arquivo ou por link (pelo menos um).");
    return errors;
}
