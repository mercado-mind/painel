import test from "node:test";
import assert from "node:assert/strict";
import { resumoLivres, rotuloHorario, emailDoLead, marcarMeet, horariosLivres, limparCacheAgenda } from "../src/services/sdrGoogleAgenda";

const br = (s: string) => Date.parse(`${s}:00-03:00`);

test("resumo dos horários livres: os 6 mais cedo, em ordem", () => {
  const slots = ["2026-12-02T09:00", "2026-12-01T08:30", "2026-12-01T09:00", "2026-12-01T10:00", "2026-12-01T14:00", "2026-12-01T16:30", "2026-12-03T10:00", "2026-12-04T11:00"].map(br);
  const r = resumoLivres(slots);
  assert.deepEqual(r, ["ter 01/12 08:30", "ter 01/12 09:00", "ter 01/12 10:00", "ter 01/12 14:00", "ter 01/12 16:30", "qua 02/12 09:00"]);
  assert.equal(rotuloHorario(br("2026-12-02T09:00")), "qua 02/12 09:00");
});

test("e-mail do lead: o último que ele escreveu", () => {
  assert.equal(emailDoLead(["oi", "meu email é Joao.Silva@Loja.com.br", "ok"]), "joao.silva@loja.com.br");
  assert.equal(emailDoLead(["sem email"]), null);
});

test("agenda do Google: marca e devolve o link; ocupado vira erro", async () => {
  process.env.SDR_AGENDA_GOOGLE_URL = "https://script.google.com/macros/s/x/exec"; process.env.SDR_AGENDA_GOOGLE_SECRET = "s";
  let corpo: any = null;
  const ok = (async (_u: any, init: any) => { corpo = JSON.parse(init.body); return new Response(JSON.stringify({ ok: true, id: "ev1", link: "https://meet.google.com/abc-defg-hij" })); }) as any;
  const r = await marcarMeet({ inicio: br("2026-12-01T10:00"), nome: "Rafael", email: "r@x.com", telefone: "5519", notas: "" }, ok);
  assert.deepEqual(r, { ok: true, id: "ev1", link: "https://meet.google.com/abc-defg-hij" });
  assert.equal(corpo.secret, "s"); assert.equal(corpo.email, "r@x.com"); assert.equal(corpo.action, "marcar");
  const ocup = (async () => new Response(JSON.stringify({ ok: false, erro: "ocupado" }))) as any;
  assert.deepEqual(await marcarMeet({ inicio: 0, nome: "x", email: null, telefone: null, notas: "" }, ocup), { ok: false, erro: "ocupado" });
  limparCacheAgenda();
  const livres = (async () => new Response(JSON.stringify({ ok: true, slots: ["2026-12-01T13:00:00.000Z"] }))) as any;
  assert.deepEqual(await horariosLivres(br("2026-11-30T08:00"), livres), [Date.parse("2026-12-01T13:00:00.000Z")]);
});

test("janelasLivres junta os inícios seguidos e mostra o dia inteiro (não só os 6 primeiros)", async () => {
  const { janelasLivres } = await import("../src/services/sdrGoogleAgenda");
  const h = (s: string) => Date.parse(`2026-11-30T${s}:00-03:00`);
  const slots = ["13:00", "13:15", "13:30", "14:00", "15:00", "15:15", "15:30", "15:45", "16:00", "17:00"].map(h).concat(Date.parse("2026-12-01T08:15:00-03:00"));
  assert.deepEqual(janelasLivres(slots), ["seg 30/11: 13:00 a 13:30, 14:00, 15:00 a 16:00, 17:00", "ter 01/12: 08:15"]);
});
