import assert from "node:assert/strict";
import test from "node:test";
import { allowRequest, createSession, resolveMlPath, verifySession } from "../src/services/mindxMlProxy";

test("proxy aceita só as leituras da lista", () => {
    for (const p of [
        "/items/MLB4308482045", "/items/MLB1/description", "/items?ids=MLB1,MLB2",
        "/products/MLB62209678", "/products/MLB62209678/items", "/categories/MLB181294",
        "/highlights/MLB/category/MLB5726", "/sites/MLB/listing_prices?price=100&category_id=MLB1&listing_type_id=gold_pro",
        "/sites/MLB/search?q=fone", "/users/267892530/shipping_options/free?item_id=MLB1",
    ]) assert.equal(resolveMlPath(p).ok, true, p);
    for (const p of [
        "/users/me", "/orders/search?seller=1", "/my/received_questions/search", "/items/MLB1/../../users/me",
        "https://evil.com/x", "//evil.com/x", "/oauth/token", "items/MLB1", "/messages/packs/1", "", null,
    ]) assert.equal(resolveMlPath(p as any).ok, false, String(p));
});

test("proxy remove access_token da query", () => {
    const r = resolveMlPath("/items/MLB1?access_token=x&attributes=id");
    assert.ok(r.ok && !r.url.includes("access_token") && r.url.includes("attributes=id"));
});

test("sessão assinada: vale, expira e não aceita adulteração", () => {
    const now = Date.now();
    const s = createSession("Cliente@X.com", now, "segredo");
    assert.deepEqual(verifySession(s.token, now + 1000, "segredo"), { email: "cliente@x.com" });
    assert.equal(verifySession(s.token, now + 13 * 3600 * 1000, "segredo"), null);
    assert.equal(verifySession(s.token, now, "outro"), null);
    const [p, sig] = s.token.split(".");
    const forged = Buffer.from(JSON.stringify({ e: "outro@x.com", exp: now + 999999 })).toString("base64url");
    assert.equal(verifySession(`${forged}.${sig}`, now, "segredo"), null);
    assert.equal(verifySession("lixo", now, "segredo"), null);
    assert.equal(verifySession(undefined, now, "segredo"), null);
    void p;
});

test("limite por sessão", () => {
    const now = 1_000_000;
    let ok = 0;
    for (let i = 0; i < 300; i++) if (allowRequest("a@x.com", now)) ok++;
    assert.equal(ok, 240);
    assert.equal(allowRequest("a@x.com", now + 61_000), true);
});
