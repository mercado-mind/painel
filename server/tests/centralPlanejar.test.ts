import assert from "node:assert/strict";
import test from "node:test";
import { aprovarPostsPlano, corrigirPlano, editarPostPlano, periodoPlano, planejar, produzirPlano, removerPostPlano, SISTEMA_LIST_ID, toPlano, ultimoPlano } from "../src/services/centralMarketingService";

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
    if (m === "PUT" && id && tarefas[id]) { if (body.description) tarefas[id].description = body.description; return {}; }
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

test("planejar: períodos da tela", () => {
  assert.deepEqual(periodoPlano("7dias", AGORA), { de: "2026-11-07", ate: "2026-11-13" });
  assert.deepEqual(periodoPlano("proxima", AGORA), { de: "2026-11-09", ate: "2026-11-15" });
  assert.deepEqual(periodoPlano("14dias", AGORA), { de: "2026-11-07", ate: "2026-11-20" });
});

test("planejar: cria o pedido para o Mac e recusa outro enquanto monta", async () => {
  const b = banco({});
  const r = await planejar("7dias", "menos Black", "kaue", b.f, AGORA);
  assert.equal(b.tarefas[r.id].name, "[Planejar] 2026-11-07 a 2026-11-13");
  assert.deepEqual(b.tarefas[r.id].tags.map((g: any) => g.name), ["planejar", "planejar-pedido"]);
  assert.equal(JSON.parse(b.tarefas[r.id].description).instrucoes[0].texto, "menos Black");
  await assert.rejects(planejar("semana", "", "kaue", b.f, AGORA), /sendo montado/);
  assert.equal((await ultimoPlano(b.f, AGORA))?.estado, "pedido");
});

test("planejar: correção volta para o Mac; aprovado, editado e outros dias (correção de um dia) ficam travados", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1, P2], { aprovados: [] }) });
  await corrigirPlano("evpl0001", "mais bastidor", [], ["2026-11-08-12"], "kaue", b.f, AGORA, "2026-11-08");
  const j = JSON.parse(b.tarefas.evpl0001.description);
  assert.deepEqual([j.travados, j.riscados], [["2026-11-07-10"], ["2026-11-08-12"]]);
  assert.match(j.instrucoes[0].texto, /^Só no dia 08\/11: mais bastidor/);
  assert.equal(toPlano(b.tarefas.evpl0001, AGORA).estado, "pedido");
  await assert.rejects(corrigirPlano("evpl0001", "", [], [], "kaue", banco({ evpl0001: plano(["planejar-pronto"]) }).f, AGORA), /Escreva/);
});

test("planejar: edição direta cria, move e trava; remover tira do plano", async () => {
  const b = banco({ evpl0001: plano(["planejar-pronto"], [P1], { aprovados: ["2026-11-07-10"] }) });
  await editarPostPlano("evpl0001", { id: "2026-11-07-10", dia: "2026-11-07", hora: 18, formato: "História", tema: "Primeiro cliente", gancho: "Ele quase desistiu" }, b.f, AGORA);
  let p = toPlano(b.tarefas.evpl0001, AGORA);
  assert.deepEqual(p.posts.map((x) => [x.id, x.formato, x.aprovado, x.editado]), [["2026-11-07-18", "História", true, true]]);
  await editarPostPlano("evpl0001", { dia: "2026-11-08", hora: 10, formato: "Carrossel", tema: "Novo", gancho: "Gancho novo" }, b.f, AGORA);
  await assert.rejects(editarPostPlano("evpl0001", { dia: "2026-11-20", hora: 10, formato: "Carrossel", tema: "x x", gancho: "y y" }, b.f, AGORA), /dia do período/);
  await assert.rejects(editarPostPlano("evpl0001", { dia: "2026-11-08", hora: 12, formato: "Live", tema: "x x", gancho: "y y" }, b.f, AGORA), /formato/);
  await removerPostPlano("evpl0001", "2026-11-07-18", b.f, AGORA);
  p = toPlano(b.tarefas.evpl0001, AGORA);
  assert.deepEqual(p.posts.map((x) => x.id), ["2026-11-08-10"]);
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
  await planejar("semana", "", "kaue", b.f, AGORA);
  assert.ok(b.tarefas.evpl0001.tags.some((g: any) => g.name === "planejar-erro"));
});
