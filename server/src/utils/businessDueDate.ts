import { isBusinessDay, saoPauloDateKey } from "../services/operationalRoutineRules";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Soma dias úteis (segunda a sexta; feriados não entram) a partir de "now",
 * mantendo o horário (mesmo comportamento do painel desde mar/2026), mas
 * decidindo se cada dia é útil pela data de São Paulo, não pelo relógio do
 * servidor (UTC). Ex.: quinta 22h BRT (= sexta 01h UTC) conta como quinta.
 * Fim de semana: começa a contar no próximo dia útil (sábado +3 = quarta).
 */
export function addBusinessDaysSaoPaulo(now: number, days: number): number {
    let timestamp = now;
    let added = 0;
    while (added < days) {
        timestamp += DAY_MS;
        if (isBusinessDay(saoPauloDateKey(timestamp))) added += 1;
    }
    return timestamp;
}
