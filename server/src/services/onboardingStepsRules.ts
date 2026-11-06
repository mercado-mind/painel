// Regras puras do onboarding em etapas (testadas em tests/onboardingSteps.test.ts).

/** Depois de enviar o formulário, o link continua aberto para as etapas por este tempo. */
export const ONBOARDING_STEPS_WINDOW_DAYS = 30;

/** 1 de 4 = só o formulário; cada etapa concluída soma uma. Convite enviado conta (o time confirma depois). */
export function onboardingProgress(s: { ml: boolean; invited: boolean; cost: boolean }) {
    const done = 1 + Number(s.ml) + Number(s.invited) + Number(s.cost);
    return { done, total: 4, complete: done === 4 };
}

const COST_EXT = /\.(xlsx|xls|csv|ods|pdf)$/i;
export const COST_MAX_BYTES = 20 * 1024 * 1024;
export function costSheetFileError(file: { originalname: string; size: number }): string | null {
    if (!COST_EXT.test(file.originalname || "")) return "Envie a planilha em Excel (.xlsx, .xls), CSV, ODS ou PDF.";
    if (file.size > COST_MAX_BYTES) return "O arquivo pode ter no máximo 20 MB.";
    if (file.size === 0) return "O arquivo está vazio.";
    return null;
}
