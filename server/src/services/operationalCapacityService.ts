/**
 * Gestão operacional (somente admin): capacidade da operação e cadastro de KPIs.
 * Regras de cálculo em capacityRules.ts. Funciona sem as tabelas novas
 * (configured=false → a tela pede para configurar), sem quebrar.
 */
import axios from "axios";
import { supabase } from "../config/supabase";
import { redis } from "../config/redis";
import { QUEUE_NAMESPACE } from "../queues/queueNames";
import { KNOWN_DELIVERY_OPTIONS, deliveryTypeFieldId } from "../config/clickupDeliveryType";
import { deliveryOptionFromTaskData, isMissingTableError } from "./capacityRules";
import { ClickUpService } from "./clickupService";
import { OperationalControlService, TaskRow } from "./operationalControlService";
import { isOpenTask } from "./operationalRoutineRules";
import { isRobotParent, visibleChildren } from "./operationalQueueRows";
import {
    CapacityMember,
    CapacityTask,
    FixedActivity,
    TypeConfig,
    LoadPeriod,
    countableItems,
    monthlyCapacity,
    resolvePeriod,
    resolveDeliveryType,
    weeklyLoad,
} from "./capacityRules";

export const DEFAULT_ROLES = ["Operador de contas", "Criação e pesquisa", "Ads", "Liderança e suporte", "Comercial"];
const OPTIONS_CACHE_KEY = `${QUEUE_NAMESPACE}:ops-capacity:delivery-options`;
const OPTIONS_CACHE_TTL = 6 * 60 * 60;
const DETAIL_COLUMNS = "task_id, list_id, list_name, name, status, status_type, date_created, date_done, due_date, assignee_ids, is_market_research, task_data";

export interface DeliveryOption { id: string; name: string; color: string | null }

export class CapacityTablesMissingError extends Error {
    constructor() { super("As tabelas da Gestão operacional ainda não foram criadas neste banco."); }
}

function toCapacityTask(row: TaskRow, ownerByList: Map<string, { ownerId: string; listName?: string }>): CapacityTask {
    const client = ownerByList.get(String(row.list_id));
    return {
        taskId: String(row.task_id),
        parentId: row.parent_id ? String(row.parent_id) : null,
        name: String(row.name || row.task_data?.name || ""),
        listName: String(client?.listName || row.list_name || row.task_data?.list?.name || ""),
        tags: (row.task_data?.tags || []).map((tag: any) => String(tag?.name || "")),
        isMarketResearch: row.is_market_research === true,
        deliveryOptionId: deliveryOptionFromTaskData(row.task_data),
        assigneeIds: (row.assignee_ids || []).map(String),
        dueDate: row.due_date || null,
        dateCreated: row.date_created || null,
        ownerId: client?.ownerId || null,
    };
}

interface CapacityConfig {
    configured: boolean;
    types: Array<TypeConfig & { updatedByName: string | null; updatedAt: string | null }>;
    members: Array<CapacityMember & { email: string | null }>;
    fixed: FixedActivity[];
    roles: string[];
    history: any[];
}

export class OperationalCapacityService {
    static async deliveryOptions(listId: string | null): Promise<DeliveryOption[]> {
        try {
            const cached = await redis.get(OPTIONS_CACHE_KEY).catch(() => null);
            if (cached) return JSON.parse(cached);
        } catch { /* cache indisponível */ }
        try {
            if (!listId) throw new Error("sem lista");
            const key = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim() || "";
            const response = await axios.get(`https://api.clickup.com/api/v2/list/${encodeURIComponent(listId)}/field`, { headers: { Authorization: key }, timeout: 10_000 });
            const field = (response.data?.fields || []).find((item: any) => String(item?.id) === deliveryTypeFieldId());
            const options: DeliveryOption[] = (field?.type_config?.options || [])
                .sort((a: any, b: any) => Number(a.orderindex) - Number(b.orderindex))
                .map((option: any) => ({ id: String(option.id), name: String(option.name || option.label || ""), color: option.color || null }));
            if (!options.length) throw new Error("campo sem opções");
            await redis.set(OPTIONS_CACHE_KEY, JSON.stringify(options), "EX", OPTIONS_CACHE_TTL).catch(() => undefined);
            return options;
        } catch (error: any) {
            console.warn(`[OperationalCapacity] Opções do "Tipo de entrega" indisponíveis no ClickUp (${error?.response?.status ? `HTTP ${error.response.status}` : error?.message}); usando o catálogo conhecido.`);
            return KNOWN_DELIVERY_OPTIONS;
        }
    }

    static async loadConfig(options: DeliveryOption[]): Promise<CapacityConfig> {
        const [types, members, fixed, settings, history] = await Promise.all([
            supabase.from("ops_delivery_type_times").select("option_id, option_name, minutes, role, updated_by_name, updated_at"),
            supabase.from("ops_capacity_members").select("member_id, name, email, active, role, weekly_hours, delivery_pct"),
            supabase.from("ops_fixed_activities").select("id, name, role, scope, minutes_per_client_week").order("name"),
            supabase.from("ops_capacity_settings").select("key, value"),
            supabase.from("ops_capacity_history").select("entity, entity_id, entity_label, before_value, after_value, changed_by_name, changed_at").order("changed_at", { ascending: false }).limit(100),
        ]);
        const results = [types, members, fixed, settings, history];
        if (results.some((result) => result.error && isMissingTableError(result.error))) {
            return {
                configured: false,
                types: options.map((option) => ({ optionId: option.id, name: option.name, minutes: null, role: null, updatedByName: null, updatedAt: null })),
                members: [], fixed: [], roles: DEFAULT_ROLES, history: [],
            };
        }
        const failed = results.find((result) => result.error);
        if (failed?.error) throw failed.error;
        const timeById = new Map((types.data || []).map((row: any) => [String(row.option_id), row]));
        const roles = (settings.data || []).find((row: any) => row.key === "roles")?.value;
        return {
            configured: true,
            // Tipos vêm das opções do ClickUp; tipo novo aparece sem tempo.
            types: options.map((option) => {
                const row: any = timeById.get(option.id);
                return {
                    optionId: option.id,
                    name: option.name,
                    minutes: row?.minutes === null || row?.minutes === undefined ? null : Number(row.minutes),
                    role: row?.role || null,
                    updatedByName: row?.updated_by_name || null,
                    updatedAt: row?.updated_at || null,
                };
            }),
            members: (members.data || []).map((row: any) => ({
                memberId: String(row.member_id), name: String(row.name), email: row.email || null, active: row.active !== false,
                role: row.role || null, weeklyHours: Number(row.weekly_hours || 0), deliveryPct: Number(row.delivery_pct || 0),
            })),
            fixed: (fixed.data || []).map((row: any) => ({
                id: String(row.id), name: String(row.name), role: String(row.role),
                minutesPerClientWeek: Number(row.minutes_per_client_week || 0),
            })),
            roles: Array.isArray(roles) && roles.length ? roles.map(String) : DEFAULT_ROLES,
            history: history.data || [],
        };
    }

    private static async readChildren(parentIds: string[], openOnly: boolean): Promise<TaskRow[]> {
        if (openOnly) return OperationalControlService.readOpenSubtasks(parentIds, DETAIL_COLUMNS);
        const rows: TaskRow[] = [];
        for (let index = 0; index < parentIds.length; index += 150) {
            const chunk = parentIds.slice(index, index + 150);
            for (let from = 0; ; from += 1000) {
                const { data, error } = await supabase.from("clickup_tasks").select(`${DETAIL_COLUMNS}, parent_id`)
                    .in("parent_id", chunk).is("deleted_at", null).order("task_id").range(from, from + 999);
                if (error) throw error;
                rows.push(...((data || []) as unknown as TaskRow[]));
                if ((data || []).length < 1000) break;
            }
        }
        return rows;
    }

    static async dashboard(periodInput: { period?: string; from?: string; to?: string } = {}, now = Date.now()) {
        const period = resolvePeriod(periodInput.period, now, { from: periodInput.from, to: periodInput.to });
        const scope = `capacity:v3:${new Date(now).toISOString().slice(0, 13)}:${period.kind}:${period.fromKey}:${period.toKey}`;
        return OperationalControlService.cached(scope, () => this.buildDashboard(now, period));
    }

    static async buildDashboard(now: number, period: LoadPeriod = resolvePeriod("this_week", now)) {
        const directory = await OperationalControlService.activeClientDirectory();
        const listIds = [...directory.clientByList.keys()];
        const firstAdList = [...directory.clientByList.entries()].find(([, client]) => /anuncio/i.test(String(client.listName || "").normalize("NFD").replace(/[̀-ͯ]/g, "")))?.[0] || listIds[0] || null;
        const options = await this.deliveryOptions(firstAdList);
        const config = await this.loadConfig(options);
        // Trabalho fixo vale para todos os clientes ativos (Gestão ou Publicidade).
        const clients = { active: directory.clients.length };
        const base = { generatedAt: now, configured: config.configured, clients };
        if (!config.configured || !config.members.some((member) => member.active)) {
            return { ...base, needsSetup: true, people: [], roles: [], summary: null, week: null };
        }

        const since = now - 30 * 86_400_000;
        const [openParentsRaw, createdParentsRaw] = listIds.length ? await Promise.all([
            OperationalControlService.readTasksInLists(listIds, DETAIL_COLUMNS, (query) => query.not("status", "ilike", "conclu_do")),
            OperationalControlService.readTasksInLists(listIds, DETAIL_COLUMNS, (query) => query.gte("date_created", since)),
        ]) : [[], []];
        const openParents = openParentsRaw.filter((task) => isOpenTask(task));
        const [openChildren, createdChildren] = await Promise.all([
            this.readChildren(openParents.filter((task) => !isRobotParent(task)).map((task) => String(task.task_id)), true),
            this.readChildren(createdParentsRaw.filter((task) => !isRobotParent(task)).map((task) => String(task.task_id)), false),
        ]);
        const toTask = (row: TaskRow) => toCapacityTask(row, directory.clientByList);
        const group = (rows: TaskRow[]) => {
            const map = new Map<string, TaskRow[]>();
            for (const row of rows) map.set(String(row.parent_id), [...(map.get(String(row.parent_id)) || []), row]);
            return map;
        };
        const openByParent = group(openChildren);
        const openItems = countableItems(
            openParents.map(toTask),
            new Map(openParents.map((parent) => [String(parent.task_id), visibleChildren(parent, openByParent.get(String(parent.task_id)) || []).map(toTask)])),
        );
        const createdByParent = group(createdChildren);
        const createdItems = countableItems(
            createdParentsRaw.map(toTask),
            new Map(createdParentsRaw.filter((parent) => !isRobotParent(parent)).map((parent) => [String(parent.task_id), (createdByParent.get(String(parent.task_id)) || []).map(toTask)])),
        );

        const rowById = new Map([...openParents, ...openChildren].map((row) => [String(row.task_id), row]));
        const typeNameById = new Map(config.types.map((type) => [type.optionId, type.name]));
        const week = weeklyLoad({ period, items: openItems, types: config.types, members: config.members, fixed: config.fixed, clients, now });
        const month = monthlyCapacity({ roles: config.roles, members: config.members, createdItems, types: config.types, fixed: config.fixed, clients, now });
        const committed = week.people.reduce((total, person) => total + person.committedHours, 0);
        const available = week.people.reduce((total, person) => total + person.availableHours, 0);
        return {
            ...base,
            needsSetup: false,
            week: week.week,
            period: { kind: period.kind, fromKey: period.fromKey, toKey: period.toKey, includeOverdue: period.includeOverdue, businessDays: period.businessDays },
            summary: {
                fitsMore: month.fitsMore,
                bottleneck: month.bottleneck,
                bottleneckPeople: month.roles.find((role) => role.role === month.bottleneck)?.people || [],
                occupancyPct: available > 0 ? Math.round((committed / available) * 100) : null,
                committedHours: committed,
                availableHours: available,
                outOfScope: {
                    total: week.outOfScope.total,
                    noDueDate: week.outOfScope.noDueDate,
                    typeWithoutTime: week.outOfScope.typeWithoutTime,
                    unassigned: week.outOfScope.unassigned,
                },
            },
            // Lista para o pop-up "Fora da conta" (agrupada pelo motivo na tela).
            outOfScopeTasks: week.outOfScope.items.map((item) => {
                const row = rowById.get(item.taskId);
                const parent = row?.parent_id ? rowById.get(String(row.parent_id)) : undefined;
                const client = row ? directory.clientByList.get(String(row.list_id)) : undefined;
                return {
                    taskId: item.taskId,
                    reason: item.reason,
                    name: String(row?.name || row?.task_data?.name || item.taskId),
                    parentName: parent ? String(parent.name || parent.task_data?.name || "") : null,
                    clientName: client?.clientName || "Cliente não identificado",
                    assignees: (row?.task_data?.assignees || []).map((assignee: any) => String(assignee.username || assignee.email || "")).filter(Boolean),
                    typeName: typeNameById.get(item.typeId) || "Outro",
                    dueDate: row?.due_date || null,
                    url: String(row?.task_data?.url || `https://app.clickup.com/t/${item.taskId}`),
                };
            }),
            people: week.people,
            roles: month.roles.filter((role) => role.people.length || role.committedHours > 0),
            weeksInMonth: month.weeks,
        };
    }

    /** Volume no mês por tipo (itens criados nos últimos 30 dias, mesma regra sem dobra). */
    private static async monthlyVolume(listIds: string[], clientByList: Map<string, any>): Promise<Record<string, number>> {
        if (!listIds.length) return {};
        const since = Date.now() - 30 * 86_400_000;
        const parents = await OperationalControlService.readTasksInLists(listIds, DETAIL_COLUMNS, (query) => query.gte("date_created", since));
        const children = await this.readChildren(parents.filter((task) => !isRobotParent(task)).map((task) => String(task.task_id)), false);
        const byParent = new Map<string, CapacityTask[]>();
        for (const child of children) byParent.set(String(child.parent_id), [...(byParent.get(String(child.parent_id)) || []), toCapacityTask(child, clientByList)]);
        const volume: Record<string, number> = {};
        for (const { type } of countableItems(parents.map((row) => toCapacityTask(row, clientByList)), byParent)) {
            volume[type.typeId] = (volume[type.typeId] || 0) + 1;
        }
        return volume;
    }

    static async settings() {
        const directory = await OperationalControlService.activeClientDirectory();
        const listIds = [...directory.clientByList.keys()];
        const options = await this.deliveryOptions(listIds[0] || null);
        const [config, volume, clickupMembers] = await Promise.all([
            this.loadConfig(options),
            this.monthlyVolume(listIds, directory.clientByList).catch(() => ({} as Record<string, number>)),
            ClickUpService.getWorkspaceMembers().catch(() => []),
        ]);
        return {
            ...config,
            types: config.types.map((type) => ({ ...type, volumeMonth: volume[type.optionId] || 0 })),
            clickupMembers: clickupMembers.map((member) => ({ id: String(member.id), name: member.username, email: member.email })),
        };
    }

    static async saveSettings(body: any, user: { id: string; name: string | null }) {
        const directory = await OperationalControlService.activeClientDirectory();
        const options = await this.deliveryOptions([...directory.clientByList.keys()][0] || null);
        const current = await this.loadConfig(options);
        if (!current.configured) throw new CapacityTablesMissingError();
        const stamp = { updated_by: user.id, updated_by_name: user.name, updated_at: new Date().toISOString() };
        const history: any[] = [];
        const changed = (before: any, after: any) => JSON.stringify(before ?? null) !== JSON.stringify(after ?? null);
        const num = (value: any) => (value === "" || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));

        const types = Array.isArray(body?.types) ? body.types : [];
        const typeRows = [];
        for (const type of types) {
            const before = current.types.find((item) => item.optionId === String(type.optionId));
            const after = { minutes: num(type.minutes), role: type.role ? String(type.role) : null };
            if (before && !changed({ minutes: before.minutes, role: before.role }, after)) continue;
            typeRows.push({ option_id: String(type.optionId), option_name: String(type.name || before?.name || ""), ...after, ...stamp });
            history.push({ entity: "delivery_type", entity_id: String(type.optionId), entity_label: String(type.name || before?.name || ""), before_value: before ? { minutes: before.minutes, role: before.role } : null, after_value: after });
        }

        const members = Array.isArray(body?.members) ? body.members : [];
        const memberRows = [];
        for (const member of members) {
            const before = current.members.find((item) => item.memberId === String(member.memberId));
            const after = {
                active: member.active !== false, role: member.role ? String(member.role) : null,
                weekly_hours: Math.max(0, num(member.weeklyHours) ?? 0), delivery_pct: Math.min(100, Math.max(0, num(member.deliveryPct) ?? 0)),
            };
            const beforeValue = before ? { active: before.active, role: before.role, weekly_hours: before.weeklyHours, delivery_pct: before.deliveryPct } : null;
            if (beforeValue && !changed(beforeValue, after)) continue;
            memberRows.push({ member_id: String(member.memberId), name: String(member.name || before?.name || ""), email: member.email || before?.email || null, ...after, ...stamp });
            history.push({ entity: "member", entity_id: String(member.memberId), entity_label: String(member.name || before?.name || ""), before_value: beforeValue, after_value: after });
        }
        const removedMembers = current.members.filter((item) => !members.some((member: any) => String(member.memberId) === item.memberId));

        const fixed = Array.isArray(body?.fixed) ? body.fixed : [];
        const fixedRows = [];
        for (const activity of fixed) {
            const before = activity.id ? current.fixed.find((item) => item.id === String(activity.id)) : undefined;
            const after = { name: String(activity.name || "").trim(), role: String(activity.role || ""), minutes_per_client_week: Math.max(0, num(activity.minutesPerClientWeek) ?? 0) };
            if (!after.name || !after.role) continue;
            const beforeValue = before ? { name: before.name, role: before.role, minutes_per_client_week: before.minutesPerClientWeek } : null;
            if (beforeValue && !changed(beforeValue, after)) continue;
            // A coluna scope continua na tabela (check legado); grava sempre 'all_active'.
            fixedRows.push({ ...(before ? { id: before.id } : {}), ...after, scope: "all_active", ...stamp });
            history.push({ entity: "fixed_activity", entity_id: before?.id || "novo", entity_label: after.name, before_value: beforeValue, after_value: after });
        }
        const removedFixed = current.fixed.filter((item) => !fixed.some((activity: any) => String(activity.id || "") === item.id));

        const roles = Array.isArray(body?.roles) ? [...new Set(body.roles.map((role: any) => String(role).trim()).filter(Boolean))] : current.roles;
        const rolesChanged = changed(current.roles, roles);

        const run = async (promise: PromiseLike<{ error: any }>) => { const { error } = await promise; if (error) throw error; };
        if (typeRows.length) await run(supabase.from("ops_delivery_type_times").upsert(typeRows, { onConflict: "option_id" }));
        if (memberRows.length) await run(supabase.from("ops_capacity_members").upsert(memberRows, { onConflict: "member_id" }));
        for (const member of removedMembers) {
            await run(supabase.from("ops_capacity_members").delete().eq("member_id", member.memberId));
            history.push({ entity: "member", entity_id: member.memberId, entity_label: member.name, before_value: { active: member.active, role: member.role, weekly_hours: member.weeklyHours, delivery_pct: member.deliveryPct }, after_value: null });
        }
        const newFixed = fixedRows.filter((row: any) => !row.id);
        const updatedFixed = fixedRows.filter((row: any) => row.id);
        if (newFixed.length) await run(supabase.from("ops_fixed_activities").insert(newFixed));
        if (updatedFixed.length) await run(supabase.from("ops_fixed_activities").upsert(updatedFixed, { onConflict: "id" }));
        for (const activity of removedFixed) {
            await run(supabase.from("ops_fixed_activities").delete().eq("id", activity.id));
            history.push({ entity: "fixed_activity", entity_id: activity.id, entity_label: activity.name, before_value: { name: activity.name, role: activity.role, minutes_per_client_week: activity.minutesPerClientWeek }, after_value: null });
        }
        if (rolesChanged) {
            await run(supabase.from("ops_capacity_settings").upsert({ key: "roles", value: roles, ...stamp }, { onConflict: "key" }));
            history.push({ entity: "setting", entity_id: "roles", entity_label: "Funções", before_value: current.roles, after_value: roles });
        }
        if (history.length) {
            await run(supabase.from("ops_capacity_history").insert(history.map((entry) => ({ ...entry, changed_by: user.id, changed_by_name: user.name }))));
            await OperationalControlService.invalidateCache();
        }
        return { saved: history.length };
    }
}
