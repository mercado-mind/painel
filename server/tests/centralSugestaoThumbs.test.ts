import assert from "node:assert/strict";
import test from "node:test";
import { alcancePorDiaDosPosts, classificarProblema, pedirSugestao, pontosSugestao, primeiraImagem, thumbDoCard, toSugestao, SUG_CABECALHO } from "../src/services/centralMarketingService";

test("publicação: cada problema diz se é do card (com correção pronta) ou do publicador", () => {
  const semImg = classificarProblema("Card sem imagem ou vídeo anexado.");
  assert.equal(semImg.onde, "card");
  assert.ok(semImg.correcao?.includes("anexar"));
  assert.equal(classificarProblema("Há mídia em formato que a Meta não aceita.").onde, "card");
  assert.equal(classificarProblema("Sem legenda pronta no card.").onde, "card");
  assert.equal(classificarProblema("Legenda bloqueada: texto interno na legenda").onde, "card");
  assert.equal(classificarProblema("O card não está aprovado.").correcao, null);
  const outro = classificarProblema("ClickUp respondeu 500.");
  assert.equal(outro.onde, "publicador");
  assert.equal(outro.correcao, null);
});

test("miniatura: 1ª imagem pela ordem do título, preferindo o thumbnail do ClickUp", async () => {
  const t = { list: { id: "901318391679" }, attachments: [
    { extension: "mp4", title: "0.mp4", url: "v" },
    { extension: "png", title: "slide 10.png", url: "u10", thumbnail_medium: "t10" },
    { extension: "png", title: "slide 2.png", url: "u2", thumbnail_medium: "t2" },
  ] };
  assert.equal(primeiraImagem(t), "t2");
  assert.equal(primeiraImagem({ attachments: [] }), null);
  let chamadas = 0;
  const f = async () => { chamadas++; return t; };
  assert.equal(await thumbDoCard("86thumb01", f as any), "t2");
  assert.equal(await thumbDoCard("86thumb01", f as any), "t2");
  assert.equal(chamadas, 1, "segunda leitura vem do cache");
  await assert.rejects(thumbDoCard("../x", f as any));
  await assert.rejects(thumbDoCard("86outra01", (async () => ({ list: { id: "1" }, attachments: [] })) as any), /não é da lista/);
});

test("aprender: gráfico tem plano B somando o alcance dos posts por dia", () => {
  const p = (data: string, alcance: number) => ({ id: data, data, tipo: "foto", legenda: "", link: "", thumb: null, alcance, views: 0, salvos: 0, compart: 0, coment: 0, curtidas: 0, salvosMil: 0, enviosMil: 0 }) as any;
  assert.deepEqual(alcancePorDiaDosPosts([p("2026-10-30T15:00:00Z", 100), p("2026-10-29T15:00:00Z", 50), p("2026-10-30T20:00:00Z", 10)]),
    [{ dia: "2026-10-29", alcance: 50 }, { dia: "2026-10-30", alcance: 110 }]);
});

test("sugestão: estado pelas etiquetas, texto só quando pronta, nome fora do padrão é ignorado", () => {
  const base = { id: "s1", name: "[Sugestão] 86abc123", date_created: "10" };
  assert.equal(toSugestao({ ...base, tags: [{ name: "sugestao" }, { name: "sugestao-pedido" }] })?.estado, "pedido");
  const pronta = toSugestao({ ...base, tags: [{ name: "sugestao-pronta" }], description: `${SUG_CABECALHO}\n\nTroque a hashtag.` });
  assert.equal(pronta?.estado, "pronta");
  assert.equal(pronta?.texto, "Troque a hashtag.");
  assert.match(toSugestao({ ...base, tags: [{ name: "sugestao-erro" }], description: "stack trace" })!.texto, /Tente de novo/);
  assert.equal(toSugestao({ ...base, name: "[Sugestão] 86abc123; rm -rf" }), null);
  assert.deepEqual(pontosSugestao(["a\nb", "", 3, "x".repeat(400)]), ["a b", "3", "x".repeat(300)]);
  assert.deepEqual(pontosSugestao("não é lista"), []);
});

test("sugestão: cria o pedido na Central — Sistema e não duplica enquanto gera", async () => {
  const card = { id: "86abc123", name: "@kaue.fontana — 31/10 — Carrossel — Tema (10h)", list: { id: "901318391679" }, status: { status: "revisão" }, tags: [], attachments: [], description: "" };
  const criadas: any[] = [];
  let existentes: any[] = [];
  const f = async (path: string, init: any = {}) => {
    if (path.startsWith("/task/86abc123")) return card;
    if (path.startsWith("/list/1400480000009940/task?")) return { tasks: existentes };
    if (path === "/list/1400480000009940/task" && init.method === "POST") { const b = JSON.parse(init.body); criadas.push(b); return { id: "nova", date_created: "1000" }; }
    throw new Error(path);
  };
  const r = await pedirSugestao("86abc123", ["5 hashtags: tem 6"], "kaue@x", f as any, 2000);
  assert.equal(r.nova, true);
  assert.equal(criadas[0].name, "[Sugestão] 86abc123");
  assert.deepEqual(criadas[0].tags, ["sugestao", "sugestao-pedido"]);
  assert.match(criadas[0].description, /- 5 hashtags: tem 6/);
  existentes = [{ id: "nova", name: "[Sugestão] 86abc123", date_created: "1000", tags: [{ name: "sugestao-andamento" }] }];
  const r2 = await pedirSugestao("86abc123", [], "kaue@x", f as any, 5000);
  assert.equal(r2.nova, false);
  assert.equal(criadas.length, 1);
});
