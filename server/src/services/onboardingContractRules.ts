// Contrato informado na geração do formulário do cliente (regras puras, testadas em tests/onboardingContract.test.ts).
import crypto from "crypto";

export type OnboardingFormat = "TCV" | "MRR";
export interface OnboardingContract { format: OnboardingFormat; value: number; startDate: string; endDate: string }

const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`))
    && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

/** Lê e valida o contrato vindo da tela de geração. TCV = valor total; MRR = mensalidade. */
export function parseOnboardingContract(body: any): { contract?: OnboardingContract; error?: string } {
    const format = body?.contract_format;
    if (format !== "TCV" && format !== "MRR") return { error: "Selecione o formato do contrato: TCV ou MRR" };
    const value = Number(String(body?.contract_value ?? "").replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) return { error: format === "TCV" ? "Informe o valor total do contrato" : "Informe o valor da mensalidade" };
    const startDate = body?.contract_start, endDate = body?.contract_end;
    if (!isDay(startDate)) return { error: "Informe a data de início do contrato" };
    if (!isDay(endDate)) return { error: "Informe a data de fim do contrato" };
    if (endDate <= startDate) return { error: "A data de fim do contrato precisa ser depois do início" };
    return { contract: { format, value: Math.round(value * 100) / 100, startDate, endDate } };
}

/** Tipo antigo do formulário (usado no ClickUp, planilha e ml_tokens): TCV = D0 (pré-pago), MRR = Mensal. */
export const contractTypeOf = (format: OnboardingFormat) => (format === "TCV" ? "d0" : "monthly") as "d0" | "monthly";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
/** Código curto do link (14 caracteres, ~81 bits). Só letras e números: o WhatsApp não quebra o link. */
export function shortLinkCode(length = 14): string {
    const bytes = crypto.randomBytes(length * 2);
    let out = "";
    for (let i = 0; i < bytes.length && out.length < length; i++) {
        const b = bytes[i];
        if (b < 256 - (256 % ALPHABET.length)) out += ALPHABET[b % ALPHABET.length];
    }
    return out;
}
export const isShortLinkCode = (token: string) => /^[A-Za-z0-9]{12,32}$/.test(token);
