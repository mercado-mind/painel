import test from "node:test";
import assert from "node:assert/strict";
import { conviteAulaAgora, cleanCadenciaCfg, janelaAberta, proximaJanela, motivoFora, enviosEstimados, cadenciaHoje, jobIdSeguro, CADENCIA_CFG_PADRAO } from "../src/services/sdrCadencia";

// 2026-11-09 é segunda. 10:03 em Brasília = 13:03Z.
const seg1003 = Date.parse("2026-11-09T13:03:00Z");
test("config: padrão seguro e limpeza", () => {
  assert.equal(cleanCadenciaCfg({}).modo, "simulacao");
  assert.deepEqual(cleanCadenciaCfg({ janelas: ["25:00", "9:5", "08:30"] }).janelas, ["08:30"]);
  assert.equal(cleanCadenciaCfg({ teto: 999 }).teto, 60);
  assert.equal(cleanCadenciaCfg({ teto: 0 }).teto, 1);
  assert.equal(cleanCadenciaCfg({ modo: "real" }).modo, "real");
  assert.equal(cleanCadenciaCfg({ modo: "qualquer" }).modo, "simulacao");
});
test("janela: abre nos 10 min após o horário, só em dia escolhido", () => {
  assert.equal(janelaAberta(CADENCIA_CFG_PADRAO, seg1003), "10:00");
  assert.equal(janelaAberta(CADENCIA_CFG_PADRAO, seg1003 + 8 * 60_000), null);
  assert.equal(janelaAberta(CADENCIA_CFG_PADRAO, Date.parse("2026-11-08T13:03:00Z")), null); // domingo
});
test("próxima janela pula fim de semana", () => {
  const sex16 = Date.parse("2026-11-13T19:00:00Z"); // sexta 16:00 BRT
  const p = proximaJanela(CADENCIA_CFG_PADRAO, sex16)!;
  assert.equal(p.dia, "2026-11-16"); assert.equal(p.hora, "10:00");
});
test("elegibilidade e motivos", () => {
  const base = { id: "a", tags: [], temTelefone: true, ultimaRespostaAt: null, jaEntrou: false, emAgenda: false };
  assert.equal(motivoFora(base, seg1003), null);
  assert.match(motivoFora({ ...base, tags: ["não contatar"] }, seg1003)!, /Não contatar/i);
  assert.match(motivoFora({ ...base, jaEntrou: true }, seg1003)!, /já passou/);
  assert.match(motivoFora({ ...base, ultimaRespostaAt: seg1003 - 3600_000 }, seg1003)!, /48 h/);
  assert.equal(motivoFora({ ...base, ultimaRespostaAt: seg1003 - 3 * 86_400_000 }, seg1003), null);
  assert.match(motivoFora({ ...base, temTelefone: false }, seg1003)!, /telefone/);
});
test("envios estimados: 1 por dia, máx 7, para na resposta", () => {
  const t0 = Date.parse("2026-11-01T13:00:00Z");
  assert.equal(enviosEstimados(t0, t0 + 3 * 86_400_000 + 1), 3);
  assert.equal(enviosEstimados(t0, t0 + 30 * 86_400_000), 7);
  assert.equal(enviosEstimados(t0, t0 + 30 * 86_400_000, t0 + 2.5 * 86_400_000), 2);
});

test("convite da aula: só quarta 12:30, 1x, com ao menos 1 dia de cadência", () => {
  const qua1235 = Date.parse("2026-11-11T15:35:00Z"); // quarta 12:35 BRT
  const cfg = { aula: true };
  assert.equal(conviteAulaAgora(qua1235 - 2 * 86_400_000, qua1235, false, cfg), true);
  assert.equal(conviteAulaAgora(qua1235 - 3600_000, qua1235, false, cfg), false); // entrou há 1 h
  assert.equal(conviteAulaAgora(qua1235 - 2 * 86_400_000, qua1235, true, cfg), false); // já convidado
  assert.equal(conviteAulaAgora(qua1235 - 2 * 86_400_000, qua1235 + 20 * 60_000, false, cfg), false); // fora dos 15 min
  assert.equal(conviteAulaAgora(qua1235 - 2 * 86_400_000, Date.parse("2026-11-12T15:35:00Z"), false, cfg), false); // quinta
  assert.equal(conviteAulaAgora(qua1235 - 2 * 86_400_000, qua1235, false, { aula: false }), false);
  const qui1235 = Date.parse("2026-11-12T15:35:00Z");
  assert.equal(conviteAulaAgora(qui1235 - 3 * 86_400_000, qui1235, false, cfg, 4), true);
  assert.equal(conviteAulaAgora(qui1235 - 3 * 86_400_000, qui1235, false, cfg, 3), false);
  assert.equal(cleanCadenciaCfg({ aula: false }).aula, false);
  assert.equal(cleanCadenciaCfg({}).aula, true);
});

test("cadenciaHoje: disparos do dia e passo de cada lead", () => {
  const dia = 86_400_000, agora = seg1003 + 60_000;
  // entrou hoje 10:00 (D1 hoje), ontem 10:00 (D2 hoje), há 5 dias (D7 hoje), há 10 dias (nada hoje)
  const r = cadenciaHoje([seg1003, seg1003 - dia, seg1003 - 5 * dia, seg1003 - 10 * dia], agora);
  assert.deepEqual(r.hoje.map((x) => x.total), [1, 1, 0, 0, 0, 1]);
  assert.deepEqual(r.hoje.map((x) => x.enviados), [1, 1, 0, 0, 0, 1]);
  assert.deepEqual(r.porPasso.map((x) => x.leads), [1, 1, 0, 0, 0, 2]);
  assert.equal(cadenciaHoje([seg1003 + 3600_000], agora).hoje[0].enviados, 0); // ainda vai entrar às 11h
});
test("Presencial 100k+ não bloqueia mais a entrada", () => {
  assert.equal(motivoFora({ id: "x", tags: ["Presencial 100k+"], temTelefone: true, ultimaRespostaAt: null, jaEntrou: false, emAgenda: false }, seg1003), null);
});

test("jobId do BullMQ não pode ter dois-pontos (foi o que derrubou o lote das 10h de 09/11)", () => {
  assert.equal(jobIdSeguro("cad-abc-2026-11-09 10:00"), "cad-abc-2026-11-0910-00".replace("10-00", "1000"));
  assert.equal(jobIdSeguro("aula-x-2026-11-11"), "aula-x-2026-11-11");
  assert.equal(jobIdSeguro("a:b c").includes(":"), false);
});
