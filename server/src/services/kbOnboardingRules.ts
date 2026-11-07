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
