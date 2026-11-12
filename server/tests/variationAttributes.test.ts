import assert from "node:assert/strict";
import test from "node:test";
import { carrySheetAttributesToVariation } from "../../src/lib/variationAttributes";

const v = (comb: any[] = [], attrs: any[] = []) => ({ attribute_combinations: comb, attributes: attrs, price: 50 });

test("Tamanho da ficha vai para a variação sem guia (caso chapéu MLB430275)", () => {
    const out = carrySheetAttributesToVariation(
        v([{ id: "COLOR", value_name: "Preto" }], [{ id: "SELLER_SKU", value_name: "SKU-1830BLACK" }]),
        [{ id: "SIZE", value_name: "Único" }, { id: "SELLER_PACKAGE_WEIGHT", value_name: "200 g" }],
    );
    assert.deepEqual(out.attribute_combinations.map((a) => a.id), ["COLOR", "SIZE"]);
    assert.deepEqual(out.attributes.map((a) => a.id), ["SELLER_SKU", "SELLER_PACKAGE_WEIGHT"]);
    assert.equal(out.price, 50);
});

test("o que a variação já tem prevalece (tamanho da guia, cor do card, SKU)", () => {
    const out = carrySheetAttributesToVariation(
        v([{ id: "COLOR", value_name: "Preto" }, { id: "SIZE", value_name: "M" }], [{ id: "SELLER_SKU", value_name: "A" }]),
        [{ id: "SIZE", value_name: "Único" }, { id: "COLOR", value_name: "Azul" }, { id: "SELLER_SKU", value_name: "B" }, { id: "SIZE_GRID_ID", value_name: "9" }],
    );
    assert.deepEqual(out.attribute_combinations, [{ id: "COLOR", value_name: "Preto" }, { id: "SIZE", value_name: "M" }]);
    assert.deepEqual(out.attributes, [{ id: "SELLER_SKU", value_name: "A" }]);
});

test("vazio não é copiado; multivalorado entra uma vez; eixo customizado vai para a combinação", () => {
    const out = carrySheetAttributesToVariation(v(), [
        { id: "PATTERN_NAME", value_name: "Liso" }, { id: "PATTERN_NAME", value_name: "Listrado" },
        { id: "MATERIAL", value_name: "" }, { id: "AGE_GROUP", value_id: "-1", value_name: null },
    ], (id) => id === "PATTERN_NAME");
    assert.deepEqual(out.attribute_combinations, [{ id: "PATTERN_NAME", value_name: "Liso" }]);
    assert.deepEqual(out.attributes, [{ id: "AGE_GROUP", value_id: "-1", value_name: null }]);
});
