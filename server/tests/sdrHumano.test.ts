import { test } from "node:test";
import assert from "node:assert/strict";
import { expoeAgenda } from "../src/services/sdrIa";

test("expoeAgenda pega os vazamentos reais e deixa passar o jeito humano", () => {
  assert.equal(expoeAgenda("Os horários certos do Kaue hoje são às 13h, 14h, 15h, 16h e 17h, sempre horas cheias.", "pode às 19h?"), "ofereceu mais de 2 horários");
  assert.equal(expoeAgenda("Hoje o Kaue tem horário livre de 13h até 17h, de 15 em 15 minutos.", ""), "explicou a agenda");
  assert.equal(expoeAgenda("Foi mal a confusão! Fecha às 17h?", ""), "explicou a agenda");
  assert.equal(expoeAgenda("Vou te passar 2 horários pra ficar mais simples: 16h ou 17h?", ""), "narrou o que está fazendo (soa robô)");
  assert.equal(expoeAgenda("Pra facilitar, tenho 16h ou 17h.", ""), "narrou o que está fazendo (soa robô)");
  assert.equal(expoeAgenda("Consigo te encaixar hoje às 14h ou amanhã às 9h, pode ser?", ""), null);
  assert.equal(expoeAgenda("Tenho um horário agora às 11h ou às 13h, qual fica melhor pra você?", ""), null);
  assert.equal(expoeAgenda("19h não consigo, mas tenho 16h ou 17h, fica bom?", "consegue às 19h?"), null);
  assert.equal(expoeAgenda("Fechado, às 14:00 então! Te ligo nesse número.", ""), null);
});
