import assert from "node:assert/strict";
import test from "node:test";
import { alertas, aplicarReorganizacao, aprovarCard, caixinhasNoDia, CENTRAL_LIST_ID, classificarProblema, corrigirCapa, dayStart, detalhar, diaAceitaCaixinha, ehResumoDoDia, enviarCapa, enquadrarCapa, escolherDia, estadoPedidoMac, filaCaixinhas, filtrarMudancas, GRADE_HORAS, indicadoresDias, limparCacheConfig, METAS, METAS_PADRAO, montarFilaCaixinhas, moverCaixinha, pedirGerarCaixinhas, pedirPauta, pedirRefazerArte, planejarPublicacao, proximoHorario, REGRAS, resumoIA, revisaoDaSemana, semaforoHoje, SISTEMA_LIST_ID, storiesHistorico, sugestaoDoDia, tipoComentario, toCard, ultimaPauta } from "../src/services/centralMarketingService";
import * as servico from "../src/services/centralMarketingService";

const AGORA = Date.parse("2026-11-04T15:00:00Z"); // quarta, 12h em São Paulo
const emHora = (dia: string, h: number) => String(dayStart(dia) + h * 3600_000);
const post = (id: string, over: any = {}) => ({ id, name: `@k — 05/11 — Carrossel — ${id} (10h)`, status: { status: "revisão" }, tags: [], list: { id: CENTRAL_LIST_ID }, attachments: [], due_date: emHora("2026-11-05", 10), ...over });
const tags = (...n: string[]) => n.map((name) => ({ name }));
function banco(tarefas: Record<string, any>) {
  const log: Array<[string, string, any]> = [];
  const f: any = async (p: string, init: RequestInit = {}) => {
    const m = init.method || "GET", body = init.body ? JSON.parse(String(init.body)) : null;
    log.push([m, p, body]);
    const id = p.match(/^\/task\/([^/?]+)/)?.[1];
    if (m === "PUT" && id && tarefas[id]) { Object.assign(tarefas[id], body.due_date ? { due_date: String(body.due_date) } : {}, body.status ? { status: { status: body.status } } : {}, body.name ? { name: body.name } : {}); return {}; }
    const tag = p.match(/\/tag\/(.+)$/)?.[1];
    if (id && tag && tarefas[id]) { const t = tarefas[id]; t.tags = m === "DELETE" ? t.tags.filter((g: any) => g.name !== tag) : [...t.tags, { name: tag }]; return {}; }
    if (m === "GET" && id) return tarefas[id];
    if (p.startsWith(`/list/${CENTRAL_LIST_ID}/`)) return { tasks: Object.values(tarefas).filter((t: any) => t.list?.id === CENTRAL_LIST_ID) };
    if (p.startsWith(`/list/${SISTEMA_LIST_ID}/`) && m === "GET") { const q = new URL(p, "http://x").searchParams.get("tags[]"); return { tasks: Object.values(tarefas).filter((t: any) => t.list?.id === SISTEMA_LIST_ID && (!q || (t.tags || []).some((g: any) => g.name === q))) }; }
    return {};
  };
  return { f, log, tarefas };
}

// A
test("A: meta padrão de feed é 3, Reels 1; hora do Reels vem da config", () => {
  limparCacheConfig();
  assert.equal(METAS.feed, 3); assert.equal(METAS_PADRAO.feed, 3); assert.equal(METAS.reels, 1);
  const reel = toCard(post("reel0001", { status: { status: "aprovado" }, due_date: null, name: "@k — 05/11 — Reel — x" }));
  assert.equal(proximoHorario(reel, new Set(), "2026-11-04")?.hora, 18);
  REGRAS.reels_hora = 20;
  assert.equal(proximoHorario(reel, new Set(), "2026-11-04")?.hora, 20);
  limparCacheConfig();
});

// B + L
const cx = (id: string, dia: string | null, status = "aprovado", extra: string[] = []) => toCard(post(id, { name: `@k — 04/11 — Story caixinha — ${id}`, status: { status }, tags: tags("caixinha", ...extra), due_date: dia ? emHora(dia, 12) : null }));
test("B: qualquer dia com caixinha aprovada entra no semáforo e mostra número; dia sem caixinha não", () => {
  limparCacheConfig();
  const ig = { feed: 0, reels: 0, stories: 0, limite: null, erro: null };
  const quarta = [cx("cxa00001", "2026-11-04"), cx("cxa00002", "2026-11-04", "postado")];
  const s = semaforoHoje(ig, quarta, AGORA).find((x) => x.chave === "caixinha")!;
  assert.deepEqual([s.feito, s.meta], [1, 10]);
  assert.equal(semaforoHoje(ig, [], AGORA).some((x) => x.chave === "caixinha"), false); // sem dia fixo: sábado vazio também não cobra
  assert.equal(semaforoHoje(ig, [], Date.parse("2026-11-07T15:00:00Z")).some((x) => x.chave === "caixinha"), false);
  const [q, vazio] = indicadoresDias(["2026-11-04", "2026-11-07"], quarta, [], {});
  assert.equal(q.caixinha, 1); assert.equal(vazio.caixinha, null);
  assert.equal(semaforoHoje(ig, [cx("cxa00003", "2026-11-04", "revisão")], AGORA).some((x) => x.chave === "caixinha"), false); // só aprovada preenche
  assert.equal(caixinhasNoDia([cx("cxg00001", "2026-11-04", "postado", ["gravar"])], "2026-11-04"), 0);
  assert.equal("DIAS_CAIXINHA" in servico, false);
});
test("L: qualquer dia aceita; aprovada de dia vencido volta para a fila e aprovar escolhe outro dia", async () => {
  limparCacheConfig();
  assert.equal(diaAceitaCaixinha("2026-11-04"), true);
  assert.equal(escolherDia([], "2026-11-04", 10), "2026-11-04");
  const f = montarFilaCaixinhas([cx("cxv00001", "2026-11-02"), cx("cxp00001", "2026-11-02", "postado"), cx("cxr00001", null, "revisão")], "2026-11-04", 10);
  assert.deepEqual(f.fila.map((c) => c.id), ["cxv00001", "cxr00001"]); assert.deepEqual(f.vencidas, ["cxv00001"]);
  const ontem = new Date(Date.now() - 2 * 86_400_000 - 3 * 3600_000).toISOString().slice(0, 10);
  const b = banco({ cxv00001: post("cxv00001", { name: `@k — 02/11 — Story caixinha — x`, status: { status: "aprovado" }, tags: tags("caixinha"), due_date: emHora(ontem, 12) }) });
  await aprovarCard("cxv00001", b.f);
  assert.ok(Number(b.tarefas.cxv00001.due_date) > dayStart(ontem) + 86_400_000);
  await moverCaixinha("cxv00001", "2026-11-06", b.f, AGORA); // quinta/sexta não têm trava de dia
});
test("M: fila de caixinhas lê todas as páginas", async () => {
  limparCacheConfig();
  const todos = Array.from({ length: 1234 }, (_, i) => post(`cxm${String(i).padStart(5, "0")}`, { name: "@k — 04/11 — Story caixinha — x", status: { status: "aprovado" }, tags: tags("caixinha"), due_date: emHora("2026-11-05", 12) }));
  let paginas = 0;
  const f: any = async (p: string) => {
    if (p.startsWith(`/list/${CENTRAL_LIST_ID}/`)) { paginas++; const q = new URL(p, "http://x").searchParams, pg = Number(q.get("page")), t = Number(q.get("page_size")); return { tasks: todos.slice(pg * t, pg * t + t) }; }
    return { tasks: [] };
  };
  f.comentariosEmLote = async () => new Map();
  const r = await filaCaixinhas(f, AGORA);
  assert.equal(r.dias.find((d: any) => d.dia === "2026-11-05")!.aprovadas, 1234); assert.equal(paginas, 3);
});

// C/D: rotas removidas
test("D: Produzir e Coringas não existem mais no serviço", () => {
  for (const n of ["etapaVideo", "moverEtapa", "listCoringas", "aprovarCoringa", "trocasPendentes", "configCoringa"]) assert.equal(n in servico, false, n);
});

// E + N
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64")}`;
const anexos = [{ title: "v.mp4", extension: "mp4", url: "v" }];
function comLote(tarefas: Record<string, any>) {
  const b = banco(tarefas), trocas: string[] = [];
  b.f.comentariosEmLote = async () => new Map();
  b.f.trocarCapa = async (id: string) => { trocas.push(id); tarefas[id].attachments = [...tarefas[id].attachments.filter((a: any) => !/capa/.test(a.title)), { title: "capa-reel.jpg", extension: "jpg", url: "nova" }]; };
  return { ...b, trocas };
}
test("E: enviar capa grava capa-reel.jpg, some o pedido em aberto; sem vídeo recusa", async () => {
  const b = comLote({ reel0001: post("reel0001", { name: "@k — 05/11 — Reel — x (18h)", attachments: anexos, tags: tags("capa-correcao", "capa-aprovada") }) });
  await enviarCapa("reel0001", JPEG, "k", b.f);
  assert.deepEqual(b.trocas, ["reel0001"]);
  const d = detalhar(b.tarefas.reel0001);
  assert.equal(d.capa, "nova"); assert.deepEqual(d.imagens, []); assert.equal(d.capaCorrecao, false); assert.equal(d.capaAprovada, false);
  const comentario = b.log.find(([, p]) => p.endsWith("/comment"))![2].comment_text;
  assert.match(comentario, /^Capa/); assert.equal(tipoComentario(comentario), "sistema");
  const sem = comLote({ reel0002: post("reel0002", { name: "@k — 05/11 — Reel — x (18h)" }) });
  await assert.rejects(enviarCapa("reel0002", JPEG, "k", sem.f), /vídeo/);
  assert.equal(sem.trocas.length, 0);
  const png = comLote({ reel0003: post("reel0003", { name: "@k — 05/11 — Reel — x (18h)", attachments: anexos }) });
  await assert.rejects(enviarCapa("reel0003", "data:image/png;base64,AAAA", "k", png.f));
});
test("E: pedir correção grava etiqueta e comentário começando com Capa", async () => {
  const b = banco({ reel0001: post("reel0001", { name: "@k — 05/11 — Reel — x (18h)", attachments: anexos }) });
  await corrigirCapa("reel0001", "troca a foto", "k", b.f);
  assert.ok(b.tarefas.reel0001.tags.some((g: any) => g.name === "capa-correcao"));
  const c = b.log.find(([, p]) => p.endsWith("/comment"))![2].comment_text;
  assert.match(c, /^Capa: correção/); assert.match(c, /troca a foto/);
});
test("N: trocar a mídia limpa as etiquetas portao-*", async () => {
  for (const acao of [(f: any) => enviarCapa("reel0001", JPEG, "k", f), (f: any) => enquadrarCapa("reel0001", JPEG, f)]) {
    const b = comLote({ reel0001: post("reel0001", { name: "@k — 05/11 — Reel — x (18h)", attachments: [...anexos, { title: "capa-reel.jpg", extension: "jpg", url: "c" }], tags: tags("portao-ok", "portao-pendente", "editor") }) });
    await acao(b.f);
    assert.deepEqual(b.tarefas.reel0001.tags.map((g: any) => g.name), ["editor"]);
  }
});

// F
const ev = (id: string, name: string, criado: number, texto: string) => ({ id, name, tags: tags("resumo"), list: { id: SISTEMA_LIST_ID }, date_created: String(criado), markdown_description: texto });
test("F: resumo, sugestão e revisão separados pelo título", async () => {
  const b = banco({
    s1: ev("s1", "Sugestão do dia — 2026-11-04", 3, "Fazer um Reels. 2 de 10 stories."),
    v1: ev("v1", "Revisão da semana — 2026-11-04", 2, "Antiga"), v2: ev("v2", "Revisão da semana", 5, "Nova"),
    r1: ev("r1", "Resumo do dia 2026-11-04", 1, "Fato: tudo certo. 7 de 10 stories"),
  });
  const r = await resumoIA("2026-11-04", b.f);
  assert.deepEqual(r?.linhas, ["Fato: tudo certo. 7 de 10 stories"]);
  assert.match((await sugestaoDoDia("2026-11-04", b.f))!.texto, /Fazer um Reels/);
  assert.equal(await sugestaoDoDia("2026-11-05", b.f), null);
  assert.equal((await revisaoDaSemana(b.f))!.texto, "Nova");
  assert.deepEqual(await storiesHistorico(b.f), { "2026-11-04": 7 }); // sugestão não vira contagem de stories
  assert.equal(ehResumoDoDia("Sugestão do dia — x"), false);
});

// G + K
test("G: aprovar card com sem-arte ou arte-revisar é recusado com mensagem clara", async () => {
  for (const t of ["sem-arte", "arte-revisar"]) {
    const b = banco({ card0001: post("card0001", { tags: tags(t) }) });
    await assert.rejects(aprovarCard("card0001", b.f), /Não dá para aprovar/);
    assert.equal(b.log.some(([m]) => m === "PUT"), false);
    assert.equal(b.tarefas.card0001.status.status, "revisão");
  }
  const ok = banco({ card0001: post("card0001") });
  await aprovarCard("card0001", ok.f);
  assert.equal(ok.tarefas.card0001.status.status, "aprovado");
});
test("G: publicação não diz pronto para card com arte pendente e o problema vai para o card", () => {
  for (const t of ["sem-arte", "arte-revisar"]) {
    const d = detalhar(post("card0001", { status: { status: "aprovado" }, tags: tags(t), markdown_description: "Legenda pronta\n\nUma legenda com mais de quarenta caracteres, pronta para sair?\n" }));
    const p = planejarPublicacao(d, [{ url: "a", extension: "jpg" }]);
    const x = p.problemas.find((y) => y.includes(t))!;
    assert.ok(x); assert.equal(classificarProblema(x).onde, "card");
  }
});
test("K: refazer arte grava a etiqueta uma vez; card sem pendência recusa", async () => {
  const b = banco({ card0001: post("card0001", { tags: tags("arte-revisar") }), card0002: post("card0002") });
  await pedirRefazerArte("card0001", b.f); await pedirRefazerArte("card0001", b.f);
  assert.equal(b.tarefas.card0001.tags.filter((g: any) => g.name === "refazer-arte-pedido").length, 1);
  await assert.rejects(pedirRefazerArte("card0002", b.f));
  const posta = banco({ card0003: post("card0003", { status: { status: "postado" }, tags: tags("sem-arte") }) });
  await assert.rejects(pedirRefazerArte("card0003", posta.f));
});

// H
test("H: pauta devolve com_arte", async () => {
  const nome = "[GerarPauta] 2026-11-09";
  const b = banco({ evp00001: { id: "evp00001", name: nome, list: { id: SISTEMA_LIST_ID }, tags: tags("gerar-pauta", "gerar-pauta-pronta"), date_created: String(AGORA - 3600_000), description: JSON.stringify({ criados: 6, com_arte: 4, vagas: 7 }) } });
  const u = await ultimaPauta(b.f, AGORA);
  assert.equal(u.comArte, 4); assert.equal(u.estado, "pronta");
});

// J
test("J: 30 min sem resposta vira erro; aceita -pedido e -andamento", async () => {
  const c = AGORA - 10 * 60_000, velho = AGORA - 31 * 60_000;
  assert.equal(estadoPedidoMac(["x-pedido"], "x", c, AGORA).estado, "pedido");
  assert.equal(estadoPedidoMac(["x-andamento"], "x", c, AGORA).estado, "andamento");
  assert.deepEqual(estadoPedidoMac(["x-andamento"], "x", velho, AGORA), { estado: "erro", parado: true });
  assert.deepEqual(estadoPedidoMac(["x-pronta"], "x", velho, AGORA), { estado: "pronta", parado: false });
  const seg = "2026-11-09";
  const parado = (criado: number, t: string) => banco({ evp00001: { id: "evp00001", name: `[GerarPauta] ${seg}`, list: { id: SISTEMA_LIST_ID }, tags: tags("gerar-pauta", t), date_created: String(criado), description: "{}" } });
  await assert.rejects(pedirPauta("", seg, "k", parado(c, "gerar-pauta-andamento").f, AGORA), /sendo gerada/);
  const b = parado(velho, "gerar-pauta-pedido");
  await pedirPauta("", seg, "k", b.f, AGORA);
  assert.deepEqual(b.tarefas.evp00001.tags.map((g: any) => g.name), ["gerar-pauta", "gerar-pauta-erro"]);
  assert.ok(b.log.some(([m, p, x]) => m === "POST" && p.includes(SISTEMA_LIST_ID) && x?.tags?.includes("gerar-pauta-pedido")));
  const g = banco({ evg00001: { id: "evg00001", name: "[GerarCaixinhas] 123", list: { id: SISTEMA_LIST_ID }, tags: tags("gerar-caixinhas", "gerar-caixinhas-andamento"), date_created: String(c), description: "{}" } });
  await assert.rejects(pedirGerarCaixinhas("", 5, "k", g.f, AGORA), /em andamento/);
  const g2 = banco({ evg00001: { id: "evg00001", name: "[GerarCaixinhas] 123", list: { id: SISTEMA_LIST_ID }, tags: tags("gerar-caixinhas", "gerar-caixinhas-pedido"), date_created: String(velho), description: "{}" } });
  await pedirGerarCaixinhas("", 5, "k", g2.f, AGORA);
  assert.deepEqual(g2.tarefas.evg00001.tags.map((x: any) => x.name), ["gerar-caixinhas", "gerar-caixinhas-erro"]);
});

// I
const AG = Date.parse("2026-11-02T15:00:00Z");
const noSlot = (id: string, dia: string, hora: number, over: any = {}) => post(id, { name: `@k — ${dia.slice(8)}/${dia.slice(5, 7)} — Carrossel — ${id} (${hora}h)`, due_date: emHora(dia, hora), ...over });
const mud = (id: string, de_dia: string, de_hora: number, dia: string, hora: number) => ({ id, nome: id, de_dia, de_hora, dia, hora, status: "revisão", motivo: "" });
const proposta = (mudancas: any[]) => ({ id: "ev000001", name: "[Reorganizar] 2026-11-02", list: { id: SISTEMA_LIST_ID }, tags: tags("reorganizar", "reorganizar-pronta"), date_created: String(AG), description: JSON.stringify({ proposta: { mudancas, bloqueios: [] } }) });
const slot = (t: any) => Number(t.due_date);
test("I: destino ocupado por card que não sai: não aplica, nada duplica", async () => {
  const b = banco({ ev000001: proposta([mud("carda001", "2026-11-03", 10, "2026-11-04", 10)]), carda001: noSlot("carda001", "2026-11-03", 10), cardb001: noSlot("cardb001", "2026-11-04", 10) });
  const r = await aplicarReorganizacao("ev000001", false, b.f, AG);
  assert.equal(r.aplicadas, 0); assert.match(r.puladas[0].motivo, /ocupado/);
  assert.equal(slot(b.tarefas.carda001), dayStart("2026-11-03") + 10 * 3600_000);
});
test("I: se uma mudança é pulada, a que dependia dela também não aplica", async () => {
  // A vai para o lugar de B; B ia sair, mas B está aprovado sem confirmação e fica.
  const b = banco({ ev000001: proposta([mud("carda001", "2026-11-03", 10, "2026-11-04", 10), mud("cardb001", "2026-11-04", 10, "2026-11-05", 12)]), carda001: noSlot("carda001", "2026-11-03", 10), cardb001: noSlot("cardb001", "2026-11-04", 10, { status: { status: "aprovado" } }) });
  const r = await aplicarReorganizacao("ev000001", false, b.f, AG);
  assert.equal(r.aplicadas, 0); assert.equal(r.puladas.length, 2);
  assert.equal(slot(b.tarefas.carda001), dayStart("2026-11-03") + 10 * 3600_000);
});
test("I: cadeia e troca entre dois aplicam sem deixar dois no mesmo horário", async () => {
  const b = banco({ ev000001: proposta([mud("carda001", "2026-11-03", 10, "2026-11-04", 10), mud("cardb001", "2026-11-04", 10, "2026-11-05", 12)]), carda001: noSlot("carda001", "2026-11-03", 10), cardb001: noSlot("cardb001", "2026-11-04", 10) });
  assert.equal((await aplicarReorganizacao("ev000001", false, b.f, AG)).aplicadas, 2);
  const puts = b.log.filter(([m, p]) => m === "PUT" && /card/.test(p)).map(([, p]) => p);
  assert.deepEqual(puts, ["/task/cardb001", "/task/carda001"]); // quem libera vai primeiro
  const t = banco({ ev000001: proposta([mud("carda001", "2026-11-03", 10, "2026-11-04", 10), mud("cardb001", "2026-11-04", 10, "2026-11-03", 10)]), carda001: noSlot("carda001", "2026-11-03", 10), cardb001: noSlot("cardb001", "2026-11-04", 10) });
  assert.equal((await aplicarReorganizacao("ev000001", false, t.f, AG)).aplicadas, 2);
  assert.equal(slot(t.tarefas.carda001), dayStart("2026-11-04") + 10 * 3600_000); assert.equal(slot(t.tarefas.cardb001), dayStart("2026-11-03") + 10 * 3600_000);
});
test("I: dois para o mesmo horário: só um passa", async () => {
  const b = banco({ ev000001: proposta([mud("carda001", "2026-11-03", 10, "2026-11-06", 10), mud("cardb001", "2026-11-04", 10, "2026-11-06", 10)]), carda001: noSlot("carda001", "2026-11-03", 10), cardb001: noSlot("cardb001", "2026-11-04", 10) });
  const r = await aplicarReorganizacao("ev000001", false, b.f, AG);
  assert.equal(r.aplicadas, 1); assert.match(r.puladas[0].motivo, /mesmo horário/);
});
test("I: troca circular com falha na volta desfaz a primeira metade", async () => {
  const b = banco({ ev000001: proposta([mud("carda001", "2026-11-03", 10, "2026-11-04", 10), mud("cardb001", "2026-11-04", 10, "2026-11-03", 10)]), carda001: noSlot("carda001", "2026-11-03", 10), cardb001: noSlot("cardb001", "2026-11-04", 10) });
  const f: any = async (p: string, i: any = {}) => { if (i.method === "PUT" && p === "/task/cardb001") throw new Error("falhou"); return b.f(p, i); };
  const r = await aplicarReorganizacao("ev000001", false, f, AG);
  assert.equal(r.aplicadas, 0); assert.equal(slot(b.tarefas.carda001), dayStart("2026-11-03") + 10 * 3600_000);
  assert.ok(r.puladas.some((x: any) => /voltou/.test(x.motivo)));
});
test("I: recusa horário passado, fora da grade, limite de Reels e validade", async () => {
  limparCacheConfig();
  assert.deepEqual(GRADE_HORAS, [10, 12, 18]);
  const b = banco({ ev000001: proposta([mud("carda001", "2026-11-03", 10, "2026-11-01", 10), mud("cardb001", "2026-11-04", 10, "2026-11-06", 15), mud("cardc001", "2026-11-05", 10, "2026-11-20", 10)]),
    carda001: noSlot("carda001", "2026-11-03", 10), cardb001: noSlot("cardb001", "2026-11-04", 10), cardc001: noSlot("cardc001", "2026-11-05", 10, { markdown_description: "Promoção antes do 11/11" }) });
  const r = await aplicarReorganizacao("ev000001", false, b.f, AG);
  assert.equal(r.aplicadas, 0);
  assert.deepEqual(r.puladas.map((x: any) => x.motivo), ["o horário de destino já passou", "15h está fora da grade", "o conteúdo vale só até 11/11"]);
  const reel = (id: string, dia: string, h: number) => toCard(noSlot(id, dia, h, { name: `@k — x — Reel — ${id} (${h}h)` }));
  const f = filtrarMudancas([{ m: mud("r2", "2026-11-03", 18, "2026-11-04", 12), card: reel("r2", "2026-11-03", 18) }], [reel("r1", "2026-11-04", 18), reel("r2", "2026-11-03", 18)], 1);
  assert.match(f.puladas[0].motivo, /Reels/);
});
test("alerta não fala em ClickUp", () => {
  const c = toCard(post("card0001", { due_date: String(AGORA - 3600_000) }));
  assert.ok(!alertas([c], { feed: 0, reels: 0, stories: 0, limite: null, erro: null }, AGORA).some((a) => /ClickUp/.test(a.detalhe)));
});

