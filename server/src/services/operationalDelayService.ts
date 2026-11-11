// Meta de atraso do operacional (aba Meta) e "Aprovar Tarefas" (Gestão operacional).
import { supabase } from "../config/supabase";
import { isMissingTableError } from "./capacityRules";
import { nextMonth } from "./goalsRules";
import {
    ChangeStatus, DueChange, StoredChange, TaskForDelay, TeamMember, dayToMs, evaluateTask, needsReview, officialDueOf, spDay, spMonthOf,
    summarizeDelays, OPERATIONAL_BONUS,
} from "./delayRules";

export class DelayTablesMissingError extends Error {
    constructor() { super("A tabela de mudanças de vencimento ainda não existe neste banco. Rode a migração 20261104090000_atrasos_operacional.sql."); }
}

const SP_OFFSET_MS = 3 * 3_600_000;
const monthStartMs = (month: string) => Date.parse(`${month}-01T00:00:00.000Z`) + SP_OFFSET_MS;
const TASK_COLUMNS = "task_id, list_id, name, list_name, status, due_date, date_done, is_completed, assignee_ids, clickup_updated_at, url:task_data->>url";
const CHANGE_COLUMNS = "id, task_id, previous_due, new_due, changed_at, changed_by_id, changed_by_name, needs_review, status, official_due, decided_by, decided_at";

const toStored = (r: any): StoredChange => ({
    previousDue: r.previous_due === null ? null : Number(r.previous_due),
    newDue: r.new_due === null ? null : Number(r.new_due),
    changedAt: Date.parse(r.changed_at),
    needsReview: !!r.needs_review,
    status: r.status as ChangeStatus,
    officialDue: r.official_due === null ? null : Number(r.official_due),
});

async function readAll(table: string, columns: string, apply: (q: any) => any) {
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await apply(supabase.from(table).select(columns)).range(from, from + 999);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    return rows;
}
const chunks = <T,>(list: T[], size = 200) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export class OperationalDelayService {
    /** Webhook do ClickUp: guarda a mudança de vencimento (data anterior e nova). Repetição do mesmo webhook não duplica. */
    static async recordDueChange(taskId: string, change: DueChange): Promise<void> {
        const review = needsReview(change);
        const { error } = await supabase.from("clickup_due_date_changes").insert({
            task_id: taskId,
            previous_due: change.previousDue,
            new_due: change.newDue,
            changed_at: new Date(change.changedAt).toISOString(),
            changed_by_id: change.changedById,
            changed_by_name: change.changedByName,
            needs_review: review,
            status: review ? "pendente" : "livre",
        });
        if (!error || error.code === "23505") return; // 23505 = o mesmo webhook chegou de novo
        if (isMissingTableError(error)) { console.warn("[Atrasos] Tabela de mudanças de vencimento ausente: mudança não registrada."); return; }
        throw error;
    }

    /** Time operacional que entra na meta (Configurações › Meta). */
    static async team(): Promise<TeamMember[]> {
        const { data } = await supabase.from("crm_config").select("value").eq("key", "goal_operational_team").maybeSingle();
        const list = Array.isArray(data?.value) ? data!.value : [];
        return list.filter((m: any) => m?.id).map((m: any) => ({ id: String(m.id), name: String(m.name || m.id), email: m.email ? String(m.email).toLowerCase() : null }));
    }

    static async saveTeam(body: any) {
        const list = Array.isArray(body?.team) ? body.team : null;
        if (!list) return { errors: ["Envie a lista do time."] };
        const team = list.filter((m: any) => m?.id).map((m: any) => ({ id: String(m.id), name: String(m.name || m.id).slice(0, 80), email: m.email ? String(m.email).trim().toLowerCase().slice(0, 120) : null }));
        const { error } = await supabase.from("crm_config").upsert({ key: "goal_operational_team", value: team, updated_at: new Date().toISOString() }, { onConflict: "key" });
        if (error) throw error;
        return { team };
    }

    /** Membros do ClickUp que aparecem como responsáveis nas tarefas dos últimos 90 dias (para escolher o time). */
    static async knownMembers(): Promise<TeamMember[]> {
        const since = Date.now() - 90 * 86_400_000;
        const rows = await readAll("clickup_tasks", "assignees:task_data->assignees", (q) => q.is("deleted_at", null).gte("date_created", since).neq("assignee_ids", "{}"));
        const byId = new Map<string, TeamMember>();
        for (const r of rows) for (const a of Array.isArray(r.assignees) ? r.assignees : []) {
            if (a?.id === undefined || a?.id === null) continue;
            const id = String(a.id);
            if (!byId.has(id)) byId.set(id, { id, name: String(a.username || a.email || id), email: a.email ? String(a.email).toLowerCase() : null });
        }
        return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    }

    /**
     * Listas do espaço "Mercado Mind" no ClickUp (onde estão os clientes). O espelho clickup_folders guarda só as
     * pastas desse espaço; tarefas de outros espaços (Demanda Pedro, Demandas Gestão, Marketing...) ficam fora da meta.
     */
    static async mercadoMindListIds(): Promise<Set<string>> {
        const { data, error } = await supabase.from("clickup_folders").select("folder_data");
        if (error) throw error;
        const ids = new Set<string>();
        for (const f of data || []) for (const l of Array.isArray((f as any).folder_data?.lists) ? (f as any).folder_data.lists : []) if (l?.id) ids.add(String(l.id));
        return ids;
    }

    private static async changesOf(taskIds: string[]): Promise<Map<string, any[]>> {
        const out = new Map<string, any[]>();
        for (const ids of chunks(taskIds)) {
            const { data, error } = await supabase.from("clickup_due_date_changes").select(CHANGE_COLUMNS).in("task_id", ids).order("changed_at");
            if (error) { if (isMissingTableError(error)) return out; throw error; }
            for (const r of data || []) out.set(r.task_id, [...(out.get(r.task_id) || []), r]);
        }
        return out;
    }

    /** Tarefas do mês (pela data oficial) com algum membro do time como responsável. */
    static async tasksOfMonth(month: string, team: TeamMember[], now = Date.now()): Promise<TaskForDelay[]> {
        const ids = team.map((m) => m.id);
        if (!ids.length) return [];
        const from = monthStartMs(month), to = monthStartMs(nextMonth(month));
        const rows = await readAll("clickup_tasks", TASK_COLUMNS, (q) => q.is("deleted_at", null).not("due_date", "is", null).gte("due_date", from).lt("due_date", to).overlaps("assignee_ids", ids));
        // Tarefas adiadas para outro mês também entram, pela data oficial (a de antes do adiamento ou a do admin).
        const { data: contestedRows, error } = await supabase.from("clickup_due_date_changes").select("task_id").eq("needs_review", true);
        if (error && !isMissingTableError(error)) throw error;
        const known = new Set(rows.map((r) => r.task_id));
        const extraIds = [...new Set((contestedRows || []).map((r: any) => String(r.task_id)))].filter((id) => !known.has(id));
        for (const part of chunks(extraIds)) {
            const { data, error: e } = await supabase.from("clickup_tasks").select(TASK_COLUMNS).is("deleted_at", null).in("task_id", part).overlaps("assignee_ids", ids);
            if (e) throw e;
            rows.push(...(data || []));
        }
        const mmLists = await this.mercadoMindListIds();
        // Sem o espelho das pastas não filtra (melhor contar a mais do que zerar a meta).
        const inMercadoMind = (r: any) => !mmLists.size || mmLists.has(String(r.list_id));
        const ofMercadoMind = rows.filter(inMercadoMind);
        const changes = await this.changesOf(ofMercadoMind.map((r) => r.task_id));
        const out: TaskForDelay[] = [];
        for (const r of ofMercadoMind) {
            const official = officialDueOf(r.due_date === null ? null : Number(r.due_date), (changes.get(r.task_id) || []).map(toStored));
            if (official.due === null || official.due < from || official.due >= to) continue;
            const doneAt = r.date_done !== null && r.date_done !== undefined ? Number(r.date_done) : r.is_completed ? Number(r.clickup_updated_at) || null : null;
            out.push({
                id: r.task_id, name: r.name, listName: r.list_name, status: r.status, url: r.url || null,
                assigneeIds: (r.assignee_ids || []).map(String), officialDue: official.due,
                contested: official.contested, forgiven: official.forgiven,
                evaluation: evaluateTask(official.due, doneAt, now),
            });
        }
        return out;
    }

    /**
     * Bloco "Operacional" da aba Meta. O funcionário vê o grupo e só a própria linha (ligada pelo e-mail do login).
     */
    static async overview(month: string, viewer: { isAdmin: boolean; email: string | null }) {
        const team = await this.team();
        const tasks = await this.tasksOfMonth(month, team);
        const summary = summarizeDelays(tasks, team);
        const me = viewer.email ? summary.people.find((p) => p.email && p.email === viewer.email.toLowerCase()) : undefined;
        const people = viewer.isAdmin ? summary.people : me ? [me] : [];
        let pendingApprovals: number | null = null;
        if (viewer.isAdmin) pendingApprovals = (await this.listChanges("pendentes")).items.length;
        const strip = (t: TaskForDelay) => ({ id: t.id, name: t.name, listName: t.listName, status: t.status, url: t.url, due: spDay(t.officialDue), evaluation: t.evaluation, contested: t.contested, forgiven: t.forgiven });
        return {
            configured: team.length > 0,
            rules: OPERATIONAL_BONUS,
            group: summary.group,
            bonusTotal: viewer.isAdmin ? summary.bonusTotal : null,
            people: people.map((p) => ({ ...p, lateTasks: p.lateTasks.map(strip) })),
            viewerLinked: viewer.isAdmin || !!me,
            pendingApprovals,
            teamSize: team.length,
        };
    }

    /** Aprovar Tarefas: adiamentos feitos depois de vencer. */
    static async listChanges(statusInput: unknown) {
        const status = statusInput === "decididas" ? "decididas" : "pendentes";
        let q = supabase.from("clickup_due_date_changes").select(CHANGE_COLUMNS).eq("needs_review", true).order("changed_at", { ascending: false }).limit(300);
        q = status === "pendentes" ? q.eq("status", "pendente") : q.in("status", ["contabilizar", "nao_contabilizar"]);
        const { data, error } = await q;
        if (error) { if (isMissingTableError(error)) throw new DelayTablesMissingError(); throw error; }
        const taskIds = [...new Set((data || []).map((r: any) => r.task_id))];
        const tasks = new Map<string, any>();
        for (const part of chunks(taskIds)) {
            const { data: rows, error: e } = await supabase.from("clickup_tasks").select("task_id, list_id, name, list_name, status, due_date, date_done, assignees:task_data->assignees, url:task_data->>url").in("task_id", part);
            if (e) throw e;
            for (const r of rows || []) tasks.set(r.task_id, r);
        }
        const day = (ms: any) => (ms === null || ms === undefined ? null : spDay(Number(ms)));
        // Só tarefas do espaço Mercado Mind (clientes).
        const mmLists = await this.mercadoMindListIds();
        const ofMercadoMind = (r: any) => { const t = tasks.get(r.task_id); return !mmLists.size || (!!t && mmLists.has(String(t.list_id))); };
        return {
            status,
            items: (data || []).filter(ofMercadoMind).map((r: any) => {
                const t = tasks.get(r.task_id);
                return {
                    id: r.id, taskId: r.task_id,
                    taskName: t?.name || "Tarefa não encontrada", listName: t?.list_name || null, taskStatus: t?.status || null, url: t?.url || null,
                    assignees: (Array.isArray(t?.assignees) ? t.assignees : []).map((a: any) => String(a?.username || a?.email || a?.id)),
                    currentDue: day(t?.due_date), done: !!t?.date_done,
                    previousDue: day(r.previous_due), newDue: day(r.new_due),
                    changedAt: r.changed_at, changedBy: r.changed_by_name,
                    status: r.status, officialDue: day(r.official_due), decidedBy: r.decided_by, decidedAt: r.decided_at,
                };
            }),
        };
    }

    /**
     * Contabilizar: a mudança não vale para a meta (fica a data anterior).
     * Não contabilizar: o admin define a nova data oficial (por padrão, a nova data do ClickUp); a tarefa volta a ficar em aberto até ela.
     */
    static async decide(idInput: unknown, body: any, user: string | null) {
        const id = Number(idInput);
        if (!Number.isInteger(id) || id <= 0) return { errors: ["Mudança inválida."] };
        const decision = body?.decision;
        if (decision !== "contabilizar" && decision !== "nao_contabilizar") return { errors: ["Escolha contabilizar ou não contabilizar."] };
        const { data: row, error } = await supabase.from("clickup_due_date_changes").select(CHANGE_COLUMNS).eq("id", id).maybeSingle();
        if (error) { if (isMissingTableError(error)) throw new DelayTablesMissingError(); throw error; }
        if (!row || !row.needs_review) return { errors: ["Mudança não encontrada."] };
        let officialDue: number | null = null;
        if (decision === "nao_contabilizar") {
            officialDue = typeof body?.officialDue === "string" ? dayToMs(body.officialDue) : null;
            if (officialDue === null) return { errors: ["Informe a nova data (dia/mês/ano)."] };
            if (row.previous_due !== null && spDay(officialDue) <= spDay(Number(row.previous_due))) return { errors: ["A nova data precisa ser depois do vencimento que passou."] };
        }
        const { error: updateError } = await supabase.from("clickup_due_date_changes").update({
            status: decision, official_due: officialDue, decided_by: user, decided_at: new Date().toISOString(),
        }).eq("id", id);
        if (updateError) throw updateError;
        return { id, status: decision, officialDue: officialDue === null ? null : spDay(officialDue), month: officialDue === null ? null : spMonthOf(officialDue) };
    }
}
