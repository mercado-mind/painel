import { test } from "node:test";
import assert from "node:assert/strict";
import { evolutionCfg, normalizeGroups, pickInstance, GROUP_JID } from "../src/services/whatsappGrupos";

test("desligado sem a chave, sem https ou sem o interruptor", () => {
  assert.equal(evolutionCfg({ EVOLUTION_API_URL: "https://x.app", EVOLUTION_API_KEY: "k" } as any), null);
  assert.equal(evolutionCfg({ WHATSAPP_GRUPOS_ENABLED: "true", EVOLUTION_API_URL: "http://x.app", EVOLUTION_API_KEY: "k" } as any), null);
  assert.equal(evolutionCfg({ WHATSAPP_GRUPOS_ENABLED: "true", EVOLUTION_API_URL: "https://x.app/" } as any), null);
  assert.deepEqual(evolutionCfg({ WHATSAPP_GRUPOS_ENABLED: "true", EVOLUTION_API_URL: "https://x.app/", EVOLUTION_API_KEY: "k" } as any), { url: "https://x.app", key: "k", instance: null });
});

test("instância: a configurada ou a única", () => {
  assert.equal(pickInstance(null, [{ name: "mm-grupos" }]), "mm-grupos");
  assert.equal(pickInstance(null, [{ name: "a" }, { name: "b" }]), null);
  assert.equal(pickInstance("b", [{ name: "a" }, { name: "b" }]), "b");
  assert.equal(pickInstance("c", [{ name: "a" }]), null);
});

test("só grupos entram", () => {
  assert.ok(GROUP_JID.test("120363025246125486@g.us"));
  assert.ok(!GROUP_JID.test("5519999999999@s.whatsapp.net"));
  const g = normalizeGroups([{ id: "120363025246125486@g.us", subject: "Clientes", size: 12 }, { id: "5519@s.whatsapp.net" }]);
  assert.deepEqual(g, [{ jid: "120363025246125486@g.us", name: "Clientes", size: 12 }]);
});
