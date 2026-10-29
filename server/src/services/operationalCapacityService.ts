/**
 * Gestão operacional (somente admin): capacidade da operação e cadastro de KPIs.
 * Regras de cálculo em capacityRules.ts. Funciona sem as tabelas novas
 * (configured=false → a tela pede para configurar), sem quebrar.
 */
import axios from "axios";
import { supabase } from "../config/supabase";
import { redis } from "../config/redis";
import { QUEUE_NAMESPACE } from "../queues/queueNames";
import { deliveryTypeFieldId } from "../config/clickupDeliveryType";
import { deliveryOptionFromTaskData, isMissingTableError } from "./capacityRules";
import { ClickUpService } from "./clickupService";
import { OperationalControlService, TaskRow } from "./operationalControlService";
import { isOpenTask } from "./operationalRoutineRules";
import { isRobotParent, visibleChildren } from "./operationalQueueRows";
import {
    CapacityClient,
    CapacityListEntry,
    EXTRA_LISTS_SETTING_KEY,
    ExtraList,
    capacityClientFor,
    capacityListMap,
    parseExtraLists,
} from "./capacityExtraLists";
import {
    CapacityMember,
    CapacityTask,
    FixedActivity,
    TypeConfig,
    CountableItem,
    LiveDeliveryOption,
    LoadPeriod,
    countableItems,
    burstDays,
    occurrencesInWindow,
    monthlyCapacity,
    resolvePeriod,
    resolveDeliveryType,
    weeklyLoad,
} from "./capacityRules";

export const DEFAULT_ROLES = ["Operador de contas", "Criação e pesquisa", "Ads", "Liderança e suporte", "Comercial"];
const OPTIONS_CACHE_KEY = `${QUEUE_NAMESPACE}:ops-capacity:delivery-options:v2`;
const OPTIONS_LAST_KNOWN_KEY = `${QUEUE_NAMESPACE}:ops-capacity:delivery-options:last-known`;
const OPTIONS_CACHE_TTL = 10 * 60; // cache curto: opções novas aparecem em até 10 min
const OPTIONS_LAST_KNOWN_TTL = 30 * 24 * 60 * 60;
const DETAIL_COLUMNS = "task_id, list_id, list_name, name, status, status_type, date_created, date_done, due_date, assignee_ids, is_market_research, task_data";

export interface DeliveryOption { id: string; name: string; color: string | null; orderindex: number | null }

export class CapacityTablesMissingError extends Error {
    constructor() { super("As tabelas da Gestão operacional ainda não foram criadas neste banco."); }
}

/** Listas da conta de capacidade (clientes ativos + listas internas ligadas) e os clientes ativos. */
interface CapacityScope { listMap: Map<string, CapacityListEntry>; clients: CapacityClient[] }

function scopeListIds(scope: CapacityScope) { return [...scope.listMap.keys()]; }

function toCapacityTask(row: TaskRow, scope: CapacityScope, options: LiveDeliveryOption[]): CapacityTask {
    const entry = scope.listMap.get(String(row.list_id));
    const client = capacityClientFor(entry, String(row.name || row.task_data?.name || ""), scope.clients);
    return {
        taskId: String(row.task_id),
        parentId: row.parent_id ? String(row.parent_id) : null,
        name: String(row.name || row.task_data?.name || ""),
        listId: String(row.list_id || ""),
        listName: String(entry?.listName || row.list_name || row.task_data?.list?.name || ""),
        tags: (row.task_data?.tags || []).map((tag: any) => String(tag?.name || "")),
        isMarketResearch: row.is_market_research === true,
        deliveryOptionId: deliveryOptionFromTaskData(row.task_data, options),
        assigneeIds: (row.assignee_ids || []).map(String),
        dueDate: row.due_date || null,
        dateCreated: row.date_created || null,
        ownerId: client.ownerId,
    };
}

interface CapacityConfig {
    configured: boolean;
    types: Array<TypeConfig & { updatedByName: string | null; updatedAt: string | null }>;
    members: Array<CapacityMember & { email: string | null }>;
    fixed: FixedActivity[];
    roles: string[];
    extraLists: ExtraList[];
    history: any[];
}

export class OperationalCapacityService {
    /**
     * Opções VIVAS do campo "Tipo de entrega" (id, nome, orderindex) lidas do
     * ClickUp com cache curto. Se o ClickUp falhar, usa a última lista boa
     * (Redis, 30 dias); sem nenhuma, devolve vazio (nunca uma lista fixa).
     */
    static async deliveryOptions(listId: string | null): Promise<DeliveryOption[]> {
        const cached = await redis.get(OPTIONS_CACHE_KEY).catch(() => null);
        if (cached) return JSON.parse(cached);
        try {
            if (!listId) throw new Error("sem lista");
            const key = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim() || "";
            const response = await axios.get(`https://api.clickup.com/api/v2/list/${encodeURIComponent(listId)}/field`, { headers: { Authorization: key }, timeout: 10_000 });
            const field = (response.data?.fields || []).find((item: any) => String(item?.id) === deliveryTypeFieldId());
            const options: DeliveryOption[] = (field?.type_config?.options || [])
                .sort((a: any, b: any) => Number(a.orderindex) - Number(b.orderindex))
                .map((option: any) => ({
                    id: String(option.id), name: String(option.name || option.label || ""), color: option.color || null,
                    orderindex: Number.isFinite(Number(option.orderindex)) ? Number(option.orderindex) : null,
                }));
            if (!options.length) throw new Error("campo sem opções");
            await redis.set(OPTIONS_CACHE_KEY, JSON.stringify(options), "EX", OPTIONS_CACHE_TTL).catch(() => undefined);
            await redis.set(OPTIONS_LAST_KNOWN_KEY, JSON.stringify(options), "EX", OPTIONS_LAST_KNOWN_TTL).catch(() => undefined);
            return options;
        } catch (error: any) {
            const lastKnown = await redis.get(OPTIONS_LAST_KNOWN_KEY).catch(() => null);
            console.warn(`[OperationalCapacity] Opções do "Tipo de entrega" indisponíveis no ClickUp (${error?.response?.status ? `HTTP ${error.response.status}` : error?.message}); ${lastKnown ? "usando a última lista lida" : "sem lista de opções"}.`);
            return lastKnown ? JSON.parse(lastKnown) : [];
        }
    }

    /**
     * Itens do mês com peso (ocorrências nos últimos 30 dias): tarefas criadas
     * na janela + tarefas recorrentes (rajadas de status no webhook), com a
     * mesma regra sem dobra pai/subtarefa.
     */
    static async monthItems(scope: CapacityScope, options: LiveDeliveryOption[], now: number): Promise<CountableItem[]> {
        const listIds = scopeListIds(scope);
        if (!listIds.length) return [];
        const windowStart = now - 30 * 86_400_000;
        const createdParents = await OperationalControlService.readTasksInLists(listIds, DETAIL_COLUMNS, (query) => query.gte("date_created", windowStart));
        // Histórico de status (60 dias) para reconhecer recorrentes e contar ocorrências.
        const statusEvents = await this.readStatusEvents(now - 60 * 86_400_000);
        // Candidatas a recorrente: rajadas em 3+ dias (a regra completa, com "aberta", vem depois).
        const recurringIds = [...statusEvents.entries()].filter(([, times]) => burstDays(times).length >= 3).map(([taskId]) => taskId);
        const knownIds = new Set(createdParents.map((row) => String(row.task_id)));
        const recurringRows = (await this.readTasksByIds(recurringIds.filter((id) => !knownIds.has(id))))
            .filter((row) => !row.parent_id && scope.listMap.has(String(row.list_id)));
        const parents = [...createdParents, ...recurringRows];
        const children = await this.readChildren(parents.filter((task) => !isRobotParent(task)).map((task) => String(task.task_id)), false);
        const byParent = new Map<string, CapacityTask[]>();
        for (const child of children) byParent.set(String(child.parent_id), [...(byParent.get(String(child.parent_id)) || []), toCapacityTask(child, scope, options)]);
        const weightByRoot = new Map(parents.map((row) => [String(row.task_id), occurrencesInWindow({
            dateCreated: row.date_created || null,
            dueDate: row.due_date || null,
            open: isOpenTask(row),
            statusEventTimes: statusEvents.get(String(row.task_id)) || [],
            windowStart,
            windowEnd: now,
        }).weight]));
        return countableItems(parents.map((row) => toCapacityTask(row, scope, options)), byParent)
            .map((item) => ({ ...item, weight: weightByRoot.get(item.task.parentId || item.task.taskId) ?? 0 }))
            .filter((item) => (item.weight || 0) > 0);
    }

    private static async readStatusEvents(since: number): Promise<Map<string, number[]>> {
        const events = new Map<string, number[]>();
        for (let from = 0; ; from += 1000) {
            const { data, error } = await supabase.from("clickup_webhook_events").select("id, task_id, received_at")
                .eq("event_type", "taskStatusUpdated").gte("received_at", new Date(since).toISOString())
                .order("id").range(from, from + 999);
            if (error) throw error;
            for (const row of (data || []) as any[]) {
                if (!row.task_id) continue;
                const taskId = String(row.task_id);
                events.set(taskId, [...(events.get(taskId) || []), Date.parse(String(row.received_at))]);
            }
            if ((data || []).length < 1000) break;
        }
        return events;
    }

    private static async readTasksByIds(taskIds: string[]): Promise<TaskRow[]> {
        const rows: TaskRow[] = [];
        for (let index = 0; index < taskIds.length; index += 150) {
            const { data, error } = await supabase.from("clickup_tasks").select(`${DETAIL_COLUMNS}, parent_id`)
                .in("task_id", taskIds.slice(index, index + 150)).is("deleted_at", null);
            if (error) throw error;
            rows.push(...((data || []) as unknown as TaskRow[]));
        }
        return rows;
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
                members: [], fixed: [], roles: DEFAULT_ROLES, extraLists: parseExtraLists(undefined), history: [],
            };
        }
        const failed = results.find((result) => result.error);
        if (failed?.error) throw failed.error;
        const timeById = new Map((types.data || []).map((row: any) => [String(row.option_id), row]));
        // Sem a lista viva do ClickUp (falha e sem cache), mostra os tipos já cadastrados.
        if (!options.length) options = (types.data || []).map((row: any) => ({ id: String(row.option_id), name: String(row.option_name), color: null, orderindex: null }));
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
            extraLists: parseExtraLists((settings.data || []).find((row: any) => row.key === EXTRA_LISTS_SETTING_KEY)?.value),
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
        const scope = `capacity:v5:${new Date(now).toISOString().slice(0, 13)}:${period.kind}:${period.fromKey}:${period.toKey}`;
        return OperationalControlService.cached(scope, () => this.buildDashboard(now, period));
    }

    static async buildDashboard(now: number, period: LoadPeriod = resolvePeriod("this_week", now)) {
        const directory = await OperationalControlService.activeClientDirectory();
        const clientListIds = [...directory.clientByList.keys()];
        const firstAdList = [...directory.clientByList.entries()].find(([, client]) => /anuncio/i.test(String(client.listName || "").normalize("NFD").replace(/[̀-ͯ]/g, "")))?.[0] || clientListIds[0] || null;
        const options = await this.deliveryOptions(firstAdList);
        const config = await this.loadConfig(options);
        const scope: CapacityScope = { listMap: capacityListMap(directory.clientByList, config.extraLists), clients: directory.clients };
        const listIds = scopeListIds(scope);
        // Trabalho fixo vale para todos os clientes ativos (Gestão ou Publicidade).
        const clients = { active: directory.clients.length };
        const base = { generatedAt: now, configured: config.configured, clients };
        if (!config.configured || !config.members.some((member) => member.active)) {
            return { ...base, needsSetup: true, people: [], roles: [], summary: null, week: null };
        }

        const [openParentsRaw, createdItems] = listIds.length ? await Promise.all([
            OperationalControlService.readTasksInLists(listIds, DETAIL_COLUMNS, (query) => query.not("status", "ilike", "conclu_do")),
            this.monthItems(scope, options, now),
        ]) : [[], [] as CountableItem[]];
        const openParents = openParentsRaw.filter((task) => isOpenTask(task));
        const openChildren = await this.readChildren(openParents.filter((task) => !isRobotParent(task)).map((task) => String(task.task_id)), true);
        const toTask = (row: TaskRow) => toCapacityTask(row, scope, options);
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
                const client = row ? capacityClientFor(scope.listMap.get(String(row.list_id)), String(row.name || row.task_data?.name || ""), scope.clients) : undefined;
                return {
                    taskId: item.taskId,
                    reason: item.reason,
                    name: String(row?.name || row?.task_data?.name || item.taskId),
                    parentName: parent ? String(parent.name || parent.task_data?.name || "") : null,
                    clientName: client?.clientName || "Cliente não identificado",
                    listName: String(scope.listMap.get(String(row?.list_id))?.listName || row?.list_name || ""),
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

    /**
     * Volume no mês (ocorrências nos últimos 30 dias) e itens em aberto por tipo,
     * no total e por lista interna ligada (para conferência na tela).
     */
    static async typeCounts(scope: CapacityScope, options: LiveDeliveryOption[], now = Date.now()) {
        const volume: Record<string, number> = {};
        const open: Record<string, number> = {};
        const byList: Record<string, { volume: number; open: number }> = {};
        const listIds = scopeListIds(scope);
        if (!listIds.length) return { volume, open, byList };
        const internal = (listId: unknown) => scope.listMap.get(String(listId))?.internal === true;
        const bump = (listId: unknown, key: "volume" | "open", amount: number) => {
            if (!internal(listId)) return;
            const id = String(listId);
            byList[id] = byList[id] || { volume: 0, open: 0 };
            byList[id][key] += amount;
        };
        for (const item of await this.monthItems(scope, options, now)) {
            volume[item.type.typeId] = (volume[item.type.typeId] || 0) + (item.weight || 0);
            bump(item.task.listId, "volume", item.weight || 0);
        }
        const openParents = (await OperationalControlService.readTasksInLists(listIds, DETAIL_COLUMNS, (query) => query.not("status", "ilike", "conclu_do"))).filter((task) => isOpenTask(task));
        const openChildren = await this.readChildren(openParents.filter((task) => !isRobotParent(task)).map((task) => String(task.task_id)), true);
        const byParent = new Map<string, TaskRow[]>();
        for (const child of openChildren) byParent.set(String(child.parent_id), [...(byParent.get(String(child.parent_id)) || []), child]);
        const items = countableItems(
            openParents.map((row) => toCapacityTask(row, scope, options)),
            new Map(openParents.map((parent) => [String(parent.task_id), visibleChildren(parent, byParent.get(String(parent.task_id)) || []).map((row) => toCapacityTask(row, scope, options))])),
        );
        for (const item of items) {
            open[item.type.typeId] = (open[item.type.typeId] || 0) + 1;
            bump(item.task.listId, "open", 1);
        }
        return { volume, open, byList };
    }

    /**
     * Listas do ClickUp fora das pastas de clientes ativos, com movimento
     * (tarefa criada nos últimos 30 dias ou aberta hoje) ou já ligadas.
     */
    static async availableExtraLists(clientByList: Map<string, any>, enabled: ExtraList[], now = Date.now()) {
        const [{ data: folders, error: foldersError }, { data: clientFolders, error: clientFoldersError }] = await Promise.all([
            supabase.from("clickup_folders").select("folder_id, folder_data"),
            supabase.from("ml_tokens").select("list_id").not("list_id", "is", null),
        ]);
        if (foldersError) throw foldersError;
        if (clientFoldersError) throw clientFoldersError;
        const clientFolderIds = new Set((clientFolders || []).map((row: any) => String(row.list_id)));
        const info = new Map<string, { id: string; name: string; folderName: string | null; clientFolder: boolean; created30: number; openNow: number }>();
        const touch = (id: string, name?: string | null) => {
            if (!info.has(id)) info.set(id, { id, name: String(name || id), folderName: null, clientFolder: false, created30: 0, openNow: 0 });
            const entry = info.get(id)!;
            if (name && entry.name === id) entry.name = String(name);
            return entry;
        };
        for (const folder of (folders || []) as any[]) {
            for (const list of folder.folder_data?.lists || []) {
                if (!list?.id || clientByList.has(String(list.id))) continue;
                const entry = touch(String(list.id), list.name);
                entry.folderName = String(folder.folder_data?.name || "") || null;
                entry.clientFolder = clientFolderIds.has(String(folder.folder_id));
            }
        }
        const scan = async (configure: (query: any) => any, apply: (row: any) => void) => {
            for (let from = 0; ; from += 1000) {
                const { data, error } = await configure(supabase.from("clickup_tasks").select("task_id, list_id, list_name, status, status_type")
                    .is("parent_id", null).is("deleted_at", null)).order("task_id").range(from, from + 999);
                if (error) throw error;
                for (const row of (data || []) as any[]) if (row.list_id && !clientByList.has(String(row.list_id))) apply(row);
                if ((data || []).length < 1000) break;
            }
        };
        await scan((query) => query.gte("date_created", now - 30 * 86_400_000), (row) => { touch(String(row.list_id), row.list_name).created30 += 1; });
        await scan((query) => query.not("status", "ilike", "conclu_do"), (row) => { if (isOpenTask(row)) touch(String(row.list_id), row.list_name).openNow += 1; });
        const enabledIds = new Set(enabled.map((list) => list.id));
        for (const list of enabled) if (!clientByList.has(list.id)) touch(list.id, list.name);
        return [...info.values()]
            .filter((list) => enabledIds.has(list.id) || list.created30 > 0 || list.openNow > 0)
            .map((list) => ({ ...list, enabled: enabledIds.has(list.id) }))
            .sort((a, b) => Number(b.enabled) - Number(a.enabled) || Number(a.clientFolder) - Number(b.clientFolder) || b.created30 - a.created30 || a.name.localeCompare(b.name, "pt-BR"));
    }

    static async settings() {
        const directory = await OperationalControlService.activeClientDirectory();
        const listIds = [...directory.clientByList.keys()];
        const options = await this.deliveryOptions(listIds[0] || null);
        const config = await this.loadConfig(options);
        const scope: CapacityScope = { listMap: capacityListMap(directory.clientByList, config.extraLists), clients: directory.clients };
        const [counts, clickupMembers, available] = await Promise.all([
            this.typeCounts(scope, options).catch((error) => {
                console.warn("[OperationalCapacity] Falha ao contar volume por tipo:", error?.message);
                return { volume: {} as Record<string, number>, open: {} as Record<string, number>, byList: {} as Record<string, { volume: number; open: number }> };
            }),
            ClickUpService.getWorkspaceMembers().catch(() => []),
            this.availableExtraLists(directory.clientByList, config.extraLists).catch((error) => {
                console.warn("[OperationalCapacity] Falha ao listar listas internas:", error?.message);
                return config.extraLists.map((list) => ({ id: list.id, name: list.name, folderName: null, clientFolder: false, created30: 0, openNow: 0, enabled: true }));
            }),
        ]);
        return {
            ...config,
            types: config.types.map((type) => ({ ...type, volumeMonth: counts.volume[type.optionId] || 0, openNow: counts.open[type.optionId] || 0 })),
            extraListsAvailable: available.map((list) => ({ ...list, countedMonth: counts.byList[list.id]?.volume || 0, countedOpen: counts.byList[list.id]?.open || 0 })),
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
        const extraLists = Array.isArray(body?.extraLists) ? parseExtraLists(body.extraLists) : current.extraLists;
        const sortedIds = (lists: ExtraList[]) => lists.map((list) => list.id).sort();
        const extraListsChanged = changed(sortedIds(current.extraLists), sortedIds(extraLists));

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
        if (extraListsChanged) {
            await run(supabase.from("ops_capacity_settings").upsert({ key: EXTRA_LISTS_SETTING_KEY, value: { lists: extraLists }, ...stamp }, { onConflict: "key" }));
            history.push({ entity: "setting", entity_id: EXTRA_LISTS_SETTING_KEY, entity_label: "Listas internas que entram na conta", before_value: current.extraLists.map((list) => list.name), after_value: extraLists.map((list) => list.name) });
        }
        if (history.length) {
            await run(supabase.from("ops_capacity_history").insert(history.map((entry) => ({ ...entry, changed_by: user.id, changed_by_name: user.name }))));
            await OperationalControlService.invalidateCache();
        }
        return { saved: history.length };
    }
}
