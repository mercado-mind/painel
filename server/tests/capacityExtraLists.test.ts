import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
    DEFAULT_EXTRA_LISTS,
    INTERNAL_LIST_CLIENT,
    capacityClientFor,
    capacityListMap,
    clientFromTaskName,
    clientNameCandidates,
    parseExtraLists,
} from "../src/services/capacityExtraLists";
import { countableItems, deliveryOptionFromTaskData, monthlyCapacity, resolveDeliveryType, weeklyLoad, type CapacityTask, type TypeConfig } from "../src/services/capacityRules";

const PUB_LIST = "1400480000006579";
// Clientes ativos (nomes como estão em ml_tokens.client_name).
const CLIENTS = [
    "Aerton", "Amo Make", "Ana Flavia", "AROMACO", "Decor", "Due Master", "Facilitta E-Shop", "Gabilan Imports", "Giovanna",
    "GSADISTRIBUIDORALTDA", "Jandimar", "João", "LM PAPER", "Marina", "Organiza", "ORGEMACAFESESPECIAISLTDA", "PAC FILM EMBALAGENS",
    "Pcm Store", "Peça Mais Auto Peças", "Perfect seniors", "Petunia", "Prado Náutica", "Promed", "Sirlei", "SWEETHOME", "Usedez", "VANTORCOMMERCE",
].map((clientName, index) => ({ ownerId: `owner-${index}`, clientName }));
const nameOf = (taskName: string) => clientFromTaskName(taskName, CLIENTS)?.clientName ?? null;

test("sem nada salvo, Publicidade – Agenda Semanal já vem ligada; salvo vazio = nenhuma", () => {
    assert.deepEqual(parseExtraLists(undefined), DEFAULT_EXTRA_LISTS);
    assert.equal(DEFAULT_EXTRA_LISTS[0].id, PUB_LIST);
    assert.deepEqual(parseExtraLists({ lists: [] }), []);
    assert.deepEqual(parseExtraLists({ lists: [{ id: "1", name: "A" }, { id: "1", name: "dup" }, { id: "" }, "2"] }), [{ id: "1", name: "A" }, { id: "2", name: "2" }]);
});

test("cliente pelo nome: sem maiúsculas/acentos, parênteses, começo do nome e sufixo de data", () => {
    assert.deepEqual(clientNameCandidates("[PUBLICIDADE] Busque Box (Pac Film) — 26/10"), ["busquebox", "pacfilm"]);
    assert.equal(nameOf("[PUBLICIDADE] Amo Make"), "Amo Make");
    assert.equal(nameOf("[PUBLICIDADE] PCM Store — 26/10"), "Pcm Store");
    assert.equal(nameOf("[PUBLICIDADE] Prado Náutica"), "Prado Náutica");
    assert.equal(nameOf("[publicidade] prado nautica"), "Prado Náutica");
    assert.equal(nameOf("[PUBLICIDADE] Aromaco"), "AROMACO");
    assert.equal(nameOf("[PUBLICIDADE] Due Master Store"), "Due Master");
    assert.equal(nameOf("[PUBLICIDADE] Busque Box (Pac Film)"), "PAC FILM EMBALAGENS");
    assert.equal(nameOf("[PUBLICIDADE] Racco (Sirlei)"), "Sirlei");
    assert.equal(nameOf("[PUBLICIDADE] Ghiomarble&co (Giovanna)"), "Giovanna");
    assert.equal(nameOf("[PUBLICIDADE] GSA"), "GSADISTRIBUIDORALTDA");
    assert.equal(nameOf("[PUBLICIDADE] João"), "João");
    assert.equal(nameOf("[PUBLICIDADE] Decor"), "Decor");
    assert.equal(nameOf("[PUBLICIDADE] M&M Decor"), null); // não confunde com "Decor"
    assert.equal(nameOf("[PUBLICIDADE] Café Barão do Rio Branco"), null);
    assert.equal(nameOf("[PUBLICIDADE] Wonecompany"), null);
    assert.equal(nameOf("[PUBLICIDADE]"), null);
});

test("empate entre clientes diferentes não chuta: fica Lista interna", () => {
    const clients = [{ ownerId: "a", clientName: "Casa Bela" }, { ownerId: "b", clientName: "Casa Bela Decor" }];
    assert.equal(clientFromTaskName("[PUBLICIDADE] Casa Bela", clients)?.ownerId, "a"); // igual vale mais que começo
    assert.equal(clientFromTaskName("[PUBLICIDADE] Casa", clients), null); // começo dos dois
});

test("listas da conta = clientes ativos + internas ligadas; lista de cliente não vira interna", () => {
    const clientByList = new Map([["L1", { ownerId: "o1", clientName: "Amo Make", listName: "Demanda Gerais" }]]);
    const map = capacityListMap(clientByList, [{ id: PUB_LIST, name: "Publicidade – Agenda Semanal" }, { id: "L1", name: "dup" }]);
    assert.deepEqual([...map.keys()], ["L1", PUB_LIST]);
    assert.equal(map.get("L1")!.internal, undefined);
    assert.equal(map.get(PUB_LIST)!.internal, true);
    assert.deepEqual(capacityClientFor(map.get("L1"), "[PUBLICIDADE] Promed", CLIENTS), { ownerId: "o1", clientName: "Amo Make" });
    assert.deepEqual(capacityClientFor(map.get(PUB_LIST), "[PUBLICIDADE] Promed", CLIENTS), { ownerId: CLIENTS.find((c) => c.clientName === "Promed")!.ownerId, clientName: "Promed" });
    assert.deepEqual(capacityClientFor(map.get(PUB_LIST), "[PUBLICIDADE] Wonecompany", CLIENTS), { ownerId: null, clientName: INTERNAL_LIST_CLIENT });
    // Desligada (fora do mapa) não entra.
    assert.equal(capacityListMap(clientByList, []).has(PUB_LIST), false);
});

test("tarefa da lista interna entra na carga e no mês com as mesmas regras (tipo pelo campo, divisão)", () => {
    const PUB = "e0ad3a7c-pub";
    const OTHER = "becc348a-71f1-4c80-be61-01b6d3c4c8bf";
    const live = [{ id: PUB, name: "Publicidade", orderindex: 4 }, { id: OTHER, name: "Outro", orderindex: 9 }];
    const now = Date.UTC(2026, 9, 25, 14, 0);
    const pubTask = (id: string, overrides: Partial<CapacityTask> = {}): CapacityTask => ({
        taskId: id, parentId: null, name: "[PUBLICIDADE] Amo Make", listId: PUB_LIST, listName: "Publicidade – Agenda Semanal", tags: [],
        isMarketResearch: false, deliveryOptionId: deliveryOptionFromTaskData({ custom_fields: [{ name: "Tipo de entrega", value: 4 }] }, live),
        assigneeIds: ["luan"], dueDate: Date.UTC(2026, 9, 27, 15), dateCreated: Date.UTC(2026, 9, 20, 15), ownerId: null, ...overrides,
    });
    assert.equal(resolveDeliveryType(pubTask("a")).typeId, PUB);
    // Sem campo, a regra [PUBLICIDADE] continua valendo.
    assert.equal(resolveDeliveryType(pubTask("b", { deliveryOptionId: null })).source, "convencao");
    const types: TypeConfig[] = [{ optionId: PUB, name: "Publicidade", minutes: 60, role: "Ads" }];
    const members = [{ memberId: "luan", name: "Luan", active: true, role: "Ads", weeklyHours: 40, deliveryPct: 75 }, { memberId: "vitor", name: "Vitor", active: true, role: "Ads", weeklyHours: 40, deliveryPct: 75 }];
    const items = countableItems([pubTask("a"), pubTask("c", { assigneeIds: ["luan", "vitor"] }), pubTask("d", { dueDate: null })], new Map());
    const load = weeklyLoad({ items, types, members, fixed: [], clients: { active: 27 }, now });
    assert.equal(load.people.find((person) => person.memberId === "luan")!.committedHours, 1.5); // 60 + 60÷2
    assert.equal(load.outOfScope.noDueDate, 1);
    const month = monthlyCapacity({ roles: ["Ads"], members, createdItems: items.map((item) => ({ ...item, weight: 1 })), types, fixed: [], clients: { active: 27 }, now });
    assert.equal(month.roles.find((role) => role.role === "Ads")!.committedHours, 3);
    assert.equal(month.roles.find((role) => role.role === "Ads")!.perClientHours, 3 / 27); // ÷ clientes ativos, não muda
});

test("só a Gestão operacional usa as listas internas; Controle operacional segue só com as pastas dos clientes", () => {
    const capacity = readFileSync(new URL("../src/services/operationalCapacityService.ts", import.meta.url), "utf8");
    const control = readFileSync(new URL("../src/services/operationalControlService.ts", import.meta.url), "utf8");
    assert.match(capacity, /capacityListMap\(directory\.clientByList, config\.extraLists\)/);
    assert.doesNotMatch(capacity, /monthItems\(listIds, directory\.clientByList/);
    assert.doesNotMatch(control, /capacityExtraLists|extra_lists|extraLists/);
    assert.match(capacity, /key: EXTRA_LISTS_SETTING_KEY/);
    assert.match(capacity, /entity_id: EXTRA_LISTS_SETTING_KEY/); // histórico
});
