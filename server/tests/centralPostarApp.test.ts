// Postar pelo app (card TI 17tqamf7f68): o card sai da fila do publicador, o painel reconhece o Reels pela legenda
// (1 leitura dos posts, guardada 60 s) e grava ig_media_id + postado. Sem rede: Meta e banco falsos.
import assert from "node:assert/strict";
import test from "node:test";
import * as svc from "../src/services/centralMarketingService";
import { legendaBate, conferirPostadosApp, postarPeloApp, jaPosteiApp, voltarParaPublicador, limparPostsRecentes, toCard, classificar, CENTRAL_LIST_ID, TAG_APP } from "../src/services/centralMarketingService";
process.env.CENTRAL_FONTE = "supabase"; // lidos na hora da chamada
process.env.META_IG_TOKEN_PUBLICAR = "t";
process.env.META_IG_ACCOUNT_ID = "1789";

const LEG = "Você olha os números da conta toda semana ou só quando a venda cai? Comenta DIAGNÓSTICO";
const desc = `Funil: TOPO\n\nLegenda pronta\n\n${LEG}\n\n#mercadolivre #ecommerce\n\nFontes: SOP`;
function banco(over: any = {}) {
  const t: any = { id: "86reel01", name: "@kaue.fontana — 20/11 — Reels — Frase (18h)", status: { status: "aprovado" }, tags: [], due_date: String(Date.now() + 86_400_000),
    list: { id: CENTRAL_LIST_ID }, markdown_description: desc, ig_media_id: null, attachments: [{ id: "v", title: "reels.mp4", extension: "mp4", url: "https://x.supabase.co/v.mp4" }, { id: "c", title: "capa-reel.jpg", extension: "jpg", url: "https://x.supabase.co/c.jpg" }], ...over };
  const log: string[] = [];
  const fetcher = async (path: string, init: any = {}) => {
    const m = init.method || "GET"; log.push(`${m} ${path}`);
    if (path.startsWith(`/task/${t.id}?`) || (path === `/task/${t.id}` && m === "GET")) return JSON.parse(JSON.stringify(t));
    if (path === `/task/${t.id}` && m === "PUT") { const b = JSON.parse(init.body); if (b.status) t.status = { status: b.status }; if (b.ig_media_id) t.ig_media_id = b.ig_media_id; return t; }
    const tag = path.match(/^\/task\/[^/]+\/tag\/(.+)$/);
    if (tag) { if (m === "POST") t.tags.push({ name: tag[1] }); else t.tags = t.tags.filter((g: any) => g.name !== tag[1]); return {}; }
    if (path.endsWith("/comment")) return {};
    if (path.includes("/comment")) return { comments: [] };
    return {};
  };
  return { t, log, fetcher };
}
const posts = (legenda: string, tipo = "REELS", em = Date.now() - 60_000) => async () => ({ data: [{ id: "17999000111", caption: legenda, permalink: "https://www.instagram.com/reel/ABC/", media_product_type: tipo, timestamp: new Date(em).toISOString() }] });

test("app: legenda bate pelo começo, sem hashtags e acentos; texto curto ou diferente não bate", () => {
  assert.ok(legendaBate(LEG + "\n\n#mercadolivre", "voce olha os numeros da conta toda semana ou so quando a venda cai? comenta diagnostico 🔥 #vendas"));
  assert.ok(!legendaBate(LEG, "Outro assunto completamente diferente sobre frete grátis e Full"));
  assert.ok(!legendaBate("curta", "curta"));
});

test("app: Postar pelo app tira o card da fila do publicador (stand-by + etiqueta) e devolve vídeo, capa e legenda", async () => {
  const { t, fetcher } = banco();
  const r = await postarPeloApp(t.id, "kaue@x", fetcher as any);
  assert.equal(t.status.status, "stand-by"); // o publicador só pega "aprovado"
  assert.ok(t.tags.some((g: any) => g.name === TAG_APP));
  assert.equal(r.video, "https://x.supabase.co/v.mp4");
  assert.equal(r.capa, "https://x.supabase.co/c.jpg");
  assert.match(r.legenda, /Você olha os números/);
  assert.equal(classificar(toCard(t), undefined), "agendados"); // continua à vista na fila
});

test("app: reconhece o Reels pela legenda, grava ig_media_id e postado; 1 leitura dos posts, guardada 60 s", async () => {
  limparPostsRecentes();
  const { t, fetcher } = banco({ status: { status: "stand-by" }, tags: [{ name: TAG_APP }] });
  let leituras = 0;
  const g = async (p: string, q: any) => { leituras++; assert.match(q.fields, /caption/); return posts(LEG + " #mercadolivre")(); };
  assert.equal(await conferirPostadosApp([toCard(t)], fetcher as any, Date.now(), g), 1);
  assert.equal(t.status.status, "postado");
  assert.equal(t.ig_media_id, "17999000111");
  assert.equal(await conferirPostadosApp([toCard(t)], fetcher as any, Date.now(), g), 0); // já tem o post: não procura de novo
  assert.equal(leituras, 1);
});

test("app: post diferente, antigo ou que não é Reels não marca nada", async () => {
  for (const g of [posts("Outra legenda que não tem nada a ver com este card aqui"), posts(LEG, "FEED"), posts(LEG, "REELS", Date.now() - 9 * 86_400_000)]) {
    limparPostsRecentes();
    const { t, fetcher } = banco({ status: { status: "stand-by" }, tags: [{ name: TAG_APP }] });
    assert.equal(await conferirPostadosApp([toCard(t)], fetcher as any, Date.now(), g), 0);
    assert.equal(t.status.status, "stand-by");
  }
});

test("app: Já postei marca na mão; Voltar desfaz só antes de postar e volta para aprovar", async () => {
  limparPostsRecentes();
  const a = banco({ status: { status: "stand-by" }, tags: [{ name: TAG_APP }] });
  svc.limparPostsRecentes();
  // sem o post na conta: marca postado sem id (a busca continua depois)
  const orig = (globalThis as any).fetch;
  (globalThis as any).fetch = async () => ({ ok: true, json: async () => ({ data: [] }) });
  try {
    const r = await jaPosteiApp(a.t.id, "kaue@x", a.fetcher as any);
    assert.equal(r.reconhecido, false);
    assert.equal(a.t.status.status, "postado");
    await assert.rejects(voltarParaPublicador(a.t.id, "kaue@x", a.fetcher as any), /já foi postado/);
    const b = banco({ status: { status: "stand-by" }, tags: [{ name: TAG_APP }] });
    await voltarParaPublicador(b.t.id, "kaue@x", b.fetcher as any);
    assert.equal(b.t.status.status, "revisão");
    assert.ok(!b.t.tags.some((g: any) => g.name === TAG_APP));
  } finally { (globalThis as any).fetch = orig; }
});

test("app: recusa card já publicado, sem vídeo ou que não é Reels", async () => {
  await assert.rejects(postarPeloApp("86reel01", "k", banco({ ig_media_id: "123456" }).fetcher as any), /já saiu/);
  await assert.rejects(postarPeloApp("86reel01", "k", banco({ attachments: [] }).fetcher as any), /não tem vídeo|Reels/);
  await assert.rejects(postarPeloApp("86reel01", "k", banco({ status: { status: "aprovado" }, tags: [{ name: "publicando" }] }).fetcher as any), /já saiu/);
});
