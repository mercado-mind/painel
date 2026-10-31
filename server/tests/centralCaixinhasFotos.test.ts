import assert from "node:assert/strict";
import test from "node:test";
import { bancoFotos, dayStart, detalhar, historicoCard, historicoDe, lerResumoFotos, storiesDoDia, tipoComentario, toCard } from "../src/services/centralMarketingService";

const cx = (over: any = {}) => ({ id: "86cx0001", name: "@kaue.fontana — 02/11 — Story caixinha — Qual ACOS é bom no Mercado Livre (9h)", status: { status: "revisão" }, tags: [{ name: "caixinha" }],
  due_date: String(dayStart("2026-11-02") + 9 * 3600_000), url: "https://app.clickup.com/t/86cx0001", list: { id: "901318391679" },
  attachments: [{ extension: "png", url: "https://x/caixinha-01.png", title: "caixinha-01.png" }],
  markdown_description: "Pergunta: Qual ACOS é bom no Mercado Livre?\n\nResposta:\nEssa chega muito aqui.\n\nNa nossa gestão, ACOS bom é até 10%. Passou disso, já acende o alerta. Mas antes de cortar verba, olha CPC e conversão no anúncio.\n\n## Fontes\n- Tema: ads · Status: ok\n- SOP — Otimização Semanal de Publicidade e Ads §0", ...over });

test("caixinha: card vira story Caixinha com pergunta e resposta, sem a fonte no texto", () => {
  const c = toCard(cx());
  assert.equal(c.formato, "story"); assert.equal(c.tipoStory, "Caixinha"); assert.equal(c.hour, "09h"); assert.equal(c.title, "Qual ACOS é bom no Mercado Livre");
  const d = detalhar(cx());
  assert.equal(d.caixinha?.pergunta, "Qual ACOS é bom no Mercado Livre?");
  assert.match(d.caixinha!.resposta, /ACOS bom é até 10%/);
  assert.doesNotMatch(d.legenda, /SOP|Tema:/);
  assert.ok(d.checagens.every((x) => x.ok), JSON.stringify(d.checagens));
});

test("caixinha: só pergunta (ao vivo) fica sem resposta", () => {
  const d = detalhar(cx({ markdown_description: "Pergunta: Vale a pena o Full?\n\nResposta:\n(só a pergunta — o Kaue responde ao vivo)\n\n## Fontes\n- x" }));
  assert.equal(d.caixinha?.resposta, "");
});

test("stories do dia: conta as caixinhas à parte", () => {
  const r = storiesDoDia([toCard(cx()), toCard(cx({ id: "86cx0002", status: { status: "aprovado" } })), toCard(cx({ id: "86st0001", name: "@kaue.fontana — 02/11 — Story bastidor — reunião (11h)", tags: [] }))]);
  assert.deepEqual(r.caixinhas, { total: 2, revisao: 1, aprovadas: 1 });
});

test("histórico: separa pedidos do Kaue e respostas, em ordem de data", () => {
  assert.equal(tipoComentario("Correção pedida pela Central de Marketing (k@x):\ntroca a foto"), "pedido");
  assert.equal(tipoComentario("Ajuste aplicado: foto trocada"), "resposta");
  assert.equal(tipoComentario("Postado no Instagram"), "sistema");
  assert.equal(tipoComentario("tira a palavra dono"), "pedido");
  const h = historicoDe([
    { id: "3", date: "300", comment_text: "Ajuste aplicado: trocada", user: { username: "bot" } },
    { id: "1", date: "100", comment_text: "Correção pedida pela Central de Marketing (k@x):\ntroca a foto", user: { username: "Kaue" } },
    { id: "4", date: "400", comment_text: "isso ainda está escuro", user: { username: "Kaue" } },
  ]);
  assert.deepEqual(h.eventos.map((e) => e.id), ["1", "3", "4"]);
  assert.equal(h.eventos[0].texto, "troca a foto");
  assert.equal(h.correcoes, 2); assert.equal(h.pendente, true);
});

test("histórico: só lê card da lista do Kaue", async () => {
  const f = async (p: string) => p.endsWith("/comment") ? { comments: [{ id: "1", date: "1", comment_text: "Ajuste aplicado" }] } : { list: { id: "999" } };
  await assert.rejects(historicoCard("86cx0001", f as any), /não é da lista/);
  const ok = async (p: string) => p.endsWith("/comment") ? { comments: [{ id: "1", date: "1", comment_text: "Ajuste aplicado" }] } : cx();
  assert.equal((await historicoCard("86cx0001", ok as any)).correcoes, 0);
});

test("fotos: lê o resumo publicado e ignora descrição sem JSON", async () => {
  const resumo = { versao: 1, atualizado_em: "2026-10-31", regra: "3 publicações", categorias: { EQUIPE: { total: 2, livres: 1, quarentena: 1 } },
    fotos: [{ codigo: "EQUIPE-001", categoria: "EQUIPE", descricao: "time", orientacao: "vertical", livre: false, usos: [{ data: "2026-11-01", post: "2026-11-01 — 10h Carrossel" }] }] };
  const desc = "Resumo\n\n```json\n" + JSON.stringify(resumo) + "\n```";
  assert.equal(lerResumoFotos(desc)?.fotos[0].usos.length, 1);
  assert.equal(lerResumoFotos("sem json"), null);
  const b = await bancoFotos((async () => ({ tasks: [{ name: "[Fotos] Banco de fotos", url: "u", markdown_description: desc }] })) as any);
  assert.equal(b?.categorias.EQUIPE.quarentena, 1); assert.equal(b?.url, "u");
});
