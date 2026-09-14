import { ClientContractType } from "../utils/onboardingToken";
import { withRetry } from "../utils/retry";

interface ClientSheetRecord {
    responsibleName: string;
    storeName: string;
    storeNiche: string;
    email: string;
    password: string;
    contractType: ClientContractType;
    completedAt: Date;
}

interface ValuesResponse {
    values?: unknown[][];
}

const DEFAULT_SPREADSHEET_ID = "1CrlPgnSqKELh8GFKEX7gLyA-6Pj5Zl9YTIb5F2p89fU";

function normalize(value: unknown) {
    return String(value ?? "").trim().toLocaleLowerCase("pt-BR");
}

function formatDate(date: Date) {
    return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "America/Sao_Paulo",
    }).format(date);
}

function getD0EndDate(entryDate: Date, contractType: ClientContractType) {
    if (contractType !== "d0") return "";
    const endDate = new Date(entryDate);
    endDate.setMonth(endDate.getMonth() + 3);
    return formatDate(endDate);
}

export class ClientOnboardingGoogleSheetsService {
    private static readonly apiBase = "https://sheets.googleapis.com/v4/spreadsheets";

    private static getSpreadsheetId() {
        return process.env.GOOGLE_CLIENTS_SPREADSHEET_ID?.trim() || DEFAULT_SPREADSHEET_ID;
    }

    private static async getAccessToken() {
        const clientId = process.env.CLIENT_ID_GOOGLE?.trim();
        const clientSecret = process.env.SECRET_ID_GOOGLE?.trim();
        const refreshToken = process.env.REFRESH_TOKEN_GOOGLE?.trim();

        if (clientId && clientSecret && refreshToken) {
            const response = await fetch("https://oauth2.googleapis.com/token", {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({
                    client_id: clientId,
                    client_secret: clientSecret,
                    refresh_token: refreshToken,
                    grant_type: "refresh_token",
                }),
            });
            const data = await response.json() as { access_token?: string; error_description?: string };
            if (!response.ok || !data.access_token) {
                throw new Error(data.error_description || "Não foi possível renovar o acesso ao Google Sheets");
            }
            return data.access_token;
        }

        const fallbackToken = process.env.ACESS_TOKEN_GOOGLE?.trim();
        if (fallbackToken) return fallbackToken;
        throw new Error("Credenciais do Google Sheets não configuradas");
    }

    private static async request<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
        return withRetry(async () => {
            const response = await fetch(`${this.apiBase}/${this.getSpreadsheetId()}${path}`, {
                ...init,
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                    ...(init?.headers || {}),
                },
            });
            const data = await response.json().catch(() => ({})) as T & { error?: { message?: string } };
            if (!response.ok) {
                const error = new Error(data.error?.message || `Google Sheets respondeu com status ${response.status}`) as Error & { status?: number };
                error.status = response.status;
                throw error;
            }
            return data;
        }, { attempts: 5, delaysMs: [1000, 3000, 8000, 15000], label: "Google Sheets request" });
    }

    private static async getValues(accessToken: string, range: string) {
        return this.request<ValuesResponse>(
            accessToken,
            `/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`
        );
    }

    private static async updateValues(accessToken: string, range: string, values: unknown[][]) {
        await this.request(
            accessToken,
            `/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
            { method: "PUT", body: JSON.stringify({ range, majorDimension: "ROWS", values }) }
        );
    }

    private static async appendValues(accessToken: string, range: string, values: unknown[][]) {
        await this.request(
            accessToken,
            `/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
            { method: "POST", body: JSON.stringify({ range, majorDimension: "ROWS", values }) }
        );
    }

    private static async upsertClient(accessToken: string, record: ClientSheetRecord) {
        const existing = await this.getValues(accessToken, "Clientes!B5:J1000");
        const rowOffset = 5;
        const existingIndex = (existing.values || []).findIndex((row) => normalize(row[1]) === normalize(record.storeName));
        const contractLabel = record.contractType === "d0" ? "D0" : "Mensal";
        const values = [[
            record.responsibleName,
            record.storeName,
            record.storeNiche,
            formatDate(record.completedAt),
            getD0EndDate(record.completedAt, record.contractType),
            "",
            contractLabel,
            contractLabel,
            "Ativo",
        ]];

        if (existingIndex >= 0) {
            await this.updateValues(accessToken, `Clientes!B${rowOffset + existingIndex}:J${rowOffset + existingIndex}`, values);
            return;
        }
        await this.appendValues(accessToken, "Clientes!B:J", values);
    }

    private static async upsertAccess(accessToken: string, record: ClientSheetRecord) {
        const existing = await this.getValues(accessToken, "'acessos-ativos'!A2:F1000");
        const rowOffset = 2;
        const existingIndex = (existing.values || []).findIndex((row) => normalize(row[1]) === normalize(record.email));
        const values = [[record.responsibleName, record.email, record.password]];

        if (existingIndex >= 0) {
            const rowNumber = rowOffset + existingIndex;
            await this.updateValues(accessToken, `'acessos-ativos'!A${rowNumber}:C${rowNumber}`, values);
            return;
        }
        await this.appendValues(accessToken, "'acessos-ativos'!A:C", values);
    }

    static async syncCompletedOnboarding(record: ClientSheetRecord) {
        const accessToken = await this.getAccessToken();
        await this.upsertClient(accessToken, record);
        await this.upsertAccess(accessToken, record);
    }

    static async syncClientRecord(record: ClientSheetRecord) {
        const accessToken = await this.getAccessToken();
        await this.upsertClient(accessToken, record);
    }

    static async syncAccessRecord(record: ClientSheetRecord) {
        const accessToken = await this.getAccessToken();
        await this.upsertAccess(accessToken, record);
    }
}
