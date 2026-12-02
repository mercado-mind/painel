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

import { itemIdFromLink, userProductIdFromLink, summarizeOffers } from "../src/services/referenceItemRules";

test("códigos do link: anúncio e produto do vendedor", () => {
    assert.equal(itemIdFromLink(LINK), "MLB5204893853");
    assert.equal(userProductIdFromLink(LINK), "MLBU5146966384");
    assert.equal(itemIdFromLink("https://www.mercadolivre.com.br/x/p/MLB123456789"), null);
    assert.equal(itemIdFromLink("bolinhas de piscina"), null);
});

test("ofertas: marca o anúncio do link, ordena por preço e acha a categoria mais usada", () => {
    const s = summarizeOffers([
        { item_id: "MLB2", price: 80, category_id: "C1", shipping: { logistic_type: "fulfillment", free_shipping: true }, listing_type_id: "gold_pro" },
        { item_id: "MLB5204893853", price: 59.9, category_id: "C1", shipping: { logistic_type: "cross_docking" }, listing_type_id: "gold_special" },
        { item_id: "MLB3", price: 70, category_id: "C2" },
    ], { C1: ["Brinquedos", "Piscinas"] }, "MLB5204893853");
    assert.equal(s.list[0].itemId, "MLB5204893853");
    assert.equal(s.list[0].isLinkItem, true);
    assert.equal(s.list[0].listingType, "Clássico");
    assert.equal(s.list[2].logistic, "Full");
    assert.equal(s.minPrice, 59.9);
    assert.equal(s.avgPrice, 69.97);
    assert.equal(s.mainCategoryId, "C1");
    assert.deepEqual(s.list[0].categoryPath, ["Brinquedos", "Piscinas"]);
});

import { summarizeListing } from "../src/services/referenceItemRules";

test("anúncio da busca: preço, categoria publicada, vendedor e envio", () => {
    const l = summarizeListing({ id: "mlb7630349296", title: "Kit 4 Caixa Mdf", price: 39.9, category_id: "MLB1", listing_type_id: "gold_special",
        seller: { id: 5, nickname: "LOJA" }, shipping: { logistic_type: "fulfillment", free_shipping: false }, thumbnail: "http://img/x.jpg", catalog_product_id: null }, ["Casa", "Caixas"]);
    assert.equal(l.id, "MLB7630349296");
    assert.equal(l.listingType, "Clássico");
    assert.equal(l.logistic, "Full");
    assert.equal(l.thumbnail, "https://img/x.jpg");
    assert.deepEqual(l.categoryPath, ["Casa", "Caixas"]);
    assert.equal(l.seller.nickname, "LOJA");
});
