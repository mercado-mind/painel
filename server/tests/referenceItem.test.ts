import test from "node:test";
import assert from "node:assert/strict";
import { parseReferenceLink, summarizeItem } from "../src/services/referenceItemRules";

test("link /up/ com item_id escolhido usa a variação do link", () => {
    const link = "https://www.mercadolivre.com.br/150-bolinhas-de-piscina-barbie-rosa-branca-transparente/up/MLBU5146966384?pdp_filters=item_id:MLB5204893853|item_id:MLB5204893853#is_advertising=true&searchVariation=MLBU5146966384&position=1";
    assert.deepEqual(parseReferenceLink(link), { kind: "item", id: "MLB5204893853" });
});

test("link de anúncio tradicional", () => {
    assert.deepEqual(parseReferenceLink("https://produto.mercadolivre.com.br/MLB-5600323979-manete-freio-moto-_JM"), { kind: "item", id: "MLB5600323979" });
});

test("link de catálogo vira produto", () => {
    assert.deepEqual(parseReferenceLink("https://www.mercadolivre.com.br/kit/p/MLB12345678?x=1"), { kind: "product", id: "MLB12345678" });
});

test("código solto e link codificado", () => {
    assert.deepEqual(parseReferenceLink("mlb5204893853"), { kind: "item", id: "MLB5204893853" });
    assert.deepEqual(parseReferenceLink("https://x.com/up/MLBU1?pdp_filters=item_id%3AMLB5204893853"), { kind: "item", id: "MLB5204893853" });
});

test("sem código devolve null (MLBU sozinho não é anúncio)", () => {
    assert.equal(parseReferenceLink("https://www.mercadolivre.com.br/up/MLBU5146966384"), null);
    assert.equal(parseReferenceLink(""), null);
});

test("resumo traz faixa de estoque pública, ficha e descrição", () => {
    const s = summarizeItem({
        id: "MLB1", title: "Bolinhas", price: 59.9, available_quantity: 50, category_id: "MLB123",
        attributes: [{ id: "BRAND", name: "Marca", value_name: "X" }],
        pictures: [{ secure_url: "https://img/1.jpg" }], seller_id: 9,
    }, "texto", { id: 9, nickname: "LOJA", seller_reputation: { level_id: "5_green" } }, ["Brinquedos", "Piscinas"]);
    assert.equal(s.stock.range, "51 a 100");
    assert.equal(s.attributes[0].value, "X");
    assert.equal(s.description, "texto");
    assert.equal(s.seller.nickname, "LOJA");
    assert.deepEqual(s.category.path, ["Brinquedos", "Piscinas"]);
});
