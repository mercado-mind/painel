/**
 * Robô na tela do cliente de Publicidade: tarefas diárias (o que o robô encontrou na última rodada da conta)
 * e configuração por conta (o que consultar e se o robô fica ligado). Lê a mesma tabela que o robô já
 * preenche (robot_check_findings); nada é gravado em dobro.
 */
import { supabase } from "../config/supabase";
import { AccountRobotSettings, loadRobotSettings } from "./robotSettings";

type Err = Error & { status?: number };
const fail = (status: number, message: string): Err => Object.assign(new Error(message), { status });
const STAFF = new Set(["admin", "funcionario"]);

export const isPublicidade = (plano: unknown) => String(plano || "").trim().toLowerCase() === "publicidade";

/** Conta do usuário logado (equipe pode abrir a de um cliente com ?ownerId=). Só plano Publicidade. */
export async function resolvePublicidadeOwner(userId: string, requestedOwnerId?: unknown): Promise<{ ownerId: string; staff: boolean }> {
    const { data: role } = await supabase.from("user_roles").select("role, linked_owner_id, is_active").eq("user_id", userId).maybeSingle();
    if (!role) throw fail(403, "Usuário sem acesso.");
    const staff = STAFF.has(String(role.role));
    const ownerId = staff
        ? String(requestedOwnerId || "")
        : role.role === "cliente_white_label" ? userId : String(role.linked_owner_id || userId);
    if (!ownerId) throw fail(400, "Escolha a conta.");
    if (!staff && role.is_active === false) throw fail(403, "Usuário inativo.");
    // Uma conta pode ter mais de um token do ML; o plano é o mesmo.
    const { data: tokens } = await supabase.from("ml_tokens").select("plano").eq("owner_id", ownerId).limit(5);
    if (!(tokens || []).some((t: any) => isPublicidade(t.plano))) throw fail(403, "Disponível só para clientes de Publicidade.");
    return { ownerId, staff };
}

/** Todas as consultas do robô (sem o botão geral): o cliente vê e escolhe todas, independente da configuração geral. */
async function visibleChecks() {
    const { data, error } = await supabase.from("robot_check_settings").select("key, label, description, enabled, sort").order("sort");
    if (error) throw error;
    return (data || []).filter((r: any) => r.key !== "ROBOT_MASTER");
}

/** Rodada que vale para a conta: a mais recente do robô. Conta sem achado nela = sem tarefas (nada de dias antigos). */
async function currentRun(ownerId: string) {
    const [{ data: last }, { data: latest }, { data: tok }] = await Promise.all([
        supabase.from("robot_check_findings").select("run_day").eq("owner_id", ownerId).order("run_day", { ascending: false }).limit(1),
        supabase.from("robot_check_findings").select("run_day").order("run_day", { ascending: false }).limit(1),
        supabase.from("ml_tokens").select("is_robot_active").eq("owner_id", ownerId).limit(5),
    ]);
    const latestRun: string | null = latest?.[0]?.run_day || null;
    const runDay: string | null = last?.[0]?.run_day && last[0].run_day === latestRun ? last[0].run_day : null;
    return { runDay, latestRun, robotActive: (tok || []).some((t: any) => t.is_robot_active !== false) };
}

/** Consultas ligadas para a conta, na ordem da configuração. */
async function enabledChecks(ownerId: string) {
    const checks = await visibleChecks();
    const out: any[] = [];
    for (const c of checks) if (await AccountRobotSettings.on(ownerId, c.key)) out.push(c);
    return out;
}

/** Quantas tarefas em aberto por consulta (sem baixar as linhas). */
async function openCounts(ownerId: string, runDay: string, checks: any[]) {
    return Promise.all(checks.map(async (c) => {
        const { count, error } = await supabase.from("robot_check_findings").select("item_id", { count: "exact", head: true })
            .eq("owner_id", ownerId).eq("run_day", runDay).eq("check_key", c.key).is("done_at", null);
        if (error) throw error;
        return { key: c.key, label: c.label, count: count || 0 };
    }));
}

/** Resumo para o card "Tarefas diárias" da Visão Geral: só contagens. */
export async function dailyTasks(ownerId: string) {
    const { runDay, latestRun, robotActive } = await currentRun(ownerId);
    if (!runDay) return { runDay: latestRun, robotActive, open: 0, groups: [] };
    const groups = (await openCounts(ownerId, runDay, await enabledChecks(ownerId))).filter((g) => g.count > 0);
    return { runDay, robotActive, open: groups.reduce((s, g) => s + g.count, 0), groups };
}

export const ALERTS_PAGE_SIZE = 50;

/**
 * Aba Alertas: tarefas em aberto da rodada mais recente, de 50 em 50 (busca por MLB e filtro por consulta no banco).
 * Devolve no formato que a tela já usava (id, mlb_id, title, message, thumbnail, created_at).
 */
export async function alertsPage(ownerId: string, query: any) {
    const page = Math.max(1, Math.floor(Number(query?.page) || 1));
    const q = String(query?.q || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 30);
    const { runDay, latestRun, robotActive } = await currentRun(ownerId);
    const empty = { runDay: latestRun, robotActive, page: 1, pages: 1, pageSize: ALERTS_PAGE_SIZE, total: 0, items: [] as any[], filters: [] as any[] };
    if (!runDay) return empty;

    const checks = await enabledChecks(ownerId);
    const filters = (await openCounts(ownerId, runDay, checks)).filter((f) => f.count > 0);
    const wanted = String(query?.keys || "").split(",").map((k) => k.trim()).filter(Boolean);
    const keys = (wanted.length ? checks.filter((c) => wanted.includes(c.key)) : checks).map((c) => c.key);
    if (!keys.length) return { ...empty, runDay, filters };

    let sel = supabase.from("robot_check_findings").select("check_key, item_id, detail", { count: "exact" })
        .eq("owner_id", ownerId).eq("run_day", runDay).is("done_at", null).in("check_key", keys);
    if (q) sel = sel.ilike("item_id", `%${q}%`);
    const from = (page - 1) * ALERTS_PAGE_SIZE;
    const { data: rows, count, error } = await sel.order("check_key").order("item_id").range(from, from + ALERTS_PAGE_SIZE - 1);
    if (error) throw error;

    const ids = [...new Set((rows || []).map((r: any) => r.item_id))];
    const items = new Map<string, any>();
    if (ids.length) {
        const { data } = await supabase.from("ml_listings").select("item_id, title, thumbnail").eq("owner_id", ownerId).in("item_id", ids);
        for (const it of data || []) items.set(it.item_id, it);
    }
    const label = new Map(checks.map((c: any) => [c.key, c.label]));
    const total = count || 0;
    return {
        runDay, robotActive, page, pageSize: ALERTS_PAGE_SIZE, total, pages: Math.max(1, Math.ceil(total / ALERTS_PAGE_SIZE)), filters,
        items: (rows || []).map((r: any) => ({
            id: `${runDay}|${r.check_key}|${r.item_id}`,
            key: r.check_key,
            mlb_id: r.item_id,
            title: label.get(r.check_key) || r.check_key,
            listing_title: items.get(r.item_id)?.title || null,
            message: r.detail || `Identificado pelo robô: ${label.get(r.check_key) || r.check_key}`,
            thumbnail: items.get(r.item_id)?.thumbnail || null,
            created_at: `${runDay}T06:00:00Z`,
        })),
    };
}

export async function setTaskDone(ownerId: string, body: any, actor: string) {
    const runDay = String(body?.runDay || ""), key = String(body?.key || ""), itemId = String(body?.itemId || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(runDay) || !key || !itemId) throw fail(400, "Tarefa inválida.");
    const done = body?.done !== false;
    const { data, error } = await supabase.from("robot_check_findings")
        .update({ done_at: done ? new Date().toISOString() : null, done_by: done ? actor : null })
        .eq("owner_id", ownerId).eq("run_day", runDay).eq("check_key", key).eq("item_id", itemId).select("item_id");
    if (error) throw error;
    if (!data?.length) throw fail(404, "Tarefa não encontrada.");
    return { ok: true };
}

export async function accountSettings(ownerId: string) {
    const [checks, { data: own }, { data: tok }, global] = await Promise.all([
        visibleChecks(),
        supabase.from("robot_account_settings").select("key, enabled").eq("owner_id", ownerId),
        supabase.from("ml_tokens").select("is_robot_active").eq("owner_id", ownerId).limit(5),
        loadRobotSettings(true),
    ]);
    const mine = new Map((own || []).map((r: any) => [r.key, !!r.enabled]));
    return {
        robotActive: (tok || []).some((t: any) => t.is_robot_active !== false),
        masterOn: global?.get("ROBOT_MASTER")?.enabled ?? true,
        // Escolha do cliente; sem escolha, o padrão é a configuração geral. Todas podem ser ligadas pelo cliente.
        checks: checks.map((c: any) => ({ key: c.key, label: c.label, description: c.description, enabled: mine.get(c.key) ?? !!c.enabled })),
    };
}

export async function updateAccountSettings(ownerId: string, body: any, actor: string) {
    if (typeof body?.robotActive === "boolean") {
        const { error } = await supabase.from("ml_tokens").update({ is_robot_active: body.robotActive }).eq("owner_id", ownerId);
        if (error) throw error;
    }
    if (body?.key != null) {
        const key = String(body.key);
        if (typeof body.enabled !== "boolean") throw fail(400, "Informe se a consulta fica ligada.");
        const check = (await visibleChecks()).find((c: any) => c.key === key);
        if (!check) throw fail(404, "Consulta não encontrada.");
        const { error } = await supabase.from("robot_account_settings")
            .upsert({ owner_id: ownerId, key, enabled: body.enabled, updated_by: actor, updated_at: new Date().toISOString() }, { onConflict: "owner_id,key" });
        if (error) throw error;
        AccountRobotSettings.resetCache();
    }
    return accountSettings(ownerId);
}
