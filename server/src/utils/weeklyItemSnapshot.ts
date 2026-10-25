import { rollingDates } from './commerceDaily';

export type WeeklyWindow = { periodStart: string; periodEnd: string };

// Janela atual = 7 dias até a véspera; anterior = os 7 dias antes dela.
// É a mesma conta do relatorio_semanal.py (semana anterior → semana atual).
export function weeklyWindows(endDate: string): [WeeklyWindow, WeeklyWindow] {
    const current = rollingDates(endDate, 7);
    const previous = rollingDates(rollingDates(current[0], 2)[0], 7);
    return [
        { periodStart: current[0], periodEnd: current[6] },
        { periodStart: previous[0], periodEnd: previous[6] },
    ];
}
