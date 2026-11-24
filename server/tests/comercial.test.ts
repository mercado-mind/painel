import assert from "node:assert/strict";
import test from "node:test";
import { activity, losses, median, origin, overview, stalled, type Business, type Lead, type Message, type StageEvent } from "../src/services/comercialMetrics";
import { isSiteAutoMessage, normalizeBusiness } from "../src/services/comercialSync";

const P = { since: "2026-10-27", until: "2026-10-28" };
const lead = (id: string, created: string, extra: Partial<Lead> = {}): Lead => ({ id, name: id.toUpperCase(), created_at: created, campaign: "Campanha A", ad: "Anúncio 1", revenue: "10–30k", ...extra });
const biz = (id: string, leadId: string, stage: string, status = "in_process", moved = "2026-10-28T12:00:00Z", extra: Partial<Business> = {}): Business =>
  ({ id, lead_id: leadId, lead_name: leadId, pipeline_name: "Em contato", stage_name: stage, status, total: 0, attendant_name: "Henrique", loss_reason: null, last_moved_at: moved, ...extra });

test("comercial: funil, resposta real (sem a mensagem do site), speed to lead e ciclo", () => {
  // Atribuição pelo ID da Meta: o campo "campanha" às vezes traz o ID do anúncio; texto solto vira "sem campanha identificada".
  const ents = new Map([["c1", { id: "c1", level: "campaign", name: "Campanha A", campaign_id: null, adset_id: null }], ["ad1", { id: "ad1", level: "ad", name: "AD 01", campaign_id: "c1", adset_id: null }]]);
  const leads = [lead("a", "2026-10-27T13:00:00Z", { campaign: "c1" }), lead("b", "2026-10-27T13:00:00Z", { campaign: "ad1", ad: "ad1" }), lead("c", "2026-10-27T13:00:00Z", { campaign: null, ad: null }), lead("d", "2026-10-27T13:00:00Z", { campaign: "aberto", ad: null })];
  const or = origin(P, leads, [biz("1", "a", "Reunião agendada")], [], { c1: 100 }, "campaign", { ad1: 40 }, ents as any);
  const a = or.find((r) => r.name === "Campanha A")!;
  assert.equal(a.leads, 2);
  assert.equal(a.meetings, 1);
  assert.equal(a.costPerMeeting, 100);
  assert.equal(a.ads.find((x) => x.name === "AD 01")!.spend, 40);
  assert.equal(or.find((r) => r.tipo === "sem_anuncio")!.leads, 1);
  assert.equal(or.find((r) => r.tipo === "utm_quebrada")!.leads, 1);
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

import { findLeadId, listOf, messageRow, phoneKey, leadRow } from "../src/services/comercialSync";

// Formatos reais do DataCrazy (28/10), com nomes e telefones mascarados.
const REAL_CONVERSATION = { name: "LEAD TESTE", isGroup: false, lastMessageDate: "2026-10-28T19:53:42.000Z", finished: false, id: "6ae1ef78733d67b28aa083ee",
  contactName: "LEAD TESTE", contactPhone: "5522900001111", contactId: "5522900001111", instanceId: "6adfbc11139c51880dd7a26f", attendants: [{ id: "6a70fcf31d2408daea6e355f" }] };
const REAL_MESSAGES = [
  { id: "m3", conversationId: "6ae1ef78733d67b28aa083ee", createdAt: "2026-10-28T19:40:33.000Z", body: "Quero saber o valor", received: true, status: "RECEIVED", edited: false, deleted: false, isInternal: false, attachments: [], reactions: [] },
  { id: "m2", conversationId: "6ae1ef78733d67b28aa083ee", createdAt: "2026-10-28T13:20:00.000Z", body: "Oi! Aqui é da Mercado Mind", received: false, status: "RECEIVED", edited: false, deleted: false, isInternal: false, attachments: [], reactions: [] },
  { id: "m1", conversationId: "6ae1ef78733d67b28aa083ee", createdAt: "2026-10-28T12:50:00.000Z", body: "Olá, vim através do site", received: true, status: "RECEIVED", edited: false, deleted: false, isInternal: false, attachments: [], reactions: [] },
];
const REAL_LEAD = { id: "059a9648-69dd-493f-a032-c83a4ca2ed5c", createdAt: "2026-10-28T12:49:36.256Z", name: "LEAD TESTE", phone: "+5522900001111", rawPhone: "5522900001111",
  source: "quiz-mercado-mind", contacts: [{ platform: "WHATSAPP", contactId: "5522900001111" }], tags: [{ name: "Lead Site" }], additionalFields: [] };

test("comercial: liga conversa ao lead pelo telefone quando a API não traz o ID do lead", () => {
  assert.equal(phoneKey("+55 22 90000-1111"), phoneKey("552200001111")); // com e sem o 9 extra
  const lead = leadRow(REAL_LEAD)!;
  assert.equal(lead.phone_key, phoneKey("5522900001111"));
  assert.equal(findLeadId({ ...REAL_CONVERSATION, contact: { externalId: lead.id } }, new Set([lead.id])), lead.id);
  assert.equal(findLeadId(REAL_CONVERSATION, new Set([lead.id])), null); // sem ID: o sync usa o telefone
});

test("comercial: lê mensagens reais (array direto ou {data}), direção pelo received e ignora a mensagem do site", () => {
  assert.equal(listOf(REAL_MESSAGES).length, 3);
  assert.equal(listOf({ count: 3, data: REAL_MESSAGES }).length, 3);
  assert.equal(listOf({ messages: REAL_MESSAGES }).length, 3);
  const rows = REAL_MESSAGES.map((m) => messageRow(m, "c", "L")!);
  assert.deepEqual(rows.map((r) => [r.inbound, r.auto_site]), [[true, false], [false, false], [true, true]]);
  const o = overview({ since: "2026-10-28", until: "2026-10-28" }, [{ id: "L", name: "x", created_at: REAL_LEAD.createdAt, campaign: null, ad: null, revenue: null }], [], [], rows);
  assert.equal(o.funnel.steps[1].count, 1); // respondeu de verdade (19:40), não só a mensagem do site
  assert.equal(o.speedToLeadMinutes, 30);
});

test("comercial: estado da conversa (última mensagem) e gráfico só com os leads do período", () => {
  const leads = [lead("a", "2026-10-28T12:00:00Z"), lead("b", "2026-10-28T12:00:00Z"), lead("c", "2026-10-28T12:00:00Z")];
  const msgs: Message[] = [
    { lead_id: "a", created_at: "2026-10-28T12:10:00Z", inbound: false, auto_site: false }, // só nós falamos → aguardando lead
    { lead_id: "b", created_at: "2026-10-28T12:05:00Z", inbound: false, auto_site: false },
    { lead_id: "b", created_at: "2026-10-28T12:30:00Z", inbound: true, auto_site: false }, // lead falou por último → aguardando nós
    { lead_id: "velho", created_at: "2026-10-28T13:00:00Z", inbound: false, auto_site: false }, // conversa de fora do período
    { lead_id: null, created_at: "2026-10-28T13:00:00Z", inbound: true, auto_site: false },
  ];
  const a = activity({ since: "2026-10-28", until: "2026-10-28" }, leads, [], msgs);
  const st = Object.fromEntries(a.leads.map((l) => [l.id, l.state]));
  assert.deepEqual(st, { a: "aguardando_lead", b: "aguardando_nos", c: "sem_conversa" });
  assert.deepEqual(a.messagesPerDay, [{ day: "2026-10-28", inbound: 1, outbound: 2 }]);
  assert.equal(a.awaitingUs, 1);
});

import { acquireDataCrazySlot, DATACRAZY_GLOBAL_PER_MINUTE } from "../src/services/datacrazyLimiter";

test("datacrazy: contador global por minuto segura a chamada além do teto", async () => {
  const store = new Map<string, number>();
  const counter = { status: "ready", incr: async (k: string) => { store.set(k, (store.get(k) || 0) + 1); return store.get(k)!; }, expire: async () => 1 };
  let t = 120_000; // início de um minuto
  for (let i = 0; i < DATACRAZY_GLOBAL_PER_MINUTE; i++) await acquireDataCrazySlot(undefined, counter, () => t);
  const ac = new AbortController();
  const blocked = acquireDataCrazySlot(ac.signal, counter, () => t);
  setTimeout(() => ac.abort(new Error("aguardando o próximo minuto")), 20);
  await assert.rejects(blocked, /próximo minuto/);
  assert.equal(store.get("datacrazy:rate:2"), DATACRAZY_GLOBAL_PER_MINUTE + 1);
  t = 180_000;
  await acquireDataCrazySlot(undefined, counter, () => t); // minuto novo: libera
});

test("comercial: fechou em novembro conta em novembro, mesmo tendo entrado em outubro (Fábio e Elias)", () => {
  const NOV = { since: "2026-11-01", until: "2026-11-30" };
  const leads = [lead("fabio", "2026-10-31T15:00:00Z"), lead("elias", "2026-10-13T15:00:00Z"), lead("novo", "2026-11-02T15:00:00Z")];
  const businesses = [
    biz("f", "fabio", "Fechado", "won", "2026-11-04T18:00:00Z", { total: 1800 }),
    biz("e", "elias", "Fechado", "won", "2026-11-04T19:00:00Z", { total: 2000 }),
    biz("n", "novo", "Reunião agendada", "in_process", "2026-11-03T12:00:00Z"),
  ];
  const events: StageEvent[] = [
    { business_id: "f", lead_id: "fabio", from_stage: "Em contato", to_stage: "Reunião agendada", to_status: "in_process", observed_at: "2026-10-31T20:00:00Z" },
    { business_id: "f", lead_id: "fabio", from_stage: "Reunião agendada", to_stage: "Fechado", to_status: "won", observed_at: "2026-11-04T18:00:00Z" },
  ];
  const o = overview(NOV, leads, businesses, events, []);
  const [entrou, , reuniao, , fechou] = o.funnel.steps.map((s) => s.count);
  assert.equal(entrou, 1); // só o "novo" entrou em novembro
  assert.equal(reuniao, 2); // novo (03/11) + elias (sem histórico: vale a data do fechamento); fabio agendou em 31/10
  assert.equal(fechou, 2); // fabio e elias fecharam em 04/11
  assert.equal(o.wonValue, 3800);
  assert.deepEqual(o.closings.map((c) => [c.leadId, Math.round(c.days)]), [["elias", 22], ["fabio", 4]]);
});
