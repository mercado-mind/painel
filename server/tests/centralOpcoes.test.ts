import { test } from "node:test";
import assert from "node:assert/strict";
import { diretrizesAuto, escolherSugestoesV3d, SUGESTOES_V3D, type PostMetrica } from "../src/services/centralMarketingService";

const NOW = Date.parse("2026-11-06T15:00:00Z");
const post = (id: string, salvosMil: number, tipo: PostMetrica["tipo"] = "carrossel", dias = 3): PostMetrica =>
  ({ id, data: new Date(NOW - dias * 86_400_000).toISOString(), tipo, legenda: `Post ${id}`, link: "", thumb: null, alcance: 500, views: 0, salvos: Math.round(salvosMil / 2), compart: 0, coment: 0, curtidas: 0, salvosMil, enviosMil: 0 } as PostMetrica);

test("diretrizes: replicar o melhor, evitar o pior, variar o formato que mais se repetiu", () => {
  const posts = [post("a", 40), post("b", 10), post("c", 10), post("d", 10), post("e", 2, "carrossel", 10), post("f", 10, "reel"), post("g", 9, "reel"), post("h", 8, "reel")];
  const titulos = Array.from({ length: 8 }, (_, i) => `@kaue.fontana — 0${i + 1}/11 — ${i < 5 ? "Opinião tweet" : "Carrossel"} — Tema ${i} (12h)`);
  const d = diretrizesAuto(posts, titulos, NOW);
  assert.ok(d.some((x) => x.id === "rep:a" && x.tipo === "replicar"));
  assert.ok(d.some((x) => x.id === "evi:e" && x.tipo === "evitar"));
  assert.ok(d.some((x) => x.tipo === "variar" && /Opinião tweet/.test(x.texto)));
  assert.ok(d.every((x) => x.ativa));
  assert.match(d.find((x) => x.id === "rep:a")!.base, /500 pessoas alcançadas.*20 salvos/);
  assert.equal(d.find((x) => x.id === "rep:a")!.post?.salvos, 20);
});
test("diretrizes: amostra pequena não vira regra e post novo não vai para evitar", () => {
  const poucos = [post("a", 8), post("b", 2), post("c", 2), post("d", 2), post("e", 0.1, "carrossel", 2)];
  const d = diretrizesAuto(poucos, [], NOW);
  assert.ok(!d.some((x) => x.id === "rep:a")); // 4 salvos: abaixo do mínimo
  assert.ok(!d.some((x) => x.id === "evi:e")); // 2 dias: ainda não maturou
});
test("diretrizes: sem posts suficientes não inventa regra", () => {
  assert.deepEqual(diretrizesAuto([post("a", 40)], [], NOW), []);
});
test("sugestões 3D: 2 por dia, sem as tiradas, mudando no dia seguinte", () => {
  const hoje = escolherSugestoesV3d([], "2026-11-06"), amanha = escolherSugestoesV3d([], "2026-11-07");
  assert.equal(hoje.length, 2);
  assert.notDeepEqual(hoje.map((s) => s.id), amanha.map((s) => s.id));
  const fora = [hoje[0].id];
  assert.ok(!escolherSugestoesV3d(fora, "2026-11-06").some((s) => s.id === hoje[0].id));
  assert.deepEqual(escolherSugestoesV3d(SUGESTOES_V3D.map((s) => s.id), "2026-11-06"), []);
});
