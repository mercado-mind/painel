import assert from "node:assert/strict";
import test from "node:test";
import { dayStart, fraseCaixinhaValida, resumoCaixinha, salvarCaixinha, toCard } from "../src/services/centralMarketingService";

const D = "2026-11-02", T0 = dayStart(D);
const card = (id: string, status: string, over: any = {}) => toCard({ id, name: `@kaue.fontana — 02/11 — Story caixinha — Pergunta ${id}`, status: { status }, tags: [{ name: "caixinha" }], due_date: String(T0 + 12 * 3600_000), url: "u", ...over });

test("frase: texto puro até 80 caracteres", () => {
  assert.equal(fraseCaixinhaValida("  Dúvidas   de publicidade "), "Dúvidas de publicidade");
  for (const ruim of ["", "x".repeat(81), "<script>", "veja https://a.b", "a\u0000b"]) assert.throws(() => fraseCaixinhaValida(ruim));
});

test("resumo: aguardando, aberta com próxima e esperando aprovação, encerrada", () => {
  const cards = [card("a", "postado"), card("b", "aprovado"), card("c", "revisão")];
  assert.equal(resumoCaixinha(D, null, cards, T0 + 8 * 3600_000).texto, "Aguardando abertura");
  const st: any = { dia: D, estado: "aberta", frase: "Dúvidas de publicidade", aberta_em: T0 + 9.5 * 3600_000, encerrada_em: null,
    vigia: { frase_aplicada: "Dúvidas de publicidade", tema: "ads", plano: [{ lote: 1, hora: T0 + 10 * 3600_000 + 7 * 60_000, cards: ["a"] }, { lote: 2, hora: T0 + 11 * 3600_000 + 13 * 60_000, cards: ["b"] }] } };
  const r = resumoCaixinha(D, st, cards, T0 + 10.5 * 3600_000);
  assert.equal(r.texto, 'Aberta às 09:30 com "Dúvidas de publicidade" — 1 de 3 postadas, próxima por volta de 11:13');
  assert.deepEqual(r.esperandoAprovacao.map((c) => c.id), ["c"]);
  assert.match(resumoCaixinha(D, { ...st, frase: "Dúvidas de Full" }, cards).texto, /refazendo as imagens/);
  assert.match(resumoCaixinha(D, { ...st, estado: "encerrada", encerrada_em: T0 + 15 * 3600_000 }, cards).texto, /^Encerrada às 15:00 — 1 de 3/);
});

test("salvar: abrir cria a tarefa do dia; trocar frase preserva o que o vigia gravou; encerrada não reabre", async () => {
  const now = T0 + 9 * 3600_000;
  let task: any = null; const calls: string[] = [];
  const fetcher = async (path: string, init: any = {}) => {
    calls.push(`${init.method || "GET"} ${path}`);
    if (init.method === "POST") { const b = JSON.parse(init.body); task = { id: "t1", name: b.name, description: b.description }; return task; }
    if (init.method === "PUT") { task.description = JSON.parse(init.body).description; return {}; }
    return { tasks: task ? [task] : [] };
  };
  const a = await salvarCaixinha("abrir", "Dúvidas de publicidade", "kaue", fetcher as any, now);
  assert.equal(a.estado, "aberta"); assert.equal(a.aberta_em, now); assert.equal(task.name, "[Caixinha] 02/11");
  task.description = JSON.stringify({ ...JSON.parse(task.description), vigia: { frase_aplicada: "Dúvidas de publicidade", plano: [] } });
  const b = await salvarCaixinha("frase", "Dúvidas de Full", "kaue", fetcher as any, now + 3600_000);
  assert.equal(b.frase, "Dúvidas de Full"); assert.equal(b.aberta_em, now); assert.equal(b.vigia?.frase_aplicada, "Dúvidas de publicidade");
  await salvarCaixinha("encerrar", null, "kaue", fetcher as any, now + 7200_000);
  await assert.rejects(salvarCaixinha("abrir", "x", "kaue", fetcher as any, now + 7300_000), /encerradas/);
  await assert.rejects(salvarCaixinha("apagar", "x", "kaue", fetcher as any, now), /inválida/);
});

test("salvar: frase com antecedência para dia futuro (sem abrir); dia passado e abrir no futuro são recusados", async () => {
  const now = T0 + 9 * 3600_000; // 02/11
  let task: any = null;
  const fetcher = async (_path: string, init: any = {}) => {
    if (init.method === "POST") { const b = JSON.parse(init.body); task = { id: "t2", name: b.name, description: b.description }; return task; }
    if (init.method === "PUT") { task.description = JSON.parse(init.body).description; return {}; }
    return { tasks: task ? [task] : [] };
  };
  const st = await salvarCaixinha("frase", "Dúvidas de Full", "kaue", fetcher as any, now, "2026-11-04");
  assert.equal(st.estado, "aguardando"); assert.equal(st.frase, "Dúvidas de Full"); assert.equal(st.dia, "2026-11-04"); assert.equal(task.name, "[Caixinha] 04/11");
  await assert.rejects(salvarCaixinha("abrir", "x", "kaue", fetcher as any, now, "2026-11-04"), /próprio dia/);
  await assert.rejects(salvarCaixinha("frase", "x", "kaue", fetcher as any, now, "2026-11-01"), /já passou/);
  const r = resumoCaixinha("2026-11-04", st, [], now);
  assert.match(r.texto, /antecedência: "Dúvidas de Full"/);
  assert.match(resumoCaixinha("2026-11-05", null, [], now).texto, /padrão/);
});
