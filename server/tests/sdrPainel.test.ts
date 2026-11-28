import { test } from "node:test";
import assert from "node:assert/strict";
import { montarFunil, tempoResposta, montarLog } from "../src/services/sdrPainel";

const a = (id: string, at: string, alerta = true) => ({ lead_id: id, lead_name: id.toUpperCase(), revenue: "R$ 30.000 - R$ 50.000", alerta, created_at: at, sent_at: null, error: null, codigo: "1234" });
const m = (tel: string, lead: string | null, fromMe: boolean, source: string, at: string) => ({ phone_key: tel, lead_id: lead, from_me: fromMe, source, at });

test("funil conta cada etapa só de quem fez o quiz", () => {
  const f = montarFunil({
    quiz: [a("l1", "2026-11-27T10:00:00Z"), a("l2", "2026-11-27T11:00:00Z")],
    msgs: [m("1", "l1", false, "whatsapp", "2026-11-27T10:05:00Z"), m("9", "outro", false, "whatsapp", "2026-11-27T10:05:00Z")],
    agenda: [{ id: 1, lead_id: "l1", lead_name: "L1", at: "2026-11-30T13:00:00Z", status: "agendada", source: "ia", created_by: "IA", created_at: "2026-11-27T10:06:00Z" }],
    notas: [{ lead_id: "l1", body: "Ligação (Kaue): quer proposta", created_at: "2026-11-30T13:20:00Z" }, { lead_id: "l2", body: "Ligação (Kaue): não atendeu.", created_at: "2026-11-30T13:20:00Z" }],
    trilhas: [{ lead_id: "l2", nome: "L2", phone_key: null, trilha: "comunidade", entrou_em: "2026-11-27T11:00:00Z", saiu_em: "2026-11-28T11:00:00Z", motivo_saida: "comprou comunidade", pausado_em: null, retomado_em: null, enviados: [] }],
  });
  assert.deepEqual(f.map((x) => x.n), [2, 1, 1, 1, 1]);
});

test("tempo de resposta é a mediana entre o lead e a IA", () => {
  const msgs = [
    m("1", "l1", false, "whatsapp", "2026-11-27T10:00:00Z"), m("1", "l1", true, "ia", "2026-11-27T10:00:14Z"),
    m("2", "l2", false, "whatsapp", "2026-11-27T10:00:00Z"), m("2", "l2", true, "ia", "2026-11-27T10:00:30Z"),
    m("3", "l3", false, "whatsapp", "2026-11-27T10:00:00Z"), m("3", "l3", true, "ia", "2026-11-27T10:01:00Z"),
  ];
  assert.equal(tempoResposta(msgs), 30);
  assert.equal(tempoResposta([]), null);
});

test("log junta tudo do mais novo para o mais antigo e ignora o aviso sem quiz", () => {
  const log = montarLog({
    alertas: [a("l1", "2026-11-27T10:00:00Z"), { ...a("l2", "2000-01-01T00:00:00Z"), sent_at: "2026-11-27T12:00:00Z" }],
    iaLog: [{ at: "2026-11-27T11:00:00Z", leadId: "l1", nome: "L1", lead: "quanto custa?", ia: "Depende da conta.", bloqueada: false, motivos: [], intencao: "duvida" }],
    agenda: [], trilhas: [], notas: [],
  }, Date.parse("2026-11-27T00:00:00Z"));
  assert.deepEqual(log.map((e) => e.tipo), ["alerta", "ia", "lead", "quiz"]);
  assert.equal(log.some((e) => e.tipo === "quiz" && e.leadId === "l2"), false);
});
