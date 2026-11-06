import test from "node:test";
import assert from "node:assert/strict";
import { costSheetFileError, onboardingProgress } from "../src/services/onboardingStepsRules";
import { sanitizeContent } from "../src/services/kbRules";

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
    assert.match(String(costSheetFileError({ originalname: "a.xlsx", size: 21 * 1024 * 1024 })), /20 MB/);
    assert.match(String(costSheetFileError({ originalname: "a.xlsx", size: 0 })), /vazio/);
});

test("processo da Base de Conhecimento ligado a uma etapa do onboarding", () => {
    assert.equal(sanitizeContent({ onboardingStep: "colaborador" }).content.onboardingStep, "colaborador");
    assert.equal(sanitizeContent({ onboardingStep: "outra" }).content.onboardingStep, null);
    assert.equal(sanitizeContent({}).content.onboardingStep, null);
});
