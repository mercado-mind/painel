import { test } from "node:test";
import assert from "node:assert/strict";
import { evolutionDirectoryCfg, normalizeGroups, pickInstance } from "../src/services/whatsappGroupsDirectory";

test("configuração exige https e chave", () => {
  assert.equal(evolutionDirectoryCfg({ EVOLUTION_API_URL: "http://x.app", EVOLUTION_API_KEY: "k" } as any), null);
  assert.equal(evolutionDirectoryCfg({ EVOLUTION_API_URL: "https://x.app" } as any), null);
  assert.deepEqual(evolutionDirectoryCfg({ EVOLUTION_API_URL: "https://x.app/", EVOLUTION_API_KEY: "k", EVOLUTION_INSTANCE: "MM GROUPS" } as any), { url: "https://x.app", key: "k", instance: "MM GROUPS" });
});

test("só grupos, ordenados por nome", () => {
  const g = normalizeGroups([{ id: "2@g.us", subject: "PCM STORE" }, { id: "5519@s.whatsapp.net" }, { id: "1@g.us", subject: "AMO MAKE", size: 11 }]);
  assert.deepEqual(g.map((x) => x.name), ["AMO MAKE", "PCM STORE"]);
});

test("instância: configurada precisa existir; sem config, só se houver uma", () => {
  assert.equal(pickInstance(null, [{ name: "MM GROUPS" }]), "MM GROUPS");
  assert.equal(pickInstance("X", [{ name: "MM GROUPS" }]), null);
  assert.equal(pickInstance(null, [{ name: "a" }, { name: "b" }]), null);
});
