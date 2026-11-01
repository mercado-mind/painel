import assert from "node:assert/strict";
import test from "node:test";
import { idCardValido, toCard, cardDetalhe, storiesDoDia, lerConfigCoringa, configCoringa, salvarConfigCoringa, etapaVideo, pedirRodada, proximoHorario, planejarPublicacao, trocasPendentes, alertas, aprovarCard, candidatosPago, dayStart, detalhar, mediana, porFormato, selo, trocarHorario, validar, estadoDe, formatoDe, listCards, toCard, tipoStory, storiesDoDia } from "../src/services/centralMarketingService";

const task = (over: any = {}) => ({ id: "86abc123", name: "@kaue.fontana — 31/10 — Carrossel — Flex: quando vale ativar (16h)", status: { status: "revisão" }, tags: [], due_date: String(dayStart("2026-10-31") + 16 * 3600_000), url: "https://app.clickup.com/t/86abc123", attachments: [], ...over });

test("central: lê formato, estado, título e horário do card", () => {
  const c = toCard(task({ tags: [{ name: "corrigido" }] }));
  assert.equal(c.formato, "carrossel");
  assert.equal(c.state, "revisao");
  assert.equal(c.title, "Flex: quando vale ativar");
  assert.equal(c.hour, "16h");
  assert.equal(c.day, "2026-10-31");
  assert.equal(c.corrigido, true);
  assert.equal(formatoDe("Cinema em cenas"), "carrossel");
  assert.equal(formatoDe("Opinião tweet"), "estatico");
  assert.equal(estadoDe("aprovado", ["programado"]), "programado");
  assert.equal(estadoDe("postado", []), "postado");
});

test("central: aprovado no horário futuro não gera aviso", () => {
  const now = dayStart("2026-10-31") + 16.5 * 3600_000;
  const cards = [toCard(task({ status: { status: "aprovado" }, due_date: String(dayStart("2026-10-31") + 17 * 3600_000) }))];
  const a = alertas(cards, { feed: 3, reels: 1, stories: 10, limite: { usado: 1, total: 50 }, erro: null }, now);
  assert.ok(!a.some((x) => x.texto.includes(cards[0].title)));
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
  assert.equal(etapaVideo(reel({ tags: [{ name: "gravado" }] })), "editor");
  assert.equal(etapaVideo(reel({ tags: [{ name: "pronto-kaue" }] })), "pronto");
  assert.equal(etapaVideo(reel({ status: { status: "aprovado" }, tags: [{ name: "programado" }] })), "aprovado");
  const now = dayStart("2026-10-31") + 15.6 * 3600_000;
  const alvo = toCard(task());
  const coringa = toCard(task({ id: "86cor001", name: "@kaue.fontana — 01/01 — Carrossel — Coringa perene (10h)", status: { status: "aprovado" }, tags: [{ name: "coringa" }] }));
  const t = trocasPendentes([alvo], [coringa], now);
  assert.equal(t.length, 1);
  assert.equal(t[0].coringa?.id, "86cor001");
  const d = detalhar(task({ status: { status: "aprovado" }, markdown_description: "Legenda pronta\n\nUma legenda com mais de quarenta caracteres, pronta para sair?\n\nFontes: x" }));
  const p = planejarPublicacao(d, [{ url: "a.png", extension: "png" }, { url: "b.jpg", extension: "jpg" }]);
  assert.equal(p.tipo, "CAROUSEL");
  assert.equal(p.modo, "real");
  assert.ok(!p.problemas.some((x) => /formato/.test(x)), "PNG é convertido pelo publicador");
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

test("central hoje: semáforo por meta, caixinha só nos dias certos e próximo post", async () => {
  const { sinalMeta, semaforoHoje, proximoPost, temCaixinha } = await import("../src/services/centralMarketingService");
  const h = (hora: number) => dayStart("2026-10-31") + hora * 3600_000;
  assert.equal(sinalMeta(4, 4, h(10)), "verde");
  assert.equal(sinalMeta(0, 4, h(16)), "amarelo");
  assert.equal(sinalMeta(1, 4, h(9)), "cinza");
  assert.equal(sinalMeta(3, 4, h(22.5)), "vermelho");
  assert.equal(sinalMeta(null, 4, h(12)), "cinza");
  assert.equal(temCaixinha("2026-10-31"), true); // sábado
  assert.equal(temCaixinha("2026-10-28"), false); // quarta
  const cx = toCard(task({ id: "86cx0001", status: { status: "postado" }, tags: [{ name: "caixinha" }] }));
  const s = semaforoHoje({ feed: 4, reels: 0, stories: 2, limite: null, erro: null }, [cx], h(20));
  assert.deepEqual(s.map((x) => [x.chave, x.sinal]), [["feed", "verde"], ["reels", "amarelo"], ["stories", "amarelo"], ["caixinha", "verde"]]);
  assert.equal(semaforoHoje({ feed: 0, reels: 0, stories: 0, limite: null, erro: null }, [], dayStart("2026-10-28") + 12 * 3600_000).length, 3);
  const p = proximoPost([toCard(task())], h(15));
  assert.equal(p?.alerta, true);
  assert.equal(p?.minutos, 60);
  assert.equal(proximoPost([toCard(task({ status: { status: "aprovado" } }))], h(10))?.alerta, false);
});

test("central hoje: indicadores por semana e stories do resumo (sem inventar)", async () => {
  const { indicadoresDias, indicadoresSemanas, storiesDoResumo, storiesHistorico, diasDesde, segundaDe } = await import("../src/services/centralMarketingService");
  assert.equal(segundaDe("2026-10-31"), "2026-10-26");
  assert.equal(storiesDoResumo("Fato: hoje saíram 2 de 4 no feed, 1 de 2 reels e 7 de 10 stories."), 7);
  assert.equal(storiesDoResumo("Sem número"), null);
  const calls: any[] = [];
  const fake = async (path: string, init: any = {}) => { calls.push([path, init]); return { tasks: [{ name: "Resumo do dia 2026-10-27", markdown_description: "Stories: 12" }, { name: "Resumo do dia 2026-10-28", markdown_description: "nada" }] }; };
  const hist = await storiesHistorico(fake as any);
  assert.deepEqual(hist, { "2026-10-27": 12 });
  assert.ok(calls.every(([, i]) => !i.method));
  const post = (dia: string, tipo: string) => ({ id: dia + tipo, data: `${dia}T15:00:00Z`, tipo, legenda: "", link: "", thumb: null, alcance: 0, views: 0, salvos: 0, compart: 0, coment: 0, curtidas: 0, salvosMil: 0, enviosMil: 0 });
  const posts = [...["c", "c", "c", "c"].map(() => post("2026-10-26", "carrossel")), post("2026-10-26", "reel"), post("2026-10-26", "reel"), post("2026-10-27", "foto")];
  const cards = [toCard(task({ due_date: String(dayStart("2026-10-26") + 10 * 3600_000), status: { status: "postado" }, tags: [{ name: "caixinha" }] })), toCard(task({ id: "86x2", due_date: String(dayStart("2026-10-28") + 10 * 3600_000) }))];
  const dias = indicadoresDias(diasDesde("2026-10-26", 7), cards, posts as any, hist);
  assert.equal(dias[0].cumprido, true);
  assert.equal(dias[1].stories, 12);
  assert.equal(dias[2].stories, null);
  assert.equal(dias[2].previstos, 1);
  const [sem] = indicadoresSemanas(dias);
  assert.equal(sem.semPost, 5);
  assert.deepEqual(sem.abaixo, { feed: 6, reels: 6, stories: 0, caixinha: 3 });
  assert.equal(sem.diasCaixinha, 4);
  assert.equal(indicadoresSemanas(indicadoresDias(["2026-10-30"], [], [], {}))[0].abaixo.stories, null);
});

test("central: stories do dia em ordem, com tipo, vídeo e contagem contra a meta", () => {
  const d0 = dayStart("2026-10-31");
  const cards = [
    toCard(task({ id: "s2", name: "@kaue.fontana — 31/10 — Story caixinha — Pergunte sobre Full (12h)", status: { status: "aprovado" }, due_date: String(d0 + 12 * 3600_000) })),
    toCard(task({ id: "s1", name: "@kaue.fontana — 31/10 — Story bastidor — Escritório cedo (08h)", status: { status: "revisão" }, due_date: String(d0 + 8 * 3600_000), attachments: [{ extension: "mp4", url: "https://x/v.mp4" }] })),
    toCard(task({ id: "s3", name: "@kaue.fontana — 31/10 — Story — Notícia do ML (15h)", status: { status: "stand-by" }, due_date: String(d0 + 15 * 3600_000) })),
    toCard(task()),
  ];
  const r = storiesDoDia(cards);
  assert.deepEqual(r.stories.map((c) => c.id), ["s1", "s2", "s3"]);
  assert.equal(r.meta, 10);
  assert.equal(r.previstos, 2);
  assert.equal(r.aprovados, 1);
  assert.equal(r.revisao, 1);
  assert.equal(r.stories[0].tipoStory, "Bastidor");
  assert.equal(r.stories[0].video, "https://x/v.mp4");
  assert.equal(r.stories[1].tipoStory, "Caixinha");
  assert.equal(r.stories[2].tipoStory, "Notícia");
  assert.equal(tipoStory("Story — sequência do dia"), "Narrativa");
  assert.equal(cards[3].tipoStory, null);
});

// ---- Fila da aba Aprovar ----
import { classificar, montarFila, ordenarFila, resumoCorrecao, resumosCorrecao, urgenciaDe, tipoFila, limparCacheComentarios } from "../src/services/centralMarketingService";
const PED = (d: number, t = "troca a foto") => ({ id: `p${d}`, date: String(d), comment_text: `Correção pedida pela Central de Marketing (kaue): ${t}`, user: { username: "kaue" } });
const RESP = (d: number, t = "Ajuste aplicado: foto trocada") => ({ id: `r${d}`, date: String(d), comment_text: t, user: { username: "bot" } });

test("fila: classifica para aprovar / corrigido / aguardando / agendado / publicado", () => {
  const now = dayStart("2026-10-31") + 9 * 3600_000;
  const rev = toCard(task());
  assert.equal(classificar(rev, undefined, now), "aprovar");
  assert.equal(classificar(rev, resumoCorrecao([]), now), "aprovar");
  assert.equal(classificar(rev, resumoCorrecao([PED(1)]), now), "aguardando");
  const corr = resumoCorrecao([PED(1), RESP(2)]);
  assert.equal(classificar(rev, corr, now), "corrigidos");
  assert.equal(corr.correcoes, 1);
  assert.equal(corr.ultimoPedido, "troca a foto");
  assert.match(corr.ultimaResposta || "", /foto trocada/);
  assert.equal(classificar(rev, resumoCorrecao([PED(1), RESP(2), PED(3, "agora o título")]), now), "aguardando");
  assert.equal(classificar(rev, resumoCorrecao([PED(1), RESP(2), { id: "s", date: "4", comment_text: "Programado no publicador" }]), now), "corrigidos");
  const apr = toCard(task({ status: { status: "aprovado" } }));
  assert.equal(classificar(apr, undefined, now), "agendados");
  assert.equal(classificar(apr, undefined, dayStart("2026-10-31") + 17 * 3600_000), null);
  const post = toCard(task({ status: { status: "postado" } }));
  assert.equal(classificar(post, undefined, now), "publicados");
  assert.equal(classificar(post, undefined, now + 10 * 86_400_000), null);
  assert.equal(classificar(toCard(task({ status: { status: "stand-by" } })), undefined, now), null);
});

test("fila: urgência, tipo e ordenação por quem vence primeiro", () => {
  const now = dayStart("2026-10-31") + 15 * 3600_000;
  assert.equal(urgenciaDe(now - 60_000, now).urgencia, "atrasado");
  assert.equal(urgenciaDe(now + 60 * 60_000, now).urgencia, "vermelho");
  assert.equal(urgenciaDe(now + 5 * 3600_000, now).urgencia, "amarelo");
  assert.equal(urgenciaDe(now + 30 * 3600_000, now).urgencia, "normal");
  const mk = (id: string, h: number, extra: any = {}) => toCard(task({ id, due_date: String(dayStart("2026-10-31") + h * 3600_000), ...extra }));
  const cx = mk("86cx0001", 20, { name: "@kaue.fontana — 31/10 — Story caixinha — Pergunta (20h)" });
  assert.equal(tipoFila(cx), "caixinhas");
  assert.equal(tipoFila(mk("86re0001", 18, { name: "@kaue.fontana — 31/10 — Reels — X (18h)" })), "reels");
  const cards = [mk("86aaa001", 40), mk("86aaa002", 16), mk("86aaa003", 12), cx,
    mk("86aaa004", 10, { status: { status: "postado" } }), mk("86aaa005", -20, { status: { status: "postado" } })];
  const { itens, contagens } = montarFila(cards, new Map(), now);
  const ap = itens.filter((i) => i.fila === "aprovar").map((i) => i.id);
  assert.deepEqual(ap, ["86aaa003", "86aaa002", "86cx0001", "86aaa001"]);
  assert.equal(itens.find((i) => i.id === "86aaa003")?.urgencia, "atrasado");
  assert.equal(itens.find((i) => i.id === "86aaa002")?.urgencia, "vermelho");
  assert.deepEqual(itens.filter((i) => i.fila === "publicados").map((i) => i.id), ["86aaa004", "86aaa005"]);
  assert.equal(contagens.aprovar.feed, 3);
  assert.equal(contagens.aprovar.caixinhas, 1);
  assert.equal(ordenarFila([]).length, 0);
});

test("fila: comentários em lote com cache por versão do card", async () => {
  limparCacheComentarios();
  let chamadas = 0;
  const f = async () => { chamadas++; return { comments: [PED(1), RESP(2)] }; };
  const cards = [toCard(task({ date_updated: "5" })), toCard(task({ id: "86abc999", date_updated: "5" }))];
  const r = await resumosCorrecao(cards, f as any);
  assert.equal(r.get("86abc123")?.correcoes, 1);
  await resumosCorrecao(cards, f as any);
  assert.equal(chamadas, 2);
  await resumosCorrecao([toCard(task({ date_updated: "6" }))], f as any);
  assert.equal(chamadas, 3);
});

test("fila: teto de leituras de comentários e caixinhas só com o chip ligado", async () => {
  limparCacheComentarios();
  const now = dayStart("2026-10-31") + 9 * 3600_000;
  const lidos: string[] = [];
  const f = async (path: string) => { lidos.push(path.split("/")[2]); return { comments: [] }; };
  const cards = [10, 30, 20].map((h, k) => toCard(task({ id: `86lim00${k}`, due_date: String(dayStart("2026-11-01") + h * 3600_000) })));
  const r = await resumosCorrecao(cards, f as any, 4, 2);
  assert.deepEqual([...r.keys()].sort(), ["86lim000", "86lim002"]);
  const { itens } = montarFila(cards, r, now);
  assert.equal(itens.find((i) => i.id === "86lim001")?.semHistorico, "carregando");
  await resumosCorrecao(cards, f as any, 4, 2);
  assert.deepEqual(lidos, ["86lim000", "86lim002", "86lim001"]);
  const cx = toCard(task({ id: "86cx0009", name: "@kaue.fontana — 02/11 — Story caixinha — P (20h)" }));
  const sem = montarFila([cx], new Map(), now, false);
  assert.equal(sem.itens[0].semHistorico, "desligado");
  assert.equal(sem.contagens.aprovar.feed, 0);
  assert.equal(montarFila([cx], new Map(), now, true).itens[0].semHistorico, "carregando");
});

// ---- Lote do Kaue, 01/11 ----
test("id de card: legado e uuid passam; caminho malicioso não", () => {
  assert.ok(idCardValido("17tqamf0w5y")); assert.ok(idCardValido("86abc123"));
  assert.ok(idCardValido("6b577389-e384-4f31-8f21-b0d9a17d68e8"));
  for (const r of ["../x", "abc", "a?b=1cde", "6b577389-e384-4f31-8f21-b0d9a17d68e", ""]) assert.equal(idCardValido(r), false);
});
test("cardDetalhe abre card uuid com vídeo", async () => {
  const id = "6b577389-e384-4f31-8f21-b0d9a17d68e8";
  const d = await cardDetalhe(id, (async () => ({ id, name: "@kaue.fontana — 02/11 — Reel — Lousa", status: { status: "revisão" }, tags: [], list: { id: "901318391679" }, attachments: [{ title: "r.mp4", extension: "mp4", url: "https://x/r.mp4?token=1" }] })) as any);
  assert.equal(d.formato, "reel"); assert.deepEqual(d.videos, ["https://x/r.mp4?token=1"]);
});
test("formato vem da mídia real, não de palavra no nome", () => {
  const t = (name: string, midia_tipos: string[]) => toCard({ id: "abc123", name, status: { status: "aprovado" }, midia_tipos });
  assert.equal(t("@k — 05/11 — Cinema em cenas — Antecipar", Array(5).fill("imagem")).formato, "carrossel");
  assert.equal(t("@k — 05/11 — Frase — vídeo novo", ["imagem"]).formato, "estatico");
  assert.equal(t("@k — 05/11 — Reel — x", ["imagem"]).formato, "estatico");
  assert.equal(t("@k — 05/11 — Post — x", ["video"]).formato, "reel");
  assert.equal(t("@k — 05/11 — Story — x", ["video"]).formato, "story");
  assert.equal(t("@k — 05/11 — Reel — x", []).formato, "reel");
});
test("caixinha para gravar: aprovar vira 'vou gravar', nunca aprovado", async () => {
  const chamadas: Array<[string, string, string]> = [];
  const f: any = async (p: string, i: any = {}) => { chamadas.push([i.method || "GET", p, i.body || ""]); return { id: "abc123", name: "@k — 03/11 — Story caixinha — P", status: { status: "revisão" }, tags: [{ name: "caixinha" }], list: { id: "901318391679" }, description: "x Status: ao_vivo · y" }; };
  await aprovarCard("abc123", f);
  assert.ok(!chamadas.some(([, , b]) => b.includes("aprovado")));
  assert.ok(chamadas.some(([m, p]) => m === "POST" && p.endsWith("/tag/vou-gravar")));
  assert.ok(chamadas.some(([, , b]) => b.includes("stand-by")));
});
test("gravar fica fora de alertas e metas do dia", () => {
  const now = Date.parse("2026-11-03T12:00:00Z");
  const g = toCard({ id: "abc123", name: "@k — 03/11 — Story caixinha — P", status: { status: "revisão" }, tags: [{ name: "gravar" }, { name: "caixinha" }], due_date: String(now + 3600_000) });
  assert.equal(g.gravar, "gravar");
  assert.equal(alertas([g], { feed: 0, reels: 0, stories: 0, limite: null, erro: "x" }, now).filter((a) => a.cardId).length, 0);
  assert.equal(storiesDoDia([g]).previstos, 0); assert.equal(storiesDoDia([g]).caixinhas.total, 0);
});
test("Produzir: 3 estados, etiquetas antigas mapeadas e vídeo direto no pronto", () => {
  const r = (tags: string[], midia_tipos: string[] = [], status = "revisão") => etapaVideo(toCard({ id: "abc123", name: "@k — 02/11 — Reel — x", status: { status }, tags: tags.map((name) => ({ name })), midia_tipos }));
  assert.equal(r(["pauta"]), "ideia"); assert.equal(r(["roteiro"]), "ideia"); assert.equal(r([]), "ideia");
  assert.equal(r(["gravado"]), "editor"); assert.equal(r(["edicao"]), "editor"); assert.equal(r(["revisor-interno"]), "editor");
  assert.equal(r(["pronto-kaue"]), "pronto"); assert.equal(r(["pauta"], ["video"]), "pronto"); assert.equal(r(["reel"], ["video"]), "pronto");
  assert.equal(r(["editor"], ["video"]), "editor");
  assert.equal(r([], [], "aprovado"), "aprovado"); assert.equal(r([], [], "stand-by"), "fora");
});
test("coringa: padrão desligado com aviso ligado; config salva", async () => {
  assert.deepEqual(lerConfigCoringa(""), { troca: false, aviso: true, antecedencia_h: 2 });
  assert.equal(lerConfigCoringa('{"troca":"sim"}').troca, false);
  const posts: any[] = [];
  const f: any = async (p: string, i: any = {}) => { if (i.method === "POST") posts.push(JSON.parse(i.body)); return { tasks: [] }; };
  assert.equal((await configCoringa(f)).troca, false);
  assert.equal((await salvarConfigCoringa({ troca: true }, f)).troca, true);
  assert.deepEqual(posts[0].tags, ["coringa-config"]);
});
