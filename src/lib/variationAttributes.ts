/**
 * Anúncio com variações: atributos preenchidos na ficha técnica (passo 4) que saem dos atributos gerais
 * (porque a categoria os trata como atributo de variação, ex.: SIZE, ou medidas do pacote) precisam ir para
 * cada variação. Sem isso o Mercado Livre recusa com "The attributes [SIZE] are required" mesmo com o campo
 * preenchido na tela (caso Usedez, chapéu MLB430275, 12/11/2026).
 *
 * Regra: o que a variação já tem (combinação ou atributos próprios, ex.: tamanho da guia) prevalece.
 * O que faltar vem da ficha: atributos de eixo (SIZE, COLOR e os com tag allow_variations) entram na
 * combinação; os demais entram nos atributos da variação.
 */
export interface MlAttr { id: string; value_id?: string; value_name?: string | null }
export interface MlVariation { attribute_combinations: MlAttr[]; attributes: MlAttr[]; [k: string]: unknown }

const AXIS_IDS = new Set(["SIZE", "COLOR"]);
/** Controlados pela própria variação (guia de tamanhos, SKU, código): nunca copiados da ficha. */
const NEVER_COPY = new Set(["SIZE_GRID_ID", "SIZE_GRID_ROW_ID", "SELLER_SKU", "GTIN"]);

export function carrySheetAttributesToVariation(
  variation: MlVariation,
  dropped: MlAttr[],
  isAxis: (id: string) => boolean = (id) => AXIS_IDS.has(id),
): MlVariation {
  const has = new Set([...variation.attribute_combinations, ...variation.attributes].map((a) => a.id));
  const comb = [...variation.attribute_combinations];
  const attrs = [...variation.attributes];
  for (const a of dropped) {
    if (!a?.id || NEVER_COPY.has(a.id) || has.has(a.id)) continue;
    if (!a.value_id && (a.value_name === undefined || a.value_name === null || a.value_name === "")) continue;
    has.add(a.id); // atributo com vários valores: só o primeiro (a variação tem um valor por eixo)
    (isAxis(a.id) ? comb : attrs).push(a);
  }
  return { ...variation, attribute_combinations: comb, attributes: attrs };
}
