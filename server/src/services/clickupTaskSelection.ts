import type { ClickUpTask } from './clickupService';

const CLOSED = new Set(['complete', 'completed', 'closed', 'concluido', 'concluído', 'finalizado']);

export function isOpenClickUpTask(task: ClickUpTask): boolean {
    return !task.date_done && task.status?.type !== 'closed'
        && !CLOSED.has(String(task.status?.status || '').normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').toLowerCase());
}

function taskCreatedAt(task: ClickUpTask): number {
    const value = Number(task.date_created);
    return Number.isFinite(value) && value > 0 ? value : Number.MAX_SAFE_INTEGER;
}

export function selectCanonicalOpenTask(tasks: ClickUpTask[]): ClickUpTask | undefined {
    return tasks.filter(isOpenClickUpTask).sort((left, right) => {
        const createdDiff = taskCreatedAt(left) - taskCreatedAt(right);
        return createdDiff || String(left.id).localeCompare(String(right.id));
    })[0];
}
