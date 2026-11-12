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

export async function dailyTasks(ownerId: string) {
    // Tarefas = achados da conta na rodada MAIS RECENTE do robô. Se a conta não teve achado nessa rodada
    // (corrigiu tudo, ou o robô dela está desligado), a lista fica vazia em vez de mostrar dias antigos.
    const [{ data: last }, { data: latest }] = await Promise.all([
        supabase.from("robot_check_findings").select("run_day").eq("owner_id", ownerId).order("run_day", { ascending: false }).limit(1),
        supabase.from("robot_check_findings").select("run_day").order("run_day", { ascending: false }).limit(1),
    ]);
    const latestRun: string | null = latest?.[0]?.run_day || null;
    const runDay: string | null = last?.[0]?.run_day && last[0].run_day === latestRun ? last[0].run_day : null;
    const [{ data: tok }, checks] = await Promise.all([
        supabase.from("ml_tokens").select("is_robot_active").eq("owner_id", ownerId).limit(5),
        visibleChecks(),
    ]);
    const on = new Map<string, boolean>();
    for (const c of checks) on.set(c.key, await AccountRobotSettings.on(ownerId, c.key));
    const robotActive = (tok || []).some((t: any) => t.is_robot_active !== false);
    if (!runDay) return { runDay: latestRun, robotActive, total: 0, open: 0, groups: [] };

    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("robot_check_findings").select("check_key, item_id, label, detail, done_at, done_by")
            .eq("owner_id", ownerId).eq("run_day", runDay).range(from, from + 999);
        if (error) throw error;
        rows.push(...(data || []));
        if ((data || []).length < 1000) break;
    }
    const meta = new Map(checks.map((c: any) => [c.key, c]));
    // Some da lista o que foi desligado para a conta depois da rodada.
    const visible = rows.filter((r) => on.get(r.check_key) !== false);

    const ids = [...new Set(visible.map((r) => r.item_id))];
    const items = new Map<string, any>();
    for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase.from("ml_listings").select("item_id, title, thumbnail, permalink, status").eq("owner_id", ownerId).in("item_id", ids.slice(i, i + 200));
        for (const it of data || []) items.set(it.item_id, it);
    }
    const groups = new Map<string, any>();
    for (const r of visible) {
        const c: any = meta.get(r.check_key);
        const g = groups.get(r.check_key) || { key: r.check_key, label: c?.label || r.label || r.check_key, description: c?.description || null, sort: c?.sort ?? 999, tasks: [] as any[] };
        const it = items.get(r.item_id);
        g.tasks.push({ itemId: r.item_id, title: it?.title || null, thumbnail: it?.thumbnail || null, permalink: it?.permalink || null, detail: r.detail, doneAt: r.done_at, doneBy: r.done_by });
        groups.set(r.check_key, g);
    }
    const list = [...groups.values()].sort((a, b) => a.sort - b.sort).map(({ sort, ...g }) => ({ ...g, open: g.tasks.filter((t: any) => !t.doneAt).length }));
    return { runDay, robotActive, total: visible.length, open: visible.filter((r) => !r.done_at).length, groups: list };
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
