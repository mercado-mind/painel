import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FIXED_STEPS, orderIsValid, sanitizeOnboardingStep, withFixedSteps } from "../src/services/kbOnboardingRules";

test("etapa: título e passos obrigatórios; vídeo só de YouTube, Loom, Vimeo ou Drive", () => {
    const ok = sanitizeOnboardingStep({ title: " Ativar o Flex ", description: "x", steps: ["Abra", "", " Ative "], videoUrl: "https://youtu.be/abcdefghijk" });
    assert.deepEqual(ok.errors, []);
    assert.deepEqual(ok.value.steps, ["Abra", "Ative"]);
    assert.equal(ok.value.title, "Ativar o Flex");
    assert.ok(sanitizeOnboardingStep({ title: "", steps: [] }).errors.length === 2);
    assert.match(sanitizeOnboardingStep({ title: "A", steps: ["b"], videoUrl: "https://exemplo.com/v" }).errors.join(), /YouTube/);
    assert.equal(sanitizeOnboardingStep({ title: "A", steps: ["b"], videoUrl: "" }).value.videoUrl, null);
});

test("ordem: só uma permutação exata das etapas", () => {
    assert.equal(orderIsValid(["a", "b", "c"], ["c", "a", "b"]), true);
    assert.equal(orderIsValid(["a", "b", "c"], ["a", "b"]), false);
    assert.equal(orderIsValid(["a", "b"], ["a", "x"]), false);
    assert.equal(orderIsValid(["a"], "a"), false);
});

test("as 3 etapas fixas sempre aparecem", () => {
    const rows = withFixedSteps([{ kind: "extra" as const, title: "Flex" }, { kind: "ml" as const, title: "ML" }], (kind) => ({ kind, title: DEFAULT_FIXED_STEPS[kind].title }));
    assert.deepEqual(rows.map((r) => r.kind), ["extra", "ml", "colaborador", "custo"]);
});

test("botões da etapa: padrão, link, arquivo e regras da planilha de custo", async () => {
    const { stepSettings, stepSettingsErrors, DEFAULT_SETTINGS } = await import("../src/services/kbOnboardingRules");
    assert.deepEqual(stepSettings("custo", {}), DEFAULT_SETTINGS.custo);
    assert.equal(stepSettings("custo", { resource: { mode: "nenhum" } }).resource.mode, "nenhum");
    assert.equal(stepSettings("extra", { resource: { mode: "padrao" } }).resource.mode, "nenhum");
    const link = stepSettings("extra", { buttonLabel: " Pronto ", resource: { mode: "link", label: "Ver tutorial", url: "https://exemplo.com/x" } });
    assert.equal(link.buttonLabel, "Pronto");
    assert.equal(link.resource.url, "https://exemplo.com/x");
    assert.equal(stepSettings("extra", { resource: { mode: "link", url: "http://inseguro" } }).resource.mode, "nenhum");
    const file = stepSettings("custo", { resource: { mode: "arquivo", filePath: "kb/arquivos/0f8fad5b-d9cb-469f-a165-70867728950e.xlsx", fileName: "modelo.xlsx" } });
    assert.equal(file.resource.fileName, "modelo.xlsx");
    assert.equal(stepSettings("custo", { resource: { mode: "arquivo", filePath: "../outro.xlsx" } }).resource.mode, "padrao");
    assert.equal(stepSettings("custo", { allowUpload: false, allowLink: false }).allowUpload, true);
    assert.equal(stepSettingsErrors("custo", { allowUpload: false, allowLink: false }).length, 1);
    assert.equal(stepSettingsErrors("extra", { resource: { mode: "link", url: "ftp://x" } }).length, 1);
    assert.equal(stepSettingsErrors("extra", { resource: { mode: "arquivo" } }).length, 1);
});
