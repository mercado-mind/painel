import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
    countableItems,
    endOfWeekSaoPaulo,
    fixedMinutesForRole,
    weeksInMonth,
    minutesForType,
    monthlyCapacity,
    resolveDeliveryType,
    splitAmongAssignees,
    weeklyLoad,
    type CapacityMember,
    type CapacityTask,
    type TypeConfig,
} from "../src/services/capacityRules";
import { deliveryOptionFromTaskData, isMissingTableError } from "../src/services/capacityRules";
import { requireAdmin } from "../src/middlewares/requireAdmin";

const AD = "19ec5e42-984d-421c-aebc-d75621d3af1a";
const IMG = "43462913-c5a7-4fd5-a5ab-15fd880ddf55";
const ROBOT = "d71bc76f-39b8-4b51-8b19-46a4f441910b";
const RESEARCH = "0efc20be-43be-4640-b855-13560086e7ce";
const OTHER = "becc348a-71f1-4c80-be61-01b6d3c4c8bf";
const PROMO = "eb7d23c7-3684-4c4c-87cf-f686ff4d6d9f";
// Quarta 28/10/2026 10h em São Paulo; semana (domingo a sábado) vai de 25/10 a 31/10.
const NOW = Date.UTC(2026, 9, 28, 13, 0);
const day = (d: number, m = 10) => Date.UTC(2026, m - 1, d, 15, 0);

const task = (id: string, overrides: Partial<CapacityTask> = {}): CapacityTask => ({
    taskId: id, parentId: null, name: "Cliente - tarefa", listName: "Demandas Gerais", tags: [], isMarketResearch: false,
    deliveryOptionId: null, assigneeIds: ["vitor"], dueDate: day(29), dateCreated: day(20), ownerId: "o1", ...overrides,
});

const TYPES: TypeConfig[] = [
    { optionId: AD, name: "Criação de anúncio", minutes: 40, role: "Operador de contas" },
    { optionId: IMG, name: "Gerar imagem", minutes: 60, role: "Criação e pesquisa" },
    { optionId: ROBOT, name: "Correção do robô", minutes: 30, role: "Operador de contas" },
    { optionId: RESEARCH, name: "Pesquisa de mercado", minutes: 120, role: "Criação e pesquisa" },
    { optionId: OTHER, name: "Outro", minutes: 60, role: "Operador de contas" },
    { optionId: PROMO, name: "Promoção", minutes: null, role: "Operador de contas" },
];
const MEMBERS: CapacityMember[] = [
    { memberId: "vitor", name: "Vitor", active: true, role: "Operador de contas", weeklyHours: 40, deliveryPct: 75 },
    { memberId: "gui", name: "Guilherme", active: true, role: "Operador de contas", weeklyHours: 40, deliveryPct: 75 },
    { memberId: "gabriel", name: "Gabriel", active: true, role: "Criação e pesquisa", weeklyHours: 40, deliveryPct: 75 },
    { memberId: "caua", name: "Cauã", active: false, role: "Liderança e suporte", weeklyHours: 40, deliveryPct: 0 },
];
const CLIENTS = { active: 24 };

test("tipo: 1º campo, depois convenções, senão Outro", () => {
    assert.deepEqual(resolveDeliveryType(task("a", { deliveryOptionId: PROMO, name: "[ROBÔ] x" })), { typeId: PROMO, source: "campo" });
    assert.equal(resolveDeliveryType(task("b", { listName: "Demanda Anúncio" })).typeId, AD);
    assert.equal(resolveDeliveryType(task("c", { parentId: "b", name: "Criação de imagem", listName: "Demanda Anúncio" })).typeId, IMG);
    assert.equal(resolveDeliveryType(task("d", { tags: ["pesquisa de mercado"] })).typeId, RESEARCH);
    assert.equal(resolveDeliveryType(task("e", { name: "[ROBÔ] Fotos" })).typeId, ROBOT);
    assert.equal(resolveDeliveryType(task("f", { name: "[Conversão] Loja" })).typeId, "c745a39e-825e-492b-842b-61543e5284b0");
    assert.equal(resolveDeliveryType(task("g", { name: "[PUBLICIDADE] Agenda" })).typeId, "cd1b1819-1163-43aa-9eae-727f8125a63d");
    assert.deepEqual(resolveDeliveryType(task("h")), { typeId: OTHER, source: "outro" });
});

test("o read model guarda o orderindex: converte para option_id pelo type_config", () => {
    const taskData = { custom_fields: [{ id: "29cf8521-5f59-49e1-955e-a0d246e2022a", value: 9, type_config: { options: [{ id: AD, orderindex: 0 }, { id: IMG, orderindex: 9 }] } }] };
    assert.equal(deliveryOptionFromTaskData(taskData), IMG);
    assert.equal(deliveryOptionFromTaskData({ custom_fields: [] }), null);
});

test("sem dobra: pai com subtarefas com tipo conta só as subtarefas; senão conta o pai", () => {
    const parent = task("p", { listName: "Demanda Anúncio", name: "Cliente - Criação de anúncio - Kit" });
    const image = task("s1", { parentId: "p", name: "Criação de imagem", listName: "Demanda Anúncio", assigneeIds: ["gabriel"] });
    const ad = task("s2", { parentId: "p", name: "Criação de anúncio", listName: "Demanda Anúncio" });
    const items = countableItems([parent], new Map([["p", [image, ad]]]));
    assert.deepEqual(items.map((item) => [item.task.taskId, item.type.typeId]), [["s1", IMG], ["s2", AD]]);
    const general = task("g1");
    const untypedChild = task("g1-s", { parentId: "g1", name: "ajuste" });
    assert.deepEqual(countableItems([general], new Map([["g1", [untypedChild]]])).map((item) => item.task.taskId), ["g1"]);
});

test("vários responsáveis: tempo dividido igualmente", () => {
    assert.deepEqual(splitAmongAssignees(60, ["vitor", "gui"]), { vitor: 30, gui: 30 });
    assert.deepEqual(splitAmongAssignees(60, []), {});
    const load = weeklyLoad({ items: countableItems([task("x", { listName: "Demanda Anúncio", assigneeIds: ["vitor", "gui"] })], new Map()), types: TYPES, members: MEMBERS, fixed: [], clients: CLIENTS, now: NOW });
    const vitor = load.people.find((person) => person.memberId === "vitor")!;
    assert.equal(vitor.lines[0].hours, 20 / 60); // 40 min ÷ 2
    assert.equal(vitor.lines[0].minutesEach, 40);
});

test("tipo sem tempo e item sem prazo ficam fora da conta, com motivo separado", () => {
    assert.equal(minutesForType(PROMO, { [PROMO]: null }), null);
    assert.equal(minutesForType("desconhecido", { [OTHER]: 60 }), null); // não usa o tempo de "Outro"
    const items = countableItems([
        task("promo", { deliveryOptionId: PROMO }),
        task("sem-prazo", { dueDate: null }),
        task("sem-dono", { assigneeIds: [] }),
        task("ok", { listName: "Demanda Anúncio" }),
        task("semana-que-vem", { listName: "Demanda Anúncio", dueDate: day(3, 11) }),
        task("atrasada", { listName: "Demanda Anúncio", dueDate: day(10) }),
    ], new Map());
    const load = weeklyLoad({ items, types: TYPES, members: MEMBERS, fixed: [], clients: CLIENTS, now: NOW });
    const { items: outItems, ...counts } = load.outOfScope;
    assert.deepEqual(counts, { total: 3, noDueDate: 1, typeWithoutTime: 1, unassigned: 1 });
    assert.deepEqual(outItems.map((item) => [item.taskId, item.reason]), [["promo", "typeWithoutTime"], ["sem-prazo", "noDueDate"], ["sem-dono", "unassigned"]]);
    const vitor = load.people.find((person) => person.memberId === "vitor")!;
    assert.equal(vitor.lines.find((line) => line.typeId === AD)!.tasks, 2); // ok + atrasada; a de 03/11 fica fora da semana
    assert.equal(load.week.fromKey, "2026-10-25");
    assert.equal(load.week.toKey, "2026-10-31");
});

test("carga inclui trabalho fixo rateado e % sobre horas de entrega", () => {
    // Trabalho fixo vale para TODOS os clientes ativos (sem escopo "clientes com Ads").
    const fixed = [{ id: "f1", name: "Gestão diária", role: "Operador de contas", minutesPerClientWeek: 10 }];
    const load = weeklyLoad({ items: [], types: TYPES, members: MEMBERS, fixed, clients: CLIENTS, now: NOW });
    const vitor = load.people.find((person) => person.memberId === "vitor")!;
    assert.equal(vitor.fixedHours, 24 * 10 / 2 / 60); // 24 clientes × 10 min ÷ 2 pessoas
    assert.equal(vitor.availableHours, 30);
    assert.equal(vitor.pct, Math.round((2 / 30) * 100));
    assert.equal(load.people.some((person) => person.memberId === "caua"), false); // fora da conta
});

test("mês por função: cabem = piso(folga ÷ por cliente novo); gargalo = menor", () => {
    const created = countableItems(Array.from({ length: 48 }, (_, i) => task(`c${i}`, { listName: "Demanda Anúncio" })), new Map());
    const research = countableItems(Array.from({ length: 12 }, (_, i) => task(`r${i}`, { tags: ["pesquisa de mercado"] })), new Map());
    const result = monthlyCapacity({ roles: ["Operador de contas", "Criação e pesquisa", "Ads"], members: MEMBERS, createdItems: [...created, ...research], types: TYPES, fixed: [], clients: CLIENTS, now: NOW });
    const ops = result.roles.find((role) => role.role === "Operador de contas")!;
    assert.equal(ops.committedHours, 48 * 40 / 60); // 32 h
    // Outubro/2026 tem 22 dias úteis → 4,4 semanas.
    assert.equal(Math.round(ops.availableHours * 100) / 100, Math.round(60 * 4.4 * 100) / 100);
    assert.equal(ops.perClientHours, 32 / 24);
    assert.equal(ops.fits, Math.floor((ops.availableHours - 32) / (32 / 24)));
    const creative = result.roles.find((role) => role.role === "Criação e pesquisa")!;
    assert.equal(creative.committedHours, 24);
    assert.equal(result.bottleneck, [ops, creative].sort((a, b) => (a.fits as number) - (b.fits as number))[0].role);
    assert.equal(result.roles.find((role) => role.role === "Ads")!.fits, null); // sem pessoas
    assert.equal(endOfWeekSaoPaulo(Date.UTC(2026, 10, 2, 3, 0)).fromKey, "2026-11-01"); // segunda 02/11 → semana começa domingo 01/11
    assert.equal(endOfWeekSaoPaulo(Date.UTC(2026, 10, 1, 3, 0)).fromKey, "2026-11-01"); // domingo 00h SP é o 1º dia
});

test("robô: subtarefas MLB não entram; tarefa [ROBÔ] entra como Correção do robô", () => {
    const robot = task("rb", { name: "[ROBÔ] Fotos com fundo" });
    // Quem chama já não passa subtarefas de pai [ROBÔ] (visibleChildren); o pai conta.
    const items = countableItems([robot], new Map());
    assert.deepEqual(items.map((item) => item.type.typeId), [ROBOT]);
    const service = readFileSync(new URL("../src/services/operationalCapacityService.ts", import.meta.url), "utf8");
    assert.ok(service.includes("openParents.filter((task) => !isRobotParent(task))"));
    const front = readFileSync(new URL("../../src/components/operational/OperationalQueue.tsx", import.meta.url), "utf8");
    assert.ok(front.includes("if (!options.includeRobot && isRobot(row)) continue;"));
});

test("Gestão operacional: 403 para quem não é admin, em todos os endpoints", () => {
    const run = (role?: string, isActive = true) => {
        let status = 200; let nextCalled = false;
        const res: any = { status(code: number) { status = code; return this; }, json() { return this; } };
        requireAdmin({ user: role ? { id: "u", role, isActive } : undefined } as any, res, () => { nextCalled = true; });
        return { status, nextCalled };
    };
    for (const role of ["cliente", "cliente_saas", "aluno_white_label", "funcionario", "cliente_white_label"]) {
        assert.deepEqual(run(role), { status: 403, nextCalled: false }, role);
    }
    assert.deepEqual(run(undefined), { status: 403, nextCalled: false });
    assert.deepEqual(run("admin", false), { status: 403, nextCalled: false }); // admin inativo
    assert.deepEqual(run("admin"), { status: 200, nextCalled: true });
    const auth = readFileSync(new URL("../src/middlewares/authMiddleware.ts", import.meta.url), "utf8");
    assert.ok(auth.includes("isActive: roleData ? roleData.is_active !== false : false"));
    const routes = readFileSync(new URL("../src/routes/operationalCapacityRoutes.ts", import.meta.url), "utf8");
    assert.ok(routes.indexOf("requireAdmin") < routes.indexOf('router.get("/dashboard"'));
    const app = readFileSync(new URL("../../src/App.tsx", import.meta.url), "utf8");
    assert.ok(app.includes('<Route path="/gestao-operacional/dashboard" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly>'));
    assert.ok(app.includes('<Route path="/gestao-operacional/configuracoes" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly>'));
    const guard = readFileSync(new URL("../../src/components/ProtectedRoute.tsx", import.meta.url), "utf8");
    assert.ok(guard.includes("if (adminOnly && !isActiveAdmin(role, roleData))"));
    const sidebar = readFileSync(new URL("../../src/components/AppSidebar.tsx", import.meta.url), "utf8");
    assert.ok(/value: "operational_management",\s*roles: \["admin"\]/.test(sidebar));
    assert.ok(sidebar.includes('item.value === "operational_management" && !isActiveAdmin(activeRole, roleData)'));
});

test("sem as tabelas novas a tela não quebra (configured=false)", () => {
    assert.equal(isMissingTableError({ code: "42P01" }), true);
    assert.equal(isMissingTableError({ code: "PGRST205", message: "Could not find the table 'public.ops_capacity_members'" }), true);
    assert.equal(isMissingTableError({ code: "23505" }), false);
    const migration = readFileSync(new URL("../../supabase/migrations/20261025090000_add_operational_capacity.sql", import.meta.url), "utf8");
    assert.equal(/\b(drop|alter table public\.(?!ops_)|truncate|delete|update)\b/i.test(migration.replace(/--.*$/gm, "")), false);
    assert.equal((migration.match(/create table if not exists/g) || []).length, 5);
});

test("semanas do mês = dias úteis (seg–sex) ÷ 5", () => {
    assert.equal(weeksInMonth(Date.UTC(2026, 10, 15, 15)), 4.2); // novembro/2026: 21 dias úteis
    assert.equal(weeksInMonth(NOW), 4.4); // outubro/2026: 22 dias úteis
    assert.equal(weeksInMonth(Date.UTC(2027, 1, 10, 15)), 4); // fevereiro/2027: 20 dias úteis
});

test("trabalho fixo vale para todos os clientes ativos; o save grava sempre scope 'all_active'", () => {
    const fixed = [{ id: "f", name: "Gestão", role: "Ads", minutesPerClientWeek: 30 }, { id: "g", name: "Outra", role: "Comercial", minutesPerClientWeek: 99 }];
    assert.equal(fixedMinutesForRole("Ads", fixed, { active: 24 }), 720);
    const service = readFileSync(new URL("../src/services/operationalCapacityService.ts", import.meta.url), "utf8");
    assert.ok(service.includes('...after, scope: "all_active", ...stamp'));
    assert.equal(service.includes("ads_investment"), false);
    const page = readFileSync(new URL("../../src/pages/OperationalManagement.tsx", import.meta.url), "utf8");
    assert.equal(page.includes("Vale para\""), false);
    assert.equal(page.includes("ads_clients"), false);
});

test("pop-up Fora da conta agrupa por motivo: sem responsável · sem prazo · tipo sem tempo", async () => {
    const { groupOutOfScope } = await import("../../src/lib/outOfScope");
    const base = { name: "t", parentName: null, clientName: "C", assignees: [], typeName: "Outro", dueDate: null, url: "u" };
    const groups = groupOutOfScope([
        { ...base, taskId: "1", reason: "typeWithoutTime" },
        { ...base, taskId: "2", reason: "unassigned" },
        { ...base, taskId: "3", reason: "noDueDate" },
        { ...base, taskId: "4", reason: "unassigned" },
    ]);
    assert.deepEqual(groups.map((group) => [group.label, group.tasks.map((task) => task.taskId)]), [
        ["Sem responsável", ["2", "4"]], ["Sem prazo", ["3"]], ["Tipo sem tempo", ["1"]],
    ]);
    const page = readFileSync(new URL("../../src/pages/OperationalManagement.tsx", import.meta.url), "utf8");
    assert.ok(page.includes("onClick={() => setOutOfScopeOpen(true)}"));
    assert.ok(page.includes("setDrawerTaskId(task.taskId)"));
    // Ordem: pessoas + conclusões lado a lado, depois fila, depois clientes sem entrega.
    const order = ["<PeopleWorkCard", "<CompletionsChartCard", "<OperationalQueue", "<ClientsWithoutDeliveryCard"].map((tag) => page.indexOf(tag));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
});

import { resolvePeriod, deliveryHoursInPeriod } from "../src/services/capacityRules";

const SUNDAY = Date.UTC(2026, 9, 25, 14, 0); // domingo 25/10/2026, 11h SP

test("períodos: janelas no fuso de SP (inclusive domingo e virada de mês)", () => {
    const thisWeek = resolvePeriod("this_week", SUNDAY);
    assert.deepEqual([thisWeek.fromKey, thisWeek.toKey, thisWeek.includeOverdue, thisWeek.businessDays], ["2026-10-25", "2026-10-31", true, 5]); // domingo a sábado
    const nextWeek = resolvePeriod("next_week", SUNDAY);
    assert.deepEqual([nextWeek.fromKey, nextWeek.toKey, nextWeek.includeOverdue, nextWeek.businessDays], ["2026-11-01", "2026-11-07", false, 5]); // vira o mês
    const saturday = resolvePeriod("this_week", Date.UTC(2026, 9, 31, 20, 0));
    assert.deepEqual([saturday.fromKey, saturday.toKey], ["2026-10-25", "2026-10-31"]);
    const last7 = resolvePeriod("last_7_days", SUNDAY);
    assert.deepEqual([last7.fromKey, last7.toKey, last7.includeOverdue, last7.businessDays], ["2026-10-19", "2026-10-25", false, 5]);
    const midweek = resolvePeriod("last_7_days", Date.UTC(2026, 9, 28, 14));
    assert.deepEqual([midweek.fromKey, midweek.toKey, midweek.businessDays], ["2026-10-22", "2026-10-28", 5]);
    const custom = resolvePeriod("custom", SUNDAY, { from: "2026-10-29", to: "2026-11-03" });
    assert.deepEqual([custom.fromKey, custom.toKey, custom.includeOverdue, custom.businessDays], ["2026-10-29", "2026-11-03", false, 4]); // qui, sex, seg, ter
    assert.throws(() => resolvePeriod("custom", SUNDAY, { from: "2026-11-03", to: "2026-10-29" }));
    assert.equal(resolvePeriod(undefined, SUNDAY).kind, "this_week"); // padrão
});

test("horas disponíveis = horas na semana × % ÷ 5 × dias úteis do período", () => {
    const vitor = MEMBERS[0]; // 40 h × 75% = 30 h/semana
    assert.equal(deliveryHoursInPeriod(vitor, 5), 30); // semana cheia = horas semanais
    assert.equal(deliveryHoursInPeriod(vitor, 4), 24);
    assert.equal(deliveryHoursInPeriod(vitor, 2), 12);
});

test("atrasados só entram em 'Esta semana'; próxima semana pega o que vence lá", () => {
    const items = countableItems([
        task("atrasada", { listName: "Demanda Anúncio", dueDate: day(10), assigneeIds: ["gui"] }),
        task("hoje", { listName: "Demanda Anúncio", dueDate: day(25), assigneeIds: ["gui"] }),
        ...Array.from({ length: 20 }, (_, i) => task(`prox${i}`, { listName: "Demanda Anúncio", dueDate: day(27), assigneeIds: ["gui"] })),
    ], new Map());
    const guiTasks = (kind: string, extra = {}) => {
        const load = weeklyLoad({ items, types: TYPES, members: MEMBERS, fixed: [], clients: CLIENTS, now: SUNDAY, period: resolvePeriod(kind, SUNDAY, extra) });
        return load.people.find((person) => person.memberId === "gui")!.lines.reduce((total, line) => total + line.tasks, 0);
    };
    // Domingo 25/10: "Esta semana" (25–31/10) já inclui as 20 do Guilherme de 27/10 + hoje + atrasada.
    assert.equal(guiTasks("this_week"), 22);
    assert.equal(guiTasks("next_week"), 0);
    assert.equal(guiTasks("last_7_days"), 1); // só a de hoje (sem atrasados extras)
    assert.equal(guiTasks("custom", { from: "2026-10-01", to: "2026-10-31" }), 22);
    const fixed = [{ id: "f", name: "Fixo", role: "Operador de contas", minutesPerClientWeek: 10 }];
    const twoDays = weeklyLoad({ items: [], types: TYPES, members: MEMBERS, fixed, clients: CLIENTS, now: SUNDAY, period: resolvePeriod("custom", SUNDAY, { from: "2026-10-26", to: "2026-10-27" }) });
    const vitor = twoDays.people.find((person) => person.memberId === "vitor")!;
    assert.equal(vitor.fixedHours, 24 * 10 / 5 * 2 / 2 / 60); // fixo ÷ 5 × 2 dias úteis ÷ 2 pessoas
    assert.equal(vitor.availableHours, 12);
});

test("ajuda (?) do dashboard e das configurações cobre os pontos pedidos", async () => {
    const { DASHBOARD_HELP, SETTINGS_HELP } = await import("../../src/lib/operationalManagementHelp");
    const text = DASHBOARD_HELP.flatMap((section) => [section.title, ...section.items]).join(" ");
    for (const needle of ["Cabem mais", "Gargalo", "Ocupação", "Fora da conta", "Esta semana", "Próxima semana", "Últimos 7 dias", "Personalizado", "atrasados", "dividido igualmente", "Subtarefas contam no lugar do pai", "[ROBÔ]", "Trabalho fixo", "até 80%", "acima de 100%", "dias úteis do mês ÷ 5", "Volume no mês", "Ajustes no anúncio", "40 h", "12 anúncios × 40 min", "Incluir tarefas do robô", "Clientes sem entrega"]) {
        assert.ok(text.includes(needle), needle);
    }
    const settings = SETTINGS_HELP.flatMap((section) => section.items).join(" ");
    for (const needle of ["Tempo médio", "Função que faz", "Entra na conta", "Horas na semana", "% para entrega", "Trabalho fixo"]) assert.ok(settings.includes(needle), needle);
    const page = readFileSync(new URL("../../src/pages/OperationalManagement.tsx", import.meta.url), "utf8");
    assert.ok(page.includes('aria-label="Como ler este dashboard"'));
    assert.ok(page.includes('aria-label="O que significa cada campo"'));
    assert.ok(page.includes("não muda com o período"));
});

// Lista viva do campo (como o ClickUp devolve hoje).
const LIVE = [
    ["19ec5e42-984d-421c-aebc-d75621d3af1a", "Criação de anúncio"], ["0efc20be-43be-4640-b855-13560086e7ce", "Pesquisa de mercado"],
    ["c745a39e-825e-492b-842b-61543e5284b0", "Conversão"], ["d71bc76f-39b8-4b51-8b19-46a4f441910b", "Correção do robô"],
    ["cd1b1819-1163-43aa-9eae-727f8125a63d", "Publicidade"], ["4229d7f6-b729-4489-b347-88e79f05b5fe", "Precificação"],
    ["eb7d23c7-3684-4c4c-87cf-f686ff4d6d9f", "Promoção"], ["becc348a-71f1-4c80-be61-01b6d3c4c8bf", "Outro"],
    ["387c8c72-2af5-4b36-84b7-9723ea312f41", "Ajustes no anúncio"], ["43462913-c5a7-4fd5-a5ab-15fd880ddf55", "Gerar imagem"],
    ["30d899ad-3365-42e8-a912-712fdb7be58a", "Relatorio Semanal"],
].map(([id, name], orderindex) => ({ id, name, orderindex }));

test("bug do Promoção: read model compactado ({name, value: orderindex}) resolve pela lista viva", () => {
    // Forma real gravada no banco para "Facilitta E-Shop - Promoções" / "AJUSTE PROMO".
    const compact = { custom_fields: [{ name: "Link de referência" }, { name: "Tipo de entrega", value: 6 }] };
    assert.equal(deliveryOptionFromTaskData(compact), null); // sem a lista viva não dá para saber
    assert.equal(deliveryOptionFromTaskData(compact, LIVE), PROMO);
    assert.equal(deliveryOptionFromTaskData({ custom_fields: [{ name: "Tipo de entrega", value: 8 }] }, LIVE), "387c8c72-2af5-4b36-84b7-9723ea312f41"); // tipo novo
    assert.equal(deliveryOptionFromTaskData({ custom_fields: [{ name: "Tipo de entrega", value: 0 }] }, LIVE), AD); // orderindex 0 não é "vazio"
    // Formato novo do sync: id + option_id persistido.
    assert.equal(deliveryOptionFromTaskData({ custom_fields: [{ id: "29cf8521-5f59-49e1-955e-a0d246e2022a", name: "Tipo de entrega", value: 6, option_id: PROMO }] }), PROMO);
    assert.equal(deliveryOptionFromTaskData({ custom_fields: [{ name: "Tipo de entrega" }] }, LIVE), null);
    const clickup = readFileSync(new URL("../src/services/clickupService.ts", import.meta.url), "utf8");
    assert.ok(clickup.includes("if (option?.id) compact.option_id = String(option.id);"));
    const service = readFileSync(new URL("../src/services/operationalCapacityService.ts", import.meta.url), "utf8");
    assert.equal(service.includes("KNOWN_DELIVERY_OPTIONS"), false); // nunca lista fixa
});

import { isRecurringPattern, occurrencesInWindow, recurrenceBursts } from "../src/services/capacityRules";

test("recorrentes: tarefa aberta com rajadas (concluída + reaberta) em 3+ dias espaçados; cada dia = 1 ocorrência", () => {
    const at = (iso: string) => Date.parse(iso);
    // Eventos reais de "Revisão semanal de central de promoção" (86aj1wnh3).
    const events = ["2026-09-21T12:27:33Z", "2026-09-21T12:27:34Z", "2026-09-21T12:27:36Z", "2026-09-28T11:45:26Z", "2026-09-28T11:45:26.5Z",
        "2026-10-05T17:11:09Z", "2026-10-05T17:11:10Z", "2026-10-14T16:29:57Z", "2026-10-14T16:29:58Z", "2026-10-20T12:39:57Z", "2026-10-20T12:39:57.9Z"].map(at);
    assert.equal(recurrenceBursts(events).length, 5);
    assert.equal(recurrenceBursts([at("2026-10-01T10:00:00Z"), at("2026-10-03T10:00:00Z")]).length, 0); // mudanças manuais isoladas
    assert.equal(isRecurringPattern(events, true), true);
    assert.equal(isRecurringPattern(events, false), false); // concluída de vez não é recorrente
    // Anúncio com automação de status em 2 dias (falso positivo evitado).
    const adBursts = [at("2026-10-10T10:00:00Z"), at("2026-10-10T10:00:01Z"), at("2026-10-12T10:00:00Z"), at("2026-10-12T10:00:01Z")];
    assert.equal(isRecurringPattern(adBursts, true), false);
    const window = { windowStart: at("2026-09-25T03:00:00Z"), windowEnd: at("2026-10-25T03:00:00Z") };
    const recurring = occurrencesInWindow({ dateCreated: at("2026-06-15T12:00:00Z"), dueDate: at("2026-10-26T07:00:00Z"), open: true, statusEventTimes: events, ...window });
    assert.deepEqual(recurring, { weight: 4, recurring: true }); // 28/09, 05/10, 14/10, 20/10 (criada em junho não importa)
    const overdueCycle = occurrencesInWindow({ dateCreated: at("2026-06-15T12:00:00Z"), dueDate: at("2026-10-21T07:00:00Z"), open: true, statusEventTimes: events, ...window });
    assert.equal(overdueCycle.weight, 5); // + o ciclo atual aberto que venceu na janela
    assert.deepEqual(occurrencesInWindow({ dateCreated: at("2026-10-20T12:00:00Z"), dueDate: null, open: true, statusEventTimes: adBursts, ...window }), { weight: 1, recurring: false });
    assert.deepEqual(occurrencesInWindow({ dateCreated: at("2026-08-20T12:00:00Z"), dueDate: null, open: true, statusEventTimes: [], ...window }), { weight: 0, recurring: false });
});

test("comprometido do mês multiplica pelo número de ocorrências", () => {
    const weekly = { task: task("rec", { name: "Revisão semanal", deliveryOptionId: PROMO }), type: { typeId: AD, source: "campo" as const }, weight: 4 };
    const result = monthlyCapacity({ roles: ["Operador de contas"], members: MEMBERS, createdItems: [weekly], types: TYPES, fixed: [], clients: CLIENTS, now: NOW });
    assert.equal(result.roles[0].committedHours, 4 * 40 / 60);
});
