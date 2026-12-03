import test from "node:test";
import assert from "node:assert/strict";
import { normalizeScavioProduct, prefillRequiredFields, isPainelGeneratedField } from "../src/services/scavioRules";

test("campos gerados pelo painel (EAN/GTIN/SKU/Modelo/Linha) são detectados por id e por nome", () => {
    assert.equal(isPainelGeneratedField({ id: "GTIN", name: "Código universal de produto" }), true);
    assert.equal(isPainelGeneratedField({ id: "EAN", name: "EAN" }), true);
    assert.equal(isPainelGeneratedField({ id: "SELLER_SKU", name: "SKU" }), true);
    assert.equal(isPainelGeneratedField({ id: "MODEL", name: "Modelo" }), true);
    assert.equal(isPainelGeneratedField({ id: "LINE", name: "Linha" }), true);
    assert.equal(isPainelGeneratedField({ id: null, name: "Modelo" }), true);        // só por nome
    assert.equal(isPainelGeneratedField({ id: null, name: "Código de barras" }), true);
    assert.equal(isPainelGeneratedField({ id: "BRAND", name: "Marca" }), false);      // marca NÃO é gerada
    assert.equal(isPainelGeneratedField({ id: "COLOR", name: "Cor" }), false);
});

test("normaliza specs/pictures/categories em vários formatos", () => {
    const n = normalizeScavioProduct({ data: {
        item_id: "MLB7630349296", product_id: "MLB123", title: "Kit 4 Caixa MDF", description: "desc",
        price: 39.9, original_price: 49.9, currency: "BRL", category_id: "MLB1", domain_id: "MLB-BOXES",
        categories: [{ name: "Casa" }, { name: "Caixas" }],
        specs: [{ name: "Marca", value: "Genérica" }, { id: "COLOR", name: "Cor", value_name: "Branco" }, { name: "Vazio", value: "" }],
        pictures: ["http://img/1.jpg", { url: "https://img/2.jpg" }, { secure_url: "https://img/3.jpg" }],
        variations: [{ product_id: "MLB124", attributes: [{ name: "Cor", value_name: "Azul" }] }],
    }});
    assert.equal(n.itemId, "MLB7630349296");
    assert.equal(n.price, 39.9);
    assert.deepEqual(n.categoryPath, ["Casa", "Caixas"]);
    assert.equal(n.specs.length, 2); // o vazio é descartado
    assert.equal(n.specs[1].id, "COLOR");
    assert.equal(n.pictures[0], "https://img/1.jpg"); // http -> https
    assert.equal(n.pictures.length, 3);
    assert.equal(n.variations[0].label, "Cor: Azul");
});

test("JSON real do Scavio (/product): specs, pictures, categoria e variações { attribute, options }", () => {
    const n = normalizeScavioProduct({ data: {
        item_id: "MLM3571336480", product_id: "MLM1027172667", domain_id: "MLM-CELLPHONES",
        title: "Apple iPhone 15 (128 GB)", description: "iPhone 15", price: 15690.53, original_price: 16999,
        currency: "MXN", category_id: "MLM1055",
        categories: [{ name: "Celulares y Telefonía", url: "x" }, { name: "Celulares y Smartphones", url: "y" }],
        specs: [{ name: "Marca", value: "Apple" }, { name: "Memoria interna", value: "128 GB" }],
        pictures: ["https://http2.mlstatic.com/a.jpg", "https://http2.mlstatic.com/b.jpg"],
        variations: [{ attribute: "color", options: [
            { value: "Azul", product_id: "MLM1027172667", selected: true },
            { value: "Negro", product_id: "MLM1027172677", selected: false },
        ] }],
    }});
    assert.deepEqual(n.categoryPath, ["Celulares y Telefonía", "Celulares y Smartphones"]);
    assert.equal(n.specs.length, 2);
    assert.equal(n.pictures.length, 2);
    assert.equal(n.price, 15690.53);
    assert.deepEqual(n.variations, [
        { productId: "MLM1027172667", label: "color: Azul" },
        { productId: "MLM1027172677", label: "color: Negro" },
    ]);
});

test("categories como string com separador", () => {
    const n = normalizeScavioProduct({ data: { categories: "Casa > Decoração › Caixas" } });
    assert.deepEqual(n.categoryPath, ["Casa", "Decoração", "Caixas"]);
});

test("specs como objeto chave/valor", () => {
    const n = normalizeScavioProduct({ data: { specs: { Material: "MDF", Altura: "20cm" } } });
    assert.equal(n.specs.length, 2);
    assert.equal(n.specs.find((s) => s.name === "Material")?.value, "MDF");
});

test("pré-preenche obrigatórios casando por id e por nome", () => {
    const req = [{ id: "BRAND", name: "Marca" }, { id: "COLOR", name: "Cor" }, { id: "GTIN", name: "Código universal" }];
    const specs = [{ id: null, name: "Marca", value: "Genérica" }, { id: "COLOR", name: "Cor", value: "Branco" }];
    const out = prefillRequiredFields(req, specs);
    assert.equal(out[0].value, "Genérica"); assert.equal(out[0].fromReference, true);  // por nome
    assert.equal(out[1].value, "Branco"); assert.equal(out[1].fromReference, true);     // por id
    assert.equal(out[2].value, ""); assert.equal(out[2].fromReference, false);          // sem match
});
