import { supabase } from '../config/supabase';
import { LockService } from '../utils/lock';
import { ClickUpFolderStore } from './clickupFolderStore';
import { ClickUpService, ClickUpTask } from './clickupService';
import { ClickUpTaskStore } from './clickupTaskStore';
import { auditTaskDefinition } from './mlAuditTaskDefinitions';
import { isOpenClickUpTask, selectCanonicalOpenTask } from './clickupTaskSelection';
import { robotDeliveryOptionId } from '../config/clickupDeliveryType';

const RESPONSIBLE_ID = 118082437;

function normalizeCreatedTask(task: any, listId: string, listName: string): ClickUpTask {
    return ClickUpService.normalizeTask({ ...task, list: task.list || { id: listId, name: listName } });
}

export class MLAuditClickUpTaskService {
    static async ensureTask(ownerId: string, itemId: string, issueType: string): Promise<'created' | 'open' | 'snoozed'> {
        const definition = auditTaskDefinition(issueType);
        if (!definition) throw new Error(`Unsupported audit issue type ${issueType}`);
        const lease = await LockService.acquireLease(`clickup-audit-delivery:${ownerId}:${issueType}`, 120);
        if (!lease) throw new Error('Audit task delivery group is busy');
        try {
            const [{ data: account, error: accountError }, { data: roles, error: rolesError }] = await Promise.all([
                supabase.from('ml_tokens').select('list_id,plano,ml_user_id,is_robot_active')
                    .eq('owner_id', ownerId).single(),
                supabase.from('user_roles').select('user_id,linked_owner_id,role,is_active')
                    .or(`user_id.eq.${ownerId},linked_owner_id.eq.${ownerId}`),
            ]);
            if (accountError) throw accountError;
            if (rolesError) throw rolesError;
            const role = (roles || []).find((row: any) => row.user_id === ownerId)
                || (roles || []).find((row: any) => row.linked_owner_id === ownerId);
            const plan = String(account.plano || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            if (account.is_robot_active === false || role?.is_active !== true || role?.role !== 'cliente'
                || plan !== 'gestao') throw new Error('Pilot account is not eligible for ClickUp audit tasks');

            const folder = await ClickUpFolderStore.ensureFolderSeeded(account.list_id);
            const list = (folder.lists || []).find((row: any) =>
                String(row.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes('gerais'));
            if (!list?.id) throw new Error('Demandas Gerais list not found for pilot account');
            await ClickUpTaskStore.ensureListsSeeded([String(list.id)]);
            const { tasks } = await ClickUpTaskStore.getTasks([String(list.id)]);
            let parent = selectCanonicalOpenTask(tasks.filter((task) => !task.parent
                && task.name.includes(definition.parentName)));
            if (!parent) {
                const created = await ClickUpService.createTask(String(list.id), {
                    name: `[ROBÔ] ${definition.parentName}`,
                    description: `O robô identificou pendências de: ${definition.parentName}`,
                    assignees: [RESPONSIBLE_ID],
                }, [], { deliveryOptionId: robotDeliveryOptionId(issueType) });
                parent = normalizeCreatedTask(created.task, String(list.id), list.name);
                await ClickUpTaskStore.upsertTasks([parent]);
            }

            const { data: tracking, error: trackingError } = await supabase.from('ml_robot_tasks').select('*')
                .eq('owner_id', ownerId).eq('error_type', issueType).eq('mlb_id', itemId).maybeSingle();
            if (trackingError) throw trackingError;
            // Regra: o mesmo MLB nunca entra duas vezes na mesma tarefa pai (aberta ou concluída).
            const sameParent = tasks.filter((task) => task.parent === parent!.id && task.name === `MLB: ${itemId}`);
            const openChildren = sameParent.filter((task) => isOpenClickUpTask(task));
            const openChild = selectCanonicalOpenTask(openChildren) || sameParent[0];
            if (openChild) {
                if (openChildren.length > 1) {
                    console.warn(`[MLAuditClickUpTaskService] ${openChildren.length} subtarefas abertas para `
                        + `${issueType}/${itemId}; reutilizando a canônica ${openChild.id}.`);
                }
                const trackingRow = { owner_id: ownerId, ml_user_id: account.ml_user_id, mlb_id: itemId,
                    error_type: issueType, clickup_task_id: openChild.id,
                    last_status: openChild.status?.status || 'to do', updated_at: new Date().toISOString() };
                if (tracking) {
                    const { error } = await supabase.from('ml_robot_tasks').update(trackingRow).eq('id', tracking.id);
                    if (error) throw error;
                } else {
                    const { error } = await supabase.from('ml_robot_tasks').insert(trackingRow);
                    if (error) throw error;
                }
                return 'open';
            }
            if (tracking && Date.now() - new Date(tracking.updated_at || tracking.created_at).getTime() < 7 * 86_400_000) {
                return 'snoozed';
            }

            const created = await ClickUpService.createTask(String(list.id), {
                name: `MLB: ${itemId}`, parent: parent.id, assignees: [RESPONSIBLE_ID],
                description: definition.description(itemId),
            }, [], { deliveryOptionId: robotDeliveryOptionId(issueType) });
            const task = normalizeCreatedTask(created.task, String(list.id), list.name);
            await ClickUpTaskStore.upsertTasks([task]);
            const trackingRow = { owner_id: ownerId, ml_user_id: account.ml_user_id, mlb_id: itemId,
                error_type: issueType, clickup_task_id: task.id,
                last_status: task.status?.status || 'to do', updated_at: new Date().toISOString() };
            if (tracking) {
                const { error } = await supabase.from('ml_robot_tasks').update(trackingRow).eq('id', tracking.id);
                if (error) throw error;
            } else {
                const { error } = await supabase.from('ml_robot_tasks').insert(trackingRow);
                if (error) throw error;
            }
            return 'created';
        } finally {
            await LockService.releaseLease(lease);
        }
    }
}
