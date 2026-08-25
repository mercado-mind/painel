import crypto from "crypto";

export type ClientPlanType = "market_research" | "management" | "advertising";
export type ClientContractType = "d0" | "monthly";

export interface ClientOnboardingTokenPayload {
    planType: ClientPlanType;
    contractType: ClientContractType;
    issuedBy: string;
    issuedAt: number;
    expiresAt: number;
    nonce: string;
    marketResearchQuantity: number;
    advertisingQuantity: number;
}

const TOKEN_LIFETIME_SECONDS = 24 * 60 * 60;

function getTokenSecret() {
    const secret = process.env.ONBOARDING_TOKEN_SECRET?.trim();
    if (!secret || secret.length < 32) {
        throw new Error("ONBOARDING_TOKEN_SECRET must contain at least 32 characters");
    }
    return secret;
}

function encode(value: string) {
    return Buffer.from(value, "utf8").toString("base64url");
}

function sign(encodedPayload: string) {
    return crypto.createHmac("sha256", getTokenSecret()).update(encodedPayload).digest("base64url");
}

export function createClientOnboardingToken(
    planType: ClientPlanType,
    contractType: ClientContractType,
    issuedBy: string,
    marketResearchQuantity: number,
    advertisingQuantity: number
) {
    const issuedAt = Math.floor(Date.now() / 1000);
    const payload: ClientOnboardingTokenPayload = {
        planType,
        contractType,
        issuedBy,
        issuedAt,
        expiresAt: issuedAt + TOKEN_LIFETIME_SECONDS,
        nonce: crypto.randomBytes(16).toString("hex"),
        marketResearchQuantity,
        advertisingQuantity,
    };
    const encodedPayload = encode(JSON.stringify(payload));
    return {
        token: `${encodedPayload}.${sign(encodedPayload)}`,
        payload,
    };
}

export function hashClientOnboardingToken(token: string) {
    return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyClientOnboardingToken(token: string): ClientOnboardingTokenPayload {
    const [encodedPayload, signature, extra] = token.split(".");
    if (!encodedPayload || !signature || extra) {
        throw new Error("Link de cadastro inválido");
    }

    const expectedSignature = sign(encodedPayload);
    const received = Buffer.from(signature);
    const expected = Buffer.from(expectedSignature);
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
        throw new Error("Link de cadastro inválido");
    }

    let payload: ClientOnboardingTokenPayload;
    try {
        payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    } catch {
        throw new Error("Link de cadastro inválido");
    }

    if (!payload.expiresAt || payload.expiresAt <= Math.floor(Date.now() / 1000)) {
        throw new Error("Este link expirou. Solicite um novo formulário à Mercado Mind.");
    }
    if (!["market_research", "management", "advertising"].includes(payload.planType)) {
        throw new Error("Plano de cadastro inválido");
    }
    if (!["d0", "monthly"].includes(payload.contractType)) {
        throw new Error("Tipo de contrato inválido");
    }
    if (!Number.isFinite(payload.marketResearchQuantity) || payload.marketResearchQuantity < 0) {
        throw new Error("Quantidade de pesquisas inválida");
    }
    if (!Number.isFinite(payload.advertisingQuantity) || payload.advertisingQuantity < 0) {
        throw new Error("Quantidade de anúncios inválida");
    }
    return payload;
}
