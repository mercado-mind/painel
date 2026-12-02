import test from "node:test";
import assert from "node:assert/strict";
import { parseCatalogQuery, slugFromLink, summarizeCategoryAttributes, summarizeProduct } from "../src/services/referenceItemRules";

const LINK = "https://www.mercadolivre.com.br/150-bolinhas-de-piscina-barbie-rosa-branca-transparente/up/MLBU5146966384?pdp_filters=item_id:MLB5204893853|item_id:MLB5204893853#is_advertising=true&position=1";

test("link /up/ vira busca pelo nome do produto escrito no link", () => {
    assert.deepEqual(parseCatalogQuery(LINK), { kind: "text", value: "150 bolinhas de piscina barbie rosa branca transparente", from: "link" });
});

test("link tradicional de anúncio vira busca pelo nome", () => {
    assert.equal(slugFromLink("https://produto.mercadolivre.com.br/MLB-5600323979-manete-freio-moto-xl-xlr-_JM"), "manete freio moto xl xlr");
});

test("link de catálogo vai direto ao produto", () => {
    assert.deepEqual(parseCatalogQuery("https://www.mercadolivre.com.br/kit-algo/p/MLB12345678?x=1"), { kind: "product", id: "MLB12345678" });
});

test("EAN e nome", () => {
    assert.deepEqual(parseCatalogQuery("7891234567895"), { kind: "gtin", value: "7891234567895" });
    assert.deepEqual(parseCatalogQuery("Kit 24 presilhas de flor"), { kind: "text", value: "Kit 24 presilhas de flor", from: "text" });
    assert.equal(parseCatalogQuery("  "), null);
});

test("resumo do produto e campos da categoria (obrigatórios primeiro)", () => {
    const p = summarizeProduct({ id: "MLB9", name: "Bolinhas", attributes: [{ id: "BRAND", name: "Marca", value_name: "X" }, { id: "GTIN", name: "GTIN", value_name: null }], pictures: [{ url: "https://img/1.jpg" }], short_description: { content: "desc" } });
    assert.equal(p.attributes.length, 1);
    assert.equal(p.description, "desc");
    const f = summarizeCategoryAttributes([{ id: "COLOR", name: "Cor", tags: {} }, { id: "BRAND", name: "Marca", tags: { required: true } }, { id: "X", name: "X", tags: { hidden: true } }]);
    assert.deepEqual(f.map((a) => a.id), ["BRAND", "COLOR"]);
    assert.equal(f[0].required, true);
});
