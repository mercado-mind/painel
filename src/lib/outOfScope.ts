/** Pop-up "Fora da conta" da Gestão operacional (sem dependências de navegador). */

export type OutOfScopeReason = "unassigned" | "noDueDate" | "typeWithoutTime";
export interface OutOfScopeTask {
  taskId: string;
  reason: OutOfScopeReason;
  name: string;
  parentName: string | null;
  clientName: string;
  assignees: string[];
  typeName: string;
  dueDate: number | null;
  url: string;
}

export const OUT_OF_SCOPE_GROUPS: Array<{ reason: OutOfScopeReason; label: string }> = [
  { reason: "unassigned", label: "Sem responsável" },
  { reason: "noDueDate", label: "Sem prazo" },
  { reason: "typeWithoutTime", label: "Tipo sem tempo" },
];

/** Agrupa as tarefas fora da conta pelo motivo (ordem: sem responsável, sem prazo, tipo sem tempo). */
export function groupOutOfScope(tasks: OutOfScopeTask[]) {
  return OUT_OF_SCOPE_GROUPS.map((group) => ({ ...group, tasks: tasks.filter((task) => task.reason === group.reason) }))
    .filter((group) => group.tasks.length);
}
