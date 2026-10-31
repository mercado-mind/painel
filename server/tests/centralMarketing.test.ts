import assert from "node:assert/strict";
import test from "node:test";
import { etapaVideo, pedirRodada, proximoHorario, planejarPublicacao, trocasPendentes, alertas, aprovarCard, candidatosPago, dayStart, detalhar, mediana, porFormato, selo, trocarHorario, validar, estadoDe, formatoDe, listCards, toCard } from "../src/services/centralMarketingService";

const task = (over: any = {}) => ({ id: "86abc123", name: "@kaue.fontana — 31/10 — Carrossel — Flex: quando vale ativar (16h)", status: { status: "revisão" }, tags: [], due_date: String(dayStart("2026-10-31") + 16 * 3600_000), url: "https://app.clickup.com/t/86abc123", attachments: [], ...over });

test("central: lê formato, estado, título e horário do card", () => {
  const c = toCard(task({ tags: [{ name: "corrigido" }] }));
  assert.equal(c.formato, "carrossel");
  assert.equal(c.state, "revisao");
  assert.equal(c.title, "Flex: quando vale ativar");
  assert.equal(c.hour, "16h");
  assert.equal(c.day, "2026-10-31");
  assert.equal(c.corrigido, true);
  assert.equal(formatoDe("Cinema em cenas"), "reel");
  assert.equal(formatoDe("Opinião tweet"), "estatico");
  assert.equal(estadoDe("aprovado", ["programado"]), "programado");
  assert.equal(estadoDe("postado", []), "postado");
});

test("central: alertas de aprovação pendente, atraso e stories", () => {
  const now = dayStart("2026-10-31") + 16.5 * 3600_000;
  const cards0 = [toCard(task({ due_date: String(dayStart("2026-10-31") + 17 * 3600_000) }))];
  const cards = [cards0[0], toCard(task({ id: "86abc124", name: "@kaue.fontana — 31/10 — Opinião tweet — Atrasado (12h)", status: { status: "aprovado" }, due_date: String(dayStart("2026-10-31") + 12 * 3600_000) }))];
  const a = alertas(cards, { feed: 1, reels: 0, stories: 3, limite: { usado: 45, total: 50 }, erro: null }, now);
  assert.ok(a.some((x) => x.nivel === "critico" && x.texto.includes("aguarda sua aprovação")));
  assert.ok(a.some((x) => x.texto.includes("passou do horário")));
  assert.ok(a.some((x) => x.texto.includes("Poucos stories hoje: 3")));
  assert.ok(a.some((x) => x.texto.includes("parada(s) depois das 15h")));
  assert.ok(a.some((x) => x.texto.includes("Limite de publicação")));
  assert.equal(a[0].nivel, "critico");
});

test("central: aprovar só mexe em card da lista do Kaue", async () => {
  const calls: Array<[string, any]> = [];
  const fake = async (path: string, init: any = {}) => { calls.push([path, init]); return { list: { id: path.includes("outro") ? "1" : "901318391679" } }; };
  await aprovarCard("86abc123", fake as any);
  assert.equal(calls[1][1].method, "PUT");
  assert.deepEqual(JSON.parse(calls[1][1].body), { status: "aprovado" });
  await assert.rejects(aprovarCard("../x", fake as any));
});

test("central: pagina o ClickUp e ordena por horário", async () => {
  const fake = async () => ({ tasks: [task({ id: "86abc200", due_date: String(dayStart("2026-11-02") + 18 * 3600_000) }), task()] });
  const cards = await listCards("2026-10-27", 7, fake as any);
  assert.deepEqual(cards.map((c) => c.id), ["86abc123", "86abc200"]);
});

test("central: formatos e candidatos a impulsionar", () => {
  const now = Date.parse("2026-10-31T12:00:00Z");
  const p = (id: string, tipo: any, alcance: number, salvos: number, dias: number) => ({ id, data: new Date(now - dias * 86400000).toISOString(), tipo, legenda: id, link: "", thumb: null, alcance, views: 0, salvos, compart: 0, coment: 0, curtidas: 0, salvosMil: alcance ? Math.round(salvos / alcance * 10000) / 10 : 0, enviosMil: 0 });
  const posts = [p("a", "reel", 1000, 20, 2), p("b", "carrossel", 200, 4, 3), p("c", "carrossel", 50, 5, 1), p("d", "reel", 900, 1, 20)];
  const f = porFormato(posts as any);
  assert.equal(f[0].tipo, "reel");
  assert.equal(f[0].leitura, "acima");
  const c = candidatosPago(posts as any, now);
  assert.deepEqual(c.map((x) => x.id), ["a", "b"]);
});

test("central: validador, detalhe do card e troca de horário", async () => {
  const desc = "Funil: TOPO · Pilar: P3 Por dentro\nIntenção: mostrar a conta\n\nSlides\n1. Primeiro slide.\n2. Segundo slide.\n\nLegenda pronta\n\nVocê olha os números toda semana?\n\n#mercadolivre #ecommerce #marketplace #vendasonline #gestaoempresarial\n\nFontes: SOP";
  const d = detalhar(task({ markdown_description: desc, attachments: [{ extension: "png", title: "slide-02.png", url: "b" }, { extension: "png", title: "slide-01.png", url: "a" }] }));
  assert.equal(d.funil, "TOPO");
  assert.deepEqual(d.slides, ["Primeiro slide.", "Segundo slide."]);
  assert.deepEqual(d.imagens, ["a", "b"]);
  assert.ok(d.legenda.startsWith("Você olha"));
  const hash = d.checagens.find((c) => c.regra.startsWith("5 hashtags"))!;
  assert.equal(hash.ok, false);
  assert.match(hash.detalhe, /gestaoempresarial/);
  assert.equal(validar("Texto do dono da loja? #mercadolivre").find((c) => c.regra.includes("dono"))!.ok, false);
  const calls: any[] = [];
  const fake = async (path: string, init: any = {}) => { calls.push([path, init]); return { ...task(), list: { id: "901318391679" } }; };
  await trocarHorario("86abc123", "2026-11-02", 19, fake as any);
  const body = JSON.parse(calls.at(-1)[1].body);
  assert.equal(body.name, "@kaue.fontana — 02/11 — Carrossel — Flex: quando vale ativar (19h)");
  assert.equal(body.due_date, dayStart("2026-11-02") + 19 * 3600_000);
  assert.equal(mediana([1, 9, 3]), 3);
  assert.equal(selo(14, 10), "replicar");
  assert.equal(selo(6, 10), "parar");
});

test("central: etapas de vídeo, coringa e plano do publicador", () => {
  const reel = (over: any) => toCard(task({ name: "@kaue.fontana — 31/10 — Reel — Bastidor (14h)", ...over }));
  assert.equal(etapaVideo(reel({ tags: [{ name: "gravado" }] })), "gravado");
  assert.equal(etapaVideo(reel({ tags: [{ name: "pronto-kaue" }] })), "kaue");
  assert.equal(etapaVideo(reel({ status: { status: "aprovado" }, tags: [{ name: "programado" }] })), "agendado");
  const now = dayStart("2026-10-31") + 15.6 * 3600_000;
  const alvo = toCard(task());
  const coringa = toCard(task({ id: "86cor001", name: "@kaue.fontana — 01/01 — Carrossel — Coringa perene (10h)", status: { status: "aprovado" }, tags: [{ name: "coringa" }] }));
  const t = trocasPendentes([alvo], [coringa], now);
  assert.equal(t.length, 1);
  assert.equal(t[0].coringa?.id, "86cor001");
  const d = detalhar(task({ status: { status: "aprovado" }, markdown_description: "Legenda pronta\n\nUma legenda com mais de quarenta caracteres, pronta para sair?\n\nFontes: x" }));
  const p = planejarPublicacao(d, [{ url: "a.png", extension: "png" }, { url: "b.jpg", extension: "jpg" }]);
  assert.equal(p.tipo, "CAROUSEL");
  assert.equal(p.modo, "simulação");
  assert.ok(p.problemas.some((x) => x.includes("não aceita")));
});

test("central: horário dos aprovados segue a grade e pula ocupados", () => {
  const c = toCard(task({ status: { status: "aprovado" }, due_date: null }));
  const h = proximoHorario(c, new Set(["2026-11-01:10"]), "2026-10-31");
  assert.deepEqual(h, { dia: "2026-11-02", hora: 10 });
  assert.equal(proximoHorario(toCard(task({ name: "@kaue.fontana — 31/10 — Story — x" })), new Set(), "2026-10-31"), null);
});

test("central: rodada não duplica pedido em curso e respeita 10 min", async () => {
  const now = Date.parse("2026-10-31T15:00:00Z");
  const em = { id: "r1", name: "[Rodada] 31/10 11:55", tags: [{ name: "rodada" }, { name: "rodada-andamento" }], date_created: String(now - 5 * 60_000) };
  const r = await pedirRodada("x", (async () => ({ tasks: [em] })) as any, now);
  assert.equal(r.nova, false);
  const pronta = { ...em, tags: [{ name: "rodada" }, { name: "rodada-pronta" }] };
  await assert.rejects(pedirRodada("x", (async () => ({ tasks: [pronta] })) as any, now));
  const posts: any[] = [];
  const r2 = await pedirRodada("x", (async (p: string, i: any = {}) => { if (i.method === "POST") { posts.push(JSON.parse(i.body)); return { id: "r2" }; } return { tasks: [{ ...pronta, date_created: String(now - 3600_000) }] }; }) as any, now);
  assert.equal(r2.nova, true);
  assert.deepEqual(posts[0].tags, ["rodada", "rodada-pedido"]);
  assert.equal(r2.rodada.nome, "[Rodada] 31/10 12:00");
});
