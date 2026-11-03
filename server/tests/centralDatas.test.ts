import assert from "node:assert/strict";
import test from "node:test";
import { alertas, avisosDatas, avisosDeDatas, caixinhaProvisoria, dayStart, definirHorarios, listCards, publicadoEmDe, situacaoDe, toCard, trocarHorario, type Card } from "../src/services/centralMarketingService";
import { criarFonteSupabase } from "../src/services/centralSupabaseFonte";

// Agora: 02/11/2026 às 15:00 em São Paulo.
const HOJE = "2026-11-02", NOW = dayStart(HOJE) + 15 * 3600_000, MIN = 60_000, H = 3600_000, LISTA = "901318391679";
const naHora = (dia: string, h: number, m = 0) => dayStart(dia) + h * H + m * MIN;
let seq = 0;
const diaDoNome = (due?: number | null) => new Date((due ?? naHora("2026-11-05", 18)) - 3 * H).toISOString().slice(5, 10).split("-").reverse().join("/");
function card(over: { nome?: string; status?: string; tags?: string[]; due?: number | null; ig?: string | null; updated?: number; id?: string } = {}): Card {
  return toCard({ id: over.id || `card${String(++seq).padStart(4, "0")}`, name: over.nome ?? `@kaue.fontana — ${diaDoNome(over.due)} — Carrossel — Tema do post`, status: { status: over.status ?? "aprovado" }, tags: (over.tags || []).map((name) => ({ name })),
    due_date: over.due === null ? null : String(over.due ?? naHora("2026-11-05", 18)), url: "u", date_updated: String(over.updated ?? NOW), ig_media_id: over.ig === undefined ? null : over.ig });
}
const CAIXINHA = "@kaue.fontana — 03/11 — Story caixinha — Qual ACOS é bom";
const sit = (c: Card, now = NOW) => situacaoDe(c, now).texto;
const regras = (c: Card[], now = NOW) => avisosDeDatas(c, now).map((a) => a.regra);

test("hora vem sempre do due: nome sem sufixo tem hora, sufixo divergente não manda", () => {
  assert.equal(card({ due: naHora("2026-11-05", 18) }).hour, "18h");
  assert.equal(card({ nome: "@kaue.fontana — 05/11 — Reel — Tema (10h)", due: naHora("2026-11-05", 18, 30) }).hour, "18h30");
  const semDue = card({ nome: "@kaue.fontana — 05/11 — Reel — Tema (10h)", due: null });
  assert.equal(semDue.hour, null); assert.equal(semDue.title, "Tema");
  assert.equal(card({ nome: "Sem padrão (19h)" }).title, "Sem padrão");
});

test("situacaoDe: cada frase combina com o que o publicador faz", () => {
  const futuro = naHora("2026-11-05", 18);
  assert.equal(sit(card({ due: futuro })), "Agendado para 05/11 às 18:00");
  assert.equal(sit(card({ status: "revisão", due: futuro })), "Em revisão: 05/11 às 18:00, só publica se aprovar");
  assert.equal(sit(card({ due: null })), "Aprovado sem data: não será publicado");
  assert.equal(sit(card({ due: NOW - 45 * MIN })), "Atrasado: ainda pode sair");
  assert.equal(sit(card({ due: NOW - 46 * MIN })), "Atrasado: não sai sozinho");
  assert.equal(sit(card({ due: NOW - 30 * 24 * H })), "Atrasado: não sai sozinho");
  assert.equal(sit(card({ tags: ["falha-publicacao"] })), "Falha ao publicar");
  assert.equal(sit(card({ tags: ["publicando"], updated: NOW - 16 * MIN })), "Travado");
  assert.equal(sit(card({ tags: ["publicando"], updated: NOW - 5 * MIN })), "Publicando agora");
  assert.equal(sit(card({ tags: ["sem-arte"] })), "Sem arte");
  assert.equal(sit(card({ tags: ["sem-arte"], due: NOW - 10 * MIN })), "Sem arte", "sem arte nunca é 'ainda pode sair'");
  const pub = card({ status: "postado", due: naHora(HOJE, 10), ig: "178" });
  assert.equal(sit(pub), "Publicado, previsto 10:00");
  assert.equal(sit({ ...pub, publicadoEm: naHora(HOJE, 10, 7) }), "Publicado às 10:07");
  assert.equal(sit(card({ status: "stand-by" })), "Stand-by");
  assert.equal(sit(card({ tags: ["video-3d"], status: "stand-by" })), "Vídeo 3D: fluxo próprio");
  assert.ok(card({}).situacao, "todo card sai com situação");
});

test("caixinha provisória (04:00 e 12:00) não tem hora nem aviso; sorteada tem", () => {
  for (const [h, dia] of [[4, "2026-11-03"], [12, "2026-11-03"], [4, HOJE], [12, HOJE]] as Array<[number, string]>) {
    for (const status of ["revisão", "aprovado"]) {
      const c = card({ nome: CAIXINHA, status, due: naHora(dia, h), tags: ["caixinha"] });
      assert.ok(caixinhaProvisoria(c)); assert.equal(c.hour, null);
      assert.deepEqual(regras([c]), [], `${status} ${dia} ${h}h`);
      assert.ok(!sit(c).includes(":00"), sit(c));
    }
  }
  const sorteada = card({ nome: CAIXINHA, due: naHora("2026-11-03", 14, 37), tags: ["caixinha"] });
  assert.equal(sorteada.hour, "14h37"); assert.equal(sit(sorteada), "Agendado para 03/11 às 14:37");
  // Dia já encerrado: aprovada não sai mais. Deixou de ser provisória.
  const vencida = card({ nome: CAIXINHA, due: naHora("2026-11-01", 12), tags: ["caixinha"] });
  assert.deepEqual(regras([vencida]), [2]); assert.equal(sit(vencida), "Atrasado: não sai sozinho");
  // Caixinha em revisão sem data é a fila dela.
  assert.deepEqual(regras([card({ nome: CAIXINHA, status: "revisão", due: null, tags: ["caixinha"] })]), []);
});

// Cada regra: o card ruim gera um aviso; corrigido, some.
const CASOS: Array<[number, string, Parameters<typeof card>[0], Parameters<typeof card>[0]]> = [
  [1, "aprovado sem data", { due: null }, {}],
  [2, "aprovado vencido, 2 h", { due: NOW - 2 * H }, {}],
  [2, "aprovado vencido, 40 dias", { due: NOW - 40 * 24 * H }, {}],
  [2, "aprovado vencido, na janela", { due: NOW - 20 * MIN }, {}],
  [3, "falha ao publicar", { tags: ["falha-publicacao"] }, {}],
  [3, "publicando travado", { tags: ["publicando"], updated: NOW - 16 * MIN }, { tags: ["publicando"], updated: NOW - 2 * MIN }],
  [4, "sem arte em menos de 24 h", { tags: ["sem-arte"], due: NOW + 5 * H }, { due: NOW + 5 * H }],
  [4, "arte a revisar em menos de 24 h", { tags: ["arte-revisar"], due: NOW + 23 * H }, { tags: ["arte-revisar"], due: NOW + 25 * H }],
  [5, "postado sem ig_media_id", { status: "postado", due: NOW - H }, { status: "postado", due: NOW - H, ig: "178" }],
  [5, "postado com data futura", { status: "postado", due: NOW + H, ig: "178" }, { status: "postado", due: NOW - H, ig: "178" }],
  [6, "revisão vencida", { status: "revisão", due: NOW - H }, { status: "revisão", due: NOW + H }],
  [6, "revisão sem data", { status: "revisão", due: null }, { status: "revisão", due: NOW + H }],
  [7, "ig_media_id com status aprovado", { ig: "178", due: NOW - H }, { status: "postado", ig: "178", due: NOW - H }],
  [9, "dia do nome diferente", { nome: "@kaue.fontana — 06/11 — Carrossel — Tema", due: naHora("2026-11-05", 18) }, { nome: "@kaue.fontana — 05/11 — Carrossel — Tema", due: naHora("2026-11-05", 18) }],
  [9, "hora do nome diferente", { nome: "@kaue.fontana — 05/11 — Reel — Tema (10h)", due: naHora("2026-11-05", 18) }, { nome: "@kaue.fontana — 05/11 — Reel — Tema (18h)", due: naHora("2026-11-05", 18) }],
  [10, "fora de 6h a 23h", { due: naHora("2026-11-05", 5) }, { due: naHora("2026-11-05", 6) }],
];
for (const [regra, nome, ruim, certo] of CASOS)
  test(`regra ${regra}: ${nome} gera um aviso; corrigido, some`, () => {
    const a = avisosDeDatas([card(ruim)], NOW);
    assert.deepEqual(a.map((x) => x.regra), [regra]);
    assert.ok(a[0].problema.length > 5 && a[0].acao.length > 5 && a[0].cardId);
    assert.deepEqual(regras([card(certo)]), []);
  });

test("regra 8: dois cards no mesmo horário; caixinhas e story contra feed ficam de fora", () => {
  const due = naHora("2026-11-05", 18);
  const [a, b] = [card({ due }), card({ due, status: "revisão" })];
  assert.deepEqual(regras([a, b]), [8]);
  assert.deepEqual(regras([a, card({ due: due + H })]), []);
  assert.deepEqual(regras([card({ nome: CAIXINHA, due: naHora("2026-11-03", 14, 37), tags: ["caixinha"] }), card({ nome: CAIXINHA, due: naHora("2026-11-03", 14, 37), tags: ["caixinha"] })]), []);
  assert.deepEqual(regras([a, card({ nome: "@kaue.fontana — 05/11 — Story bastidor — Tema", due })]), []);
});

test("avisos: nome sem hora não diverge; ficam de fora stand-by, gravar, coringa e vídeo 3D", () => {
  assert.deepEqual(regras([card({ nome: "@kaue.fontana — 05/11 — Carrossel — Sem hora no nome", due: naHora("2026-11-05", 18, 30) })]), []);
  assert.deepEqual(regras([card({ nome: "[NOTÍCIA] Sem dia no nome", due: naHora("2026-11-05", 18) })]), []);
  for (const over of [{ status: "stand-by", due: null }, { due: null, tags: ["gravar"] }, { due: null, tags: ["coringa"] }, { due: null, tags: ["video-3d"] }, { status: "revisão", due: NOW - H, tags: ["video-3d"] }])
    assert.deepEqual(regras([card(over)]), [], JSON.stringify(over));
});

test("avisos: um card com vários problemas gera só o mais importante; ordem por importância", () => {
  assert.deepEqual(regras([card({ due: NOW - H, nome: "@kaue.fontana — 09/11 — Carrossel — Tema (10h)" })]), [2]);
  assert.deepEqual(regras([card({ status: "revisão", due: NOW - H }), card({ due: null })]), [1, 6]);
});

test("avisos: modo ClickUp não informa ig_media_id e não acusa todo postado; post do tempo do Metricool também não", () => {
  const c = card({ status: "postado", due: NOW - H }); delete c.igMediaId;
  assert.deepEqual(regras([c]), []);
  assert.deepEqual(regras([card({ status: "postado", due: naHora("2026-10-30", 10) })]), []);
  assert.deepEqual(regras([card({ status: "postado", due: NOW - H, tags: ["publicado-api"] })]), []);
});

test("avisos: lê aprovado antigo e sem data além da janela, e segue até a 2ª página (ERR-2026-040)", async () => {
  const urls: string[] = [];
  const t = (id: string, status: string, due: number | null) => ({ id, name: `Post ${id}`, status: { status }, tags: [], due_date: due === null ? null : String(due), url: "u" });
  const pagina1 = Array.from({ length: 100 }, (_, i) => t(`cheio${i}`, "aprovado", NOW + (i + 1) * H));
  const fetcher: any = async (path: string) => {
    urls.push(path);
    const q = new URLSearchParams(path.split("?")[1]), page = Number(q.get("page"));
    if (q.get("due_date_gt")) return { tasks: [] };
    if (q.getAll("statuses[]")[0] === "aprovado") return { tasks: page === 0 ? pagina1 : page === 1 ? [t("semdatap2", "aprovado", null), t("antigop2", "aprovado", NOW - 90 * 24 * H)] : [] };
    return { tasks: page === 0 ? [t("revsem", "revisão", null), t("revcom", "revisão", NOW + H)] : [] };
  };
  const a = await avisosDatas(fetcher, NOW);
  assert.deepEqual(a.filter((x) => x.regra !== 10).map((x) => [x.regra, x.cardId]), [[1, "semdatap2"], [2, "antigop2"], [6, "revsem"]]);
  assert.ok(urls.some((u) => u.includes("statuses[]=aprovado") && u.includes("page=1")));
  assert.ok(!urls.some((u) => u.includes("sem_data")), "ClickUp não recebe parâmetro próprio");
});

test("definirHorarios lê todas as páginas de aprovados", async () => {
  const t = (id: string, due: number | null) => ({ id, name: `@kaue.fontana — 05/11 — Carrossel — ${id}`, status: { status: "aprovado" }, tags: [], due_date: due === null ? null : String(due), url: "u", list: { id: LISTA } });
  const puts: string[] = [];
  const fetcher: any = async (path: string, init: any = {}) => {
    if (init.method === "PUT") { puts.push(path); return {}; }
    if (path.startsWith("/task/")) return t(path.split("/")[2].split("?")[0], null);
    const q = new URLSearchParams(path.split("?")[1]);
    if (q.get("due_date_gt")) return { tasks: [] };
    return { tasks: Number(q.get("page")) === 0 ? Array.from({ length: 100 }, (_, i) => t(`comdata${i}`, NOW + (i + 1) * H)) : Number(q.get("page")) === 1 ? [t("semdata2", null)] : [] };
  };
  const r = await definirHorarios(fetcher, naHora("2026-12-01", 15));
  assert.deepEqual(r.map((x) => x.id), ["semdata2"]);
  assert.deepEqual(puts, ["/task/semdata2"]);
});

test("trocarHorario: sem padrão de 10h; grava hora e minutos no due e no nome", async () => {
  const puts: any[] = [];
  const fetcher: any = async (path: string, init: any = {}) => { if (init.method === "PUT") { puts.push(JSON.parse(init.body)); return {}; } return { id: "abc123", name: "@kaue.fontana — 05/11 — Reel — Tema", status: { status: "aprovado" }, tags: [], due_date: null, url: "u", list: { id: LISTA } }; };
  await trocarHorario("abc123", "2026-11-06", 18, fetcher, 30);
  assert.equal(puts[0].due_date, naHora("2026-11-06", 18, 30)); assert.equal(puts[0].name, "@kaue.fontana — 06/11 — Reel — Tema (18h30)");
  await trocarHorario("abc123", "2026-11-06", 9, fetcher);
  assert.equal(puts[1].due_date, naHora("2026-11-06", 9)); assert.equal(puts[1].name, "@kaue.fontana — 06/11 — Reel — Tema (9h)");
  await assert.rejects(trocarHorario("abc123", "2026-11-06", 9, fetcher, 60));
});

test("hora real: vem do comentário do publicador e chega ao selo pela listagem", async () => {
  const em = naHora("2026-10-20", 19, 51);
  assert.equal(publicadoEmDe([{ comment_text: "Sistema: nota", date: "1" }, { comment_text: "Publicado pelo publicador próprio (nuvem) em 20/10 às 19:51 — https://x", date: String(em) }]), em);
  assert.equal(publicadoEmDe([{ comment_text: "Publicado à mão", date: "1" }]), null);
  const fetcher: any = async () => ({ tasks: [{ id: "pub1", name: "Post", status: { status: "postado" }, tags: [], due_date: String(naHora("2026-10-20", 18)), url: "u", ig_media_id: "178" }, { id: "pub2", name: "Post 2", status: { status: "postado" }, tags: [], due_date: String(naHora("2026-10-20", 10)), url: "u", ig_media_id: null }] });
  fetcher.comentariosEmLote = async () => new Map([["pub1", [{ comment_text: "Publicado pelo publicador próprio", date: String(em) }]], ["pub2", []]]);
  const [a, b] = await listCards("2026-10-20", 1, fetcher).then((cs) => cs.sort((x, y) => x.id.localeCompare(y.id)));
  assert.equal(a.situacao?.texto, "Publicado às 19:51"); assert.equal(b.situacao?.texto, "Publicado, previsto 10:00");
});

test("fonte supabase: a listagem traz ig_media_id e sem_data filtra sem data", async () => {
  const pedidos: any[] = [], linhas = [{ id: "00000000-0000-4000-8000-000000000001", nome: "Post", status: "postado", tags: [], due_at: "2026-11-02T13:00:00Z", ig_media_id: "178", atualizado_em: "2026-11-02T13:00:00Z", criado_em: "2026-11-01T13:00:00Z", versao: 1 }];
  const construtor = (tabela: string): any => {
    const b: any = { then: (ok: any) => Promise.resolve({ data: tabela === "central_posts" ? linhas : [], error: null }).then(ok) };
    for (const m of ["select", "gt", "lt", "is", "in", "contains", "neq", "order", "range"]) b[m] = (...args: any[]) => { pedidos.push([tabela, m, ...args]); return b; };
    return b;
  };
  const fonte = criarFonteSupabase({ from: construtor }, { central: LISTA, sistema: "s" }, () => "t");
  const r = await fonte(`/list/${LISTA}/task?statuses[]=${encodeURIComponent("revisão")}&sem_data=true&page=0`);
  const sel = pedidos.find((p) => p[0] === "central_posts" && p[1] === "select");
  assert.ok(String(sel[2]).split(",").includes("ig_media_id"));
  assert.equal(r.tasks[0].ig_media_id, "178");
  assert.ok(pedidos.some((p) => p[1] === "is" && p[2] === "due_at" && p[3] === null));
  assert.equal(toCard(r.tasks[0]).igMediaId, "178");
});

test("alertas: texto não manda mais marcar postado à mão; caixinha provisória de hoje não acusa atraso", () => {
  const ig = { feed: 3, reels: 1, stories: 10, limite: null, erro: null };
  const a = alertas([card({ status: "aprovado", tags: ["programado"], due: NOW - 10 * MIN }), card({ due: NOW - 2 * H })], ig, NOW);
  assert.equal(a.length, 2);
  assert.ok(a.every((x) => !/marque como postado/i.test(x.detalhe)));
  assert.equal(a.filter((x) => x.nivel === "critico").length, 1);
  assert.deepEqual(alertas([card({ nome: CAIXINHA, status: "revisão", due: naHora(HOJE, 4), tags: ["caixinha"] })], ig, NOW).filter((x) => x.cardId), []);
});
