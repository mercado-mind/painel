import test from "node:test";
import assert from "node:assert/strict";
import { passosDa, proximoPasso, valoresDoPasso, PASSOS_TRILHA, type EstadoTrilha } from "../src/services/sdrTrilhas";
import { materialDaOrigem, materialIg } from "../src/services/sdrMateriaisIg";
import { filtrarSaida } from "../src/services/sdrIa";

const cfg = { dias: [1, 2, 3, 4, 5], janela: "10:00", fimEnvio: "20:00" };
// Segunda, 07/12/2026, 11:00 em Brasília.
const SEG = Date.parse("2026-12-07T11:00:00-03:00");
const brDia = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);

test("Instagram: roteiro próprio por trilha, quiz sem mudança", () => {
  assert.deepEqual(passosDa("comunidade", "instagram").map((p) => p.cod), ["G0", "C2", "C3", "C4", "C5", "GF"]);
  assert.deepEqual(passosDa("curso", "instagram").map((p) => p.cod), ["G0", "I2", "I3", "I4", "I5", "GF"]);
  assert.deepEqual(passosDa("publicidade", "instagram").map((p) => p.cod), ["G0D", "P1", "P2", "P3", "P5", "P7", "GF"]);
  assert.deepEqual(passosDa("comunidade").map((p) => p.cod), PASSOS_TRILHA.filter((p) => p.trilha === "comunidade").map((p) => p.cod));
  assert.ok(passosDa("curso", "instagram").every((p) => p.trilha === "curso"));
});

test("Instagram: D0 na hora, depois a cada 2 dias (nunca em dias seguidos antes da ação)", () => {
  const e: EstadoTrilha = { trilha: "comunidade", entrouEm: SEG, enviados: [], origem: "instagram" };
  const d0 = proximoPasso(e, cfg, SEG)!;
  assert.equal(d0.passo.cod, "G0");
  assert.equal(d0.em, SEG);
  const e1 = { ...e, enviados: [{ cod: "G0", at: new Date(SEG).toISOString(), modo: "real" as const }] };
  const c2 = proximoPasso(e1, cfg, SEG)!;
  assert.equal(c2.passo.cod, "C2");
  assert.equal(brDia(c2.em), "2026-12-09"); // quarta (D2), não terça
});

test("Instagram: variáveis do material vão no D0", () => {
  const g0 = passosDa("comunidade", "instagram")[0];
  const v = valoresDoPasso(g0, { nome: "Bianca Souza", faturamento: "Até R$ 10.000", ads: null, material: { nome: "o checklist do Flex", link: "https://ig-automacao-kaue.vercel.app/m/flex.pdf" } }, { aulaHora: "14h", aulaTema: "" });
  assert.deepEqual(v.valores, ["Bianca", "o checklist do Flex", "https://ig-automacao-kaue.vercel.app/m/flex.pdf"]);
  assert.equal(valoresDoPasso(g0, { nome: "Bia", faturamento: null, ads: null }, { aulaHora: "14h", aulaTema: "" }).falta, "material");
});

test("origem: só formulário de material conta como Instagram", async () => {
  assert.equal(materialDaOrigem("instagram-kaue-material-vilao"), "VILAO");
  assert.equal(materialDaOrigem("instagram-kaue-material-diagnostico"), null);
  assert.equal(materialDaOrigem("quiz"), null);
  const semRede = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
  assert.deepEqual(await materialIg("FLEX", semRede), { chave: "FLEX", nome: "o checklist do Flex", link: "https://ig-automacao-kaue.vercel.app/m/flex.pdf" });
});

test("IA pode mandar link de material, mas não outro link", () => {
  assert.equal(filtrarSaida("manda esse aqui que abre direto: https://ig-automacao-kaue.vercel.app/m/flex.pdf").ok, true);
  assert.equal(filtrarSaida("olha esse: https://exemplo.com/x.pdf").ok, false);
});
