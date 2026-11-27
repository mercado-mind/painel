import { test } from "node:test";
import assert from "node:assert/strict";
import { trilhaDoQuiz, proximoPasso, valoresDoPasso, textoPrazo, conviteAulaAgora, emHorarioDeLigar, cleanTrilhasCfg, TRILHAS_CFG_PADRAO, type EstadoTrilha } from "../src/services/sdrTrilhas";

const cfg = TRILHAS_CFG_PADRAO;
const br = (iso: string) => Date.parse(`${iso}-03:00`); // horário de Brasília
const env = (cod: string, iso: string) => ({ cod, at: new Date(br(iso)).toISOString(), modo: "simulacao" as const });
const hora = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

test("trilha pelo quiz", () => {
  assert.equal(trilhaDoQuiz("R$ 50.000 - R$ 100.000"), "publicidade");
  assert.equal(trilhaDoQuiz("R$ 30.000 - R$ 50.000"), "publicidade");
  assert.equal(trilhaDoQuiz("R$ 10.000 - R$ 30.000"), "comunidade");
  assert.equal(trilhaDoQuiz("Ainda não faturo"), "curso");
  assert.equal(trilhaDoQuiz(null), "publicidade");
});

test("publicidade em horário: P0a na hora, P1 2h depois, P2 no dia seguinte às 10h", () => {
  const e: EstadoTrilha = { trilha: "publicidade", entrouEm: br("2026-11-24T11:00"), enviados: [] }; // terça
  assert.ok(emHorarioDeLigar(e.entrouEm));
  let r = proximoPasso(e, cfg, e.entrouEm)!;
  assert.equal(r.passo.cod, "P0a"); assert.equal(r.em, e.entrouEm);
  e.enviados.push(env("P0a", "2026-11-24T11:00"));
  r = proximoPasso(e, cfg, e.entrouEm)!;
  assert.equal(r.passo.cod, "P1"); assert.equal(hora(r.em), "2026-11-24 13:00");
  e.enviados.push(env("P1", "2026-11-24T13:00"));
  r = proximoPasso(e, cfg, e.entrouEm)!;
  assert.equal(r.passo.cod, "P2"); assert.equal(hora(r.em), "2026-11-25 10:00");
});

test("publicidade fora do horário (sexta 22h): P0b na hora, P1 segunda 10:30, fim de semana sem envio", () => {
  const e: EstadoTrilha = { trilha: "publicidade", entrouEm: br("2026-11-27T22:00"), enviados: [] };
  assert.equal(proximoPasso(e, cfg, e.entrouEm)!.passo.cod, "P0b");
  e.enviados.push(env("P0b", "2026-11-27T22:00"));
  const r = proximoPasso(e, cfg, e.entrouEm)!;
  assert.equal(r.passo.cod, "P1"); assert.equal(hora(r.em), "2026-11-30 10:30");
  e.enviados.push(env("P1", "2026-11-30T10:30"));
  const r2 = proximoPasso(e, cfg, e.entrouEm)!; // D1 cairia no sábado; e nunca menos de 20 h depois do anterior
  assert.equal(r2.passo.cod, "P2"); assert.equal(hora(r2.em), "2026-12-01 10:00");
});

test("trilha termina depois do último passo", () => {
  const e: EstadoTrilha = { trilha: "curso", entrouEm: br("2026-11-24T11:00"), enviados: ["I1", "I2", "I3", "I4", "I5"].map((c) => env(c, "2026-11-24T11:00")) };
  assert.equal(proximoPasso(e, cfg, Date.now()), null);
});

test("último dia: sai no dia do prazo e é pulado se o prazo passou", () => {
  const e: EstadoTrilha = { trilha: "curso", entrouEm: br("2026-11-24T11:00"), enviados: ["I1", "I2", "I3", "I4"].map((c) => env(c, "2026-11-24T11:00")), prazoAt: br("2026-11-27T23:59") };
  const r = proximoPasso(e, cfg, br("2026-11-27T09:00"));
  assert.equal(r?.passo.cod, "I5");
  assert.equal(proximoPasso(e, cfg, br("2026-11-28T10:00")), null);
});

test("variáveis do template e prazo por extenso", () => {
  const p = { cod: "C1", vars: ["nome", "faturamento", "ads"] } as any;
  assert.deepEqual(valoresDoPasso(p, { nome: "Luiz Carlos", faturamento: "R$ 10.000 - R$ 30.000", ads: "R$ 1.000" }, cfg).valores, ["Luiz", "R$ 10.000 - R$ 30.000", "R$ 1.000"]);
  assert.equal(valoresDoPasso(p, { nome: "Luiz", faturamento: null, ads: "x" }, cfg).falta, "faturamento");
  assert.equal(textoPrazo(br("2026-11-30T10:00")), "segunda, 30/11, às 23:59");
});

test("convite da aula: só quarta 12:30, até 2 por lead, só comunidade", () => {
  const e: EstadoTrilha = { trilha: "comunidade", entrouEm: br("2026-11-23T10:00"), enviados: [] };
  assert.equal(conviteAulaAgora(e, br("2026-11-25T12:35")), true);
  assert.equal(conviteAulaAgora(e, br("2026-11-25T13:00")), false);
  assert.equal(conviteAulaAgora({ ...e, trilha: "curso" }, br("2026-11-25T12:35")), false);
  assert.equal(conviteAulaAgora({ ...e, enviados: [env("A1", "2026-11-18T12:30"), env("A1", "2026-11-11T12:30")] }, br("2026-11-25T12:35")), false);
});

test("config limpa", () => {
  const c = cleanTrilhasCfg({ ativa: true, modo: "x", soTelefones: ["+55 19 97118-8365"] });
  assert.equal(c.ativa, true); assert.equal(c.modo, "simulacao"); assert.deepEqual(c.soTelefones, ["19971188365"]);
});

import { enviosReaisNoMes } from "../src/services/sdrTrilhas";
import { comandoDoAlerta, codigoDoLead } from "../src/services/sdrAlerta";
import { diasUteisEntre } from "../src/services/sdrTrilhasRunner";
test("resposta ao alerta: código, mensagem marcada, nome e resumo", () => {
  assert.deepEqual(comandoDoAlerta("4821 falei, quer proposta e pediu para ligar segunda 10h"), { acao: "falei", codigo: "4821", nome: null, resumo: "quer proposta e pediu para ligar segunda 10h" });
  assert.deepEqual(comandoDoAlerta("#4821 não atendeu"), { acao: "naoatendeu", codigo: "4821", nome: null, resumo: null });
  assert.deepEqual(comandoDoAlerta("quer proposta, fatura 80 mil", true), { acao: "falei", codigo: null, nome: null, resumo: "quer proposta, fatura 80 mil" });
  assert.deepEqual(comandoDoAlerta("caixa postal", true), { acao: "naoatendeu", codigo: null, nome: null, resumo: "caixa postal" });
  assert.equal(comandoDoAlerta("1"), null);
  assert.equal(comandoDoAlerta("2"), null);
  assert.equal(comandoDoAlerta("1500 por mês"), null);
  assert.equal(comandoDoAlerta("2025 foi bom"), null);
  assert.equal(comandoDoAlerta("Atendi"), null);
  assert.equal(comandoDoAlerta("4821 falei, ele desligou e retornou, quer proposta")?.acao, "falei");
  assert.deepEqual(comandoDoAlerta("falei com o Luiz, vai pensar"), { acao: "falei", codigo: null, nome: "Luiz", resumo: "vai pensar" });
  assert.deepEqual(comandoDoAlerta("2 Maria"), { acao: "naoatendeu", codigo: null, nome: "Maria", resumo: null });
  assert.equal(comandoDoAlerta("quero saber como funciona a gestão"), null);
  assert.equal(codigoDoLead("abc"), codigoDoLead("abc"));
  assert.match(codigoDoLead("d2b0ebe1-380a-4d4e-a861-74418874a4a3"), /^\d{4}$/);
});
test("dias úteis entre dois instantes", () => {
  assert.equal(diasUteisEntre(Date.parse("2026-11-27T10:00:00-03:00"), Date.parse("2026-12-01T11:00:00-03:00")), 2); // sex → ter: seg e ter
  assert.equal(diasUteisEntre(Date.parse("2026-11-24T10:00:00-03:00"), Date.parse("2026-11-27T10:00:00-03:00")), 3);
});
test("teto do mês: conta só envio real sem erro no mês", () => {
  const now = Date.parse("2026-11-27T15:00:00-03:00");
  const l = [{ enviados: [{ cod: "P0a", at: "2026-11-27T14:00:00Z", modo: "real" as const }, { cod: "P1", at: "2026-11-27T16:00:00Z", modo: "real" as const, erro: "x" }, { cod: "P2", at: "2026-11-27T16:00:00Z", modo: "simulacao" as const }, { cod: "P3", at: "2026-10-30T16:00:00Z", modo: "real" as const }] }];
  assert.equal(enviosReaisNoMes(l, now), 1);
});

import { resultadosPorTrilha } from "../src/services/sdrTrilhas";
test("resultados por trilha", () => {
  const r = resultadosPorTrilha([
    { trilha: "publicidade", saiu_em: "x", motivo_saida: "falou por telefone com o Kaue", enviados: [{ cod: "P0a", at: "2026-11-27T10:00:00Z", modo: "real" }] },
    { trilha: "publicidade", saiu_em: null, motivo_saida: null, pausado_em: "x", enviados: [] },
    { trilha: "curso", saiu_em: "x", motivo_saida: "comprou o curso no Hubla", enviados: [] },
  ], 0.35);
  assert.equal(r[0].entraram, 2); assert.equal(r[0].saidas["Falou por telefone"], 1); assert.equal(r[0].conversando, 1); assert.equal(r[0].custo, 0.35);
  assert.equal(r[2].saidas["Comprou"], 1);
});
