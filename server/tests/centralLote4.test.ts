import assert from "node:assert/strict";
import test from "node:test";
import { aprovarCard, CENTRAL_LIST_ID, dayStart, estoqueAprovado, limparCacheConfig, montarFilaCaixinhas, pedirGerarCaixinhas, SISTEMA_LIST_ID, toCard } from "../src/services/centralMarketingService";

const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const post = (id: string, over: any = {}) => ({ id, name: `@kaue.fontana — Fila — Story caixinha — ${id}`, status: { status: "revisão" }, tags: [{ name: "caixinha" }], list: { id: CENTRAL_LIST_ID }, due_date: null, markdown_description: "Pergunta: x\n\nResposta:\ny", ...over });
function banco(tarefas: Record<string, any>, estadoHoje?: string) {
  const log: Array<[string, string, any]> = [];
  const f: any = async (p: string, init: RequestInit = {}) => {
    const m = init.method || "GET", body = init.body ? JSON.parse(String(init.body)) : null;
    log.push([m, p, body]);
    const id = p.match(/^\/task\/([^/?]+)/)?.[1];
    if (m === "PUT") return {};
    if (m === "GET" && id) return tarefas[id];
    if (p.startsWith(`/list/${CENTRAL_LIST_ID}/`)) return { tasks: Object.values(tarefas) };
    if (p.startsWith(`/list/${SISTEMA_LIST_ID}/`) && m === "GET" && estadoHoje && p.includes("caixinha-estado")) {
      const h = hojeSP();
      return { tasks: [{ id: "estado1", name: `[Caixinha] ${h.slice(8)}/${h.slice(5, 7)}`, creator: {}, description: JSON.stringify({ dia: h, estado: estadoHoje, frase: "" }), markdown_description: JSON.stringify({ dia: h, estado: estadoHoje, frase: "" }) }] };
    }
    if (p.startsWith(`/list/${SISTEMA_LIST_ID}/`) && m === "GET") return { tasks: [] };
    return {};
  };
  return { f, log };
}

test("aprovar para hoje põe a caixinha na data de hoje, mesmo acima da meta", async () => {
  limparCacheConfig();
  const h = hojeSP(), cheias = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`cheia${i}01`, post(`cheia${i}01`, { status: { status: "aprovado" }, due_date: String(dayStart(h) + 12 * 3600_000) })]));
  const b = banco({ ...cheias, nova00001: post("nova00001") });
  await aprovarCard("nova00001", b.f, { paraHoje: true });
  const put = b.log.find(([m, p]) => m === "PUT" && p === "/task/nova00001")!;
  assert.equal(put[2].status, "aprovado");
  assert.equal(put[2].due_date, dayStart(h) + 12 * 3600_000);
});

test("aprovar sem para hoje com o dia cheio vai para o dia seguinte", async () => {
  limparCacheConfig();
  const h = hojeSP(), cheias = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`cheia${i}01`, post(`cheia${i}01`, { status: { status: "aprovado" }, due_date: String(dayStart(h) + 12 * 3600_000) })]));
  const b = banco({ ...cheias, nova00001: post("nova00001") });
  await aprovarCard("nova00001", b.f);
  const put = b.log.find(([m, p]) => m === "PUT" && p === "/task/nova00001")!;
  assert.ok(put[2].due_date > dayStart(h) + 12 * 3600_000);
});

test("caixinha gerada para hoje fica em hoje ao aprovar, mesmo com o dia cheio", async () => {
  limparCacheConfig();
  const h = hojeSP(), noDia = String(dayStart(h) + 12 * 3600_000), cheias = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`cheia${i}01`, post(`cheia${i}01`, { status: { status: "aprovado" }, due_date: noDia })]));
  const b = banco({ ...cheias, nova00001: post("nova00001", { due_date: noDia, tags: [{ name: "caixinha" }, { name: "caixinha-movida" }] }) });
  await aprovarCard("nova00001", b.f);
  assert.equal(b.log.find(([m, p]) => m === "PUT" && p === "/task/nova00001")![2].due_date, Number(noDia));
});

test("gerar caixinhas leva texto limpo e destino; destino estranho vira fila", async () => {
  const b = banco({});
  await pedirGerarCaixinhas("", 5, "k", b.f, Date.now(), { texto: "  gere   sobre publicidade ", destino: "hoje" });
  const pedido = JSON.parse(b.log.find(([m]) => m === "POST")![2].description);
  assert.deepEqual([pedido.texto, pedido.destino, pedido.quantidade], ["gere sobre publicidade", "hoje", 5]);
  const c = banco({});
  await pedirGerarCaixinhas("", 5, "k", c.f, Date.now(), { texto: "x".repeat(500), destino: "lixo" });
  const p2 = JSON.parse(c.log.find(([m]) => m === "POST")![2].description);
  assert.equal(p2.destino, "fila"); assert.equal(p2.texto.length, 200);
});

test("estoque: conta dias seguidos prontos, acha o buraco e o que está no ar", () => {
  const hoje = "2026-11-04"; // quarta
  const card = (id: string, dia: string, status: string, nome = "Carrossel") => toCard(post(id, { name: `@k — ${dia.slice(8)}/${dia.slice(5, 7)} — ${nome} — ${id}`, status: { status }, tags: nome === "Story caixinha" ? [{ name: "caixinha" }] : [], due_date: String(dayStart(dia) + 12 * 3600_000) }));
  const cards = [card("f0000001", "2026-11-04", "aprovado"), card("f0000002", "2026-11-05", "aprovado"), card("f0000003", "2026-11-06", "revisão"), card("f0000004", "2026-11-02", "postado"), card("r0000001", "2026-11-04", "postado", "Reel"), card("s0000001", "2026-11-04", "aprovado", "Story caixinha")];
  const [feed, reels, stories] = estoqueAprovado(cards, hoje, { feed: 1, reels: 1, stories: 1 });
  assert.equal(feed.diasCobertos, 2); assert.deepEqual(feed.buraco, { dia: "2026-11-06", falta: 1 }); assert.equal(feed.noAr, 1); assert.equal(feed.emRevisao, 1); assert.equal(feed.metaSemana, 7);
  assert.equal(reels.diasCobertos, 1); assert.equal(reels.noAr, 1);
  assert.equal(stories.diasCobertos, 1);
});

test("fila: a de hoje fica fora da fila; dia encerrado não é oferecido como próximo", () => {
  const h = "2026-11-04", noDia = String(dayStart(h) + 12 * 3600_000);
  const cards = [toCard(post("hoje0001", { due_date: noDia })), toCard(post("fila0001"))];
  const aberto = montarFilaCaixinhas(cards, h, 10), fechado = montarFilaCaixinhas(cards, h, 10, true);
  assert.deepEqual(aberto.fila.map((c) => c.id), ["fila0001"]);
  assert.equal(aberto.proximoDia, h); assert.equal(fechado.proximoDia, "2026-11-05"); assert.equal(fechado.hojeEncerrado, true);
});
