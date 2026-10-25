/**
 * Regras puras da Capacidade da operação (Gestão operacional, só admin).
 *
 * Tipo da tarefa (resolveDeliveryType):
 *   1º campo "Tipo de entrega" do ClickUp; senão convenções do time:
 *   lista Demanda Anúncio → Criação de anúncio (subtarefa "Criação de imagem"
 *   → Gerar imagem); tag "pesquisa de mercado" → Pesquisa de mercado;
 *   nome "[Conversão]" → Conversão; "[ROBÔ]" → Correção do robô;
 *   "[PUBLICIDADE]" → Publicidade; senão Outro.
 * Tempo (minutesForType): o cadastrado no tipo. Tipo SEM tempo fica FORA da
 *   conta (decisão do Pedro, 25/10), com o motivo "tipo sem tempo".
 * Itens (countableItems): tarefas-pai abertas + subtarefas visíveis da fila
 *   (sem subtarefas do robô). Sem dobra: se o pai tem subtarefa com tipo
 *   (campo ou convenção), contam só as subtarefas; senão conta o pai.
 * Vários responsáveis (splitAmongAssignees): tempo dividido igualmente.
 * Carga da semana: itens com vencimento até o fim da semana (domingo, fuso de
 *   São Paulo; atrasados entram) + trabalho fixo da função rateado entre as
 *   pessoas da função. Sem vencimento → "Fora da conta".
 * Trabalho fixo: minutos por cliente por semana × TODOS os clientes ativos.
 * Mês (por função): disponível = Σ horas de entrega/semana × semanas do mês
 *   (dias úteis do mês ÷ 5); comprometido = itens criados nos últimos 30 dias ×
 *   tempo do tipo (pela função do tipo) + fixo × semanas do mês;
 *   por cliente novo = comprometido ÷ clientes ativos; cabem = piso(folga ÷
 *   por cliente novo). "Cabem mais N" = menor valor; gargalo = essa função.
 */
import { DELIVERY_OPTION_IDS, deliveryTypeFieldId } from "../config/clickupDeliveryType";
import { addDays, businessDaysInRange, normalizeText, saoPauloDateKey } from "./operationalRoutineRules";

export interface CapacityTask {
    taskId: string;
    parentId: string | null;
    name: string;
    listName: string;
    tags: string[];
    isMarketResearch: boolean;
    /** option_id do "Tipo de entrega", já resolvido do task_data (ou null). */
    deliveryOptionId: string | null;
    assigneeIds: string[];
    dueDate: number | null;
    dateCreated: number | null;
    ownerId: string | null;
}

export type TypeSource = "campo" | "convencao" | "outro";

export interface ResolvedType { typeId: string; source: TypeSource }

export function resolveDeliveryType(task: CapacityTask): ResolvedType {
    if (task.deliveryOptionId) return { typeId: task.deliveryOptionId, source: "campo" };
    const name = normalizeText(task.name);
    const list = normalizeText(task.listName);
    const tags = task.tags.map(normalizeText);
    if (name.startsWith("[robo]")) return { typeId: DELIVERY_OPTION_IDS.robotFix, source: "convencao" };
    if (name.startsWith("[conversao]")) return { typeId: DELIVERY_OPTION_IDS.conversion, source: "convencao" };
    if (name.startsWith("[publicidade]")) return { typeId: DELIVERY_OPTION_IDS.advertising, source: "convencao" };
    if (task.isMarketResearch || tags.includes("pesquisa de mercado")) return { typeId: DELIVERY_OPTION_IDS.marketResearch, source: "convencao" };
    if (list.includes("anuncio")) {
        if (!task.parentId) return { typeId: DELIVERY_OPTION_IDS.adCreation, source: "convencao" };
        if (name.includes("imagem")) return { typeId: DELIVERY_OPTION_IDS.imageGeneration, source: "convencao" };
        if (name.includes("anuncio")) return { typeId: DELIVERY_OPTION_IDS.adCreation, source: "convencao" };
    }
    return { typeId: DELIVERY_OPTION_IDS.other, source: "outro" };
}

/** Regra única do tempo por tipo: sem tempo cadastrado → null (fora da conta). */
export function minutesForType(typeId: string, times: Record<string, number | null | undefined>): number | null {
    const value = times[typeId];
    return value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
}

/** Regra única de divisão entre responsáveis: partes iguais. */
export function splitAmongAssignees(minutes: number, assigneeIds: string[]): Record<string, number> {
    if (!assigneeIds.length) return {};
    const share = minutes / assigneeIds.length;
    return Object.fromEntries(assigneeIds.map((id) => [id, share]));
}

export interface CountableItem { task: CapacityTask; type: ResolvedType }

/**
 * Evita contar em dobro: se o pai tem subtarefa com tipo (campo ou convenção),
 * contam só as subtarefas (todas as dadas); senão conta só o pai.
 */
export function countableItems(parents: CapacityTask[], childrenByParent: Map<string, CapacityTask[]>): CountableItem[] {
    const items: CountableItem[] = [];
    for (const parent of parents) {
        const children = childrenByParent.get(parent.taskId) || [];
        const typedChildren = children.map((child) => ({ task: child, type: resolveDeliveryType(child) }));
        if (typedChildren.some((child) => child.type.source !== "outro")) items.push(...typedChildren);
        else items.push({ task: parent, type: resolveDeliveryType(parent) });
    }
    return items;
}

/** Fim da semana corrente (domingo 23:59:59.999, São Paulo, UTC-3). */
export function endOfWeekSaoPaulo(now: number): { fromKey: string; toKey: string; endTimestamp: number } {
    const today = saoPauloDateKey(now);
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = domingo
    const monday = addDays(today, weekday === 0 ? -6 : 1 - weekday);
    const sunday = addDays(monday, 6);
    return { fromKey: monday, toKey: sunday, endTimestamp: Date.parse(`${sunday}T23:59:59.999-03:00`) };
}

/** Semanas do mês = dias úteis do mês (seg–sex, sem feriados) ÷ 5. Ex.: nov/2026 = 21 ÷ 5 = 4,2. */
export function weeksInMonth(now: number): number {
    const key = saoPauloDateKey(now);
    const [year, month] = key.split("-").map(Number);
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const first = `${key.slice(0, 7)}-01`;
    const last = `${key.slice(0, 7)}-${String(days).padStart(2, "0")}`;
    return businessDaysInRange(first, last) / 5;
}

export interface CapacityMember { memberId: string; name: string; active: boolean; role: string | null; weeklyHours: number; deliveryPct: number }
export interface FixedActivity { id: string; name: string; role: string; minutesPerClientWeek: number }
export interface TypeConfig { optionId: string; name: string; minutes: number | null; role: string | null }

export function deliveryHoursPerWeek(member: CapacityMember): number {
    return member.active ? (Number(member.weeklyHours) || 0) * (Number(member.deliveryPct) || 0) / 100 : 0;
}

/** Minutos semanais de trabalho fixo de uma função: vale para TODOS os clientes ativos. */
export function fixedMinutesForRole(role: string, fixed: FixedActivity[], clients: { active: number }): number {
    return fixed
        .filter((activity) => activity.role === role)
        .reduce((total, activity) => total + activity.minutesPerClientWeek * clients.active, 0);
}

export interface WeeklyLoadInput {
    items: CountableItem[];
    types: TypeConfig[];
    members: CapacityMember[];
    fixed: FixedActivity[];
    clients: { active: number };
    now: number;
}

export interface PersonLoad {
    memberId: string;
    name: string;
    role: string | null;
    committedHours: number;
    availableHours: number;
    pct: number | null;
    lines: Array<{ typeId: string; typeName: string; tasks: number; minutesEach: number; hours: number }>;
    fixedHours: number;
}

export type OutOfScopeReason = "unassigned" | "noDueDate" | "typeWithoutTime";
export interface OutOfScope { total: number; noDueDate: number; typeWithoutTime: number; unassigned: number; items: Array<{ taskId: string; typeId: string; reason: OutOfScopeReason }> }

export function weeklyLoad(input: WeeklyLoadInput): { people: PersonLoad[]; outOfScope: OutOfScope; week: { fromKey: string; toKey: string } } {
    const week = endOfWeekSaoPaulo(input.now);
    const times = Object.fromEntries(input.types.map((type) => [type.optionId, type.minutes]));
    const typeName = new Map(input.types.map((type) => [type.optionId, type.name]));
    const activeMembers = input.members.filter((member) => member.active);
    const memberIds = new Set(activeMembers.map((member) => member.memberId));
    const lines = new Map<string, Map<string, { tasks: number; minutesEach: number; minutes: number }>>();
    const outOfScope: OutOfScope = { total: 0, noDueDate: 0, typeWithoutTime: 0, unassigned: 0, items: [] };
    const out = (taskId: string, typeId: string, reason: OutOfScopeReason) => {
        outOfScope[reason] += 1;
        outOfScope.total += 1;
        outOfScope.items.push({ taskId, typeId, reason });
    };
    for (const { task, type } of input.items) {
        if (!task.dueDate) { out(task.taskId, type.typeId, "noDueDate"); continue; }
        const minutes = minutesForType(type.typeId, times);
        if (minutes === null) { out(task.taskId, type.typeId, "typeWithoutTime"); continue; }
        if (task.dueDate > week.endTimestamp) continue; // vence depois desta semana
        if (!task.assigneeIds.length) { out(task.taskId, type.typeId, "unassigned"); continue; }
        for (const [memberId, share] of Object.entries(splitAmongAssignees(minutes, task.assigneeIds))) {
            if (!memberIds.has(memberId)) continue;
            const byType = lines.get(memberId) || new Map();
            const line = byType.get(type.typeId) || { tasks: 0, minutesEach: minutes, minutes: 0 };
            line.tasks += 1;
            line.minutes += share;
            byType.set(type.typeId, line);
            lines.set(memberId, byType);
        }
    }
    const people = activeMembers.map((member) => {
        const peersInRole = member.role ? activeMembers.filter((other) => other.role === member.role).length : 0;
        const fixedHours = member.role && peersInRole ? fixedMinutesForRole(member.role, input.fixed, input.clients) / peersInRole / 60 : 0;
        const memberLines = [...(lines.get(member.memberId) || new Map()).entries()].map(([typeId, line]) => ({
            typeId,
            typeName: typeName.get(typeId) || "Outro",
            tasks: line.tasks,
            minutesEach: line.minutesEach,
            hours: line.minutes / 60,
        })).sort((a, b) => b.hours - a.hours);
        const committedHours = memberLines.reduce((total, line) => total + line.hours, 0) + fixedHours;
        const availableHours = deliveryHoursPerWeek(member);
        return {
            memberId: member.memberId,
            name: member.name,
            role: member.role,
            committedHours,
            availableHours,
            pct: availableHours > 0 ? Math.round((committedHours / availableHours) * 100) : null,
            lines: memberLines,
            fixedHours,
        };
    });
    return { people, outOfScope, week: { fromKey: week.fromKey, toKey: week.toKey } };
}

export interface RoleCapacity {
    role: string;
    people: string[];
    availableHours: number;
    committedHours: number;
    freeHours: number;
    perClientHours: number;
    fits: number | null;
}

export function monthlyCapacity(input: {
    roles: string[];
    members: CapacityMember[];
    createdItems: CountableItem[];
    types: TypeConfig[];
    fixed: FixedActivity[];
    clients: { active: number };
    now: number;
}): { roles: RoleCapacity[]; fitsMore: number | null; bottleneck: string | null; weeks: number } {
    const weeks = weeksInMonth(input.now);
    const typeById = new Map(input.types.map((type) => [type.optionId, type]));
    const committedByRole = new Map<string, number>();
    for (const { type } of input.createdItems) {
        const config = typeById.get(type.typeId);
        const minutes = config ? minutesForType(type.typeId, { [type.typeId]: config.minutes }) : null;
        if (!config?.role || minutes === null) continue;
        committedByRole.set(config.role, (committedByRole.get(config.role) || 0) + minutes);
    }
    const roles = input.roles.map((role) => {
        const people = input.members.filter((member) => member.active && member.role === role);
        const availableHours = people.reduce((total, member) => total + deliveryHoursPerWeek(member), 0) * weeks;
        const committedHours = (committedByRole.get(role) || 0) / 60 + fixedMinutesForRole(role, input.fixed, input.clients) * weeks / 60;
        const freeHours = availableHours - committedHours;
        const perClientHours = input.clients.active > 0 ? committedHours / input.clients.active : 0;
        const fits = people.length && perClientHours > 0 ? Math.max(0, Math.floor(freeHours / perClientHours)) : null;
        return { role, people: people.map((member) => member.name), availableHours, committedHours, freeHours, perClientHours, fits };
    });
    const ranked = roles.filter((role) => role.fits !== null).sort((a, b) => (a.fits as number) - (b.fits as number));
    return { roles, fitsMore: ranked[0]?.fits ?? null, bottleneck: ranked[0]?.role ?? null, weeks };
}

export function isMissingTableError(error: any): boolean {
    const code = String(error?.code || "");
    const message = String(error?.message || "");
    return code === "42P01" || code === "PGRST205" || /does not exist|could not find the table/i.test(message);
}

/** option_id do "Tipo de entrega" de uma tarefa (o read model guarda o orderindex). */
export function deliveryOptionFromTaskData(taskData: any, fieldId = deliveryTypeFieldId()): string | null {
    const field = (taskData?.custom_fields || []).find((item: any) => String(item?.id) === fieldId);
    if (!field || field.value === undefined || field.value === null || field.value === "") return null;
    const options: any[] = field.type_config?.options || [];
    const value = field.value;
    const match = options.find((option) => String(option?.id) === String(value))
        || options.find((option) => Number(option?.orderindex) === Number(value));
    return match?.id ? String(match.id) : (typeof value === "string" && value.length > 8 ? value : null);
}

