import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyWindows } from '../src/utils/weeklyItemSnapshot';
import { isWeeklySnapshotDayInSaoPaulo } from '../src/utils/dailyAutomation';

test('janelas de 7 dias: atual até a véspera e anterior logo antes', () => {
    assert.deepEqual(weeklyWindows('2026-10-25'), [
        { periodStart: '2026-10-19', periodEnd: '2026-10-25' },
        { periodStart: '2026-10-12', periodEnd: '2026-10-18' },
    ]);
});

test('janelas atravessam a virada do mês', () => {
    assert.deepEqual(weeklyWindows('2026-11-02'), [
        { periodStart: '2026-10-27', periodEnd: '2026-11-02' },
        { periodStart: '2026-10-20', periodEnd: '2026-10-26' },
    ]);
});

test('foto semanal só roda segunda e terça no horário de São Paulo', () => {
    assert.equal(isWeeklySnapshotDayInSaoPaulo(new Date('2026-10-26T13:27:00Z')), true);
    assert.equal(isWeeklySnapshotDayInSaoPaulo(new Date('2026-10-27T13:27:00Z')), true);
    assert.equal(isWeeklySnapshotDayInSaoPaulo(new Date('2026-10-28T13:27:00Z')), false);
    assert.equal(isWeeklySnapshotDayInSaoPaulo(new Date('2026-10-26T02:00:00Z')), false);
});
