Implementação de variações no novo modelo do Mercado Livre
1. Como o Mercado Livre funciona agora
No novo modelo de User Products / Preço por variação, o Mercado Livre não trabalha mais, nesses casos, com um único item contendo um array variations. Em vez disso, cada variação passa a ser publicada como um item separado, usando POST /items, com family_name no corpo da requisição. Além disso, nesse fluxo o title não deve ser enviado, porque o próprio Mercado Livre o completa automaticamente com base nos atributos, no domínio e no family_name. 
Modelo antigo
1 item└── variations: [v1, v2, v3, v4, v5]
Modelo novo
1 família lógica├── item 1 = cor A / tamanho X├── item 2 = cor B / tamanho X├── item 3 = cor C / tamanho Y├── item 4 = cor D / tamanho Z└── item 5 = cor E / tamanho Z
Ou seja: não existe mais o conceito prático de “item pai + variações filhas no mesmo payload” para esse fluxo. O que existe agora é uma família lógica e vários itens independentes associados a ela. 

2. O que fazer no código
A implementação deve assumir que:


cada variação será publicada com uma chamada própria para POST /items


o campo family_name será enviado em todos os itens da mesma família


o campo title não deve ser enviado nesse fluxo


o campo variations não deve ser enviado nesse fluxo


os atributos fixos permanecem iguais


apenas os atributos variáveis mudam entre uma publicação e outra. 



3. Onde está o vínculo entre os itens
O vínculo não é controlado diretamente pelo integrador. O integrador envia sinais consistentes, e o Mercado Livre decide o agrupamento. A documentação indica que o family_name é usado no cálculo do family_id, e que depois os itens podem ser consultados via user_product_id, além de haver recursos específicos para consultar a família e os User Products associados. Também há a observação oficial de que, ao mudar atributos estruturais como marca e modelo, o item pode sair da família. 
Na prática:


family_name ajuda a agrupar


atributos estruturais iguais ajudam a manter na mesma família


o identificador de agrupamento entre itens relacionados aparece como user_product_id


o agrupamento entre User Products pode ser consultado também por family_id. 


Regra prática
Se vários itens tiverem:


mesmo family_name


mesma categoria


mesmos atributos estruturais principais


e variarem apenas em atributos como cor, tamanho, etc., a tendência é que o Mercado Livre os reconheça como pertencentes à mesma família lógica. Se um item vier com atributos estruturais incompatíveis, ele pode ser separado. 

4. Quais campos costumam permanecer iguais e quais mudam
Campos que tendem a permanecer iguais na família
Esses campos normalmente devem ser mantidos iguais entre as variações do mesmo produto:


family_name


category_id


condition


currency_id


listing_type_id


buying_mode


atributos estruturais como:


BRAND


MODEL


GENDER


material principal


demais atributos-base do produto




eventualmente fotos comuns da família, se fizer sentido. 


Campos que normalmente mudam por variação
Esses campos podem variar de um item para outro:


price


available_quantity


pictures


COLOR


SIZE


SELLER_SKU


GTIN


SIZE_GRID_ROW_ID


outros atributos específicos da opção vendida. 



5. Estrutura recomendada em TypeScript
A recomendação é montar um payload base com os campos fixos e, a partir dele, gerar um payload por variação.
Exemplo de tipagem
type FixedAttribute = {  id: string;  value_id?: string;  value_name?: string;};type VariationInput = {  price: number;  availableQuantity: number;  pictureIds: string[];  color?: { value_id?: string; value_name: string };  size?: { value_id?: string; value_name: string };  sellerSku: string;  gtin?: string;  sizeGridId?: string;  sizeGridRowId?: string;};type ItemPayload = {  family_name: string;  category_id: string;  price: number;  currency_id: string;  available_quantity: number;  buying_mode: "buy_it_now";  listing_type_id: string;  condition: string;  pictures: Array<{ id: string }>;  attributes: FixedAttribute[];};

6. Exemplo de builder do payload
const FAMILY_NAME = "Blusinha Regata Plus Size Básica Kit";const fixedAttributes: FixedAttribute[] = [  { id: "BRAND", value_id: "23136", value_name: "Calvin Klein" },  { id: "MODEL", value_name: "Modelo" },  { id: "GENDER", value_id: "339665", value_name: "Feminino" },  { id: "SLEEVE_TYPE", value_id: "466805", value_name: "Longa" },  { id: "BLOUSE_MATERIAL", value_id: "39231805", value_name: "Couro" },  { id: "STYLES", value_id: "3329328", value_name: "Sexy" },  { id: "SELLER_PACKAGE_WIDTH", value_name: "10 cm" },  { id: "SELLER_PACKAGE_LENGTH", value_name: "10 cm" },  { id: "SELLER_PACKAGE_HEIGHT", value_name: "10 cm" },  { id: "SELLER_PACKAGE_WEIGHT", value_name: "30 g" },];function buildItemPayload(variation: VariationInput): ItemPayload {  const variableAttributes: FixedAttribute[] = [];  if (variation.color) {    variableAttributes.push({      id: "COLOR",      value_id: variation.color.value_id,      value_name: variation.color.value_name,    });  }  if (variation.size) {    variableAttributes.push({      id: "SIZE",      value_id: variation.size.value_id,      value_name: variation.size.value_name,    });  }  variableAttributes.push({    id: "SELLER_SKU",    value_name: variation.sellerSku,  });  if (variation.gtin) {    variableAttributes.push({      id: "GTIN",      value_name: variation.gtin,    });  }  if (variation.sizeGridId) {    variableAttributes.push({      id: "SIZE_GRID_ID",      value_id: variation.sizeGridId,      value_name: variation.sizeGridId,    });  }  if (variation.sizeGridRowId) {    variableAttributes.push({      id: "SIZE_GRID_ROW_ID",      value_id: variation.sizeGridRowId,      value_name: variation.sizeGridRowId,    });  }  return {    family_name: FAMILY_NAME,    category_id: "MLB3112",    price: variation.price,    currency_id: "BRL",    available_quantity: variation.availableQuantity,    buying_mode: "buy_it_now",    listing_type_id: "gold_special",    condition: "new",    pictures: variation.pictureIds.map((id) => ({ id })),    attributes: [...fixedAttributes, ...variableAttributes],  };}
Esse modelo segue a lógica do novo fluxo: family_name obrigatório, POST /items, sem title, sem variations, e com atributos específicos da opção enviados no próprio item. 

7. Como tratar o loop
O código deve receber uma lista de variações e criar um item por iteração. Isso não é erro de arquitetura: é exatamente o comportamento esperado no novo modelo. A documentação oficial mostra o conceito de publicar dois itens da mesma família como duas chamadas separadas para POST /items. 
Exemplo simples
const variations: VariationInput[] = [  {    price: 78,    availableQuantity: 10,    pictureIds: ["774821-MLB109812527262_042026"],    color: { value_id: "283164", value_name: "Dourado" },    size: { value_id: "3635470", value_name: "G5" },    sellerSku: "prod-g5-dourado",    gtin: "7894510648714",    sizeGridId: "4125650",    sizeGridRowId: "4125650:5",  },  {    price: 78,    availableQuantity: 8,    pictureIds: ["774821-MLB109812527262_042026"],    color: { value_id: "52049", value_name: "Preto" },    size: { value_id: "3635468", value_name: "G4" },    sellerSku: "prod-g4-preto",    gtin: "7894510648715",    sizeGridId: "4125650",    sizeGridRowId: "4125650:4",  },];
async function createItem(payload: ItemPayload, accessToken: string) {  const response = await fetch("https://api.mercadolibre.com/items", {    method: "POST",    headers: {      Authorization: `Bearer ${accessToken}`,      "Content-Type": "application/json",    },    body: JSON.stringify(payload),  });  const data = await response.json();  return {    ok: response.ok,    status: response.status,    data,  };}async function createFamilyVariations(  variations: VariationInput[],  accessToken: string) {  const results = [];  for (const variation of variations) {    const payload = buildItemPayload(variation);    const result = await createItem(payload, accessToken);    results.push({      sku: variation.sellerSku,      payload,      result,    });  }  return results;}

8. Como o dev deve implementar corretamente
A recomendação é:
8.1. Separar atributos fixos e variáveis
Não montar payloads manualmente do zero para cada item. Criar uma base fixa da família e injetar apenas os campos da variação em cada iteração.
8.2. Manter consistência estrutural
Itens da mesma família devem manter consistência em:


family_name


categoria


atributos-base do produto


Mudanças nesses pontos podem fazer o Mercado Livre recalcular família e separar itens. A própria documentação diz que alterar atributos do item pode fazê-lo sair da família. 
8.3. Validar obrigatórios por categoria
Se a categoria exigir atributos obrigatórios, eles precisam estar presentes. A validação oficial do Mercado Livre documenta o erro 147 item.attributes.missing_required exatamente para isso. 
8.4. Salvar resultado por SKU
Cada tentativa deve ser registrada com:


SKU


payload enviado


status HTTP


resposta da API


item_id retornado, quando houver


user_product_id, se vier no retorno posterior da consulta



9. Melhor prática para o loop
A estrutura ideal é esta:


ler a matriz de variações


gerar um payload por variação


postar cada item individualmente


salvar sucesso/erro por SKU


reprocessar só o que falhou


Exemplo de retorno consolidado
type CreateResult = {  sku: string;  success: boolean;  itemId?: string;  status: number;  response: unknown;};async function createAll(  variations: VariationInput[],  accessToken: string): Promise<CreateResult[]> {  const output: CreateResult[] = [];  for (const variation of variations) {    const payload = buildItemPayload(variation);    const result = await createItem(payload, accessToken);    output.push({      sku: variation.sellerSku,      success: result.ok,      itemId: result.data?.id,      status: result.status,      response: result.data,    });  }  return output;}

10. Como conferir se os itens ficaram vinculados
O Mercado Livre permite consultar os itens associados a um user_product_id, e também consultar User Products e famílias. Isso significa que a validação do agrupamento deve ser feita depois da criação, consultando os recursos retornados pelo sistema, em vez de assumir que o vínculo foi forçado pelo payload. 
Os recursos mais úteis para conferência são:


GET /user-products/{USER_PRODUCT_ID}


GET /users/{SELLER_ID}/items/search?user_product_id={USER_PRODUCT_ID}


GET /sites/{SITE_ID}/user-products-families/{FAMILY_ID} 



11. Resumo executivo para o dev
O que mudou
No novo modelo do Mercado Livre, variações não são mais enviadas em um array variations dentro de um único item. Agora, cada variação é um item independente, publicado com POST /items, usando family_name. title não deve ser enviado nesse fluxo. 
Como implementar
Criar um builder de payload com:


base fixa da família


atributos fixos


atributos variáveis por opção


e executar um loop que publica uma chamada por variação. 
O que muda entre itens
Somente os campos da variação:


preço


estoque


cor


tamanho


SKU


GTIN


imagens específicas


grid row id, quando aplicável. 


O que precisa permanecer igual
Para maximizar a chance de vínculo correto:


family_name


categoria


atributos-base do produto


estrutura coerente da família. 


Onde está o vínculo
O vínculo não é um campo que o integrador seta manualmente. O Mercado Livre agrupa os itens com base nas informações da família e atributos, e isso pode ser validado depois via user_product_id e recursos de família. 

Se você quiser, eu posso transformar esse material agora em um bloco pronto para colar no WhatsApp do dev ou em um documento técnico mais limpo, com menos texto e mais instrução operacional.