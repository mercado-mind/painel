import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { aprovarCard, CENTRAL_LIST_ID, dayStart, editarLegenda, estadoCorrecoes, FIM_LEGENDA, historicoDe, legendaDe, limparCacheConfig, MAX_CARDS_DIRECIONADA, notasDe, pedirRodada, resolverPedido, SISTEMA_LIST_ID, TAG_DIRECIONADA, trocarBlocoLegenda, ultimaRodada, validarLegendaManual } from "../src/services/centralMarketingService";
import { criarFonteSupabase } from "../src/services/centralSupabaseFonte";

const NOW = Date.parse("2026-11-02T15:00:00Z");
const PEDIDO = "Correção pedida pela Central de Marketing (k@x.com):\ntroca a foto";
const LEG = "Legenda pronta:\nTexto da legenda que vai ao ar, chamando a pessoa para comentar?\n#mercadolivre #ecommerce #marketplace #vendasonline #vendas";
const DESC = `Slides\n1. capa\n\n${LEG}\n\n## Notas para o Kaue\nnota interna\n\n## Fontes\n- SOP X`;
const card = (id: string, over: any = {}) => ({ id, name: `@kaue.fontana — 05/11 — Carrossel — ${id} (10h)`, status: { status: "revisão" }, tags: [], list: { id: CENTRAL_LIST_ID }, due_date: String(dayStart("2026-11-05") + 10 * 3600_000), date_created: "1", url: "u", attachments: [], markdown_description: DESC, versao: 3, ig_media_id: null, ...over });

// Banco de mentira no formato da API da Central.
function banco(cards: Record<string, any>, comentarios: Record<string, any[]> = {}, eventos: any[] = []) {
  const log: Array<[string, string, any]> = [];
  let n = 0;
  const f: any = async (p: string, init: RequestInit = {}) => {
    const m = init.method || "GET", body = init.body ? JSON.parse(String(init.body)) : null;
    log.push([m, p, body]);
    const rota = p.split("?")[0];
    if (rota === `/list/${SISTEMA_LIST_ID}/task`) {
      if (m === "POST") { const e = { id: `ev${++n}`, name: body.name, description: body.description, tags: body.tags.map((name: string) => ({ name })), date_created: String(NOW) }; eventos.push(e); return e; }
      const t = decodeURIComponent(p.match(/tags\[\]=([^&]+)/)?.[1] || "");
      return { tasks: eventos.filter((e) => !t || e.tags.some((g: any) => g.name === t)) };
    }
    const tag = rota.match(/^\/task\/([^/]+)\/tag\/([^/]+)$/);
    if (tag) { const e = eventos.find((x) => x.id === tag[1]); if (e) { if (m === "DELETE") e.tags = e.tags.filter((g: any) => g.name !== tag[2]); else e.tags.push({ name: tag[2] }); } return {}; }
    const com = rota.match(/^\/task\/([^/]+)\/comment$/);
    if (com) { if (m === "POST") { (comentarios[com[1]] ||= []).unshift({ id: `c${++n}`, comment_text: body.comment_text, date: String(NOW) }); return {}; } return { comments: comentarios[com[1]] || [] }; }
    const task = rota.match(/^\/task\/([^/]+)$/);
    if (task) { if (m === "PUT") { Object.assign(cards[task[1]], body.markdown_description ? { markdown_description: body.markdown_description } : {}, body.status ? { status: { status: body.status } } : {}); return {}; } return cards[task[1]]; }
    return { tasks: Object.values(cards) };
  };
  return { f, log, eventos };
}
const ev = (id: string, cards: string[], tags: string[], criado = NOW - 60_000, extra: any = {}) => ({ id, name: `[Rodada] Corrigir agora 02/11 11:59`, description: JSON.stringify({ cards, ...extra }), tags: [TAG_DIRECIONADA, ...tags].map((name) => ({ name })), date_created: String(criado) });
const comPedido = (id: string) => ({ [id]: [{ id: "c0", comment_text: PEDIDO, date: String(NOW - 1000) }] });

test("corrigir agora: grava o evento com os cards em JSON, sem cair na revisão geral", async () => {
  const b = banco({ abc123: card("abc123") }, comPedido("abc123"));
  const r: any = await pedirRodada("k@x.com", b.f, NOW, ["abc123"]);
  assert.equal(r.nova, true);
  const e = b.eventos[0];
  assert.deepEqual(JSON.parse(e.description).cards, ["abc123"]);
  assert.ok(!e.tags.some((g: any) => g.name === "rodada"), "sem a etiqueta da revisão geral");
  assert.ok(!/^\[Rodada\] \d{2}\/\d{2} \d{2}:\d{2}$/.test(e.name), "o nome não bate com o padrão que o vigia geral aceita");
  assert.equal(await ultimaRodada(b.f), null, "o botão Atualizar não enxerga o pedido direcionado");
});

test("corrigir agora: valida lista, id, limite e pedido pendente", async () => {
  const b = banco({ abc123: card("abc123"), semped1: card("semped1"), fora001: card("fora001", { list: { id: "outra" } }) }, comPedido("abc123"));
  await assert.rejects(pedirRodada("k", b.f, NOW, []), /Nenhum card/);
  await assert.rejects(pedirRodada("k", b.f, NOW, "abc123"), /Nenhum card/);
  await assert.rejects(pedirRodada("k", b.f, NOW, ["../list/1"]), /Card inválido/);
  await assert.rejects(pedirRodada("k", b.f, NOW, Array.from({ length: MAX_CARDS_DIRECIONADA + 1 }, (_, i) => `cardd${i}x`)), /no máximo 10/);
  await assert.rejects(pedirRodada("k", b.f, NOW, ["fora001"]), /não é da lista/);
  await assert.rejects(pedirRodada("k", b.f, NOW, ["semped1"]), /pedido de correção em aberto/);
  assert.equal(b.eventos.length, 0);
  const r: any = await pedirRodada("k", b.f, NOW, ["abc123", "semped1"]);
  assert.deepEqual(r.cards, ["abc123"]);
  assert.equal(r.recusados[0].id, "semped1");
});

test("corrigir agora: pedido de capa conta como pedido, mesmo sem comentário de correção", async () => {
  const b = banco({ capa001: card("capa001", { tags: [{ name: "capa-correcao" }] }) });
  const r: any = await pedirRodada("k", b.f, NOW, ["capa001"]);
  assert.deepEqual(r.cards, ["capa001"]);
});

test("corrigir agora: clique duplo não cria dois pedidos, nem em paralelo", async () => {
  const b = banco({ abc123: card("abc123") }, comPedido("abc123"));
  const [a, c]: any[] = await Promise.all([pedirRodada("k", b.f, NOW, ["abc123"]), pedirRodada("k", b.f, NOW, ["abc123"])]);
  assert.equal(b.eventos.length, 1);
  assert.equal(a.nova, true);
  assert.deepEqual(c.jaNaFila, ["abc123"]);
  const d: any = await pedirRodada("k", b.f, NOW, ["abc123"]);
  assert.equal(d.nova, false);
  assert.equal(b.eventos.length, 1);
});

test("corrigir agora: com outro card em curso, o novo entra na fila", async () => {
  const b = banco({ abc123: card("abc123"), def456: card("def456") }, { ...comPedido("abc123"), ...comPedido("def456") }, [ev("e1", ["abc123"], ["rodada-andamento"])]);
  const r: any = await pedirRodada("k", b.f, NOW, ["abc123", "def456"]);
  assert.deepEqual(r.cards, ["def456"]);
  assert.deepEqual(r.jaNaFila, ["abc123"]);
  assert.equal(JSON.parse(b.eventos[1].description).cards[0], "def456");
});

test("corrigir agora: estado por card, o pedido mais novo vale e parado há mais de 30 min vira erro", async () => {
  const b = banco({}, {}, [
    ev("e1", ["aaa111"], ["rodada-pedido"]), ev("e2", ["bbb222"], ["rodada-andamento"]),
    ev("e3", ["ccc333", "ddd444"], ["rodada-pronta"], NOW - 60_000, { resultados: { ccc333: "corrigido", ddd444: "erro" } }),
    ev("e4", ["eee555"], ["rodada-erro"], NOW - 60_000, { mensagem: "A correção deu erro no Mac." }),
    ev("e5", ["fff666"], ["rodada-pedido"], NOW - 31 * 60_000),
    ev("e6", ["ggg777"], ["rodada-pronta"], NOW - 20 * 60_000, { resultados: { ggg777: "corrigido" } }), ev("e7", ["ggg777"], ["rodada-pedido"], NOW - 60_000),
    ev("e8", ["hhh888"], ["rodada-pronta"], NOW - 25 * 3600_000, { resultados: { hhh888: "corrigido" } }),
  ]);
  const s = await estadoCorrecoes(b.f, NOW);
  assert.equal(s.aaa111.estado, "fila");
  assert.equal(s.bbb222.estado, "corrigindo");
  assert.equal(s.ccc333.estado, "corrigido");
  assert.equal(s.ddd444.estado, "erro");
  assert.equal(s.eee555.mensagem, "A correção deu erro no Mac.");
  assert.equal(s.fff666.estado, "erro");
  assert.match(s.fff666.mensagem, /30 minutos/);
  assert.equal(s.ggg777.estado, "fila");
  assert.equal(s.hhh888, undefined, "pedido de mais de 24 h sai da tela");
});

test("corrigir agora: a tela recebe a posição na fila, a etapa e o que faltou", async () => {
  const b = banco({}, {}, [
    ev("e1", ["aaa111"], ["rodada-andamento"], NOW - 90_000, { etapa: "gerando as imagens" }),
    ev("e2", ["bbb222"], ["rodada-pedido"], NOW - 60_000), ev("e3", ["ccc333"], ["rodada-pedido"], NOW - 30_000),
    ev("e4", ["ddd444"], ["rodada-pronta"], NOW - 60_000, { resultados: { ddd444: "erro" }, mensagens: { ddd444: "falta a foto do slide 3" } }),
  ]);
  const s = await estadoCorrecoes(b.f, NOW);
  assert.equal(s.aaa111.etapa, "gerando as imagens");
  assert.equal(s.bbb222.posicao, 2);
  assert.equal(s.ccc333.posicao, 3);
  assert.equal(s.ddd444.mensagem, "falta a foto do slide 3");
});

test("corrigir agora: tentar de novo tira o pedido parado da fila do Mac", async () => {
  const velho = ev("e1", ["abc123"], ["rodada-pedido"], NOW - 31 * 60_000);
  const b = banco({ abc123: card("abc123") }, comPedido("abc123"), [velho]);
  const r: any = await pedirRodada("k", b.f, NOW, ["abc123"]);
  assert.equal(r.nova, true);
  assert.ok(!velho.tags.some((g: any) => g.name === "rodada-pedido"));
  assert.ok(velho.tags.some((g: any) => g.name === "rodada-erro"));
});

test("caixinha corrigida: ao aprovar de novo fica no mesmo dia", async () => {
  limparCacheConfig();
  const futuro = new Date(Date.now() + 5 * 86_400_000 - 3 * 3600_000).toISOString().slice(0, 10);
  const cx = (over: any = {}) => card("cxa0001", { name: `@kaue.fontana — ${futuro.slice(8)}/${futuro.slice(5, 7)} — Story caixinha — pergunta`, tags: [{ name: "caixinha" }, { name: "caixinha-corrigida" }], due_date: String(dayStart(futuro) + 12 * 3600_000), ...over });
  const b = banco({ cxa0001: cx() });
  await aprovarCard("cxa0001", b.f);
  const puts = b.log.filter(([m]) => m === "PUT");
  assert.equal(puts.length, 1);
  assert.deepEqual(puts[0][2], { status: "aprovado" }, "não muda a data nem o nome");
  const semMarca = banco({ cxa0001: cx({ tags: [{ name: "caixinha" }] }) });
  await aprovarCard("cxa0001", semMarca.f);
  assert.ok(semMarca.log.some(([m, , c]) => m === "PUT" && c?.due_date), "sem a marca segue a regra do próximo dia");
});

// ---- Editar legenda à mão ----
const NOVA = "Legenda nova escrita à mão, chamando para comentar?\n#mercadolivre #ecommerce #marketplace #vendasonline #vendas";
const BASE = legendaDe(DESC);

test("legenda: troca só o bloco; notas e fontes ficam byte a byte; o status não muda", async () => {
  const c = card("abc123", { status: { status: "aprovado" } });
  const b = banco({ abc123: c });
  const r: any = await editarLegenda("abc123", NOVA, BASE, "k@x.com", b.f, NOW);
  assert.equal(r.mudou, true);
  assert.equal(c.markdown_description, DESC.replace(BASE, NOVA));
  assert.equal(legendaDe(c.markdown_description), NOVA);
  assert.equal(notasDe(c.markdown_description), notasDe(DESC));
  assert.equal(c.status.status, "aprovado");
  const put = b.log.find(([m]) => m === "PUT")!;
  assert.equal(put[2].versao_esperada, 3);
  assert.equal(put[2].status, undefined);
  const com = b.log.find(([m, p]) => m === "POST" && p.endsWith("/comment"))!;
  assert.match(com[2].comment_text, /^Sistema: legenda editada à mão por k@x\.com em 02\/11 12:00\.$/);
});

test("legenda: a nota da edição não vira pedido nem fecha o pedido aberto", async () => {
  const sem = banco({ abc123: card("abc123") });
  await editarLegenda("abc123", NOVA, BASE, "k@x.com", sem.f, NOW);
  assert.equal(historicoDe((await sem.f("/task/abc123/comment")).comments).pendente, false, "editar não cria pedido");
  const com = banco({ abc123: card("abc123") }, comPedido("abc123"));
  await editarLegenda("abc123", NOVA, BASE, "k@x.com", com.f, NOW);
  const h = historicoDe((await com.f("/task/abc123/comment")).comments);
  assert.equal(h.pendente, true, "o pedido segue aberto até ele marcar");
  assert.equal(h.correcoes, 1);
});

test("legenda: recusa postado, publicando, com ig_media_id, fechado e caixinha", async () => {
  for (const over of [{ status: { status: "postado" } }, { tags: [{ name: "publicando" }] }, { ig_media_id: "178" }, { status: { status: "fechado" } }]) {
    const b = banco({ abc123: card("abc123", over) });
    await assert.rejects(editarLegenda("abc123", NOVA, BASE, "k", b.f, NOW), /já saiu ou está sendo publicado/);
    assert.ok(!b.log.some(([m]) => m === "PUT"));
  }
  const cx = banco({ abc123: card("abc123", { name: "@kaue.fontana — 05/11 — Story caixinha — x", tags: [{ name: "caixinha" }] }) });
  await assert.rejects(editarLegenda("abc123", NOVA, BASE, "k", cx.f, NOW), /Caixinha não tem legenda/);
});

test("legenda: mais de 2.200, texto interno, segredo e vazia não passam", () => {
  assert.throws(() => validarLegendaManual("x".repeat(2201)), /2201 caracteres/);
  assert.equal(validarLegendaManual("x".repeat(2200)).length, 2200);
  for (const t of ["texto\n## Fontes\nsop", "**negrito** aqui", "ver Fontes: SOP", "confirmar com o cliente", "Verificador: ok", "material do direct"]) assert.throws(() => validarLegendaManual(t), /texto interno/, t);
  assert.throws(() => validarLegendaManual("chave sk-abcdefghijklmnopqrstuvwxyz1234"), /chave ou senha/);
  assert.throws(() => validarLegendaManual("   "), /vazia/);
  assert.equal(validarLegendaManual("a\r\nb\r\n"), "a\nb");
});

test("legenda: linha que o publicador cortaria é recusada", () => {
  assert.throws(() => trocarBlocoLegenda(DESC, "Boa legenda aqui\nFonte de renda para quem vende"), /cortada/);
  assert.throws(() => trocarBlocoLegenda(DESC, "Boa legenda aqui\nObs.: isso é importante"), /cortada/);
  assert.throws(() => trocarBlocoLegenda("sem bloco nenhum", "x"), /Legenda pronta/);
});

test("legenda: edição sobre versão velha dá conflito, nada é gravado", async () => {
  const b = banco({ abc123: card("abc123") });
  await assert.rejects(editarLegenda("abc123", NOVA, "o texto que estava antes", "k", b.f, NOW), (e: any) => e.status === 409);
  assert.ok(!b.log.some(([m]) => m === "PUT"));
});

test("legenda: trava de versão no banco, se o card mudou entre ler e gravar", async () => {
  const linha = { id: "11111111-1111-4111-8111-111111111111", clickup_id: "abc123", nome: "@kaue.fontana — 05/11 — Carrossel — x (10h)", status: "revisão", tags: [], descricao: DESC, descricao_md: DESC, versao: 7, ig_media_id: null };
  let gravou = 0;
  const tabela = () => { const q: any = { select: () => q, eq: () => q, in: () => q, is: () => q, or: () => q, limit: () => q, maybeSingle: async () => ({ data: linha, error: null }), single: async () => ({ data: linha, error: null }), update: () => { gravou++; return q; }, insert: () => q, then: (ok: any) => ok({ data: [linha], error: null }) }; return q; };
  const f: any = criarFonteSupabase({ from: tabela, storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) } } as any, { central: CENTRAL_LIST_ID, sistema: SISTEMA_LIST_ID });
  await assert.rejects(f("/task/abc123", { method: "PUT", body: JSON.stringify({ markdown_description: "novo", versao_esperada: 6 }) }), (e: any) => e.status === 409);
  assert.equal(gravou, 0);
});

test("legenda: o publicador do Mac extrai exatamente o que foi salvo", (t) => {
  // Regra copiada de publicador_kaue.py (FIM_LEGENDA e legenda_de); o teste falha se o fim do painel divergir.
  const py = String.raw`
import re, sys
FIM_LEGENDA = r"\n\s*(#{1,6}\s|\*\*|fontes?\b|produzido pela|---|obs\.?:|verificador|notas para o kaue|material do direct)"
m = re.search(r"legenda pronta\s*:?\s*\n(.*?)(" + FIM_LEGENDA + r"|\Z)", sys.stdin.read(), re.I | re.S)
sys.stdout.write(m.group(1).strip() if m else "")`;
  const r = spawnSync("python3", ["-c", py], { input: "", encoding: "utf8" });
  if (r.error) return t.skip("sem python3");
  assert.ok(FIM_LEGENDA.includes("notas para o kaue") && FIM_LEGENDA.includes("material do direct"));
  for (const texto of [NOVA, "Só uma linha", "Linha 1\n\nLinha 2 com #hashtag no meio\n\n#mercadolivre", "Acento: ação, coração! 😀\n#vendas"]) {
    const nova = trocarBlocoLegenda(DESC, texto);
    const pub = spawnSync("python3", ["-c", py], { input: nova, encoding: "utf8" });
    assert.equal(pub.stdout, texto);
    assert.equal(legendaDe(nova), texto);
  }
});

test("resolver pedido: só com pedido aberto, e a resposta fecha o pedido", async () => {
  const b = banco({ abc123: card("abc123") }, comPedido("abc123"));
  await resolverPedido("abc123", "k@x.com", b.f, NOW);
  const com = b.log.find(([m, p]) => m === "POST" && p.endsWith("/comment"))!;
  assert.match(com[2].comment_text, /^Ajuste aplicado à mão por k@x\.com/);
  await assert.rejects(resolverPedido("abc123", "k", b.f, NOW), /não tem pedido em aberto/);
});
