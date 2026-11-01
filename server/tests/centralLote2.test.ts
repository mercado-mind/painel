import assert from "node:assert/strict";
import test from "node:test";
import { insightsAprender, rodadasCorrecao, aplicarReorganizacao, aprovarCapa, cardDetalhe, CENTRAL_LIST_ID, descartarPost, detalhar, escolherDia, enquadrarCapa, lerConfig, limparCacheConfig, METAS, montarFilaCaixinhas, moverCaixinha, SISTEMA_LIST_ID, toCard } from "../src/services/centralMarketingService";

const cx = (id: string, dia: string | null, status = "aprovado", tags = ["caixinha"]) => toCard({ id, name: `@k — 03/11 — Story caixinha — ${id}`, status: { status }, tags: tags.map((name) => ({ name })), due_date: dia ? String(Date.parse(`${dia}T15:00:00Z`)) : null });
const dez = (dia: string, n = 10) => Array.from({ length: n }, (_, i) => cx(`a${dia.slice(-2)}${i}xx`, dia));

test("fila: 10 aprovadas fecham o dia; gravar não conta", () => {
  assert.equal(escolherDia(dez("2026-11-02", 9), "2026-11-02", 10), "2026-11-02");
  assert.equal(escolherDia(dez("2026-11-02"), "2026-11-02", 10), "2026-11-03");
  assert.equal(escolherDia([...dez("2026-11-02", 9), cx("gravar01", "2026-11-02", "aprovado", ["caixinha", "gravar"])], "2026-11-02", 10), "2026-11-02");
  assert.equal(escolherDia([], "2026-11-02", 10, true), "2026-11-03"); // hoje encerrada
  assert.throws(() => escolherDia([], "2026-11-02", 0));
});
test("fila: progresso, fila sem data e gravar à parte", () => {
  const f = montarFilaCaixinhas([...dez("2026-11-02", 8), cx("semdata1", null, "revisão"), cx("gravar01", null, "revisão", ["caixinha", "gravar"])], "2026-11-02", 10);
  assert.equal(f.hoje.aprovadas, 8); assert.equal(f.fila.length, 1); assert.equal(f.gravar.length, 1); assert.equal(f.proximoDia, "2026-11-02");
});
test("config: valor inválido cai no padrão; reels padrão é 1", () => {
  const c = lerConfig(JSON.stringify({ metas: { reels: "9", feed: 3, stories: 99 }, regras: { azul_max: 1 } }));
  assert.deepEqual(c.metas, { feed: 3, reels: 1, stories: 10, caixinhas: 10 }); assert.equal(c.regras.azul_max, 1);
  limparCacheConfig(); assert.equal(METAS.reels, 1);
});
function fake(tarefas: Record<string, any>) {
  const log: Array<[string, string, any]> = [];
  const f: any = async (p: string, init: RequestInit = {}) => { const m = init.method || "GET"; log.push([m, p, init.body ? JSON.parse(String(init.body)) : null]);
    const id = p.match(/^\/task\/([^/?]+)/)?.[1]; if (m === "GET" && id) return tarefas[id]; if (p.startsWith("/list/")) return { tasks: [] }; return {}; };
  return { f, log };
}
const post = (over: any = {}) => ({ id: "card0001", name: "@k — 03/11 — Reel — T (18h)", status: { status: "revisão" }, tags: [], list: { id: CENTRAL_LIST_ID }, attachments: [], due_date: String(Date.parse("2026-11-03T21:00:00Z")), ...over });
test("descartar: motivo obrigatório, fecha, etiqueta e comenta; postado não", async () => {
  const { f, log } = fake({ card0001: post() });
  await assert.rejects(descartarPost("card0001", "x", "k", f));
  await descartarPost("card0001", "tema repetido", "k", f);
  assert.ok(log.some(([m, p, b]) => m === "PUT" && b?.status === "fechado") && log.some(([, p]) => p.endsWith("/tag/descartado")) && log.some(([, , b]) => /^Descartado.*tema repetido/.test(b?.comment_text || "")));
  await assert.rejects(descartarPost("card0002", "tema repetido", "k", fake({ card0002: post({ id: "card0002", status: { status: "postado" } }) }).f));
});
test("capa: sai dos slides, aviso no validador, sem trava", () => {
  const anexos = [{ title: "capa-reel.jpg", extension: "jpg", url: "c" }, { title: "v.mp4", extension: "mp4", url: "v" }];
  const d = detalhar(post({ attachments: anexos, midia_tipos: ["imagem", "video"] }));
  assert.equal(d.capa, "c"); assert.deepEqual(d.imagens, []); assert.ok(d.checagens.some((c) => /Capa aprovada/.test(c.regra) && !c.ok));
});
test("capa: aprovar limpa correção; enquadrar recusa não JPEG", async () => {
  const anexos = [{ title: "capa-reel.jpg", extension: "jpg", url: "c" }, { title: "v.mp4", extension: "mp4", url: "v" }];
  const { f, log } = fake({ card0001: post({ attachments: anexos, tags: [{ name: "capa-correcao" }] }) });
  await aprovarCapa("card0001", f);
  assert.ok(log.some(([m, p]) => m === "POST" && p.endsWith("capa-aprovada")) && log.some(([m, p]) => m === "DELETE" && p.endsWith("capa-correcao")));
  await assert.rejects(enquadrarCapa("card0001", "data:image/png;base64,AAAA", f));
  await assert.rejects(enquadrarCapa("card0001", `data:image/jpeg;base64,${Buffer.from("nao").toString("base64")}`, f));
});
const AGORA = Date.parse("2026-11-01T15:00:00Z");
const reorg = (prop: any, tags = ["reorganizar-pronta"], criado = AGORA) => ({ id: "ev000001", name: "[Reorganizar] 2026-11-02", list: { id: SISTEMA_LIST_ID }, tags: tags.map((name) => ({ name })), date_created: String(criado), description: JSON.stringify({ proposta: prop }) });
const mud = { id: "card0001", nome: "n", de_dia: "2026-11-03", de_hora: 18, dia: "2026-11-04", hora: 18, status: "revisão", motivo: "" };
test("reorganizar: só aplica pronta, sem bloqueio; aprovado exige confirmação; postado e horário mudado são pulados", async () => {
  await assert.rejects(aplicarReorganizacao("ev000001", false, fake({ ev000001: reorg({ mudancas: [mud], bloqueios: ["x"] }) }).f, AGORA));
  await assert.rejects(aplicarReorganizacao("ev000001", false, fake({ ev000001: reorg({ mudancas: [mud], bloqueios: [] }, ["reorganizar-erro"]) }).f, AGORA));
  await assert.rejects(aplicarReorganizacao("ev000001", false, fake({ ev000001: reorg({ mudancas: [mud], bloqueios: [] }, undefined, AGORA - 90_000_000) }).f, AGORA));
  const ok = fake({ ev000001: reorg({ mudancas: [mud], bloqueios: [] }), card0001: post() });
  assert.equal((await aplicarReorganizacao("ev000001", false, ok.f, AGORA)).aplicadas, 1);
  assert.ok(ok.log.some(([m, p, b]) => m === "PUT" && p === "/task/card0001" && /04\/11/.test(b?.name)));
  for (const c of [post({ status: { status: "aprovado" } }), post({ status: { status: "postado" } }), post({ due_date: String(Date.parse("2026-11-05T21:00:00Z")) })]) {
    const r = await aplicarReorganizacao("ev000001", false, fake({ ev000001: reorg({ mudancas: [mud], bloqueios: [] }), card0001: c }).f, AGORA);
    assert.equal(r.aplicadas, 0); assert.equal(r.puladas.length, 1);
  }
  assert.equal((await aplicarReorganizacao("ev000001", true, fake({ ev000001: reorg({ mudancas: [mud], bloqueios: [] }), card0001: post({ status: { status: "aprovado" } }) }).f, AGORA)).aplicadas, 1);
});

test("aprender: sinal abaixo do mínimo, dado acima, sem medição sem dados", () => {
  const med = (i: number, formato: string, hora: number, funil: string | null, extra = {}) => ({ ig_media_id: String(i), formato, dia: "2026-10-20", hora, funil, metricas: { reach: 1000, saved: i, shares: 1, ...extra } });
  const vazio = insightsAprender([], { publicados: 0, previstos: 0 });
  assert.equal(vazio.find((x) => x.id === "formato")!.confianca, "sem medição");
  assert.equal(vazio.find((x) => x.id === "funil")!.confianca, "sem medição");
  const poucos = insightsAprender([1, 2, 3].map((i) => med(i, "Cinema", 10, null)), { publicados: 3, previstos: 3 });
  assert.equal(poucos.find((x) => x.id === "formato")!.confianca, "sinal");
  assert.match(poucos.find((x) => x.id === "formato")!.texto, /sinal, n=3/);
  assert.match(poucos.find((x) => x.id === "execucao")!.texto, /3 publicados de 3/);
  const cinco = insightsAprender([1, 2, 3, 4, 5].map((i) => med(i, "Cinema", 12, null, { follows: 2 })), { publicados: 8, previstos: 9 });
  const f = cinco.find((x) => x.id === "formato")!;
  assert.equal(f.confianca, "dado"); assert.match(f.texto, /Cinema: 4 salvos/); // mediana (3+1)/1000*1000
  assert.equal(cinco.find((x) => x.id === "topo")!.n, 5); // 12h sem funil conta como topo
  assert.match(cinco.find((x) => x.id === "funil")!.texto, /10 seguidores/);
});
test("rodadas: conta pedido real; ✅, notícia expirada, teste e varredura ficam fora", () => {
  const r = rodadasCorrecao(new Map([
    ["a", [{ comment_text: "Correção pedida pela Central: x" }, { comment_text: "tira o cara do slide 2" }, { comment_text: "✅ feito" }]],
    ["b", [{ comment_text: "Notícia expirada, card arquivado" }, { comment_text: "Correção: feito" }]],
    ["c", [{ comment_text: "muda a capa" }]]]));
  assert.deepEqual(r, { postsCorrigidos: 2, pedidos: 3, rodadasPorPost: 1.5, comDuasOuMais: 1 });
});
