import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { isActiveAdmin as frontIsActiveAdmin, isAdminAllowedPath } from "../../src/lib/routeAccess";
import { isActiveAdmin as backIsActiveAdmin, requireAdmin } from "../src/middlewares/requireAdmin";

// Bug da homologação (456b809): o Layout mandava o admin de /gestao-operacional/* para /admin-dashboard.
test("Layout deixa o admin ficar em /gestao-operacional/* (não redireciona)", () => {
    assert.equal(isAdminAllowedPath("/gestao-operacional/dashboard"), true);
    assert.equal(isAdminAllowedPath("/gestao-operacional/configuracoes"), true);
    assert.equal(isAdminAllowedPath("/admin-dashboard"), true);
    assert.equal(isAdminAllowedPath("/controle-operacional/tarefas-internas"), false);
    assert.equal(isAdminAllowedPath("/gestao-operacional"), false);
    const layout = readFileSync(new URL("../../src/components/Layout.tsx", import.meta.url), "utf8");
    assert.ok(layout.includes("const isAdminAllowed = isAdminAllowedPath(currentPath);"));
});

/** Mesma tradução do authenticateUser: linha de user_roles → req.user.isActive. */
const backUser = (row: { role: string; is_active: boolean | null } | null) => ({
    id: "u", role: row?.role, isActive: row ? row.is_active !== false : false,
});

test("front e back usam a mesma regra de admin ativo (null = ativo, false = inativo)", () => {
    for (const [isActive, expected] of [[true, true], [null, true], [false, false]] as const) {
        assert.equal(frontIsActiveAdmin("admin", { is_active: isActive }), expected, `front ${isActive}`);
        assert.equal(backIsActiveAdmin(backUser({ role: "admin", is_active: isActive }) as any), expected, `back ${isActive}`);
    }
    for (const role of ["funcionario", "cliente", "cliente_saas", "aluno_white_label"]) {
        assert.equal(frontIsActiveAdmin(role, { is_active: true }), false, role);
        assert.equal(backIsActiveAdmin(backUser({ role, is_active: true }) as any), false, role);
    }
    assert.equal(frontIsActiveAdmin(null, null), false);
    assert.equal(backIsActiveAdmin(backUser(null) as any), false);
    const auth = readFileSync(new URL("../src/middlewares/authMiddleware.ts", import.meta.url), "utf8");
    assert.ok(auth.includes("isActive: roleData ? roleData.is_active !== false : false"));
});

test("admin com is_active null recebe 200 nos endpoints da Gestão operacional", () => {
    let status = 200; let passed = false;
    const res: any = { status(code: number) { status = code; return this; }, json() { return this; } };
    requireAdmin({ user: backUser({ role: "admin", is_active: null }) } as any, res, () => { passed = true; });
    assert.deepEqual({ status, passed }, { status: 200, passed: true });
});

test("erro/403 dos endpoints não tira o usuário da página", () => {
    const api = readFileSync(new URL("../../src/lib/api.ts", import.meta.url), "utf8");
    // Só 401 avisa sessão expirada; 403 vira erro exibido na própria tela.
    assert.ok(api.includes("if (response.status === 401) notifyExpiredSession();"));
    assert.equal(/status === 403[^\n]*(navigate|location)/.test(api), false);
    const page = readFileSync(new URL("../../src/pages/OperationalManagement.tsx", import.meta.url), "utf8");
    assert.equal(/navigate\(|window\.location/.test(page), false);
});

test("Financeiro, Jurídico e Marketing são seções próprias liberadas só por prefixo", () => {
    assert.equal(isAdminAllowedPath("/financeiro/dre"), true);
    assert.equal(isAdminAllowedPath("/juridico/renovacoes"), true);
    assert.equal(isAdminAllowedPath("/financeiro"), false);
    assert.equal(isAdminAllowedPath("/marketing/overview"), true);
    assert.equal(isAdminAllowedPath("/comercial/visao-geral"), true);
    assert.equal(isAdminAllowedPath("/marketing/ads"), true);
    assert.equal(isAdminAllowedPath("/marketing/instagram"), true);
    assert.equal(isAdminAllowedPath("/marketing"), false);
});

test("Meta e Configurações (fora do Financeiro) são liberadas por prefixo", () => {
    assert.equal(isAdminAllowedPath("/meta/visao-geral"), true);
    assert.equal(isAdminAllowedPath("/configuracoes/financeiro"), true);
    assert.equal(isAdminAllowedPath("/configuracoes/meta"), true);
    assert.equal(isAdminAllowedPath("/meta"), false);
});

test("acessos extras: Marketing, Comercial e Meta somam ao cargo (front e API)", async () => {
    const { hasSection, sectionOfPath } = await import("../../src/lib/routeAccess");
    const { hasSection: apiHas, cleanExtraAccess, isActiveAdmin } = await import("../src/middlewares/requireAdmin");
    assert.equal(sectionOfPath("/marketing/overview"), "marketing");
    assert.equal(sectionOfPath("/comercial/funil"), "comercial");
    assert.equal(sectionOfPath("/meta/visao-geral"), "meta");
    assert.equal(sectionOfPath("/financeiro/central"), null);
    assert.equal(hasSection("funcionario", { extra_access: ["meta"] }, "meta"), true);
    assert.equal(hasSection("funcionario", { extra_access: ["meta"] }, "marketing"), false);
    assert.equal(hasSection("funcionario", { extra_access: ["meta"], is_active: false }, "meta"), false);
    assert.equal(hasSection("admin", { is_active: true }, "comercial"), true);
    assert.equal(apiHas({ id: "1", role: "funcionario", isActive: true, extraAccess: ["comercial"] } as any, "comercial"), true);
    assert.equal(apiHas({ id: "1", role: "funcionario", isActive: true, extraAccess: [] } as any, "comercial"), false);
    assert.equal(apiHas({ id: "1", role: "funcionario", isActive: false, extraAccess: ["meta"] } as any, "meta"), false);
    assert.equal(isActiveAdmin({ id: "1", role: "funcionario", isActive: true, extraAccess: ["meta"] } as any), false);
    assert.deepEqual(cleanExtraAccess(["meta", "financeiro", "marketing"]), ["marketing", "meta"]);
    assert.deepEqual(cleanExtraAccess("meta"), []);
});

test("rotas de metas: configurações, time e Aprovar Tarefas só para admin", () => {
    const src = readFileSync(new URL("../src/routes/goalsRoutes.ts", import.meta.url), "utf8");
    for (const route of ['router.get("/settings", adminOnly', 'router.put("/settings/month/:month", adminOnly', 'router.delete("/settings/month/:month", adminOnly', 'router.put("/settings/stages", adminOnly',
        'router.get("/settings/team", adminOnly', 'router.put("/settings/team", adminOnly', 'router.get("/due-changes", adminOnly', 'router.post("/due-changes/:id/decision", adminOnly'])
        assert.ok(src.includes(route), route);
    assert.ok(src.includes("canSeeGoals((req as AuthenticatedRequest).user)"));
    assert.ok(src.includes("goalsViewOf(req.user)"));
});

test("cargo e acessos como caixas: cargo exclusivo, sem cargo = só áreas", async () => {
    const { toggleAccess, firstSectionHome } = await import("../../src/lib/routeAccess");
    // Funcionário + Meta → tira Funcionário → fica só com Meta
    assert.deepEqual(toggleAccess({ role: "funcionario", extra_access: ["meta"] }, "funcionario"), { role: "acessos", extra_access: ["meta"] });
    // Sem áreas não dá para tirar o cargo
    assert.ok("error" in toggleAccess({ role: "funcionario", extra_access: [] }, "funcionario"));
    // Só áreas: marca Marketing (ordem fixa) e não deixa ficar sem nenhuma
    assert.deepEqual(toggleAccess({ role: "acessos", extra_access: ["meta"] }, "marketing"), { role: "acessos", extra_access: ["marketing", "meta"] });
    assert.ok("error" in toggleAccess({ role: "acessos", extra_access: ["meta"] }, "meta"));
    // Marcar outro cargo troca o cargo e mantém as áreas; admin limpa as áreas
    assert.deepEqual(toggleAccess({ role: "acessos", extra_access: ["comercial"] }, "cliente"), { role: "cliente", extra_access: ["comercial"] });
    assert.deepEqual(toggleAccess({ role: "funcionario", extra_access: ["meta"] }, "admin"), { role: "admin", extra_access: [] });
    assert.ok("error" in toggleAccess({ role: "admin", extra_access: [] }, "meta"));
    assert.equal(firstSectionHome(["comercial", "meta"]), "/comercial/visao-geral");
    assert.equal(firstSectionHome(["meta"]), "/meta/visao-geral");
});

test("aba Meta: admin, funcionário e quem tem Meta, Marketing ou Comercial; cliente e inativo não", async () => {
    const { canSeeGoals } = await import("../../src/lib/routeAccess");
    assert.equal(canSeeGoals("admin", { is_active: true }), true);
    assert.equal(canSeeGoals("funcionario", { is_active: true, extra_access: [] }), true);
    assert.equal(canSeeGoals("acessos", { is_active: true, extra_access: ["marketing"] }), true);
    assert.equal(canSeeGoals("acessos", { is_active: true, extra_access: ["comercial"] }), true);
    assert.equal(canSeeGoals("cliente", { is_active: true, extra_access: [] }), false);
    assert.equal(canSeeGoals("funcionario", { is_active: false }), false);
});

test("servidor: cada um recebe só os blocos dele na aba Meta", async () => {
    const { canSeeGoals, goalsViewOf } = await import("../src/middlewares/requireAdmin");
    const func = { id: "1", email: "Vitor@x.com", role: "funcionario", isActive: true, extraAccess: [] as string[] };
    assert.equal(canSeeGoals(func), true);
    assert.deepEqual(goalsViewOf(func), { isAdmin: false, email: "vitor@x.com", finance: true, operational: true, marketing: false, comercial: false });
    const mkt = { id: "2", role: "acessos", isActive: true, extraAccess: ["marketing"] };
    assert.deepEqual({ ...goalsViewOf(mkt), email: undefined }, { isAdmin: false, email: undefined, finance: true, operational: false, marketing: true, comercial: false });
    assert.equal(canSeeGoals({ id: "3", role: "cliente", isActive: true, extraAccess: [] }), false);
    const admin = goalsViewOf({ id: "4", role: "admin", isActive: true, extraAccess: [] });
    assert.equal(admin.operational && admin.marketing && admin.comercial, true);
});
