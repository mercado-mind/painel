import { addDays, isBusinessDay, saoPauloDateKey } from "../services/operationalRoutineRules";

/**
 * Datas finais das tarefas criadas pelo painel, em dias úteis (segunda a
 * sexta; feriados ainda não entram), a partir da data de criação no fuso
 * America/Sao_Paulo.
 *
 * Fim de semana: "conta a partir do próximo dia útil" — criada sábado 24/10,
 * segunda é o 1º dia útil, então +3 = quarta 28/10 e +5 = sexta 30/10.
 *
 * Horário: 18:00 de São Paulo (fim do dia útil). O payload continua sem
 * due_date_time, então o ClickUp mostra só a data, como já fazia.
 */
export const DUE_HOUR_SAO_PAULO = 18;

export function addBusinessDaysKey(startKey: string, days: number): string {
    let key = startKey;
    let added = 0;
    while (added < days) {
        key = addDays(key, 1);
        if (isBusinessDay(key)) added += 1;
    }
    return key;
}

/** Timestamp (ms) das 18:00 de São Paulo na data informada (AAAA-MM-DD). */
export function saoPauloEndOfBusinessDay(dateKey: string): number {
    // São Paulo está em UTC-3 o ano todo (sem horário de verão desde 2019).
    return Date.parse(`${dateKey}T${String(DUE_HOUR_SAO_PAULO).padStart(2, "0")}:00:00-03:00`);
}

export function businessDueDate(createdAt: number, days: number): { dateKey: string; timestamp: number } {
    const dateKey = addBusinessDaysKey(saoPauloDateKey(createdAt), days);
    return { dateKey, timestamp: saoPauloEndOfBusinessDay(dateKey) };
}

/**
 * Data final escolhida pelo usuário (opcional): "AAAA-MM-DD" ou timestamp em ms.
 * Retorna null quando não informada ou inválida (aí vale a regra dos dias úteis).
 */
export function parseManualDueDate(value: unknown): number | null {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    const text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        const timestamp = saoPauloEndOfBusinessDay(text);
        return Number.isFinite(timestamp) ? timestamp : null;
    }
    const number = Number(text);
    return Number.isFinite(number) && number > 0 ? number : null;
}
