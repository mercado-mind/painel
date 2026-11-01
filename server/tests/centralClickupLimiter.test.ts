import assert from "node:assert/strict";
import test from "node:test";
import { ClickupOcupadoError, criarLimitador } from "../src/services/clickupLimiter";

const resp = (status: number, body: any = {}, headers: Record<string, string> = {}) => ({ ok: status < 400, status, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, json: async () => body });
function relogio() {
  let t = 1_000_000;
  return { agora: () => t, dormir: async (ms: number) => { t += ms; }, avancar: (ms: number) => { t += ms; } };
}

test("limitador: nunca passa de N chamadas por janela; as excedentes esperam na fila", async () => {
  const r = relogio(); const horas: number[] = [];
  const l = criarLimitador(async () => { horas.push(r.agora()); return resp(200, { ok: 1 }); }, { porMinuto: 5, cacheMs: 0, ...r });
  await Promise.all(Array.from({ length: 12 }, (_, i) => l.pedir(`/task/${i}`)));
  assert.equal(horas.length, 12);
  for (let i = 0; i < horas.length; i++) assert.ok(horas.filter((h) => h > horas[i] - 60_000 && h <= horas[i]).length <= 5, `janela ${i}`);
  assert.ok(horas[11] - horas[0] >= 120_000);
});

test("limitador: leituras iguais simultâneas viram uma só e repetem do cache curto; escrita limpa o cache", async () => {
  const r = relogio(); let n = 0;
  const l = criarLimitador(async (_p, init) => { n++; return resp(200, { n, m: init.method || "GET" }); }, { cacheMs: 4_000, ...r });
  const [a, b, c] = await Promise.all([l.pedir("/list/1/task"), l.pedir("/list/1/task"), l.pedir("/list/1/task")]);
  assert.equal(n, 1); assert.deepEqual(a, b); assert.deepEqual(b, c);
  await l.pedir("/list/1/task"); assert.equal(n, 1);
  await l.pedir("/task/x", { method: "PUT", body: "{}" }); assert.equal(n, 2);
  await l.pedir("/list/1/task"); assert.equal(n, 3);
  r.avancar(5_000); await l.pedir("/list/1/task"); assert.equal(n, 4);
});

test("limitador: 429 espera o reset do ClickUp e tenta de novo; sem sucesso vira 'ClickUp ocupado' (nunca 429)", async () => {
  const r = relogio(); let n = 0;
  const reset = String(Math.round((r.agora() + 7_000) / 1000));
  const l = criarLimitador(async () => (++n < 3 ? resp(429, {}, { "x-ratelimit-reset": reset }) : resp(200, { ok: true })), { tentativas: 3, ...r });
  const t0 = r.agora();
  assert.deepEqual(await l.pedir("/task/a"), { ok: true });
  assert.equal(n, 3); assert.ok(r.agora() - t0 >= 6_000);
  const sempre = criarLimitador(async () => resp(429), { tentativas: 2, ...relogio() });
  await assert.rejects(sempre.pedir("/task/b"), (e: any) => e instanceof ClickupOcupadoError && !/429/.test(e.message) && /ocupado/.test(e.message));
  const outro = criarLimitador(async () => resp(404), relogio());
  await assert.rejects(outro.pedir("/task/c"), /404/);
});
