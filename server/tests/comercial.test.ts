import assert from "node:assert/strict";
import test from "node:test";
import { activity, losses, median, origin, overview, stalled, type Business, type Lead, type Message, type StageEvent } from "../src/services/comercialMetrics";
import { isSiteAutoMessage, normalizeBusiness } from "../src/services/comercialSync";

const P = { since: "2026-10-27", until: "2026-10-28" };
const lead = (id: string, created: string, extra: Partial<Lead> = {}): Lead => ({ id, name: id.toUpperCase(), created_at: created, campaign: "Campanha A", ad: "Anúncio 1", revenue: "10–30k", ...extra });
const biz = (id: string, leadId: string, stage: string, status = "in_process", moved = "2026-10-28T12:00:00Z", extra: Partial<Business> = {}): Business =>
  ({ id, lead_id: leadId, lead_name: leadId, pipeline_name: "Em contato", stage_name: stage, status, total: 0, attendant_name: "Henrique", loss_reason: null, last_moved_at: moved, ...extra });

test("comercial: funil, resposta real (sem a mensagem do site), speed to lead e ciclo", () => {
  const leads = [lead("a", "2026-10-27T13:00:00Z"), lead("b", "2026-10-27T14:00:00Z"), lead("c", "2026-10-28T13:00:00Z"), lead("old", "2026-10-01T13:00:00Z")];
  const businesses = [biz("1", "a", "Proposta enviada"), biz("2", "b", "D1"), biz("3", "old", "Fechado", "won", "2026-10-28T13:00:00Z"), biz("4", "c", "Em contato")];
  const events: StageEvent[] = [{ business_id: "2", lead_id: "b", from_stage: "Reunião agendada", to_stage: "D1", to_status: "in_process", observed_at: "2026-10-28T10:00:00Z" }];
  const messages: Message[] = [
    { lead_id: "a", created_at: "2026-10-27T13:10:00Z", inbound: false, auto_site: false },
    { lead_id: "a", created_at: "2026-10-27T13:20:00Z", inbound: true, auto_site: false },
    { lead_id: "b", created_at: "2026-10-27T14:00:30Z", inbound: true, auto_site: true },
    { lead_id: "b", created_at: "2026-10-27T15:00:00Z", inbound: false, auto_site: false },
  ];
  const o = overview(P, leads, businesses, events, messages);
  assert.deepEqual(o.funnel.steps.map((s) => s.count), [3, 1, 2, 1, 0]); // b passou por Reunião agendada (evento observado)
  assert.equal(o.funnel.leadToMeeting, 66.7);
  assert.equal(o.funnel.meetingToWon, 0);
  assert.equal(o.speedToLeadMinutes, 35); // mediana de 10 e 60 min
  assert.equal(o.cycleDays, 27); // old: criado 01/10, ganho 28/10
  const a = activity(P, leads, businesses, messages);
  assert.equal(a.responded, 1);
  assert.equal(a.notResponded, 1);
  assert.equal(a.noConversation, 1);
});

test("comercial: parados por etapa, origem com custo e perdas sem motivo", () => {
  const now = Date.parse("2026-10-28T12:00:00Z");
  const rows = stalled([biz("1", "a", "Em contato", "in_process", "2026-10-24T11:00:00Z"), biz("2", "b", "Em contato", "in_process", "2026-10-27T11:00:00Z"),
    biz("3", "c", "NOVO LEAD", "in_process", "2026-10-28T09:00:00Z"), biz("4", "d", "Fechado", "won", "2026-10-01T00:00:00Z"), biz("5", "e", "REMARKETING", "in_process", "2026-09-01T00:00:00Z")],
    { "Em contato": 3, "NOVO LEAD": 0 }, now);
  assert.deepEqual(rows.map((r) => r.id), ["1", "3"]);
  const leads = [lead("a", "2026-10-27T13:00:00Z"), lead("b", "2026-10-27T13:00:00Z", { campaign: "campanha a " }), lead("c", "2026-10-27T13:00:00Z", { campaign: null })];
  const or = origin(P, leads, [biz("1", "a", "Reunião agendada")], [], { "Campanha A": 100 });
  const a = or.find((r) => r.name === "Campanha A")!;
  assert.equal(a.leads, 1);
  assert.equal(or.find((r) => r.name === "Sem campanha/anúncio")!.leads, 1);
  assert.equal(a.costPerMeeting, 100);
  const l = losses(P, [biz("9", "z", "Perdido", "in_process", "2026-10-27T12:00:00Z")], []);
  assert.equal(l.total, 1);
  assert.equal(l.needsReasons, true);
  assert.equal(median([]), null);
});

test("comercial: leitura dos dados do DataCrazy", () => {
  assert.equal(isSiteAutoMessage("Olá, vim através do site e quero saber mais"), true);
  assert.equal(isSiteAutoMessage("Oi, tudo bem?"), false);
  const b = normalizeBusiness({ id: "x", stageId: "5898ef1a-337d-49f2-945c-ad22e2f8aa74", status: "in_process", lead: { id: "L" }, attendant: { name: "Henrique" }, lastMovedAt: "2026-10-28T19:30:27.154Z" });
  assert.equal(b.stage_name, "Reunião agendada");
  assert.equal(b.pipeline_name, "Em contato");
  assert.equal(b.lead_id, "L");
  assert.equal(b.attendant_name, "Henrique");
});
