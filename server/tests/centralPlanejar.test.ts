import assert from "node:assert/strict";
import test from "node:test";
import { FORMATOS_PLANO, escolherHorarios, rankHorarios, aprovarPostsPlano, aprovarRoteiros, descartarRoteiro, pautasRecentes, refazerRoteiro, gerarPostAgora, corrigirPlano, editarPostPlano, horasFeed, lerConfig, periodoPlano, planejar, produzirPlano, removerPostPlano, SISTEMA_LIST_ID, toPlano, ultimoPlano } from "../src/services/centralMarketingService";

const AGORA = Date.parse("2026-11-06T15:00:00Z"); // sexta, 12h em São Paulo
const tags = (...n: string[]) => n.map((name) => ({ name }));
function banco(tarefas: Record<string, any>) {
  const log: Array<[string, string, any]> = [];
  let n = 0;
  const f: any = async (p: string, init: RequestInit = {}) => {
    const m = init.method || "GET", body = init.body ? JSON.parse(String(init.body)) : null;
    log.push([m, p, body]);
    const id = p.match(/^\/task\/([^/?]+)/)?.[1];
    const tag = p.match(/\/tag\/(.+)$/)?.[1];
    if (id && tag && tarefas[id]) { const t = tarefas[id]; t.tags = m === "DELETE" ? t.tags.filter((g: any) => g.name !== tag) : [...t.tags, { name: tag }]; return {}; }
    if (m === "PUT" && id && tarefas[id]) { if (body.description) tarefas[id].description = body.description; if (body.name) tarefas[id].name = body.name; return {}; }
    if (m === "GET" && id) return tarefas[id];
    if (m === "POST" && p.startsWith(`/list/${SISTEMA_LIST_ID}/task`)) { const nid = `evn0000${++n}`; tarefas[nid] = { id: nid, list: { id: SISTEMA_LIST_ID }, date_created: String(AGORA), ...body, tags: tags(...body.tags) }; return tarefas[nid]; }
    if (p.startsWith(`/list/${SISTEMA_LIST_ID}/`) && m === "GET") { const q = new URL(p, "http://x").searchParams.get("tags[]"); return { tasks: Object.values(tarefas).filter((t: any) => t.list?.id === SISTEMA_LIST_ID && (!q || (t.tags || []).some((g: any) => g.name === q))) }; }
    return { tasks: [] };
  };
  return { f, log, tarefas };
}
const P1 = { id: "2026-11-07-10", dia: "2026-11-07", hora: 10, formato: "Carrossel", tema: "Margem", gancho: "Sua margem mente", porque: "salvos", funil: "meio" };
const P2 = { id: "2026-11-08-12", dia: "2026-11-08", hora: 12, formato: "Frase", tema: "Placar", gancho: "Faturamento é placar", porque: "topo", funil: "topo" };
const plano = (estado: string[], posts: any[] = [P1], extra: any = {}) =>
  ({ id: "evpl0001", name: "[Planejar] 2026-11-06 a 2026-11-08", list: { id: SISTEMA_LIST_ID }, tags: tags("planejar", ...estado), date_created: String(AGORA - 60_000), date_updated: String(AGORA - 60_000), description: JSON.stringify({ instrucoes: [], plano: { posts, resumo: "ok", mudancas: [] }, ...extra }) });

test("planejar: período é o que a tela mostra, de hoje para frente", () => {
  assert.deepEqual(periodoPlano("2026-11-09", "2026-11-15", AGORA), { de: "2026-11-09", ate: "2026-11-15" });
  assert.deepEqual(periodoPlano("2026-11-02", "2026-11-08", AGORA), { de: "2026-11-06", ate: "2026-11-08" }); // semana atual: só de hoje em diante
  assert.deepEqual(periodoPlano("2026-11-10", undefined, AGORA), { de: "2026-11-10", ate: "2026-11-16" });
  assert.throws(() => periodoPlano("2026-10-26", "2026-11-01", AGORA), /já passou/);
  assert.throws(() => periodoPlano("2026-11-07", "2026-12-31", AGORA), /no máximo um mês/);
});

test("planejar: horários do feed vêm dos Ajustes, um por post da meta", () => {
  assert.deepEqual(horasFeed(3, [10, 12, 18]), [10, 12, 18]);
  assert.deepEqual(horasFeed(4, [9, 13, 19]), [9, 10, 13, 19]); // meta 4 com 3 horários: completa com o primeiro livre
  assert.deepEqual(horasFeed(2, [18, 10, 12]), [10, 12]);
  assert.deepEqual(lerConfig(JSON.stringify({ metas: { feed: 4 }, regras: { horas_feed: [8, 12, 15, 20, 99] } })).regras.horas_feed, [8, 12, 15, 20]);
  assert.deepEqual(lerConfig(JSON.stringify({ metas: { feed: 6 } })).regras.horas_feed, [8, 10, 12, 15, 18, 20]); // Ajustes mostram os horários que valem
});

test("planejar: um rascunho só; preencher outra semana reaproveita o card e trava as ideias que já existem", async () => {
  const b = banco({});
  const r = await planejar("2026-11-09", "2026-11-15", "menos Black", "kaue", b.f, AGORA);
  assert.equal(b.tarefas[r.id].name, "[Planejar] 2026-11-09 a 2026-11-15");
  assert.deepEqual(b.tarefas[r.id].tags.map((g: any) => g.name), ["planejar", "planejar-pedido"]);
  assert.equal(JSON.parse(b.tarefas[r.id].description).instrucoes[0].texto, "menos Black");
  await assert.rejects(planejar("2026-11-16", "2026-11-22", "", "kaue", b.f, AGORA), /sendo geradas/);
  assert.equal((await ultimoPlano(b.f, AGORA))?.estado, "pedido");
  const c = banco({ evpl0001: plano(["planejar-pronto"], [P1, P2], { aprovados: ["2026-11-07-10"] }) });
  const r2 = await planejar("2026-11-16", "2026-11-22", "", "kaue", c.f, AGORA);
  assert.equal(r2.id, "evpl0001");
  assert.equal(c.tarefas.evpl0001.name, "[Planejar] 2026-11-16 a 2026-11-22");
  const j = JSON.parse(c.tarefas.evpl0001.description);
  assert.deepEqual([j.travados, j.aprovados], [["2026-11-07-10", "2026-11-08-12"], ["2026-11-07-10"]]);
  assert.equal(toPlano(c.tarefas.evpl0001, AGORA).estado, "pedido");
});

test("planejar: correção volta para o Mac; aprovado, editado e outros dias (correção de um dia) ficam travados", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1, P2], { aprovados: [] }) });
  await corrigirPlano("evpl0001", "mais bastidor", [], ["2026-11-08-12"], "kaue", b.f, AGORA, "2026-11-08");
  const j = JSON.parse(b.tarefas.evpl0001.description);
  assert.deepEqual([j.travados, j.riscados], [["2026-11-07-10"], ["2026-11-08-12"]]);
  assert.match(j.instrucoes[0].texto, /^Só no dia 08\/11: mais bastidor/);
  assert.equal(b.tarefas.evpl0001.name, "[Planejar] 2026-11-08 a 2026-11-08"); // o Mac só preenche e troca naquele dia
  assert.equal(toPlano(b.tarefas.evpl0001, AGORA).estado, "pedido");
  await assert.rejects(corrigirPlano("evpl0001", "", [], [], "kaue", banco({ evpl0001: plano(["planejar-pronto"]) }).f, AGORA), /Escreva/);
});

test("planejar: edição direta cria, move e trava; remover tira do plano", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1], { aprovados: ["2026-11-07-10"] }) });
  await editarPostPlano("evpl0001", { id: "2026-11-07-10", dia: "2026-11-07", hora: 18, formato: "História", tema: "Primeiro cliente", gancho: "Ele quase desistiu" }, b.f, AGORA);
  let p = toPlano(b.tarefas.evpl0001, AGORA);
  assert.deepEqual(p.posts.map((x) => [x.id, x.formato, x.aprovado, x.editado]), [["2026-11-07-18", "História", true, true]]);
  await editarPostPlano("evpl0001", { dia: "2026-11-08", hora: 10, formato: "Carrossel", tema: "Novo", gancho: "Gancho novo" }, b.f, AGORA);
  await editarPostPlano("evpl0001", { dia: "2026-11-20", hora: 12, formato: "Frase", tema: "Arrastado", gancho: "Outra semana" }, b.f, AGORA); // arrastar para qualquer dia futuro
  await removerPostPlano("evpl0001", "2026-11-20-12", b.f, AGORA);
  await assert.rejects(editarPostPlano("evpl0001", { dia: "2026-11-05", hora: 10, formato: "Carrossel", tema: "x x", gancho: "y y" }, b.f, AGORA), /de hoje em diante/);
  await assert.rejects(editarPostPlano("evpl0001", { dia: "2026-11-08", hora: 11, formato: "Carrossel", tema: "x x", gancho: "y y" }, b.f, AGORA), /horário do feed/);
  await assert.rejects(editarPostPlano("evpl0001", { dia: "2026-11-08", hora: 12, formato: "Live", tema: "x x", gancho: "y y" }, b.f, AGORA), /formato/);
  await removerPostPlano("evpl0001", "2026-11-07-18", b.f, AGORA);
  p = toPlano(b.tarefas.evpl0001, AGORA);
  assert.deepEqual(p.posts.map((x) => x.id), ["2026-11-08-10"]);
});

for (const fmt of ["Aula desenhada", "Ideia desenhada"]) test(`planejar: ${fmt} está na lista de formatos, logo depois de Carrossel curto, e vale na edição direta`, async () => {
  assert.ok(FORMATOS_PLANO.includes(fmt));
  assert.deepEqual(FORMATOS_PLANO.slice(1, 4), ["Carrossel curto", "Aula desenhada", "Ideia desenhada"]);
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1]) });
  await editarPostPlano("evpl0001", { dia: "2026-11-08", hora: 10, formato: fmt, tema: "ROAS objetivo" }, b.f, AGORA);
  assert.deepEqual(toPlano(b.tarefas.evpl0001, AGORA).posts.filter((x) => x.id === "2026-11-08-10").map((x) => [x.formato, x.editado]), [[fmt, true]]);
  await assert.rejects(editarPostPlano("evpl0001", { dia: "2026-11-08", hora: 12, formato: fmt.toLowerCase(), tema: "x x x" }, b.f, AGORA), /formato/); // grafia exata, igual à do Mac
});

test("planejar: arrastar uma ideia sobre a outra troca as duas de lugar, com as marcas de cada uma", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1, P2], { aprovados: ["2026-11-08-12"] }) });
  await assert.rejects(editarPostPlano("evpl0001", { ...P1, dia: "2026-11-08", hora: 12 }, b.f, AGORA), /Arraste uma sobre a outra/);
  await editarPostPlano("evpl0001", { ...P1, dia: "2026-11-08", hora: 12, trocar: true }, b.f, AGORA);
  const p = toPlano(b.tarefas.evpl0001, AGORA);
  assert.deepEqual(p.posts.map((x) => [x.id, x.tema, x.aprovado]), [["2026-11-07-10", "Placar", true], ["2026-11-08-12", "Margem", false]]);
});

test("planejar: montar só os aprovados; o resto continua no plano", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1, P2]) });
  await assert.rejects(produzirPlano("evpl0001", "kaue", b.f, AGORA), /Aprove pelo menos/);
  await aprovarPostsPlano("evpl0001", ["2026-11-07-10", "2026-11-08-12"], true, b.f, AGORA);
  await assert.rejects(produzirPlano("evpl0001", "kaue", b.f, AGORA, ["2026-11-09-10"]), /Aprove esse post/);
  assert.deepEqual(await produzirPlano("evpl0001", "kaue", b.f, AGORA, ["2026-11-07-10"]), { montados: 1, restam: 1 });
  const ger = Object.values(b.tarefas).find((t: any) => String(t.name).startsWith("[GerarPauta]")) as any;
  assert.equal(ger.name, "[GerarPauta] 2026-11-02");
  assert.deepEqual(JSON.parse(ger.description).plano.map((x: any) => x.tema), ["Margem"]);
  const p = toPlano(b.tarefas.evpl0001, AGORA);
  assert.deepEqual([p.estado, p.posts.map((x) => [x.id, x.aprovado])], ["pronto", [["2026-11-08-12", true]]]);
  await assert.rejects(produzirPlano("evpl0001", "kaue", banco({ evpl0001: plano(["planejar-andamento"]) }).f, AGORA), /não está pronto/);
});

test("planejar: pedido parado há mais de 15 min vira erro e libera um novo", async () => {
  const velho = { ...plano(["planejar-andamento"]), date_updated: String(AGORA - 20 * 60_000) };
  assert.deepEqual([toPlano(velho, AGORA).estado, toPlano(velho, AGORA).parado], ["erro", true]);
  const b = banco({ evpl0001: velho });
  const r = await planejar("2026-11-09", "2026-11-15", "", "kaue", b.f, AGORA);
  assert.equal(r.id, "evpl0001");
  assert.deepEqual(b.tarefas.evpl0001.tags.map((g: any) => g.name), ["planejar", "planejar-pedido"]);
});

test("planejar: gerar um post agora com formato, tema e pedido, sem frase de capa; fila sem duas no mesmo horário", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1, P2]) });
  await assert.rejects(gerarPostAgora({ dia: "2026-11-07", hora: 10, formato: "Carrossel", tema: "", pedido: "curto" }, "kaue", b.f, AGORA), /Escolha o formato e um tema/);
  await assert.rejects(gerarPostAgora({ dia: "2026-11-06", hora: 12, formato: "Carrossel", tema: "Ads" }, "kaue", b.f, AGORA), /em cima da hora/);
  await gerarPostAgora({ id: "2026-11-07-10", dia: "2026-11-07", hora: 10, formato: "Carrossel", tema: "Publicidade no Mercado Livre", pedido: "case de cliente que dobrou vendas com Ads" }, "kaue", b.f, AGORA);
  const ger = Object.values(b.tarefas).find((t: any) => String(t.name).startsWith("[GerarPauta]")) as any;
  assert.equal(ger.name, "[GerarPauta] 2026-11-02");
  assert.deepEqual(JSON.parse(ger.description).plano, [{ dia: "2026-11-07", hora: 10, formato: "Carrossel", tema: "Publicidade no Mercado Livre", gancho: "", porque: "", funil: "", pedido: "case de cliente que dobrou vendas com Ads" }]);
  assert.deepEqual(toPlano(b.tarefas.evpl0001, AGORA).posts.map((x) => x.id), ["2026-11-08-12"]); // a ideia virou post
  await assert.rejects(gerarPostAgora({ dia: "2026-11-07", hora: 10, formato: "Frase", tema: "Outro" }, "kaue", b.f, AGORA), /já está sendo criado/);
  await gerarPostAgora({ dia: "2026-11-07", hora: 12, formato: "Frase", tema: "Bastidores" }, "kaue", b.f, AGORA); // outro horário entra na fila
  assert.equal(Object.values(b.tarefas).filter((t: any) => String(t.name).startsWith("[GerarPauta]")).length, 2);
});

test("planejar: ideia sem frase de capa vale; pedido fica guardado", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], []) });
  await editarPostPlano("evpl0001", { dia: "2026-11-09", hora: 10, formato: "Frase", tema: "", pedido: "frase sobre margem real do vendedor" }, b.f, AGORA);
  const p = toPlano(b.tarefas.evpl0001, AGORA).posts[0];
  assert.deepEqual([p.tema, p.gancho, p.pedido], ["frase sobre margem real do vendedor", "", "frase sobre margem real do vendedor"]);
});

const LEG = "Legenda que vai ao ar com texto suficiente. #mercadolivre #ecommerce #marketplace #vendasonline #vendas";
const R1 = { dia: "2026-11-07", hora: 10, formato: "Carrossel", tema: "Margem", funil: "meio", pilar: "", intencao: "ensinar", slides: ["Capa\ncorpo", "Fim"], pagina: "", legenda: LEG, confirmar: "", fontes: "SOP" };
const R2 = { ...R1, hora: 12, formato: "Frase", tema: "Placar" };
const comRoteiro = (rs: any[] = [R1, R2]) => ({ evgp0001: { id: "evgp0001", name: "[GerarPauta] 2026-11-02", list: { id: SISTEMA_LIST_ID }, tags: tags("gerar-pauta", "gerar-pauta-roteiro"), date_created: String(AGORA - 3 * 3600_000),
  description: JSON.stringify({ plano: rs.map(({ dia, hora, formato, tema }) => ({ dia, hora, formato, tema })), etapa: "roteiro", roteiros: rs, planejar: "evpl0001" }) } });

test("roteiro primeiro: gerar agora e aplicar pedem só o roteiro", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1, P2], { aprovados: ["2026-11-08-12"] }) });
  await gerarPostAgora({ dia: "2026-11-07", hora: 10, formato: "Carrossel", tema: "Margem" }, "kaue", b.f, AGORA);
  await produzirPlano("evpl0001", "kaue", b.f, AGORA);
  const etapas = Object.values(b.tarefas).filter((t: any) => String(t.name).startsWith("[GerarPauta]")).map((t: any) => JSON.parse(t.description).etapa);
  assert.deepEqual(etapas, ["roteiro", "roteiro"]);
});

test("roteiro primeiro: esperando o Kaue não vira erro com o tempo e segura o horário", async () => {
  const b = banco(comRoteiro());
  const [g] = await pautasRecentes(b.f, AGORA + 3 * 86_400_000);
  assert.deepEqual([g.estado, g.parado, g.roteiros.length], ["roteiro", false, 2]);
  await assert.rejects(gerarPostAgora({ dia: "2026-11-07", hora: 10, formato: "Frase", tema: "Outro" }, "kaue", b.f, AGORA), /roteiro esperando você/);
});

test("roteiro primeiro: aprovar com edição vira pedido de arte; legenda quebrada é recusada", async () => {
  const b = banco(comRoteiro());
  await assert.rejects(aprovarRoteiros("evgp0001", [{ dia: "2026-11-07", hora: 10, legenda: "sem hashtag nenhuma, mas com texto bem comprido aqui" }], "kaue", b.f, AGORA), /5 hashtags/);
  await assert.rejects(aprovarRoteiros("evgp0001", [{ dia: "2026-11-07", hora: 10, slides: ["Capa", "Fontes: SOP de Ads"] }], "kaue", b.f, AGORA), /slide 2 tem nota interna/);
  await assert.rejects(aprovarRoteiros("evgp0001", [{ dia: "2026-11-07", hora: 10, legenda: `**Atenção** ${LEG}` }], "kaue", b.f, AGORA), /legenda tem nota interna/);
  assert.deepEqual(await aprovarRoteiros("evgp0001", [{ dia: "2026-11-07", hora: 10, slides: ["Capa **nova**", " ", "Fim"] }, { dia: "2026-11-07", hora: 10 }], "kaue", b.f, AGORA), { enviados: 1 }); // grifo vale
  const arte = Object.values(b.tarefas).find((t: any) => t.id !== "evgp0001" && String(t.name).startsWith("[GerarPauta]")) as any;
  const j = JSON.parse(arte.description);
  assert.deepEqual([j.etapa, j.roteiros[0].slides, arte.tags.map((g: any) => g.name)], ["arte", ["Capa **nova**", "Fim"], ["gerar-pauta", "gerar-pauta-pedido"]]);
  assert.deepEqual(JSON.parse(b.tarefas.evgp0001.description).roteiros.map((r: any) => r.hora), [12]); // o outro continua esperando
  await descartarRoteiro("evgp0001", "2026-11-07", 12, b.f, AGORA);
  assert.ok(b.tarefas.evgp0001.tags.some((g: any) => g.name === "gerar-pauta-pronta")); // nada mais a decidir: fecha
  await assert.rejects(aprovarRoteiros("evgp0001", [{ dia: "2026-11-07", hora: 12 }], "kaue", b.f, AGORA), /não está esperando/);
});

test("diretor visual: o visual do roteiro chega limpo à tela e vai junto no pedido de arte", async () => {
  const visual = { resumo: "capa com a tela da queda", slides: [{ formato: "impacto", imagem: "tela:ADS-CAINDO" }, { formato: "foto", imagem: "tela:X" }, { formato: "cinema", imagem: "../../etc" }, { formato: "tweet_escuro", imagem: "equipe" }] };
  const b = banco(comRoteiro([{ ...R1, visual }, { ...R2, visual: "lixo" }]));
  const [g] = await pautasRecentes(b.f, AGORA);
  assert.deepEqual(g.roteiros[0].visual, { estilo: "formatos", resumo: "capa com a tela da queda", slides: [{ formato: "impacto", imagem: "tela:ADS-CAINDO" }, { formato: "tweet_escuro", imagem: "equipe" }] });
  assert.equal(g.roteiros[1].visual, undefined);
  await aprovarRoteiros("evgp0001", [{ dia: "2026-11-07", hora: 10 }], "kaue", b.f, AGORA);
  const arte = Object.values(b.tarefas).find((t: any) => t.id !== "evgp0001" && String(t.name).startsWith("[GerarPauta]")) as any;
  assert.equal(JSON.parse(arte.description).roteiros[0].visual.slides[0].imagem, "tela:ADS-CAINDO");
});

test("roteiro primeiro: refazer volta para a IA com o pedido e a versão anterior", async () => {
  const b = banco(comRoteiro([R1]));
  await assert.rejects(refazerRoteiro("evgp0001", "2026-11-07", 10, "", "kaue", b.f, AGORA), /o que mudar/);
  await refazerRoteiro("evgp0001", "2026-11-07", 10, "capa mais forte, com número", "kaue", b.f, AGORA);
  const novo = Object.values(b.tarefas).find((t: any) => t.id !== "evgp0001") as any;
  const p = JSON.parse(novo.description).plano[0];
  assert.deepEqual([JSON.parse(novo.description).etapa, p.pedido, p.hora], ["roteiro", "capa mais forte, com número", 10]);
  assert.match(p.roteiro_anterior, /1\. Capa/);
});

test("preencher: barra de progresso só enquanto o Mac trabalha", () => {
  const prog = { feitos: 12, total: 22, lote: 1, lotes: 2, inicio: AGORA - 70_000 };
  assert.deepEqual(toPlano(plano(["planejar-andamento"], [P1], { progresso: prog }), AGORA).progresso, prog);
  assert.equal(toPlano(plano(["planejar-pronto"], [P1], { progresso: prog }), AGORA).progresso, null);
});

test("melhores horários: compara cada post com o seu tipo, pede amostra mínima e 2 h entre horários", () => {
  const P = (h: number, tipo: string, alcance: number) => ({ data: new Date(Date.UTC(2026, 10, 3, h + 3)).toISOString(), tipo, alcance, salvos: 1, compart: 1 });
  const posts = [...[1, 2, 3, 4].map(() => P(9, "carrossel", 300)), ...[1, 2, 3, 4].map(() => P(18, "carrossel", 150)), ...[1, 2, 3, 4].map(() => P(10, "reel", 2000)), ...[1, 2, 3, 4].map(() => P(20, "reel", 1000)), P(23, "carrossel", 5000)];
  const rank = rankHorarios(posts);
  assert.equal(rank[0].hora, 23); assert.equal(rank[0].confianca, "sinal"); // 1 post só: aparece, mas marcado
  assert.ok(rank.find((r) => r.hora === 9)!.indice > rank.find((r) => r.hora === 18)!.indice); // carrossel com carrossel
  const dois = escolherHorarios(rank, 2);
  assert.ok(dois.every((h) => rank.find((r) => r.hora === h)?.confianca === "dado")); // primeiro os com amostra
  assert.ok(Math.abs(dois[0] - dois[1]) >= 2);
  assert.equal(escolherHorarios(rank, 8).length, 8); // meta alta completa com a grade
});
