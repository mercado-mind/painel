import test from "node:test";
import assert from "node:assert/strict";
process.env.SUPABASE_URL ||= "http://localhost"; process.env.SUPABASE_SERVICE_ROLE_KEY ||= "x";

test("automático do WhatsApp do lead não conta como resposta (Ozeias, 04/12)", async () => {
  const { automaticasDoLead, decidir, historico } = await import("../src/services/sdrIaEvo");
  const msgs: any[] = [
    { id: "t", phone_key: "1", lead_id: "l", from_me: true, source: "whatsapp", body: "[template]", at: "2026-12-04T17:49:21Z" },
    { id: "a", phone_key: "1", lead_id: "l", from_me: false, source: "whatsapp", body: "Olá!!! Você está em contato com a V-tec. Em que podemos ajudar !!!", at: "2026-12-04T17:49:23Z" },
  ];
  assert.equal(automaticasDoLead(msgs).size, 1);
  const d = decidir(msgs, Date.parse("2026-12-04T17:55:00Z"), false);
  assert.equal(d.ok, false); assert.ok(d.automatica);
  // Ele responde de verdade depois: aí responde.
  msgs.push({ id: "r", phone_key: "1", lead_id: "l", from_me: false, source: "whatsapp", body: "Então eu trabalho com materiais médicos", at: "2026-12-04T23:32:52Z" });
  const d2 = decidir(msgs, Date.parse("2026-12-04T23:33:30Z"), false);
  assert.equal(d2.ok, true); assert.equal(d2.ultima?.id, "r");
  assert.match(historico(msgs)[1].texto, /resposta automática/);
  assert.doesNotMatch(historico(msgs)[2].texto, /resposta automática/);
});

test("ausência automática não reinicia retomada", async () => {
  const { candidatosRetomada } = await import("../src/services/sdrIaEvo");
  const now = Date.parse("2026-12-04T22:21:00Z");
  const msgs = [
    { phone_key: "1", from_me: true, source: "ia", at: "2026-12-04T21:39:11Z", body: "se fizer sentido..." },
    { phone_key: "1", from_me: false, source: "whatsapp", at: "2026-12-04T21:39:13Z", body: "Agradecemos sua mensagem. Não estamos disponíveis no momento" },
    { phone_key: "1", from_me: true, source: "ia", at: "2026-12-04T21:39:14Z", body: "e quinta tem aula" },
  ];
  assert.equal(candidatosRetomada(msgs, {}, now).length, 0);
});

test("lead respondendo rápido e curto não vira automático", async () => {
  const { automaticasDoLead } = await import("../src/services/sdrIaEvo");
  const m = [
    { from_me: true, at: "2026-12-04T10:00:00Z", body: "[template]" },
    { from_me: false, at: "2026-12-04T10:00:05Z", body: "Oi, tudo bem" },
  ];
  assert.equal(automaticasDoLead(m).size, 0);
});

test("operador: confirmação e nome pelo som", async () => {
  const { ehConfirmacao, fon } = await import("../src/services/sdrOperador");
  assert.equal(ehConfirmacao("manda"), "sim");
  assert.equal(ehConfirmacao("Pode mandar!"), "sim");
  assert.equal(ehConfirmacao("não"), "nao");
  assert.equal(ehConfirmacao("manda pro josé também"), null);
  assert.equal(fon("Oséias"), fon("Ozeias"));
  assert.equal(fon("Thiago"), fon("Tiago"));
});

test("prompt: curso/comunidade não abre dispensando e confirma antes do link", async () => {
  const { montarSistema, IA_CFG_PADRAO } = await import("../src/services/sdrIa");
  const s = montarSistema(IA_CFG_PADRAO, "curso", 0);
  assert.match(s, /NUNCA comece dizendo que ele não se encaixa/);
  assert.match(s, /você já consegue fazer o pagamento/);
  assert.doesNotMatch(s, /Explique com cuidado que a gestão de publicidade é para contas que já faturam/);
});

test("reativação: roteiro de 2 toques e prioridade de quem já vende", async () => {
  const { passosDa } = await import("../src/services/sdrTrilhas");
  const { prioridadeReativa } = await import("../src/services/sdrTrilhasRunner");
  assert.deepEqual(passosDa("publicidade", "reativacao").map((p) => [p.cod, p.dia, p.tpl]), [["RA1", 0, "mm_reativa_v1"], ["RA2", 3, "mm_reativa2_v1"]]);
  assert.ok(prioridadeReativa("Até 10k") < prioridadeReativa("Não informado"));
  assert.ok(prioridadeReativa("10–30k") < prioridadeReativa("Não fatura"));
  assert.ok(prioridadeReativa("Não informado") < prioridadeReativa("Não fatura"));
});

test("template logo depois da mensagem do lead não conta como resposta (Pedro, 05/12)", async () => {
  const { decidir } = await import("../src/services/sdrIaEvo");
  const msgs: any[] = [
    { id: "l", phone_key: "1", lead_id: "x", from_me: false, source: "whatsapp", body: "Olá, vim atraves do site pois tenho interesse na gestão de publicidade de vocês", at: "2026-12-05T10:57:48Z" },
    { id: "t", phone_key: "1", lead_id: "x", from_me: true, source: "whatsapp", body: "[template]", at: "2026-12-05T10:57:58Z" },
  ];
  const d = decidir(msgs, Date.parse("2026-12-05T11:05:00Z"), false);
  assert.equal(d.ok, true); assert.equal(d.ultima?.id, "l");
});

test("gestão completa: produto liga e desliga a investigação para reunião", async () => {
  const { montarSistema, IA_CFG_PADRAO, gestaoCompletaAtiva } = await import("../src/services/sdrIa");
  assert.ok(gestaoCompletaAtiva(IA_CFG_PADRAO.produtos));
  assert.match(montarSistema(IA_CFG_PADRAO, "comunidade", 15000), /GESTÃO COMPLETA \(ligada\)/);
  assert.doesNotMatch(montarSistema(IA_CFG_PADRAO, "curso", 0), /GESTÃO COMPLETA \(ligada\)/);
  const off = { ...IA_CFG_PADRAO, produtos: IA_CFG_PADRAO.produtos.map((p) => p.id === "gestao-completa" ? { ...p, ativo: false } : p) };
  assert.doesNotMatch(montarSistema(off, "comunidade", 15000), /GESTÃO COMPLETA \(ligada\)/);
});

test("trava de repetição corta a reconfirmação (Giselle, 06/12)", async () => {
  const { semRepetir } = await import("../src/services/sdrIaEvo");
  const ant = ["Fechado, amanhã às 14h tá marcado com o Kaue 🙌", "me passa seu e-mail que eu te mando o convite"];
  assert.deepEqual(semRepetir(["Fica marcado amanhã às 14h com o Kaue, te esperamos lá 🙌", "Beleza, sem problema"], ant), ["Beleza, sem problema"]);
  assert.deepEqual(semRepetir(["qual o seu faturamento médio por mês hoje?"], ["o que você vende hoje no Mercado Livre?"]), ["qual o seu faturamento médio por mês hoje?"]);
});
