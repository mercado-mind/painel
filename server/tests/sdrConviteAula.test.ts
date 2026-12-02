import test from "node:test";
import assert from "node:assert/strict";
import { conviteAulaAgora, conviteAulaHoje } from "../src/services/sdrTrilhas";

const sp = (d: string, h: string) => Date.parse(`${d}T${h}:00-03:00`);
const base = (entrou: number, enviados: any[] = []) => ({ trilha: "comunidade", entrouEm: entrou, enviados } as any);

test("convite da aula: quarta vale para quem entrou há 2 h; quinta de manhã pega quem chegou depois", () => {
  const qua = sp("2026-12-02", "19:05"), qui = sp("2026-12-03", "09:05");
  assert.equal(conviteAulaAgora(base(sp("2026-12-01", "16:03")), qua), true); // Antonio: entrou ontem 16h
  assert.equal(conviteAulaAgora(base(sp("2026-12-02", "18:10")), qua), false); // entrou há 1 h
  assert.equal(conviteAulaAgora(base(sp("2026-12-01", "16:03")), sp("2026-12-02", "12:35")), false); // meio-dia não é mais a hora
  assert.equal(conviteAulaHoje(base(sp("2026-12-02", "16:00")), qui), true); // chegou quarta à tarde
  assert.equal(conviteAulaHoje(base(sp("2026-12-01", "10:00"), [{ cod: "A1", at: new Date(qua).toISOString(), modo: "real" }]), qui), false); // já recebeu na quarta
  assert.equal(conviteAulaHoje(base(sp("2026-12-03", "08:30")), qui), false); // entrou há 35 min
  assert.equal(conviteAulaHoje(base(sp("2026-12-02", "16:00")), sp("2026-12-03", "10:00")), false); // fora da janela
});
