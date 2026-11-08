import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSlot } from "../src/services/sdrAgenda";

const br = (iso: string) => Date.parse(`${iso}-03:00`); // horário de Brasília
const show = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

test("botões de hoje contam da hora da resposta", () => {
  const ref = br("2026-11-06T14:00:00"); // sexta 14h
  assert.equal(show(parseSlot("Em 1 hora", ref)!.at), "2026-11-06 15:00");
  assert.equal(show(parseSlot("Em 2 horas", ref)!.at), "2026-11-06 16:00");
  assert.equal(show(parseSlot("Pode ser agora", ref)!.at), "2026-11-06 14:05");
  assert.equal(show(parseSlot("Fim da tarde", ref)!.at), "2026-11-06 16:30");
});

test("amanhã numa sexta vira segunda", () => {
  const ref = br("2026-11-06T15:00:00"); // sexta
  assert.equal(show(parseSlot("9h", ref)!.at), "2026-11-09 09:00");
  assert.equal(show(parseSlot("Logo cedo", ref)!.at), "2026-11-09 08:15");
  assert.equal(show(parseSlot("À tarde", ref)!.at), "2026-11-09 14:00");
});

test("resposta antes das 8h15 de dia útil marca para hoje", () => {
  const ref = br("2026-11-10T07:00:00"); // terça cedo
  assert.equal(show(parseSlot("Logo cedo", ref)!.at), "2026-11-10 08:15");
  assert.equal(show(parseSlot("Fim da manhã", ref)!.at), "2026-11-10 11:00");
});

test("respostas que ainda não fecham horário viram null", () => {
  const ref = br("2026-11-06T14:00:00");
  assert.equal(parseSlot("Mais tarde hoje", ref), null);
  assert.equal(parseSlot("Amanhã", ref), null);
  assert.equal(parseSlot("Oi, tudo bem?", ref), null);
});

test("horário só por período vem marcado como aproximado; hora exata não", () => {
  const ref = Date.parse("2026-11-06T17:00:00.000Z");
  assert.equal(parseSlot("À tarde", ref)!.approx, true);
  assert.equal(parseSlot("Fim da manhã", ref)!.approx, true);
  assert.equal(parseSlot("Logo cedo", ref)!.approx, true);
  assert.equal(parseSlot("Fim da tarde", ref)!.approx, true);
  assert.equal(parseSlot("9h", ref)!.approx, undefined);
  assert.equal(parseSlot("Em 1 hora", ref)!.approx, undefined);
});
