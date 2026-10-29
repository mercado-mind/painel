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
 * Carga no período (resolvePeriod): itens com vencimento dentro do período
 *   (atrasados só em "Esta semana") + trabalho fixo da função rateado entre as
 *   pessoas da função. Horas disponíveis e fixo proporcionais aos dias úteis
 *   do período (horas na semana ÷ 5 por dia útil). Sem vencimento → "Fora da conta".
 * Trabalho fixo: minutos por cliente por semana × TODOS os clientes ativos.
 * Mês (por função): disponível = Σ horas de entrega/semana × semanas do mês
 *   (dias úteis do mês ÷ 5); comprometido = itens criados nos últimos 30 dias ×
 *   tempo do tipo (pela função do tipo) + fixo × semanas do mês;
 *   por cliente novo = comprometido ÷ clientes ativos; cabem = piso(folga ÷
 *   por cliente novo). "Cabem mais N" = menor valor; gargalo = essa função.
 */
import { DELIVERY_OPTION_IDS, deliveryTypeFieldId } from "../config/clickupDeliveryType";
import { addDays, businessDaysInRange, calendarDaysBetween, normalizeText, saoPauloDateKey } from "./operationalRoutineRules";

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
    /** Lista do ClickUp (para separar as listas internas na conferência). */
    listId?: string;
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

export interface CountableItem { task: CapacityTask; type: ResolvedType; weight?: number }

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
/** Semana do ClickUp: domingo a sábado (fuso de São Paulo). */
export function endOfWeekSaoPaulo(now: number): { fromKey: string; toKey: string; endTimestamp: number } {
    const today = saoPauloDateKey(now);
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = domingo
    const sunday = addDays(today, -weekday);
    const saturday = addDays(sunday, 6);
    return { fromKey: sunday, toKey: saturday, endTimestamp: Date.parse(`${saturday}T23:59:59.999-03:00`) };
}

/** Semanas do mês = dias úteis do mês (seg–sex, sem feriados) ÷ 5. Ex.: nov/2026 = 21 ÷ 5 = 4,2. */
export type PeriodKind = "this_week" | "next_week" | "last_7_days" | "custom";
export interface LoadPeriod { kind: PeriodKind; fromKey: string; toKey: string; includeOverdue: boolean; businessDays: number }

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Janela do período (fuso de São Paulo):
 * - this_week (padrão): domingo a sábado da semana atual (igual ao ClickUp) + atrasados;
 * - next_week: domingo a sábado da semana seguinte;
 * - last_7_days: hoje e os 6 dias anteriores;
 * - custom: datas escolhidas (até 366 dias).
 * Só "Esta semana" soma os atrasados.
 */
export function resolvePeriod(kind: string | undefined, now: number, custom: { from?: string; to?: string } = {}): LoadPeriod {
    const week = endOfWeekSaoPaulo(now);
    const today = saoPauloDateKey(now);
    let fromKey = week.fromKey;
    let toKey = week.toKey;
    let resolved: PeriodKind = "this_week";
    if (kind === "next_week") {
        resolved = "next_week";
        fromKey = addDays(week.fromKey, 7);
        toKey = addDays(week.toKey, 7);
    } else if (kind === "last_7_days") {
        resolved = "last_7_days";
        fromKey = addDays(today, -6);
        toKey = today;
    } else if (kind === "custom") {
        const from = String(custom.from || "");
        const to = String(custom.to || "");
        if (!DATE_KEY.test(from) || !DATE_KEY.test(to) || from > to) throw new Error("Período personalizado inválido.");
        if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 > 366) throw new Error("Período personalizado de no máximo 366 dias.");
        resolved = "custom";
        fromKey = from;
        toKey = to;
    }
    return { kind: resolved, fromKey, toKey, includeOverdue: resolved === "this_week", businessDays: businessDaysInRange(fromKey, toKey) };
}

/** Horas de entrega no período = horas na semana × % ÷ 5 × dias úteis do período. */
export function deliveryHoursInPeriod(member: CapacityMember, businessDays: number): number {
    return deliveryHoursPerWeek(member) / 5 * businessDays;
}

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
    /** Período da carga; padrão = "Esta semana". */
    period?: LoadPeriod;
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

export function weeklyLoad(input: WeeklyLoadInput): { people: PersonLoad[]; outOfScope: OutOfScope; week: { fromKey: string; toKey: string }; period: LoadPeriod } {
    const period = input.period || resolvePeriod("this_week", input.now);
    const inPeriod = (dueDate: number) => {
        const key = saoPauloDateKey(dueDate);
        return (key >= period.fromKey && key <= period.toKey) || (period.includeOverdue && key < period.fromKey);
    };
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
        if (!inPeriod(task.dueDate)) continue; // vence fora do período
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
        // Fixo: minutos por cliente por semana ÷ 5 × dias úteis do período, rateado na função.
        const fixedHours = member.role && peersInRole ? fixedMinutesForRole(member.role, input.fixed, input.clients) / 5 * period.businessDays / peersInRole / 60 : 0;
        const memberLines = [...(lines.get(member.memberId) || new Map()).entries()].map(([typeId, line]) => ({
            typeId,
            typeName: typeName.get(typeId) || "Outro",
            tasks: line.tasks,
            minutesEach: line.minutesEach,
            hours: line.minutes / 60,
        })).sort((a, b) => b.hours - a.hours);
        const committedHours = memberLines.reduce((total, line) => total + line.hours, 0) + fixedHours;
        const availableHours = deliveryHoursInPeriod(member, period.businessDays);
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
    return { people, outOfScope, week: { fromKey: period.fromKey, toKey: period.toKey }, period };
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
    for (const item of input.createdItems) {
        const config = typeById.get(item.type.typeId);
        const minutes = config ? minutesForType(item.type.typeId, { [item.type.typeId]: config.minutes }) : null;
        if (!config?.role || minutes === null) continue;
        const weight = item.weight ?? 1; // ocorrências no mês (recorrentes podem valer mais de 1)
        committedByRole.set(config.role, (committedByRole.get(config.role) || 0) + minutes * weight);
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
export interface LiveDeliveryOption { id: string; name: string; orderindex: number | null }

/**
 * option_id do "Tipo de entrega" de uma tarefa. O read model antigo guarda o
 * campo compactado ({ name, value }), sem id nem type_config, com o valor como
 * orderindex. Ordem: option_id já persistido → valor que já é option_id →
 * orderindex mapeado pela lista VIVA de opções do campo (nunca lista fixa).
 */
export function deliveryOptionFromTaskData(taskData: any, options: LiveDeliveryOption[] = [], fieldId = deliveryTypeFieldId()): string | null {
    const fields: any[] = taskData?.custom_fields || [];
    const field = fields.find((item) => String(item?.id || "") === fieldId)
        || fields.find((item) => !item?.id && normalizeText(item?.name) === "tipo de entrega");
    if (!field) return null;
    if (field.option_id) return String(field.option_id);
    const value = field.value;
    if (value === undefined || value === null || value === "") return null;
    const embedded: any[] = field.type_config?.options || [];
    const byId = [...options, ...embedded].find((option) => String(option?.id) === String(value));
    if (byId) return String(byId.id);
    if (Number.isFinite(Number(value))) {
        const index = Number(value);
        const match = embedded.find((option) => Number(option?.orderindex) === index)
            || options.find((option) => option.orderindex !== null && Number(option.orderindex) === index);
        if (match?.id) return String(match.id);
    }
    return typeof value === "string" && value.length > 8 ? value : null;
}


/**
 * Tarefas recorrentes (ClickUp "reabrir a mesma tarefa"): a cada ciclo o
 * ClickUp conclui e reabre a tarefa em seguida, o que chega pelo webhook como
 * 2+ taskStatusUpdated em poucos segundos ("rajada"; eventos a até 60 s).
 * Para não confundir com automações de status (ex.: anúncio que muda de etapa
 * quando a subtarefa fecha), só é recorrente a tarefa ABERTA com rajadas em 3
 * ou mais dias diferentes, espaçados de pelo menos 5 dias, no histórico de 60
 * dias. Cada dia com rajada dentro da janela = 1 ocorrência.
 * Limitação: depende do webhook (histórico desde 09/09/2026); recorrência
 * mensal (menos de 3 ciclos em 60 dias) não é reconhecida; recorrência que
 * cria uma tarefa NOVA a cada ciclo já conta pela data de criação.
 */
export const RECURRENCE_BURST_GAP_MS = 60_000;
export const RECURRENCE_MIN_CYCLES = 3;
export const RECURRENCE_MIN_SPACING_DAYS = 5;

export function recurrenceBursts(statusEventTimes: number[]): number[] {
    const times = [...statusEventTimes].filter(Number.isFinite).sort((a, b) => a - b);
    const bursts: number[] = [];
    let start = 0;
    for (let index = 1; index <= times.length; index += 1) {
        if (index === times.length || times[index] - times[index - 1] > RECURRENCE_BURST_GAP_MS) {
            if (index - start >= 2) bursts.push(times[start]);
            start = index;
        }
    }
    return bursts;
}

/** Dias (SP) com rajada de status. */
export function burstDays(statusEventTimes: number[]): string[] {
    return [...new Set(recurrenceBursts(statusEventTimes).map((time) => saoPauloDateKey(time)))].sort();
}

export function isRecurringPattern(statusEventTimes: number[], open: boolean): boolean {
    if (!open) return false;
    const spaced: string[] = [];
    for (const day of burstDays(statusEventTimes)) {
        if (!spaced.length || calendarDaysBetween(spaced[spaced.length - 1], day) >= RECURRENCE_MIN_SPACING_DAYS) spaced.push(day);
    }
    return spaced.length >= RECURRENCE_MIN_CYCLES;
}

/**
 * Peso de uma tarefa (raiz) no mês: recorrente = dias com rajada dentro da
 * janela + 1 se o ciclo atual aberto venceu dentro da janela; não recorrente =
 * 1 se foi criada na janela.
 */
export function occurrencesInWindow(input: { dateCreated: number | null; dueDate: number | null; open: boolean; statusEventTimes: number[]; windowStart: number; windowEnd: number }): { weight: number; recurring: boolean } {
    if (isRecurringPattern(input.statusEventTimes, input.open)) {
        const fromKey = saoPauloDateKey(input.windowStart);
        const toKey = saoPauloDateKey(input.windowEnd);
        const inWindow = burstDays(input.statusEventTimes).filter((day) => day >= fromKey && day <= toKey).length;
        const currentDue = input.dueDate && input.dueDate >= input.windowStart && input.dueDate <= input.windowEnd ? 1 : 0;
        return { weight: inWindow + currentDue, recurring: true };
    }
    const created = Number(input.dateCreated) >= input.windowStart && Number(input.dateCreated) <= input.windowEnd ? 1 : 0;
    return { weight: created, recurring: false };
}
