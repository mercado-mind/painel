/** Payload do broadcast "clickup-update" no canal Realtime "clickup-events" (sem conteúdo de comentários). */
export function buildClickUpUpdatePayload(event: string, taskId: string | null, listId: string | null, now = new Date()) {
    return { event, task_id: taskId, list_id: listId, timestamp: now.toISOString() };
}
