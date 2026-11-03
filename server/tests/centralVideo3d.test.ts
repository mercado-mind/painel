import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { andamentoV3d, excluirVideo3d, aprovarCard, aprovarPautaV3d, aprovarVideoV3d, CENTRAL_LIST_ID, corrigirV3d, dayStart, desfazerGravei, descartarPost, detalheVideo3d, editarLegenda, estadoV3d, filaAprovacao, hashPlanoV3d, jaGravei, limparCacheFila, listCards, localDay, montarFila, montarFilaCaixinhas, painelVideos3d, pedirCorrecao, pedirGerarCaixinhas, pedirRodada, pedirVideo3d, secoesV3d, SISTEMA_LIST_ID, tentarDeNovoV3d, textoLivreV3d, toCard, trocarHorario, vouGravar } from "../src/services/centralMarketingService";
import { criarFonteSupabase } from "../src/services/centralSupabaseFonte";

const NOW = Date.parse("2026-11-02T15:00:00Z"), HOJE = localDay(NOW), ONTEM = NOW - 86_400_000;
const PAUTA = "## Tema\nMercado Mind Club\n\n## Roteiro\n1. Gancho: Abertura\n\n## Direção\nCena 1\n\n## Legenda pronta\nTexto da legenda #mercadolivre\n\n## Notas para o Kaue\nConfirmar: nada\n\n## Fontes\nSOP\n\n## Plano\n```json\n{\"frases\":[]}\n```";
const video = (id: string, estado: string, over: any = {}) => ({ id, name: `@kaue.fontana — Fila — Vídeo 3D — ${id}`, status: { status: "stand-by" }, tags: [{ name: "video-3d" }, { name: estado }], list: { id: CENTRAL_LIST_ID }, markdown_description: PAUTA, date_created: String(NOW - 3600_000), date_updated: String(NOW - 60_000), attachments: [], ...over });
// Banco em memória que aplica de verdade etiquetas, status e comentários.
function banco(iniciais: any[] = []) {
  const tarefas = new Map<string, any>(iniciais.map((t) => [t.id, t])), comentarios = new Map<string, any[]>(), log: Array<[string, string, any]> = [];
  const f: any = async (p: string, init: RequestInit = {}) => {
    const m = init.method || "GET", body = init.body ? JSON.parse(String(init.body)) : null;
    log.push([m, p, body]);
    const [rota] = p.split("?");
    let x: RegExpMatchArray | null;
    if ((x = rota.match(/^\/task\/([^/]+)\/comment$/))) {
      if (m === "POST") { comentarios.set(x[1], [...(comentarios.get(x[1]) || []), { id: String(log.length), comment_text: body.comment_text, date: String(NOW) }]); return {}; }
      return { comments: comentarios.get(x[1]) || [] };
    }
    if ((x = rota.match(/^\/task\/([^/]+)\/tag\/(.+)$/))) {
      const t = tarefas.get(x[1]);
      t.tags = m === "DELETE" ? t.tags.filter((g: any) => g.name !== x![2]) : t.tags.some((g: any) => g.name === x![2]) ? t.tags : [...t.tags, { name: x[2] }];
      return {};
    }
    if ((x = rota.match(/^\/task\/([^/]+)$/))) {
      const t = tarefas.get(x[1]);
      if (m === "PUT" && body.status) t.status = { status: body.status };
      return t;
    }
    if (rota === `/list/${CENTRAL_LIST_ID}/task` && m === "POST") {
      const t = { id: `novo${tarefas.size + 1}0`, name: body.name, status: { status: body.status }, tags: body.tags.map((name: string) => ({ name })), list: { id: CENTRAL_LIST_ID }, markdown_description: body.description, date_created: String(NOW), date_updated: String(NOW), attachments: [] };
      tarefas.set(t.id, t);
      return t;
    }
    if (rota === `/list/${CENTRAL_LIST_ID}/task`) {
      const q = new URLSearchParams(p.split("?")[1] || "");
      const tag = q.get("tags[]");
      return { tasks: Number(q.get("page") || 0) ? [] : [...tarefas.values()].filter((t) => !tag || t.tags.some((g: any) => g.name === tag)) };
    }
    if (rota.startsWith(`/list/${SISTEMA_LIST_ID}/`)) return { tasks: [] };
    return {};
  };
  return { f, log, tarefas, comentarios };
}
const nomesTags = (t: any) => t.tags.map((g: any) => g.name);
const estadoTags = (t: any) => nomesTags(t).filter((n: string) => n.startsWith("v3d-") || n === "video-aprovado");

test("video3d: estado vem da etiqueta e o mais adiantado vence se sobrar etiqueta", () => {
  assert.equal(estadoV3d(["video-3d", "v3d-pauta"]), "pauta");
  assert.equal(estadoV3d(["video-3d", "v3d-pauta", "v3d-video-pedido"]), "video-pedido");
  assert.equal(estadoV3d(["video-3d", "v3d-erro", "v3d-video-andamento"]), "erro");
  assert.equal(estadoV3d(["video-3d", "video-aprovado"]), "aprovado");
});

test("video3d: seções da descrição, com o pedido antes do primeiro título", () => {
  const s = secoesV3d(`Quero um vídeo\n\n${PAUTA}`);
  assert.equal(s.pedido, "Quero um vídeo");
  assert.equal(s.tema, "Mercado Mind Club");
  assert.equal(s.direcao, "Cena 1");
  assert.equal(s.notas, "Confirmar: nada");
  assert.match(s.plano, /frases/);
});

test("video3d: texto livre não vira título nem crase, recusa chave e passa do limite", () => {
  assert.equal(textoLivreV3d("## Plano\n`rm -rf`  ", 3, 1000, "x"), "Plano\n'rm -rf'");
  assert.throws(() => textoLivreV3d("use sk-abcdefghijklmnopqrstuvwx1234", 3, 1000, "x"), /chave ou senha/);
  assert.throws(() => textoLivreV3d("a".repeat(1001), 3, 1000, "x"), /limite é 1000/);
  assert.throws(() => textoLivreV3d("oi", 10, 1000, "Escreva"), /Escreva/);
});

test("video3d: pedido cria o card em stand-by, com uma etiqueta de estado e sem data", async () => {
  const b = banco();
  const { id } = await pedirVideo3d("Quero um vídeo para a Mercado Mind Club", "kaue@x", b.f, NOW);
  const t = b.tarefas.get(id);
  assert.equal(t.status.status, "stand-by");
  assert.deepEqual(nomesTags(t), ["video-3d", "v3d-roteiro-pedido"]);
  assert.equal(t.due_date, undefined);
  assert.equal(toCard(t).formato, "reel");
  assert.equal(t.name, "@kaue.fontana — Fila — Vídeo 3D — Quero um vídeo para a Mercado Mind Club");
  assert.match(b.comentarios.get(id)![0].comment_text, /^Sistema:/);
});

test("video3d: 1 pedido aberto; o parado não prende, mas segue na fila", async () => {
  const aberto = banco([video("aberto01", "v3d-roteiro-andamento")]);
  await assert.rejects(pedirVideo3d("Quero um vídeo novo sobre o clube", "k", aberto.f, NOW), /em andamento/);
  const parado = banco([video("parado01", "v3d-video-pedido", { date_updated: String(NOW - 9 * 3600_000) })]);
  assert.equal((await painelVideos3d(parado.f, NOW)).cards[0].parado, true);
  await pedirVideo3d("Quero um vídeo novo sobre o clube", "k", parado.f, NOW);
  // 30 min não é parado em vídeo
  const recente = banco([video("video0001", "v3d-video-andamento", { date_updated: String(NOW - 3600_000) })]);
  assert.equal((await painelVideos3d(recente.f, NOW)).cards[0].parado, false);
});

test("video3d: limite de 5 roteiros por dia, contando descartados; ontem não conta", async () => {
  const b = banco([video("fechado1", "v3d-erro", { status: { status: "fechado" } })]);
  b.comentarios.set("fechado1", Array.from({ length: 5 }, (_, i) => ({ id: String(i), comment_text: "Sistema: roteiro do vídeo 3D pedido por k em 02/11 10:00.", date: String(NOW - 1000) })));
  await assert.rejects(pedirVideo3d("Quero um vídeo novo sobre o clube", "k", b.f, NOW), /5 roteiros/);
  assert.equal((await painelVideos3d(b.f, NOW)).limites.roteiros.usados, 5);
  b.comentarios.set("fechado1", b.comentarios.get("fechado1")!.map((c) => ({ ...c, date: String(ONTEM) })));
  await pedirVideo3d("Quero um vídeo novo sobre o clube", "k", b.f, NOW);
});

test("video3d: aprovar pauta com hash certo pede o vídeo; hash velho dá 409 e não muda nada", async () => {
  const b = banco([video("pauta0001", "v3d-pauta")]);
  await assert.rejects(aprovarPautaV3d("pauta0001", "hashvelho", "k", b.f, NOW), (e: any) => e.status === 409);
  assert.deepEqual(estadoTags(b.tarefas.get("pauta0001")), ["v3d-pauta"]);
  await aprovarPautaV3d("pauta0001", hashPlanoV3d(PAUTA), "k", b.f, NOW);
  assert.deepEqual(estadoTags(b.tarefas.get("pauta0001")), ["v3d-video-pedido"]);
  assert.equal(b.tarefas.get("pauta0001").status.status, "stand-by");
  assert.ok(b.comentarios.get("pauta0001")!.every((c) => c.comment_text.startsWith("Sistema:")));
});

test("video3d: limite de 3 vídeos por dia e pauta sem plano não aprova", async () => {
  const b = banco([video("pauta0001", "v3d-pauta"), video("feito0001", "video-aprovado")]);
  b.comentarios.set("feito0001", Array.from({ length: 3 }, (_, i) => ({ id: String(i), comment_text: "Sistema: vídeo 3D pedido por k.", date: String(NOW - 1000) })));
  await assert.rejects(aprovarPautaV3d("pauta0001", hashPlanoV3d(PAUTA), "k", b.f, NOW), /3 vídeos/);
  const semPlano = "## Tema\nx", c = banco([video("pauta0002", "v3d-pauta", { markdown_description: semPlano })]);
  await assert.rejects(aprovarPautaV3d("pauta0002", hashPlanoV3d(semPlano), "k", c.f, NOW), /sem o plano/);
});

test("video3d: aprovar pauta fora do estado é recusado", async () => {
  const b = banco([video("andando01", "v3d-roteiro-andamento")]);
  await assert.rejects(aprovarPautaV3d("andando01", hashPlanoV3d(PAUTA), "k", b.f, NOW), /não está esperando/);
});

test("video3d: correção volta ao roteiro e são no máximo 3 por card", async () => {
  const b = banco([video("pauta0001", "v3d-pauta")]);
  await corrigirV3d("pauta0001", "Troca o gancho", "k", b.f, NOW);
  assert.deepEqual(estadoTags(b.tarefas.get("pauta0001")), ["v3d-roteiro-pedido"]);
  assert.match(b.comentarios.get("pauta0001")![0].comment_text, /^Correção pedida pela Central/);
  const c = banco([video("pronto001", "v3d-video-pronto")]);
  c.comentarios.set("pronto001", Array.from({ length: 3 }, (_, i) => ({ id: String(i), comment_text: `Correção pedida pela Central de Marketing (k):\nx${i}`, date: String(ONTEM) })));
  await assert.rejects(corrigirV3d("pronto001", "Mais uma", "k", c.f, NOW), /3 correções/);
  assert.equal((await detalheVideo3d("pronto001", c.f, NOW)).correcoes, 3);
});

test("video3d: aprovar o vídeo grava video-aprovado, segue em stand-by e exige o arquivo", async () => {
  const sem = banco([video("pronto001", "v3d-video-pronto")]);
  await assert.rejects(aprovarVideoV3d("pronto001", "k", sem.f, NOW), /sem o arquivo/);
  const b = banco([video("pronto002", "v3d-video-pronto", { attachments: [{ extension: "mp4", url: "https://x/v.mp4" }] })]);
  await aprovarVideoV3d("pronto002", "k", b.f, NOW);
  const t = b.tarefas.get("pronto002");
  assert.deepEqual(estadoTags(t), ["video-aprovado"]);
  assert.equal(t.status.status, "stand-by");
  assert.ok(!b.log.some(([m, , body]) => m === "PUT" && body?.status === "aprovado"));
  assert.ok(nomesTags(t).includes("video-3d"));
});

test("video3d: tentar de novo volta à pauta se já há plano e ao roteiro se não há", async () => {
  const b = banco([video("erro00001", "v3d-erro")]);
  assert.deepEqual(await tentarDeNovoV3d("erro00001", "k", b.f, NOW), { estado: "pauta" });
  assert.deepEqual(estadoTags(b.tarefas.get("erro00001")), ["v3d-pauta"]);
  const c = banco([video("erro00002", "v3d-erro", { markdown_description: "Quero um vídeo" })]);
  assert.deepEqual(await tentarDeNovoV3d("erro00002", "k", c.f, NOW), { estado: "roteiro-pedido" });
});

test("video3d: o motivo do erro vem do comentário Sistema, sem o prefixo e sem os registros nossos", async () => {
  const b = banco([video("erro00001", "v3d-erro")]);
  b.comentarios.set("erro00001", [{ id: "1", comment_text: "Sistema: roteiro do vídeo 3D pedido por k.", date: String(NOW - 2000) }, { id: "2", comment_text: "Sistema: o VoiceStudio não respondeu.", date: String(NOW - 1000) }]);
  assert.equal((await detalheVideo3d("erro00001", b.f, NOW)).motivoErro, "o VoiceStudio não respondeu.");
});

test("video3d: descartar tira da fila do Mac e sai do painel", async () => {
  const b = banco([video("pedido001", "v3d-roteiro-pedido")]);
  await descartarPost("pedido001", "Não quero mais", "k", b.f);
  assert.deepEqual(estadoTags(b.tarefas.get("pedido001")), []);
  assert.equal((await painelVideos3d(b.f, NOW)).cards.length, 0);
});

test("travas: nenhum caminho comum aprova, corrige ou agenda card de vídeo 3D", async () => {
  const b = banco([video("pronto001", "v3d-video-pronto", { status: { status: "revisão" } })]);
  await assert.rejects(aprovarCard("pronto001", b.f), /fluxo próprio/);
  await assert.rejects(aprovarCard("pronto001", b.f, { paraHoje: true }), /fluxo próprio/);
  await assert.rejects(pedirCorrecao("pronto001", "muda isso", "k", b.f), /fluxo próprio/);
  await assert.rejects(trocarHorario("pronto001", "2026-11-10", 10, b.f), /fluxo próprio/);
  await assert.rejects(editarLegenda("pronto001", "Nova legenda", "Texto da legenda #mercadolivre", "k", b.f, NOW), /fluxo próprio/);
  await assert.rejects(vouGravar("pronto001", b.f), /fluxo próprio/);
  const rodada = await pedirRodada("k", b.f, NOW, ["pronto001"]).catch((e) => e);
  assert.match(rodada.message, /fluxo próprio/);
  assert.ok(!b.log.some(([m, , body]) => m === "PUT" && body?.status === "aprovado"));
  assert.equal(b.comentarios.get("pronto001"), undefined);
});

test("travas: descrição com 'Status: ao_vivo' não transforma vídeo 3D em caixinha para gravar", () => {
  assert.equal(toCard(video("pronto001", "v3d-pauta", { markdown_description: "Status: ao_vivo" })).gravar, null);
});

test("travas: card de vídeo 3D com data fica fora da grade, das filas e do Aprovar", async () => {
  limparCacheFila();
  const due = String(dayStart(HOJE) + 10 * 3600_000);
  const b = banco([video("pronto001", "v3d-video-pronto", { status: { status: "revisão" }, due_date: due }),
    { id: "comum0001", name: "@kaue.fontana — 02/11 — Carrossel — Flex (10h)", status: { status: "revisão" }, tags: [], list: { id: CENTRAL_LIST_ID }, due_date: due }]);
  assert.deepEqual((await listCards(HOJE, 91, b.f)).map((c) => c.id), ["comum0001"]);
  const fila = await filaAprovacao(b.f, Date.now(), false, 0);
  assert.ok(!fila.itens.some((i) => i.id === "pronto001"));
  // Mesmo que chegue, em stand-by não entra na fila
  assert.equal(montarFila([toCard(video("x00000001", "v3d-pauta", { due_date: due }))], new Map(), NOW).itens.length, 0);
});

test("fonte supabase: cria só card de vídeo 3D, em stand-by e sem data", async () => {
  const linhas: any[] = [], audit: any[] = [];
  const builder = (tab: string) => { const b: any = { insert: (r: any) => { if (tab === "central_posts") { const n = { id: "00000000-0000-4000-8000-000000000001", versao: 1, criado_em: new Date(NOW).toISOString(), atualizado_em: new Date(NOW).toISOString(), ...r }; linhas.push(n); b.res = n; } else audit.push(r); return b; }, select: () => b, single: () => b, then: (ok: any) => ok({ data: b.res ?? null, error: null }) }; return b; };
  const f = criarFonteSupabase({ from: builder }, { central: CENTRAL_LIST_ID, sistema: SISTEMA_LIST_ID });
  await assert.rejects(f(`/list/${CENTRAL_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: "x", tags: ["caixinha"] }) }), /só cria card de vídeo 3D/);
  const t = await f(`/list/${CENTRAL_LIST_ID}/task`, { method: "POST", body: JSON.stringify({ name: "@kaue.fontana — Fila — Vídeo 3D — x", description: "Pedido", status: "stand-by", tags: ["video-3d", "v3d-roteiro-pedido"] }) });
  assert.equal(linhas[0].status, "stand-by");
  assert.equal(linhas[0].descricao_md, "Pedido");
  assert.equal(linhas[0].criado_por, "painel");
  assert.equal(linhas[0].due_at, undefined);
  assert.equal(audit.length, 1);
  assert.equal(t.due_date, null);
});

const cx = (id: string, over: any = {}) => ({ id, name: `@kaue.fontana — 03/11 — Story caixinha — ${id}`, status: { status: "revisão" }, tags: [{ name: "caixinha" }, { name: "gravar" }], list: { id: CENTRAL_LIST_ID }, ...over });

test("para gravar: a lista acumula todos os dias e separa o que ele escolheu", () => {
  const dias = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-08"];
  const cards = dias.flatMap((d, i) => [
    toCard(cx(`vou${i}00001`, { status: { status: "stand-by" }, due_date: String(dayStart(d) + 12 * 3600_000), tags: [{ name: "caixinha" }, { name: "gravar" }, { name: "vou-gravar" }] })),
    toCard(cx(`sug${i}00001`, { due_date: String(dayStart(d) + 12 * 3600_000) })),
  ]);
  const f = montarFilaCaixinhas(cards, HOJE, 10);
  assert.equal(f.gravar.length, 8);
  assert.equal(f.gravar.filter((c) => c.vouGravar).length, 4);
  assert.ok(!f.fila.some((c) => c.gravar));
});

test("para gravar: gravada e descartada saem da lista; só a gravada vai para Já gravadas", () => {
  const gravada = toCard(cx("gravada01", { status: { status: "fechado" }, tags: [{ name: "caixinha" }, { name: "gravar" }, { name: "gravei" }] }));
  const descartada = toCard(cx("descarta1", { status: { status: "fechado" }, tags: [{ name: "caixinha" }, { name: "gravar" }, { name: "descartado" }] }));
  const f = montarFilaCaixinhas([gravada, descartada, toCard(cx("aberta001"))], HOJE, 10);
  assert.deepEqual(f.gravar.map((c) => c.id), ["aberta001"]);
  assert.deepEqual(f.gravados.map((c) => c.id), ["gravada01"]);
});

test("já gravei fecha sem apagar e desfazer volta para onde estava", async () => {
  const b = banco([cx("vougrava1", { status: { status: "stand-by" }, tags: [{ name: "caixinha" }, { name: "gravar" }, { name: "vou-gravar" }] }), cx("sugest001")]);
  await jaGravei("vougrava1", b.f);
  assert.equal(b.tarefas.get("vougrava1").status.status, "fechado");
  assert.ok(nomesTags(b.tarefas.get("vougrava1")).includes("gravei"));
  await desfazerGravei("vougrava1", b.f);
  assert.equal(b.tarefas.get("vougrava1").status.status, "stand-by");
  assert.ok(!nomesTags(b.tarefas.get("vougrava1")).includes("gravei"));
  await jaGravei("sugest001", b.f);
  await desfazerGravei("sugest001", b.f);
  assert.equal(b.tarefas.get("sugest001").status.status, "revisão");
});

test("já gravei recusa quem não é para gravar e vídeo 3D", async () => {
  const b = banco([{ id: "comum0001", name: "@kaue.fontana — 03/11 — Story caixinha — x", status: { status: "revisão" }, tags: [{ name: "caixinha" }], list: { id: CENTRAL_LIST_ID } }, video("video0001", "v3d-pauta")]);
  await assert.rejects(jaGravei("comum0001", b.f), /não é uma caixinha para gravar/);
  await assert.rejects(jaGravei("video0001", b.f), /não é uma caixinha para gravar/);
  await assert.rejects(desfazerGravei("comum0001", b.f), /não é uma caixinha para gravar/);
});

test("gerar para gravar leva modo no pedido; publicar não leva e modo estranho é ignorado", async () => {
  const pedidos: any[] = [];
  const f: any = async (p: string, init: RequestInit = {}) => { if (init.method === "POST") pedidos.push(JSON.parse(String(init.body))); return { tasks: [] }; };
  await pedirGerarCaixinhas("", 5, "k", f, NOW, { texto: "ads", destino: "hoje", modo: "gravar" });
  assert.equal(JSON.parse(pedidos[0].description).modo, "gravar");
  assert.equal(JSON.parse(pedidos[0].description).destino, "hoje");
  await pedirGerarCaixinhas("", 5, "k", f, NOW, { destino: "fila" });
  assert.equal(JSON.parse(pedidos[1].description).modo, undefined);
  await pedirGerarCaixinhas("", 5, "k", f, NOW, { destino: "fila", modo: "publicar-tudo" });
  assert.equal(JSON.parse(pedidos[2].description).modo, undefined);
});

test("andamento: o último aviso do Mac vale e texto ruim não quebra", () => {
  const c = (t: string, date: number) => ({ comment_text: t, date });
  assert.equal(andamentoV3d([]), null);
  assert.equal(andamentoV3d([c("Sistema: andamento {quebrado", 1)]), null);
  assert.equal(andamentoV3d([c('Sistema: andamento {"etapa":"apaga-tudo","n":1,"total":1,"falta_s":9,"em":1}', 1)]), null);
  const a = andamentoV3d([c('Sistema: andamento {"etapa":"voz","n":1,"total":6,"falta_s":500,"em":10}', 1), c('Sistema: andamento {"etapa":"render","n":2,"total":6,"falta_s":300,"em":20}', 2)]);
  assert.deepEqual(a, { etapa: "render", rotulo: "Montando as cenas", n: 2, total: 6, faltaS: 300, em: 20000 });
});

test("excluir: não mexe no que está sendo gerado; o resto vira descarte", async () => {
  const chamadas: string[] = [];
  const f = (tag: string) => (async (url: string, opt?: any) => {
    chamadas.push(`${opt?.method || "GET"} ${url}`);
    return { id: "abc123", list: { id: CENTRAL_LIST_ID }, name: "@kaue.fontana — Fila — Vídeo 3D — x", status: { status: "stand-by" }, tags: [{ name: "video-3d" }, { name: tag }], attachments: [], comments: [] };
  }) as any;
  await assert.rejects(excluirVideo3d("abc123", "k", f("v3d-video-andamento")), /gerado agora/);
  chamadas.length = 0;
  await excluirVideo3d("abc123", "k", f("v3d-pauta"));
  assert.ok(chamadas.some((x) => x.includes("/tag/descartado")));
});

test("rotas de escrita do vídeo 3D exigem admin, mesmo com o acesso extra marketing", () => {
    const rotas = readFileSync(new URL("../src/routes/centralMarketingRoutes.ts", import.meta.url), "utf8");
    const posts = rotas.split("\n").filter((l) => l.startsWith('router.post("/videos3d'));
    assert.equal(posts.length, 6);
    for (const l of posts) assert.ok(l.includes(", soAdmin, acao("), l);
});
