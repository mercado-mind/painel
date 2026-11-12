import test from "node:test";
import assert from "node:assert/strict";
import { clientStepsOpen, costSheetFileError, mlOAuthForwardUrl, onboardingProgress } from "../src/services/onboardingStepsRules";

test("progresso: formulário conta 1 de 4; convite e 'envio depois' contam", () => {
    assert.deepEqual(onboardingProgress({ ml: false, invited: false, cost: false }), { done: 1, total: 4, complete: false });
    assert.deepEqual(onboardingProgress({ ml: true, invited: true, cost: false }), { done: 3, total: 4, complete: false });
    assert.equal(onboardingProgress({ ml: true, invited: true, cost: true }).complete, true);
});

test("planilha de custo: formatos, tamanho e arquivo vazio", () => {
    assert.equal(costSheetFileError({ originalname: "custos.xlsx", size: 1000 }), null);
    assert.equal(costSheetFileError({ originalname: "CUSTOS.CSV", size: 10 }), null);
    assert.equal(costSheetFileError({ originalname: "custos.pdf", size: 10 }), null);
    assert.match(String(costSheetFileError({ originalname: "foto.png", size: 10 })), /Excel/);
    assert.match(String(costSheetFileError({ originalname: "a.xlsx", size: 5 * 1024 * 1024 })), /4 MB/);
    assert.match(String(costSheetFileError({ originalname: "a.xlsx", size: 0 })), /vazio/);
});

test("retorno do ML de um onboarding da homologação é repassado só com state válido", () => {
    const st = "onb_" + "a1".repeat(18);
    assert.equal(mlOAuthForwardUrl(st, "TG-1", "https://homolog.example.app"), `https://homolog.example.app/api/auth/ml/callback?code=TG-1&state=${st}`);
    assert.equal(mlOAuthForwardUrl(st, "TG-1", "https://homolog.example.app/api/"), `https://homolog.example.app/api/auth/ml/callback?code=TG-1&state=${st}`);
    assert.equal(mlOAuthForwardUrl(st, "TG-1", undefined), null);
    assert.equal(mlOAuthForwardUrl(st, "TG-1", "http://homolog.example.app"), null);
    assert.equal(mlOAuthForwardUrl("onb_x", "TG-1", "https://h.app"), null);
    assert.equal(mlOAuthForwardUrl("2cea5b5d-cb19-44ff-a7f0-f4ab05a8fb88", "TG-1", "https://h.app"), null);
});

test("etapas abrem assim que o acesso do cliente existe, mesmo se o ClickUp falhar depois", () => {
    assert.equal(clientStepsOpen({ status: "completed", created_user_id: "u" }), true);
    assert.equal(clientStepsOpen({ status: "failed", created_user_id: "u", panel_created_at: "2026-11-06" }), true);
    assert.equal(clientStepsOpen({ status: "failed", created_user_id: "u", panel_created_at: null }), false);
    assert.equal(clientStepsOpen({ status: "failed", created_user_id: null }), false);
    assert.equal(clientStepsOpen({ status: "pending", created_user_id: null }), false);
    assert.equal(clientStepsOpen({ status: "cancelled", created_user_id: "u", panel_created_at: "x" }), false);
});

test("etapas extras somam ao total e ao progresso", () => {
    assert.deepEqual(onboardingProgress({ ml: true, invited: true, cost: true, extrasDone: 1, extrasTotal: 2 }), { done: 5, total: 6, complete: false });
    assert.equal(onboardingProgress({ ml: true, invited: true, cost: true, extrasDone: 2, extrasTotal: 2 }).complete, true);
    assert.equal(onboardingProgress({ ml: false, invited: false, cost: false, extrasDone: 5, extrasTotal: 1 }).done, 2);
});

test("status das listas do ClickUp: ordem do time, um 'open' e um 'closed' em cada lista", async () => {
    const { CLICKUP_LIST_STATUSES } = await import("../src/services/onboardingStepsRules");
    assert.deepEqual(CLICKUP_LIST_STATUSES.general.map((s) => s.status), ["demanda stand by", "iniciado", "em processo", "revisão", "solicitações", "concluido"]);
    assert.deepEqual(CLICKUP_LIST_STATUSES.advertising.map((s) => s.status), ["demanda stand by", "geração de imagem", "revisão", "criação de anúncio", "precificação", "promoção", "publicidade", "concluido"]);
    for (const list of Object.values(CLICKUP_LIST_STATUSES)) {
        assert.equal(list.filter((s) => s.type === "open").length, 1);
        assert.equal(list.filter((s) => s.type === "closed").length, 1);
        assert.equal(list[0].type, "open");
    }
});

test("etapa fixa inativa ou excluída não conta no progresso", () => {
    assert.deepEqual(onboardingProgress({ ml: true, invited: false, cost: false, enabled: { colaborador: false, custo: false } }), { done: 2, total: 2, complete: true });
    assert.deepEqual(onboardingProgress({ ml: false, invited: true, cost: true, enabled: { ml: false } }), { done: 3, total: 3, complete: true });
    // marcado como feito numa etapa desligada não soma
    assert.deepEqual(onboardingProgress({ ml: true, invited: true, cost: true, enabled: { custo: false }, extrasDone: 0, extrasTotal: 1 }), { done: 3, total: 4, complete: false });
});
