import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { classificarProblema, dayStart, detalhar, INTERNO, legendaDe, notasDe, planejarPublicacao } from "../src/services/centralMarketingService";

// Descrições reais de cards (31/10/2026) com a legenda que o publicador_kaue.py (legenda_de) extrai de cada uma.
const reais: Array<{ id: string; desc: string; legendaPublicador: string; internoPublicador: boolean }> =
  JSON.parse(readFileSync(new URL("./helpers/central-legendas-reais.json", import.meta.url), "utf8"));
const task = (over: any = {}) => ({ id: "86abc123", name: "@kaue.fontana — 31/10 — Carrossel — Flex (10h)", status: { status: "aprovado" }, tags: [], due_date: String(dayStart("2026-10-31") + 10 * 3600_000), url: "u", attachments: [], ...over });

test("legenda: igual à do publicador do Mac em cards reais", () => {
  for (const c of reais) {
    assert.equal(legendaDe(c.desc), c.legendaPublicador, c.id);
    assert.equal(INTERNO.test(legendaDe(c.desc)), c.internoPublicador, c.id);
  }
});

test("legenda: cards reais que davam falso 'passa de 2.200' ficam abaixo do limite", () => {
  for (const c of reais) {
    const d = detalhar(task({ id: c.id, markdown_description: c.desc }));
    assert.ok(d.legenda.length <= 2200, `${c.id}: ${d.legenda.length}`);
    const p = planejarPublicacao(d, [{ url: "a.jpg", extension: "jpg" }]);
    assert.ok(!p.problemas.some((x) => /2\.200/.test(x)), c.id);
  }
});

test("legenda: instruções, fontes e notas para o Kaue vão para Notas, nunca para a legenda", () => {
  const desc = "Como aprovar: mude o status.\n\nLegenda pronta\nTexto que vai ao ar, com chamada no fim?\n#mercadolivre\n\n**Notas para o Kaue**\nconfirmar com o cliente\nFontes: SOP X";
  assert.equal(legendaDe(desc), "Texto que vai ao ar, com chamada no fim?\n#mercadolivre");
  const n = notasDe(desc);
  assert.ok(n.includes("Como aprovar") && n.includes("Notas para o Kaue") && n.includes("Fontes: SOP X"));
  assert.ok(!n.includes("Texto que vai ao ar"));
  // fim da legenda igual ao FIM_LEGENDA do publicador: título markdown, Obs:, verificador, ---
  assert.equal(legendaDe("Legenda pronta:\nA\n## Slides\nx"), "A");
  assert.equal(legendaDe("Legenda pronta\nA\nObs: interno"), "A");
  assert.equal(legendaDe("Legenda pronta\nA\nVerificador: ok"), "A");
  assert.equal(legendaDe("sem seção"), "");
  assert.equal(notasDe("sem seção"), "sem seção");
});

test("legenda: texto interno dentro da legenda vira problema (o publicador bloqueia)", () => {
  const d = detalhar(task({ markdown_description: "Legenda pronta\nUma legenda com mais de quarenta caracteres aqui. Material do direct do cliente.\n" }));
  const p = planejarPublicacao(d, [{ url: "a.jpg", extension: "jpg" }]);
  assert.ok(p.problemas.some((x) => /texto interno/.test(x)));
  assert.equal(classificarProblema(p.problemas.find((x) => /texto interno/.test(x))!).acao, "Tirar o texto interno da legenda");
});

test("formato: PNG não é problema (o publicador converte para JPEG); WEBP é", () => {
  const d = detalhar(task({ markdown_description: "Legenda pronta\nUma legenda com mais de quarenta caracteres, pronta?\n" }));
  const ok = planejarPublicacao(d, [{ url: "s1.png", extension: "png" }, { url: "s2.png", extension: "png" }]);
  assert.deepEqual(ok.problemas, []);
  assert.ok(ok.midias.every((m) => m.ok));
  const ruim = planejarPublicacao(d, [{ url: "s1.webp", extension: "webp" }]);
  assert.equal(ruim.problemas.length, 1);
  const c = classificarProblema(ruim.problemas[0]);
  assert.equal(c.onde, "card");
  assert.ok(!/só aceita JPEG/.test(c.correcao || ""));
});
